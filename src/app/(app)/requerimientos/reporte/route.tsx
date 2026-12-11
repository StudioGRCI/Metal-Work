import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { areasQuePiden, requerimientosDelPeriodo } from '@/lib/datos/requerimientos'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { ESTADO_REQUERIMIENTO } from '@/lib/dominio/requerimientos'
import { cantidad, fecha, fechaHora, hoyLima } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'
import { esUuid } from '@/lib/utils'

const APARTADO = {
  ADMINISTRACION: { titulo: 'REPORTE DE REQUERIMIENTOS DE OFICINA', archivo: 'RQ-OFICINA', hoja: 'RQ de oficina' },
  OPERACION: { titulo: 'REPORTE DE REQUERIMIENTOS DE PLANTA', archivo: 'RQ-PLANTA', hoja: 'RQ de planta' },
} as const

/**
 * El reporte de requerimientos por periodo, en Excel o PDF, con el logo: el de
 * oficina y el de planta por separado (pedido 25 de Administración, entrega 3),
 * con la misma área y el mismo código que se buscan en la lista. Lo baja quien
 * ve la lista; qué requerimientos salen lo decide la base, como en la lista.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso([
    'requerimientos.emitir',
    'requerimientos.administracion',
    'requerimientos.area',
    'requerimientos.ver',
    'compras.crear',
    'almacen.recibir',
  ])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const tipo = p.get('tipo')
  if (tipo !== 'ADMINISTRACION' && tipo !== 'OPERACION') {
    return NextResponse.json({ error: 'Elige si el reporte es de oficina o de planta.' }, { status: 400 })
  }
  const apartado = APARTADO[tipo]
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())
  const del = p.get('del')
  const area = del && esUuid(del) ? del : undefined
  const buscar = (p.get('buscar') ?? '').trim().slice(0, 60) || undefined

  const logo = leerLogoDocumento()
  const [{ filas, tope }, areas] = await Promise.all([
    requerimientosDelPeriodo({ tipo, desde: rango.desde, hasta: rango.hasta, area, buscar }),
    area ? areasQuePiden() : Promise.resolve([]),
  ])
  const nombreDelArea = area ? (areas.find((a) => a.id === area)?.nombre ?? 'el área elegida') : null

  const detalle = [
    'Registrados en el periodo',
    ...(nombreDelArea ? [`de ${nombreDelArea}`] : []),
    ...(buscar ? [`con el código que lleva «${buscar}»`] : []),
    ...(tope ? ['solo los primeros 2000 del periodo: elige uno más corto para verlos todos'] : []),
  ]
  const vigentes = filas.filter((r) => r.estado !== 'ANULADO')
  const totales = [
    filas.length === 1 ? '1 requerimiento' : `${filas.length} requerimientos`,
    `Sin anulados: ${vigentes.length}`,
    `Insumos pedidos, sin anulados: ${vigentes.reduce((suma, r) => suma + r.insumos.length, 0)}`,
  ]
  const estadoDe = (estado: string) => ESTADO_REQUERIMIENTO[estado]?.etiqueta ?? estado
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const nombre = `MW-${apartado.archivo}-${rango.paraArchivo}`
  const vacio = 'Ningún requerimiento en este periodo con esa búsqueda.'
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

  if (formato === 'excel') {
    // Una fila por insumo: es lo que se suma y se filtra en Excel.
    const archivo = await generarReporteExcel({
      titulo: apartado.titulo,
      periodo: rango.etiqueta,
      detalle,
      hoja: apartado.hoja,
      vacio,
      columnas: [
        { titulo: 'N.º', ancho: 14 },
        { titulo: 'Registrado', ancho: 17, tipo: 'fecha' },
        { titulo: 'Área', ancho: 22 },
        { titulo: 'Código interno', ancho: 18 },
        { titulo: 'Estado', ancho: 18 },
        { titulo: 'Se necesita', ancho: 13, tipo: 'fecha' },
        { titulo: 'Ítem', ancho: 6, tipo: 'entero' },
        { titulo: 'Insumo', ancho: 40 },
        { titulo: 'Cantidad', ancho: 11, tipo: 'numero' },
        { titulo: 'Unidad', ancho: 9 },
        { titulo: 'OC', ancho: 18 },
        { titulo: 'Justificación', ancho: 44 },
      ],
      filas: filas.flatMap((r) =>
        (r.insumos.length > 0 ? r.insumos : [null]).map((l) => [
          r.numero,
          r.creado_en,
          r.area,
          r.codigo_interno,
          estadoDe(r.estado),
          r.fecha_requerida,
          l?.item ?? null,
          l?.descripcion ?? null,
          l?.cantidad ?? null,
          l?.unidad ?? null,
          l?.oc ?? null,
          r.justificacion,
        ]),
      ),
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
        titulo: apartado.titulo,
        periodo: rango.etiqueta,
        detalle,
        apaisado: true,
        vacio,
        columnas: [
          { titulo: 'N.º', ancho: 74, negrita: true },
          { titulo: 'Área', ancho: 96 },
          { titulo: 'Código interno', ancho: 92 },
          { titulo: 'Estado', ancho: 78 },
          { titulo: 'Insumos', peso: 2.4 },
          { titulo: 'OC', ancho: 92 },
        ],
        filas: filas.map((r) => ({
          celdas: [
            r.numero,
            r.area ?? '—',
            r.codigo_interno ?? '—',
            estadoDe(r.estado),
            r.insumos.map((l) => `${l.descripcion} (${cantidad(l.cantidad)}${l.unidad ? ` ${l.unidad}` : ''})`).join(' · ') || '—',
            [...new Set(r.insumos.flatMap((l) => (l.oc ? [l.oc] : [])))].join(', '),
          ],
          detalle: [fecha(r.creado_en), r.fecha_requerida ? `se necesita el ${fecha(r.fecha_requerida)}` : '', r.justificacion].filter(Boolean),
        })),
        totales,
        nota: 'Por fecha de registro. Cada requerimiento con sus insumos y la OC con que se compró cada uno, si ya la tiene.',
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
