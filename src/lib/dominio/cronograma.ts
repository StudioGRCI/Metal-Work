/**
 * El cronograma de actividades de un área dentro del plazo que Recursos Humanos
 * le dio (migración 20261204200000): qué días de taller ocupa cada actividad,
 * cuáles quedan libres y cuál se salió del plazo. Funciones puras: las usan las
 * páginas de servidor y los formularios del navegador.
 */

/** Lo mínimo de una etapa o actividad para ubicarla en los días. */
export type ConFechas = { padre_id?: string | null; inicio_plan: string | null; fin_plan: string | null }

/** El tramo que cubren las etapas de arriba con sus dos fechas, para pedir sus días de taller una sola vez. */
export function tramoDeLasEtapas(etapas: readonly ConFechas[]): { desde: string; hasta: string } | null {
  let desde: string | null = null
  let hasta: string | null = null
  for (const e of etapas) {
    if (e.padre_id || !e.inicio_plan || !e.fin_plan) continue
    if (!desde || e.inicio_plan < desde) desde = e.inicio_plan
    if (!hasta || e.fin_plan > hasta) hasta = e.fin_plan
  }
  return desde && hasta ? { desde, hasta } : null
}

/** Los días de taller del plazo de una etapa, sacados de los del tramo. */
export function diasDelPlazo(diasDeTaller: readonly string[], etapa: ConFechas): string[] {
  const { inicio_plan: inicio, fin_plan: fin } = etapa
  if (!inicio || !fin) return []
  return diasDeTaller.filter((d) => d >= inicio && d <= fin)
}

/** La actividad empieza antes o termina después del plazo de su etapa (Recursos Humanos acortó el plazo, o es de antes). */
export function fueraDelPlazo(actividad: ConFechas, etapa: ConFechas): boolean {
  const { inicio_plan: ai, fin_plan: af } = actividad
  const { inicio_plan: ei, fin_plan: ef } = etapa
  return Boolean(
    (ei && ((ai && ai < ei) || (af && af < ei))) || (ef && ((af && af > ef) || (ai && ai > ef))),
  )
}

/**
 * Qué columnas (días de taller) ocupa la actividad: de la primera a la última,
 * contando solo las que caen dentro de los días dados. `null` si no tiene sus
 * dos fechas o no toca ningún día.
 */
export function barraEnLosDias(dias: readonly string[], actividad: ConFechas): { desde: number; hasta: number } | null {
  const { inicio_plan: inicio, fin_plan: fin } = actividad
  if (!inicio || !fin) return null
  let desde = -1
  let hasta = -1
  dias.forEach((d, i) => {
    if (d < inicio || d > fin) return
    if (desde === -1) desde = i
    hasta = i
  })
  return desde === -1 ? null : { desde, hasta }
}

/** Los días de taller del plazo en que ninguna actividad está puesta. */
export function diasLibres(dias: readonly string[], actividades: readonly ConFechas[]): string[] {
  return dias.filter((d) => !actividades.some((a) => a.inicio_plan && a.fin_plan && a.inicio_plan <= d && d <= a.fin_plan))
}

const DIAS_DE_LA_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const

/** «Lun» de una fecha plana (YYYY-MM-DD), sin convertirla a la hora local. */
export function diaDeLaSemana(dia: string): string {
  return DIAS_DE_LA_SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]
}

/** «07/12» de una fecha plana. */
export function diaYMes(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
}
