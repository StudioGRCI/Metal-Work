import type { Tono } from '@/components/ui/etiqueta-estado'

/**
 * Las órdenes de pago de tributos (migración 20261230601000): Contabilidad
 * emite, Gerencia aprueba y Tesorería paga. La que se compensó con retenciones
 * la cierra Contabilidad al emitirla (20270116100000). Puro, sin consultas: lo
 * usan el servidor y el navegador. Las reglas las exige la base.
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

/**
 * Lo que no declara un mes que ya terminó: la cuota se paga en su mes y el otro
 * tributo, cuando lo dice su recibo. La base les acepta hasta el mes siguiente.
 */
export const esPorCuotas = (tributo: string) => ['ITAN', 'FRACCIONAMIENTO'].includes(tributo)
export const sinDeclaracion = (tributo: string) => tributo === 'OTRO' || esPorCuotas(tributo)

/** Cómo se llama cada campo de la orden según lo que se paga: arbitrios no tiene declaración ni cronograma de SUNAT. */
export function textosDeLaOrden(tributo: string) {
  if (tributo === 'OTRO') {
    return {
      mes: 'Mes que se paga',
      monto: 'En soles, el total que dice el recibo o la notificación.',
      vence: 'El día que dice el recibo o la notificación.',
      documento: 'Recibo o notificación',
    }
  }
  if (esPorCuotas(tributo)) {
    return {
      mes: 'Mes de la cuota',
      monto: 'En soles, lo que dice el cronograma o la resolución.',
      vence: 'El día que dice el cronograma o la resolución.',
      documento: 'Cronograma o resolución',
    }
  }
  return {
    mes: 'Mes que se declara',
    monto: 'En soles, el total que dice la declaración.',
    vence: 'El día que da el cronograma de SUNAT.',
    documento: 'Declaración',
  }
}

/**
 * Lo que se puede compensar con retenciones. EsSalud y la ONP no: SUNAT los
 * cobra, pero van a otra entidad, y solo compensa lo que va a la misma. «Otro
 * tributo» sí, porque ahí van las multas. La misma lista que `tributos_emitir`.
 */
export const seCompensaConRetenciones = (tributo: string) => tributo in TRIBUTOS && tributo !== 'ESSALUD' && tributo !== 'ONP'

/** El primer día en que se puede compensar: el siguiente a que termina lo que se declara; en una cuota, desde su mes. `periodo` es `2026-12-01`. */
export function compensableDesde(tributo: string, periodo: string): string {
  return sinDeclaracion(tributo) ? periodo : `${mesSiguiente(periodo)}-01`
}

/** Por qué todavía no se pudo compensar lo que se eligió, o `null`. Nombra el mes, que es lo que hay que revisar: ningún día sirve. */
export function porQueNoSeCompensaAun(tributo: string, periodo: string, hoy: string): string | null {
  const desde = compensableDesde(tributo, periodo)
  if (desde <= hoy) return null
  const [anio, mes] = periodo.split('-')
  const dia = desde.split('-').reverse().join('/')
  if (tributo === 'RENTA_ANUAL') return `El año ${anio} todavía no termina: se compensa desde el ${dia}. Revisa el año que se declara.`
  const nombre = MESES[Number(mes) - 1] ?? mes
  return (
    `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${anio} todavía no ${sinDeclaracion(tributo) ? 'empieza' : 'termina'}:` +
    ` se compensa desde el ${dia}. Revisa el ${textosDeLaOrden(tributo).mes.toLowerCase()}.`
  )
}

/** Dónde está cada orden, de Contabilidad a Tesorería. La compensada no sale de Contabilidad. */
export type EnQueVaLaOrden = 'POR_APROBAR' | 'RECHAZADA' | 'POR_PAGAR' | 'PAGADA' | 'COMPENSADA' | 'ANULADA'

export const EN_QUE_VA_LA_ORDEN: Record<EnQueVaLaOrden, { etiqueta: string; tono: Tono }> = {
  POR_APROBAR: { etiqueta: 'Espera a Gerencia', tono: 'aviso' },
  RECHAZADA: { etiqueta: 'Gerencia la rechazó', tono: 'peligro' },
  POR_PAGAR: { etiqueta: 'En Tesorería', tono: 'info' },
  PAGADA: { etiqueta: 'Pagada', tono: 'exito' },
  COMPENSADA: { etiqueta: 'Compensada con retenciones', tono: 'exito' },
  ANULADA: { etiqueta: 'Anulada', tono: 'neutro' },
}

export function enQueVaLaOrden(o: { estado: string; anulada_en: string | null; pagada: boolean }): EnQueVaLaOrden {
  if (o.anulada_en) return 'ANULADA'
  if (o.estado === 'RECHAZADA') return 'RECHAZADA'
  if (o.estado === 'POR_APROBAR') return 'POR_APROBAR'
  if (o.estado === 'COMPENSADA') return 'COMPENSADA'
  return o.pagada ? 'PAGADA' : 'POR_PAGAR'
}

/** Las pestañas de la lista, con su `?ver=`. */
export const VISTAS_TRIBUTOS = ['por-aprobar', 'por-pagar', 'rechazadas', 'pagadas', 'compensadas', 'anuladas', 'todas'] as const
export type VistaTributos = (typeof VISTAS_TRIBUTOS)[number]

