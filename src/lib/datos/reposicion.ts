import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { porLoQueMasSale } from '@/lib/dominio/reposicion'
import { createClient } from '@/lib/supabase/server'

/**
 * Un material de la lista de reposición (`reposicion_de_stock`, migración
 * 20261120420000): lo que hay, lo que ya viene en otras OC, su stock de
 * seguridad, cuánto salió en 90 días y cuánto comprar. Sin precios.
 */
export type MaterialParaReponer = {
  material_id: string
  codigo: string
  descripcion: string
  unidad: string | null
  almacen: string | null
  categoria: string | null
  existencia: number
  libre: number
  /** Lo que viene en OC aprobadas (o que no la necesitan) y todavía no entró al kardex. */
  en_camino: number
  /** En qué OC viene, nombradas. */
  en_camino_ocs: string | null
  /** Lo que piden otras OC que todavía esperan a Gerencia: también cuenta para no comprarlo dos veces. */
  por_aprobar: number
  por_aprobar_ocs: string | null
  stock_minimo: number | null
  compra_por_mayor: number | null
  salio_90_dias: number
  /** Cuánto comprar: 0 si lo que hay y lo que viene alcanza el mínimo. */
  comprar: number
  /** Si alguna vez pasó por el kardex. Sin eso, `existencia` es 0 porque nadie lo contó. */
  con_kardex: boolean
}

const numero = (v: unknown) => Number(v ?? 0)
const oNulo = (v: unknown) => (v == null ? null : Number(v))

/**
 * La lista de reposición, primero lo que más salió. Si no se pudo leer, lanza:
 * una lista vacía diría «nada que reponer».
 *
 * `reposicion_de_stock` da 0 tanto si se acabó como si nunca se contó. Cuáles
 * tienen kardex lo dice `stock_libre_en_almacen`, que solo trae esos y se lee
 * con el mismo permiso (`almacen.ver` o `almacen.stock`): la vista del kardex
 * le llega vacía a Logística. Se pregunta solo por los dudosos: el que tiene
 * saldo o tuvo salidas pasó por el kardex.
 */
export async function reposicionDeStock(): Promise<MaterialParaReponer[]> {
  const supabase = await createClient()
  // Un material por fila: con el catálogo entero pasa de mil, y Supabase corta en mil sin avisar.
  const { data, error } = await todasLasFilas(() => supabase.rpc('reposicion_de_stock'), ['material_id'])
  if (error) throw new Error(`No se pudo leer la reposición de stock: ${error.message}`)
  const enDuda = data.flatMap((f) => (f.material_id && numero(f.existencia) === 0 && numero(f.salio_90_dias) === 0 ? [f.material_id] : []))
  const sinKardex = new Set(enDuda)
  if (enDuda.length > 0) {
    const contados = await todasLasFilas(() => supabase.rpc('stock_libre_en_almacen', { p_materiales: enDuda }).select('material_id'), ['material_id'])
    if (contados.error) throw new Error(`No se pudo leer qué materiales tienen kardex: ${contados.error.message}`)
    for (const m of contados.data) if (m.material_id) sinKardex.delete(m.material_id)
  }
  return data.flatMap((f) =>
    f.material_id
      ? [
          {
            material_id: f.material_id,
            codigo: f.codigo ?? '',
            descripcion: f.descripcion ?? '',
            unidad: f.unidad,
            almacen: f.almacen,
            categoria: f.categoria,
            existencia: numero(f.existencia),
            libre: numero(f.libre),
            en_camino: numero(f.en_camino),
            en_camino_ocs: f.en_camino_ocs,
            por_aprobar: numero(f.por_aprobar),
            por_aprobar_ocs: f.por_aprobar_ocs,
            stock_minimo: oNulo(f.stock_minimo),
            compra_por_mayor: oNulo(f.compra_por_mayor),
            salio_90_dias: numero(f.salio_90_dias),
            comprar: numero(f.comprar),
            con_kardex: !sinKardex.has(f.material_id),
          },
        ]
      : [],
  ).sort(porLoQueMasSale)
}
