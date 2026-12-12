import 'server-only'

import ExcelJS from 'exceljs'

import { EMPRESA } from '@/lib/dominio/empresa'

/**
 * La base de los reportes en Excel que pidió Administración (observaciones,
 * entrega 1, 2026-12-10): el logo arriba, qué reporte es y de qué periodo,
 * quién lo descargó y cuándo, y una tabla con filtros. Cada módulo arma sus
 * columnas y sus filas; el formato es el mismo en todos.
 */

const AZUL = 'FF13467F'
const BORDE = 'FFC9D1DC'
const SUAVE = 'FF4B5563'
const ZONA = 'America/Lima'

export type TipoDeColumna = 'texto' | 'entero' | 'numero' | 'dinero' | 'fecha'

export type ColumnaDeReporte = { titulo: string; ancho: number; tipo?: TipoDeColumna }

/** Una celda: el texto o número tal cual; la fecha, «AAAA-MM-DD» o con hora. */
export type CeldaDeReporte = string | number | null

export type ReporteExcel = {
  /** Qué reporte es, en mayúsculas: «REPORTE DE COTIZACIONES». */
  titulo: string
  /** El periodo: «Diciembre de 2026». */
  periodo: string
  /** Lo que acota el reporte además del periodo (el filtro, la búsqueda). */
  detalle: string[]
  /** El nombre de la hoja: hasta 31 letras. */
  hoja: string
  columnas: ColumnaDeReporte[]
  filas: CeldaDeReporte[][]
  /** Lo que se suma al pie, renglón por renglón («Total en soles: S/ 1,200.00»). */
  totales?: string[]
  /** Qué hacer si no hay filas: «Ninguna cotización en este periodo.» */
  vacio: string
  generadoEn: Date
  generadoPor: string
  logo: Buffer | null
}

/** Excel no tiene husos: se le da la hora de Lima como si fuera UTC. */
function horaDeLima(valor: string | Date): Date {
  const d = typeof valor === 'string' ? new Date(valor) : valor
  const partes = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(d).map((p) => [p.type, p.value]))
  return new Date(Date.UTC(Number(partes.year), Number(partes.month) - 1, Number(partes.day), Number(partes.hour) % 24, Number(partes.minute), Number(partes.second)))
}

function comoFecha(valor: CeldaDeReporte): Date | string | null {
  if (valor === null || valor === '') return null
  if (typeof valor === 'number') return String(valor)
  // Solo fecha: el día tal cual, sin pasar por la hora (se correría un día).
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor)
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  const d = new Date(valor)
  return Number.isNaN(d.getTime()) ? valor : horaDeLima(d)
}

function borde(celda: ExcelJS.Cell) {
  const linea = { style: 'thin' as const, color: { argb: BORDE } }
  celda.border = { top: linea, left: linea, bottom: linea, right: linea }
}

function letraDeColumna(n: number) {
  let s = ''
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s
  return s
}

export async function generarReporteExcel(r: ReporteExcel): Promise<Buffer> {
  return generarLibroExcel([r])
}

/**
 * Varios reportes en un mismo archivo, una hoja cada uno, con el mismo formato
 * (el reporte trimestral de PRODUCE lleva la fabricación y el montaje).
 */
export async function generarLibroExcel(reportes: ReporteExcel[]): Promise<Buffer> {
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Metal Work'
  libro.created = reportes[0]?.generadoEn ?? new Date()
  for (const r of reportes) agregarHoja(libro, r)
  return Buffer.from(await libro.xlsx.writeBuffer())
}

