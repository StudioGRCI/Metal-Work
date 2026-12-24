/**
 * La orden que compra menos de lo que falta de un insumo (migración
 * 20270122120000). Es la misma cuenta de la base
 * (`compra_con_lo_que_alcanza`): lo comprado va a los primeros insumos, en el
 * orden en que se mandan; aquí solo sirve para mostrarlo antes de emitir.
 */

/** Qué pasa con lo que la orden no compra: queda por comprar, o con lo comprado alcanza. */
export type Resto = 'DESPUES' | 'ALCANZA'

const mil = (n: number) => Math.round(n * 1000)

/** Cuánto de lo que falta no lo compra esta cantidad; 0 si alcanza o si todavía no hay cantidad. */
export function loQueNoSeCompra(cantidad: string | number, insumos: { falta: number }[]): number {
  const compra = Number(cantidad)
  if (!(compra > 0)) return 0
  return Math.max(insumos.reduce((suma, i) => suma + mil(i.falta), 0) - mil(compra), 0) / 1000
}

/** Si se compra en la unidad en que se pidió. «1 CAJA» por «100 UND» no dice cuánto falta. */
export function enLaMismaUnidad(unidad: string | null | undefined, insumos: { unidad: string }[]): boolean {
  return Boolean(unidad) && insumos.length > 0 && insumos.every((i) => i.unidad === unidad)
}

/** Lo que le toca a cada insumo de esta compra y lo que le queda por comprar. Sin cantidad (`null`), cada uno va entero. */
export function repartoDeLaCompra<T extends { falta: number }>(cantidad: string | number | null, insumos: T[]): { insumo: T; compra: number; queda: number }[] {
  let resto = cantidad === null ? Infinity : mil(Number(cantidad) || 0)
  return insumos.map((insumo) => {
    const compra = Math.min(mil(insumo.falta), Math.max(resto, 0))
    resto -= compra
    return { insumo, compra: compra / 1000, queda: (mil(insumo.falta) - compra) / 1000 }
  })
}

/** Un insumo de un RQ abierto para el que compra una línea de OC, o que quedó aparte de ella. `turno`: en qué orden le compra (lo dice la base). */
export type InsumoDeLaCompra = { requerimiento: string; item: number; area: string; deOficina: boolean; falta: number; aparte: boolean; turno: number }

/**
 * Una línea de OC con los insumos que esperan de ella. `compra`: lo que compra para ellos. `corto`: lo que
 * piden los suyos y no compra; vacío si se pidió en otra unidad.
 */
export type MaterialDeLaCompra = { detalle: string; material: string; unidad: string; compra: number; corto: number | null; insumos: InsumoDeLaCompra[] }

const suma = (ns: number[]) => ns.reduce((s, n) => s + mil(n), 0) / 1000

/** «RQ-0012-2026» ordenado por año y número: el que pidió antes va primero. */
const antiguedad = (rq: string) => rq.replace(/^(.*?)(\d+)-(\d{4})$/, '$3-$2')

/** Los insumos de la línea juntos por requerimiento, el que pidió antes primero: es a quien se le compra primero. */
export function porRequerimiento(insumos: readonly InsumoDeLaCompra[]): { requerimiento: string; area: string; falta: number }[] {
  const juntos = new Map<string, { requerimiento: string; area: string; falta: number }>()
  for (const i of insumos) {
    const ya = juntos.get(i.requerimiento)
    juntos.set(i.requerimiento, { requerimiento: i.requerimiento, area: i.area, falta: suma([ya?.falta ?? 0, i.falta]) })
  }
  return [...juntos.values()].sort((a, b) => antiguedad(a.requerimiento).localeCompare(antiguedad(b.requerimiento)))
}

/** «RQ-0001-2026», «RQ-0001-2026 y RQ-0004-2026», «RQ-0001-2026, RQ-0002-2026 y 3 más». */
export function losRequerimientos(insumos: readonly InsumoDeLaCompra[]): string {
  const rqs = porRequerimiento(insumos).map((r) => r.requerimiento)
  if (rqs.length <= 2) return rqs.join(' y ')
  return rqs.length === 3 ? `${rqs[0]}, ${rqs[1]} y ${rqs[2]}` : `${rqs[0]}, ${rqs[1]} y ${rqs.length - 2} más`
}

/**
 * De una línea a medias: lo que se pide, lo que ya quedó por comprar aparte, lo que nadie compra y lo que
 * la línea compra de más para los suyos (le cabe lo que quedó aparte: la otra orden se rechazó).
 */
export function cuentaDelMaterial(m: MaterialDeLaCompra): { pedido: number; aparte: number; corto: number; sobra: number } {
  const pedido = suma(m.insumos.map((i) => i.falta))
  const aparte = suma(m.insumos.filter((i) => i.aparte).map((i) => i.falta))
  return { pedido, aparte, corto: m.corto ?? 0, sobra: m.corto === null ? 0 : Math.max(mil(m.compra) - mil(pedido) + mil(aparte), 0) / 1000 }
}

/** Lo que le toca a cada requerimiento si la línea compra esa cantidad. */
export type ParteDelRequerimiento = { requerimiento: string; area: string; falta: number; compra: number; queda: number }

/**
 * Cómo reparte la línea esa cantidad entre sus requerimientos, igual que la base: primero los insumos que
 * van en ella, y lo que había quedado aparte solo toma lo que sobra. Un
 * insumo que quedó aparte no se le quita a otro por haber pedido antes. Sin cantidad (`null`), van enteros.
 */
export function repartoPorRequerimiento(cantidad: string | number | null, insumos: readonly InsumoDeLaCompra[]): ParteDelRequerimiento[] {
  const partes = repartoDeLaCompra(cantidad, [...insumos].sort((a, b) => a.turno - b.turno))
  return porRequerimiento(insumos).map((r) => {
    const suyas = partes.filter((p) => p.insumo.requerimiento === r.requerimiento)
    return { ...r, compra: suma(suyas.map((p) => p.compra)), queda: suma(suyas.map((p) => p.queda)) }
  })
}

/** Lo que se dijo de lo que la línea no compra; vacío si una parte quedó por comprar y otra no la compra nadie. */
export function restoDeAhora(m: MaterialDeLaCompra): Resto | null {
  const { aparte, corto } = cuentaDelMaterial(m)
  if (aparte > 0 && corto > 0) return null
  return corto > 0 ? 'ALCANZA' : 'DESPUES'
}

/** Al subir la cantidad de una línea, cuánto de lo que había quedado aparte vuelve a ella. */
export function loQueVuelve(cantidad: string | number, insumos: readonly InsumoDeLaCompra[]): number {
  const enLaOrden = suma(insumos.filter((i) => !i.aparte).map((i) => i.falta))
  const aparte = suma(insumos.filter((i) => i.aparte).map((i) => i.falta))
  return Math.max(Math.min(mil(Number(cantidad) || 0) - mil(enLaOrden), mil(aparte)), 0) / 1000
}
