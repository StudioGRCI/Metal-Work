import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { personasConRxh, recibosRxh } from '@/lib/datos/rxh-personal'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { EN_QUE_VA_EL_RXH, FRECUENCIA_RXH, enQueVaElRxh } from '@/lib/dominio/rxh-personal'
import { fecha, fechaHora, hoyLima, moneda, puesto } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

/** En el PDF, «S/ 1,200.00» no se parte entre el símbolo y la cifra. */
const sinCorte = (texto: string) => texto.replace(/S\/ /g, 'S/\u00a0')
const redondear = (n: number) => Math.round(n * 100) / 100

/**
 * Los recibos por honorarios del personal por año, mes, semana (lunes a
 * domingo) o día, en Excel o PDF, con el logo (observaciones de
 * Administración, pedido 14). Cada recibo con la persona, su RUC, el periodo
 * que paga, su monto fijo, el bruto, la retención, el neto, en qué va y su
 * pago; al final, lo de cada persona. Cuenta por la fecha de emisión. Sin los
 * anulados. Lo baja quien ve la lista (RR. HH., Gerencia y Contabilidad), y sale lo que la
 * base le deja ver.
 */
export async function GET(request: NextRequest) {
  // También Administración, que lo pidió (`rrhh.ver_rxh`), como las políticas de la base.
  // Y Contabilidad, que carga el que falta y declara la retención (migración 20261227700000).
  const perfil = await exigirPermiso(['rrhh.personal', 'rrhh.aprobar_rxh', 'rrhh.ver_rxh', 'contabilidad.cargar_rxh'])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())
  const logo = leerLogoDocumento()
  // El cargo: Contabilidad no lee la ficha del personal, y le llega por la lista de quienes emiten.
  const cargos = new Map((await personasConRxh()).map((x) => [x.trabajador_id, x.cargo]))
  const cargoDe = (r: { trabajador_id: string; persona: { cargo: string | null } }) => r.persona.cargo ?? cargos.get(r.trabajador_id) ?? ''
  const recibos = (await recibosRxh({ desde: rango.primerDia, hasta: rango.ultimoDia, sinEnlaces: true }))
    .filter((r) => !r.anulado_en)
    .sort((a, b) => a.fecha_emision.localeCompare(b.fecha_emision) || a.numero.localeCompare(b.numero))

  const filas = recibos.map((r) => {
    const enQueVa = enQueVaElRxh({ ...r, pagado: r.pago !== null })
    return { r, nombre: r.nombre, estado: enQueVa === 'PAGADO' && r.pago ? `Pagado el ${fecha(r.pago.fecha_pago)}` : EN_QUE_VA_EL_RXH[enQueVa].etiqueta }
  })

  const porPersona = new Map<string, { nombre: string; recibos: number; bruto: number; neto: number; pagado: number }>()
  for (const { r, nombre } of filas) {
    const x = porPersona.get(r.trabajador_id) ?? { nombre, recibos: 0, bruto: 0, neto: 0, pagado: 0 }
    x.recibos += 1
    x.bruto += r.monto_bruto
    x.neto += r.monto_neto
    if (r.pago) x.pagado += r.pago.monto
    porPersona.set(r.trabajador_id, x)
  }
  const suma = (f: (x: (typeof filas)[number]) => number) => redondear(filas.reduce((n, x) => n + f(x), 0))
  const totales = [
    `${filas.length} ${filas.length === 1 ? 'recibo' : 'recibos'} de ${porPersona.size} ${porPersona.size === 1 ? 'persona' : 'personas'}`,
    `Bruto: ${moneda(suma((x) => x.r.monto_bruto))} · retenido: ${moneda(suma((x) => x.r.retencion_monto))} · neto: ${moneda(suma((x) => x.r.monto_neto))}`,
    `Pagado por Tesorería: ${moneda(suma((x) => x.r.pago?.monto ?? 0))}`,
    ...[...porPersona.values()]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .map((x) => `${x.nombre}: ${x.recibos} ${x.recibos === 1 ? 'recibo' : 'recibos'}, ${moneda(redondear(x.bruto))} en bruto, ${moneda(redondear(x.pagado))} pagado`),
  ]
  const detalle = ['Cada recibo cuenta por su fecha de emisión · sin los anulados']
  const generadoPor = puesto(perfil)
  const archivo = `MW-RECIBOS-POR-HONORARIOS-DEL-PERSONAL-${rango.paraArchivo}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const vacio = 'Ningún recibo por honorarios del personal en este periodo.'
  const titulo = 'REPORTE DE RECIBOS POR HONORARIOS DEL PERSONAL'

  if (formato === 'excel') {
    const contenido = await generarReporteExcel({
      titulo,
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Recibos',
      vacio,
      columnas: [
        { titulo: 'Emisión', ancho: 12, tipo: 'fecha' },
        { titulo: 'Recibo', ancho: 13 },
        { titulo: 'Persona', ancho: 34 },
        { titulo: 'RUC', ancho: 14 },
        { titulo: 'Cargo', ancho: 22 },
        { titulo: 'Periodo desde', ancho: 12, tipo: 'fecha' },
        { titulo: 'Hasta', ancho: 12, tipo: 'fecha' },
        { titulo: 'Concepto', ancho: 30 },
        { titulo: 'Monto fijo', ancho: 13, tipo: 'dinero' },
        { titulo: 'Bruto', ancho: 13, tipo: 'dinero' },
        { titulo: 'Retención', ancho: 12, tipo: 'dinero' },
        { titulo: 'Neto', ancho: 13, tipo: 'dinero' },
        { titulo: 'En qué va', ancho: 22 },
        { titulo: 'Pagado', ancho: 13, tipo: 'dinero' },
        { titulo: 'Operación', ancho: 14 },
        { titulo: 'Observación de Gerencia', ancho: 40 },
        { titulo: 'Respuesta a Gerencia', ancho: 40 },
      ],
      filas: filas.map(({ r, nombre, estado }) => [
        r.fecha_emision,
        r.numero,
        nombre,
        r.ruc,
        cargoDe(r),
        r.periodo_desde,
        r.periodo_hasta,
        r.concepto ?? '',
        r.monto_fijo,
        r.monto_bruto,
        r.retencion_monto,
        r.monto_neto,
        estado,
        r.pago?.monto ?? 0,
        r.pago?.operacion ?? '',
        r.observacion ?? '',
        r.respuesta ?? '',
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
        titulo,
        periodo: rango.etiqueta,
        detalle,
        apaisado: true,
        detalleALoAncho: true,
        vacio,
        columnas: [
          { titulo: 'Emisión', ancho: 58 },
          { titulo: 'Recibo', ancho: 66, negrita: true },
          { titulo: 'Persona', peso: 1.5 },
          { titulo: 'Periodo', ancho: 110 },
          { titulo: 'Monto fijo', ancho: 76, derecha: true },
          { titulo: 'Bruto', ancho: 76, derecha: true },
          { titulo: 'Neto', ancho: 76, derecha: true },
          { titulo: 'En qué va', peso: 1 },
        ],
        filas: filas.map(({ r, nombre, estado }) => ({
          celdas: [
            fecha(r.fecha_emision),
            r.numero,
            `${nombre}\nRUC ${r.ruc}${cargoDe(r) ? ` · ${cargoDe(r)}` : ''}`,
            `${fecha(r.periodo_desde)} al\n${fecha(r.periodo_hasta)}`,
            sinCorte(moneda(r.monto_fijo)),
            sinCorte(moneda(r.monto_bruto)),
            sinCorte(moneda(r.monto_neto)),
            estado,
          ],
          // Con lo que se le contestó: sola, la observación parecía pendiente en un recibo ya pagado.
          detalle: r.observacion
            ? [`Gerencia observó: ${r.observacion}`, ...(r.respuesta ? [`Respuesta a Gerencia: ${r.respuesta}`] : [])]
            : undefined,
        })),
        totales: totales.map(sinCorte),
        nota: `Los recibos los carga Recursos Humanos, o Contabilidad el que falta (${Object.values(FRECUENCIA_RXH).join(', ').toLowerCase()}, con el monto fijo de cada persona), los aprueba Gerencia y los paga Tesorería.`,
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
