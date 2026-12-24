/**
 * Lo que comparten las pantallas de la planilla diaria y de las horas extras.
 * Puro, sin consultas: lo usan el servidor y el navegador. Las mismas cifras
 * las exige la base (migración 20261014202000).
 */

import { fecha } from '@/lib/format'

/** La jornada ordinaria: lo que pasa de estas horas en un día son horas extras. */
export const JORNADA_HORAS = 8

/** Cómo se paga el domingo o feriado de quien faltó algún día de esa semana. */
export type DescansoConFaltas = 'ENTERO' | 'PROPORCIONAL'
/** Cómo se cuenta el mes de quien entró a mitad de mes. */
export type MesIncompleto = 'CALENDARIO' | 'TREINTA'

/**
 * Las tres reglas de la planilla diaria que Recursos Humanos cambia en su
 * pantalla, con lo que diga el contador (`planilla_diaria_reglas`). Manda la
 * última guardada, desde su fecha en adelante.
 */
export type ReglasDeLaPlanilla = {
  /** Desde qué día rigen (`YYYY-MM-DD`). */
  rige_desde: string
  /** Lo que se suma, en %, a las horas trabajadas en domingo o feriado. */
  recargo_descanso: number
  descanso_con_faltas: DescansoConFaltas
  mes_incompleto: MesIncompleto
}

/** Con qué paga la planilla mientras no se guarde ninguna. Las mismas que da `reglas_de_la_planilla` en la base. */
export const REGLAS_DE_SIEMPRE: Omit<ReglasDeLaPlanilla, 'rige_desde'> = {
  recargo_descanso: 0,
  descanso_con_faltas: 'ENTERO',
  mes_incompleto: 'CALENDARIO',
}

/** Las dos maneras de cada regla, con lo que hacen en una línea. */
export const DESCANSO_CON_FALTAS: Record<DescansoConFaltas, { etiqueta: string; ejemplo: string }> = {
  ENTERO: { etiqueta: 'Entero', ejemplo: 'Con un solo día que fue esa semana, cobra sus 8 horas.' },
  PROPORCIONAL: { etiqueta: 'Según los días que fue', ejemplo: 'Fue 3 de los 6 días de la semana: cobra 4 horas.' },
}
export const MES_INCOMPLETO: Record<MesIncompleto, { etiqueta: string; ejemplo: string }> = {
  CALENDARIO: { etiqueta: 'Los días del calendario', ejemplo: 'Entró el 16: cobra 16 días si el mes trae 31, y 13 si trae 28.' },
  TREINTA: { etiqueta: 'Como un mes de 30 días', ejemplo: 'Entró el 16: cobra 15 días, traiga el mes 28, 30 o 31.' },
}

/** Lo que hay que saber para elegir cada regla: lo mismo en la tarjeta y en el formulario. */
export const AYUDA_DE_LAS_REGLAS = {
  recargo_descanso:
    'Se suma al valor de esas horas, además de su domingo o feriado de 8 horas, que se paga igual. La ley (D. Leg. 713) pide 100 % cuando no se le da otro día de descanso a cambio. Las horas que pasan de 8 ese día llevan el recargo mayor: este o el de las horas extras. Vale para todo día que el calendario del taller marca sin trabajo.',
  descanso_con_faltas:
    'Quien no fue ningún día de la semana no lo cobra con ninguna de las dos. La ley (D. Leg. 713) lo calcula según los días trabajados; el 1 de mayo va siempre entero. Un permiso de todo el día cuenta como falta, salvo que se pague con sus horas extras. Según los días que fue, el domingo se paga cuando termina la semana.',
  mes_incompleto:
    'Quien estuvo todo el mes cobra siempre 30 días, tenga el mes 28 o 31, menos sus faltas. Esto es solo para quien entró cuando ya había empezado. Como un mes de 30 días, lo que trabajó no se le quita: quien entra después del último domingo de un mes de 31 cobra un día más que esa cuenta.',
} as const

/**
 * Por qué van sin recargo las horas de un domingo o feriado al que no llega
 * ninguna regla guardada, y qué se puede hacer: termina donde sigue el enlace a
 * las reglas. Una regla nueva no alcanza un día que las planillas ya pagaron.
 */
