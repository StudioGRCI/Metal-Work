import type { Tono } from '@/components/ui/etiqueta-estado'

/**
 * Los tiempos de entrega por código interno que lleva Recursos Humanos
 * (migración 20261125100000). Puro, sin consultas. El color lo decide la base
 * (`semaforo_de_fecha`), para que la pantalla y los avisos digan lo mismo; aquí
 * solo se le pone nombre.
 */

export const RUTA_TIEMPOS = '/rrhh/tiempos-de-entrega'

export type Semaforo = 'ROJO' | 'AMBAR' | 'VERDE' | 'SIN_FECHA' | 'TERMINADA'

type Def = { etiqueta: string; tono: Tono }

/** Cómo se nombra cada color en la fila de un código. */
export const SEMAFORO_DE_CODIGO: Record<Semaforo, Def> = {
  ROJO: { etiqueta: 'Vencido', tono: 'peligro' },
  AMBAR: { etiqueta: 'Por vencer', tono: 'aviso' },
  VERDE: { etiqueta: 'A tiempo', tono: 'exito' },
  SIN_FECHA: { etiqueta: 'Sin fechas', tono: 'neutro' },
  TERMINADA: { etiqueta: 'Terminado', tono: 'neutro' },
}

/** Lo peor primero: es el orden de la lista. */
const PESO: Record<Semaforo, number> = { ROJO: 0, AMBAR: 1, VERDE: 2, SIN_FECHA: 3, TERMINADA: 4 }

export function semaforoValido(valor: unknown): Semaforo {
  return typeof valor === 'string' && valor in PESO ? (valor as Semaforo) : 'SIN_FECHA'
}

export function pesoDeSemaforo(s: Semaforo): number {
  return PESO[s]
}

/** Los filtros de la lista, en el orden en que se atienden. */
export const FILTROS_DE_TIEMPOS = [
  { valor: 'vencidos', etiqueta: 'Vencidos', semaforo: 'ROJO' },
  { valor: 'por-vencer', etiqueta: 'Por vencer', semaforo: 'AMBAR' },
  { valor: 'a-tiempo', etiqueta: 'A tiempo', semaforo: 'VERDE' },
  { valor: 'sin-fechas', etiqueta: 'Sin fechas', semaforo: 'SIN_FECHA' },
] as const satisfies readonly { valor: string; etiqueta: string; semaforo: Semaforo }[]

export function enlaceDeTiempos(codigo: string): string {
  return `${RUTA_TIEMPOS}/codigo?${new URLSearchParams({ codigo })}`
}

const dias = (n: number) => `${n} ${n === 1 ? 'día hábil' : 'días hábiles'}`

/**
 * El plazo de una fecha comprometida en palabras, con días de taller: «Vencida
 * hace 2 días hábiles», «Vence hoy», «Vence en 3 días hábiles», «Faltan 12
 * días hábiles». `faltan` viene de la base: negativo si ya venció.
 */
export function plazoEnPalabras(
  semaforo: Semaforo,
  faltan: number | null,
  { fechaPlan, hoy, femenino = true }: { fechaPlan: string | null; hoy: string; femenino?: boolean },
): string {
  const vencida = femenino ? 'Vencida' : 'Vencido'
  if (semaforo === 'SIN_FECHA') return 'Sin fecha comprometida'
  if (semaforo === 'ROJO') return faltan !== null && faltan < 0 ? `${vencida} hace ${dias(-faltan)}` : vencida
  if (semaforo === 'AMBAR') {
    if (fechaPlan === hoy) return 'Vence hoy'
    // Mañana feriado o domingo: vence antes del próximo día de taller.
    return faltan !== null && faltan > 0 ? `Vence en ${dias(faltan)}` : 'Vence antes del próximo día hábil'
  }
  if (semaforo === 'VERDE') return faltan !== null ? `Faltan ${dias(faltan)}` : 'A tiempo'
  return femenino ? 'Terminada' : 'Terminado'
}

/** Cómo terminó una etapa contra su fecha comprometida. */
export function comoTermino(finPlan: string | null, finReal: string): Def {
  if (finPlan && finReal > finPlan) return { etiqueta: 'Terminó tarde', tono: 'aviso' }
  return { etiqueta: finPlan ? 'Terminó a tiempo' : 'Terminada', tono: 'exito' }
}

/**
 * La etapa pide el reporte diario hoy: no terminó y ya empezó, o ya llegó su
 * inicio planeado o, sin él, su fecha comprometida. La que todavía no llega a
 * ninguna de las dos no pide reporte (Plan 1, entrega 1.3).
 *
 * La misma regla está en SQL en `fn_ot_avisa_la_pausa` (migración
 * 20261126338000), para que el aviso de la pausa no le prometa el reporte a
 * quien no se lo pide: si cambia aquí, cambia allá.
 */
export function pideReporteHoy(
  e: { fin_real?: string | null; inicio_real: string | null; inicio_plan: string | null; fin_plan: string | null },
  hoy: string,
): boolean {
  if (e.fin_real) return false
  if (e.inicio_real) return true
  const desde = e.inicio_plan ?? e.fin_plan
  return desde !== null && desde <= hoy
}

/**
 * Cuánto pasa el término del código (la mayor fecha de sus etapas, la comprometida o la de término)
 * la entrega al cliente, en palabras: «pasa la entrega por 3 días hábiles». Los
 * días los cuenta la base con el calendario laboral; 0 es que termina después
 * en un día sin taller (migración 20261204900000).
 */
export function pasaLaEntregaEnPalabras(dias: number): string {
  if (dias <= 0) return 'termina después de la entrega'
  return `pasa la entrega por ${dias} ${dias === 1 ? 'día hábil' : 'días hábiles'}`
}

