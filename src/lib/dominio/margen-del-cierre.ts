/**
 * Qué margen se pinta de un código interno. Con el costeo cerrado manda el que
 * quedó congelado ese día: el de hoy se sigue moviendo (un recibo del mes que
 * llega tarde), y con el rótulo «Margen al cierre» Gerencia leía uno creyendo
 * leer el otro (supervisión del 23/12/2026). Sin importar valores: lo carga
 * `margen-del-cierre.test.mjs` con `node --test`.
 */
export type Margen = { pct: number | null; pen: number | null }

export type MargenDelCodigo = Margen & {
  /** El costeo está cerrado: `pct` y `pen` son los congelados, vacíos si se cerró sin margen. */
  alCierre: boolean
  /** El de hoy, solo si el costeo está cerrado y ya no se lee igual que el congelado. */
  hoy: { pct: number; pen: number | null } | null
}

/** Las pantallas lo dan con un decimal: lo que no lo cambia no se anuncia como distinto. */
const comoSeLee = (pct: number) => Math.round(pct * 10)

export function margenDelCodigo(vivo: Margen, cerrado: Margen | null): MargenDelCodigo {
  if (!cerrado) return { ...vivo, alCierre: false, hoy: null }
  const cambio = vivo.pct !== null && (cerrado.pct === null || comoSeLee(vivo.pct) !== comoSeLee(cerrado.pct))
  return { ...cerrado, alCierre: true, hoy: cambio && vivo.pct !== null ? { pct: vivo.pct, pen: vivo.pen } : null }
}
