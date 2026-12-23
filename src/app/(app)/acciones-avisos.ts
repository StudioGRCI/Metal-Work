'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { compilacionDelServidor, esDeOtroDespliegue } from '@/lib/compilacion'
import { destinoAviso } from '@/lib/dominio/destino-aviso'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/** `destino`: adónde lleva el aviso ahora (`marcarAvisoLeido`). */
type Leido = ResultadoAccion<{ otroDespliegue: boolean; destino?: string | null }>

/**
 * Pone al día la campana y la lista con lo leído, salvo en una pantalla de otro
 * despliegue (`deLaPestana`): ahí Next no repinta, recarga el documento entero,
 * y «Marcar todos leídos» se llevaba el reporte diario a medio llenar y dejaba
 * suelta su foto (trigesimoprimera pasada). Entonces lo leído lo pinta la
 * propia pestaña (`useAvisos`).
 */
function ponerAlDia(deLaPestana: unknown): { otroDespliegue: boolean } {
  const otroDespliegue = esDeOtroDespliegue(deLaPestana)
  if (!otroDespliegue) revalidatePath('/', 'layout')
  return { otroDespliegue }
}

/**
 * Marcar un aviso como leído.
 *
 * No se le pasa el usuario: la política de la tabla solo deja tocar los propios,
 * así que un identificador ajeno no encuentra fila. Se pide `select` de vuelta
 * justamente para notarlo —un UPDATE que no afecta a nadie no es un error en
 * Postgres, y sin esto la pantalla diría «listo» sin haber hecho nada—.
 *
 * Devuelve adónde lleva ahora: el enlace de un aviso sin leer cambia si se
 * corrige el código de su unidad (migración 20270103100000), y la campana ya
 * pintada o el aviso que salió al celular abrían el código de antes.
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
    .select('ruta, origen_id')
    .maybeSingle()

  if (error) return { ok: false, error: mensajeDeError(error) }
  let aviso = data
  // Sin fila puede ser que ya estuviera leído, que no es un fallo.
  if (!aviso) {
    const { data: existente, error: consultaError } = await supabase.from('notificaciones').select('leida_en, ruta, origen_id').eq('id', id).maybeSingle()
    if (consultaError) return { ok: false, error: mensajeDeError(consultaError) }
    if (!existente?.leida_en) return { ok: false, error: 'Este aviso ya no está disponible para tu cuenta.' }
    aviso = existente
  }

  const { otroDespliegue } = ponerAlDia(deLaPestana)
  return { ok: true, datos: { otroDespliegue, destino: destinoAviso(aviso.ruta, aviso.origen_id) } }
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

  return { ok: true, datos: ponerAlDia(deLaPestana) }
}

// ------------------------------------------------------------------ los avisos en el celular
const direccion = z.string().startsWith('https://').max(1000)
const esquemaAparato = z.object({
  endpoint: direccion,
  p256dh: z.string().min(20).max(200),
  auth: z.string().min(8).max(100),
  aparato: z.string().max(120).nullable(),
})
const SIN_DIRECCION = 'El navegador no dio la dirección de este celular. Vuelve a cargar la pantalla.'

/**
 * Pone al día la lista de aparatos de /avisos, salvo desde una pantalla de otro
 * despliegue: ahí Next no repinta, recarga el documento entero, y «Activar» sale
 * desde «Más» o la banda de arriba, encima de cualquier pantalla a medio llenar.
 */
function ponerAlDiaLaLista(deLaPestana: unknown) {
  if (!esDeOtroDespliegue(deLaPestana)) revalidatePath('/avisos')
}

/**
 * Anota el aparato donde esta persona activó los avisos (migración
 * 20261210200000). La cuenta la pone la base, no el navegador: si el aparato
 * era de otra cuenta, pasa a esta solo con su misma clave.
 */
export async function guardarAparatoDeAvisos(
  datos: z.input<typeof esquemaAparato>,
  deLaPestana?: string | null,
): Promise<ResultadoAccion<{ id: string }>> {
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
  ponerAlDiaLaLista(deLaPestana)
  return { ok: true, datos: { id: data } }
}

export type EstadoDelAparato = {
  /** Si este aparato está anotado a nombre de la cuenta de la sesión. */
  anotado: boolean
  ultimoIntentoEn: string | null
  ultimoEnvioEn: string | null
  ultimoError: string | null
}

