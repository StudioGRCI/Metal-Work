/**
 * Cuál unidad de la cotización es esta: «Unidad 2 de 3», «1 unidad», o solo
 * «Unidad 2» cuando la versión que vale se archivó sin sus unidades (antes de
 * la migración 20261223100000).
 */
export function unidadDeLaCotizacion(unidades: number | null, unidad: number | null): string {
  if (unidades === null) return unidad ? `Unidad ${unidad}` : '—'
  return unidades > 1 ? `Unidad ${unidad ?? '—'} de ${unidades}` : '1 unidad'
}
