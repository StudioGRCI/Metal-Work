import 'server-only'

import { createClient } from '@/lib/supabase/server'

/** Un material que Logística dio de alta y que Almacén todavía tiene que revisar. */
export type MaterialPorRevisar = {
  id: string
  codigo: string
  descripcion: string
  especificacion: string
  categoriaId: string
  unidadId: string
  /** El código de la unidad («KG», «UND»). */
  unidad: string
  darDeAltaPor: string | null
  darDeAltaEn: string
  /** En cuántas órdenes de compra está ya: si cambia de nombre o de unidad, esas cantidades cambian con él. */
  enOrdenes: number
  /** Ya se movió en el almacén: su nombre, unidad y código no se cambian. */
  conMovimientos: boolean
  /** Ya lo piden un requerimiento, una OT o un código interno: su unidad no se cambia. */
  conPedidos: boolean
}

/**
 * Lo que Logística dio de alta y falta revisar (`materiales_por_revisar`, que exige
 * `almacen.recibir`). Viene de una función y no de la tabla: las órdenes y los
 * movimientos que dicen qué se puede corregir no los lee todo el que lee el catálogo, y
 * una cuenta hecha con lo que el RLS deja ver diría «libre» de lo que ya se movió.
 */
export async function materialesPorRevisar(): Promise<MaterialPorRevisar[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('materiales_por_revisar')
  if (error) throw new Error(`No se pudieron leer los materiales por revisar: ${error.message}`)
  return (data ?? []).map((f) => ({
    id: f.id ?? '',
    codigo: f.codigo ?? '',
    descripcion: f.descripcion ?? '',
    especificacion: f.especificacion ?? '',
    categoriaId: f.categoria_id ?? '',
    unidadId: f.unidad_id ?? '',
    unidad: f.unidad ?? '',
    darDeAltaPor: f.dado_de_alta_por ?? null,
    darDeAltaEn: f.dado_de_alta_en ?? '',
    enOrdenes: f.en_ordenes ?? 0,
    conMovimientos: f.con_movimientos === true,
    conPedidos: f.con_pedidos === true,
  }))
}
