import 'server-only'

import { cache } from 'react'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { esDiaDeCambio, type DiaSinCambio } from '@/lib/dominio/tipo-de-cambio'
import { createClient } from '@/lib/supabase/server'

/**
 * Si hoy todavía espera su cambio: de lunes a viernes, sin contar feriados. La
 * base solo se consulta el día en que se pide, y el feriado solo si falta.
 */
export async function faltaElCambioDe(hoy: string): Promise<boolean> {
  if (!esDiaDeCambio(hoy)) return false
  const supabase = await createClient()
  const { count, error } = await supabase.from('tipos_de_cambio').select('id', { count: 'exact', head: true }).eq('fecha', hoy)
  if (error) throw new Error(`No se pudo leer el cambio de hoy: ${error.message}`)
  if ((count ?? 0) > 0) return false
  const laborable = await supabase.rpc('es_laborable', { p_fecha: hoy })
  if (laborable.error) throw new Error(`No se pudo saber si hoy es feriado: ${laborable.error.message}`)
  return laborable.data === true
}

/**
 * Los días pasados con documentos en dólares y sin cambio, del más antiguo al
 * más reciente (migración 20270109100000). La función pide
 * `tesoreria.tipo_cambio`: quien solo lo consulta no la llama. Mientras la base
 * no la tiene (el despliegue llega antes que la migración) va sin días: si no,
 * se caía también el formulario con que se registra el cambio. Una vez por
 * petición: la piden el globo del menú y la pantalla.
 */
export const diasSinCambio = cache(async (): Promise<DiaSinCambio[]> => {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(() => supabase.rpc('dias_sin_cambio'), ['fecha'])
  if (error) {
    if (error.code === 'PGRST202') return []
    throw new Error(`No se pudo leer qué días esperan su cambio: ${error.message}`)
  }
  return data.flatMap((d) =>
    d.fecha
      ? [{ fecha: d.fecha, facturas: d.facturas ?? 0, cotizaciones: d.cotizaciones ?? 0, ordenes: d.ordenes ?? 0, servicios: d.servicios ?? 0, gastos: d.gastos ?? 0 }]
      : [],
  )
})

/** Todos los cambios registrados, del más reciente al más antiguo. */
export async function cambiosRegistrados() {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.from('tipos_de_cambio').select('id, fecha, compra, venta, fuente'),
    ['fecha.desc', 'id'],
  )
  if (error) throw new Error(`No se pudo leer el tipo de cambio: ${error.message}`)
  return data
}
