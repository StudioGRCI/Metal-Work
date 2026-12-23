/**
 * Lo que comparten las pantallas de Recursos Humanos: el personal de planta,
 * la marcación del portero y la tardanza. Puro, sin consultas: lo usan el
 * servidor y el navegador.
 */

type Def = { etiqueta: string; tono: 'neutro' | 'exito' | 'aviso' | 'peligro' | 'info' | 'acento' }

/** El tipo de cuenta donde se le paga a la persona. */
export const TIPO_CUENTA: Record<string, Def> = {
  AHORROS: { etiqueta: 'Ahorros', tono: 'neutro' },
  CORRIENTE: { etiqueta: 'Corriente', tono: 'neutro' },
  SUELDO: { etiqueta: 'Cuenta sueldo', tono: 'neutro' },
  CTS: { etiqueta: 'CTS', tono: 'neutro' },
  // No es una cuenta: se le paga en efectivo (migración 20261217200000).
  EFECTIVO: { etiqueta: 'Efectivo', tono: 'aviso' },
}
/** Los tipos de cuenta bancaria; el efectivo va aparte, sin banco ni número. */
export const TIPOS_CUENTA = ['AHORROS', 'CORRIENTE', 'SUELDO', 'CTS'] as const
export const EFECTIVO = 'EFECTIVO'

/** A quien se le paga en efectivo: la base lo guarda como `tipo_cuenta = 'EFECTIVO'`. */
export function cobraEnEfectivo(tipoCuenta: string | null | undefined): boolean {
  return tipoCuenta === EFECTIVO
}

/**
 * Lo que se le recuerda a quien registra o paga en efectivo. Sin el papel firmado
 * no hay cómo probar el pago si la persona denuncia ante SUNAFIL (DKS, 2026-12-16).
 */
/**
 * Lo que se recuerda a quien registra o paga a alguien en efectivo, igual en la
 * ficha de RR. HH. y en Tesorería. Sin el papel firmado no hay cómo probar el pago
 * si la persona denuncia ante SUNAFIL (DKS, 2026-12-16).
 */
export const AVISO_EFECTIVO =
  'Ten cuidado: en cada pago en efectivo (sueldo o bono), hazle firmar un papel de que lo recibió, con su nombre, DNI y teléfono escritos de su puño. Es el respaldo ante SUNAFIL.'

/** «BCP · Ahorros · 191-… · CCI …», o «Efectivo» si se le paga en efectivo. */
export function textoDeLaCuenta(c: { banco: string | null; tipo_cuenta: string; numero_cuenta: string | null; cci: string | null }): string {
  if (cobraEnEfectivo(c.tipo_cuenta)) return 'Efectivo (firma una constancia en cada pago)'
  const tipo = TIPO_CUENTA[c.tipo_cuenta]?.etiqueta ?? c.tipo_cuenta
  return `${c.banco ?? ''} · ${tipo} · ${c.numero_cuenta ?? ''}${c.cci ? ` · CCI ${c.cci}` : ''}`
}

/** Los bancos más comunes de la planilla, para no escribirlos de tres maneras. */
export const BANCOS = ['BCP', 'BBVA', 'Interbank', 'Scotiabank', 'Banco de la Nación', 'Caja Piura', 'Caja Trujillo'] as const

/** Las dos marcas del día. */
export const TIPO_MARCA: Record<string, Def> = {
  INGRESO: { etiqueta: 'Ingreso', tono: 'exito' },
  SALIDA: { etiqueta: 'Salida', tono: 'info' },
}

/** `08:00:00` de la base → `08:00` para la pantalla y los campos `type="time"`. */
export function horaCorta(valor: string | null | undefined): string {
  if (!valor) return ''
  return valor.slice(0, 5)
}

/** El mes de hoy en Lima como `YYYY-MM`, para el resumen de tardanzas. */
export function mesDeLima(hoy: string): string {
  return hoy.slice(0, 7)
}

/** «1 h 05 min» para los minutos de tardanza; «—» si no hubo. */
export function minutosLargos(minutos: number): string {
  if (!minutos || minutos <= 0) return '—'
  if (minutos < 60) return `${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return `${h} h ${String(m).padStart(2, '0')} min`
}

/**
 * Los minutos entre la entrada y la salida de portería (`08:20:00` y `15:05:00`),
 * o `null` si falta una marca o la salida no es después de la entrada.
 */
export function minutosEntre(ingreso: string | null | undefined, salida: string | null | undefined): number | null {
  const minutos = (v: string) => {
    const [h, m] = v.split(':').map(Number)
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN
  }
  if (!ingreso || !salida) return null
  const total = minutos(salida) - minutos(ingreso)
  return Number.isFinite(total) && total > 0 ? total : null
}

/** El mes de la URL es válido si tiene la forma `2026-10`, un mes de 01 a 12 y un año desde el 2000 (el año 0 tumbaba la consulta). */
export function mesValido(valor: unknown): valor is string {
  return typeof valor === 'string' && /^(2\d{3})-(0[1-9]|1[0-2])$/.test(valor)
}

/** La fecha de la URL es válida si tiene la forma `2026-10-13`. */
export function fechaValida(valor: unknown): valor is string {
  return typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor) && !Number.isNaN(Date.parse(valor))
}

/** El mes anterior y el siguiente de un `YYYY-MM`, como texto, sin pasar por Date. */
export function mesVecino(mes: string, paso: -1 | 1): string {
  const [a, m] = mes.split('-').map(Number)
  const total = a * 12 + (m - 1) + paso
  const anio = Math.floor(total / 12)
  const mm = (total % 12) + 1
  return `${anio}-${String(mm).padStart(2, '0')}`
}

/** El día anterior y el siguiente de un `YYYY-MM-DD` (en UTC, que para una fecha plana no corre el día). */
export function diaVecino(dia: string, paso: -1 | 1): string {
  const d = new Date(`${dia}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + paso)
  return d.toISOString().slice(0, 10)
}

