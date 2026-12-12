import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { indicadoresDelPeriodo } from '@/lib/datos/indicadores-rrhh'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte, type ReportePdf } from '@/lib/documentos/reporte-tabla'
import { ANIO_INICIAL_DE_INDICADORES, etiquetaDelPeriodo, periodoDeIndicadores, SIN_AREA, tieneAlgo } from '@/lib/dominio/indicadores-rrhh'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { horasCortas, minutosLargos } from '@/lib/dominio/rrhh'
import { fechaHora, hoyLima } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

const TIPOS = {
  excel: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
  pdf: { tipo: 'application/pdf', extension: 'pdf' },
} as const

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/**
 * Los indicadores del personal de un mes o un año, en Excel o PDF con el logo
 * (pedido 34 de Administración): una fila por persona con alguna tardanza,
 * permiso o falta sin justificar, y al pie lo de cada área. Lo baja quien ve
 * la pantalla, con las mismas cifras que ella.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso(['rrhh.personal', 'asistencia.ver'])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const hoy = hoyLima()
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoy)
  if (rango.periodo !== 'mes' && rango.periodo !== 'anio') {
    return NextResponse.json({ error: 'Los indicadores salen por mes o por año.' }, { status: 400 })
  }
  const pedido = rango.periodo === 'mes' ? rango.fecha.slice(0, 7) : rango.fecha.slice(0, 4)
  const periodo = periodoDeIndicadores(pedido, hoy)
  if (periodo.valor !== pedido) {
    return NextResponse.json(
      { error: `No hay indicadores de ese periodo: van desde ${ANIO_INICIAL_DE_INDICADORES} hasta este mes. Elige otro día.` },
      { status: 400 },
    )
  }
  const area = p.get('area') || null

  const logo = leerLogoDocumento()
  const { meses, porArea, porPersona, total } = await indicadoresDelPeriodo(periodo, hoy)
  const areas = area ? porArea.filter((a) => a.area === area) : porArea
  const personas = porPersona.filter((x) => tieneAlgo(x) && (!area || (x.area ?? SIN_AREA) === area))
  const cuenta = area ? (areas[0] ?? null) : { ...total, area: 'Toda la empresa' }

  const etiqueta = etiquetaDelPeriodo(periodo, meses)
  const detalle = [
    area ? `Solo el área ${area}` : 'Todas las áreas',
    'solo las personas con alguna tardanza, permiso o falta sin justificar',
  ]
  const totales = [
    cuenta
      ? `${cuenta.area}: ${plural(cuenta.tardanzas, 'tardanza', 'tardanzas')} (${minutosLargos(cuenta.minutos)}) · ${plural(cuenta.permisos, 'permiso', 'permisos')} (${horasCortas(cuenta.horasDePermiso)}, ${horasCortas(cuenta.horasPorJustificar)} por justificar) · ${plural(cuenta.faltas, 'falta sin justificar', 'faltas sin justificar')} · ${cuenta.conAlguna} de ${plural(cuenta.personas, 'persona', 'personas')} con alguna`
      : `El área ${area} no tiene personal en el periodo.`,
    ...(area
      ? []
      : areas.map(
          (a) =>
            `${a.area}: ${plural(a.tardanzas, 'tardanza', 'tardanzas')} · ${plural(a.permisos, 'permiso', 'permisos')} (${horasCortas(a.horasDePermiso)}) · ${plural(a.faltas, 'falta', 'faltas')} · ${a.conAlguna} de ${a.personas} con alguna`,
        )),
  ]
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const nombre = `MW-INDICADORES-PERSONAL-${periodo.valor}`
  const vacio = 'Nadie tiene tardanzas, permisos ni faltas sin justificar en este periodo.'
  const responder = (archivo: Buffer) =>
    new NextResponse(new Uint8Array(archivo), {
      headers: {
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Type': TIPOS[formato].tipo,
        'Content-Disposition': `attachment; filename="${nombre}.${TIPOS[formato].extension}"`,
      },
    })

  if (formato === 'excel') {
    return responder(
      await generarReporteExcel({
        titulo: 'INDICADORES DEL PERSONAL',
        periodo: etiqueta,
        detalle,
        hoja: 'Indicadores',
        vacio,
        columnas: [
          { titulo: 'Área', ancho: 20 },
          { titulo: 'Persona', ancho: 32 },
          { titulo: 'Cargo', ancho: 22 },
          { titulo: 'Situación', ancho: 10 },
          { titulo: 'Tardanzas', ancho: 11, tipo: 'entero' },
          { titulo: 'Minutos tarde', ancho: 12, tipo: 'entero' },
          { titulo: 'Permisos', ancho: 10, tipo: 'entero' },
          { titulo: 'Horas de permiso', ancho: 12, tipo: 'numero' },
          { titulo: 'Horas por justificar', ancho: 13, tipo: 'numero' },
          { titulo: 'Faltas sin justificar', ancho: 13, tipo: 'entero' },
        ],
        filas: [...personas]
          .sort((a, b) => (a.area ?? SIN_AREA).localeCompare(b.area ?? SIN_AREA, 'es') || porPersona.indexOf(a) - porPersona.indexOf(b))
          .map((x) => [
            x.area ?? SIN_AREA,
            x.nombre,
            x.cargo,
            x.activo ? 'Activo' : 'De baja',
            x.tardanzas,
            x.minutos,
            x.permisos,
            x.horasDePermiso,
            x.horasPorJustificar,
            x.faltas,
          ]),
        totales,
        generadoEn: new Date(),
        generadoPor,
        logo: await logo,
      }),
    )
  }

  const reporte: ReportePdf = {
    titulo: 'INDICADORES DEL PERSONAL',
    periodo: etiqueta,
    detalle,
    apaisado: true,
    vacio,
    columnas: [
      { titulo: 'Persona', peso: 1.6, negrita: true },
      { titulo: 'Área', peso: 1 },
      { titulo: 'Tardanzas', ancho: 92, derecha: true },
      { titulo: 'Permisos', ancho: 120, derecha: true },
      { titulo: 'Faltas sin justificar', ancho: 84, derecha: true },
    ],
    filas: [...personas]
      .sort((a, b) => (a.area ?? SIN_AREA).localeCompare(b.area ?? SIN_AREA, 'es') || porPersona.indexOf(a) - porPersona.indexOf(b))
      .map((x) => ({
        celdas: [
          x.nombre,
          x.area ?? SIN_AREA,
          x.tardanzas ? `${x.tardanzas} (${minutosLargos(x.minutos)})` : '0',
          x.permisos ? `${x.permisos} (${horasCortas(x.horasDePermiso)})` : '0',
          String(x.faltas),
        ],
        detalle: [
          [x.cargo ?? 'Sin cargo', x.activo ? null : 'de baja'].filter(Boolean).join(' · '),
          ...(x.horasPorJustificar > 0 ? [`${horasCortas(x.horasPorJustificar)} de permiso por justificar`] : []),
        ],
      })),
    totales,
    nota: 'Las tardanzas son las de Portería con la regla de tardanza; los permisos, los registrados por RR. HH. sin los anulados; las faltas, las observaciones de falta injustificada que no se anularon. El área es la de la ficha de hoy.',
    generado: fechaHora(new Date()),
    generadoPor,
  }
  return responder(await renderToBuffer(<DocumentoReporte logo={await logo} r={reporte} />))
}
