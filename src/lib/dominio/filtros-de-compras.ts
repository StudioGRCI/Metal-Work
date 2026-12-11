import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { diaLima, fecha } from '@/lib/format'

/**
 * Los filtros de la lista de órdenes de compra (pedidos 22 y 26 de
 * Administración, entrega 3): de oficina o de planta, el buscador (número,
 * proveedor, RUC, código interno, RQ), crédito o contado, y desde y hasta qué
 * día se emitió. La pantalla y su reporte los leen igual, para que el archivo
 * diga lo mismo que la lista.
 */

export type DeQuienEsLaCompra = 'oficina' | 'planta'
export type PagoDeLaCompra = 'contado' | 'credito'

export type FiltrosDeCompras = {
  de: DeQuienEsLaCompra | null
  q: string
  pago: PagoDeLaCompra | null
  /** Días «AAAA-MM-DD», inclusive. */
  desde: string | null
  hasta: string | null
}

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/

/** La OC de oficina: la directa de un área administrativa o la que compra insumos de un RQA. */
export function esCompraDeOficina(c: { area: string | null; requerimientos: string[] }): boolean {
  return Boolean(c.area) || c.requerimientos.some((rq) => rq.startsWith('RQA-'))
}

export function leerFiltrosDeCompras(valor: (clave: string) => string | null | undefined): FiltrosDeCompras {
  const de = valor('de')
  const pago = valor('pago')
  const desde = valor('desde')
  const hasta = valor('hasta')
  return {
    de: de === 'oficina' || de === 'planta' ? de : null,
    q: (valor('q') ?? '').trim().slice(0, 100),
    pago: pago === 'contado' || pago === 'credito' ? pago : null,
    desde: desde && SOLO_FECHA.test(desde) ? desde : null,
    hasta: hasta && SOLO_FECHA.test(hasta) ? hasta : null,
  }
}

type CompraFiltrable = {
  numero: string | null
  referencia: string
  proveedor: string
  proveedor_documento: string | null
  codigo_interno: string | null
  codigos: string[]
  requerimientos: string[]
  area: string | null
  condicion_pago: string
  creado_en: string
}

/** Si la OC pasa los filtros, también el desde y el hasta. */
export function compraEnFiltros(c: CompraFiltrable, f: FiltrosDeCompras): boolean {
  if (f.de && (f.de === 'oficina') !== esCompraDeOficina(c)) return false
  if (f.pago && (f.pago === 'credito') !== (c.condicion_pago === 'CREDITO')) return false
  if (f.desde || f.hasta) {
    const dia = diaLima(c.creado_en)
    if (f.desde && dia < f.desde) return false
    if (f.hasta && dia > f.hasta) return false
  }
  const palabras = palabrasDeBusqueda(f.q)
  return coincide(palabras, [c.numero, c.referencia, c.proveedor, c.proveedor_documento, c.codigo_interno, c.area, ...c.codigos, ...c.requerimientos])
}

/** Lo que acota la lista, en palabras, para el reporte y su detalle. */
export function filtrosEnPalabras(f: FiltrosDeCompras): string[] {
  return [
    ...(f.de ? [f.de === 'oficina' ? 'solo las de oficina' : 'solo las de planta'] : []),
    ...(f.pago ? [f.pago === 'credito' ? 'solo a crédito' : 'solo al contado'] : []),
    ...(f.q ? [`búsqueda «${f.q}»`] : []),
    ...(f.desde ? [`desde el ${fecha(f.desde)}`] : []),
    ...(f.hasta ? [`hasta el ${fecha(f.hasta)}`] : []),
  ]
}

/**
 * Cuántas OC lee la lista (`ordenes_compra_listado` lleva `limit 300`, las más
 * nuevas). La búsqueda y el reporte miran solo esas: si se llega al tope, lo
 * dicen, en vez de callar las de antes (auditoría de realización).
 */
export const TOPE_DE_LA_LISTA_DE_OC = 300
