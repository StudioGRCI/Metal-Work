/**
 * El periodo de un reporte: un año, un mes, una semana o un día (observaciones
 * de Administración, entrega 1, 2026-12-10). La semana va de lunes a domingo
 * (decisión D7 del plan). Todo en la hora de Lima, que no cambia de horario:
 * el día empieza a las 00:00 -05:00.
 *
 * Sin `server-only`: lo usan el formulario del navegador y las rutas que arman
 * el archivo, y tiene que dar lo mismo en los dos.
 */

export type Periodo = 'anio' | 'mes' | 'semana' | 'dia'

export const PERIODOS: { valor: Periodo; etiqueta: string }[] = [
  { valor: 'anio', etiqueta: 'Año' },
  { valor: 'mes', etiqueta: 'Mes' },
  { valor: 'semana', etiqueta: 'Semana (lunes a domingo)' },
  { valor: 'dia', etiqueta: 'Día' },
]

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

const SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/

export type RangoDelPeriodo = {
  periodo: Periodo
  /** El día elegido, tal como llegó (o el de hoy). */
  fecha: string
  /** Desde, incluido: «2026-12-01T00:00:00-05:00». */
  desde: string
  /** Hasta, sin incluir: el primer instante del periodo siguiente. */
  hasta: string
  /** Primer y último día, para filtrar columnas que son solo fecha. */
  primerDia: string
  ultimoDia: string
  /** «Diciembre de 2026», «Semana del 07/12/2026 al 13/12/2026». */
  etiqueta: string
  /** Para el nombre del archivo: «2026-12», «SEMANA-2026-12-07». */
  paraArchivo: string
}

function dosCifras(n: number) {
  return String(n).padStart(2, '0')
}

/** Un día UTC (sin hora) como texto «AAAA-MM-DD». */
function texto(d: Date) {
  return `${d.getUTCFullYear()}-${dosCifras(d.getUTCMonth() + 1)}-${dosCifras(d.getUTCDate())}`
}

function dma(d: Date) {
  return `${dosCifras(d.getUTCDate())}/${dosCifras(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`
}

function sumarDias(d: Date, dias: number) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + dias))
}

export function esPeriodo(valor: unknown): valor is Periodo {
  return valor === 'anio' || valor === 'mes' || valor === 'semana' || valor === 'dia'
}

/** El día de un texto «AAAA-MM-DD» que existe, o `null`. */
export function leerDia(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const m = SOLO_FECHA.exec(valor)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  if (texto(d) !== valor || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100) return null
  return valor
}

/**
 * El rango del periodo que contiene `fecha`. Lo que no se entiende cae en el mes
 * de `hoy`: un enlace roto da el reporte del mes, no un error.
 */
export function rangoDelPeriodo(periodo: unknown, fecha: unknown, hoy: string): RangoDelPeriodo {
  const p: Periodo = esPeriodo(periodo) ? periodo : 'mes'
  const dia = leerDia(fecha) ?? hoy
  const [a, m, d] = dia.split('-').map(Number)
  const elegido = new Date(Date.UTC(a, m - 1, d))

  let inicio: Date
  let fin: Date // sin incluir
  let etiqueta: string
  let archivo: string
  switch (p) {
    case 'anio':
      inicio = new Date(Date.UTC(a, 0, 1))
      fin = new Date(Date.UTC(a + 1, 0, 1))
      etiqueta = `Año ${a}`
      archivo = String(a)
      break
    case 'mes':
      inicio = new Date(Date.UTC(a, m - 1, 1))
      fin = new Date(Date.UTC(a, m, 1))
      etiqueta = `${MESES[m - 1].charAt(0).toUpperCase()}${MESES[m - 1].slice(1)} de ${a}`
      archivo = `${a}-${dosCifras(m)}`
      break
    case 'semana': {
      // getUTCDay: domingo 0 … sábado 6. El lunes de esa semana:
      const desdeLunes = (elegido.getUTCDay() + 6) % 7
      inicio = sumarDias(elegido, -desdeLunes)
      fin = sumarDias(inicio, 7)
      etiqueta = `Semana del ${dma(inicio)} al ${dma(sumarDias(fin, -1))}`
      archivo = `SEMANA-${texto(inicio)}`
      break
    }
    case 'dia':
      inicio = elegido
      fin = sumarDias(elegido, 1)
      etiqueta = `Día ${dma(elegido)}`
      archivo = dia
      break
  }
  return {
    periodo: p,
    fecha: dia,
    desde: `${texto(inicio)}T00:00:00-05:00`,
    hasta: `${texto(fin)}T00:00:00-05:00`,
    primerDia: texto(inicio),
    ultimoDia: texto(sumarDias(fin, -1)),
    etiqueta,
    paraArchivo: archivo,
  }
}

/**
 * Un filtro de fecha por año, mes o día («2026», «2026-03», «2026-03-15»), como
 * lo arma `FiltroDeFecha` (el ingreso del trabajador, pedido 32). Devuelve sus
 * partes y si una fecha `YYYY-MM-DD` cae dentro; un valor que no es ninguno de
 * los tres no filtra.
 */
export function filtroDeFecha(valor: unknown): { anio: string; mes: string; dia: string; valor: string | null; incluye: (fecha: string | null | undefined) => boolean } {
  const m = typeof valor === 'string' ? /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(valor) : null
  const limpio = m ? valor as string : null
  return {
    anio: m?.[1] ?? '',
    mes: m?.[2] ?? '',
    dia: m?.[3] ?? '',
    valor: limpio,
    incluye: (fecha) => !limpio || Boolean(fecha && fecha.startsWith(limpio)),
  }
}

/**
 * El periodo con que se filtra una lista (`FiltroDePeriodo`: `?periodo=&dia=`),
 * ya entendido: su rango, o `null` si no filtra.
 */
export function periodoDeLaUrl(periodo: unknown, dia: unknown, hoy: string): RangoDelPeriodo | null {
  return esPeriodo(periodo) ? rangoDelPeriodo(periodo, leerDia(dia) ?? hoy, hoy) : null
}
