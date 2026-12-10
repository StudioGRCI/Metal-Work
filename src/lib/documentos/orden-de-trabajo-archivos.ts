import 'server-only'

import {
  AlignmentType, BorderStyle, Document, Footer, Header, ImageRun, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell,
  TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from 'docx'
import ExcelJS from 'exceljs'

import type { DocumentoOt } from '@/lib/datos/documento-ot'
import { EMPRESA } from '@/lib/dominio/empresa'

/**
 * La OT en Word y en Excel (observaciones de Administración, pedido 6,
 * 2026-12-10): lo mismo que el PDF (`DocumentoOrdenDeTrabajo`), en un archivo
 * que se corrige o se filtra. El Word lleva el logo en la cabecera; el Excel,
 * arriba de la hoja.
 */

const AZUL = '13467F'
const SUAVE = '526174'
const LINEA = { style: BorderStyle.SINGLE, size: 4, color: 'AAB6C4' }
const BORDES = { top: LINEA, bottom: LINEA, left: LINEA, right: LINEA, insideHorizontal: LINEA, insideVertical: LINEA }
const SIN_BORDES = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
}
const ANCHO_UTIL = 9638 // A4 vertical (11 906) menos 2 cm por lado, en twips.

function texto(valor: string, opciones: { negrita?: boolean; tamano?: number; color?: string } = {}) {
  return new TextRun({ text: valor, bold: opciones.negrita, size: opciones.tamano ?? 19, color: opciones.color })
}

function titulo(valor: string) {
  return new Paragraph({
    spacing: { before: 200, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: AZUL, space: 2 } },
    children: [texto(valor.toLocaleUpperCase('es-PE'), { negrita: true, color: AZUL, tamano: 18 })],
  })
}

/** Rótulo y dato en dos columnas, sin líneas: se lee como la ficha impresa. */
function pares(filas: [string, string][]) {
  const anchos = [Math.round(ANCHO_UTIL * 0.32), Math.round(ANCHO_UTIL * 0.68)]
  return new Table({
    layout: TableLayoutType.FIXED,
    width: { size: ANCHO_UTIL, type: WidthType.DXA },
    columnWidths: anchos,
    borders: SIN_BORDES,
    rows: filas.map(([rotulo, dato]) => new TableRow({
      cantSplit: true,
      children: [
        new TableCell({ width: { size: anchos[0], type: WidthType.DXA }, margins: { top: 20, bottom: 20 }, children: [new Paragraph({ children: [texto(rotulo, { color: SUAVE, tamano: 17 })] })] }),
        new TableCell({ width: { size: anchos[1], type: WidthType.DXA }, margins: { top: 20, bottom: 20 }, children: [new Paragraph({ children: [texto(dato)] })] }),
      ],
    })),
  })
}