export function avisoSinRegla({ dias, reglasDesde, ultimoPagado }: { dias: string[]; reglasDesde: string | null; ultimoPagado: string | null }): string {
  if (ultimoPagado !== null && dias.every((d) => d <= ultimoPagado)) {
    return `Esas horas van sin recargo: las planillas enviadas ya pagan hasta el ${fecha(ultimoPagado)} y una regla nueva rige después. Si les toca, primero hay que anular esas planillas (las que tienen pagos, cuando Tesorería los anule) y después cambiar las`
  }
  return reglasDesde === null
    ? 'Esas horas van sin recargo hasta que pongas el que confirme el contador, en'
    : `Esas horas van sin recargo: las reglas que guardaste rigen recién desde el ${fecha(reglasDesde)}. Si les toca, guárdalas desde antes en`
}

/**
 * A cuáles dejan sin ningún día unas reglas que rijan desde `desde`: a las de
 * ese día o después, también la que rige hoy. `guardadas`, las fechas de las
 * que todavía rigen algún día. `null` si a ninguna.
 */
export function avisoDeReemplazo(desde: string, guardadas: string[], hoy: string): string | null {
  const reemplaza = guardadas.filter((g) => desde !== '' && g >= desde).sort()
  if (reemplaza.length === 0) return null
  const cuales = reemplaza.map((g) => `las que ${g > hoy ? 'iban a regir' : 'rigen'} desde el ${fecha(g)}`)
  const lista = cuales.length === 1 ? cuales[0] : `${cuales.slice(0, -1).join(', a ')} y a ${cuales[cuales.length - 1]}`
  return `Reemplazan a ${lista}.${desde <= hoy ? ` Lo que falta enviar desde el ${fecha(desde)} se paga con estas.` : ''}`
}

/** Hasta cuántos días adelante se pueden guardar: el mismo tope de `planilla_diaria_guardar_reglas`. */
export const DIAS_ADELANTE_DE_LAS_REGLAS = 62

/** Una de las reglas guardadas y entre qué días rige. */
export type VigenciaDeReglas<T> = T & {
  /** El último día que rige, o `null` si sigue. */
  hasta: string | null
  /** Otra guardada después manda desde su misma fecha o antes: esta no rige ningún día. */
  reemplazada: boolean
}

/**
 * Entre qué días rige cada una, de la última guardada a la primera: cada una
 * manda desde su fecha y hasta el día antes de la que se guardó después. Es la
 * regla de `reglas_de_la_planilla`: la última guardada cuya fecha ya llegó.
 */
export function vigenciaDeLasReglas<T extends { rige_desde: string }>(guardadas: T[]): VigenciaDeReglas<T>[] {
  let corte: string | null = null
  return guardadas.map((g) => {
    const reemplazada = corte !== null && corte <= g.rige_desde
    const hasta = corte === null || reemplazada ? null : diaAnterior(corte)
    if (corte === null || g.rige_desde < corte) corte = g.rige_desde
    return { ...g, hasta, reemplazada }
  })
}

function diaAnterior(dia: string): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
}

/**
 * Desde qué día propone regir la pantalla: el 1 del mes en curso, o el día
 * siguiente al último que ya pagó una planilla, si va después.
 */