export const VISTA_DE_LA_ORDEN: Record<EnQueVaLaOrden, Exclude<VistaTributos, 'todas'>> = {
  POR_APROBAR: 'por-aprobar',
  RECHAZADA: 'rechazadas',
  POR_PAGAR: 'por-pagar',
  PAGADA: 'pagadas',
  COMPENSADA: 'compensadas',
  ANULADA: 'anuladas',
}

/** Lleva a la pestaña en la que la orden está hoy, y a su fila. Lo mismo que `tributo_ruta` de la base, que va en los avisos. */
export const rutaDeLaOrden = (id: string) => `/tributos?orden=${id}#opt-${id}`

/**
 * Primero lo que espera un paso, por su vencimiento; después lo demás, como
 * llega (de lo último a lo más viejo). La rechazada que ya se volvió a emitir no
 * espera a nadie.
 */
export function primeroLoQueEspera<T extends { enQueVa: EnQueVaLaOrden; vence: string; reemplazadaPor: unknown }>(ordenes: readonly T[]): T[] {
  const espera = (o: T) => o.enQueVa === 'POR_APROBAR' || o.enQueVa === 'POR_PAGAR' || (o.enQueVa === 'RECHAZADA' && !o.reemplazadaPor)
  return [...ordenes.filter(espera).sort((a, b) => a.vence.localeCompare(b.vence)), ...ordenes.filter((o) => !espera(o))]
}

/** Otra orden del mismo tributo y mes: la vigente pide una nota; la rechazada, decir si se reemplaza. */
export type OtraOrden = LoQueSePaga & { id: string; numero: string; monto: number; enQueVa: EnQueVaLaOrden; compensacion_numero?: string | null }

/** La que Gerencia todavía no aprueba o Tesorería todavía no paga: si lo mismo ya se compensó, hay que anularla. */
export const sigueSinPagarse = (o: { enQueVa: EnQueVaLaOrden }) => o.enQueVa === 'POR_APROBAR' || o.enQueVa === 'POR_PAGAR'

const igual = (texto: string | null) => (texto ?? '').trim().replace(/\s+/g, ' ').toUpperCase()

/**
 * La orden de la lista con el mismo tributo y mes que la que se está escribiendo,
 * o `null`: entre las vigentes, la que ya hay; entre las rechazadas, la que puede
 * reemplazar. La misma cuenta que hace `tributos_emitir`: la renta anual se mira por
 * su año y el tributo «otro», por lo que dice.
 */
export function laDelMismoMes(escrita: { tributo: string; detalle: string; mes: string }, ordenes: readonly OtraOrden[]): OtraOrden | null {
  if (!escrita.tributo || !/^\d{4}(-\d{2})?$/.test(escrita.mes)) return null
  const anual = escrita.tributo === 'RENTA_ANUAL'
  const hasta = anual ? 4 : 7
  return (
    ordenes.find(
      (v) =>
        v.tributo === escrita.tributo &&
        v.periodo.slice(0, hasta) === escrita.mes.slice(0, hasta) &&
        (escrita.tributo !== 'OTRO' || igual(v.detalle) === igual(escrita.detalle)),
    ) ?? null
  )
}

/**
 * La última orden vigente que ya lleva ese número de comprobante, o `null` (la
 * lista va de la más vieja a la última). No impide emitir —una resolución puede
 * cubrir varios tributos—, pero lo más común es que se haya adjuntado la del mes
 * pasado, y ya no hay quien lo revise después.
 */
export function laDelMismoComprobante(numero: string, ordenes: readonly OtraOrden[]): OtraOrden | null {
  return igual(numero) === '' ? null : (ordenes.findLast((v) => igual(v.compensacion_numero ?? null) === igual(numero)) ?? null)
}

/**
 * Lo que tiene que hacer quien pagó en el banco una orden que otra persona ya
 * había pagado. El que figura puede ser el suyo, registrado desde otro equipo.
 */
export const SI_TU_TAMBIEN_LA_PAGASTE = 'Si ese pago no es tuyo y tú también la pagaste en el banco, avísale a Contabilidad.'

/**
 * Por qué no entró el pago de una orden ya pagada. La base le habla a quien la
 * pagó mal («…anúlalo y regístralo de nuevo»); leído al lado de «el pago no se
 * registró», mandaba a anular el pago bueno de otra persona (segunda vuelta de
 * diseño, auditoría de los avisos al salir de la pantalla).
 */
export const siYaLaPagoOtro = (motivo: string) => motivo.replace('Si el pago salió mal, anúlalo y regístralo de nuevo.', SI_TU_TAMBIEN_LA_PAGASTE)

/** El que sigue a un mes o a un día: `2027-01`. */
export function mesSiguiente(dia: string): string {
  const [anio, mes] = dia.split('-').map(Number)
  return mes === 12 ? `${anio + 1}-01` : `${anio}-${String(mes + 1).padStart(2, '0')}`
}

/** El mes anterior a hoy, `2026-11`: el que se declara casi siempre. */
export function mesAnterior(hoy: string): string {
  const [anio, mes] = hoy.split('-').map(Number)
  return mes === 1 ? `${anio - 1}-12` : `${anio}-${String(mes - 1).padStart(2, '0')}`
}
