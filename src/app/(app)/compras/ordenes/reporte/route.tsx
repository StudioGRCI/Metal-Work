import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { loQueNoLlego } from '@/lib/datos/compras-incompletas'
import { cargarOrdenesCompra, preciosAnterioresDeCompras, type OrdenCompraListada, type PrecioAnterior } from '@/lib/datos/logistica'
import { plazosDeCompras } from '@/lib/datos/plazos-compras'
import { recorridoDeOrdenesCompra } from '@/lib/datos/recorrido'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte, type ReportePdf } from '@/lib/documentos/reporte-tabla'
import { generarReporteWord } from '@/lib/documentos/word-reporte'
import { compraEnFiltros, esCompraDeOficina, filtrosEnPalabras, leerFiltrosDeCompras, TOPE_DE_LA_LISTA_DE_OC } from '@/lib/dominio/filtros-de-compras'
import { filtroDeOrdenes, filtroDeOrdenesEnPalabras, ordenDeCompraParaFiltrar, pasaElFiltro, type FiltroDeOrdenes } from '@/lib/dominio/filtros-de-ordenes'
import { cierreDeLaCompra, sigueObservada, situacionCompra, validacionDeHoy } from '@/lib/dominio/logistica'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { condicionDePago } from '@/lib/dominio/proveedores'
import { resumenDePrecios, resumenEnPalabras } from '@/lib/dominio/variacion-de-precio'
import { diaLima, fecha, fechaHora, hoyLima, moneda } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

const TITULO = {
  oficina: { titulo: 'REPORTE DE ÓRDENES DE COMPRA DE OFICINA', archivo: 'OC-OFICINA', hoja: 'OC de oficina' },
  planta: { titulo: 'REPORTE DE ÓRDENES DE COMPRA DE PLANTA', archivo: 'OC-PLANTA', hoja: 'OC de planta' },
  todas: { titulo: 'REPORTE DE ÓRDENES DE COMPRA', archivo: 'OC', hoja: 'Órdenes de compra' },
} as const

const TIPOS = {
  excel: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
  pdf: { tipo: 'application/pdf', extension: 'pdf' },
  word: { tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: 'docx' },
} as const

function divisa(codigo: string) {
  return codigo === 'USD' ? 'USD' : 'PEN'
}

function paraQuien(c: OrdenCompraListada) {
  if (c.area) return `Oficina de ${c.area}`
  if (esCompraDeOficina(c)) return 'Oficina'
  return c.codigo_interno ?? (c.codigos.length ? c.codigos.join(', ') : 'Almacén')
}

