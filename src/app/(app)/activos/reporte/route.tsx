import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { movimientosDeActivosEntre } from '@/lib/datos/activos'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { CONCEPTO_PAGO_ACTIVO, TIPO_ACTIVO, TIPO_POLIZA, nombreDelActivo } from '@/lib/dominio/activos'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { fecha, fechaHora, hoyLima, moneda, puesto } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

type Moneda = 'PEN' | 'USD'
const monedaDe = (m: string | null): Moneda => (m === 'USD' ? 'USD' : 'PEN')

/** En el PDF, «S/ 1,200.00» no se parte entre el símbolo y la cifra. */
const sinCorte = (texto: string) => texto.replace(/(S\/|US\$) /g, '$1 ')

/** «S/ 1,200.00 · US$ 3,500.00»: lo de cada moneda por separado, sin mezclarlas. */
function sumaPorMoneda(partes: { moneda: string | null; monto: number }[]) {
  const total = new Map<Moneda, number>()
  for (const p of partes) total.set(monedaDe(p.moneda), (total.get(monedaDe(p.moneda)) ?? 0) + p.monto)
  if (total.size === 0) return moneda(0)
  return (['PEN', 'USD'] as const).flatMap((m) => (total.has(m) ? [moneda(Math.round((total.get(m) ?? 0) * 100) / 100, m)] : [])).join(' · ')
}

type Activo = { placa: string | null; vin: string | null; descripcion: string; marca: string | null; modelo: string | null }
const nombre = (a: Activo | null) => (a ? nombreDelActivo(a) : '—')

/** Una fila del reporte: un pago, un cobro, una venta, un traspaso, un vencimiento o un alta, con su día. */
type Fila = {
  dia: string
  movimiento: string
  activo: string
  detalle: string
  moneda: Moneda | null
  importe: number | null
  comprobante: string
  registro: string
  orden: number
}

