import 'server-only'

import ExcelJS from 'exceljs'

import type { FilaEstadoDeCuenta } from '@/lib/datos/subcontratos'
import { EMPRESA } from '@/lib/dominio/empresa'

/**
 * El «ESTADO DE CUENTA GENERAL CONTRATISTAS» que lleva la empresa, con su forma:
 * una hoja por fecha de corte, un bloque por contratista y una fila por trabajo,
 * con las mismas columnas y fórmulas (StudioGRCI, 2026-12-10). Lo que el sistema
 * sabe va lleno: lo pactado, el % que reportó Producción, lo pagado en bruto
 * antes de la semana y en ella. Los descuentos y los préstamos todavía no se
 * registran en el sistema: van en blanco, con sus fórmulas, para llenar a mano.
 */

const AZUL = 'FF002060'
const VERDE = 'FF00B050'
const CELESTE = 'FFE1FFFD'
const ROJO = 'FFFF0000'
const GRIS = 'FFF2F2F2'
const BORDE = 'FF7F7F7F'

const SOLES = '_-"S/"\\ * #,##0.00_-;\\-"S/"\\ * #,##0.00_-;_-"S/"\\ * "-"??_-;_-@_-'
const DOLARES = '_-"US$"\\ * #,##0.00_-;\\-"US$"\\ * #,##0.00_-;_-"US$"\\ * "-"??_-;_-@_-'