/** «Termina 3 días hábiles después de la entrega»: el porqué del ámbar en el tablero. */
export function terminaDespuesEnPalabras(dias: number): string {
  if (dias <= 0) return 'Termina después de la entrega'
  return `Termina ${dias} ${dias === 1 ? 'día hábil' : 'días hábiles'} después de la entrega`
}

/**
 * Cómo está en un código cada una de las tres áreas que hacen la unidad
 * (`areas_de_la_unidad`, migración 20270101100000): con su etapa, sin ella, o
 * marcada por Recursos Humanos como que esta unidad no la lleva.
 */
export type AreaDeLaUnidad = {
  area_id: string
  area: string
  con_etapa: boolean
  /** Qué porcentaje de la unidad suman sus planos: con alguno, no se marca que no la lleva. */
  peso_de_sus_planos: number
  marca: { id: string; motivo: string; en: string; puesto: string | null } | null
}

/** «Producción», «Producción y Acabados», «Maestranza, Producción y Acabados». */
function enumerar(nombres: readonly string[]): string {
  return nombres.length < 2 ? (nombres[0] ?? '') : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`
}

/**
 * Por qué la OT todavía no puede terminar, dicho a quien reparte las etapas o a
 * quien consulta. Si todas las que faltan tienen planos con porcentaje de la
 * unidad, ninguna se puede marcar y no se ofrece.
 */
export function loQueEsperaLaOt(faltan: readonly Pick<AreaDeLaUnidad, 'area' | 'peso_de_sus_planos'>[], asigna: boolean): string {
  const una = faltan.length === 1
  const quienes = `${enumerar(faltan.map((a) => a.area))} ${una ? 'tenga' : 'tengan'} su etapa`
  if (faltan.every((a) => a.peso_de_sus_planos > 0)) return `La OT no termina hasta que ${quienes}.`
  return asigna
    ? `La OT no termina hasta que ${quienes}, o marques que esta unidad no ${una ? 'la' : 'las'} lleva.`
    : `La OT no termina hasta que ${quienes}, o Recursos Humanos marque que esta unidad no ${una ? 'la' : 'las'} lleva.`
}

/**
 * El código sin etapas cuya única OT ya está terminada —casi siempre la dio
 * Administración— y no espera que Recursos Humanos reparta nada. Con otra OT
 * abierta del mismo código, sí.
 */
export function yaNoEsperaEtapas(c: { etapas: number; ot_estado: string | null; ots_abiertas: number }): boolean {
  return c.etapas === 0 && c.ot_estado === 'TERMINADA' && c.ots_abiertas <= 1
}

/** Sin etapas y por repartir. El tablero y «Te toca» cuentan lo mismo con esto. */
export function esperaEtapas(c: Parameters<typeof yaNoEsperaEtapas>[0]): boolean {
  return c.etapas === 0 && !yaNoEsperaEtapas(c)
}

type CodigoDelTablero = Parameters<typeof yaNoEsperaEtapas>[0] & { semaforo: Semaforo }

/**
 * El color con que el código se cuenta y se filtra. El que espera sus etapas no
 * va «A tiempo» aunque su entrega esté lejos: nadie lo planificó todavía.
 */
export function esDelColor(c: CodigoDelTablero, color: Semaforo): boolean {
  return c.semaforo === color && !(color === 'VERDE' && esperaEtapas(c))
}

/** Lo que dice la fila: su color y, si faltan, «Sin etapas», que reemplaza al verde y acompaña a los demás. */
export function insigniasDelCodigo(c: CodigoDelTablero): Def[] {
  const color = esDelColor(c, c.semaforo) ? [SEMAFORO_DE_CODIGO[c.semaforo]] : []
  return esperaEtapas(c) ? [...color, { etiqueta: 'Sin etapas', tono: 'aviso' }] : color
}

/** El orden del tablero: vencidos, por vencer, los que esperan sus etapas y el resto. */
export function pesoEnElTablero(c: CodigoDelTablero): number {
  return esperaEtapas(c) ? Math.min(PESO[c.semaforo], PESO.AMBAR + 0.5) : PESO[c.semaforo]
}

/** Los números de OT por código interno normalizado. */
export type OtsPorCodigo = Readonly<Record<string, readonly string[]>>

/**
 * Lo que le pasa a la OT que Administración ya dio por terminada cuando su
 * código recibe la primera etapa: vuelve a abrirse. Lo lee quien la da, Recursos
 * Humanos o el supervisor que arma la de su área; `null` si no hay ninguna.
 * Con `ots` en `null` no se pudo leer, y se dice.
 */
export function loQueReabreLaPrimeraEtapa(ots: readonly string[] | null): string | null {
  if (ots === null) {
    return 'No se pudo leer si Administración ya dio por terminada la OT de este código: si la dio, al recibir su primera etapa vuelve a abrirse.'
  }
  if (ots.length === 0) return null
  const una = ots.length === 1
  return `Administración ya dio por ${una ? 'terminada la OT' : 'terminadas las OT'} ${enumerar(ots)}: con la primera etapa ${
    una ? 'vuelve a abrirse' : 'vuelven a abrirse'
  } hasta que Maestranza, Producción y Acabados cierren la suya.`
}

/** Lo que se dice después de darla, con las que de verdad volvieron a abrirse; vacío si ninguna. */
export function loQueSeReabrio(ots: readonly string[]): string {
  if (ots.length === 0) return ''
  return ots.length === 1 ? ` La OT ${ots[0]} volvió a abrirse.` : ` Las OT ${enumerar(ots)} volvieron a abrirse.`
}
