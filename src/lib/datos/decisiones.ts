import 'server-only'

import { enlaceCodigo } from '@/lib/dominio/codigos-internos'
import { VISTA_DEL_ESTADO, type EnQueVaElRxh } from '@/lib/dominio/rxh-personal'
import { rutaDeLaOrden } from '@/lib/dominio/tributos'
import { createClient } from '@/lib/supabase/server'

/**
 * Lo que Gerencia ya decidió (plan 12, entrega 12.2), en lectura. Sale de
 * `decisiones_tomadas`, que reúne las columnas que ya guardan quién y cuándo
 * —y la bitácora solo donde no hay columna— y devuelve lo que decidió el
 * puesto de quien mira. Sin montos: el monto lo dice la pantalla de cada
 * documento, con su permiso.
 */
export const TIPOS_DE_DECISION = [
  'COTIZACION',
  'COMPRA',
  'SERVICIO',
  'REPORTE_DIARIO',
  'TRABAJO_SIN_ORDEN',
  'CIERRE_CODIGO',
  'ORDEN_TRABAJO',
  'TRIBUTO',
  'SUBCONTRATO',
  'RXH',
  'TRAMITE',
] as const
export type TipoDecision = (typeof TIPOS_DE_DECISION)[number]

export const NOMBRE_DEL_TIPO: Record<TipoDecision, { uno: string; varios: string }> = {
  COTIZACION: { uno: 'Cotización', varios: 'Cotizaciones' },
  COMPRA: { uno: 'Orden de compra', varios: 'Compras' },
  SERVICIO: { uno: 'Orden de servicio', varios: 'Servicios' },
  REPORTE_DIARIO: { uno: 'Reporte diario', varios: 'Reportes diarios' },
  TRABAJO_SIN_ORDEN: { uno: 'Trabajo sin orden', varios: 'Trabajos sin orden' },
  CIERRE_CODIGO: { uno: 'Costeo del código', varios: 'Cierre de códigos' },
  ORDEN_TRABAJO: { uno: 'Orden de trabajo', varios: 'Órdenes de trabajo' },
  TRIBUTO: { uno: 'Orden de tributos', varios: 'Tributos' },
  SUBCONTRATO: { uno: 'Costo del subcontrato', varios: 'Subcontratos' },
  RXH: { uno: 'Recibo por honorarios', varios: 'Recibos del personal' },
  TRAMITE: { uno: 'Trámite', varios: 'Trámites' },
}

export type Decision = 'APROBADO' | 'DEVUELTO' | 'ANULADO' | 'VISTO' | 'CERRADO' | 'REABIERTO'

/** En sustantivo, para que valga igual para la OT, la cotización y el reporte («Anulación», no «Anulado»). */
export const DECISION: Record<Decision, { etiqueta: string; varias: string; tono: 'exito' | 'aviso' | 'peligro' | 'neutro' }> = {
  APROBADO: { etiqueta: 'Aprobación', varias: 'Aprobaciones', tono: 'exito' },
  VISTO: { etiqueta: 'Visto bueno', varias: 'Vistos buenos', tono: 'exito' },
  CERRADO: { etiqueta: 'Cierre del costeo', varias: 'Cierres del costeo', tono: 'exito' },
  DEVUELTO: { etiqueta: 'Devolución', varias: 'Devoluciones', tono: 'aviso' },
  REABIERTO: { etiqueta: 'Reapertura', varias: 'Reaperturas', tono: 'aviso' },
  ANULADO: { etiqueta: 'Anulación', varias: 'Anulaciones', tono: 'peligro' },
}
export const DECISIONES = Object.keys(DECISION) as Decision[]

/** Cómo se nombra en su fila: la orden de tributos se rechaza y se genera otra, y del trámite se decide su anulación. */
export function etiquetaDeLaDecision(tipo: TipoDecision, decision: Decision): string {
  if (decision === 'DEVUELTO' && tipo === 'TRIBUTO') return 'Rechazo'
  if (decision === 'DEVUELTO' && tipo === 'TRAMITE') return 'Anulación no aprobada'
  return DECISION[decision].etiqueta
}

