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

/**
 * Gerencia General aprueba los informes, TI / Soporte es la cuenta del
 * administrador y Servicios de apoyo es la bolsa de los RQ, sin jefe que
 * informe: gemelo de `area_tiene_objetivos`.
 */
export function areaTieneObjetivos(codigo: string): boolean {
  return !['GGE', 'TIC', 'SAP'].includes(codigo.trim().toUpperCase())
}

/** `YYYY-MM-01` de un `YYYY-MM`. */
export const diaUno = (mes: string) => `${mes}-01`

/**
 * En qué está un renglón respecto del mes en curso (`YYYY-MM`):
 *  - `rige`: vale este mes y no tiene fecha de retiro, o se retira más adelante;
 *  - `por_empezar`: empieza en un mes siguiente;
 *  - `retirado`: ya no vale, o nunca rigió (retirado desde su mismo mes de
 *    inicio, aunque ese mes no haya llegado).
 */
export type MomentoDelRenglon = 'rige' | 'por_empezar' | 'retirado'

export function momentoDelRenglon(r: { vigente_desde: string; retirado_desde: string | null }, mes: string): MomentoDelRenglon {
  const actual = diaUno(mes)
  if (r.retirado_desde && (r.retirado_desde <= actual || r.retirado_desde <= r.vigente_desde)) return 'retirado'
  if (r.vigente_desde > actual) return 'por_empezar'
  return 'rige'
}

/**
 * Lo que la acción rechaza de cada campo. Va aquí para que el formulario sepa
 * a qué campo pertenece cada rechazo y lo diga junto a él, con el cursor ahí.
 */
export const RECHAZO = {
  descripcionCorta: 'Escribe la función u objetivo en al menos 5 caracteres.',
  descripcionLarga: 'La función u objetivo pasa de 500 caracteres.',
  indicadorCorto: 'Escribe cómo se mide el objetivo, en al menos 3 caracteres.',
  indicadorLargo: 'El indicador pasa de 300 caracteres.',
  meta: 'La meta es un número de 0 para arriba, con hasta dos decimales.',
  metaPorcentaje: 'Una meta en porcentaje va de 0 a 100.',
  unidad: 'Elige en qué se mide la meta.',
  sentido: 'Elige si se busca llegar a la meta o no pasarla.',
  peso: 'El peso va de 1 a 100.',
  motivoCorto: 'Cuenta por qué se retira, en al menos 10 caracteres.',
  motivoLargo: 'El motivo pasa de 500 caracteres.',
} as const

export type CampoDelRenglon = 'descripcion' | 'indicador' | 'meta' | 'unidad' | 'sentido' | 'peso' | 'motivo'

const CAMPO_DEL_RECHAZO: Record<string, CampoDelRenglon> = {
  [RECHAZO.descripcionCorta]: 'descripcion',
  [RECHAZO.descripcionLarga]: 'descripcion',
  [RECHAZO.indicadorCorto]: 'indicador',
  [RECHAZO.indicadorLargo]: 'indicador',
  [RECHAZO.meta]: 'meta',
  [RECHAZO.metaPorcentaje]: 'meta',
  [RECHAZO.unidad]: 'unidad',
  [RECHAZO.sentido]: 'sentido',
  [RECHAZO.peso]: 'peso',
  [RECHAZO.motivoCorto]: 'motivo',
  [RECHAZO.motivoLargo]: 'motivo',
}

/** El campo del que es el rechazo, o `null` si es de todo el formulario (o de la base). */
export function campoDelRechazo(error: string | null | undefined): CampoDelRenglon | null {
  return (error && CAMPO_DEL_RECHAZO[error]) || null
}
