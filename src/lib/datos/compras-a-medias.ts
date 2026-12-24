import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import type { MaterialDeLaCompra } from '@/lib/dominio/compra-a-medias'
import { createClient } from '@/lib/supabase/server'

/**
 * Para qué requerimientos abiertos compra cada línea de esas OC, con lo que quedó
 * aparte de ella y todavía no compra nadie; o solo las líneas que compran menos de
 * lo que piden (`insumos_de_las_compras`, migración 20270122120000, permiso
 * `compras.crear`: a cada quien, lo que puede comprar). Por OC.
 */
export async function insumosDeLasCompras(ids: string[], soloAMedias: boolean): Promise<Map<string, MaterialDeLaCompra[]>> {
  if (ids.length === 0) return new Map()
  const supabase = await createClient()
  // Cada insumo sale una sola vez: su línea ordena sin empates.
  const { data, error } = await todasLasFilas(() => supabase.rpc('insumos_de_las_compras', { p_compras: ids, p_solo_a_medias: soloAMedias }), ['linea_id'])
  if (error) throw new Error(`No se pudo leer para quién compra cada orden: ${error.message}`)
  const porDetalle = new Map<string, MaterialDeLaCompra & { compraId: string }>()
  for (const f of data) {
    // La función los da siempre; los tipos generados no lo saben.
    if (!f.detalle_id || !f.orden_compra_id || !f.requerimiento) continue
    const m: MaterialDeLaCompra & { compraId: string } = porDetalle.get(f.detalle_id) ?? {
      compraId: f.orden_compra_id,
      detalle: f.detalle_id,
      material: f.material ?? 'Material',
      unidad: f.unidad ?? '',
      compra: Number(f.compra ?? 0),
      corto: f.corto === null ? null : Number(f.corto),
      insumos: [],
    }
    m.insumos.push({ requerimiento: f.requerimiento, item: f.item ?? 0, area: f.area ?? 'sin área', deOficina: f.tipo === 'ADMINISTRACION', falta: Number(f.falta), aparte: Boolean(f.aparte), turno: f.turno ?? 0 })
    porDetalle.set(f.detalle_id, m)
  }
  const porCompra = new Map<string, MaterialDeLaCompra[]>()
  for (const { compraId, ...m } of [...porDetalle.values()].sort((a, b) => a.material.localeCompare(b.material, 'es'))) {
    porCompra.set(compraId, [...(porCompra.get(compraId) ?? []), m])
  }
  return porCompra
}
