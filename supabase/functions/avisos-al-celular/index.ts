/**
 * Manda al celular cada aviso nuevo de la campana (migración 20261210200000).
 *
 * La base la llama con pg_net después del commit de cada aviso de una persona
 * que activó los avisos en algún aparato, y le pasa solo el id del aviso. Esta
 * función lo lee con su propia llave, lo manda a cada aparato de esa persona
 * con las claves VAPID del sistema y anota cómo le fue:
 *
 *   - cada intento → `ultimo_intento_en`;
 *   - entregado al servicio del navegador → `ultimo_envio_en`;
 *   - el aparato ya no existe (404 o 410: desinstaló la app, borró los datos
 *     del navegador o quitó el permiso) → se quita, para no seguir intentando;
 *   - un tropiezo del servicio (429, 5xx o sin conexión) → un segundo intento a
 *     los 3 segundos, y si tampoco sale, lo de abajo;
 *   - cualquier otro fallo → `ultimo_error`, una frase corta (nunca lo que
 *     contestó el servicio), y el aviso sigue en la campana.
 *
 * Contesta enseguida y manda después (`EdgeRuntime.waitUntil`): la base espera
 * 10 segundos, y un aparato lento la dejaba anotando «se acabó el tiempo» de un
 * aviso que sí salió. Sin EdgeRuntime (el banco local), manda y contesta la cuenta.
 *
 * Solo escribe a los servicios de avisos de Google, Apple, Mozilla y
 * Microsoft: la base no anota otras direcciones, y aquí se mira otra vez.
 *
 * No se llama desde el navegador: exige la clave `x-secreto`, que vive en el
 * Vault de la base y en los secretos de la función, nunca en el repositorio.
 * Se despliega sin verificación de JWT (`supabase/config.toml`) por eso mismo.
 *
 * Secretos que necesita: AVISOS_SECRETO, VAPID_PUBLICA, VAPID_PRIVADA y
 * VAPID_CONTACTO. SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
 * AVISOS_SERVICIO_DE_PRUEBA solo lo pone el banco local.
 */
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const SECRETO = Deno.env.get('AVISOS_SECRETO') ?? ''
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// La misma lista que `es_servicio_de_avisos` en la base.
const SERVICIOS =
  /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//
const DE_PRUEBA = Deno.env.get('AVISOS_SERVICIO_DE_PRUEBA') ?? ''

const esServicioDeAvisos = (endpoint: string) =>
  SERVICIOS.test(endpoint) || (DE_PRUEBA !== '' && endpoint.startsWith(`https://${DE_PRUEBA}/`))

webpush.setVapidDetails(
  Deno.env.get('VAPID_CONTACTO') ?? 'https://metalworkperu.app',
  Deno.env.get('VAPID_PUBLICA') ?? '',
  Deno.env.get('VAPID_PRIVADA') ?? '',
)

const base = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
})

/** Comparar sin cortar al primer carácter distinto: el tiempo no dice cuánto se acertó. */
function mismaClave(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false
  let diferencia = 0
  for (let i = 0; i < a.length; i++) diferencia |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diferencia === 0
}

const respuesta = (estado: number, cuerpo: Record<string, unknown>) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } })

/** Lo que se anota cuando falla: corto y sin lo que contestó el servicio. */
function motivoDelFallo(estado: number | undefined) {
  if (estado === 401 || estado === 403) return `El servicio de avisos rechazó las claves del sistema (${estado}).`
  if (estado === 413) return 'El aviso era demasiado largo para el servicio (413).'
  if (estado === 429) return 'El servicio de avisos pidió esperar (429).'
  if (estado) return `El servicio de avisos no lo aceptó (${estado}).`
  return 'No se pudo conectar con el servicio de avisos.'
}

/** Un tropiezo que se puede pasar solo; lo demás (claves, tamaño) daría lo mismo otra vez. */
const pasaSolo = (estado: number | undefined) => !estado || estado === 429 || estado >= 500

type Aparato = { id: string; endpoint: string; p256dh: string; auth: string }
type Fallo = { statusCode?: number }

async function mandar(a: Aparato, carga: string) {
  const envio = () =>
    webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, carga, {
      TTL: 60 * 60 * 24,
      urgency: 'high',
      timeout: 8000,
    })
  try {
    await envio()
  } catch (e) {
    if (!pasaSolo((e as Fallo).statusCode)) throw e
    await new Promise((listo) => setTimeout(listo, 3000))
    await envio()
  }
}

