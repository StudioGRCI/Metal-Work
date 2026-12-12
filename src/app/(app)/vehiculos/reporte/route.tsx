import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { cargarVehiculos, deQuienSonLosVehiculos } from '@/lib/datos/vehiculos'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { diasEntre } from '@/lib/dominio/dias-en-planta'
import { SALIDAS_VEHICULO, clienteDelIngreso, filtrosDeVehiculos, ingresoEnFiltros, salidaDelIngreso } from '@/lib/dominio/filtro-vehiculos'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { MOTIVO_VEHICULO } from '@/lib/dominio/requerimientos'
import { tipoDeVehiculo } from '@/lib/dominio/unidades'
import { diaLima, fechaHora, hoyLima, puesto } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

/**
 * Hasta cuántos ingresos lee el reporte: un año entero del taller cabe con
 * holgura. Se leen de mil en mil (`cargarVehiculos`), así que la nota de «solo
 * los primeros» sale de verdad si se llega.
 */
const TOPE = 5000
/** Hasta cuántas filas lleva el PDF: 1000 tardaban más de un minuto en armarse (300, unos 11 s). */
const TOPE_PDF = 500

/**
 * El ingreso y salida de vehículos por año, mes, semana (lunes a domingo) o
 * día de ingreso, en Excel o PDF con el logo (pedido 35 de Administración): el
 * vehículo, su tipo, el cliente con su RUC o DNI, el motivo, la salida, los
 * días en planta, las fotos y qué puesto lo registró. Con la búsqueda, el
 * motivo y la salida de la lista. Lo baja quien ve la pantalla, con los mismos
 * permisos que la política de `registro_vehiculos`.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso(['vehiculos.registrar', 'vehiculos.ver'])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const hoy = hoyLima()
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoy)
  const vista = p.get('vista') === 'en_planta' ? 'en_planta' : 'historial'
  const filtros = filtrosDeVehiculos((c) => p.get(c))
  if (vista === 'en_planta') filtros.salida = null

  const logo = leerLogoDocumento()
  const leidos = await cargarVehiculos(vista, { desde: rango.desde, hasta: rango.hasta, motivo: filtros.motivo, tope: TOPE })
  const quien = await deQuienSonLosVehiculos(leidos.map((r) => r.id))
  const registros = leidos
    .filter((r) => ingresoEnFiltros(r, quien.get(r.id), filtros))
    .sort((a, b) => a.ingreso_en.localeCompare(b.ingreso_en))

  const filas = registros.map((r) => {
    const q = quien.get(r.id)
    const salida = salidaDelIngreso(r)
    const dias = r.anulado_en ? null : diasEntre(diaLima(r.ingreso_en), r.salida_en ? diaLima(r.salida_en) : hoy)
    return {
      ingreso: r.ingreso_en,
      vehiculo: [r.placa ? `Placa ${r.placa}` : null, r.chasis ? `Chasis ${r.chasis}` : null, r.codigo_interno].filter(Boolean).join(' · ') || '—',
      unidad: [r.unidad, tipoDeVehiculo(q?.tipo_vehiculo)].filter(Boolean).join(' · '),
      cliente: clienteDelIngreso(r, q),
      documento: q?.documento ? `${q.tipo_documento ?? ''} ${q.documento}`.trim() : '—',
      ot: q?.orden_numero ?? '—',
      motivo: MOTIVO_VEHICULO[r.motivo]?.etiqueta ?? r.motivo,
      observacion: r.observacion_ingreso ?? '',
      salida:
        salida === 'anulado'
          ? `Anulado${r.motivo_anulacion ? `: ${r.motivo_anulacion}` : ''}`
          : salida === 'en_planta'
            ? 'Sigue en planta'
            : `${salida === 'arenado' ? 'Al arenado' : 'Salió'} ${fechaHora(r.salida_en ?? '')}`,
      salidaEn: r.salida_en,
      observacionSalida: r.observacion_salida ?? '',
      dias,
      fotos: `${r.fotos_ingreso} al entrar${r.fotos_salida ? ` · ${r.fotos_salida} al salir` : ''}`,
      registro: [r.ingreso_puesto ? `Entrada: ${r.ingreso_puesto}` : null, r.salida_puesto ? `Salida: ${r.salida_puesto}` : null].filter(Boolean).join(' · ') || '—',
    }
  })

  const detalle = [
    'Por la fecha de ingreso',
    // Con «En planta» el archivo no es todo lo que está adentro: solo lo que entró en el periodo.
    vista === 'en_planta'
      ? `solo los que siguen en planta y entraron en el periodo (${rango.etiqueta.toLowerCase()})`
      : 'los que siguen en planta y los que ya salieron',
    ...(filtros.motivo ? [`motivo ${MOTIVO_VEHICULO[filtros.motivo]?.etiqueta.toLowerCase() ?? filtros.motivo}`] : []),
    ...(filtros.salida ? [SALIDAS_VEHICULO.find((s) => s.valor === filtros.salida)?.etiqueta.toLowerCase() ?? ''] : []),
    ...(filtros.q ? [`búsqueda «${filtros.q}»`] : []),
    ...(leidos.length >= TOPE
      ? [`solo los ${TOPE} ingresos ${vista === 'en_planta' ? 'más antiguos' : 'más recientes'} del periodo: elige uno más corto para verlos todos`]
      : []),
  ]
  const porMotivo = Object.entries(MOTIVO_VEHICULO)
    .map(([valor, m]) => [m.etiqueta, registros.filter((r) => r.motivo === valor).length] as const)
    .filter(([, n]) => n > 0)
    .map(([etiqueta, n]) => `${etiqueta}: ${n}`)
  const totales = [
    registros.length === 1 ? '1 ingreso' : `${registros.length} ingresos`,
    ...(porMotivo.length > 1 ? [porMotivo.join(' · ')] : []),
    `Siguen en planta: ${registros.filter((r) => salidaDelIngreso(r) === 'en_planta').length}`,
  ]
  const generadoPor = puesto(perfil)
  const archivo = `MW-INGRESO-DE-VEHICULOS-${rango.paraArchivo}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const vacio = 'Ningún vehículo entró en este periodo con ese filtro.'

  if (formato === 'excel') {
    const contenido = await generarReporteExcel({
      titulo: 'REPORTE DE INGRESO Y SALIDA DE VEHÍCULOS',
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Vehículos',
      vacio,
      columnas: [
        { titulo: 'Ingreso', ancho: 18, tipo: 'fecha' },
        { titulo: 'Vehículo', ancho: 34 },
        { titulo: 'Unidad y tipo', ancho: 28 },
        { titulo: 'Cliente', ancho: 36 },
        { titulo: 'RUC o DNI', ancho: 16 },
        { titulo: 'OT', ancho: 12 },
        { titulo: 'Motivo de ingreso', ancho: 20 },
        { titulo: 'Observación al entrar', ancho: 36 },
        { titulo: 'Salida', ancho: 18, tipo: 'fecha' },
        { titulo: 'Situación', ancho: 22 },
        { titulo: 'Observación al salir', ancho: 36 },
        { titulo: 'Días en planta', ancho: 10, tipo: 'entero' },
        { titulo: 'Fotos', ancho: 20 },
        { titulo: 'Registró', ancho: 34 },
      ],
      filas: filas.map((f) => [
        f.ingreso,
        f.vehiculo,
        f.unidad,
        f.cliente,
        f.documento,
        f.ot,
        f.motivo,
        f.observacion,
        f.salidaEn,
        f.salida.startsWith('Salió') ? 'Salió' : f.salida.startsWith('Al arenado') ? 'Salió al arenado' : f.salida,
        f.observacionSalida,
        f.dias,
        f.fotos,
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

  // El PDF crece mucho más rápido que sus filas (1500 tardaban casi tres minutos): lleva
  // los más recientes hasta TOPE_PDF, y para más está el Excel.
  const filasDelPdf = filas.slice(-TOPE_PDF)
  const buffer = await renderToBuffer(
    <DocumentoReporte
      logo={await logo}
      r={{
        titulo: 'REPORTE DE INGRESO Y SALIDA DE VEHÍCULOS',
        periodo: rango.etiqueta,
        detalle: filas.length > TOPE_PDF ? [...detalle, `este PDF lleva los ${TOPE_PDF} más recientes de ${filas.length}: el Excel los lleva todos`] : detalle,
        apaisado: true,
        detalleALoAncho: true,
        vacio,
        columnas: [
          { titulo: 'Ingreso', ancho: 70 },
          { titulo: 'Vehículo', peso: 1.2, negrita: true },
          { titulo: 'Cliente', peso: 1.4 },
          { titulo: 'Motivo', peso: 0.8 },
          { titulo: 'Salida', peso: 1 },
          { titulo: 'Días', ancho: 34, derecha: true },
          { titulo: 'Fotos', peso: 0.7 },
        ],
        filas: filasDelPdf.map((f) => ({
          celdas: [
            fechaHora(f.ingreso),
            f.vehiculo,
            f.cliente,
            f.motivo,
            f.salida,
            f.dias === null ? '—' : String(f.dias),
            f.fotos,
          ],
          detalle: [
            f.unidad,
            f.documento !== '—' ? f.documento : null,
            f.ot !== '—' ? `OT ${f.ot}` : null,
            f.observacion ? `Al entrar: ${f.observacion}` : null,
            f.observacionSalida ? `Al salir: ${f.observacionSalida}` : null,
            f.registro !== '—' ? f.registro : null,
          ].filter((x): x is string => Boolean(x)),
        })),
        totales,
        nota: 'Cada ingreso y salida lo registra Requerimientos con sus fotos; el cliente es el de la unidad o la OT con que entró.',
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
