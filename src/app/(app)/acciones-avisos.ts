'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { compilacionDelServidor, esDeOtroDespliegue } from '@/lib/compilacion'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

type Leido = ResultadoAccion<{ otroDespliegue: boolean }>

/**
 * Pone al día la campana y la lista con lo leído, salvo en una pantalla de otro
 * despliegue (`deLaPestana`): ahí Next no repinta, recarga el documento entero,
 * y «Marcar todos leídos» se llevaba el reporte diario a medio llenar y dejaba
 * suelta su foto (trigesimoprimera pasada). Entonces lo leído lo pinta la
 * propia pestaña (`useAvisos`).
 */
function ponerAlDia(deLaPestana: unknown): Leido {
  const otroDespliegue = esDeOtroDespliegue(deLaPestana)
  if (!otroDespliegue) revalidatePath('/', 'layout')
  return { ok: true, datos: { otroDespliegue } }
}

/**
 * Marcar un aviso como leído.
 *
 * No se le pasa el usuario: la política de la tabla solo deja tocar los propios,
 * así que un identificador ajeno no encuentra fila. Se pide `select` de vuelta
 * justamente para notarlo —un UPDATE que no afecta a nadie no es un error en
 * Postgres, y sin esto la pantalla diría «listo» sin haber hecho nada—.
 */
export async function marcarAvisoLeido(id: string, deLaPestana?: string | null): Promise<Leido> {
  await exigirSesion()
  if (!z.guid().safeParse(id).success) return { ok: false, error: 'El aviso no es válido.' }
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('notificaciones')
    .update({ leida_en: new Date().toISOString() })
    .eq('id', id)
    .is('leida_en', null)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: mensajeDeError(error) }
  // Sin fila puede ser que ya estuviera leído, que no es un fallo.
  if (!data) {
    const { data: existente, error: consultaError } = await supabase.from('notificaciones').select('id, leida_en').eq('id', id).maybeSingle()
    if (consultaError) return { ok: false, error: mensajeDeError(consultaError) }
    if (!existente?.leida_en) return { ok: false, error: 'Este aviso ya no está disponible para tu cuenta.' }
  }

  return ponerAlDia(deLaPestana)
}

/**
 * Cuántos avisos sin leer tiene esta cuenta ahora mismo, y de qué despliegue es
 * el servidor. Lo pregunta la pantalla cada minuto y al volver
 * (`RefrescoAlVolver`) para saber si vale la pena repintar, y si todavía se
 * puede: es una cuenta de cabecera, no trae filas.
 *
 * Con otro nombre que la de antes (`contarAvisosSinLeer`, que devolvía solo el
 * número): una pestaña de antes de este cambio llamaba a la misma acción, el
 * objeto siempre era distinto de su número y la recargaba entera en el primer
 * minuto. Ahora esa pestaña recibe que la acción no existe, y lo calla
 * (trigesimoprimera pasada).
 */
export async function contarAvisosYDespliegue(): Promise<{ sinLeer: number; compilacion: string | null }> {
  await exigirSesion()
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('notificaciones')
    .select('id', { count: 'exact', head: true })
    .is('leida_en', null)
  if (error) throw new Error(mensajeDeError(error))
  return { sinLeer: count ?? 0, compilacion: compilacionDelServidor() }
}

/** Todos de una vez, que es lo que se hace después de mirarlos por encima. */
export async function marcarTodosLeidos(deLaPestana?: string | null): Promise<Leido> {
  await exigirSesion()
  const supabase = await createClient()

  const { error } = await supabase
    .from('notificaciones')
    .update({ leida_en: new Date().toISOString() })
    .is('leida_en', null)

  if (error) return { ok: false, error: mensajeDeError(error) }

  return ponerAlDia(deLaPestana)
}

// ------------------------------------------------------------------ los avisos en el celular
const esquemaAparato = z.object({
  endpoint: z.string().startsWith('https://').max(1000),
  p256dh: z.string().min(20).max(200),
  auth: z.string().min(8).max(100),
  aparato: z.string().max(120).nullable(),
})

/**
 * Anota el aparato donde esta persona activó los avisos (migración
 * 20261209100000). La cuenta la pone la base, no el navegador: si el aparato
 * era de otra cuenta, pasa a esta.
 */
export async function guardarAparatoDeAvisos(datos: z.input<typeof esquemaAparato>): Promise<ResultadoAccion<{ id: string }>> {
  await exigirSesion()
  const leido = esquemaAparato.safeParse(datos)
  if (!leido.success) return { ok: false, error: 'El navegador no dio una dirección válida para los avisos. Vuelve a intentarlo.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('guardar_aparato_de_avisos', {
    p_endpoint: leido.data.endpoint,
    p_p256dh: leido.data.p256dh,
    p_auth: leido.data.auth,
    p_aparato: leido.data.aparato,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: 'No se pudo anotar este celular. Vuelve a intentarlo.' }
  return { ok: true, datos: { id: data } }
}

/**
 * Deja de mandarle avisos a este aparato. Uno de otra cuenta no se toca, y no
 * encontrarlo no es un fallo: lo que se pedía ya es así.
 */
export async function quitarAparatoDeAvisos(endpoint: string): Promise<ResultadoAccion> {
  await exigirSesion()
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > 1000) {
    return { ok: false, error: 'El navegador no dio la dirección de este celular.' }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc('quitar_aparato_de_avisos', { p_endpoint: endpoint })
  if (error) return { ok: false, error: mensajeDeError(error) }
  return { ok: true }
}

/** La persona se manda un aviso de prueba, para ver que le llega al celular. */
export async function probarAvisoEnElCelular(deLaPestana?: string | null): Promise<Leido> {
  await exigirSesion()
  const supabase = await createClient()
  const { error } = await supabase.rpc('probar_aviso_en_el_celular')
  if (error) return { ok: false, error: mensajeDeError(error) }
  return ponerAlDia(deLaPestana)
}
