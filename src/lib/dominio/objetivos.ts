/**
 * Las funciones (MOF) y los objetivos mensuales de cada área (migración
 * 20261201100000, plan de informes mensuales, entrega 1). Lo que no es
 * consulta: los nombres de cada valor, cómo se dice una meta y en qué mes está
 * cada renglón. Las reglas las pone la base; esto solo las nombra.
 */
export const TIPOS_OBJETIVO = ['FUNCION', 'OBJETIVO'] as const
export type TipoObjetivo = (typeof TIPOS_OBJETIVO)[number]

export const UNIDADES_META = ['PORCENTAJE', 'UNIDADES', 'DIAS', 'HORAS', 'SOLES', 'VECES'] as const
export type UnidadMeta = (typeof UNIDADES_META)[number]

/** Cómo se elige la unidad en el formulario. */
export const UNIDAD_META: Record<UnidadMeta, string> = {
  PORCENTAJE: 'Porcentaje (%)',
  UNIDADES: 'Unidades',
  DIAS: 'Días',
  HORAS: 'Horas',
  SOLES: 'Soles (S/)',
  VECES: 'Veces',
}

export const SENTIDOS_META = ['MAS', 'MENOS'] as const
export type SentidoMeta = (typeof SENTIDOS_META)[number]

/** Cómo se elige el sentido en el formulario. */
export const SENTIDO_META: Record<SentidoMeta, string> = {
  MAS: 'Llegar a la meta o pasarla',
  MENOS: 'No pasar de la meta',
}

/** Gerencia General aprueba los informes y TI / Soporte es la cuenta del administrador: gemelo de `area_tiene_objetivos`. */
export function areaTieneObjetivos(codigo: string): boolean {
  return !['GGE', 'TIC'].includes(codigo.trim().toUpperCase())
}

/** `YYYY-MM-01` de un `YYYY-MM`. */
export const diaUno = (mes: string) => `${mes}-01`

/**
 * En qué está un renglón respecto del mes en curso (`YYYY-MM`):
 *  - `rige`: vale este mes y no tiene fecha de retiro, o se retira más adelante;
 *  - `por_empezar`: empieza en un mes siguiente;
 *  - `retirado`: ya no vale (o nunca rigió).
 */
export type MomentoDelRenglon = 'rige' | 'por_empezar' | 'retirado'

export function momentoDelRenglon(r: { vigente_desde: string; retirado_desde: string | null }, mes: string): MomentoDelRenglon {
  const actual = diaUno(mes)
  if (r.retirado_desde && r.retirado_desde <= actual) return 'retirado'
  if (r.vigente_desde > actual) return 'por_empezar'
  return 'rige'
}