/** Las horas de un mes con que se divide el costo mensual: 30 días de 8 horas. */
export const HORAS_DEL_MES = 240

/**
 * El primer mes (`YYYY-MM`) en que las tardanzas y los permisos descontados se
 * restan solos del pago: el mismo de `rrhh_descuentos_desde()` en la base.
 */
export const DESCUENTOS_DESDE = '2026-10'

/**
 * Lo que las tardanzas del mes le restan de verdad a una persona. Las de los días que
 * paga un recibo por honorarios (`delRecibo`) no las resta ningún pago (migración
 * 20270107100000): sin ellas se vuelve a contar, cada tantas un porcentaje, como la base.
 */
export function descuentoSinElRecibo(
  r: { tardanzas: number; porcentaje: number; remuneracion_mensual: number | null; descuento: number | null },
  delRecibo: number,
  regla: { tardanzas_por_descuento: number; porcentaje_descuento: number } | null,
): { porcentaje: number; descuento: number | null } {
  if (delRecibo === 0) return { porcentaje: r.porcentaje, descuento: r.descuento }
  const cada = regla?.tardanzas_por_descuento ?? 3
  const pct = regla?.porcentaje_descuento ?? 5
  const porcentaje = Math.min(Math.floor(Math.max(r.tardanzas - delRecibo, 0) / cada) * pct, 100)
  if (porcentaje === 0) return { porcentaje, descuento: r.descuento === null ? null : 0 }
  return { porcentaje, descuento: r.remuneracion_mensual === null ? null : Math.round(r.remuneracion_mensual * porcentaje) / 100 }
}

/** «5 %» o «2.5 %» para el descuento por tardanzas: la misma de `format.ts`, desde el 27/10/2026. */
export { porcentajeCorto } from '@/lib/format'

/** «6,5 h» para las horas del tareo. */
export function horasCortas(horas: number): string {
  return `${Number(horas.toFixed(2)).toLocaleString('es-PE', { maximumFractionDigits: 2 })} h`
}

/** Lo que se le registra a una persona, de lo más leve a lo más grave. */
export const TIPO_OBSERVACION: Record<string, Def> = {
  OBSERVACION: { etiqueta: 'Observación', tono: 'info' },
  AMONESTACION_VERBAL: { etiqueta: 'Amonestación verbal', tono: 'aviso' },
  AMONESTACION_ESCRITA: { etiqueta: 'Amonestación escrita', tono: 'peligro' },
  SUSPENSION: { etiqueta: 'Suspensión', tono: 'peligro' },
}
export const TIPOS_OBSERVACION = ['OBSERVACION', 'AMONESTACION_VERBAL', 'AMONESTACION_ESCRITA', 'SUSPENSION'] as const

/** Cómo queda un permiso que se reporta por no justificarse: la suspensión va por Observaciones, con sus días. */
export const TIPOS_REPORTE_PERMISO = ['OBSERVACION', 'AMONESTACION_VERBAL', 'AMONESTACION_ESCRITA'] as const

/** Por qué: los del cuadro de penalidades de RR. HH. y lo que más se reclama en planta. */
export const MOTIVO_OBSERVACION: Record<string, Def> = {
  TARDANZAS: { etiqueta: 'Tardanzas', tono: 'neutro' },
  FALTA_INJUSTIFICADA: { etiqueta: 'Falta injustificada', tono: 'neutro' },
  EPP: { etiqueta: 'No usa su EPP', tono: 'neutro' },
  SEGURIDAD: { etiqueta: 'Seguridad en planta', tono: 'neutro' },
  CALIDAD: { etiqueta: 'Calidad del trabajo', tono: 'neutro' },
  CONDUCTA: { etiqueta: 'Conducta', tono: 'neutro' },
  OTRO: { etiqueta: 'Otro', tono: 'neutro' },
  // Lo pone la base al reportar un permiso desde Permisos; no se elige en el formulario.
  PERMISO_SIN_JUSTIFICAR: { etiqueta: 'Permiso sin justificar', tono: 'neutro' },
}
export const MOTIVOS_OBSERVACION = ['TARDANZAS', 'FALTA_INJUSTIFICADA', 'EPP', 'SEGURIDAD', 'CALIDAD', 'CONDUCTA', 'OTRO'] as const
