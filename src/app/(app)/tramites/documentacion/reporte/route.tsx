import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { conLaBusqueda, enLaVista, leerVista, listarHojas, VISTAS_DOCUMENTACION } from '@/lib/datos/documentacion-unidad'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { ACTIVIDAD, CLASE_DOCUMENTO, documentosQueFaltan, esActividad, esClaseDocumento, PERMISOS_DOCUMENTACION } from '@/lib/dominio/documentacion-unidad'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { tipoDeVehiculo } from '@/lib/dominio/unidades'
import { fecha, fechaHora, hoyLima, numero, puesto } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

/** Hasta cuántas filas lleva el PDF; el Excel las lleva todas. */
const TOPE_PDF = 500

const nombres = (clases: string[]) => clases.map((c) => (esClaseDocumento(c) ? CLASE_DOCUMENTO[c].etiqueta : c)).join(', ')

/**
 * La documentación de las unidades por año o mes de fabricación o de montaje,
 * en Excel o PDF con el logo (pedido 39 de Administración): «Reporte según
 * unidad, nombre de cliente, RUC DNI, tipo, placa, VIN o tipo montaje,
 * fabricación, modificación», con lo que falta de documentos. Con la vista y la
 * búsqueda de la lista. Lo baja quien ve la documentación.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso([...PERMISOS_DOCUMENTACION])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())
  const vista = leerVista(p.get('vista'))
  const busqueda = (p.get('buscar') ?? '').trim()

  const logo = leerLogoDocumento()
  const hojas = conLaBusqueda(await listarHojas(), busqueda)
    .filter((h) => enLaVista(h, vista) && h.fecha !== null && h.fecha >= rango.primerDia && h.fecha <= rango.ultimoDia)
    .sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? '') || (a.placa ?? '').localeCompare(b.placa ?? ''))

  const filas = hojas.map((h) => ({
    fecha: h.fecha,
    actividad: esActividad(h.actividad) ? ACTIVIDAD[h.actividad].etiqueta : '—',
    cliente: h.cliente ?? 'Sin cliente',
    documento: h.documento ? `${h.tipo_documento ?? ''} ${h.documento}`.trim() : '—',
    tipo: [h.tipo_vehiculo ?? h.tipo_origen ?? tipoDeVehiculo(h.tipo_vehiculo_unidad)?.toLocaleUpperCase('es-PE'), h.categoria].filter(Boolean).join(' · ') || '—',
    placa: h.placa ?? 'Sin placa',
    codigo: h.codigo_interno ?? '',
    vin: h.vin ?? 'Sin asignar',
    producto: h.producto ?? '',
    medidas: [h.largo_m, h.ancho_m, h.alto_m].some((x) => x !== null)
      ? `${[h.largo_m, h.ancho_m, h.alto_m].map((x) => (x === null ? '—' : numero(x, 2))).join(' × ')} m`
      : '',
    pesos: h.peso_bruto_kg !== null || h.peso_neto_kg !== null
      ? `Bruto ${h.peso_bruto_kg === null ? '—' : numero(h.peso_bruto_kg, 0)} · neto ${h.peso_neto_kg === null ? '—' : numero(h.peso_neto_kg, 0)} · útil ${h.carga_util_kg === null ? '—' : numero(h.carga_util_kg, 0)} kg`
      : '',
    modificacion: h.requiere_modificacion ? `Sí: ${h.modificacion_detalle ?? ''}` : 'No',
    documentos: nombres(h.documentos),
    faltan: nombres(documentosQueFaltan(h.actividad, h.documentos, h.facturas_mwp)),
  }))

  const detalle = [
    'Por la fecha de fabricación o de montaje',
    ...(vista !== 'todas' ? [VISTAS_DOCUMENTACION.find((v) => v.valor === vista)?.titulo.toLowerCase() ?? ''] : []),
    ...(busqueda ? [`búsqueda «${busqueda}»`] : []),
  ]
  const porActividad = Object.entries(ACTIVIDAD)
    .map(([valor, a]) => [a.etiqueta, hojas.filter((h) => h.actividad === valor).length] as const)
    .filter(([, n]) => n > 0)
    .map(([etiqueta, n]) => `${etiqueta}: ${n}`)
  const totales = [
    hojas.length === 1 ? '1 unidad' : `${hojas.length} unidades`,
    ...(porActividad.length > 0 ? [porActividad.join(' · ')] : []),
    `Con documentos por completar: ${filas.filter((f) => f.faltan !== '').length}`,
  ]
  const generadoPor = puesto(perfil)
  const archivo = `MW-DOCUMENTACION-DE-UNIDADES-${rango.paraArchivo}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const vacio = 'Ninguna unidad se fabricó ni se montó en este periodo con ese filtro.'
  const titulo = 'REPORTE DE DOCUMENTACIÓN DE UNIDADES'

  if (formato === 'excel') {
    const contenido = await generarReporteExcel({
      titulo,
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Unidades',
      vacio,
      columnas: [
        { titulo: 'Fecha', ancho: 12, tipo: 'fecha' },
        { titulo: 'Actividad', ancho: 14 },
        { titulo: 'Cliente', ancho: 36 },
        { titulo: 'RUC o DNI', ancho: 16 },
        { titulo: 'Tipo y categoría', ancho: 22 },
        { titulo: 'Placa', ancho: 12 },
        { titulo: 'Código interno', ancho: 16 },
        { titulo: 'VIN', ancho: 22 },
        { titulo: 'Producto', ancho: 36 },
        { titulo: 'Largo × ancho × alto', ancho: 20 },
        { titulo: 'Pesos', ancho: 34 },
        { titulo: 'Requiere modificación', ancho: 30 },
        { titulo: 'Documentos', ancho: 40 },
        { titulo: 'Faltan', ancho: 36 },
      ],
      filas: filas.map((f) => [
        f.fecha,
        f.actividad,
        f.cliente,
        f.documento,
        f.tipo,
        f.placa,
        f.codigo,
        f.vin,
        f.producto,
        f.medidas,
        f.pesos,
        f.modificacion,
        f.documentos,
        f.faltan,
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

  const filasDelPdf = filas.slice(-TOPE_PDF)
  const buffer = await renderToBuffer(
    <DocumentoReporte
      logo={await logo}
      r={{
        titulo,
        periodo: rango.etiqueta,
        detalle: filas.length > TOPE_PDF ? [...detalle, `este PDF lleva las ${TOPE_PDF} más recientes de ${filas.length}: el Excel las lleva todas`] : detalle,
        apaisado: true,
        detalleALoAncho: true,
        vacio,
        columnas: [
          { titulo: 'Fecha', ancho: 54 },
          { titulo: 'Unidad', peso: 1, negrita: true },
          { titulo: 'Cliente', peso: 1.4 },
          { titulo: 'Actividad', ancho: 70 },
          { titulo: 'VIN', ancho: 108 },
          { titulo: 'Faltan', peso: 1.2 },
        ],
        filas: filasDelPdf.map((f) => ({
          celdas: [f.fecha ? fecha(f.fecha) : '—', [f.placa, f.codigo].filter(Boolean).join(' · '), `${f.cliente}${f.documento !== '—' ? ` · ${f.documento}` : ''}`, f.actividad, f.vin, f.faltan || 'Completos'],
          detalle: [f.tipo !== '—' ? f.tipo : null, f.producto || null, f.medidas || null, f.pesos || null, f.modificacion !== 'No' ? `Modificación: ${f.modificacion.slice(4)}` : null].filter(
            (x): x is string => Boolean(x),
          ),
        })),
        totales,
        nota: 'La hoja de cada unidad la lleva quien lleva los trámites; la factura de Metal Work la sube Contabilidad.',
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