const corto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(2, 4)}`

/** Columnas B a T, como el modelo (la A queda angosta). */
const ANCHOS: Record<string, number> = {
  A: 2.4, B: 22, C: 13, D: 14, E: 70, F: 18, G: 12, H: 12, I: 12, J: 18, K: 20,
  L: 18, M: 18, N: 18, O: 22, P: 20, Q: 20, R: 22, S: 18, T: 18,
}

function encabezados(antes: string, corte: string) {
  return [
    'CONTRATISTA', 'OT', 'SC', 'TRABAJOS REALIZADOS', 'COSTO TOTAL', `% pasado (${corto(antes)})`, `% (${corto(corte)})`,
    'DIFERENCIA %', 'monto con el % general', 'MONTO EJECUTADO ACORDE AL %', 'PAGO A CUENTA', 'PAGO DE HOY', 'TOTAL',
    'DEUDA ANTERIOR o SOBREGIRO ANTERIOR', 'DEBEMOS AL % general o SOBREGIRO', 'SE DEBE PAGAR HOY',
    'DESCUENTOS POR EPPS O MAL TRABAJO / SCTR', 'SE PAGÓ HOY', 'DEUDA ACTUAL',
  ]
}

function borde(celda: ExcelJS.Cell) {
  const linea = { style: 'thin' as const, color: { argb: BORDE } }
  celda.border = { top: linea, left: linea, bottom: linea, right: linea }
}

/**
 * Lo que se lee del trabajo, en mayúsculas como en el modelo: qué, para quién y
 * en qué código interno. La OT ya va en su columna; el código va siempre, que es
 * lo que identifica el trabajo (la OT se saca de la unidad del código).
 */
function trabajo(f: FilaEstadoDeCuenta) {
  const descripcion = f.descripcion.trim()
  // El código va una vez: si la descripción ya lo nombra, no se repite.
  const codigo = f.codigo_interno && !descripcion.toUpperCase().includes(f.codigo_interno.toUpperCase()) ? f.codigo_interno : ''
  const partes = [descripcion, f.cliente && `CLIENTE ${f.cliente}`, codigo]
  const texto = partes.filter(Boolean).join(' // ').toUpperCase()
  return f.avance_corte === null ? `${texto} (SIN REPORTE DE AVANCE)` : texto
}

export async function generarEstadoDeCuentaContratistas({ filas, corte, antes }: { filas: FilaEstadoDeCuenta[]; corte: string; antes: string }) {
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Metal Work Perú'
  // Las fórmulas se calculan al abrir, como en el Excel que se llenaba a mano.
  libro.calcProperties.fullCalcOnLoad = true
  const h = libro.addWorksheet(`${corte.slice(8, 10)}.${corte.slice(5, 7)}.${corte.slice(2, 4)}`, {
    views: [{ state: 'frozen', ySplit: 4, xSplit: 2 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })
  for (const [col, ancho] of Object.entries(ANCHOS)) h.getColumn(col).width = ancho

  h.mergeCells('E1:Q1')
  h.getCell('E1').value = `ESTADO DE CUENTA CONTRATISTAS - ${EMPRESA.razonSocial}`
  h.getCell('E1').font = { bold: true, size: 26 }
  h.getCell('E1').alignment = { horizontal: 'center' }
  h.getCell('B2').value = 'FECHA'
  h.getCell('B2').font = { bold: true, size: 12 }
  h.getCell('E2').value = new Date(`${corte}T00:00:00Z`)
  h.getCell('E2').numFmt = 'dd/mm/yyyy'
  h.getCell('E2').font = { bold: true, size: 12 }
  h.getCell('E2').alignment = { horizontal: 'left' }
  h.mergeCells('B3:T3')
  h.getCell('B3').value = 'METAL WORK PERU'
  h.getCell('B3').font = { bold: true, size: 26 }
  h.getCell('B3').alignment = { horizontal: 'center' }

  const cabeza = h.getRow(4)
  encabezados(antes, corte).forEach((t, i) => {
    const c = cabeza.getCell(i + 2)
    c.value = t
    c.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } }
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    borde(c)
  })
  cabeza.height = 48

  // Un bloque por contratista y moneda: lo de dólares no se suma con lo de soles.
  // Por su id y no por su nombre, que se puede repetir (solo el RUC es único).
  const bloques = new Map<string, FilaEstadoDeCuenta[]>()
  for (const f of filas) {
    const clave = `${f.subcontratista_id}\u0000${f.moneda}`
    bloques.set(clave, [...(bloques.get(clave) ?? []), f])
  }

  let n = 5
  for (const delBloque of bloques.values()) {
    const { subcontratista, moneda } = delBloque[0]
    const formato = moneda === 'USD' ? DOLARES : SOLES
    const primera = n
    for (const f of delBloque) {
      const r = h.getRow(n)
      // La OT, como en el modelo; sin OT (PLANTA, una unidad sin orden) el código va en el trabajo.
      if (f.ot) r.getCell('C').value = /^\d+$/.test(f.ot) ? Number(f.ot) : f.ot
      r.getCell('D').value = f.numero
      r.getCell('E').value = trabajo(f)
      r.getCell('F').value = f.monto
      if (f.avance_antes !== null) r.getCell('G').value = f.avance_antes / 100
      if (f.avance_corte !== null) r.getCell('H').value = f.avance_corte / 100
      r.getCell('L').value = f.pagado_antes
      r.getCell('M').value = f.pagado_semana
      n++
    }
    // La fila de los préstamos y el saldo a favor, para llenar a mano como en el modelo.
    const prestamo = h.getRow(n)
    h.mergeCells(`C${n}:D${n}`)
    prestamo.getCell('C').value = 'PRESTAMOS / \nSALDO A FAVOR'
    prestamo.getCell('E').value = 'A CUENTA DE TRABAJOS FUTUROS'
    prestamo.getCell('G').value = 0
    prestamo.getCell('H').value = 1
    // Las celdas unidas no crecen solas con el texto: el alto va puesto.
    prestamo.height = 32
    n++
    const ultima = n - 1
    for (let i = primera; i <= ultima; i++) {
      const r = h.getRow(i)
      r.getCell('I').value = { formula: `H${i}-G${i}` }
      r.getCell('J').value = { formula: `F${i}*H${i}` }
      r.getCell('K').value = { formula: `F${i}*I${i}` }
      r.getCell('N').value = { formula: `L${i}+M${i}` }
      // Lo que se debía al corte anterior: lo del % de entonces menos lo pagado hasta entonces.
      r.getCell('O').value = i === ultima ? 0 : { formula: `F${i}*G${i}-L${i}` }
      r.getCell('P').value = { formula: `J${i}-N${i}` }
      for (const col of ['F', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R']) r.getCell(col).numFmt = formato
      for (const col of ['G', 'H', 'I']) r.getCell(col).numFmt = '0%'
      // De la B a la T, una por una: `eachCell` llega solo hasta la última celda con algo (la R).
      for (let col = 2; col <= 20; col++) {
        const c = r.getCell(col)
        borde(c)
        c.font = { size: 12 }
        c.alignment = { vertical: 'middle', horizontal: col === 5 ? 'left' : 'center', wrapText: col === 3 || col === 5 }
      }
    }

    // C y D van unidas en esta fila, y el estilo que se le pone a D cae en C: se pone al final.
    prestamo.getCell('C').alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }

    // El total del contratista.
    const total = h.getRow(n)
    h.mergeCells(`B${n}:E${n}`)
    total.getCell('B').value = 'TOTAL'
    // Los porcentajes no se suman: un total de 200 % no dice nada.
    for (const col of ['F', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R']) {
      total.getCell(col).value = { formula: `SUM(${col}${primera}:${col}${ultima})` }
      total.getCell(col).numFmt = formato
    }
    for (let col = 2; col <= 20; col++) {
      const c = total.getCell(col)
      borde(c)
      c.font = { bold: true, size: 12 }
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS } }
      c.alignment = { vertical: 'middle', horizontal: 'center' }
    }

    // El nombre, lo que se debe pagar, lo que se pagó y lo que se queda debiendo, una vez por contratista.
    h.mergeCells(`B${primera}:B${ultima}`)
    const nombre = h.getCell(`B${primera}`)
    nombre.value = moneda === 'USD' ? `${subcontratista.toUpperCase()}\n(DÓLARES)` : subcontratista.toUpperCase()
    nombre.font = { bold: true, size: 12 }
    nombre.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } }
    nombre.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    for (const col of ['Q', 'S', 'T']) h.mergeCells(`${col}${primera}:${col}${ultima}`)
    const debe = h.getCell(`Q${primera}`)
    debe.value = { formula: `K${n}+O${n}-R${n}` }
    debe.font = { bold: true, size: 18 }
    debe.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CELESTE } }
    const pago = h.getCell(`S${primera}`)
    // Lo que pagó Tesorería en la semana; si el pago del día fue otro, se corrige aquí.
    pago.value = { formula: `M${n}` }
    pago.font = { bold: true, size: 12 }
    const deuda = h.getCell(`T${primera}`)
    deuda.value = { formula: `Q${primera}-S${primera}` }
    deuda.font = { bold: true, size: 12, color: { argb: ROJO } }
    for (const c of [debe, pago, deuda]) {
      c.numFmt = formato
      c.alignment = { vertical: 'middle', horizontal: 'center' }
    }
    n++
  }

  if (bloques.size === 0) {
    h.mergeCells(`B${n}:T${n}`)
    h.getCell(`B${n}`).value = 'Ningún subcontrato de mano de obra vigente o con saldo a esta fecha.'
    n++
  }

  // Cómo se llenó, para quien lo lea fuera del sistema.
  n++
  const notas = [
    `Fecha de corte: ${corto(corte)}. «% pasado» es el avance que reportó Producción en el reporte diario hasta el ${corto(antes)}; «%» el de hasta el corte. Sin reportes, va en blanco.`,
    'PAGO A CUENTA es lo pagado por Tesorería hasta la semana anterior; PAGO DE HOY, lo pagado en los siete días que terminan en el corte. Va en bruto: el neto depositado más la retención.',
    'COSTO TOTAL es lo pactado, o lo facturado si lo pasa; en un subcontrato terminado, lo facturado (como en el costeo del código).',
    'Los descuentos por EPP, mal trabajo o SCTR y los préstamos se llenan a mano: el sistema todavía no los guarda. Cada semana van los acumulados hasta ese día; si no, la deuda anterior vuelve a contarlos.',
  ]
  for (const nota of notas) {
    h.mergeCells(`B${n}:T${n}`)
    const c = h.getCell(`B${n}`)
    c.value = nota
    c.font = { italic: true, size: 10, color: { argb: 'FF595959' } }
    n++
  }
  h.pageSetup.printArea = `B1:T${n - 1}`
  return Buffer.from(await libro.xlsx.writeBuffer())
}
