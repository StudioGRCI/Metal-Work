import type { Tono } from '@/components/ui/etiqueta-estado'

/**
 * El control de activos (observaciones de Administración, entrega 5, pedidos
 * 18 a 21; migración 20261213100000): las etiquetas de cada valor de la base y
 * cómo se lee la vigencia de una póliza. Lo usan la pantalla, la ficha y el
 * reporte, en el servidor y en el navegador.
 */

type Def = { etiqueta: string; tono: Tono }

export const TIPO_ACTIVO = {
  VEHICULO: 'Vehículo',
  MAQUINARIA: 'Maquinaria',
  EQUIPO: 'Equipo',
  OTRO: 'Otro',
} as const
export type TipoActivo = keyof typeof TIPO_ACTIVO

export const ESTADO_ACTIVO: Record<string, Def> = {
  EN_USO: { etiqueta: 'En uso', tono: 'exito' },
  VENDIDO: { etiqueta: 'Vendido', tono: 'info' },
  TRASPASADO: { etiqueta: 'Traspasado', tono: 'info' },
  DADO_DE_BAJA: { etiqueta: 'Dado de baja', tono: 'neutro' },
}

export const TIPO_POLIZA = { SOAT: 'SOAT', SEGURO: 'Seguro' } as const
export type TipoPoliza = keyof typeof TIPO_POLIZA

export const TIPO_TRANSFERENCIA = { VENTA: 'Venta', TRASPASO: 'Traspaso' } as const

export const TIPO_DOCUMENTO_ACTIVO = {
  TARJETA_DE_PROPIEDAD: 'Tarjeta de propiedad',
  NOTARIAL: 'Documento notarial',
  OTRO: 'Otro documento',
} as const

export const CONCEPTO_PAGO_ACTIVO = {
  SOAT: 'SOAT',
  SEGURO: 'Seguro',
  NOTARIA: 'Notaría',
  COBRO_DE_VENTA: 'Cobro de la venta',
  IMPUESTO: 'Impuesto',
  OTRO: 'Otro pago',
} as const
export type ConceptoPagoActivo = keyof typeof CONCEPTO_PAGO_ACTIVO

/** A cuántos días del vencimiento avisa la revisión diaria (la misma lista que `revisar_activos`). */
export const DIAS_DE_AVISO = 30

/** Los días entre dos fechas planas (YYYY-MM-DD), sin pasar por husos. */
export function diasHasta(desde: string, hasta: string) {
  return Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000)
}

/** Cómo está una póliza hoy: vigente, por vencer (30 días o menos), vencida o por empezar. */
export function vigenciaDePoliza(p: { vigente_desde: string; vigente_hasta: string }, hoy: string): Def & { dias: number } {
  const dias = diasHasta(hoy, p.vigente_hasta)
  if (dias < 0) return { etiqueta: dias === -1 ? 'Venció ayer' : `Venció hace ${-dias} días`, tono: 'peligro', dias }
  if (dias === 0) return { etiqueta: 'Vence hoy', tono: 'peligro', dias }
  if (dias <= DIAS_DE_AVISO) return { etiqueta: dias === 1 ? 'Vence mañana' : `Vence en ${dias} días`, tono: 'aviso', dias }
  if (p.vigente_desde > hoy) return { etiqueta: 'Por empezar', tono: 'info', dias }
  return { etiqueta: 'Vigente', tono: 'exito', dias }
}

/**
 * La póliza que vale de cada tipo: la no anulada que vence más tarde (la que
 * mira la revisión diaria). Una más vieja ya se renovó.
 */
export function polizaVigente<T extends { tipo: string; vigente_hasta: string; anulada_en: string | null }>(polizas: T[], tipo: TipoPoliza): T | null {
  return polizas.filter((p) => p.tipo === tipo && !p.anulada_en).sort((a, b) => b.vigente_hasta.localeCompare(a.vigente_hasta))[0] ?? null
}

