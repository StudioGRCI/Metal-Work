import type { Tono } from '@/components/ui/etiqueta-estado'

/**
 * El personal de la casa que emite recibo por honorarios, con su monto fijo
 * (migración 20261214200000; observaciones de Administración, pedido 14). Puro,
 * sin consultas: lo usan el servidor y el navegador. Las reglas las exige la base.
 */

/** El bucket privado del recibo y del voucher: la ruta es `{persona}/{archivo}`. */
export const BUCKET_RXH_PERSONAL = 'rxh-personal'

export const FRECUENCIA_RXH: Record<string, string> = {
  SEMANAL: 'Semanal',
  QUINCENAL: 'Quincenal',
  MENSUAL: 'Mensual',
}

/** Cada cuánto, para leerlo en una frase: «Emite cada mes». */
export const CADA_CUANTO_RXH: Record<string, string> = {
  SEMANAL: 'cada semana',
  QUINCENAL: 'cada quincena',
  MENSUAL: 'cada mes',
}

/** Dónde está cada recibo, de RR. HH. a Tesorería. */
export type EnQueVaElRxh = 'POR_APROBAR' | 'OBSERVADO' | 'POR_PAGAR' | 'PAGADO' | 'ANULADO'

export const EN_QUE_VA_EL_RXH: Record<EnQueVaElRxh, { etiqueta: string; tono: Tono }> = {
  POR_APROBAR: { etiqueta: 'Espera a Gerencia', tono: 'aviso' },
  OBSERVADO: { etiqueta: 'Gerencia lo observó', tono: 'peligro' },
  POR_PAGAR: { etiqueta: 'Aprobado, por pagar', tono: 'neutro' },
  PAGADO: { etiqueta: 'Pagado', tono: 'exito' },
  ANULADO: { etiqueta: 'Anulado', tono: 'neutro' },
}

export function enQueVaElRxh(r: { estado: string; anulado_en: string | null; pagado: boolean }): EnQueVaElRxh {
  if (r.anulado_en) return 'ANULADO'
  if (r.estado === 'OBSERVADO') return 'OBSERVADO'
  if (r.estado === 'POR_APROBAR') return 'POR_APROBAR'
  return r.pagado ? 'PAGADO' : 'POR_PAGAR'
}

/** Las pestañas de la lista de RR. HH. y Gerencia, con su `?ver=`. */
export const VISTAS_RXH = ['por-aprobar', 'observados', 'por-pagar', 'pagados', 'anulados'] as const
export type VistaRxh = (typeof VISTAS_RXH)[number]

export const VISTA_DEL_ESTADO: Record<EnQueVaElRxh, VistaRxh> = {
  POR_APROBAR: 'por-aprobar',
  OBSERVADO: 'observados',
  POR_PAGAR: 'por-pagar',
  PAGADO: 'pagados',
  ANULADO: 'anulados',
}

/** El nombre como lo lee la gente: «APELLIDOS, NOMBRES»; sin los dos, «Persona», nunca una coma sola. */
export function nombreDeLaPersona(p: { apellidos: string; nombres: string } | null | undefined): string {
  const partes = [p?.apellidos?.trim(), p?.nombres?.trim()].filter(Boolean)
  return partes.length ? partes.join(', ').toUpperCase() : 'Persona'
}

/**
 * Cuánto se aparta el recibo de su monto fijo, en soles (positivo si pasa).
 * Gerencia lo ve antes de aprobar: «pago fijo o variaciones pequeñas».
 */
export function diferenciaConElFijo(r: { monto_bruto: number; monto_fijo: number }): number {
  return Math.round((r.monto_bruto - r.monto_fijo) * 100) / 100
}

/**
 * Algo que el próximo recibo de la persona tiene que sumar además de su monto fijo:
 * sus horas extras sin reservar, o lo que la planilla o el pago de la oficina le
 * restó de más antes de que cobrara con recibo. `clave` es lo que se manda de
 * vuelta al cargarlo: dice qué vio quien lo llenó.
 */
export type PorSumar = {
  concepto: 'EXTRAS' | 'TARDANZAS' | 'PERMISO'
  fecha: string
  horas: number | null
  /** En soles; `null` para quien no ve la remuneración (Contabilidad) o sin ella en la ficha. */
  monto: number | null
  detalle: string
  clave: string
}

/** Lo que le toca sumar a un recibo que paga hasta `hasta`, y cuánto vale (`null` si de algo no se sabe). */
export function loQueSuma(porSumar: PorSumar[], hasta: string): { items: PorSumar[]; monto: number | null } {
  const items = hasta === '' ? [] : porSumar.filter((x) => x.fecha <= hasta)
  const monto = items.some((x) => x.monto === null) ? null : Math.round(items.reduce((n, x) => n + (x.monto ?? 0), 0) * 100) / 100
  return { items, monto }
}

/**
 * Lo que hay que mirar entre el monto escrito y la marca «ya lo suma»: marcado y el
 * monto no lo lleva, o el monto lo lleva (entero o una parte) y no se marcó. `aparta` es cuánto pasa el monto
 * de su fijo (`null` sin monto escrito) y `suma`, cuánto vale lo que hay por sumar
 * (`null` si no se sabe). El monto igual al fijo con la marca lo rechaza la base.
 */
export function avisoDeLoQueSuma({ marcada, aparta, suma }: { marcada: boolean; aparta: number | null; suma: number | null }): string | null {
  if (aparta === null) return null
  if (marcada && aparta === 0) return 'El monto es solo su fijo: no lleva lo que marcaste. Escribe el que dice el recibo o quita la marca.'
  if (marcada && aparta < (suma ?? 0)) return 'El monto no llega a su fijo más lo que suma: revísalo con el recibo antes de cargarlo.'
  if (!marcada && suma !== null && suma > 0 && aparta >= suma) {
    return 'El monto ya pasa su fijo en lo que tiene por sumar. Si el recibo lo lleva, márcalo: sin la marca se le suma otra vez en el siguiente.'
  }
  if (!marcada && suma !== null && aparta > 0 && aparta < suma) {
    return 'El monto pasa su fijo, pero no llega a todo lo que tiene por sumar. Si lleva una parte, revísalo con la persona antes de cargarlo: sin la marca, todo vuelve a esperar al siguiente.'
  }
  return null
}

/**
 * El periodo que sigue al último recibo, para sugerirlo al cargar el
 * siguiente: el día después de su fin y, según la frecuencia, una semana, una
 * quincena (hasta el 15 o hasta fin de mes) o el mes. Sin recibo, el mes en curso.
 */
export function periodoSiguiente(frecuencia: string, ultimoHasta: string | null, hoy: string): { desde: string; hasta: string } {
  const inicio = ultimoHasta ? sumarDias(ultimoHasta, 1) : frecuencia === 'MENSUAL' || frecuencia === 'QUINCENAL' ? `${hoy.slice(0, 7)}-01` : hoy
  if (frecuencia === 'SEMANAL') return { desde: inicio, hasta: sumarDias(inicio, 6) }
  const finDeMes = ultimoDiaDelMes(inicio)
  if (frecuencia === 'QUINCENAL') {
    const dia = Number(inicio.slice(8, 10))
    return { desde: inicio, hasta: dia <= 15 ? `${inicio.slice(0, 7)}-15` : finDeMes }
  }
  return { desde: inicio, hasta: finDeMes }
}

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

function ultimoDiaDelMes(fecha: string): string {
  const d = new Date(`${fecha.slice(0, 7)}-01T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + 1)
  d.setUTCDate(0)
  return d.toISOString().slice(0, 10)
}
