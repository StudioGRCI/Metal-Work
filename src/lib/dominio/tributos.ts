import type { Tono } from '@/components/ui/etiqueta-estado'

/**
 * Las órdenes de pago de tributos (migración 20261230201000): Contabilidad
 * emite, Gerencia aprueba y Tesorería paga. Puro, sin consultas: lo usan el
 * servidor y el navegador. Las reglas las exige la base.
 */

/** El bucket privado de la declaración y de la constancia: la ruta es `{orden}/{archivo}`. */
export const BUCKET_TRIBUTOS = 'tributos'

/** Quién abre la pantalla: los tres puestos del circuito, con los mismos permisos que `tributos_ve()`. */
export const PERMISOS_TRIBUTOS = ['tributos.emitir', 'tributos.aprobar', 'tesoreria.registrar_pagos'] as const

/** Cada tributo como lo dice la gente, en el orden en que se eligen. Los mismos de `ck_orden_tributo_datos`. */
export const TRIBUTOS = {
  IGV: 'IGV',
  RENTA_MENSUAL: 'Renta mensual',
  RENTA_CUARTA: 'Retención de renta de cuarta',
  RENTA_QUINTA: 'Retención de renta de quinta',
  ESSALUD: 'EsSalud',
  ONP: 'ONP',
  RENTA_ANUAL: 'Renta anual',
  ITAN: 'ITAN',
  FRACCIONAMIENTO: 'Cuota de fraccionamiento',
  OTRO: 'Otro tributo',
} as const

export type Tributo = keyof typeof TRIBUTOS

export const CODIGOS_DE_TRIBUTO = Object.keys(TRIBUTOS) as [Tributo, ...Tributo[]]

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

type LoQueSePaga = { tributo: string; detalle: string | null; periodo: string }

/**
 * «IGV de diciembre 2026», «Renta anual 2026», «SENATI de noviembre 2026»: lo
 * mismo que `tributo_en_texto` de la base, que lo escribe en los avisos y en la
 * caja diaria. `periodo` es el primer día del mes (`2026-12-01`).
 */
export function tributoEnTexto({ tributo, detalle, periodo }: LoQueSePaga): string {
  const [anio, mes] = periodo.split('-')
  if (tributo === 'RENTA_ANUAL') return `Renta anual ${anio}`
  const nombre = tributo === 'OTRO' ? (detalle ?? TRIBUTOS.OTRO) : (TRIBUTOS[tributo as Tributo] ?? tributo)
  return `${nombre} de ${MESES[Number(mes) - 1] ?? mes} ${anio}`
}

/** Dónde está cada orden, de Contabilidad a Tesorería. */
export type EnQueVaLaOrden = 'POR_APROBAR' | 'RECHAZADA' | 'POR_PAGAR' | 'PAGADA' | 'ANULADA'

export const EN_QUE_VA_LA_ORDEN: Record<EnQueVaLaOrden, { etiqueta: string; tono: Tono }> = {
  POR_APROBAR: { etiqueta: 'Espera a Gerencia', tono: 'aviso' },
  RECHAZADA: { etiqueta: 'Gerencia la rechazó', tono: 'peligro' },
  POR_PAGAR: { etiqueta: 'En Tesorería', tono: 'info' },
  PAGADA: { etiqueta: 'Pagada', tono: 'exito' },
  ANULADA: { etiqueta: 'Anulada', tono: 'neutro' },
}

export function enQueVaLaOrden(o: { estado: string; anulada_en: string | null; pagada: boolean }): EnQueVaLaOrden {
  if (o.anulada_en) return 'ANULADA'
  if (o.estado === 'RECHAZADA') return 'RECHAZADA'
  if (o.estado === 'POR_APROBAR') return 'POR_APROBAR'
  return o.pagada ? 'PAGADA' : 'POR_PAGAR'
}

/** Las pestañas de la lista, con su `?ver=`. Los avisos de la base llevan a las cinco primeras. */
export const VISTAS_TRIBUTOS = ['por-aprobar', 'por-pagar', 'rechazadas', 'pagadas', 'anuladas', 'todas'] as const
export type VistaTributos = (typeof VISTAS_TRIBUTOS)[number]

export const VISTA_DE_LA_ORDEN: Record<EnQueVaLaOrden, Exclude<VistaTributos, 'todas'>> = {
  POR_APROBAR: 'por-aprobar',
  RECHAZADA: 'rechazadas',
  POR_PAGAR: 'por-pagar',
  PAGADA: 'pagadas',
  ANULADA: 'anuladas',
}

/** La que ya hay del mismo tributo y mes: la segunda pide su nota. */
export type OrdenVigente = LoQueSePaga & { numero: string; monto: number }

const igual = (texto: string | null) => (texto ?? '').trim().replace(/\s+/g, ' ').toUpperCase()

/**
 * La orden vigente del mismo tributo y mes que la que se está escribiendo, o
 * `null`. La misma cuenta que hace `tributos_emitir`: la renta anual se mira por
 * su año y el tributo «otro», por lo que dice.
 */
export function laDelMismoMes(escrita: { tributo: string; detalle: string; mes: string }, vigentes: readonly OrdenVigente[]): OrdenVigente | null {
  if (!escrita.tributo || !/^\d{4}(-\d{2})?$/.test(escrita.mes)) return null
  const anual = escrita.tributo === 'RENTA_ANUAL'
  const hasta = anual ? 4 : 7
  return (
    vigentes.find(
      (v) =>
        v.tributo === escrita.tributo &&
        v.periodo.slice(0, hasta) === escrita.mes.slice(0, hasta) &&
        (escrita.tributo !== 'OTRO' || igual(v.detalle) === igual(escrita.detalle)),
    ) ?? null
  )
}

/** El mes anterior a hoy, `2026-11`: el que se declara casi siempre. */
export function mesAnterior(hoy: string): string {
  const [anio, mes] = hoy.split('-').map(Number)
  return mes === 1 ? `${anio - 1}-12` : `${anio}-${String(mes - 1).padStart(2, '0')}`
}