export function desdeCuandoRigen(hoy: string, ultimoPagado: string | null): string {
  const primero = `${hoy.slice(0, 7)}-01`
  if (ultimoPagado === null || ultimoPagado < primero) return primero
  return new Date(Date.parse(`${ultimoPagado}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
}

/** Por qué un día no hubo taller. «día sin taller»: la empresa no abre ese día de la semana, y no es domingo ni feriado. */
export type SinTaller = 'domingo' | 'feriado' | 'día sin taller'

/** El porqué de un día que la base dice que no fue de taller (`dias_sin_taller`). */
export function porQueSinTaller(dia: string, feriado: boolean): SinTaller {
  if (new Date(`${dia}T00:00:00Z`).getUTCDay() === 0) return 'domingo'
  return feriado ? 'feriado' : 'día sin taller'
}

/** Las horas que le faltan a un febrero para los 30 días de 8 horas: van en su último día. Cualquier otro día, 0. */
function loQueCompletaFebrero(dia: string): number {
  const [anio, mes, d] = dia.split('-').map(Number)
  const ultimo = new Date(Date.UTC(anio, 2, 0)).getUTCDate()
  return mes === 2 && d === ultimo ? (30 - ultimo) * JORNADA_HORAS : 0
}

/**
 * Por qué se pagan las horas del renglón DESCANSO: 8 por el domingo o el feriado,
 * o la parte que le toca a quien faltó, si la regla es por los días que fue.
 * El último día de febrero lleva además lo que falta para los 30 días del mes,
 * aunque ese día haya taller: «16 h por feriado» a secas parecía un error.
 */
export function porElDescanso(dia: string, horas: number, clase: SinTaller | null): string {
  // Menos de 8: faltó algún día y la regla se lo paga en parte.
  if (horas < JORNADA_HORAS) return `por ${clase ?? 'descanso'}, según los días que fue`
  const completa = loQueCompletaFebrero(dia)
  // Sin clase, el día se cambió a uno de taller después de pagarlo.
  if (completa === 0) return `por ${clase ?? 'descanso'}`
  // Quien no estuvo todo el mes cobra ese domingo o feriado con sus 8 horas, como cualquier otro.
  if (clase !== null && horas === JORNADA_HORAS) return `por ${clase}`
  return clase !== null && horas > completa ? `por ${clase} y para completar los 30 días de febrero` : 'para completar los 30 días de febrero'
}

/** El bucket privado de los comprobantes y las boletas: la ruta es `{planilla}/{archivo}`. */
export const BUCKET_PLANILLA_DIARIA = 'planilla-diaria'

/** Lo que puede pesar un comprobante o una boleta. */
export const MAXIMO_MB_PLANILLA = 10

/** Lo que acepta el bucket, con la extensión que lleva la ruta. */
export const TIPOS_ARCHIVO_PLANILLA: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

type Tono = 'neutro' | 'exito' | 'aviso' | 'peligro' | 'info' | 'acento'

/**
 * Lo que paga cada renglón de la planilla: las horas del reporte, las extras, el
 * permiso justificado con extras, y los domingos y feriados que completan el mes
 * (30 días de 8 horas; migración 20270107140000).
 */
export type ConceptoPlanilla = 'ORDINARIAS' | 'EXTRAS' | 'PERMISO' | 'DESCANSO'

/** Qué decidió RR. HH. con las horas extras de un día. */
export const DECISION_EXTRAS: Record<string, { etiqueta: string; tono: Tono }> = {
  PAGAR: { etiqueta: 'Se pagan', tono: 'acento' },
  RESERVAR: { etiqueta: 'Reservadas', tono: 'info' },
}

/** La persona y el día: la llave de una jornada con horas extras. */
export const llaveDeLaJornada = (f: { trabajador_id: string; fecha: string }) => `${f.trabajador_id}-${f.fecha}`

/**
 * Cuál de los pedidos de una jornada es: las horas que ya tenían decisión y cuántas se le
 * anularon. Anulada, la jornada vuelve a esperar con las mismas horas y sería el mismo.
 */
export const pedidoDeExtras = (horasDecididas: number, anuladas: number) => `${Math.round(horasDecididas * 100) / 100}:${anuladas}`

/** Lo que se decide de una jornada, en un texto que se compara con lo que quedó decidido. */
export const horasQueSeDeciden = (horas: number, tramo1: number, tramo2: number) => [horas, tramo1, tramo2].join('|')

export type DecisionDeUnaJornada = {
  trabajador_id: string
  fecha: string
  horas: number
  horas_tramo1: number
  horas_tramo2: number
  decision: string
  creado_en: string
  anulado_en: string | null
}
/** `estado` vacío: su última decisión está anulada. `pedido`: el que se decidió, como estaba entonces. */
export type ComoQuedoLaJornada = { estado: string; pedido?: string; muestra?: string }

/** De cada jornada con decisiones: cuántas se anularon y cómo quedó con la última. */
export function comoQuedaronLasExtras(decisiones: DecisionDeUnaJornada[]): Map<string, { anuladas: number; quedo: ComoQuedoLaJornada }> {
  const jornadas = new Map<string, DecisionDeUnaJornada[]>()
  for (const d of decisiones) jornadas.set(llaveDeLaJornada(d), [...(jornadas.get(llaveDeLaJornada(d)) ?? []), d])
  return new Map(
    [...jornadas].map(([llave, suyas]) => {
      const ultima = suyas.reduce((a, b) => (b.creado_en > a.creado_en ? b : a))
      const anuladas = suyas.filter((d) => d.anulado_en).length
      if (ultima.anulado_en) return [llave, { anuladas, quedo: { estado: '' } }]
      const previas = suyas.filter((d) => d.creado_en < ultima.creado_en)
      const yaAnuladas = previas.filter((d) => d.anulado_en && d.anulado_en <= ultima.creado_en)
      const horas = previas.filter((d) => !yaAnuladas.includes(d)).reduce((n, d) => n + d.horas, 0)
      return [
        llave,
        {
          anuladas,
          quedo: {
            estado: ultima.decision,
            pedido: pedidoDeExtras(horas, yaAnuladas.length),
            muestra: horasQueSeDeciden(ultima.horas, ultima.horas_tramo1, ultima.horas_tramo2),
          },
        },
      ]
    }),
  )
}

/** En qué va una planilla, según sus pagos y sus boletas. */
export type EstadoPlanilla = 'ANULADA' | 'POR_PAGAR' | 'PAGO_PARCIAL' | 'PAGADA' | 'BOLETAS_ENTREGADAS'

export const ESTADO_PLANILLA: Record<EstadoPlanilla, { etiqueta: string; tono: Tono }> = {
  ANULADA: { etiqueta: 'Anulada', tono: 'peligro' },
  POR_PAGAR: { etiqueta: 'Por pagar', tono: 'aviso' },
  PAGO_PARCIAL: { etiqueta: 'Pagada en parte', tono: 'aviso' },
  PAGADA: { etiqueta: 'Pagada', tono: 'exito' },
  BOLETAS_ENTREGADAS: { etiqueta: 'Boletas entregadas', tono: 'exito' },
}

export function estadoDePlanilla(
  anuladoEn: string | null,
  personas: { pago_id: string | null; boleta_entregada_en: string | null }[],
): EstadoPlanilla {
  if (anuladoEn) return 'ANULADA'
  const pagadas = personas.filter((p) => p.pago_id).length
  if (pagadas === 0) return 'POR_PAGAR'
  if (pagadas < personas.length) return 'PAGO_PARCIAL'
  return personas.every((p) => p.boleta_entregada_en) ? 'BOLETAS_ENTREGADAS' : 'PAGADA'
}

/** La regla de las horas extras: cuántas van con el primer recargo y los dos recargos en %. */
export type ReglaHorasExtras = { horas_tramo1: number; recargo_tramo1: number; recargo_tramo2: number }

/** La regla de ley, mientras la base no diga otra. */
export const REGLA_DE_LEY: ReglaHorasExtras = { horas_tramo1: 2, recargo_tramo1: 25, recargo_tramo2: 35 }

/** Lo que vale la hora de alguien: su remuneración mensual entre 240 (30 días de 8 horas). */
export function valorHora(remuneracionMensual: number) {
  return Math.round((remuneracionMensual / 240) * 10000) / 10000
}

const redondear = (n: number) => Math.round(n * 100) / 100

/**
 * Los recargos de las extras de un día: los de la regla o, si fue domingo o
 * feriado, el de ese día cuando es mayor. No se suman uno sobre otro.
 */
export function recargosDelDia(regla: ReglaHorasExtras, recargoDelDescanso: number): ReglaHorasExtras {
  return {
    ...regla,
    recargo_tramo1: Math.max(regla.recargo_tramo1, recargoDelDescanso),
    recargo_tramo2: Math.max(regla.recargo_tramo2, recargoDelDescanso),
  }
}

/** Lo que se paga por unas horas extras con su recargo, igual que `enviar_planilla_diaria`. */
export function montoExtras(hora: number, tramo1: number, tramo2: number, regla: ReglaHorasExtras) {
  return redondear(hora * (tramo1 * (1 + regla.recargo_tramo1 / 100) + tramo2 * (1 + regla.recargo_tramo2 / 100)))
}

/** Lo que se paga por unas horas ordinarias, con el recargo del domingo o feriado si fue uno. */
export function montoOrdinarias(hora: number, horas: number, recargo = 0) {
  return redondear(horas * hora * (1 + recargo / 100))
}

/**
 * Lo que la planilla resta de lo que alguien cobra, igual que
 * `enviar_planilla_diaria`: lo que se devuelve (negativo) entra siempre, y lo
 * que se resta, en orden, hasta lo que alcanza; lo demás espera la siguiente.
 * Los descuentos llegan ya en el orden de la base (primero lo que se devuelve).
 */
export function aplicarDescuentos(bruto: number, descuentos: { monto: number }[]) {
  let libre = redondear(bruto)
  const aplicados = descuentos.map((d) => {
    const aplica = d.monto > 0 ? Math.min(d.monto, libre) : d.monto
    libre = redondear(libre - aplica)
    return redondear(aplica)
  })
  const restado = redondear(aplicados.reduce((n, a) => n + a, 0))
  return { aplicados, restado, neto: redondear(bruto - restado) }
}

/** «PD-0001-2026 · 3 personas». */
export function personasTexto(n: number) {
  return `${n} ${n === 1 ? 'persona' : 'personas'}`
}
