import 'server-only'

import ExcelJS from 'exceljs'

import { faltaElComprobante, type FilaControlDeCompras } from '@/lib/datos/control-de-compras'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'

const AZUL = 'FF13467F'
const AZUL_SUAVE = 'FFE8EEF6'
const BORDE = 'FFC9D1DC'

/** Las columnas del CONTROL DE FACTURAS 2026, en su orden. */
const COLUMNAS = [
  { titulo: 'FECHA', ancho: 12 },
  { titulo: 'DESCRIPCIÓN', ancho: 44 },
  { titulo: 'DETALLE (OC-OS)', ancho: 16 },
  { titulo: 'PROVEEDOR / CLIENTE', ancho: 30 },
  { titulo: 'DESTINO', ancho: 22 },
  { titulo: 'COMPROBANTE (Factura - RXH)', ancho: 16 },
  { titulo: 'N° DE COMPROBANTE', ancho: 24 },
  { titulo: 'PRODUCTO LOCAL O ENVIADO', ancho: 19 },
  { titulo: 'PESO (KG)', ancho: 10 },
  { titulo: 'EGRESO', ancho: 13 },
  { titulo: 'RECEPCIÓN DE ALMACÉN', ancho: 14 },
  { titulo: 'RECEPCIÓN DE TESORERÍA', ancho: 14 },
  { titulo: 'OBSERVACIONES (Devoluciones u otros)', ancho: 36 },
] as const
const EGRESO = 10
/** Las que llevan texto largo: descripción, proveedor, destino, comprobantes y observaciones. */
const DE_TEXTO = [2, 4, 5, 6, 7, 13]

/** Como se escribe en el Excel de Almacén. */
const LLEGADA_EN_EXCEL = { LOCAL: 'LOCAL', ENVIADO: 'ENVIADO AGENCIA' } as const

/**
 * Qué comprobante es por su serie: F factura, B boleta. La serie E la usan el
 * recibo por honorarios y la factura electrónica del emisor del SUNAT, y por
 * la serie no se distinguen: queda «COMPROBANTE».
 */
function tipoDeComprobante(numero: string): string {
  return ({ F: 'FACTURA', B: 'BOLETA' } as Record<string, string>)[numero[0]] ?? 'COMPROBANTE'
}

/** El comprobante de la fila: los que anotó Almacén; si no, el del sistema; y si es de caja chica, eso, como en el Excel. */
function comprobanteDe(f: FilaControlDeCompras): { tipo: string; numero: string } {
  const numeros = f.facturas.length > 0 ? f.facturas : f.comprobante_registrado ? [f.comprobante_registrado] : []
  if (numeros.length > 0) return { tipo: [...new Set(numeros.map(tipoDeComprobante))].join(' / '), numero: numeros.join(' / ') }
  return { tipo: f.sin_comprobante_en ? 'CAJA CHICA' : '', numero: '' }
}

/**
 * «Recepción de Tesorería»: SÍ con todas sus facturas en el sistema, y cuántas
 * de cuántas si falta alguna. NO LLEVA la de caja chica sin comprobante.
 */
function enElSistema(f: FilaControlDeCompras): string {
  if (!f.comprobante_registrado) return f.sin_comprobante_en ? 'NO LLEVA' : 'NO'
  const estan = f.facturas.length - f.facturas_sin_registrar.length
  if (f.facturas_sin_registrar.length === 0) return 'SÍ'
  return estan === 0 ? 'NO' : `${estan} DE ${f.facturas.length}`
}

function borde(celda: ExcelJS.Cell) {
  const linea = { style: 'thin' as const, color: { argb: BORDE } }
  celda.border = { top: linea, left: linea, bottom: linea, right: linea }
}

