import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { comoEstado, comoPrioridad } from '@/lib/datos/ordenes'
import { ordenesDelPeriodo, type OrdenDelReporte } from '@/lib/datos/reporte-ordenes'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { soloVeLaOrdenEnPapel, trabajaPorCodigo } from '@/lib/dominio/acceso-orden'
import { ESTADO_OT, PRIORIDAD, TIPO_TRABAJO, definir, estadoDeOrden } from '@/lib/dominio/estados'
import { veLoComercialDeLaOt } from '@/lib/dominio/lo-comercial-de-la-ot'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { nombreDeUnidadOCodigo } from '@/lib/dominio/unidades'
import { fecha, fechaHora, hoyLima, moneda, porcentaje } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

type Moneda = 'PEN' | 'USD'

/** En el PDF, «S/ 1,200.00» no se parte entre el símbolo y la cifra. */
const sinCorte = (texto: string) => texto.replace(/(S\/|US\$) /g, '$1 ')

/** «S/ 1,200.00 · US$ 3,500.00»: lo de cada moneda por separado, sin mezclarlas. */
function sumaPorMoneda(partes: { moneda: Moneda; monto: number }[]) {
  const total = new Map<Moneda, number>()
  for (const p of partes) total.set(p.moneda, (total.get(p.moneda) ?? 0) + p.monto)
  return (['PEN', 'USD'] as const).flatMap((m) => (total.has(m) ? [moneda(Math.round((total.get(m) ?? 0) * 100) / 100, m)] : [])).join(' · ')
}

// Lo que el RLS le tapa a quien baja el reporte (Tesorería no lee clientes ni
// unidades) se dice reservado: «—» o «Unidad sin placa»
// serían falsos en un archivo que se manda (segunda auditoría de la entrega 2).
const unidadDe = (o: OrdenDelReporte) => {
  if (!o.unidad_id) return 'Sin unidad'
  if (!o.placa && !o.codigo_interno && !o.numero_chasis && !o.marca && !o.modelo) return 'Reservado'
  return nombreDeUnidadOCodigo({ placa: o.placa, codigo_interno: o.codigo_interno, numero_chasis: o.numero_chasis, marca: o.marca, modelo: o.modelo }, o.codigo_interno)
}
/** En el PDF el código va en su columna: la unidad sin placa no lo repite
 *  (un código o un chasis de 17 letras no se parte y pisaba la columna vecina). */
const unidadEnPdf = (o: OrdenDelReporte) => {
  const u = unidadDe(o)
  return o.unidad_id && u !== 'Reservado' && !o.placa ? 'Sin placa' : u
}
/** El código de la unidad o, si el RLS la tapa, el que lleva el avance de la OT. */
const codigoDe = (o: OrdenDelReporte) => o.codigo_interno ?? o.avance_del_codigo