function tablaDeEtapas(columnas: string[], filas: string[][]) {
  const pesos = [5, 26, 15, 11, 11, 11, 11, 10]
  const total = pesos.slice(0, columnas.length).reduce((a, b) => a + b, 0)
  const anchos = columnas.map((_, i) => Math.round(((pesos[i] ?? 10) / total) * ANCHO_UTIL))
  const fila = (valores: string[], cabecera = false) => new TableRow({
    tableHeader: cabecera,
    cantSplit: true,
    children: valores.map((v, i) => new TableCell({
      width: { size: anchos[i], type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      shading: cabecera ? { type: ShadingType.CLEAR, color: 'auto', fill: AZUL } : undefined,
      margins: { top: 30, bottom: 30, left: 60, right: 60 },
      children: [new Paragraph({ children: [texto(v || '—', { negrita: cabecera, tamano: 16, color: cabecera ? 'FFFFFF' : undefined })] })],
    })),
  })
  return new Table({
    layout: TableLayoutType.FIXED,
    width: { size: ANCHO_UTIL, type: WidthType.DXA },
    columnWidths: anchos,
    borders: BORDES,
    rows: [fila(columnas.map((c) => c.toLocaleUpperCase('es-PE')), true), ...filas.map((f) => fila(f))],
  })
}

export async function ordenDeTrabajoEnWord(ot: DocumentoOt, logo: Buffer | null, generado: string, generadoPor: string): Promise<Buffer> {
  const cabecera = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: ANCHO_UTIL, type: WidthType.DXA },
    columnWidths: [Math.round(ANCHO_UTIL * 0.5), Math.round(ANCHO_UTIL * 0.5)],
    borders: SIN_BORDES,
    rows: [new TableRow({
      children: [
        new TableCell({
          width: { size: Math.round(ANCHO_UTIL * 0.5), type: WidthType.DXA },
          children: [
            new Paragraph({ children: logo ? [new ImageRun({ type: 'png', data: logo, transformation: { width: 110, height: 51 } })] : [texto(EMPRESA.razonSocial, { negrita: true, color: AZUL, tamano: 24 })] }),
            ...(logo ? [new Paragraph({ children: [texto(EMPRESA.razonSocial, { negrita: true, tamano: 15 })] })] : []),
            new Paragraph({ children: [texto(`RUC ${EMPRESA.ruc}`, { color: SUAVE, tamano: 15 })] }),
          ],
        }),
        new TableCell({
          width: { size: Math.round(ANCHO_UTIL * 0.5), type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          children: [
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [texto('ORDEN DE TRABAJO', { negrita: true, color: AZUL, tamano: 30 })] }),
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [texto(`N.º ${ot.numero}`, { negrita: true, tamano: 21 })] }),
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [texto(`Registrada el ${ot.emitida} · ${ot.estado}`, { color: SUAVE, tamano: 16 })] }),
          ],
        }),
      ],
    })],
  })

  const documento = new Document({
    creator: 'Metal Work',
    title: `Orden de trabajo ${ot.numero}`,
    sections: [{
      properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134, header: 500, footer: 500 } } },
      headers: { default: new Header({ children: [cabecera, new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: AZUL, space: 4 } }, children: [] })] }) },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              texto(`${EMPRESA.razonSocial} · Orden de trabajo ${ot.numero} · Generada el ${generado} por ${generadoPor} · Página `, { color: SUAVE, tamano: 14 }),
              new TextRun({ children: [PageNumber.CURRENT], size: 14, color: SUAVE }),
              texto(' de ', { color: SUAVE, tamano: 14 }),
              new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 14, color: SUAVE }),
            ],
          })],
        }),
      },
      children: [
        ...ot.secciones.flatMap((s) => [titulo(s.titulo), pares(s.filas)]),
        ...ot.textos.flatMap((t) => [titulo(t.titulo), ...t.valor.split(/\r?\n/).map((linea) => new Paragraph({ spacing: { after: 60 }, children: [texto(linea)] }))]),
        titulo('Etapas'),
        ...(ot.etapas.filas.length > 0 ? [tablaDeEtapas(ot.etapas.columnas, ot.etapas.filas)] : []),
        ...(ot.etapas.filas.length === 0 || ot.etapas.nota
          ? [new Paragraph({ spacing: { before: 60 }, children: [texto(ot.etapas.nota ?? 'Diseño todavía no definió las etapas de esta orden.', { color: SUAVE, tamano: 17 })] })]
          : []),
      ],
    }],
  })
  return Buffer.from(await Packer.toBuffer(documento))
}

