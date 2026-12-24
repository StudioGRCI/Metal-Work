/**
 * Qué le pasa a cada material frente a su stock mínimo. La misma cuenta y las
 * mismas palabras en Reposición, en el Kardex y en el Dashboard.
 *
 * Va sin alias de importación para probarlo con `node --test`.
 */
export type FrenteAlMinimo = {
  /** Alguna vez entró, salió o se contó: hasta entonces no se sabe cuánto hay, y «0» no es un dato. */
  con_kardex: boolean
  existencia: number
  stock_minimo: number | null
  /** Lo que falta comprar, ya descontado lo que viene en una OC. */
  comprar: number
}

/**
 * - `reponer`: tiene kardex y, con lo que ya viene, no llega al mínimo.
 * - `ya-viene`: hoy está bajo el mínimo, pero lo que viene en una OC alcanza.
 * - `sin-contar`: tiene mínimo y nunca pasó por el kardex.
 * - `null`: no falta, o no tiene mínimo.
 */
export type CasoDeReposicion = 'reponer' | 'ya-viene' | 'sin-contar'

export function casoDeReposicion(m: FrenteAlMinimo): CasoDeReposicion | null {
  // Un mínimo de cero no pide tener nada: ni falta ni hay que contarlo por eso.
  if (m.stock_minimo === null || m.stock_minimo <= 0) return null
  if (!m.con_kardex) return 'sin-contar'
  if (m.comprar > 0) return 'reponer'
  return m.existencia < m.stock_minimo ? 'ya-viene' : null
}

/** La lista partida en sus tres casos. */
export function repartirReposicion<T extends FrenteAlMinimo>(lista: readonly T[]): { porReponer: T[]; yaVienen: T[]; sinContar: T[] } {
  const de = (caso: CasoDeReposicion) => lista.filter((m) => casoDeReposicion(m) === caso)
  return { porReponer: de('reponer'), yaVienen: de('ya-viene'), sinContar: de('sin-contar') }
}

/** «3 por reponer», «1 bajo el mínimo que ya viene», «205 sin contar todavía». */
export function decirReposicion(caso: CasoDeReposicion, n: number): string {
  if (caso === 'reponer') return `${n} por reponer`
  if (caso === 'ya-viene') return n === 1 ? '1 bajo el mínimo que ya viene' : `${n} bajo el mínimo que ya vienen`
  return `${n} sin contar todavía`
}

/** Primero lo que más salió, que es lo que antes se acaba; después, por nombre. */
export function porLoQueMasSale(a: { salio_90_dias: number; descripcion: string }, b: { salio_90_dias: number; descripcion: string }): number {
  return b.salio_90_dias - a.salio_90_dias || a.descripcion.localeCompare(b.descripcion, 'es')
}
