import { diaLima } from '@/lib/format'

/**
 * Los filtros de la lista de cotizaciones, compartidos por la pantalla y su
 * reporte en Excel o PDF: el reporte trae lo mismo que la pantalla con el mismo
 * filtro. Desde la entrega 1 de las observaciones de Administración
 * (2026-12-10) la archivada sale de todos menos «Archivadas», y se suman «En
 * producción» y «Por cobrar», que salen de `situacion_de_cotizaciones`.
 */
export const FILTROS_ESTADO = [
  'POR_REVISAR', 'APROBADA_MES', 'APROBADA_SIN_OT', 'RECHAZADA', 'CON_OT', 'EN_PRODUCCION', 'POR_COBRAR', 'ANULADA', 'ARCHIVADA',
] as const
export type FiltroEstado = (typeof FILTROS_ESTADO)[number]

export const ETIQUETA_DEL_FILTRO: Record<FiltroEstado | 'VIGENTES', string> = {
  VIGENTES: 'Vigentes',
  POR_REVISAR: 'Por revisar',
  APROBADA_MES: 'Aprobadas del mes',
  APROBADA_SIN_OT: 'Aprobadas que esperan OT',
  RECHAZADA: 'Rechazadas',
  CON_OT: 'Con código y OT',
  EN_PRODUCCION: 'En producción',
  POR_COBRAR: 'Por cobrar',
  ANULADA: 'Anuladas',
  ARCHIVADA: 'Archivadas',
}

export function leerFiltro(valor: unknown): FiltroEstado | null {
  return (FILTROS_ESTADO as readonly string[]).includes(String(valor)) ? (valor as FiltroEstado) : null
}

/** Lo que el filtro necesita saber de la producción y el cobro (`situacion_de_cotizaciones`). */
/**
 * Quien ve el cobro de cada cotización (estado, facturas y montos): los mismos
 * permisos que `situacion_de_cotizaciones` (quien lee los cobros, Gerencia y
 * Administración). Ventas no: ve la producción.
 */
export const PERMISOS_DEL_COBRO = [
  'cotizaciones.ver_aprobadas',
  'tesoreria.ver_documentos',
  'contabilidad.facturar',
  'cotizaciones.revisar',
  'ordenes.crear',
]

export type SituacionParaFiltro = { enProduccion: number; estadoCobro: string | null }

type ParaFiltrar = {
  estado: string | null
  ordenes: { codigo_interno: string | null }[]
  ordenes_faltantes: number | null
  revisado_en: string | null
  archivada_en: string | null
}

export function estaArchivada(c: { archivada_en: string | null }) {
  return c.archivada_en !== null
}

// «Aprobadas del mes»: las que Gerencia aprobó desde el día 1 del mes en el
// taller. Es la cifra «Aprobadas este mes» del Dashboard, y su enlace llega aquí.
// La archivada también cuenta: Gerencia la aprobó ese mes, aunque después el
// cliente no la comprara. Es la cifra del Dashboard, que no cambia.
export function aprobadaEsteMes(c: { estado: string | null; revisado_en: string | null }, mes: string) {
  return c.estado === 'APROBADA' && !!c.revisado_en && diaLima(c.revisado_en).slice(0, 7) === mes
}

// Le falta alguna OT: la aprobada a la que Administración todavía no le cargó
// todas sus unidades (una OT por unidad, migración 20261126760000). La
// archivada ya no espera nada.
export function faltaSuOt(c: { estado: string | null; ordenes_faltantes: number | null; archivada_en: string | null }) {
  return c.estado === 'APROBADA' && !estaArchivada(c) && (c.ordenes_faltantes ?? 0) > 0
}

// Una OT vigente cuya unidad se quedó sin código interno: no se factura, y
// Administración se lo vuelve a dar con «Editar OT», no cargando otra OT.
export function otSinCodigo(c: { ordenes: { codigo_interno: string | null }[] }) {
  return c.ordenes.some((o) => !o.codigo_interno)
}

export function enFiltro(c: ParaFiltrar, filtro: FiltroEstado | null, mes: string, situacion?: SituacionParaFiltro | null) {
  if (filtro === 'ARCHIVADA') return estaArchivada(c)
  // La archivada cuenta en «Aprobadas del mes», como en el Dashboard, y sale ahí
  // con su insignia: la lista muestra lo que la pastilla cuenta.
  if (filtro === 'APROBADA_MES') return aprobadaEsteMes(c, mes)
  if (estaArchivada(c)) return false
  switch (filtro) {
    case 'POR_REVISAR':
      return c.estado === 'POR_REVISAR'
    case 'APROBADA_SIN_OT':
      return faltaSuOt(c)
    case 'RECHAZADA':
      return c.estado === 'RECHAZADA'
    case 'CON_OT':
      // Con todas sus OT: la que está a medio cargar sigue en las que esperan.
      return c.ordenes.length > 0 && (c.ordenes_faltantes ?? 0) === 0 && !otSinCodigo(c)
    case 'EN_PRODUCCION':
      return (situacion?.enProduccion ?? 0) > 0
    case 'POR_COBRAR':
      return situacion?.estadoCobro === 'POR_COBRAR'
    case 'ANULADA':
      return c.estado === 'ANULADA'
    default:
      return c.estado !== 'ANULADA'
  }
}

/** «2 en producción · 1 entregada», o nada si todavía no tiene OT. */
export function describirProduccion(s: { enProduccion: number; entregadas: number } | null | undefined): string | null {
  if (!s || (s.enProduccion === 0 && s.entregadas === 0)) return null
  const partes: string[] = []
  if (s.enProduccion > 0) partes.push(`${s.enProduccion} ${s.enProduccion === 1 ? 'unidad' : 'unidades'} en producción`)
  if (s.entregadas > 0) partes.push(`${s.entregadas} ${s.entregadas === 1 ? 'entregada' : 'entregadas'}`)
  return partes.join(' · ')
}

export const COBRO_DE_COTIZACION: Record<string, { etiqueta: string; tono: 'neutro' | 'aviso' | 'exito' }> = {
  SIN_FACTURA: { etiqueta: 'Sin facturar', tono: 'neutro' },
  POR_COBRAR: { etiqueta: 'Por cobrar', tono: 'aviso' },
  COBRADA: { etiqueta: 'Cobrada', tono: 'exito' },
}
