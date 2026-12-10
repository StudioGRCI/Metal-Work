/**
 * Manda al celular cada aviso nuevo de la campana (migración 20261209100000).
 *
 * La base la llama con pg_net después del commit de cada aviso de una persona
 * que activó los avisos en algún aparato, y le pasa solo el id del aviso. Esta
 * función lo lee con su propia llave, lo manda a cada aparato de esa persona
 * con las claves VAPID del sistema y anota cómo le fue:
 *
 *   - entregado al servicio del navegador → `ultimo_envio_en`;
 *   - el aparato ya no existe (404 o 410: desinstaló la app, borró los datos
 *     del navegador o quitó el permiso) → se quita, para no seguir intentando;
 *   - cualquier otro fallo → `ultimo_error`, y el aviso sigue en la campana.
 *
 * No se llama desde el navegador: exige la clave `x-secreto`, que vive en el
 * Vault de la base y en los secretos de la función, nunca en el repositorio.
 * Se despliega sin verificación de JWT (`--no-verify-jwt`) por eso mismo.
 *
 * Secretos que necesita: AVISOS_SECRETO, VAPID_PUBLICA, VAPID_PRIVADA y
 * VAPID_CONTACTO. SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
 */
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const SECRETO = Deno.env.get('AVISOS_SECRETO') ?? ''
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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

type Aparato = { id: string; endpoint: string; p256dh: string; auth: string }
type Fallo = { statusCode?: number; body?: string; message?: string }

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
    .select('id, usuario_id, titulo, cuerpo')
    .eq('id', notificacion)
    .maybeSingle()
  if (errorAviso) return respuesta(500, { error: errorAviso.message })
  if (!aviso) return respuesta(404, { error: 'El aviso no existe.' })

  const [aparatos, sinLeer] = await Promise.all([
    base.from('aparatos_de_avisos').select('id, endpoint, p256dh, auth').eq('usuario_id', aviso.usuario_id),
    base
      .from('notificaciones')
      .select('id', { count: 'exact', head: true })
      .eq('usuario_id', aviso.usuario_id)
      .is('leida_en', null),
  ])
  if (aparatos.error) return respuesta(500, { error: aparatos.error.message })

  // El servicio del navegador acepta hasta unos 4 KB cifrados: el detalle se
  // corta antes, y lo completo está en la campana.
  const carga = JSON.stringify({
    id: aviso.id,
    titulo: String(aviso.titulo).slice(0, 200),
    cuerpo: aviso.cuerpo ? String(aviso.cuerpo).slice(0, 1500) : null,
    sinLeer: sinLeer.count ?? null,
  })

  const cuenta = { enviados: 0, quitados: 0, fallidos: 0 }
  await Promise.all(
    ((aparatos.data ?? []) as Aparato[]).map(async (a) => {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, carga, {
          TTL: 60 * 60 * 24,
          urgency: 'high',
        })
        cuenta.enviados++
        await base.from('aparatos_de_avisos').update({ ultimo_envio_en: new Date().toISOString(), ultimo_error: null }).eq('id', a.id)
      } catch (e) {
        const fallo = e as Fallo
        if (fallo.statusCode === 404 || fallo.statusCode === 410) {
          cuenta.quitados++
          await base.from('aparatos_de_avisos').delete().eq('id', a.id)
          return
        }
        cuenta.fallidos++
        const motivo = `${fallo.statusCode ?? ''} ${fallo.body ?? fallo.message ?? 'sin detalle'}`.trim().slice(0, 300)
        await base.from('aparatos_de_avisos').update({ ultimo_error: motivo }).eq('id', a.id)
      }
    }),
  )

  return respuesta(200, cuenta)
})