export async function ordenDeTrabajoEnExcel(ot: DocumentoOt, logo: Buffer | null, generadoEn: Date, generado: string, generadoPor: string): Promise<Buffer> {
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Metal Work'
  libro.created = generadoEn
  const hoja = libro.addWorksheet(`OT ${ot.numero}`.slice(0, 31), {
    pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
    headerFooter: { oddFooter: `&L${EMPRESA.razonSocial}&ROrden de trabajo ${ot.numero} · Página &P de &N` },
  })
  // Ocho columnas: las de la tabla de etapas. Los bloques de rótulo y dato usan
  // la A y la B a D juntas.
  const anchos = [8, 30, 18, 13, 13, 13, 13, 10]
  anchos.forEach((a, i) => { hoja.getColumn(i + 1).width = a })
  for (const f of [1, 2, 3]) hoja.getRow(f).height = 20
  if (logo) {
    const imagen = libro.addImage({ buffer: logo as unknown as ExcelJS.Buffer, extension: 'png' })
    hoja.addImage(imagen, { tl: { col: 0, row: 0.15 }, ext: { width: 117, height: 54 }, editAs: 'oneCell' })
  }
  hoja.mergeCells(1, 5, 1, 8)
  hoja.mergeCells(2, 5, 2, 8)
  Object.assign(hoja.getCell(1, 5), { value: EMPRESA.razonSocial, font: { bold: true, size: 10 }, alignment: { horizontal: 'right' } })
  Object.assign(hoja.getCell(2, 5), { value: `RUC ${EMPRESA.ruc}`, font: { size: 9, color: { argb: `FF${SUAVE}` } }, alignment: { horizontal: 'right' } })

  hoja.mergeCells(4, 1, 4, 8)
  Object.assign(hoja.getCell(4, 1), { value: `ORDEN DE TRABAJO N.º ${ot.numero}`, font: { bold: true, size: 15, color: { argb: `FF${AZUL}` } } })
  hoja.getRow(4).height = 24
  hoja.mergeCells(5, 1, 5, 8)
  Object.assign(hoja.getCell(5, 1), {
    value: `Registrada el ${ot.emitida} · ${ot.estado} · Descargada el ${generado} por ${generadoPor}`,
    font: { size: 10, color: { argb: `FF${SUAVE}` } },
  })

  let fila = 7
  const tituloDe = (valor: string) => {
    hoja.mergeCells(fila, 1, fila, 8)
    const c = hoja.getCell(fila, 1)
    c.value = valor.toLocaleUpperCase('es-PE')
    c.font = { bold: true, color: { argb: `FF${AZUL}` } }
    c.border = { bottom: { style: 'medium', color: { argb: `FF${AZUL}` } } }
    fila++
  }
  for (const s of ot.secciones) {
    tituloDe(s.titulo)
    for (const [rotulo, dato] of s.filas) {
      hoja.mergeCells(fila, 1, fila, 2)
      hoja.mergeCells(fila, 3, fila, 8)
      Object.assign(hoja.getCell(fila, 1), { value: rotulo, font: { color: { argb: `FF${SUAVE}` } } })
      Object.assign(hoja.getCell(fila, 3), { value: dato, alignment: { wrapText: true, vertical: 'top' } })
      fila++
    }
    fila++
  }
  for (const t of ot.textos) {
    tituloDe(t.titulo)
    hoja.mergeCells(fila, 1, fila, 8)
    Object.assign(hoja.getCell(fila, 1), { value: t.valor, alignment: { wrapText: true, vertical: 'top' } })
    // Alto aproximado: unas 110 letras por renglón en las ocho columnas.
    hoja.getRow(fila).height = Math.min(400, 15 * Math.max(1, Math.ceil(t.valor.length / 110) + (t.valor.match(/\n/g)?.length ?? 0)))
    fila += 2
  }
  tituloDe('Etapas')
  if (ot.etapas.filas.length > 0) {
    const linea = { style: 'thin' as const, color: { argb: 'FFC9D1DC' } }
    const cab = hoja.getRow(fila)
    ot.etapas.columnas.forEach((c, i) => {
      const celda = cab.getCell(i + 1)
      celda.value = c
      celda.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${AZUL}` } }
      celda.border = { top: linea, left: linea, bottom: linea, right: linea }
    })
    fila++
    for (const f of ot.etapas.filas) {
      const row = hoja.getRow(fila++)
      f.forEach((v, i) => {
        const celda = row.getCell(i + 1)
        celda.value = v
        celda.border = { top: linea, left: linea, bottom: linea, right: linea }
        celda.alignment = { wrapText: true, vertical: 'top' }
      })
    }
  }
  if (ot.etapas.filas.length === 0 || ot.etapas.nota) {
    hoja.mergeCells(fila, 1, fila, 8)
    Object.assign(hoja.getCell(fila, 1), {
      value: ot.etapas.nota ?? 'Diseño todavía no definió las etapas de esta orden.',
      font: { italic: true, color: { argb: `FF${SUAVE}` } },
    })
  }
  return Buffer.from(await libro.xlsx.writeBuffer())
}
