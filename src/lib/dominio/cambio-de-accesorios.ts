import { cantidad } from '@/lib/format'

/**
 * Cómo se dice un cambio de accesorios de la OT con el taller ya empezado
 * (migración 20261229100000), igual en la franja, en su aviso y en el
 * formulario que lo arma: en las palabras con que el aviso llega a la planta.
 * Puro, para el servidor y el navegador.
 */

/** Un accesorio como quedó anotado en el cambio. */
export type AccesorioDelCambio = {
  descripcion: string
  cantidad: number | string
  unidad: string
  incluye: boolean
  /** El que se quita: tenía el visto bueno del taller. */
  teniaVistoBueno?: boolean
}

export type AccesorioCambiado = {
  antes: AccesorioDelCambio
  despues: AccesorioDelCambio
  /** Tenía el visto bueno del taller: lo perdió y el taller lo vuelve a revisar. */
  teniaVistoBueno?: boolean
}

export type LoQueCambia = {
  agregados: AccesorioDelCambio[]
  quitados: AccesorioDelCambio[]
  cambiados: AccesorioCambiado[]
}

// Como en la OT y en su PDF: los accesorios en mayúsculas.
export const mayusculas = (texto: string) => texto.toLocaleUpperCase('es-PE')

const numero = (c: number | string) => (String(c).trim() === '' ? 1 : Number(c))
const unidad = (u: string) => u.trim() || 'unid'

/** «2 unid», o «2 unid, no incluye». */
export function comoVa(a: AccesorioDelCambio): string {
  return `${cantidad(numero(a.cantidad))} ${unidad(a.unidad)}${a.incluye ? '' : ', no incluye'}`
}

/** Solo lo que cambió de un accesorio: «antes «TOLDO», 1 unid → 2 unid, ya no incluye». */
export function queCambia({ antes, despues }: Pick<AccesorioCambiado, 'antes' | 'despues'>): string {
  const partes: string[] = []
  if (antes.descripcion.trim() !== despues.descripcion.trim()) partes.push(`antes «${mayusculas(antes.descripcion.trim())}»`)
  if (numero(antes.cantidad) !== numero(despues.cantidad) || unidad(antes.unidad) !== unidad(despues.unidad)) {
    partes.push(`${cantidad(numero(antes.cantidad))} ${unidad(antes.unidad)} → ${cantidad(numero(despues.cantidad))} ${unidad(despues.unidad)}`)
  }
  if (antes.incluye !== despues.incluye) partes.push(despues.incluye ? 'ahora incluye' : 'ya no incluye')
  return partes.join(', ')
}

/**
 * «se agrega TOLDO (1 unid); se quita LUCES; cambia PORTA LLANTAS (1 unid → 2
 * unid)», como lo lee la planta. Con `vistoBueno`, dice cuáles tenían el visto
 * bueno del taller.
 */
export function resumenDelCambio(cambio: LoQueCambia, { vistoBueno = true }: { vistoBueno?: boolean } = {}): string {
  const partes: string[] = []
  if (cambio.agregados.length) {
    partes.push(`se agrega ${cambio.agregados.map((a) => `${mayusculas(a.descripcion.trim() || 'un accesorio sin descripción')} (${comoVa(a)})`).join(', ')}`)
  }
  if (cambio.quitados.length) {
    partes.push(
      `se quita ${cambio.quitados
        .map((a) => `${mayusculas(a.descripcion)}${vistoBueno && a.teniaVistoBueno ? ' (tenía el visto bueno del taller)' : ''}`)
        .join(', ')}`,
    )
  }
  if (cambio.cambiados.length) {
    partes.push(
      `cambia ${cambio.cambiados
        .map((c) => {
          const que = [queCambia(c), vistoBueno && c.teniaVistoBueno ? 'el taller lo vuelve a revisar' : ''].filter(Boolean).join(', ')
          return `${mayusculas(c.despues.descripcion.trim())}${que ? ` (${que})` : ''}`
        })
        .join(', ')}`,
    )
  }
  return partes.join('; ') || 'sin cambios anotados'
}
