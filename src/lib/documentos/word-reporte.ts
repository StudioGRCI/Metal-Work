import 'server-only'

import {
  AlignmentType, BorderStyle, Document, Footer, Header, ImageRun, Packer, PageNumber, PageOrientation, Paragraph, ShadingType, Table,
  TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from 'docx'

import type { ReportePdf } from '@/lib/documentos/reporte-tabla'
import { EMPRESA } from '@/lib/dominio/empresa'

/**
 * El reporte de una lista en Word, con el logo (pedido 27 de Administración,
 * entrega 3: las órdenes de compra en Excel, PDF y Word). Recibe lo mismo que
 * el PDF (`DocumentoReporte`) para que los dos digan lo mismo: la cabecera de
 * la empresa, qué reporte es y de qué periodo, y una tabla cuya cabecera se
 * repite en cada hoja.
 */

const AZUL = '13467F'
const SUAVE = '526174'
const FONDO = 'F3F5F8'
const LINEA = { style: BorderStyle.SINGLE, size: 4, color: 'C9D1DC' }
const BORDES = { top: LINEA, bottom: LINEA, left: LINEA, right: LINEA, insideHorizontal: LINEA, insideVertical: LINEA }
const NADA = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const SIN_BORDES = { top: NADA, bottom: NADA, left: NADA, right: NADA, insideHorizontal: NADA, insideVertical: NADA }
// A4 menos 1,5 cm por lado, en twips (1 cm = 567).
const ANCHO_VERTICAL = 11906 - 2 * 850
const ANCHO_APAISADO = 16838 - 2 * 850

function texto(valor: string, opciones: { negrita?: boolean; tamano?: number; color?: string } = {}) {
  return new TextRun({ text: valor, bold: opciones.negrita, size: opciones.tamano ?? 17, color: opciones.color })
}

/** Los anchos de cada columna, en twips: los puntos fijos del PDF y el resto repartido por peso. */
function anchosDe(r: ReportePdf, util: number): number[] {
  // El PDF mide en puntos (20 twips cada uno) sobre su propio ancho útil.
  const fijos = r.columnas.reduce((suma, c) => suma + (c.ancho ? c.ancho * 20 : 0), 0)
  const pesos = r.columnas.reduce((suma, c) => suma + (c.ancho ? 0 : (c.peso ?? 1)), 0)
  const escala = fijos > util * 0.85 ? (util * 0.85) / fijos : 1
  const sobra = Math.max(util - fijos * escala, 0)
  return r.columnas.map((c) => Math.round(c.ancho ? c.ancho * 20 * escala : (sobra * (c.peso ?? 1)) / (pesos || 1)))
}

export async function generarReporteWord(r: ReportePdf, logo: Buffer | null): Promise<Buffer> {
  const util = r.apaisado ? ANCHO_APAISADO : ANCHO_VERTICAL
  const anchos = anchosDe(r, util)
  const mitad = Math.round(util / 2)

  const cabecera = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: util, type: WidthType.DXA },
    columnWidths: [mitad, util - mitad],
    borders: SIN_BORDES,
    rows: [new TableRow({
      children: [
        new TableCell({
          width: { size: mitad, type: WidthType.DXA },
          children: [
            new Paragraph({
              children: logo
                ? [new ImageRun({ type: 'png', data: logo, transformation: { width: 110, height: 51 } })]
                : [texto(EMPRESA.razonSocial, { negrita: true, color: AZUL, tamano: 24 })],
            }),
            ...(logo ? [new Paragraph({ children: [texto(EMPRESA.razonSocial, { negrita: true, tamano: 15 })] })] : []),
            new Paragraph({ children: [texto(`RUC ${EMPRESA.ruc}`, { color: SUAVE, tamano: 15 })] }),
          ],
        }),
        new TableCell({
          width: { size: util - mitad, type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          children: [
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [texto(r.titulo, { negrita: true, color: AZUL, tamano: 24 })] }),
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [texto(r.periodo.toLocaleUpperCase('es-PE'), { negrita: true, tamano: 19 })] }),
            ...[...r.detalle, `Generado el ${r.generado} por ${r.generadoPor}`].map(
              (linea) => new Paragraph({ alignment: AlignmentType.RIGHT, children: [texto(linea, { color: SUAVE, tamano: 15 })] }),
            ),
          ],
        }),
      ],
    })],
  })

  const celda = (valores: string[], i: number, opciones: { cabeza?: boolean; par?: boolean; detalle?: string[] }) => {
    const c = r.columnas[i]
    const alineacion = c.derecha ? AlignmentType.RIGHT : AlignmentType.LEFT
    return new TableCell({
      width: { size: anchos[i], type: WidthType.DXA },
      verticalAlign: VerticalAlign.TOP,
      shading: opciones.cabeza
        ? { type: ShadingType.CLEAR, color: 'auto', fill: AZUL }
        : opciones.par
          ? { type: ShadingType.CLEAR, color: 'auto', fill: FONDO }
          : undefined,
      margins: { top: 40, bottom: 40, left: 70, right: 70 },
      children: [
        new Paragraph({
          alignment: alineacion,
          children: [
            texto(opciones.cabeza ? valores[i].toLocaleUpperCase('es-PE') : valores[i] || '—', {
              negrita: opciones.cabeza || c.negrita,
              tamano: opciones.cabeza ? 14 : 16,
              color: opciones.cabeza ? 'FFFFFF' : undefined,
            }),
          ],
        }),
        ...(i === 0 && opciones.detalle?.length
          ? [new Paragraph({ children: [texto(opciones.detalle.join(' · '), { color: SUAVE, tamano: 14 })] })]
          : []),
      ],
    })
  }

  const tabla = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: util, type: WidthType.DXA },
    columnWidths: anchos,
    borders: BORDES,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: r.columnas.map((c, i) => celda(r.columnas.map((x) => x.titulo), i, { cabeza: true })) }),
      ...r.filas.map(
        (f, n) => new TableRow({ cantSplit: true, children: r.columnas.map((_, i) => celda(f.celdas, i, { par: n % 2 === 1, detalle: f.detalle })) }),
      ),
    ],
  })

  const documento = new Document({
    creator: 'Metal Work',
    title: `${r.titulo} · ${r.periodo}`,
    sections: [{
      properties: {
        page: {
          size: r.apaisado ? { orientation: PageOrientation.LANDSCAPE, width: 11906, height: 16838 } : undefined,
          margin: { top: 850, bottom: 850, left: 850, right: 850, header: 420, footer: 420 },
        },
      },
      headers: {
        default: new Header({
          children: [cabecera, new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: AZUL, space: 4 } }, children: [] })],
        }),
      },
      footers: {
        default: new Footer({
          children: [
            ...(r.nota ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [texto(r.nota, { color: SUAVE, tamano: 14 })] })] : []),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                texto(`${EMPRESA.razonSocial} · ${r.titulo} · ${r.periodo} · Página `, { color: SUAVE, tamano: 14 }),
                new TextRun({ children: [PageNumber.CURRENT], size: 14, color: SUAVE }),
                texto(' de ', { color: SUAVE, tamano: 14 }),
                new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 14, color: SUAVE }),
              ],
            }),
          ],
        }),
      },
      children: [
        ...(r.filas.length > 0
          ? [tabla]
          : [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200 }, children: [texto(r.vacio, { color: SUAVE })] })]),
        ...(r.filas.length > 0 && r.totales?.length
          ? r.totales.map((t, i) => new Paragraph({ spacing: { before: i === 0 ? 160 : 0 }, children: [texto(t, { negrita: true })] }))
          : []),
      ],
    }],
  })
  return Buffer.from(await Packer.toBuffer(documento))
}