/** `YYYY-MM-DD` a la celda de fecha, sin pasar por el huso: Excel no lo tiene. */
const diaExcel = (dia: string) => new Date(`${dia}T00:00:00Z`)
const diaTexto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`

function hoja(libro: ExcelJS.Workbook, nombre: string, titulo: string, filas: FilaControlDeCompras[], moneda: 'PEN' | 'USD') {
  const h = libro.addWorksheet(nombre, {
    views: [{ state: 'frozen', ySplit: 1 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })
  h.columns = COLUMNAS.map((c) => ({ width: c.ancho }))
  h.mergeCells(1, 1, 1, COLUMNAS.length)
  const cabeza = h.getCell(1, 1)
  cabeza.value = titulo
  cabeza.font = { bold: true, size: 14, color: { argb: AZUL } }
  h.getRow(1).height = 24

  // Un bloque por día, como el Excel de Almacén: el día y sus encabezados.
  const dias = [...new Set(filas.map((f) => f.fecha))].sort()
  for (const dia of dias) {
    h.addRow([])
    const r = h.addRow([`DÍA ${diaTexto(dia)}`])
    r.font = { bold: true, color: { argb: AZUL } }
    const e = h.addRow(COLUMNAS.map((c) => c.titulo))
    e.height = 45
    e.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } }
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
      borde(c)
    })
    const delDia = filas.filter((f) => f.fecha === dia)
    for (const f of delDia) {
      const comprobante = comprobanteDe(f)
      const fila = h.addRow([
        diaExcel(f.fecha),
        f.descripcion ?? '',
        f.tipo === 'OC' ? nombreDeOc(f) : (f.numero ?? ''),
        f.proveedor ?? '',
        f.destino ?? 'STOCK',
        comprobante.tipo,
        comprobante.numero,
        f.llegada ? LLEGADA_EN_EXCEL[f.llegada] : '',
        f.peso_kg,
        f.total,
        // Como en el Excel de Almacén: llegó el material (o lo que iba a llegar) y recibió la factura, si la lleva.
        !faltaElComprobante(f) && (f.material === 'LLEGO' || f.material === 'CERRADA' || f.material === 'NO_APLICA') ? 'SÍ' : 'NO',
        enElSistema(f),
        [f.material === 'POR_APROBAR' && 'POR APROBAR (no suma al egreso)', f.material === 'CERRADA' && 'LLEGÓ UNA PARTE: EL RESTO YA NO VIENE', f.material === 'NO_LLEGO' && 'NO LLEGÓ: YA NO VIENE', f.guia_numero && `Guía ${f.guia_numero}`, f.observacion]
          .filter(Boolean)
          .join(' · '),
      ])
      fila.getCell(1).numFmt = 'dd/mm/yyyy'
      fila.getCell(EGRESO).numFmt = moneda === 'USD' ? '"US$" #,##0.00' : '"S/" #,##0.00'
      fila.getCell(9).numFmt = '#,##0.0'
      fila.eachCell({ includeEmpty: true }, (c, n) => {
        borde(c)
        c.alignment = { vertical: 'top', wrapText: DE_TEXTO.includes(n) }
      })
    }
    // La que Gerencia no aprobó todavía no es egreso: sale en su fila, sin sumar.
    const total = h.addRow([null, null, null, null, null, null, 'EGRESOS DEL DÍA', null, null, delDia.filter((f) => f.material !== 'POR_APROBAR').reduce((s, f) => s + (f.total ?? 0), 0)])
    h.mergeCells(total.number, 7, total.number, EGRESO - 1)
    total.getCell(7).font = { bold: true }
    total.getCell(7).alignment = { horizontal: 'right' }
    total.getCell(EGRESO).font = { bold: true }
    total.getCell(EGRESO).numFmt = moneda === 'USD' ? '"US$" #,##0.00' : '"S/" #,##0.00'
    total.getCell(EGRESO).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL_SUAVE } }
  }
  if (dias.length === 0) h.addRow(['No hay compras en este periodo.'])
}

/**
 * El CONTROL DE FACTURAS con el formato de Almacén: una hoja en soles y otra en
 * dólares, un bloque por día con sus encabezados y el egreso del día. «Recepción
 * de Almacén» es SÍ cuando llegó el material y Almacén anotó la factura, o dijo
 * que es de caja chica sin comprobante; «de Tesorería», cuando están registrados
 * en el sistema todos los que anotó Almacén, «1 DE 2» si falta alguno, y NO LLEVA
 * si no hay comprobante que registrar.
 */
export async function generarControlDeCompras({ filas, periodo }: { filas: FilaControlDeCompras[]; periodo: string }) {
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Metal Work Perú'
  hoja(libro, 'MW Soles', `CONTROL DE FACTURAS MW - SOLES · ${periodo}`, filas.filter((f) => f.moneda === 'PEN'), 'PEN')
  hoja(libro, 'MW Dolares', `CONTROL DE FACTURAS MW - DÓLARES · ${periodo}`, filas.filter((f) => f.moneda === 'USD'), 'USD')
  return Buffer.from(await libro.xlsx.writeBuffer())
}