export type FilaDecision = {
  /** Única por fila: un documento puede tener varias decisiones en el mes. */
  clave: string
  tipo: TipoDecision
  nombre: string
  detalle: string | null
  /** El código interno del documento, si lleva uno. */
  codigo: string | null
  decision: Decision
  en: string
  puesto: string | null
  motivo: string | null
  /** A la pantalla donde vive el documento. */
  ruta: string
}

function rutaDe(tipo: TipoDecision, documento: string, nombre: string, codigo: string | null, enlace: string | null): string {
  switch (tipo) {
    case 'COTIZACION':
      // La lista de cotizaciones esconde las anuladas si no se las pide: el salto lleva su filtro.
      return `/cotizaciones/pdf?${new URLSearchParams({ q: nombre, ...(enlace === 'ANULADA' ? { estado: 'ANULADA' } : {}) })}#${documento}`
    case 'COMPRA':
      return `/compras/ordenes#oc-${documento}`
    case 'SERVICIO':
      return `/compras/servicios#os-${documento}`
    case 'REPORTE_DIARIO':
      return `/reportes-diarios/${documento}`
    case 'TRABAJO_SIN_ORDEN':
      return enlace ? `/avance/trabajos/${enlace}` : '/avance/trabajos'
    case 'CIERRE_CODIGO':
      return enlaceCodigo(codigo ?? nombre, 'costeo')
    case 'ORDEN_TRABAJO':
      return `/ordenes/${documento}`
    case 'TRIBUTO':
      return rutaDeLaOrden(documento)
    case 'SUBCONTRATO':
      return `/subcontratos/${documento}#costo`
    case 'RXH':
      // Su lista abre por pestañas, y el enlace dice en cuál está hoy el recibo.
      return `/rrhh/recibos-por-honorarios?ver=${VISTA_DEL_ESTADO[(enlace ?? 'POR_APROBAR') as EnQueVaElRxh] ?? 'por-aprobar'}#rxh-${documento}`
    case 'TRAMITE':
      return `/tramites/${documento}`
  }
}

/** El primer y el último día de un mes `YYYY-MM`. */
export function diasDelMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return { desde: `${mes}-01`, hasta: `${mes}-${String(ultimo).padStart(2, '0')}` }
}

/**
 * Las decisiones del puesto de quien mira en un mes, lo más reciente primero. Lanza si la base no
 * responde, o si devuelve un tipo o una decisión que la pantalla no sabe mostrar: nunca sale con
 * filas de menos sin decirlo.
 */
export async function decisionesDelMes(mes: string): Promise<FilaDecision[]> {
  const { desde, hasta } = diasDelMes(mes)
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('decisiones_tomadas', { p_desde: desde, p_hasta: hasta })
  if (error) throw new Error(`No se pudieron leer las decisiones: ${error.message}`)
  return (data ?? []).map((f, i) => {
    const tipo = f.tipo as TipoDecision
    const decision = f.decision as Decision
    if (!f.documento || !f.decidido_en || !(tipo in NOMBRE_DEL_TIPO) || !(decision in DECISION)) {
      throw new Error(`La base devolvió una decisión que esta pantalla no sabe mostrar (${f.tipo ?? 'sin tipo'}, ${f.decision ?? 'sin decisión'}).`)
    }
    const nombre = f.nombre ?? '—'
    return {
      clave: `${f.documento}-${decision}-${f.decidido_en}-${i}`,
      tipo,
      nombre,
      detalle: f.detalle,
      codigo: f.codigo,
      decision,
      en: f.decidido_en,
      puesto: f.puesto,
      motivo: f.motivo,
      ruta: rutaDe(tipo, f.documento, nombre, f.codigo, f.enlace),
    }
  })
}
