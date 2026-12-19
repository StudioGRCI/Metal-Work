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
  /** Tenía el visto bueno del taller: lo perdió, y se le vuelve a dar en la ficha de taller. */
  teniaVistoBueno?: boolean
}

export type LoQueCambia = {
  agregados: AccesorioDelCambio[]
  quitados: AccesorioDelCambio[]
  cambiados: AccesorioCambiado[]
}

// Como en la OT y en su PDF: los accesorios en mayúsculas.
export const mayusculas = (texto: string) => texto.toLocaleUpperCase('es-PE')

/**
 * El nombre escrito igual en mayúsculas o minúsculas, o partido en renglones,
 * no es un cambio (la base piensa lo mismo y lo guarda en un renglón).
 */
// El `\s` de JavaScript: la base escribe la misma clase, carácter por carácter
// (con el duro, el fino, el angosto y el ideográfico de lo pegado), para que una
// descripción pegada no se vea igual aquí y distinta allá.
export const enUnRenglon = (texto: string) => texto.replace(/\s+/g, ' ').trim()
// NFKC, como la base: la ligadura «ﬁ» de un PDF pegado es «fi».
export const paraComparar = (texto: string) => mayusculas(enUnRenglon(texto.normalize('NFKC')))
export const mismoNombre = (a: string, b: string) => paraComparar(a) === paraComparar(b)

/**
 * Lo que pasa con el visto bueno del accesorio que cambia: solo se vuelve a
 * dar en la ficha de taller. Las mismas palabras que el aviso de la base.
 */
export const PIERDE_EL_VISTO_BUENO = 'pierde el visto bueno: hay que volver a dárselo en la ficha de taller'
export const PERDIO_EL_VISTO_BUENO = 'perdió el visto bueno: hay que volver a dárselo en la ficha de taller'

const numero = (c: number | string) => (String(c).trim() === '' ? 1 : Number(c))
const unidad = (u: string) => u.trim() || 'unid'

/** «2 unid», o «2 unid, no incluye». */
export function comoVa(a: AccesorioDelCambio): string {
  return `${cantidad(numero(a.cantidad))} ${unidad(a.unidad)}${a.incluye ? '' : ', no incluye'}`
}

/** Solo lo que cambió de un accesorio: «antes «TOLDO», 1 unid → 2 unid, ya no incluye». */
export function queCambia({ antes, despues }: Pick<AccesorioCambiado, 'antes' | 'despues'>): string {
  const partes: string[] = []
  if (!mismoNombre(antes.descripcion, despues.descripcion)) partes.push(`antes «${mayusculas(antes.descripcion.trim())}»`)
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
        .map((a) => `${mayusculas(a.descripcion)}${vistoBueno && a.teniaVistoBueno ? ' (tenía el visto bueno del taller: si ya está montado, se retira)' : ''}`)
        .join(', ')}`,
    )
  }
  if (cambio.cambiados.length) {
    partes.push(
      `cambia ${cambio.cambiados
        .map((c) => {
          const que = [queCambia(c), vistoBueno && c.teniaVistoBueno ? PERDIO_EL_VISTO_BUENO : ''].filter(Boolean).join(', ')
          return `${mayusculas(c.despues.descripcion.trim())}${que ? ` (${que})` : ''}`
        })
        .join(', ')}`,
    )
  }
  return partes.join('; ') || 'sin cambios anotados'
}
