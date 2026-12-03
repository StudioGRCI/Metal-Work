/**
 * La ficha técnica de la unidad, que Diseño adjunta a la OT en dos partes
 * (`ot_adjuntos.parte`, migración 20261203200000; observación de Diseño del
 * 2026-12-02: «no es específica, qué datos y quién los llena»). Con ellas se
 * hacen los logos y los trámites.
 */
export type ParteDeFicha = 'MEDIDAS' | 'VISTAS'

export const PARTES_DE_FICHA: Record<ParteDeFicha, { etiqueta: string; lleva: string; falta: string }> = {
  // `lleva` es una guía, no una regla de la base: lo que DKS pidió son «medidas generales y vistas».
  MEDIDAS: { etiqueta: 'Medidas generales', lleva: 'Las de la unidad: largo, ancho y alto.', falta: 'las medidas generales' },
  VISTAS: { etiqueta: 'Vistas', lleva: 'Las de la unidad: frontal, lateral, posterior y superior.', falta: 'las vistas' },
}

export const ORDEN_DE_PARTES: readonly ParteDeFicha[] = ['MEDIDAS', 'VISTAS']

export const esParteDeFicha = (valor: unknown): valor is ParteDeFicha => valor === 'MEDIDAS' || valor === 'VISTAS'

/** «Ficha técnica · Medidas generales», para la lista de archivos de la orden. */
export const etiquetaDeFicha = (parte: string | null | undefined) =>
  esParteDeFicha(parte) ? `Ficha técnica · ${PARTES_DE_FICHA[parte].etiqueta.toLowerCase()}` : 'Ficha técnica'

/**
 * Qué le falta a la ficha de una OT, en palabras: «las vistas», «las medidas
 * generales y las vistas», o `null` si están las dos.
 */
export function loQueFaltaDeLaFicha(partes: readonly (string | null | undefined)[]): string | null {
  const faltan = ORDEN_DE_PARTES.filter((p) => !partes.includes(p)).map((p) => PARTES_DE_FICHA[p].falta)
  return faltan.length === 0 ? null : faltan.join(' y ')
}

/**
 * Quién ve la ficha técnica, como `puede_ver_ficha_tecnica()` (migración
 * 20261203300000): quien abre la OT, el Tramitador, los supervisores de área y
 * quien tiene el permiso de solo consulta (la Gerencia de Producción). A los
 * supervisores la base se la da por su área solo en Acabados y en Producción;
 * desde el 2026-12-02 consultan además la OT, y con eso la ven los tres.
 */
export const PERMISOS_VER_FICHA = ['ordenes.ver', 'tramites.gestionar', 'codigos_internos.area', 'diseno.ver_ficha_tecnica'] as const