/**
 * La póliza que «SOAT y seguro por pagar» ofrece de ese tipo: la que vale, sin
 * vencer, de un activo en uso. Si ya se pagó lo dice `pagoDePoliza`. La usan la
 * lista y el pago hecho desde ella, que mira si su fila sigue ahí.
 */
export function polizaDeLaLista<T extends { tipo: string; vigente_hasta: string; anulada_en: string | null }>(a: { estado: string; polizas: T[] }, tipo: TipoPoliza, hoy: string): T | null {
  const p = a.estado === 'EN_USO' ? polizaVigente(a.polizas, tipo) : null
  return p && p.vigente_hasta >= hoy ? p : null
}

/** Qué hacer con la póliza que se debe y ya no sale ahí: al volver a cargar, la lista ofrece la renovada y el voucher terminaba en ella. */
export const YA_NO_ESTA_EN_LA_LISTA =
  'Esa póliza ya no sale en esta lista, porque venció, se renovó o el activo dejó de estar en uso: regístralo desde la ficha del activo.'

/**
 * Si la póliza ya se pagó: un pago que Tesorería marcó como el que la paga
 * (`cancela`: la prima en dólares pagada en soles no se suma sin tipo de
 * cambio); si no, con prima, lo pagado en su moneda la cubre; sin prima, basta
 * un pago.
 */
export function pagoDePoliza(p: { monto: number | null; moneda: string | null }, pagos: { monto: number; moneda: string; cancela?: boolean }[]): Def {
  if (pagos.length === 0) return { etiqueta: 'Por pagar', tono: 'aviso' }
  if (p.monto === null || pagos.some((g) => g.cancela)) return { etiqueta: 'Pagado', tono: 'exito' }
  const pagado = pagos.filter((g) => g.moneda === p.moneda).reduce((n, g) => n + Number(g.monto), 0)
  return Math.round(pagado * 100) >= Math.round(Number(p.monto) * 100)
    ? { etiqueta: 'Pagado', tono: 'exito' }
    : { etiqueta: 'Pago parcial', tono: 'aviso' }
}

/** Lo pagado de una póliza en la moneda de su prima: lo que falta es la prima menos esto. */
export function pagadoEnSuMoneda(p: { moneda: string | null }, pagos: { monto: number; moneda: string }[]) {
  return pagos.filter((g) => g.moneda === p.moneda).reduce((n, g) => n + Number(g.monto), 0)
}

/** Lo pagado de una póliza en la otra moneda: no se resta de la prima sin tipo de cambio, pero se dice. */
export function pagadoEnOtraMoneda(p: { moneda: string | null }, pagos: { monto: number; moneda: string }[]) {
  return p.moneda === null ? 0 : pagos.filter((g) => g.moneda !== p.moneda).reduce((n, g) => n + Number(g.monto), 0)
}

/** El SOAT lo pide el vehículo con placa, el que sale a la vía; la máquina y el montacargas sin placa, no. */
export const pideSoat = (a: { tipo: string; placa: string | null }) => a.tipo === 'VEHICULO' && a.placa !== null

/** Cómo se nombra un activo: «ABC-123 · TOYOTA HILUX», o su descripción si no tiene placa. El VIN no es un nombre. */
export function nombreDelActivo(a: { placa: string | null; descripcion: string; marca: string | null; modelo: string | null }) {
  const modelo = [a.marca, a.modelo].filter(Boolean).join(' ')
  return [a.placa ?? a.descripcion, modelo || null].filter(Boolean).join(' · ')
}

/** Los archivos que se suben: PDF o foto, como los comprobantes de Tesorería. */
export const TIPOS_ARCHIVO_ACTIVO: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
export const ACEPTA_ARCHIVO_ACTIVO = 'application/pdf,image/jpeg,image/png,image/webp'
/** El bucket privado: la ruta es `{fila}/{archivo}` (migración 20261213100000). */
export const BUCKET_ACTIVOS = 'activos'