/**
 * El reporte de las OT registradas por año, mes, semana o día, en Excel o PDF,
 * con el logo (observaciones de Administración, pedido 7, 2026-12-10). Lo baja
 * quien ve la lista de OT, con el mismo filtro de estado y la misma búsqueda; la
 * venta de la cotización, solo quien la ve en la OT (`veLoComercialDeLaOt`).
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso('ordenes.listar')
  if (trabajaPorCodigo(perfil) || soloVeLaOrdenEnPapel(perfil)) {
    return NextResponse.json({ error: 'Tu puesto no baja el reporte de órdenes de trabajo.' }, { status: 403 })
  }
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())
  const estado = comoEstado(p.get('estado'))
  const prioridad = comoPrioridad(p.get('prioridad'))
  const atrasadas = p.get('atrasadas') === '1'
  const busqueda = (p.get('q') ?? '').trim().slice(0, 100)
  const comercial = veLoComercialDeLaOt(perfil)

  const logo = leerLogoDocumento()
  const { filas: ordenes, tope } = await ordenesDelPeriodo(rango.primerDia, rango.ultimoDia, { estado, prioridad, atrasadas, busqueda }, comercial)

  const etiquetaDelEstado = estado === 'ABIERTAS' ? 'En taller' : estado ? definir(ESTADO_OT, estado).etiqueta : 'Todas, sin anuladas'
  const detalle = [
    `Registradas en el periodo · estado «${etiquetaDelEstado}»`,
    ...(prioridad ? [`prioridad «${definir(PRIORIDAD, prioridad).etiqueta}»`] : []),
    ...(atrasadas ? ['solo las que van con atraso'] : []),
    ...(busqueda ? [`búsqueda «${busqueda}»`] : []),
    ...(tope ? ['solo las primeras 2000 del periodo: elige uno más corto para verlas todas'] : []),
  ]
  // Por estado, en el orden en que avanza la OT.
  const porEstado = new Map<string, number>()
  for (const o of ordenes) {
    const e = estadoDeOrden(o.estado, o.abierta_en_taller).etiqueta
    porEstado.set(e, (porEstado.get(e) ?? 0) + 1)
  }
  const conAtraso = ordenes.filter((o) => (o.dias_atraso ?? 0) > 0).length
  // Cada cotización suma una vez, aunque la compartan varias OT; las de OT
  // anuladas no suman.
  const yaSumadas = new Set<string>()
  const totalVenta = comercial
    ? sumaPorMoneda(ordenes.flatMap((o) => {
        if (!o.venta || o.venta.monto === null || o.estado === 'ANULADA' || yaSumadas.has(o.venta.cotizacion)) return []
        yaSumadas.add(o.venta.cotizacion)
        return [{ moneda: o.venta.moneda, monto: o.venta.monto }]
      }))
    : ''
  const totales = [
    ordenes.length === 1 ? '1 orden de trabajo' : `${ordenes.length} órdenes de trabajo`,
    ...(porEstado.size > 0 ? [[...porEstado].map(([e, n]) => `${e}: ${n}`).join(' · ')] : []),
    ...(conAtraso > 0 ? [`Con atraso: ${conAtraso}`] : []),
    ...(totalVenta ? [`Venta de sus cotizaciones, cada una una vez: ${totalVenta}`] : []),
  ]
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const nombre = `MW-OT-${rango.paraArchivo}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const vacio = 'Ninguna orden de trabajo registrada en este periodo con ese filtro.'
  const estadoDe = (o: OrdenDelReporte) => estadoDeOrden(o.estado, o.abierta_en_taller).etiqueta
  const tipoDe = (o: OrdenDelReporte) => o.tipo_carroceria ?? definir(TIPO_TRABAJO, o.tipo_trabajo).etiqueta
  // Razón social y número de OT en mayúsculas, como en los documentos de la empresa.
  const clienteDe = (o: OrdenDelReporte) => (o.cliente ? o.cliente.toUpperCase() : o.cliente_id ? 'Reservado' : '—')

  if (formato === 'excel') {
    const archivo = await generarReporteExcel({
      titulo: 'REPORTE DE ÓRDENES DE TRABAJO',
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Órdenes de trabajo',
      vacio,
      columnas: [
        { titulo: 'N.º OT', ancho: 13 },
        { titulo: 'Registrada', ancho: 12, tipo: 'fecha' },
        { titulo: 'Cliente', ancho: 36 },
        { titulo: 'Unidad', ancho: 24 },
        { titulo: 'Código interno', ancho: 22 },
        { titulo: 'Carrocería o trabajo', ancho: 26 },
        { titulo: 'Estado', ancho: 16 },
        { titulo: 'Entrega comprometida', ancho: 14, tipo: 'fecha' },
        { titulo: 'Avance %', ancho: 10, tipo: 'numero' },
        { titulo: 'Días de atraso', ancho: 10, tipo: 'entero' },
        ...(comercial
          ? [
              { titulo: 'Cotización', ancho: 14 },
              { titulo: 'Moneda', ancho: 9 },
              { titulo: 'Venta de la cotización', ancho: 16, tipo: 'dinero' as const },
              { titulo: 'Unidades de la cotización', ancho: 12, tipo: 'entero' as const },
            ]
          : []),
        { titulo: 'Trabajo', ancho: 44 },
      ],
      filas: ordenes.map((o) => [
        o.numero,
        o.fecha_registro,
        clienteDe(o),
        unidadDe(o),
        codigoDe(o),
        tipoDe(o),
        estadoDe(o),
        o.fecha_entrega_comprometida,
        o.avance_porcentaje === null ? null : Number(o.avance_porcentaje),
        (o.dias_atraso ?? 0) > 0 ? o.dias_atraso : null,
        ...(comercial
          ? [o.venta?.numero ?? null, o.venta && o.venta.monto !== null ? o.venta.moneda : null, o.venta?.monto ?? null, o.venta && o.venta.monto !== null ? o.venta.unidades : null]
          : []),
        o.descripcion,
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
        titulo: 'REPORTE DE ÓRDENES DE TRABAJO',
        periodo: rango.etiqueta,
        detalle,
        apaisado: true,
        vacio,
        columnas: [
          { titulo: 'N.º OT', ancho: 58, negrita: true },
          { titulo: 'Registrada', ancho: 58 },
          { titulo: 'Cliente', peso: 2 },
          { titulo: 'Unidad', peso: 1 },
          // Un código como «VPP_CM_N3_10_26/41» no se parte: va con su ancho.
          { titulo: 'Código interno', ancho: 104 },
          { titulo: 'Carrocería o trabajo', peso: 1.2 },
          { titulo: 'Estado', ancho: 78 },
          { titulo: 'Entrega', ancho: 58 },
          { titulo: 'Avance', ancho: 44, derecha: true },
          ...(comercial ? [{ titulo: 'Venta de la cotización', ancho: 100, derecha: true }] : []),
        ],
        filas: ordenes.map((o) => ({
          celdas: [
            o.numero ?? '—',
            fecha(o.fecha_registro),
            clienteDe(o),
            unidadEnPdf(o),
            codigoDe(o) ?? '—',
            tipoDe(o),
            `${estadoDe(o)}${(o.dias_atraso ?? 0) > 0 ? ` · ${o.dias_atraso} d de atraso` : ''}`,
            fecha(o.fecha_entrega_comprometida),
            porcentaje(o.avance_porcentaje),
            ...(comercial
              ? [
                  [
                    o.venta && o.venta.monto !== null ? sinCorte(moneda(o.venta.monto, o.venta.moneda)) + (o.venta.unidades > 1 ? ` · ${o.venta.unidades} u.` : '') : '—',
                    ...(o.venta?.numero ? [`Cot. ${o.venta.numero}`] : []),
                  ].join('\n'),
                ]
              : []),
          ],
        })),
        totales: totales.map(sinCorte),
        nota: comercial
          ? 'Por fecha de registro. La venta es la de la cotización aprobada; una cotización de varias unidades la comparten sus OT, y en el total suma una vez.'
          : 'Por fecha de registro.',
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