/** Las escrituras de la función no tumban el envío, pero quedan en el registro. */
async function anotar(que: string, consulta: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await consulta
  if (error) console.error(`No se pudo anotar ${que}: ${error.message}`)
}

Deno.serve(async (pedido) => {
  if (pedido.method !== 'POST') return respuesta(405, { error: 'Solo POST.' })
  if (!SECRETO || !mismaClave(pedido.headers.get('x-secreto') ?? '', SECRETO)) {
    return respuesta(401, { error: 'Sin la clave de la base.' })
  }

  const { notificacion } = await pedido.json().catch(() => ({}) as { notificacion?: unknown })
  if (typeof notificacion !== 'string' || !UUID.test(notificacion)) {
    return respuesta(400, { error: 'Falta el id del aviso.' })
  }

  const { data: aviso, error: errorAviso } = await base
    .from('notificaciones')
    .select('id, usuario_id, titulo, cuerpo, ruta, origen_id')
    .eq('id', notificacion)
    .maybeSingle()
  if (errorAviso) return respuesta(500, { error: errorAviso.message })
  if (!aviso) return respuesta(404, { error: 'El aviso no existe.' })

  const [dueno, aparatos, sinLeer] = await Promise.all([
    base.from('usuarios').select('activo').eq('id', aviso.usuario_id).maybeSingle(),
    base.from('aparatos_de_avisos').select('id, endpoint, p256dh, auth').eq('usuario_id', aviso.usuario_id),
    base
      .from('notificaciones')
      .select('id', { count: 'exact', head: true })
      .eq('usuario_id', aviso.usuario_id)
      .is('leida_en', null),
  ])
  if (dueno.error) return respuesta(500, { error: dueno.error.message })
  if (aparatos.error) return respuesta(500, { error: aparatos.error.message })
  // A quien ya no está en la empresa no le sale nada, aunque su celular siga anotado.
  if (!dueno.data?.activo) return respuesta(200, { enviados: 0, quitados: 0, fallidos: 0, omitido: 'cuenta inactiva' })

  // El servicio del navegador acepta hasta unos 4 KB cifrados: el detalle se
  // corta antes, y lo completo está en la campana. `usuario` deja que la
  // pantalla abierta con otra cuenta no abra el aviso de esta.
  const carga = JSON.stringify({
    id: aviso.id,
    usuario: aviso.usuario_id,
    titulo: String(aviso.titulo).slice(0, 200),
    cuerpo: aviso.cuerpo ? String(aviso.cuerpo).slice(0, 1200) : null,
    ruta: aviso.ruta ? String(aviso.ruta).slice(0, 300) : null,
    origen: aviso.origen_id ?? null,
    sinLeer: sinLeer.count ?? null,
  })

  const cuenta = { enviados: 0, quitados: 0, fallidos: 0 }
  const trabajo = Promise.all(
    ((aparatos.data ?? []) as Aparato[]).map(async (a) => {
      const intento = new Date().toISOString()
      if (!esServicioDeAvisos(a.endpoint)) {
        cuenta.fallidos++
        await anotar('el fallo', base.from('aparatos_de_avisos')
          .update({ ultimo_intento_en: intento, ultimo_error: 'La dirección no es de un servicio de avisos.' })
          .eq('id', a.id))
        return
      }
      try {
        await mandar(a, carga)
        cuenta.enviados++
        await anotar('el envío', base.from('aparatos_de_avisos')
          .update({ ultimo_intento_en: intento, ultimo_envio_en: new Date().toISOString(), ultimo_error: null })
          .eq('id', a.id))
      } catch (e) {
        const estado = (e as Fallo).statusCode
        if (estado === 404 || estado === 410) {
          cuenta.quitados++
          await anotar('que el aparato ya no existe', base.from('aparatos_de_avisos').delete().eq('id', a.id))
          return
        }
        cuenta.fallidos++
        await anotar('el fallo', base.from('aparatos_de_avisos')
          .update({ ultimo_intento_en: intento, ultimo_error: motivoDelFallo(estado) })
          .eq('id', a.id))
      }
    }),
  )
  const nube = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime
  if (nube) {
    nube.waitUntil(trabajo)
    return respuesta(202, { aparatos: aparatos.data?.length ?? 0 })
  }
  await trabajo
  return respuesta(200, cuenta)
})