function agregarHoja(libro: ExcelJS.Workbook, r: ReporteExcel) {
  const n = r.columnas.length
  // Las filas 1 a 3 son del logo; el título va en la 4, lo que acota en la 5 y
  // la cabecera de la tabla en la 7.
  const FILA_CABECERA = 7
  const hoja = libro.addWorksheet(r.hoja.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: FILA_CABECERA }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
    headerFooter: { oddFooter: `&L${EMPRESA.razonSocial}&RPágina &P de &N` },
  })
  r.columnas.forEach((c, i) => { hoja.getColumn(i + 1).width = c.ancho })

  for (const f of [1, 2, 3]) hoja.getRow(f).height = 20
  if (r.logo) {
    // Con la proporción del logo (3116 × 1438), 54 px de alto.
    const imagen = libro.addImage({ buffer: r.logo as unknown as ExcelJS.Buffer, extension: 'png' })
    hoja.addImage(imagen, { tl: { col: 0, row: 0.15 }, ext: { width: 117, height: 54 }, editAs: 'oneCell' })
  }
  // A la derecha del logo, la razón social y el RUC.
  const ultima = Math.max(n, 3)
  hoja.mergeCells(1, Math.max(ultima - 2, 2), 1, ultima)
  hoja.mergeCells(2, Math.max(ultima - 2, 2), 2, ultima)
  const razon = hoja.getCell(1, Math.max(ultima - 2, 2))
  razon.value = EMPRESA.razonSocial
  razon.font = { bold: true, size: 10 }
  razon.alignment = { horizontal: 'right' }
  const ruc = hoja.getCell(2, Math.max(ultima - 2, 2))
  ruc.value = `RUC ${EMPRESA.ruc}`
  ruc.font = { size: 9, color: { argb: SUAVE } }
  ruc.alignment = { horizontal: 'right' }

  hoja.mergeCells(4, 1, 4, ultima)
  const t = hoja.getCell(4, 1)
  t.value = `${r.titulo} · ${r.periodo.toLocaleUpperCase('es-PE')}`
  t.font = { bold: true, size: 15, color: { argb: AZUL } }
  hoja.getRow(4).height = 24

  const hecho = horaDeLima(r.generadoEn)
  const cuando = `${String(hecho.getUTCDate()).padStart(2, '0')}/${String(hecho.getUTCMonth() + 1).padStart(2, '0')}/${hecho.getUTCFullYear()} ${String(hecho.getUTCHours()).padStart(2, '0')}:${String(hecho.getUTCMinutes()).padStart(2, '0')}`
  hoja.mergeCells(5, 1, 5, ultima)
  const sub = hoja.getCell(5, 1)
  sub.value = [...r.detalle, `Descargado el ${cuando} por ${r.generadoPor}`].join(' · ')
  sub.font = { size: 10, color: { argb: SUAVE } }
  sub.alignment = { wrapText: true, vertical: 'top' }
  hoja.getRow(5).height = 30

  const cabecera = hoja.getRow(FILA_CABECERA)
  r.columnas.forEach((c, i) => { cabecera.getCell(i + 1).value = c.titulo })
  cabecera.height = 30
  cabecera.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } }
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    borde(c)
  })

  let fila = FILA_CABECERA + 1
  for (const valores of r.filas) {
    const row = hoja.getRow(fila++)
    r.columnas.forEach((c, i) => {
      const celda = row.getCell(i + 1)
      const v = valores[i] ?? null
      switch (c.tipo ?? 'texto') {
        case 'fecha': {
          const f = comoFecha(v)
          celda.value = f
          if (f instanceof Date) celda.numFmt = typeof v === 'string' && v.length > 10 ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy'
          break
        }
        case 'entero':
          celda.value = v
          celda.numFmt = '#,##0'
          break
        case 'numero':
          celda.value = v
          celda.numFmt = '#,##0.###'
          break
        case 'dinero':
          celda.value = v
          celda.numFmt = '#,##0.00'
          break
        default:
          celda.value = v
          celda.alignment = { wrapText: true, vertical: 'top' }
      }
      borde(celda)
    })
  }
  if (r.filas.length === 0) {
    hoja.getCell(fila, 1).value = r.vacio
    hoja.getCell(fila, 1).font = { italic: true, color: { argb: SUAVE } }
    fila++
  } else {
    hoja.autoFilter = { from: `A${FILA_CABECERA}`, to: `${letraDeColumna(n)}${fila - 1}` }
  }
  fila++
  for (const total of r.totales ?? []) {
    hoja.mergeCells(fila, 1, fila, ultima)
    const c = hoja.getCell(fila, 1)
    c.value = total
    c.font = { bold: true }
    fila++
  }
}
