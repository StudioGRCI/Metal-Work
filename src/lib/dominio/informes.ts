/**
 * El informe mensual de logro de objetivos que elabora el jefe de cada área
 * (migración 20261201400000, plan de informes mensuales, entrega 2). Lo que no
 * es consulta: los nombres de cada valor, el % de logro y lo que falta para
 * enviarlo. Las reglas las pone la base; esto solo las nombra y las adelanta en
 * la pantalla. No importa nada: se prueba con node solo.
 */

/**
 * Quien es responsable (jefe) de al menos un área activa que presenta informe.
 * No es un permiso de la base: lo pone `obtenerSesion` en los permisos de la
 * sesión para que el menú muestre «Mi informe mensual». La base no lo mira:
 * quién escribe lo decide `es_responsable_del_area`.
 */
export const JEFE_DE_AREA = 'jefe_de_area'

/** Para qué sirve la pantalla del jefe: el «i» de su encabezado. */
export const AYUDA_DEL_INFORME =
  'Cada mes, el jefe de cada área informa a Recursos Humanos cuánto logró de cada objetivo y si cumplió cada función del MOF, con su evidencia, sus dificultades y su plan para el mes siguiente. El informe se abre solo al empezar el mes con lo que RR. HH. registró para tu área; vence el día 5 del mes siguiente, y si se envía después queda con sus días de atraso. Mientras no lo envías, puedes guardarlo y seguir otro día.'

export const ESTADOS_INFORME = ['BORRADOR', 'ENVIADO'] as const
export type EstadoInforme = (typeof ESTADOS_INFORME)[number]

export const ESTADO_INFORME: Record<EstadoInforme, { etiqueta: string; tono: 'aviso' | 'info' }> = {
  BORRADOR: { etiqueta: 'En elaboración', tono: 'aviso' },
  ENVIADO: { etiqueta: 'Enviado a RR. HH.', tono: 'info' },
}

export const CUMPLIMIENTOS = ['CUMPLIDA', 'PARCIAL', 'NO_CUMPLIDA'] as const
export type Cumplimiento = (typeof CUMPLIMIENTOS)[number]

export const CUMPLIMIENTO: Record<Cumplimiento, { etiqueta: string; tono: 'exito' | 'aviso' | 'peligro' }> = {
  CUMPLIDA: { etiqueta: 'Cumplida', tono: 'exito' },
  PARCIAL: { etiqueta: 'En parte', tono: 'aviso' },
  NO_CUMPLIDA: { etiqueta: 'No cumplida', tono: 'peligro' },
}

/** El bucket privado de la evidencia: la ruta es `{informe}/{archivo}`. */
export const BUCKET_INFORMES = 'informes-mensuales'

/** El tope de cada archivo de evidencia, como el del bucket. */
export const MAXIMO_MB_INFORMES = 20

/** Lo que admite la evidencia y con qué extensión se guarda, como `informe_archivo_subido`. */
export const TIPOS_ARCHIVO_INFORMES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
}

/** El plan del mes siguiente pide al menos esto, como `informe_mensual_enviar`. */
export const MINIMO_PLAN = 10

const redondear = (n: number) => Math.round(n * 100) / 100

/**
 * El % de logro de un objetivo, de 0 a 100. Gemelo de `logro_del_objetivo`.
 * Más es mejor: resultado entre meta (una meta de 0 se cumple con lo que sea).
 * Menos es mejor: 100 si no pasó la meta; si la pasó, meta entre resultado.
 */
export function logroDelObjetivo(resultado: number | null, meta: number | null, sentido: string | null): number | null {
  if (resultado === null || meta === null || sentido === null || Number.isNaN(resultado)) return null
  if (sentido === 'MENOS') {
    if (resultado <= meta) return 100
    return redondear(Math.min(100, Math.max(0, (meta / resultado) * 100)))
  }
  if (meta === 0) return 100
  return redondear(Math.min(100, Math.max(0, (resultado / meta) * 100)))
}

