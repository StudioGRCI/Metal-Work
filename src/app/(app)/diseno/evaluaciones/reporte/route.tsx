import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { listarEvaluacionesDiseno } from '@/lib/datos/evaluaciones-diseno'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte, type ReportePdf } from '@/lib/documentos/reporte-tabla'
import { ESTADO_EVALUACION_DISENO, definir } from '@/lib/dominio/estados'
import { CRITERIOS_DISENO, PERMISOS_DE_EVALUACIONES, criteriosPorGrupo, evaluacionEnFiltros, filtrosDeEvaluaciones, puntajeDeGrupo, puntajeDiseno } from '@/lib/dominio/evaluacion-diseno'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { fecha, fechaHora, hoyLima } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

const TIPOS = {
  excel: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
  pdf: { tipo: 'application/pdf', extension: 'pdf' },
} as const

const GRUPOS = criteriosPorGrupo()

/**
 * El reporte de las evaluaciones de desempeño por año, mes, semana o día, en
 * Excel o PDF con el logo (pedido 31 de Administración): la fecha de la
 * evaluación, la persona, su área, quién evaluó, el puntaje y en qué va. Cada
 * uno baja lo que ve en la lista: el evaluador, las suyas; RR. HH., las que
 * le enviaron; Administración, las enviadas de todas las áreas. El Excel lleva
 * además el puntaje de cada criterio.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso([...PERMISOS_DE_EVALUACIONES])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())
  // La fecha del reporte es la del periodo: el filtro de fecha de la lista no viaja.
  const filtros = { ...filtrosDeEvaluaciones((c) => p.get(c)), fecha: null }

  const logo = leerLogoDocumento()
  const evaluaciones = (await listarEvaluacionesDiseno({ desde: rango.primerDia, hasta: rango.ultimoDia }))
    .filter((e) => evaluacionEnFiltros(e, filtros))
    .sort((a, b) => a.fecha_evaluacion.localeCompare(b.fecha_evaluacion) || a.evaluado_nombre.localeCompare(b.evaluado_nombre, 'es'))

  const detalle = [
    'Por fecha de evaluación',
    filtros.area ? `del área ${filtros.area}` : 'todas las áreas que puedes ver',
    ...(filtros.evaluador ? [`evaluadas por ${evaluaciones.find((e) => e.evaluador_id === filtros.evaluador)?.evaluador_nombre ?? 'el evaluador elegido'}`] : []),
    ...(filtros.q ? [`persona: «${filtros.q}»`] : []),
  ]
  const puntajes = evaluaciones.map((e) => puntajeDiseno(e.respuestas))
  const promedio = puntajes.length ? Math.round((puntajes.reduce((a, b) => a + b, 0) / puntajes.length) * 10) / 10 : null
  const porArea = [...new Set(evaluaciones.map((e) => e.area_servicio))].sort((a, b) => a.localeCompare(b, 'es')).map((a) => {
    const del = evaluaciones.filter((e) => e.area_servicio === a).map((e) => puntajeDiseno(e.respuestas))
    return `${a}: ${del.length} ${del.length === 1 ? 'evaluación' : 'evaluaciones'}, promedio ${Math.round((del.reduce((x, y) => x + y, 0) / del.length) * 10) / 10} de 100`
  })
  const totales = [
    evaluaciones.length === 1 ? '1 evaluación' : `${evaluaciones.length} evaluaciones`,
    ...(promedio !== null ? [`Puntaje promedio: ${promedio} de 100`] : []),
    ...(porArea.length > 1 ? porArea : []),
  ]
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const nombre = `MW-EVALUACIONES-DESEMPENO-${rango.paraArchivo}`
  const vacio = 'Ninguna evaluación en este periodo con esos filtros.'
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
        titulo: 'REPORTE DE EVALUACIONES DE DESEMPEÑO',
        periodo: rango.etiqueta,
        detalle,
        hoja: 'Evaluaciones',
        vacio,
        columnas: [
          { titulo: 'Fecha', ancho: 12, tipo: 'fecha' },
          { titulo: 'Evaluado', ancho: 30 },
          { titulo: 'Puesto', ancho: 20 },
          { titulo: 'Área / servicio', ancho: 18 },
          { titulo: 'Evaluador', ancho: 26 },
          { titulo: 'Puntaje (de 100)', ancho: 11, tipo: 'entero' },
          ...GRUPOS.map((g) => ({ titulo: g.grupo, ancho: 14, tipo: 'entero' as const })),
          ...CRITERIOS_DISENO.map((c, i) => ({ titulo: `${i + 1}. ${c.nombre}`, ancho: 8, tipo: 'entero' as const })),
          { titulo: 'Estado', ancho: 22 },
        ],
        filas: evaluaciones.map((e) => [
          e.fecha_evaluacion,
          e.evaluado_nombre,
          e.puesto,
          e.area_servicio,
          e.evaluador_nombre,
          puntajeDiseno(e.respuestas),
          ...GRUPOS.map((g) => puntajeDeGrupo(e.respuestas, g.grupo).puntaje),
          ...e.respuestas.map((r) => Number(r)),
          definir(ESTADO_EVALUACION_DISENO, e.estado).etiqueta,
        ]),
        totales,
        generadoEn: new Date(),
        generadoPor,
        logo: await logo,
      }),
    )
  }

  const reporte: ReportePdf = {
    titulo: 'REPORTE DE EVALUACIONES DE DESEMPEÑO',
    periodo: rango.etiqueta,
    detalle,
    apaisado: true,
    detalleALoAncho: true,
    vacio,
    columnas: [
      { titulo: 'Fecha', ancho: 58 },
      { titulo: 'Evaluado', peso: 1.4, negrita: true },
      { titulo: 'Área / servicio', peso: 1 },
      { titulo: 'Evaluador', peso: 1.1 },
      { titulo: 'Puntaje', ancho: 56, derecha: true },
      { titulo: 'Estado', ancho: 110 },
    ],
    filas: evaluaciones.map((e) => ({
      celdas: [
        fecha(e.fecha_evaluacion),
        e.evaluado_nombre,
        e.area_servicio,
        e.evaluador_nombre ?? '—',
        `${puntajeDiseno(e.respuestas)} / 100`,
        definir(ESTADO_EVALUACION_DISENO, e.estado).etiqueta,
      ],
      detalle: [e.puesto, GRUPOS.map((g) => `${g.grupo}: ${puntajeDeGrupo(e.respuestas, g.grupo).puntaje}`).join(' · ')],
    })),
    totales,
    nota: 'Formato para evaluación del desempeño laboral del personal de Metal Work Perú SAC: veinte comportamientos de 1 a 5, sobre 100.',
    generado: fechaHora(new Date()),
    generadoPor,
  }
  return responder(await renderToBuffer(<DocumentoReporte logo={await logo} r={reporte} />))
}
