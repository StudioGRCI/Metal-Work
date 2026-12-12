import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { historialDeClientes, reglaDeClasificacion } from '@/lib/datos/clientes-historial'
import { TOPE_REPORTE_CLIENTES, clientesParaReporte } from '@/lib/datos/comercial'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { CLASIFICACIONES, CLASIFICACION_CLIENTE, esClasificacion, textoDeLaRegla } from '@/lib/dominio/clasificacion-cliente'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { fecha, fechaHora, hoyLima, puesto } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

/**
 * El histórico de los clientes en Excel o PDF, con el logo (pedidos 37 y 38 de
 * Administración): por cliente, las unidades en fabricación, las entregadas,
 * las compradas en total y en el periodo elegido, las garantías, las
 * cotizaciones, el primer vínculo comercial, la última compra y su
 * clasificación. El periodo cuenta las unidades de la columna «En el periodo»
 * (por la fecha de la OT); lo demás es el histórico entero hasta hoy. Sin
 * montos: lo baja quien ve los clientes.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso('clientes.ver')
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())
  const q = p.get('q')
  const busqueda = q && palabrasDeBusqueda(q).length > 0 ? q : undefined
  const clase = esClasificacion(p.get('clase')) ? (p.get('clase') as keyof typeof CLASIFICACION_CLIENTE) : null
  const incluirInactivos = p.get('estado') === 'inactivas'

  const logo = leerLogoDocumento()
  const [clientes, historial, regla] = await Promise.all([
    clientesParaReporte({ busqueda, incluirInactivos }),
    historialDeClientes({ desde: rango.primerDia, hasta: rango.ultimoDia }),
    reglaDeClasificacion(),
  ])
  const filas = clientes
    .flatMap((c) => {
      const h = historial.get(c.id)
      return h && (!clase || h.clasificacion === clase) ? [{ c, h }] : []
    })
    // Primero los que compraron en el periodo, de más a menos; después, por nombre.
    .sort((a, b) => b.h.en_el_periodo - a.h.en_el_periodo || a.c.razon_social.localeCompare(b.c.razon_social, 'es'))

  const detalle = [
    'Unidades: órdenes de trabajo que no están anuladas, en borrador ni son de garantía, por la fecha de la OT',
    '«En el periodo» cuenta las del periodo elegido; lo demás es el histórico hasta hoy',
    `Frecuente: ${textoDeLaRegla(regla.umbral, regla.meses)}; ocasional: alguna, menos que eso; potencial: con cotización y sin unidades`,
    incluirInactivos ? 'activos y desactivados' : 'solo los clientes activos',
    ...(clase ? [`solo los ${CLASIFICACION_CLIENTE[clase].plural.toLowerCase()}`] : []),
    ...(busqueda ? [`búsqueda «${busqueda}»`] : []),
    ...(clientes.length >= TOPE_REPORTE_CLIENTES ? [`solo los primeros ${TOPE_REPORTE_CLIENTES} clientes: busca para acotar`] : []),
  ]
  const suma = (k: 'en_fabricacion' | 'entregadas' | 'en_el_periodo') => filas.reduce((s, f) => s + f.h[k], 0)
  const totales = [
    filas.length === 1 ? '1 cliente' : `${filas.length} clientes`,
    CLASIFICACIONES.map((c) => `${CLASIFICACION_CLIENTE[c].plural}: ${filas.filter((f) => f.h.clasificacion === c).length}`).join(' · '),
    `Unidades en el periodo: ${suma('en_el_periodo')} · en fabricación hoy: ${suma('en_fabricacion')} · entregadas: ${suma('entregadas')}`,
  ]
  const generadoPor = puesto(perfil)
  const archivo = `MW-HISTORICO-DE-CLIENTES-${rango.paraArchivo}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const vacio = 'Ningún cliente con ese filtro.'

  if (formato === 'excel') {
    const contenido = await generarReporteExcel({
      titulo: 'REPORTE HISTÓRICO DE CLIENTES',
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Clientes',
      vacio,
      columnas: [
        { titulo: 'Razón social', ancho: 40 },
        { titulo: 'Nombre comercial', ancho: 26 },
        { titulo: 'Documento', ancho: 8 },
        { titulo: 'Número', ancho: 14 },
        { titulo: 'Clasificación', ancho: 15 },
        { titulo: 'En fabricación', ancho: 12, tipo: 'entero' },
        { titulo: 'Entregadas', ancho: 11, tipo: 'entero' },
        { titulo: 'Unidades en total', ancho: 12, tipo: 'entero' },
        { titulo: 'En el periodo', ancho: 11, tipo: 'entero' },
        { titulo: `En los últimos ${regla.meses} meses`, ancho: 13, tipo: 'entero' },
        { titulo: 'Garantías', ancho: 10, tipo: 'entero' },
        { titulo: 'Cotizaciones', ancho: 11, tipo: 'entero' },
        { titulo: 'Primer vínculo', ancho: 13, tipo: 'fecha' },
        { titulo: 'Última compra', ancho: 13, tipo: 'fecha' },
      ],
      filas: filas.map(({ c, h }) => [
        c.razon_social,
        c.nombre_comercial ?? '',
        c.tipo_documento,
        c.numero_documento,
        CLASIFICACION_CLIENTE[h.clasificacion].etiqueta,
        h.en_fabricacion,
        h.entregadas,
        h.total,
        h.en_el_periodo,
        h.recientes,
        h.garantias,
        h.cotizaciones,
        h.primer_vinculo,
        h.ultima_compra,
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
        titulo: 'REPORTE HISTÓRICO DE CLIENTES',
        periodo: rango.etiqueta,
        detalle,
        apaisado: true,
        vacio,
        columnas: [
          { titulo: 'Cliente', peso: 2, negrita: true },
          { titulo: 'Clasificación', ancho: 70 },
          { titulo: 'En fabricación', ancho: 56, derecha: true },
          { titulo: 'Entregadas', ancho: 52, derecha: true },
          { titulo: 'Total', ancho: 36, derecha: true },
          { titulo: 'En el periodo', ancho: 52, derecha: true },
          { titulo: 'Primer vínculo', ancho: 62 },
          { titulo: 'Última compra', ancho: 62 },
        ],
        filas: filas.map(({ c, h }) => ({
          celdas: [
            c.razon_social,
            CLASIFICACION_CLIENTE[h.clasificacion].etiqueta,
            String(h.en_fabricacion),
            String(h.entregadas),
            String(h.total),
            String(h.en_el_periodo),
            h.primer_vinculo ? fecha(h.primer_vinculo) : '—',
            h.ultima_compra ? fecha(h.ultima_compra) : '—',
          ],
          detalle: [
            `${c.tipo_documento} ${c.numero_documento}`,
            ...(c.nombre_comercial ? [c.nombre_comercial] : []),
            `${h.cotizaciones === 1 ? '1 cotización' : `${h.cotizaciones} cotizaciones`}`,
            ...(h.garantias > 0 ? [`${h.garantias === 1 ? '1 garantía' : `${h.garantias} garantías`}`] : []),
          ],
        })),
        totales,
        nota: 'La clasificación la calcula el sistema con las órdenes de trabajo de cada cliente; la regla la fijan Gerencia y Administración.',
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
