/**
 * El filtro `ver` de Órdenes de compra y Órdenes de servicio: quién tiene cada
 * orden y qué le falta. Las dos pantallas llevan las mismas pastillas, para que
 * Logística encuentre lo suyo igual en las dos.
 *
 * Quién la tiene sale del recorrido, por la clave de lo que se espera y no por
 * el puesto: la base nombra el puesto con la cuenta que emitió la orden.
 *
 * Va sin alias de importación para probarlo con `node --test`.
 */
export type FiltroDeOrdenes = 'logistica' | 'observadas' | 'atrasadas' | 'gerencia' | 'sin-comprobante' | 'cerradas'

const FILTROS: { valor: FiltroDeOrdenes; etiqueta: string }[] = [
  { valor: 'logistica', etiqueta: 'Las tiene Logística' },
  { valor: 'observadas', etiqueta: 'Observadas por Almacén' },
  { valor: 'atrasadas', etiqueta: 'Atrasadas' },
  { valor: 'gerencia', etiqueta: 'Esperan a Gerencia' },
  { valor: 'sin-comprobante', etiqueta: 'Sin comprobante' },
  { valor: 'cerradas', etiqueta: 'Rechazadas o anuladas' },
]

export type OrdenParaFiltrar = {
  aprobacion: string
  /** Anulada en su estado, aparte de la aprobación (la OS). */
  anulada?: boolean
  /** Lo que se espera ahora, del paso AHORA de su recorrido; `null` si no espera a nadie. */
  espera: string | null
  atrasada: boolean
  /** Almacén la recibió y anotó que algo no está bien, sin resolver. */
  observada?: boolean
  sinComprobante?: boolean
  /** Compra solo insumos de un RQA: la lleva Administración, y Logística solo le programa el recojo. */
  deRqa?: boolean
}

/** Una orden de compra vista por estos filtros: la lista y su reporte la leen igual. */
export function ordenDeCompraParaFiltrar(
  c: { aprobacion: string; tiene_factura: boolean; requerimientos: readonly string[] },
  de: {
    plazo: { atrasada?: boolean | null } | undefined
    recorrido: readonly { situacion: string; espera?: string | null }[] | undefined
    observada: boolean
    /** Lo que Logística dijo que ya no llega (`cierreDeLaCompra`): de la que no llegó nada no se espera comprobante. */
    cierre?: 'PARTE' | 'TODO' | null
  },
): OrdenParaFiltrar {
  return {
    aprobacion: c.aprobacion,
    espera: de.recorrido?.find((p) => p.situacion === 'AHORA')?.espera ?? null,
    atrasada: Boolean(de.plazo?.atrasada),
    observada: de.observada,
    sinComprobante: !c.tiene_factura && de.cierre !== 'TODO',
    deRqa: compraSoloDeRqa(c.requerimientos),
  }
}

/** Lo que la orden espera de Logística: mandarla a recojo, programarlo, traer lo que falta, iniciar el servicio. */
const DE_LOGISTICA = ['MANDAR_A_RECOJO', 'PROGRAMAR', 'OBSERVADO', 'FALTA_LLEGAR', 'INICIAR']

/** La OC compra solo insumos de RQA (RQA-0001-2026…): la que lleva Administración. */
export const compraSoloDeRqa = (requerimientos: readonly string[]): boolean =>
  requerimientos.length > 0 && requerimientos.every((rq) => rq.startsWith('RQA-'))

export const estaCerrada = (o: Pick<OrdenParaFiltrar, 'aprobacion' | 'anulada'>): boolean =>
  Boolean(o.anulada) || o.aprobacion === 'RECHAZADA' || o.aprobacion === 'ANULADA'

export function pasaElFiltro(o: OrdenParaFiltrar, ver: FiltroDeOrdenes | null): boolean {
  if (ver === null) return true
  const cerrada = estaCerrada(o)
  if (ver === 'cerradas') return cerrada
  if (cerrada) return false
  if (ver === 'logistica') return o.espera !== null && (o.deRqa ? o.espera === 'PROGRAMAR' : DE_LOGISTICA.includes(o.espera))
  if (ver === 'observadas') return Boolean(o.observada)
  if (ver === 'atrasadas') return o.atrasada
  if (ver === 'gerencia') return o.aprobacion === 'POR_APROBAR'
  return Boolean(o.sinComprobante)
}

/** Lo que dice la URL, si es un filtro de esta pantalla que hoy se puede calcular. */
export function filtroDeOrdenes(valor: string | string[] | undefined, sinDatos: readonly FiltroDeOrdenes[] = []): FiltroDeOrdenes | null {
  const f = FILTROS.find((x) => x.valor === valor)
  return f && !sinDatos.includes(f.valor) ? f.valor : null
}

/** El filtro puesto, dicho dentro de una frase: «esperan a Gerencia». */
export function filtroDeOrdenesEnPalabras(ver: FiltroDeOrdenes): string {
  const { etiqueta } = FILTROS.find((f) => f.valor === ver)!
  return `${etiqueta[0].toLowerCase()}${etiqueta.slice(1)}`
}

/**
 * Las pastillas con su cuenta. La que no tiene ninguna no se pinta, salvo la
 * puesta (para poder quitarla) y «Atrasadas», que en cero también es un dato.
 * `sinDatos`: las que hoy no se pueden calcular porque la base no contestó.
 */
export function opcionesDeOrdenes(
  ordenes: readonly OrdenParaFiltrar[],
  activo: FiltroDeOrdenes | null,
  sinDatos: readonly FiltroDeOrdenes[] = [],
): { valor: FiltroDeOrdenes | null; etiqueta: string }[] {
  return [
    { valor: null, etiqueta: `Todas (${ordenes.length})` },
    ...FILTROS.filter((f) => !sinDatos.includes(f.valor))
      .map((f) => ({ ...f, cuantas: ordenes.filter((o) => pasaElFiltro(o, f.valor)).length }))
      .filter((f) => f.cuantas > 0 || f.valor === activo || (f.valor === 'atrasadas' && ordenes.length > 0))
      .map((f) => ({ valor: f.valor, etiqueta: `${f.etiqueta} (${f.cuantas})` })),
  ]
}

/** Las rechazadas y anuladas al final, sin cambiar el orden de las demás. */
export function cerradasAlFinal<T>(ordenes: readonly T[], cerrada: (o: T) => boolean): T[] {
  return [...ordenes.filter((o) => !cerrada(o)), ...ordenes.filter(cerrada)]
}

/**
 * La unidad de la OS sin el código interno, que va delante en la misma celda:
 * «F3P-772 · FUL_CM5T_11_2026» se lee «F3P-772». `null` si solo era el código.
 */
export function unidadSinSuCodigo(unidad: string | null, codigo: string | null): string | null {
  if (!unidad) return null
  if (!codigo) return unidad
  const llave = (t: string) => t.trim().toUpperCase()
  const partes = unidad.split(' · ').filter((p) => p.trim() && llave(p) !== llave(codigo))
  return partes.length > 0 ? partes.join(' · ') : null
}
