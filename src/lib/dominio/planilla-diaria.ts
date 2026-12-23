/**
 * Lo que comparten las pantallas de la planilla diaria y de las horas extras.
 * Puro, sin consultas: lo usan el servidor y el navegador. Las mismas cifras
 * las exige la base (migración 20261014202000).
 */

/** La jornada ordinaria: lo que pasa de estas horas en un día son horas extras. */
export const JORNADA_HORAS = 8

/**
 * Lo que falta decidir del domingo o feriado trabajado: se paga, además del
 * descanso, a la hora ordinaria. El recargo lo confirma el contador de la
 * empresa (decisión 15 de la supervisión del 23/12/2026).
 */
export const RECARGO_DEL_DESCANSO_PENDIENTE =
  'Esas horas van a la hora ordinaria, sin recargo: falta que el contador confirme cuánto se le suma.'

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
 * Por qué se pagan las horas del renglón DESCANSO: 8 por el domingo o el feriado.
 * El último día de febrero lleva además lo que falta para los 30 días del mes,
 * aunque ese día haya taller: «16 h por feriado» a secas parecía un error.
 */
export function porElDescanso(dia: string, horas: number, clase: SinTaller | null): string {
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

/** En qué va una planilla, según sus pagos y sus boletas. */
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

/** Lo que se paga por unas horas extras con su recargo, igual que `enviar_planilla_diaria`. */
export function montoExtras(hora: number, tramo1: number, tramo2: number, regla: ReglaHorasExtras) {
  return redondear(hora * (tramo1 * (1 + regla.recargo_tramo1 / 100) + tramo2 * (1 + regla.recargo_tramo2 / 100)))
}

/** Lo que se paga por unas horas ordinarias. */
export function montoOrdinarias(hora: number, horas: number) {
  return redondear(horas * hora)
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