/**
 * Cómo está este aparato en la base: si es de esta cuenta y cómo le fue al
 * último envío. Solo lee, y solo lo propio (la política de la tabla). Lo usa
 * el bloque para no decir «activo» si la base ya lo quitó, y la prueba para
 * decir si de verdad salió.
 */
export async function estadoDelAparatoDeAvisos(endpoint: string): Promise<ResultadoAccion<EstadoDelAparato>> {
  await exigirSesion()
  if (!direccion.safeParse(endpoint).success) return { ok: false, error: SIN_DIRECCION }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('aparatos_de_avisos')
    .select('ultimo_intento_en, ultimo_envio_en, ultimo_error')
    .eq('endpoint', endpoint)
    .maybeSingle()
  if (error) return { ok: false, error: mensajeDeError(error) }
  return {
    ok: true,
    datos: {
      anotado: Boolean(data),
      ultimoIntentoEn: data?.ultimo_intento_en ?? null,
      ultimoEnvioEn: data?.ultimo_envio_en ?? null,
      ultimoError: data?.ultimo_error ?? null,
    },
  }
}

/**
 * Deja de mandarle avisos a este aparato. Uno de otra cuenta no se toca, y no
 * encontrarlo no es un fallo: lo que se pedía ya es así.
 */
export async function quitarAparatoDeAvisos(endpoint: string, deLaPestana?: string | null): Promise<ResultadoAccion> {
  await exigirSesion()
  if (!direccion.safeParse(endpoint).success) return { ok: false, error: SIN_DIRECCION }
  const supabase = await createClient()
  const { error } = await supabase.rpc('quitar_aparato_de_avisos', { p_endpoint: endpoint })
  if (error) return { ok: false, error: mensajeDeError(error) }
  ponerAlDiaLaLista(deLaPestana)
  return { ok: true }
}

/**
 * Quita uno de sus aparatos desde la lista de /avisos: el celular perdido o el
 * que ya no usa. La base solo encuentra los de la cuenta de la sesión; si no
 * lo encuentra, ya no estaba. No repinta: la lista lo saca ella misma y dice
 * que se quitó (repintada, la tarjeta se iba con el aviso cuando era el último).
 */
export async function quitarAparatoDeAvisosPorId(id: string): Promise<ResultadoAccion> {
  await exigirSesion()
  if (!z.guid().safeParse(id).success) return { ok: false, error: 'No se reconoce ese aparato. Vuelve a cargar la pantalla.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('quitar_aparato_de_avisos_por_id', { p_id: id })
  if (error) return { ok: false, error: mensajeDeError(error) }
  return { ok: true }
}

/**
 * Suelta el aparato que se tiene en la mano, sea de la cuenta que sea: en el
 * celular compartido, cuando la cuenta anterior no salió. La prueba de que se
 * lo tiene es su dirección con su clave `auth`, que solo da este navegador.
 */
export async function soltarAparatoDeAvisos(endpoint: string, auth: string): Promise<ResultadoAccion> {
  await exigirSesion()
  if (!direccion.safeParse(endpoint).success || typeof auth !== 'string' || auth.length < 8 || auth.length > 100) {
    return { ok: false, error: SIN_DIRECCION }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc('soltar_aparato_de_avisos', { p_endpoint: endpoint, p_auth: auth })
  if (error) return { ok: false, error: mensajeDeError(error) }
  return { ok: true }
}

/**
 * La persona se manda un aviso de prueba a este aparato. Devuelve cuándo nació
 * el aviso, para que la pantalla mire si el envío de después salió o falló.
 */
export async function probarAvisoEnElCelular(
  endpoint: string,
  deLaPestana?: string | null,
): Promise<ResultadoAccion<{ otroDespliegue: boolean; desde: string }>> {
  await exigirSesion()
  if (!direccion.safeParse(endpoint).success) return { ok: false, error: SIN_DIRECCION }
  const supabase = await createClient()
  const { data: id, error } = await supabase.rpc('probar_aviso_en_el_celular', { p_endpoint: endpoint })
  if (error) return { ok: false, error: mensajeDeError(error) }
  const { data: aviso, error: errorAviso } = await supabase.from('notificaciones').select('creado_en').eq('id', id).maybeSingle()
  if (errorAviso || !aviso) return { ok: false, error: 'Se pidió el aviso de prueba, pero no se pudo leer. Mira la campana.' }
  return { ok: true, datos: { ...ponerAlDia(deLaPestana), desde: aviso.creado_en } }
}
