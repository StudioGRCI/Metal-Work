import type { Tono } from '@/components/ui/etiqueta-estado'

/**
 * La clasificación de cada cliente (pedido 38 de Administración, decisión D5
 * del plan): la calcula la base con lo que compró (`clientes_historial`), no se
 * escribe a mano. Lo que cuenta como compra y los dos números de la regla, en
 * la migración 20261216100000.
 */
export const CLASIFICACION_CLIENTE = {
  FRECUENTE: { etiqueta: 'Frecuente', tono: 'exito', plural: 'Frecuentes' },
  OCASIONAL: { etiqueta: 'Ocasional', tono: 'info', plural: 'Ocasionales' },
  POTENCIAL: { etiqueta: 'Potencial', tono: 'acento', plural: 'Potenciales' },
  SIN_MOVIMIENTO: { etiqueta: 'Sin movimiento', tono: 'neutro', plural: 'Sin movimiento' },
} as const satisfies Record<string, { etiqueta: string; tono: Tono; plural: string }>

export type ClasificacionCliente = keyof typeof CLASIFICACION_CLIENTE
export const CLASIFICACIONES = Object.keys(CLASIFICACION_CLIENTE) as ClasificacionCliente[]

export function esClasificacion(valor: unknown): valor is ClasificacionCliente {
  return typeof valor === 'string' && Object.hasOwn(CLASIFICACION_CLIENTE, valor)
}

/** La regla vigente en palabras: «3 o más unidades en los últimos 12 meses». */
export function textoDeLaRegla(umbral: number, meses: number): string {
  return `${umbral} o más unidades en ${meses === 1 ? 'el último mes' : `los últimos ${meses} meses`}`
}

/** Lo que significa cada una, con la regla vigente. */
export function significadoDe(c: ClasificacionCliente, umbral: number, meses: number): string {
  switch (c) {
    case 'FRECUENTE':
      return `Compró ${textoDeLaRegla(umbral, meses)}.`
    case 'OCASIONAL':
      return `Compró alguna unidad, pero menos de ${umbral} en ${meses === 1 ? 'el último mes' : `los últimos ${meses} meses`}.`
    case 'POTENCIAL':
      return 'Tiene cotización y todavía ninguna unidad comprada.'
    case 'SIN_MOVIMIENTO':
      return 'Ni cotización ni orden de trabajo todavía.'
  }
}
