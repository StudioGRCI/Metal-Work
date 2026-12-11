import 'server-only'

import { ESTADOS_ABIERTOS, conAvanceDelCodigo, type EstadoOrden, type PrioridadOrden, type ResumenOrden } from '@/lib/datos/ordenes'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { createClient } from '@/lib/supabase/server'

/** La venta de la cotización de la OT: una cotización de varias unidades la comparten sus OT. */
export type VentaDeLaOt = { cotizacion: string; numero: string | null; monto: number | null; moneda: 'PEN' | 'USD'; unidades: number }

/** Lo que el reporte pinta, y nada más: el select es explícito. */
const COLUMNAS =
  'id, numero, estado, prioridad, tipo_trabajo, cliente_id, cliente, unidad_id, placa, tipo_carroceria, descripcion, fecha_registro, fecha_entrega_comprometida, avance_porcentaje, dias_atraso, codigo_interno, numero_chasis, marca, modelo, abierta_en_taller, creado_en' as const

type FilaDelResumen = Pick<
  ResumenOrden,
  | 'id' | 'numero' | 'estado' | 'prioridad' | 'tipo_trabajo' | 'cliente_id' | 'cliente' | 'unidad_id' | 'placa' | 'tipo_carroceria' | 'descripcion'
  | 'fecha_registro' | 'fecha_entrega_comprometida' | 'avance_porcentaje' | 'dias_atraso' | 'codigo_interno' | 'numero_chasis'
  | 'marca' | 'modelo' | 'abierta_en_taller' | 'creado_en'
>

export type OrdenDelReporte = FilaDelResumen & { avance_del_codigo: string | null; venta: VentaDeLaOt | null }

const TOPE = 2000
/** Cuántos id van en una consulta `in`: van en la dirección, que tiene su largo. */
const POR_TANDA = 150

/**
 * Las OT registradas en un periodo, para el reporte en Excel o PDF
 * (observaciones de Administración, pedido 7, 2026-12-10): por su fecha de
 * registro, con los filtros y la búsqueda de la lista, hasta 2000. El
 * RLS decide cuáles ve quien lo pide, como en la lista. La venta de su
 * cotización solo con `comercial` (quien la ve en la OT), y solo la aprobada.
 */
export async function ordenesDelPeriodo(
  primerDia: string,
  ultimoDia: string,
  filtros: { estado?: EstadoOrden | 'ABIERTAS'; prioridad?: PrioridadOrden; atrasadas?: boolean; busqueda?: string },
  comercial: boolean,
): Promise<{ filas: OrdenDelReporte[]; tope: boolean }> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => {
      let consulta = supabase.from('ot_resumen').select(COLUMNAS).gte('fecha_registro', primerDia).lte('fecha_registro', ultimoDia)
      if (filtros.estado === 'ABIERTAS') consulta = consulta.in('estado', ESTADOS_ABIERTOS)
      else if (filtros.estado) consulta = consulta.eq('estado', filtros.estado)
      // Como la lista: sin filtro, las anuladas no salen.
      else consulta = consulta.neq('estado', 'ANULADA')
      // La prioridad y «Con atraso», también como la lista.
      if (filtros.prioridad) consulta = consulta.eq('prioridad', filtros.prioridad)
      if (filtros.atrasadas) consulta = consulta.gt('dias_atraso', 0)
      return consulta
    },
    ['fecha_registro', 'creado_en', 'id'],
  )
  if (error) throw new Error(`No se pudieron leer las órdenes del periodo: ${error.message}`)

  const palabras = palabrasDeBusqueda(filtros.busqueda)
  const halladas = (data as FilaDelResumen[]).filter((o) => coincide(palabras, [o.numero, o.cliente, o.placa, o.codigo_interno, o.descripcion]))
  const recortadas = halladas.slice(0, TOPE)
  const conAvance = await conAvanceDelCodigo(recortadas)
  const ventas = comercial ? await ventasDeLasOrdenes(conAvance.flatMap((o) => (o.id ? [o.id] : []))) : new Map<string, VentaDeLaOt>()
  return {
    tope: halladas.length > TOPE,
    filas: conAvance.map((o) => ({ ...o, venta: (o.id && ventas.get(o.id)) || null })),
  }
}

/** La cotización de cada OT y su venta aprobada, de a tandas. */
async function ventasDeLasOrdenes(ids: string[]): Promise<Map<string, VentaDeLaOt>> {
  const supabase = await createClient()
  const deLaOrden = new Map<string, string>()
  for (let i = 0; i < ids.length; i += POR_TANDA) {
    const { data, error } = await supabase.from('ordenes_trabajo').select('id, cotizacion_pdf_id').in('id', ids.slice(i, i + POR_TANDA))
    if (error) throw new Error(`No se pudo leer la cotización de las órdenes: ${error.message}`)
    for (const o of data ?? []) if (o.cotizacion_pdf_id) deLaOrden.set(o.id, o.cotizacion_pdf_id)
  }
  const cotizaciones = [...new Set(deLaOrden.values())]
  const venta = new Map<string, VentaDeLaOt>()
  for (let i = 0; i < cotizaciones.length; i += POR_TANDA) {
    const { data, error } = await supabase
      .from('v_cotizaciones_pdf')
      .select('id, numero, estado, monto_venta, moneda, cantidad_unidades')
      .in('id', cotizaciones.slice(i, i + POR_TANDA))
    if (error) throw new Error(`No se pudo leer la venta de las cotizaciones: ${error.message}`)
    for (const c of data ?? []) {
      if (!c.id) continue
      venta.set(c.id, {
        cotizacion: c.id,
        numero: c.numero,
        // El monto de una corrección por revisar todavía no es el que vale.
        monto: c.estado === 'APROBADA' && c.monto_venta != null ? Number(c.monto_venta) : null,
        moneda: c.moneda === 'USD' ? 'USD' : 'PEN',
        unidades: Math.max(1, Number(c.cantidad_unidades ?? 1)),
      })
    }
  }
  const resultado = new Map<string, VentaDeLaOt>()
  for (const [orden, cotizacion] of deLaOrden) {
    const v = venta.get(cotizacion)
    if (v) resultado.set(orden, v)
  }
  return resultado
}
