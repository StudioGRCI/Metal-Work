import type { Tono } from '@/components/ui/etiqueta-estado'

/**
 * La OC directa de un área administrativa (migración 20261204420000):
 * Administración, RR. HH. y Contabilidad la emiten, Gerencia la aprueba,
 * Tesorería la paga y el área la marca «Recibido». No va al conductor ni al
 * almacén.
 */
export type CompraDelArea = {
  id: string
  numero: string | null
  referencia: string
  proveedor: string
  motivo: string | null
  codigo_interno: string | null
  moneda: string
  con_factura: boolean
  total: number
  aprobacion: string
  motivo_rechazo: string | null
  motivo_anulacion: string | null
  creado_en: string
  emisor: string | null
  aprobado_en: string | null
  recibida_en: string | null
  receptor: string | null
  /** La factura o la boleta adjuntas y vigentes. */
  comprobantes: number
  factura_registrada: boolean
  pagada: boolean
  area: string
}

/** El paso en que va, con lo que espera: lo que se ve en la insignia de la fila. */
export function situacionDeLaCompraDelArea(c: Pick<CompraDelArea, 'aprobacion' | 'recibida_en' | 'pagada'>): { etiqueta: string; tono: Tono } {
  if (c.aprobacion === 'POR_APROBAR') return { etiqueta: 'Espera a Gerencia', tono: 'aviso' }
  if (c.aprobacion === 'RECHAZADA') return { etiqueta: 'Rechazada', tono: 'peligro' }
  if (c.aprobacion === 'ANULADA') return { etiqueta: 'Anulada', tono: 'peligro' }
  if (c.recibida_en && c.pagada) return { etiqueta: 'Recibida y pagada', tono: 'exito' }
  if (c.recibida_en) return { etiqueta: 'Recibida · falta el pago', tono: 'info' }
  if (c.pagada) return { etiqueta: 'Pagada · por recibir', tono: 'info' }
  return { etiqueta: 'Aprobada · en Tesorería', tono: 'info' }
}

/**
 * Lo que le toca al área en esa OC, en una frase: adjuntar el comprobante o
 * marcar «Recibido». `null` cuando no le toca nada.
 */
export function loQueLeTocaAlArea(c: Pick<CompraDelArea, 'aprobacion' | 'recibida_en' | 'comprobantes' | 'con_factura'>): string | null {
  if (c.aprobacion !== 'APROBADA') return null
  const falta = [
    c.comprobantes === 0 ? (c.con_factura ? 'adjuntar la factura' : 'adjuntar la boleta') : null,
    c.recibida_en ? null : 'marcar «Recibido» cuando llegue',
  ].filter(Boolean)
  return falta.length ? `Te falta ${falta.join(' y ')}.` : null
}
