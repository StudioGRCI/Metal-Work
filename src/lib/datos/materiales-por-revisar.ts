import 'server-only'

import { unaVez } from '@/lib/datos/una-vez'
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
  /** Lo que se confirma, para compararlo con cómo quedó (`materialesRecienRevisados`). */
  muestra: string
}

/** Cómo quedó el que Almacén revisó: confirmado, o de baja porque se unió al que ya estaba. */
export type MaterialRevisado = 'CONFIRMADO' | 'DE_BAJA'

/** Lo que se confirma de un material, en un texto que se compara: dice si otro lo corrigió antes de confirmarlo. */
const loQueSeConfirma = (m: { codigo: string; descripcion: string; especificacion: string; categoriaId: string; unidadId: string }) =>
  JSON.stringify([m.codigo, m.descripcion, m.especificacion, m.categoriaId, m.unidadId])

/**
 * Lo que Logística dio de alta y falta revisar (`materiales_por_revisar`, que exige
 * `almacen.recibir`). Viene de una función y no de la tabla: las órdenes y los
 * movimientos que dicen qué se puede corregir no los lee todo el que lee el catálogo, y
 * una cuenta hecha con lo que el RLS deja ver diría «libre» de lo que ya se movió.
 */
export async function materialesPorRevisar(): Promise<MaterialPorRevisar[]> {
  const { data, error } = await unaVez('materiales_por_revisar')
  if (error) throw new Error(`No se pudieron leer los materiales por revisar: ${error.message}`)
  return (data ?? []).map((f) => {
    const m = {
      id: f.id ?? '',
      codigo: f.codigo ?? '',
      descripcion: f.descripcion ?? '',
      especificacion: f.especificacion ?? '',
      categoriaId: f.categoria_id ?? '',
      unidadId: f.unidad_id ?? '',
    }
    return {
      ...m,
      unidad: f.unidad ?? '',
      darDeAltaPor: f.dado_de_alta_por ?? null,
      darDeAltaEn: f.dado_de_alta_en ?? '',
      enOrdenes: f.en_ordenes ?? 0,
      conMovimientos: f.con_movimientos === true,
      conPedidos: f.con_pedidos === true,
      muestra: loQueSeConfirma(m),
    }
  })
}

/**
 * Cómo quedaron los materiales que Almacén revisó en las últimas 24 horas, por su id: el
 * que estaba a la vista y revisó otra persona lo dice en su sitio (`ListaQueSeDecide`).
 */
export async function materialesRecienRevisados(): Promise<Record<string, { estado: MaterialRevisado; muestra: string }>> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('materiales')
    .select('id, codigo, descripcion, especificacion_tecnica, categoria_id, unidad_medida_id, activo')
    .gte('revisado_en', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .order('revisado_en', { ascending: false })
  if (error) throw new Error(`No se pudo leer cómo quedaron los materiales revisados: ${error.message}`)
  return Object.fromEntries(
    (data ?? []).map((m) => [
      m.id,
      {
        estado: m.activo ? 'CONFIRMADO' : 'DE_BAJA',
        muestra: loQueSeConfirma({
          codigo: m.codigo,
          descripcion: m.descripcion,
          especificacion: m.especificacion_tecnica ?? '',
          categoriaId: m.categoria_id,
          unidadId: m.unidad_medida_id,
        }),
      } as const,
    ]),
  )
}
