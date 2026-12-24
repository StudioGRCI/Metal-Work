/** Los documentos en dólares de un día que esperan su cambio (`dias_sin_cambio`). */
export type DiaSinCambio = {
  /** YYYY-MM-DD. */
  fecha: string
  facturas: number
  cotizaciones: number
  ordenes: number
  servicios: number
  /** Lo demás en dólares que suma al costo: salidas del almacén, recibos por honorarios, compras directas de un área, egresos de caja, gastos de la OT y del mes. */
  gastos: number
}

/**
 * De lunes a viernes: los días en que se publica un cambio nuevo. El sábado es
 * día de taller, pero el banco no cotiza y vale el del viernes. Los feriados los
 * sabe la base (`es_laborable`).
 */
export function esDiaDeCambio(dia: string): boolean {
  const semana = new Date(`${dia}T12:00:00Z`).getUTCDay() // 0 domingo … 6 sábado
  return semana >= 1 && semana <= 5
}

/** Antes de este día no se registra: el año tecleado con dos cifras («26») llega como 0026. */
export const PRIMER_DIA_DEL_CAMBIO = '2020-01-01'

/** El día de la dirección (`?fecha=`), si es uno de verdad que se puede registrar; si no, `null`. */
export function diaElegido(texto: unknown, hoy: string): string | null {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto) || texto > hoy || texto < PRIMER_DIA_DEL_CAMBIO) return null
  // «2026-02-30» no existe: Date lo pasaría al 2 de marzo.
  const leido = new Date(`${texto}T12:00:00Z`)
  return !Number.isNaN(leido.getTime()) && leido.toISOString().slice(0, 10) === texto ? texto : null
}

/** «2 facturas, 1 cotización aprobada y 1 OT»: lo que espera el cambio de un día. */
export function loQueLoEspera(dia: DiaSinCambio): string {
  const partes = (
    [
      [dia.facturas, 'factura de venta', 'facturas de venta'],
      [dia.cotizaciones, 'cotización aprobada', 'cotizaciones aprobadas'],
      [dia.ordenes, 'OT', 'OT'],
      [dia.servicios, 'orden de servicio', 'órdenes de servicio'],
      [dia.gastos, 'gasto o salida del almacén', 'gastos o salidas del almacén'],
    ] as const
  ).flatMap(([n, uno, varios]) => (n > 0 ? [`${n} ${n === 1 ? uno : varios}`] : []))
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : (partes[0] ?? '')
}