/** El logro del área: el de cada objetivo ponderado por su peso. `null` si falta alguno. */
export function logroDelArea(objetivos: { logro: number | null; peso: number | null }[]): number | null {
  if (objetivos.length === 0 || objetivos.some((o) => o.logro === null)) return null
  const peso = objetivos.reduce((s, o) => s + (o.peso ?? 0), 0)
  if (peso === 0) return null
  return redondear(objetivos.reduce((s, o) => s + (o.logro ?? 0) * (o.peso ?? 0), 0) / peso)
}

/** Días entre dos fechas `AAAA-MM-DD` (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
}

/**
 * Desde cuántos días antes del vencimiento el informe en elaboración se le
 * recuerda al jefe en «Te toca» y su plazo sale en ámbar: desde fin de mes.
 */
export const DIAS_DE_AVISO_DEL_INFORME = 5

/** Cómo va el plazo de un informe en borrador, hoy: «Vence hoy», «Vence en 4 días», «Venció hace 2 días». */
export function plazoEnPalabras(venceEl: string, hoy: string): { texto: string; tono: 'neutro' | 'aviso' | 'peligro' } {
  const faltan = diasEntre(hoy, venceEl)
  if (faltan < 0) {
    const n = -faltan
    return { texto: `Venció hace ${n} ${n === 1 ? 'día' : 'días'}`, tono: 'peligro' }
  }
  if (faltan === 0) return { texto: 'Vence hoy', tono: 'aviso' }
  if (faltan <= DIAS_DE_AVISO_DEL_INFORME) return { texto: `Vence en ${faltan} ${faltan === 1 ? 'día' : 'días'}`, tono: 'aviso' }
  return { texto: `Vence en ${faltan} días`, tono: 'neutro' }
}

/** «Sin atraso», «1 día de atraso», «3 días de atraso». */
export function atrasoEnPalabras(dias: number | null): string {
  if (!dias) return 'A tiempo'
  return `${dias} ${dias === 1 ? 'día' : 'días'} de atraso`
}

/** Lo que el jefe anotó de un renglón, como lo tiene la pantalla. */
export type Anotado = {
  tipo: 'FUNCION' | 'OBJETIVO'
  descripcion: string
  resultado: number | null
  cumplimiento: Cumplimiento | null
  comentario: string | null
}

/**
 * Lo que le falta al informe para enviarse, en el orden en que lo dice la base
 * (`informe_mensual_enviar`): el resultado de cada objetivo, el cumplimiento de
 * cada función, el comentario de la que no se cumplió del todo y el plan.
 */
export function faltaParaEnviar(renglones: Anotado[], plan: string | null): string[] {
  const falta: string[] = []
  const sinResultado = renglones.filter((r) => r.tipo === 'OBJETIVO' && r.resultado === null).length
  const sinCumplimiento = renglones.filter((r) => r.tipo === 'FUNCION' && r.cumplimiento === null).length
  const sinComentario = renglones.filter(
    (r) => r.tipo === 'FUNCION' && r.cumplimiento !== null && r.cumplimiento !== 'CUMPLIDA' && !r.comentario?.trim(),
  ).length
  if (renglones.length === 0) falta.push('Recursos Humanos todavía no registra funciones ni objetivos que rijan este mes')
  if (sinResultado) falta.push(sinResultado === 1 ? 'El resultado de 1 objetivo' : `El resultado de ${sinResultado} objetivos`)
  if (sinCumplimiento) falta.push(sinCumplimiento === 1 ? 'Decir si se cumplió 1 función' : `Decir si se cumplieron ${sinCumplimiento} funciones`)
  if (sinComentario)
    falta.push(
      sinComentario === 1 ? 'Por qué 1 función no se cumplió del todo' : `Por qué ${sinComentario} funciones no se cumplieron del todo`,
    )
  if ((plan?.trim().length ?? 0) < MINIMO_PLAN) falta.push('El plan del mes siguiente')
  return falta
}

/** Del texto del campo al número del resultado: vacío es «sin anotar»; acepta coma decimal. */
export function leerResultado(texto: string): number | null | 'no-es-numero' {
  const t = texto.trim().replace(',', '.')
  if (t === '') return null
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return 'no-es-numero'
  return Number(t)
}