/**
 * Los movimientos de los activos por año, mes, semana (lunes a domingo) o día,
 * en Excel o PDF, con el logo (observaciones de Administración, pedido 21):
 * los pagos y cobros con su comprobante (por el día del pago), las ventas y
 * traspasos (por su fecha), el SOAT y el seguro que vencen en el periodo y las
 * altas (por la fecha de adquisición). Sin lo anulado. Lo baja quien ve la
 * pantalla, con los mismos permisos que la política `ver_activos`.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso(['activos.gestionar', 'activos.pagar', 'activos.ver'])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())

  const logo = leerLogoDocumento()
  const m = await movimientosDeActivosEntre(rango.primerDia, rango.ultimoDia)

  const filas: Fila[] = [
    ...m.pagos.map((g) => ({
      dia: g.fecha,
      movimiento: g.concepto === 'COBRO_DE_VENTA' ? 'Cobro' : `Pago · ${CONCEPTO_PAGO_ACTIVO[g.concepto as keyof typeof CONCEPTO_PAGO_ACTIVO] ?? g.concepto}`,
      activo: nombre(g.activo),
      detalle: [g.poliza ? `${g.poliza.aseguradora}${g.poliza.numero ? ` N° ${g.poliza.numero}` : ''}` : null, g.descripcion].filter(Boolean).join(' · ') || '—',
      moneda: monedaDe(g.moneda),
      importe: g.monto,
      comprobante: g.comprobante_nombre ?? 'Adjunto',
      registro: puesto(g.registro),
      orden: 1,
    })),
    ...m.transferencias.map((t) => ({
      dia: t.fecha,
      movimiento: t.tipo === 'VENTA' ? 'Venta' : 'Traspaso',
      activo: nombre(t.activo),
      detalle: [`A ${t.adquirente}`, t.adquirente_documento, t.notaria ? `Notaría ${t.notaria}` : null].filter(Boolean).join(' · '),
      moneda: t.monto === null ? null : monedaDe(t.moneda),
      importe: t.monto,
      comprobante: '—',
      registro: puesto(t.registro),
      orden: 2,
    })),
    ...m.vencen.map((v) => ({
      dia: v.vigente_hasta,
      movimiento: `Vence ${TIPO_POLIZA[v.tipo as keyof typeof TIPO_POLIZA] ?? v.tipo}`,
      activo: nombre(v.activo),
      detalle: `${v.aseguradora}${v.numero ? ` N° ${v.numero}` : ''} · desde ${fecha(v.vigente_desde)}`,
      // Lo que vence no es un pago: su prima va en el detalle, no suma en el total.
      moneda: null,
      importe: null,
      comprobante: '—',
      registro: puesto(v.registro),
      orden: 3,
    })),
    ...m.altas.map((a) => ({
      dia: a.dia,
      movimiento: 'Alta',
      activo: nombre(a),
      detalle: TIPO_ACTIVO[a.tipo as keyof typeof TIPO_ACTIVO] ?? a.tipo,
      moneda: a.valor_adquisicion === null ? null : monedaDe(a.moneda),
      importe: a.valor_adquisicion,
      comprobante: '—',
      registro: puesto(a.creador),
      orden: 4,
    })),
  ].sort((x, y) => x.dia.localeCompare(y.dia) || x.orden - y.orden)

  const pagos = m.pagos.filter((g) => g.concepto !== 'COBRO_DE_VENTA')
  const cobros = m.pagos.filter((g) => g.concepto === 'COBRO_DE_VENTA')
  const tope = [m.pagos, m.vencen, m.transferencias, m.altas].some((l) => l.length >= 5000)
  const detalle = [
    'Pagos y cobros por el día del pago · ventas y traspasos por su fecha · vencimientos de SOAT y seguro · altas por la fecha de adquisición (o la de registro, si no la tiene) · vencimientos solo de los activos en uso · sin lo anulado',
    ...(tope ? ['solo los primeros 5000 de cada clase: elige un periodo más corto para verlos todos'] : []),
  ]
  const totales = [
    `Pagado: ${sumaPorMoneda(pagos)} (${pagos.length === 1 ? '1 pago' : `${pagos.length} pagos`})`,
    ...(cobros.length > 0 ? [`Cobrado por ventas: ${sumaPorMoneda(cobros)}`] : []),
    ...(m.transferencias.length > 0 ? [`Ventas y traspasos: ${m.transferencias.length}`] : []),
    ...(m.vencen.length > 0 ? [`SOAT y seguro que vencen: ${m.vencen.length}`] : []),
    ...(m.altas.length > 0 ? [`Altas: ${m.altas.length}`] : []),
  ]
  const generadoPor = puesto(perfil)
  const archivo = `MW-CONTROL-DE-ACTIVOS-${rango.paraArchivo}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const vacio = 'Ningún movimiento de activos en este periodo.'

  if (formato === 'excel') {
    const contenido = await generarReporteExcel({
      titulo: 'REPORTE DE CONTROL DE ACTIVOS',
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Activos',
      vacio,
      columnas: [
        { titulo: 'Día', ancho: 12, tipo: 'fecha' },
        { titulo: 'Movimiento', ancho: 20 },
        { titulo: 'Activo', ancho: 34 },
        { titulo: 'Detalle', ancho: 44 },
        { titulo: 'Moneda', ancho: 9 },
        { titulo: 'Importe', ancho: 16, tipo: 'dinero' },
        { titulo: 'Comprobante', ancho: 30 },
        { titulo: 'Registró', ancho: 24 },
      ],
      filas: filas.map((f) => [
        f.dia || null,
        f.movimiento,
        f.activo,
        f.detalle,
        f.moneda === null ? '' : f.moneda === 'USD' ? 'Dólares' : 'Soles',
        f.importe,
        f.comprobante,
        f.registro,
      ]),
      totales,
      generadoEn: new Date(),
      generadoPor,
      logo: await logo,
    })
    return new NextResponse(new Uint8Array(contenido), {
      headers: {
        ...cabeceras,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${archivo}.xlsx"`,
      },
    })
  }

  const buffer = await renderToBuffer(
    <DocumentoReporte
      logo={await logo}
      r={{
        titulo: 'REPORTE DE CONTROL DE ACTIVOS',
        periodo: rango.etiqueta,
        detalle,
        apaisado: true,
        vacio,
        columnas: [
          { titulo: 'Día', ancho: 62 },
          { titulo: 'Movimiento', peso: 0.9, negrita: true },
          { titulo: 'Activo', peso: 1.3 },
          { titulo: 'Detalle', peso: 1.8 },
          { titulo: 'Importe', ancho: 96, derecha: true },
          { titulo: 'Comprobante', peso: 1.1 },
          { titulo: 'Registró', peso: 0.9 },
        ],
        filas: filas.map((f) => ({
          celdas: [
            f.dia ? fecha(f.dia) : '—',
            f.movimiento,
            f.activo,
            f.detalle,
            f.importe === null || f.moneda === null ? '—' : sinCorte(moneda(f.importe, f.moneda)),
            f.comprobante,
            f.registro,
          ],
        })),
        totales: totales.map(sinCorte),
        nota: 'Los pagos y cobros los registra Tesorería con su comprobante; los activos, su SOAT y su seguro, y las ventas y traspasos, Administración.',
        generado: fechaHora(new Date()),
        generadoPor,
      }}
    />,
  )
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      ...cabeceras,
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${archivo}.pdf"`,
    },
  })
}
