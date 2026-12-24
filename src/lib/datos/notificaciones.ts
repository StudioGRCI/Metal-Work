import 'server-only'

import { cache } from 'react'

import { createClient } from '@/lib/supabase/server'

export type Notificacion = {
  id: string
  titulo: string
  cuerpo: string | null
  ruta: string | null
  /** A qué fila se refiere: la campana la usa como ancla para aterrizar en ella. */
  origen_id: string | null
  leida_en: string | null
  creado_en: string
}

/**
 * Lo que a esta persona le toca saber.
 *
 * No hace falta filtrar por usuario: la política de la tabla solo deja ver las
 * propias. Filtrar acá además sería repetir la regla en dos sitios y arriesgarse
 * a que un día digan cosas distintas.
 *
 * Se traen las últimas veinte y no todas: la campana es para enterarse de lo que
 * pasó, no un archivo histórico. Lo viejo ya se leyó o ya no importa.
 */
export async function misNotificaciones(limite = 20, soloSinLeer = false): Promise<Notificacion[]> {
  const supabase = await createClient()

  let consulta = supabase
    .from('notificaciones')
    .select('id, titulo, cuerpo, ruta, origen_id, leida_en, creado_en')
    .order('creado_en', { ascending: false })
    .limit(limite)
  if (soloSinLeer) consulta = consulta.is('leida_en', null)
  const { data, error } = await consulta

  if (error) throw new Error(`No se pudieron leer los avisos: ${error.message}`)
  return (data ?? []) as Notificacion[]
}

/** Cuántas sin leer, para el número de la campana. En «Avisos» lo piden el marco y la pantalla: se cuenta una vez. */
export const avisosSinLeer = cache(async (): Promise<number> => {
  const supabase = await createClient()

  const { count, error } = await supabase
    .from('notificaciones')
    .select('id', { count: 'exact', head: true })
    .is('leida_en', null)

  if (error) throw new Error(`No se pudieron contar los avisos: ${error.message}`)
  return count ?? 0
})

export type AvisosDeLaCampana = { lista: Notificacion[]; sinLeer: number }

/**
 * Los últimos avisos y cuántos hay sin leer, para el marco de toda pantalla. Si
 * no se pueden leer devuelve `null`: la campana lo dice, y la pantalla que la
 * persona abrió sale igual.
 */
export async function avisosDeLaCampana(): Promise<AvisosDeLaCampana | null> {
  try {
    const [lista, sinLeer] = await Promise.all([misNotificaciones(), avisosSinLeer()])
    return { lista, sinLeer }
  } catch (e) {
    console.error('Campana:', e)
    return null
  }
}

export type AparatoDeAvisos = {
  id: string
  aparato: string | null
  activado_en: string
  ultimo_envio_en: string | null
  ultimo_error: string | null
  /** Si es el aparato desde el que se mira (la galleta de este navegador). */
  este: boolean
}

/**
 * Los aparatos donde esta persona activó los avisos (migración
 * 20261210200000), para quitar el que ya no usa o el celular perdido. Solo los
 * propios: la política de la tabla. La dirección se lee solo para reconocer
 * este aparato y no sale al navegador, ni las claves.
 *
 * Si la lectura falla devuelve `null`, no una lista vacía: la página de
 * avisos sigue, pero dice que no se pudo leer. Vacía, quien perdió el celular
 * creería que ya no le llega nada.
 */
export async function misAparatosDeAvisos(direccionDeEste: string | null): Promise<AparatoDeAvisos[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('aparatos_de_avisos')
    .select('id, aparato, endpoint, activado_en, ultimo_envio_en, ultimo_error')
    .order('activado_en', { ascending: true })
  if (error) {
    console.error(`No se pudieron leer los aparatos de avisos: ${error.message}`)
    return null
  }
  return (data ?? []).map(({ endpoint, ...fila }) => ({ ...fila, este: endpoint === direccionDeEste }))
}
