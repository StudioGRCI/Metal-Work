import 'server-only'

import { loQueFaltaDeLaFicha } from '@/lib/dominio/ficha-tecnica'
import { createClient } from '@/lib/supabase/server'

export type Adjunto = {
  id: string
  orden_id: string
  tipo: 'ORDEN' | 'CRONOGRAMA' | 'FICHA_VEHICULO'
  /** Solo en la ficha técnica: MEDIDAS o VISTAS. */
  parte: string | null
  nombre_archivo: string
  ruta_storage: string
  mime_type: string | null
  tamano_bytes: number | null
  subido_por: string | null
  creado_en: string
  /** Enlace temporal para abrirlo: el bucket es privado. */
  url: string | null
}

/**
 * Los archivos de una orden —el PDF de la orden y el Excel del cronograma—, el
 * más reciente primero, cada uno con su enlace para abrirlo (migración 099).
 */
export async function adjuntosDeOrden(ordenId: string): Promise<Adjunto[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ot_adjuntos')
    .select('id, orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, creado_en')
    .eq('orden_id', ordenId)
    .order('creado_en', { ascending: false })
    .limit(50)

  if (error) throw new Error(`No se pudieron leer los archivos de la orden: ${error.message}`)
  const filas = data ?? []
  if (filas.length === 0) return []

  // Sin enlaces la lista igual sirve: se ve qué hay aunque no se pueda abrir.
  const { data: firmados } = await supabase.storage
    .from('adjuntos-ot')
    .createSignedUrls(
      filas.map((f) => f.ruta_storage),
      600,
    )
  const enlaces = new Map((firmados ?? []).map((f) => [f.path, f.signedUrl]))

  return filas.map((f) => ({
    ...f,
    tipo: f.tipo as Adjunto['tipo'],
    url: enlaces.get(f.ruta_storage) ?? null,
  }))
}

/**
 * Si la orden ya tiene su PDF, lo pueda abrir quien mira o no: el PDF lo abren
 * Diseño, Supervisión de Producción, Maestranza y Acabados y quien lo subió
 * (migración 20261017402000); Gerencia necesita saber que está para aprobarla.
 */
export async function ordenTienePdf(ordenId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('orden_tiene_pdf', { p_orden: ordenId })
  if (error) throw new Error(`No se pudo saber si la orden tiene su PDF: ${error.message}`)
  return data === true
}

/**
 * Otra OT sin anular de la misma unidad que ya tiene la ficha técnica completa
 * (medidas generales y vistas). La ficha es de la unidad y basta una OT que la
 * tenga (migración 20261203200000): así la orden no dice «Diseño todavía no la
 * adjunta» cuando está en otra. Con los permisos de quien mira: si no ve esa
 * otra OT, no se le nombra.
 */
export async function fichaCompletaEnOtraOrden(ordenId: string, unidadId: string): Promise<{ id: string; numero: string } | null> {
  const supabase = await createClient()
  const { data: otras, error } = await supabase
    .from('ordenes_trabajo')
    .select('id, numero')
    .eq('unidad_id', unidadId)
    .neq('id', ordenId)
    .neq('estado', 'ANULADA')
    .order('creado_en', { ascending: false })
    .limit(20)
  if (error) throw new Error(`No se pudieron leer las otras órdenes de la unidad: ${error.message}`)
  if (!otras || otras.length === 0) return null
  const { data: partes, error: errorPartes } = await supabase
    .from('ot_adjuntos')
    .select('orden_id, parte')
    .in('orden_id', otras.map((o) => o.id))
    .eq('tipo', 'FICHA_VEHICULO')
    .limit(500)
  if (errorPartes) throw new Error(`No se pudo leer la ficha técnica de las otras órdenes de la unidad: ${errorPartes.message}`)
  return otras.find((o) => loQueFaltaDeLaFicha((partes ?? []).filter((p) => p.orden_id === o.id).map((p) => p.parte)) === null) ?? null
}
