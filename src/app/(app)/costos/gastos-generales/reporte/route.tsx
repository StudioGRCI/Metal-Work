import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { conceptosGastoGeneral, gastosPagadosEntre, type GastoPagado } from '@/lib/datos/gastos-generales'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { fecha, fechaHora, hoyLima, moneda, periodo } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

type Moneda = 'PEN' | 'USD'

const GRUPO: Record<string, string> = { LOCAL: 'Servicios del local', OPERACION: 'Gastos de operación' }

/** En el PDF, «S/ 1,200.00» no se parte entre el símbolo y la cifra. */
const sinCorte = (texto: string) => texto.replace(/(S\/|US\$) /g, '$1 ')

/** «S/ 1,200.00 · US$ 3,500.00»: lo de cada moneda por separado, sin mezclarlas. */
function sumaPorMoneda(partes: { moneda: string; monto: number }[]) {
  const total = new Map<Moneda, number>()
  for (const p of partes) {
    if (p.moneda !== 'PEN' && p.moneda !== 'USD') continue
    total.set(p.moneda, (total.get(p.moneda) ?? 0) + Number(p.monto))
  }
  if (total.size === 0) return moneda(0)
  return (['PEN', 'USD'] as const).flatMap((m) => (total.has(m) ? [moneda(Math.round((total.get(m) ?? 0) * 100) / 100, m)] : [])).join(' · ')
}

const nombreDe = (u: { nombres: string; apellidos: string } | null) => (u ? `${u.nombres} ${u.apellidos}`.trim() : '—')

/**
 * Lo pagado en gastos del mes por año, mes, semana (lunes a domingo) o día, en
 * Excel o PDF, con el logo (observaciones de Administración, pedido 15). Por el
 * día del pago y sin los anulados. Lo baja quien ve la pantalla: Tesorería, que
 * los registra, y Administración y quien ve los costos, que los consultan; los
 * mismos permisos que la política `ver_gastos_generales_mes`.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso(['tesoreria.gastos_del_mes', 'costos.gastos_generales', 'costos.ver'])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())

  const logo = leerLogoDocumento()
  const [registrados, conceptos] = await Promise.all([gastosPagadosEntre(rango.primerDia, rango.ultimoDia, { conLosDeAntes: rango.periodo === 'anio' || rango.periodo === 'mes' }), conceptosGastoGeneral()])
  // La depreciación no es un pago: queda fuera, como en «Cuánto se va gastando», para
  // que el reporte y la pantalla den la misma cifra.
  const gastos = registrados.filter((g) => !g.concepto.startsWith('DEPRECIACION_'))
  const porCodigo = new Map(conceptos.map((c) => [c.codigo, c]))
  const conceptoDe = (g: GastoPagado) => porCodigo.get(g.concepto)?.nombre ?? g.concepto
  const grupoDe = (g: GastoPagado) => GRUPO[porCodigo.get(g.concepto)?.grupo ?? ''] ?? '—'
  const comprobanteDe = (g: GastoPagado) => (g.comprobante_ruta ? (g.comprobante_nombre ?? 'Adjunto') : 'Sin comprobante')
  const tope = registrados.length >= 5000
  const deAntes = gastos.some((g) => g.fecha_pago === null)
  // Sin día de pago (los registraba Administración por mes): su mes, a la vista.
  const diaDe = (g: GastoPagado) => (g.fecha_pago ? fecha(g.fecha_pago) : `Mes ${periodo(g.periodo)}`)

  const detalle = [
    'Por el día del pago · sin los anulados ni la depreciación, que no es un pago',
    ...(tope ? ['solo los primeros 5000 del periodo: elige uno más corto para verlos todos'] : []),
    ...(deAntes ? ['los registrados por mes, sin día de pago, van con su mes'] : []),
  ]
  const porGrupo = new Map<string, GastoPagado[]>()
  for (const g of gastos) porGrupo.set(grupoDe(g), [...(porGrupo.get(grupoDe(g)) ?? []), g])
  const totales = [
    gastos.length === 1 ? '1 gasto pagado' : `${gastos.length} gastos pagados`,
    `Total: ${sumaPorMoneda(gastos)}`,
    ...[...porGrupo].map(([grupo, filas]) => `${grupo}: ${sumaPorMoneda(filas)}`),
  ]
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const nombre = `MW-GASTOS-DEL-MES-${rango.paraArchivo}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const vacio = 'Ningún gasto pagado en este periodo.'

  if (formato === 'excel') {
    const archivo = await generarReporteExcel({
      titulo: 'REPORTE DE GASTOS DEL MES',
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Gastos del mes',
      vacio,
      columnas: [
        { titulo: 'Día del pago', ancho: 12, tipo: 'fecha' },
        { titulo: 'Mes', ancho: 9 },
        { titulo: 'Concepto', ancho: 30 },
        { titulo: 'Grupo', ancho: 22 },
        { titulo: 'Detalle', ancho: 44 },
        { titulo: 'Moneda', ancho: 9 },
        { titulo: 'Importe', ancho: 16, tipo: 'dinero' },
        { titulo: 'Comprobante', ancho: 30 },
        { titulo: 'Registró', ancho: 26 },
      ],
      filas: gastos.map((g) => [
        g.fecha_pago,
        periodo(g.periodo),
        conceptoDe(g),
        grupoDe(g),
        g.descripcion,
        g.moneda === 'USD' ? 'Dólares' : 'Soles',
        Number(g.monto),
        comprobanteDe(g),
        nombreDe(g.registrador),
      ]),
      totales,
      generadoEn: new Date(),
      generadoPor,
      logo: await logo,
    })
    return new NextResponse(new Uint8Array(archivo), {
      headers: {
        ...cabeceras,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${nombre}.xlsx"`,
      },
    })
  }

  const buffer = await renderToBuffer(
    <DocumentoReporte
      logo={await logo}
      r={{
        titulo: 'REPORTE DE GASTOS DEL MES',
        periodo: rango.etiqueta,
        detalle,
        apaisado: true,
        vacio,
        columnas: [
          { titulo: 'Día del pago', ancho: 62 },
          { titulo: 'Concepto', peso: 1.2, negrita: true },
          { titulo: 'Detalle', peso: 2 },
          { titulo: 'Importe', ancho: 96, derecha: true },
          { titulo: 'Comprobante', peso: 1.2 },
          { titulo: 'Registró', peso: 1 },
        ],
        filas: gastos.map((g) => ({
          celdas: [
            diaDe(g),
            `${conceptoDe(g)}\n${grupoDe(g)}`,
            g.descripcion,
            sinCorte(moneda(Number(g.monto), g.moneda === 'USD' ? 'USD' : 'PEN')),
            comprobanteDe(g),
            nombreDe(g.registrador),
          ],
        })),
        totales: totales.map(sinCorte),
        nota: 'Por el día del pago. Los registra Tesorería con el comprobante de cada pago. La depreciación no es un pago: no entra en este reporte.',
        generado: fechaHora(new Date()),
        generadoPor,
      }}
    />,
  )
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      ...cabeceras,
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${nombre}.pdf"`,
    },
  })
}
