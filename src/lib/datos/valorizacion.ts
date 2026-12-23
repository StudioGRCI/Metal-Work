import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'

export type MaterialParaValorizar = Database['public']['Functions']['materiales_para_valorizar']['Returns'][number]

/**
 * Lo que hay en almacén con su último precio de compra (y si fue con OC), el que
 * fijó Logística y el que usa el costeo. La función exige `almacen.valorizar`,
 * `almacen.ver` o `costos.ver`: Logística no lee los movimientos del almacén,
 * recibe solo esto. Se lee de mil en mil: en una sola consulta, los últimos de la
 * lista quedaban sin su precio.
 */
export async function materialesParaValorizar(): Promise<MaterialParaValorizar[]> {
  const db = await createClient()
  const { data, error } = await todasLasFilas(() => db.rpc('materiales_para_valorizar'), ['descripcion', 'material_id'])
  if (error) throw new Error(`No se pudo leer la valorización del almacén: ${error.message}`)
  return data
}

/**
 * El precio con el que el costeo valoriza una salida de hoy, tal como lo da la
 * base (`precio_de_salida`, migración 20270106120000), que usan el costeo del
 * código, el de la OT y esta pantalla: el de la última compra; si esa se anotó a
 * mano y Logística fijó un precio después, el de Logística; y si nunca se
 * compró, el que fijó Logística. No se vuelve a decidir aquí.
 */
export function precioDeCosteo(m: MaterialParaValorizar): { precio: number; moneda: 'PEN' | 'USD'; origen: 'COMPRA' | 'LOGISTICA' } | null {
  if (m.precio_costeo === null || (m.moneda_costeo !== 'PEN' && m.moneda_costeo !== 'USD')) return null
  return { precio: Number(m.precio_costeo), moneda: m.moneda_costeo, origen: m.origen_costeo === 'COMPRA' ? 'COMPRA' : 'LOGISTICA' }
}
