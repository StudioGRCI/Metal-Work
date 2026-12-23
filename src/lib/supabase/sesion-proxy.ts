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
 */
export async function actualizarSesion(request: NextRequest) {
  let response = NextResponse.next({ request })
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
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  const ruta = request.nextUrl.pathname
  const esPublica = RUTAS_PUBLICAS.some((p) => ruta.startsWith(p))

  if (!user && !esPublica && !esFallaDelServicio(error)) {
    const url = request.nextUrl.clone()
    url.pathname = '/ingresar'
    // La dirección completa: con la ruta sola, al volver a entrar se perdían el
    // código que se estaba mirando y los filtros.
    url.search = ''
    url.searchParams.set('redirigir', `${ruta}${request.nextUrl.search}`)
    return NextResponse.redirect(url)
  }

  // Con sesión iniciada no tiene sentido quedarse en la pantalla de ingreso...
  // salvo que sea la propia aplicación la que mandó a esta persona acá, porque
  // su cuenta de Supabase existe pero no tiene perfil o está dada de baja. Ahí
  // devolverla sería encerrarla en un bucle: solo puede salir cerrando sesión.
  if (user && ruta === '/ingresar' && !request.nextUrl.searchParams.has('motivo')) {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    url.search = ''
    return NextResponse.redirect(url)
  }

  return response
}
