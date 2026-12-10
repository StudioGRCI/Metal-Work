import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { cotizacionesDelPeriodo, situacionDeCotizaciones, type SituacionDeCotizacion } from '@/lib/datos/cotizaciones-pdf'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import {
  COBRO_DE_COTIZACION,
  describirProduccion,
  enFiltro,
  ETIQUETA_DEL_FILTRO,
  estaArchivada,
  leerFiltro,
  PERMISOS_DEL_COBRO,
} from '@/lib/dominio/cotizacion-filtros'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { diaLima, fecha, fechaHora, hoyLima, moneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

const ESTADO: Record<string, string> = {
  POR_REVISAR: 'Por revisar',
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
  ANULADA: 'Anulada',
}

type Moneda = 'PEN' | 'USD'
const comoMoneda = (m: string | null): Moneda => (m === 'USD' ? 'USD' : 'PEN')

/** En el PDF, «S/ 1,200.00» no se parte entre el símbolo y la cifra. */
const sinCorte = (texto: string) => texto.replace(/(S\/|US\$) /g, '$1\u00a0')

/** «S/ 1,200.00 · US$ 3,500.00»: lo de cada moneda por separado, sin mezclarlas. */
function sumaPorMoneda(partes: { moneda: Moneda; monto: number }[]) {
  const total = new Map<Moneda, number>()
  for (const p of partes) total.set(p.moneda, (total.get(p.moneda) ?? 0) + p.monto)
  return (['PEN', 'USD'] as const).flatMap((m) => (total.has(m) ? [moneda(Math.round((total.get(m) ?? 0) * 100) / 100, m)] : [])).join(' · ')
}

/**
 * El reporte de cotizaciones por periodo, en Excel o PDF, con el logo
 * (observaciones de Administración, entrega 1, 2026-12-10): las registradas en
 * el año, el mes, la semana o el día elegidos, con el mismo filtro y la misma
 * búsqueda que la lista. Lo baja quien ve la lista, con los mismos permisos; las
 * columnas de facturas y cobros, a quien la base le da sus montos
 * (`situacion_de_cotizaciones`, los mismos permisos), aunque en el periodo no
 * haya ninguna factura.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso(['cotizaciones.ver_pdf_comercial', 'cotizaciones.ver_aprobadas', 'tesoreria.ver_documentos'])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const hoy = hoyLima()
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoy)
  const filtro = leerFiltro(p.get('estado'))
  const busqueda = (p.get('q') ?? '').trim().slice(0, 100)
  const palabras = palabrasDeBusqueda(busqueda)
  const soloMias = puede(perfil, 'cotizaciones.crear') && p.get('de') === 'mias'

  const logo = leerLogoDocumento()
  const { filas, tope } = await cotizacionesDelPeriodo(rango.desde, rango.hasta)
  const situacion = await situacionDeCotizaciones(filas.flatMap((c) => (c.id ? [c.id] : [])))
  const sitDe = (c: { id: string | null }): SituacionDeCotizacion | null => (c.id && situacion.get(c.id)) || null

  const mes = hoy.slice(0, 7)
  const cotizaciones = filas.filter(
    (c) =>
      enFiltro(c, filtro, mes, sitDe(c)) &&
      coincide(palabras, [c.numero, c.cliente, c.carroceria, c.codigo_interno, ...c.ordenes.map((o) => o.codigo_interno)]) &&
      (!soloMias || c.registrado_por === perfil.id),
  )
  // Los montos de facturas y cobros, a quien la base se los da: decidido por el
  // permiso y no por los datos, para que las columnas no desaparezcan en un
  // periodo sin facturas.
  const conMontos = puede(perfil, PERMISOS_DEL_COBRO)

  const detalle = [
    `Registradas en el periodo · filtro «${ETIQUETA_DEL_FILTRO[filtro ?? 'VIGENTES']}»`,
    ...(palabras.length > 0 ? [`búsqueda «${busqueda}»`] : []),
    ...(soloMias ? ['solo las que subió quien lo descarga'] : []),
    ...(tope ? ['solo las primeras 2000 del periodo: elige uno más corto para verlas todas'] : []),
  ]
  const vigentes = cotizaciones.filter((c) => c.estado !== 'ANULADA' && !estaArchivada(c))
  const totalVenta = sumaPorMoneda(vigentes.flatMap((c) => (c.monto_venta != null ? [{ moneda: comoMoneda(c.moneda), monto: Number(c.monto_venta) }] : [])))
  const porCobrar = conMontos
    ? sumaPorMoneda(cotizaciones.flatMap((c) => {
        const s = sitDe(c)
        return s && s.moneda && s.porCobrar ? [{ moneda: s.moneda, monto: s.porCobrar }] : []
      }))
    : ''
  const unidadesEnProduccion = cotizaciones.reduce((suma, c) => suma + (sitDe(c)?.enProduccion ?? 0), 0)
  const totales = [
    cotizaciones.length === 1 ? '1 cotización' : `${cotizaciones.length} cotizaciones`,
    `Unidades en producción: ${unidadesEnProduccion}`,
    ...(totalVenta ? [`Total de venta, sin anuladas ni archivadas: ${totalVenta}`] : []),
    ...(porCobrar ? [`Por cobrar: ${porCobrar}`] : []),
  ]
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const estadoDe = (c: (typeof cotizaciones)[number]) => `${ESTADO[c.estado ?? ''] ?? c.estado ?? '—'}${estaArchivada(c) ? ' · archivada' : ''}`
  const otsDe = (c: (typeof cotizaciones)[number]) =>
    c.ordenes.map((o) => `${o.codigo_interno ?? 'sin código'}${o.numero ? ` · OT ${o.numero}` : ''}`).join(', ')
  const cobroDe = (s: SituacionDeCotizacion | null) => (s?.estadoCobro ? COBRO_DE_COTIZACION[s.estadoCobro].etiqueta : '')
  const nombre = `MW-COTIZACIONES-${rango.paraArchivo}`
  const cabeceras = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  }

  if (formato === 'excel') {
    const archivo = await generarReporteExcel({
      titulo: 'REPORTE DE COTIZACIONES',
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Cotizaciones',
      vacio: 'Ninguna cotización en este periodo con ese filtro.',
      columnas: [
        { titulo: 'N.º', ancho: 14 },
        { titulo: 'Registrada', ancho: 17, tipo: 'fecha' },
        { titulo: 'Cliente', ancho: 36 },
        { titulo: 'Carrocería', ancho: 26 },
        { titulo: 'Unidades', ancho: 10, tipo: 'entero' },
        { titulo: 'Estado', ancho: 20 },
        { titulo: 'Vendedor', ancho: 22 },
        { titulo: 'Aprobada el', ancho: 14, tipo: 'fecha' },
        { titulo: 'Moneda', ancho: 9 },
        { titulo: 'Total de venta', ancho: 15, tipo: 'dinero' },
        { titulo: 'Códigos y OT', ancho: 34 },
        { titulo: 'En producción', ancho: 12, tipo: 'entero' },
        { titulo: 'Entregadas', ancho: 12, tipo: 'entero' },
        ...(conMontos
          ? [
              { titulo: 'Cobro', ancho: 14 },
              { titulo: 'Moneda facturada', ancho: 11 },
              { titulo: 'Facturado', ancho: 14, tipo: 'dinero' as const },
              { titulo: 'Cobrado', ancho: 14, tipo: 'dinero' as const },
              { titulo: 'Por cobrar', ancho: 14, tipo: 'dinero' as const },
            ]
          : []),
        { titulo: 'Archivada: por quién y por qué', ancho: 40 },
      ],
      filas: cotizaciones.map((c) => {
        const s = sitDe(c)
        return [
          c.numero,
          c.creado_en,
          c.cliente ?? 'Cliente reservado',
          c.carroceria,
          c.cantidad_unidades ?? 1,
          estadoDe(c),
          c.registrado_por_nombre,
          c.estado === 'APROBADA' && c.revisado_en ? diaLima(c.revisado_en) : null,
          c.monto_venta != null ? comoMoneda(c.moneda) : null,
          c.monto_venta != null ? Number(c.monto_venta) : null,
          otsDe(c) || null,
          s ? s.enProduccion : null,
          s ? s.entregadas : null,
          ...(conMontos ? [cobroDe(s) || null, s?.moneda ?? null, s?.facturado ?? null, s?.cobrado ?? null, s?.porCobrar ?? null] : []),
          estaArchivada(c) ? `${c.archivada_por_nombre ?? ''}${c.archivada_en ? ` el ${fecha(c.archivada_en)}` : ''}: ${c.motivo_archivo ?? ''}` : null,
        ]
      }),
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
        titulo: 'REPORTE DE COTIZACIONES',
        periodo: rango.etiqueta,
        detalle,
        apaisado: true,
        vacio: 'Ninguna cotización en este periodo con ese filtro.',
        columnas: [
          { titulo: 'N.º', ancho: 92, negrita: true },
          { titulo: 'Cliente', peso: 2 },
          { titulo: 'Carrocería', peso: 1.3 },
          { titulo: 'Estado', ancho: 72 },
          { titulo: 'Total de venta', ancho: 82, derecha: true },
          { titulo: 'Códigos y OT', peso: 1.5 },
          { titulo: 'Producción', ancho: 92 },
          ...(conMontos ? [{ titulo: 'Cobro', ancho: 96 }] : []),
        ],
        filas: cotizaciones.map((c) => {
          const s = sitDe(c)
          const unidades = c.cantidad_unidades ?? 1
          return {
            celdas: [
              c.numero ?? '—',
              c.cliente ?? 'Cliente reservado',
              `${c.carroceria ?? '—'}${unidades > 1 ? ` · ${unidades} unidades` : ''}`,
              estadoDe(c),
              c.monto_venta != null ? sinCorte(moneda(Number(c.monto_venta), comoMoneda(c.moneda))) : '—',
              otsDe(c),
              describirProduccion(s) ?? '',
              ...(conMontos
                ? [s ? `${cobroDe(s)}${s.estadoCobro === 'POR_COBRAR' && s.porCobrar !== null && s.moneda ? ` · falta ${sinCorte(moneda(s.porCobrar, s.moneda))}` : ''}` : '']
                : []),
            ],
            detalle: [
              fecha(c.creado_en),
              c.registrado_por_nombre ?? '',
              ...(estaArchivada(c) && c.motivo_archivo ? [`Archivada: ${c.motivo_archivo}`] : []),
            ].filter(Boolean),
          }
        }),
        totales: totales.map(sinCorte),
        nota: conMontos
          ? 'Por fecha de registro. «Producción» cuenta las OT aprobadas que no salieron del taller; «Cobro», las facturas de Contabilidad y los cobros de Tesorería contra el total de la venta: lo que falta suma lo que falta facturar.'
          : 'Por fecha de registro. «Producción» cuenta las OT aprobadas que no salieron del taller.',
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
