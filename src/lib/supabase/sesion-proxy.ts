import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'

import { esFallaDelServicio, vigilarElServicioDeCuentas } from './servicio-de-cuentas'

/**
 * Rutas accesibles sin haber iniciado sesión.
 *
 * Se lista cada ruta pública una por una —no `/api`— para que una ruta futura
 * no herede el permiso de estar sin sesión por descuido.
 */
const RUTAS_PUBLICAS = ['/ingresar', '/restablecer-clave', '/auth', '/api/health']

/** La dirección que se pidió, para que la pantalla mande a ingresar y sepa a dónde volver (`exigirSesion`). */
export const DIRECCION_PEDIDA = 'x-direccion-pedida'

/**
 * Refresca el token de Supabase en cada navegación y redirige a /ingresar
 * cuando no hay sesión. Sin esto el token expira y el usuario ve errores
 * de permisos en lugar de una pantalla de inicio de sesión.
 *
 * Si el servicio de cuentas falla, el pedido pasa con la sesión que traía: la
 * pantalla y el RLS vuelven a comprobar la cuenta, y si sigue fallando sale la
 * pantalla de error con «Reintentar» (`obtenerSesion`), no la de ingreso. Por eso
 * el proxy no es una barrera: toda página, acción o ruta nueva comprueba la
 * sesión por su cuenta.
 *
 * Al abrir una pantalla el pase se comprueba por su firma (`haySesion`), sin
 * preguntarle al servicio de cuentas mientras se pueda comprobar.
 */
export async function actualizarSesion(request: NextRequest) {
  const ruta = request.nextUrl.pathname
  const direccion = `${ruta}${request.nextUrl.search}`
  // Siempre la de este pedido: la que mandara el navegador con ese nombre se pisa.
  const seguir = () => {
    const cabeceras = new Headers(request.headers)
    cabeceras.set(DIRECCION_PEDIDA, direccion)
    return NextResponse.next({ request: { headers: cabeceras } })
  }
  let response = seguir()
  const servicio = vigilarElServicioDeCuentas()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: servicio.fetch },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          if (servicio.borraPorUnaFalla(cookiesToSet)) return
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = seguir()
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  const { sesion, error } = await haySesion(supabase, request)

  const esPublica = RUTAS_PUBLICAS.some((p) => ruta.startsWith(p))

  if (!sesion && !esPublica && !esFallaDelServicio(error)) {
    const url = request.nextUrl.clone()
    url.pathname = '/ingresar'
    // La dirección completa: con la ruta sola, al volver a entrar se perdían el
    // código que se estaba mirando y los filtros.
    url.search = ''
    url.searchParams.set('redirigir', direccion)
    return NextResponse.redirect(url)
  }

  // Con sesión iniciada no tiene sentido quedarse en la pantalla de ingreso...
  // salvo que sea la propia aplicación la que mandó a esta persona acá, porque
  // su cuenta de Supabase existe pero no tiene perfil o está dada de baja. Ahí
  // devolverla sería encerrarla en un bucle: solo puede salir cerrando sesión.
  if (sesion && ruta === '/ingresar' && !request.nextUrl.searchParams.has('motivo')) {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    url.search = ''
    return NextResponse.redirect(url)
  }

  return response
}

/**
 * Si el pedido trae una sesión que vale.
 *
 * Al abrir una pantalla basta la firma del pase (`getClaims`): se comprueba aquí
 * mismo con la llave pública del servicio, que se guarda diez minutos, y
 * `getClaims` lo renueva igual que `getUser` si está por vencer. Preguntarle al
 * servicio quién es en cada pedido, también por cada enlace del menú que Next
 * adelanta, era un tercio de todo lo que se le pedía a producción (medido en
 * sus registros el 2026-12-23, al hacer el punto 08 de la supervisión).
 *
 * La firma no sabe si la cuenta se cerró hace un minuto. Eso lo dice la pantalla
 * que se abre, que sí pregunta (`exigirSesion`), y por eso aquí se sigue
 * preguntando donde nadie más lo haría a tiempo:
 * - en lo que no es abrir una pantalla (las acciones de servidor), y
 * - en `/ingresar`: con la sesión ya cerrada en el servicio, creerle a la firma
 *   devolvería a la persona al inicio, el inicio a ingresar, y así sin fin.
 *
 * La firma solo sirve para decir que sí. Si no se pudo comprobar —la llave no se
 * encuentra, es de otro tipo, el pase está dañado— se pregunta: decir que no
 * aquí y que sí en `/ingresar` era el mismo ir y venir sin fin, para todos a la
 * vez. Sin cookie de sesión ninguna de las dos le pide nada al servicio.
 */
async function haySesion(supabase: ReturnType<typeof createServerClient>, request: NextRequest) {
  const abre = request.method === 'GET' || request.method === 'HEAD'
  let sinComprobar: unknown = null
  if (abre && request.nextUrl.pathname !== '/ingresar') {
    try {
      const { data, error } = await supabase.auth.getClaims()
      if (data?.claims.sub) return { sesion: true, error: null }
      // El servicio está fallando: preguntarle otra vez es esperarlo dos veces.
      if (esFallaDelServicio(error)) return { sesion: false, error }
      sinComprobar = error
    } catch (e) {
      // Un pase dañado, o una llave que la biblioteca no conoce: lanza el error tal cual.
      sinComprobar = e
    }
  }
  const { data, error } = await supabase.auth.getUser()
  // La sesión vale y la firma no lo pudo decir: todo sigue, pero preguntando en cada pedido.
  if (data.user && sinComprobar) console.error('Proxy: no se pudo comprobar la firma del pase:', sinComprobar instanceof Error ? sinComprobar.message : sinComprobar)
  return { sesion: data.user !== null, error }
}