/**
 * El reporte de órdenes de compra por periodo, en Excel, PDF o Word, con el
 * logo (pedido 27 de Administración, entrega 3): con los mismos filtros de la
 * lista (oficina o planta, la búsqueda, crédito o contado, quién la tiene o
 * qué le falta), y el precio de cada OC frente a las compras de antes (pedido
 * 28). Lo baja quien ve la lista, y qué OC salen lo decide la base, como en la
 * lista.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso(['compras.crear', 'compras.ver'])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf' && formato !== 'word') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel, PDF o Word.' }, { status: 400 })
  }
  const filtros = leerFiltrosDeCompras((clave) => p.get(clave))
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())
  const apartado = TITULO[filtros.de ?? 'todas']

  const logo = leerLogoDocumento()
  const leidas = await cargarOrdenesCompra()
  const tope = leidas.length >= TOPE_DE_LA_LISTA_DE_OC
  const delPeriodo = leidas
    .filter((c) => {
      const dia = diaLima(c.creado_en)
      // Las fechas de la búsqueda, si las hay, recortan el periodo elegido.
      return dia >= rango.primerDia && dia <= rango.ultimoDia && compraEnFiltros(c, filtros)
    })
    .sort((a, b) => a.creado_en.localeCompare(b.creado_en))
  // El filtro «ver» de la lista: quién la tiene o qué le falta.
  const pedido = filtroDeOrdenes(p.get('ver') ?? undefined)
  const ids = delPeriodo.map((c) => c.id)
  const [plazos, recorridos, noLlegan] = await Promise.all([
    // «En qué va» dice lo mismo que la lista: la que se completó después de observada, completa.
    plazosDeCompras(ids).catch((e: unknown) => {
      console.error(e)
      return null
    }),
    pedido === 'logistica'
      ? recorridoDeOrdenesCompra(ids).catch((e: unknown) => {
          console.error(e)
          return null
        })
      : null,
    loQueNoLlego(ids).catch((e: unknown) => {
      console.error(e)
      return null
    }),
  ])
  // Como en la lista: el que la base no dejó calcular no se aplica, y el reporte lo dice.
  const sinDatos: FiltroDeOrdenes[] = [...(recorridos ? [] : ['logistica' as const]), ...(plazos ? [] : ['atrasadas' as const, 'observadas' as const])]
  const ver = pedido && !sinDatos.includes(pedido) ? pedido : null
  const cierreDe = (c: OrdenCompraListada) => cierreDeLaCompra(noLlegan?.get(c.id) ?? [], c.lineas)
  const compras = delPeriodo.filter((c) =>
    pasaElFiltro(
      ordenDeCompraParaFiltrar(c, { plazo: plazos?.get(c.id), recorrido: recorridos?.get(c.id), observada: sigueObservada(c, Boolean(plazos?.get(c.id)?.completa_en)), cierre: cierreDe(c) }),
      ver,
    ),
  )
  // Sin la comparación el reporte sale igual, y lo dice.
  const precios = await preciosAnterioresDeCompras(compras.map((c) => c.id)).catch((e: unknown) => {
    console.error(e)
    return null
  })
  // Sin saber qué cerró Logística, la observada se queda observada: no se dice que llegó completa.
  const enQueVa = (c: OrdenCompraListada) =>
    situacionCompra({
      ...c,
      validacion: noLlegan ? validacionDeHoy(c, Boolean(plazos?.get(c.id)?.completa_en), cierreDe(c)) : c.validacion,
    }).etiqueta
  const precioDe = (c: OrdenCompraListada) => {
    if (!precios) return 'No se pudo comparar'
    const lineas: PrecioAnterior[] = precios.get(c.id) ?? []
    return lineas.length ? resumenEnPalabras(resumenDePrecios(lineas)) : '—'
  }

  const detalle = [
    'Emitidas en el periodo',
    ...filtrosEnPalabras({ ...filtros, de: null }),
    ...(ver ? [filtroDeOrdenesEnPalabras(ver)] : []),
    ...(pedido && !ver ? [`salen todas: no se pudo leer cuáles son «${filtroDeOrdenesEnPalabras(pedido)}»`] : []),
    ...(precios ? [] : ['sin la comparación de precios: no se pudo leer']),
    ...(tope ? [`solo entre las ${TOPE_DE_LA_LISTA_DE_OC} órdenes más nuevas: las de antes no entran`] : []),
  ]
  const vigentes = compras.filter((c) => c.aprobacion !== 'RECHAZADA' && c.aprobacion !== 'ANULADA')
  const suma = (codigo: string) => vigentes.filter((c) => divisa(c.moneda) === codigo).reduce((t, c) => t + c.total, 0)
  const totales = [
    compras.length === 1 ? '1 orden de compra' : `${compras.length} órdenes de compra`,
    `Sin rechazadas ni anuladas: ${vigentes.length}`,
    `Total en soles, sin rechazadas ni anuladas: ${moneda(suma('PEN'), 'PEN')}`,
    ...(vigentes.some((c) => divisa(c.moneda) === 'USD') ? [`Total en dólares, sin rechazadas ni anuladas: ${moneda(suma('USD'), 'USD')}`] : []),
  ]
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const nombre = `MW-${apartado.archivo}-${rango.paraArchivo}`
  const vacio = 'Ninguna orden de compra en este periodo con esos filtros.'
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const responder = (archivo: Buffer) =>
    new NextResponse(new Uint8Array(archivo), {
      headers: {
        ...cabeceras,
        'Content-Type': TIPOS[formato].tipo,
        'Content-Disposition': `attachment; filename="${nombre}.${TIPOS[formato].extension}"`,
      },
    })

  if (formato === 'excel') {
    return responder(
      await generarReporteExcel({
        titulo: apartado.titulo,
        periodo: rango.etiqueta,
        detalle,
        hoja: apartado.hoja,
        vacio,
        columnas: [
          { titulo: 'N.º OC', ancho: 15 },
          { titulo: 'Emitida', ancho: 17, tipo: 'fecha' },
          { titulo: 'Proveedor', ancho: 34 },
          { titulo: 'RUC', ancho: 13 },
          { titulo: 'Para', ancho: 24 },
          { titulo: 'RQ', ancho: 18 },
          { titulo: 'Pago', ancho: 16 },
          { titulo: 'Moneda', ancho: 8 },
          { titulo: 'Total', ancho: 14, tipo: 'dinero' },
          { titulo: 'En qué va', ancho: 22 },
          { titulo: 'Comprobante', ancho: 14 },
          { titulo: 'Precio frente a antes', ancho: 36 },
        ],
        filas: compras.map((c) => [
          c.numero ?? `Ref. ${c.referencia}`,
          c.creado_en,
          c.proveedor,
          c.proveedor_documento,
          paraQuien(c),
          c.requerimientos.join(', ') || null,
          condicionDePago(c.condicion_pago, c.dias_credito),
          divisa(c.moneda) === 'USD' ? 'US$' : 'S/',
          c.total,
          enQueVa(c),
          c.tiene_factura ? 'Adjunto' : c.aprobacion === 'RECHAZADA' || c.aprobacion === 'ANULADA' ? 'No se paga' : 'Pendiente',
          precioDe(c),
        ]),
        totales,
        generadoEn: new Date(),
        generadoPor,
        logo: await logo,
      }),
    )
  }

  const reporte: ReportePdf = {
    titulo: apartado.titulo,
    periodo: rango.etiqueta,
    detalle,
    apaisado: true,
    vacio,
    columnas: [
      { titulo: 'N.º OC', ancho: 78, negrita: true },
      { titulo: 'Proveedor', peso: 1.6 },
      { titulo: 'Para', peso: 1.1 },
      { titulo: 'Pago', ancho: 74 },
      { titulo: 'Total', ancho: 78, derecha: true },
      { titulo: 'En qué va', ancho: 86 },
      { titulo: 'Precio frente a antes', peso: 1.4 },
    ],
    filas: compras.map((c) => ({
      celdas: [
        c.numero ?? 'OC sin número',
        [c.proveedor, c.proveedor_documento].filter(Boolean).join(' · '),
        [paraQuien(c), c.requerimientos.join(', ')].filter(Boolean).join(' · '),
        condicionDePago(c.condicion_pago, c.dias_credito),
        moneda(c.total, divisa(c.moneda)),
        enQueVa(c),
        precioDe(c),
      ],
      detalle: [fecha(c.creado_en), c.numero ? null : `Ref. ${c.referencia}`, c.motivo_rechazo ? `${c.aprobacion === 'ANULADA' ? 'Anulada' : 'Rechazada'}: ${c.motivo_rechazo}` : null].filter(
        (x): x is string => Boolean(x),
      ),
    })),
    totales,
    nota: 'Por fecha de emisión. El total lleva el IGV si la compra es con factura. El precio se compara sin IGV con la última compra del mismo insumo.',
    generado: fechaHora(new Date()),
    generadoPor,
  }

  if (formato === 'word') return responder(await generarReporteWord(reporte, await logo))
  return responder(await renderToBuffer(<DocumentoReporte logo={await logo} r={reporte} />))
}
