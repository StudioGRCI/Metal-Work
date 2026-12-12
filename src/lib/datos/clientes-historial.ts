import 'server-only'

import { esClasificacion, type ClasificacionCliente } from '@/lib/dominio/clasificacion-cliente'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { createClient } from '@/lib/supabase/server'

/**
 * El histórico de un cliente (pedido 37 de Administración): sus unidades en
 * fabricación, entregadas y en total, las del periodo, las garantías y las
 * cotizaciones, el primer vínculo comercial, la última compra y su
 * clasificación. Lo calcula `clientes_historial` (migración 20261216100000),
 * sin montos, para quien ve los clientes. «Unidades» son OT: cada una, una
 * unidad que entró a trabajarse. Las cotizaciones, solo las que quien pregunta
 * puede ver.
 */
export type HistorialDeCliente = {
  cliente_id: string
  en_fabricacion: number
  entregadas: number
  total: number
  en_el_periodo: number
  recientes: number
  garantias: number
  cotizaciones: number
  primer_vinculo: string | null
  ultima_compra: string | null
  clasificacion: ClasificacionCliente
}

/**
 * `clientes`: solo esos (una página de la lista, o la ficha de uno). Sin ellos,
 * todos, de mil en mil: Supabase corta cada respuesta en mil filas sin avisar,
 * y con una cartera más grande la clasificación se saltaba clientes.
 */
export async function historialDeClientes(
  opciones: { desde?: string | null; hasta?: string | null; clientes?: string[] } = {},
): Promise<Map<string, HistorialDeCliente>> {
  const mapa = new Map<string, HistorialDeCliente>()
  if (opciones.clientes && opciones.clientes.length === 0) return mapa
  const supabase = await createClient()
  const argumentos = {
    p_desde: opciones.desde ?? null,
    p_hasta: opciones.hasta ?? null,
    p_clientes: opciones.clientes ?? null,
  }
  const { data, error } = opciones.clientes
    ? await supabase.rpc('clientes_historial', argumentos)
    : await todasLasFilas(() => supabase.rpc('clientes_historial', argumentos), ['cliente_id'])
  if (error) throw new Error(`No se pudo leer el histórico de los clientes: ${error.message}`)
  for (const f of data ?? []) {
    // Sin clasificación, el puesto no ve las OT: no hay histórico que mostrar (las pantallas ya no lo piden).
    if (!f.cliente_id || !esClasificacion(f.clasificacion)) continue
    mapa.set(f.cliente_id, {
      cliente_id: f.cliente_id,
      en_fabricacion: f.unidades_en_fabricacion ?? 0,
      entregadas: f.unidades_entregadas ?? 0,
      total: f.unidades_total ?? 0,
      en_el_periodo: f.unidades_en_el_periodo ?? 0,
      recientes: f.unidades_recientes ?? 0,
      garantias: f.garantias ?? 0,
      cotizaciones: f.cotizaciones ?? 0,
      primer_vinculo: f.primer_vinculo,
      ultima_compra: f.ultima_compra,
      clasificacion: f.clasificacion,
    })
  }
  return mapa
}

/** La regla de la clasificación vigente: cuántas unidades en cuántos meses hacen a un cliente frecuente. */
export async function reglaDeClasificacion(): Promise<{ umbral: number; meses: number }> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('clientes_regla_clasificacion').select('umbral_frecuente, meses').eq('unica', true).maybeSingle()
  if (error) throw new Error(`No se pudo leer la regla de la clasificación: ${error.message}`)
  return { umbral: data?.umbral_frecuente ?? 3, meses: data?.meses ?? 12 }
}
