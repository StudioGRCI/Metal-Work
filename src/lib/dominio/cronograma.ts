/**
 * El cronograma de actividades de un área dentro del plazo que Recursos Humanos
 * le dio (migración 20261204200000): qué días de taller ocupa cada actividad,
 * cuáles quedan libres y cuál se salió del plazo. Funciones puras: las usan las
 * páginas de servidor y los formularios del navegador.
 */

/** Lo mínimo de una etapa o actividad para ubicarla en los días. */
export type ConFechas = { padre_id?: string | null; inicio_plan: string | null; fin_plan: string | null }

/**
 * Los plazos de las etapas de arriba con sus dos fechas, sin repetir, para pedir
 * sus días de taller de una vez (`dias_de_taller_de_los_tramos`). Cada plazo va
 * aparte: uno de la primera a la última fecha de una página cortaba los demás.
 */
export function tramosDeLasEtapas(etapas: readonly ConFechas[]): { desde: string[]; hasta: string[] } {
  const vistos = new Set<string>()
  const desde: string[] = []
  const hasta: string[] = []
  for (const e of etapas) {
    if (e.padre_id || !e.inicio_plan || !e.fin_plan || e.fin_plan < e.inicio_plan) continue
    const clave = `${e.inicio_plan}|${e.fin_plan}`
    if (vistos.has(clave)) continue
    vistos.add(clave)
    desde.push(e.inicio_plan)
    hasta.push(e.fin_plan)
  }
  return { desde, hasta }
}

/** La base da los días de cada plazo hasta un año: el que pasa de un año se dice, no se pinta cortado. */
export function plazoDeMasDeUnAnio(etapa: ConFechas): boolean {
  const { inicio_plan: inicio, fin_plan: fin } = etapa
  if (!inicio || !fin) return false
  return (Date.parse(`${fin}T12:00:00Z`) - Date.parse(`${inicio}T12:00:00Z`)) / 86_400_000 > 366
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

/**
 * Los días del plazo en tramos seguidos para la lista del teléfono: los días
 * seguidos con las mismas actividades (o con ninguna) van en un renglón
 * («Mié 16/12 – Lun 28/12»), y hoy va siempre en el suyo. Un plazo de 39 días
 * eran 39 renglones con la misma actividad repetida.
 */
export function diasEnTramos(
  dias: readonly string[],
  actividades: readonly (ConFechas & { id: string })[],
  hoy: string,
): { desde: string; hasta: string; dias: number; ids: string[] }[] {
  const tramos: { desde: string; hasta: string; dias: number; ids: string[]; clave: string }[] = []
  for (const d of dias) {
    const ids = actividades.filter((a) => a.inicio_plan && a.fin_plan && a.inicio_plan <= d && d <= a.fin_plan).map((a) => a.id)
    const clave = ids.join('|')
    const ultimo = tramos.at(-1)
    if (ultimo && ultimo.clave === clave && d !== hoy && ultimo.hasta !== hoy) {
      ultimo.hasta = d
      ultimo.dias += 1
    } else tramos.push({ desde: d, hasta: d, dias: 1, ids, clave })
  }
  return tramos.map((t) => ({ desde: t.desde, hasta: t.hasta, dias: t.dias, ids: t.ids }))
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'] as const

/** «dic» de una fecha plana: el mes, en la primera columna del cronograma y en cada día 1. */
export function mesCorto(dia: string): string {
  return MESES[Number(dia.slice(5, 7)) - 1]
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
