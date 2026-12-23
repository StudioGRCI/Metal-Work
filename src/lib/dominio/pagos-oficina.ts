/**
 * Los pagos de la oficina (migración 20261020120000): cada uno cubre un tramo de
 * días y entra al costeo de cada mes por los días que caen en él. Las cuentas son
 * las mismas que hace `sueldos_oficina_del_mes` en la base; aquí solo se muestran.
 * Las fechas son planas (YYYY-MM-DD) y se operan como texto, al mediodía UTC.
 */
import { fecha, sumarDias } from '@/lib/format'

export const FRECUENCIAS = {
  SEMANA: 'Una semana',
  QUINCENA: 'Una quincena',
  MES: 'Un mes',
  OTRO: 'Otros días',
} as const
export type Frecuencia = keyof typeof FRECUENCIAS

const dia = (fecha: string) => Date.parse(`${fecha}T12:00:00Z`) / 86_400_000

/** Cuántos días hay de `desde` a `hasta`, los dos incluidos (0 si van al revés). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.max(0, Math.round(dia(hasta) - dia(desde)) + 1)
}

/** El último día del mes `YYYY-MM`. */
export function finDeMes(mes: string): string {
  return sumarDias(`${mesSiguiente(mes)}-01`, -1)
}

function mesSiguiente(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`
}

/** De qué día a qué día, los dos incluidos. */
export type Tramo = { desde: string; hasta: string }

/** Si esos tramos, juntos, cubren cada día de `desde` a `hasta`. */
export function cubreTodo(desde: string, hasta: string, tramos: Tramo[]): boolean {
  if (desde > hasta) return false
  // Se avanza de tramo en tramo, no día por día: con el año a medio escribir (0202) serían cientos de miles.
  let falta = desde
  for (const t of [...tramos].sort((a, b) => a.desde.localeCompare(b.desde))) {
    if (t.desde > falta) return false
    if (t.hasta >= hasta) return true
    if (t.hasta >= falta) falta = sumarDias(t.hasta, 1)
  }
  return false
}

/** «del 02/11/2026 al 15/11/2026 y el 22/11/2026». */
export function tramosEnTexto(tramos: Tramo[]): string {
  const textos = tramos.map((x) => (x.desde === x.hasta ? `el ${fecha(x.desde)}` : `del ${fecha(x.desde)} al ${fecha(x.hasta)}`))
  return textos.length > 1 ? `${textos.slice(0, -1).join(', ')} y ${textos.at(-1)}` : (textos[0] ?? '')
}

/** Los días sueltos (en orden) como tramos de días seguidos. */
export function enTramos(dias: string[]): Tramo[] {
  const tramos: Tramo[] = []
  for (const d of dias) {
    const ultimo = tramos.at(-1)
    if (ultimo && sumarDias(ultimo.hasta, 1) === d) ultimo.hasta = d
    else tramos.push({ desde: d, hasta: d })
  }
  return tramos
}

/** Cada día de esos tramos, en orden. */
export function diasDe(tramos: Tramo[]): string[] {
  return tramos.flatMap(({ desde, hasta }) => Array.from({ length: diasEntre(desde, hasta) }, (_, i) => sumarDias(desde, i))).sort()
}

/** Los tramos sin esos días (en orden): del 2 al 7 sin el 3 son el 2 y del 4 al 7. */
export function tramosSin(tramos: Tramo[], dias: string[]): Tramo[] {
  return tramos.flatMap(({ desde, hasta }) => {
    const partes: Tramo[] = []
    let empieza = desde
    for (const d of dias.filter((x) => x >= desde && x <= hasta)) {
      if (d > empieza) partes.push({ desde: empieza, hasta: sumarDias(d, -1) })
      empieza = sumarDias(d, 1)
    }
    if (empieza <= hasta) partes.push({ desde: empieza, hasta })
    return partes
  })
}

/** Lo que `desde`–`hasta` toca de cada tramo. */
export function loQueCruza(desde: string, hasta: string, tramos: Tramo[]): Tramo[] {
  return tramos
    .map((t) => ({ desde: t.desde > desde ? t.desde : desde, hasta: t.hasta < hasta ? t.hasta : hasta }))
    .filter((t) => t.desde <= t.hasta)
}

/**
 * El último día de un pago que empieza en `desde`, sin pasar la víspera del siguiente
 * día que ya está cubierto (otro pago, o la planilla diaria de cuando era del taller):
 * la base no deja que un pago los cruce.
 */
export function hastaLoYaCubierto(desde: string, hasta: string, cubiertos: Tramo[]): string {
  const siguiente = cubiertos.map((c) => c.desde).filter((d) => d > desde && d <= hasta).sort()[0]
  return siguiente ? sumarDias(siguiente, -1) : hasta
}

/** El último día del tramo que empieza en `desde`, según cada cuánto se paga. */
export function tramoSugerido(frecuencia: Frecuencia, desde: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return null
  if (frecuencia === 'SEMANA') return sumarDias(desde, 6)
  if (frecuencia === 'QUINCENA') return Number(desde.slice(8)) <= 15 ? `${desde.slice(0, 8)}15` : finDeMes(desde.slice(0, 7))
  if (frecuencia === 'MES') {
    const [a, m, d] = desde.split('-')
    const siguiente = mesSiguiente(`${a}-${m}`)
    // Del 1 al último día; si empieza otro día, hasta la víspera del mismo día del mes siguiente.
    if (d === '01') return finDeMes(`${a}-${m}`)
    const objetivo = `${siguiente}-${d}`
    const tope = finDeMes(siguiente)
    return objetivo > tope ? tope : sumarDias(objetivo, -1)
  }
  return null
}

/**
 * La parte de un pago (con aportes) que cae en el mes `YYYY-MM`: lo pagado hasta el
 * fin del mes menos lo pagado hasta el fin del anterior, para que las partes de un
 * pago sumen el pago al céntimo.
 */
export function parteDelMes(pago: { desde: string; hasta: string; monto: number; aportes: number }, mes: string): number {
  // En céntimos enteros: con decimales de coma flotante, 1000.01 partido en dos
  // días daba 500.00 donde la base da 500.01.
  const total = Math.round((pago.monto + pago.aportes) * 100)
  const dias = diasEntre(pago.desde, pago.hasta)
  const inicio = `${mes}-01`
  const fin = finDeMes(mes)
  const hastaFin = pago.hasta < fin ? pago.hasta : fin
  const antes = sumarDias(inicio, -1)
  const hastaAntes = pago.hasta < antes ? pago.hasta : antes
  return (Math.round((total * diasEntre(pago.desde, hastaFin)) / dias) - Math.round((total * diasEntre(pago.desde, hastaAntes)) / dias)) / 100
}

/** Un pago a la persona, con lo que hace falta para sumarlo. */
type PagoQueSeCuenta =
  | { clase: 'PLANILLA_DIARIA'; total: number; pagado_el: string | null }
  | {
      clase: 'OFICINA'
      hasta: string
      monto: number
      solo_costeo: boolean
      deposito: { pagado_el: string | null; monto: number | null } | null
    }

/**
 * Lo pagado a una persona en un periodo y lo que le falta cobrar, igual en su hoja y en
 * su perfil. El sueldo de la oficina se cuenta en el periodo en que termina su tramo (si
 * pasa de un mes a otro, no se cuenta dos veces); el que Tesorería no registra aparte
 * (`deposito` nulo: ya estaba depositado), como pagado. De lo pagado cuenta lo depositado,
 * sin lo que se retuvo. El que va solo para el costeo no es un pago: le paga su recibo.
 */
export function sumaDeLosPagos(pagos: PagoQueSeCuenta[], terminaAqui: (hasta: string) => boolean) {
  const suma = { pagado: 0, cuantos: 0, porPagar: 0, deOtroPeriodo: 0, soloCosteo: 0 }
  for (const p of pagos) {
    if (p.clase === 'PLANILLA_DIARIA') {
      if (p.pagado_el === null) suma.porPagar += p.total
      else {
        suma.pagado += p.total
        suma.cuantos += 1
      }
    } else if (p.solo_costeo) suma.soloCosteo += 1
    else if (!terminaAqui(p.hasta)) suma.deOtroPeriodo += 1
    else if (p.deposito !== null && p.deposito.pagado_el === null) suma.porPagar += p.monto
    else {
      suma.pagado += p.deposito?.monto ?? p.monto
      suma.cuantos += 1
    }
  }
  return suma
}

/**
 * Los días del mes que la persona trabajó hasta `hoy` (en su periodo de ahora, entre
 * su ingreso y su baja, o en uno anterior si volvió a entrar) y que ningún pago
 * cubre, y el primero de ellos. Un día que todavía no llega no falta, y uno anterior
 * a `registro` (`inicio_registro_pagos_oficina` de esa persona) tampoco, ni los días
 * en que era del taller (`deTaller`), que le paga la planilla diaria: así lo cuenta
 * también `sueldos_oficina_del_mes`.
 */
export function diasSinPago(
  persona: { fecha_ingreso: string | null; fecha_baja: string | null },
  pagos: Tramo[],
  mes: string,
  hoy: string,
  registro: string,
  periodos: { ingreso: string | null; baja: string }[] = [],
  deTaller: Tramo[] = [],
): { dias: number; desde: string | null } {
  const ultimo = [finDeMes(mes), hoy].sort()[0]
  const trabajo = (d: string) =>
    ((persona.fecha_ingreso === null || d >= persona.fecha_ingreso) && (persona.fecha_baja === null || d <= persona.fecha_baja)) ||
    periodos.some((q) => (q.ingreso === null || d >= q.ingreso) && d <= q.baja)
  let dias = 0
  let desde: string | null = null
  for (let d = [`${mes}-01`, registro].sort()[1]; d <= ultimo; d = sumarDias(d, 1)) {
    if (!trabajo(d) || [...pagos, ...deTaller].some((p) => p.desde <= d && d <= p.hasta)) continue
    dias += 1
    desde ??= d
  }
  return { dias, desde }
}
