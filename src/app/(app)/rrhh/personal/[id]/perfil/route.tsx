import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { evaluacionesDeLaPersona } from '@/lib/datos/evaluaciones-diseno'
import { pagosDeLaPersona, tardanzasDeLaPersona, type PagoDeLaHoja } from '@/lib/datos/hoja-personal'
import { cobranConRecibo, listarObservaciones, listarPermisos, rangoDelMes, trabajadorPorId, type Permiso } from '@/lib/datos/rrhh'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte, type ReportePdf } from '@/lib/documentos/reporte-tabla'
import { generarReporteWord } from '@/lib/documentos/word-reporte'
import { ESTADO_EVALUACION_DISENO, definir } from '@/lib/dominio/estados'
import { puntajeDiseno } from '@/lib/dominio/evaluacion-diseno'
import { etiquetaDelPeriodo, mesesDelPeriodo, periodoDeIndicadores } from '@/lib/dominio/indicadores-rrhh'
import { diasDe, sumaDeLosPagos } from '@/lib/dominio/pagos-oficina'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { HORAS_DEL_MES, MOTIVO_OBSERVACION, TIPO_OBSERVACION, horaCorta, horasCortas, minutosLargos, textoDeLaCuenta } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, hoyLima, moneda } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'

const TIPOS = {
  excel: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
  pdf: { tipo: 'application/pdf', extension: 'pdf' },
  word: { tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: 'docx' },
} as const

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Una fila del perfil: de qué parte es, su día (si tiene), qué es y lo demás. */
type Fila = { seccion: string; fecha: string | null; dato: string; detalle: string }

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/**
 * El perfil de una persona en Excel, PDF o Word (pedido 33 de Administración):
 * su ficha, el resumen del mes o del año y, día por día, sus tardanzas,
 * permisos, observaciones y pagos. Cada puesto ve lo que ve en su hoja y nada
 * más: Gerencia y Administración, sin DNI, cuenta, sueldo, costo ni pagos.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perfil = await exigirPermiso(['rrhh.personal', 'asistencia.ver'])
  const { id: enLaUrl } = await params
  if (!GUID.test(enLaUrl)) return NextResponse.json({ error: 'No se encontró a la persona.' }, { status: 404 })
  const id = enLaUrl.toLowerCase()
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf' && formato !== 'word') {
    return NextResponse.json({ error: 'Elige si el perfil sale en Excel, PDF o Word.' }, { status: 400 })
  }
  const hoy = hoyLima()
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoy)
  if (rango.periodo !== 'mes' && rango.periodo !== 'anio') {
    return NextResponse.json({ error: 'El perfil sale por mes o por año.' }, { status: 400 })
  }
  const pedido = rango.periodo === 'mes' ? rango.fecha.slice(0, 7) : rango.fecha.slice(0, 4)
  const periodo = periodoDeIndicadores(pedido, hoy)
  if (periodo.valor !== pedido) {
    return NextResponse.json({ error: 'No hay registros de ese periodo: van desde 2026 hasta este mes. Elige otro día.' }, { status: 400 })
  }
  const meses = mesesDelPeriodo(periodo, hoy)

  // Lo mismo que la hoja de la persona (`rrhh/personal/[id]/page.tsx`).
  const llevaElPersonal = puede(perfil, 'rrhh.personal')
  const corrige = editaComoRrhh(perfil, 'rrhh.personal')
  const vePermisos = puede(perfil, ['rrhh.permisos', 'asistencia.ver'])
  const veDiarias = llevaElPersonal && puede(perfil, 'planilla_diaria.preparar')

  const logo = leerLogoDocumento()
  // Las evaluaciones de desempeño, solo las que quien mira puede leer (el RLS): RR. HH., que las recibe, y
  // Administración, que las consulta, las enviadas; Gerencia, ninguna de otros (decisión del 2026-12-12).
  const desde = `${meses[0]}-01`
  const hasta = new Date(Date.parse(`${rangoDelMes(meses[meses.length - 1]).hasta}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  const [persona, marcas, permisos, observaciones, pagos, conRecibo, evaluaciones] = await Promise.all([
    trabajadorPorId(id, { conDni: llevaElPersonal }),
    Promise.all(meses.map((m) => tardanzasDeLaPersona(id, m))),
    vePermisos ? Promise.all(meses.map((m) => listarPermisos(m))).then((l) => l.flat().filter((x) => x.trabajador_id === id)) : Promise.resolve([] as Permiso[]),
    listarObservaciones({ trabajadorId: id }).then((l) => l.filter((o) => o.fecha.startsWith(periodo.valor))),
    llevaElPersonal ? Promise.all(meses.map((m) => pagosDeLaPersona(id, m, { diarias: veDiarias }))) : Promise.resolve([] as PagoDeLaHoja[][]),
    llevaElPersonal ? cobranConRecibo() : Promise.resolve(null),
    evaluacionesDeLaPersona(id, { desde, hasta }),
  ])
  if (!persona) return NextResponse.json({ error: 'No se encontró a la persona, o no la puedes ver.' }, { status: 404 })

  // Un pago de la oficina que toca dos meses sale en los dos: va una vez.
  const pagosUnicos = [...new Map(pagos.flat().map((x) => [`${x.clase}-${x.id}`, x])).values()]
  const tardanzas = marcas.flatMap((m) => m.tardanzas)
  const diasConIngreso = marcas.reduce((n, m) => n + m.diasConIngreso, 0)
  const vigentes = {
    tardanzas: tardanzas.filter((t) => !t.anulado_en && t.justificada === null),
    permisos: permisos.filter((x) => !x.anulado_en),
    observaciones: observaciones.filter((o) => !o.anulado_en),
    pagos: pagosUnicos.filter((x) => !x.anulado_en),
  }
  // Lo mismo que cuenta su hoja: lo depositado, sin lo que falta pagar ni lo que va solo para el costeo.
  const sumaPagos = sumaDeLosPagos(vigentes.pagos, (termina) => termina.startsWith(periodo.valor))
  const nadieLoDeposita = (x: { desde: string; hasta: string }) => conRecibo !== null && !diasDe([x]).every((d) => conRecibo.cubre(id, d))
  const nadieLosPaga = vigentes.pagos.filter((x) => x.clase === 'OFICINA' && x.solo_costeo && nadieLoDeposita(x)).length
  const faltas = vigentes.observaciones.filter((o) => o.motivo === 'FALTA_INJUSTIFICADA').length
  const amonestaciones = vigentes.observaciones.filter((o) => o.tipo !== 'OBSERVACION').length
  const nombre = `${persona.apellidos}, ${persona.nombres}`
  const anulado = (en: string | null, motivo: string | null) => (en ? `ANULADO${motivo ? `: ${motivo}` : ''}` : null)

  const filas: Fila[] = [
    { seccion: 'Ficha', fecha: null, dato: 'Nombre', detalle: nombre },
    ...(llevaElPersonal ? [{ seccion: 'Ficha', fecha: null, dato: 'DNI', detalle: persona.dni ?? 'Sin DNI' }] : []),
    { seccion: 'Ficha', fecha: null, dato: 'Cargo', detalle: persona.cargo ?? 'Sin cargo' },
    { seccion: 'Ficha', fecha: null, dato: 'Área', detalle: persona.area?.nombre ?? 'Sin área' },
    { seccion: 'Ficha', fecha: null, dato: 'Planilla', detalle: persona.planilla === 'ADMINISTRATIVA' ? 'Administrativa' : 'De taller' },
    { seccion: 'Ficha', fecha: null, dato: 'Horario', detalle: `${horaCorta(persona.hora_entrada)} a ${horaCorta(persona.hora_salida)}` },
    { seccion: 'Ficha', fecha: persona.fecha_ingreso, dato: 'Ingreso', detalle: persona.fecha_ingreso ? fecha(persona.fecha_ingreso) : 'Sin fecha de ingreso' },
    {
      seccion: 'Ficha',
      fecha: persona.fecha_baja,
      dato: 'Situación',
      detalle: persona.activo ? 'Activo' : `De baja${persona.fecha_baja ? ` desde el ${fecha(persona.fecha_baja)}` : ''}`,
    },
    // La cuenta la lee solo RR. HH. (la base no se la da al administrador).
    ...(corrige
      ? [{
          seccion: 'Ficha',
          fecha: null,
          dato: 'Cuenta',
          detalle: persona.cuenta ? textoDeLaCuenta(persona.cuenta) : 'Sin cuenta',
        }]
      : []),
    ...(llevaElPersonal
      ? [
          {
            seccion: 'Ficha',
            fecha: null,
            dato: 'Gana al mes',
            detalle: persona.remuneracion_mensual ? `${moneda(persona.remuneracion_mensual)} · ${moneda(persona.remuneracion_mensual / HORAS_DEL_MES)} la hora` : 'Sin remuneración',
          },
          {
            seccion: 'Ficha',
            fecha: null,
            dato: 'Cuesta al mes',
            detalle: persona.costo_mensual ? `${moneda(persona.costo_mensual)} · ${moneda(persona.costo_mensual / HORAS_DEL_MES)} la hora` : 'Sin costo mensual',
          },
        ]
      : []),

    {
      seccion: 'Resumen',
      fecha: null,
      dato: 'Tardanzas',
      detalle: `${plural(vigentes.tardanzas.length, 'tardanza', 'tardanzas')} · ${minutosLargos(vigentes.tardanzas.reduce((n, t) => n + t.minutos, 0))} · marcó su ingreso ${plural(diasConIngreso, 'día', 'días')}`,
    },
    ...(vePermisos
      ? [{
          seccion: 'Resumen',
          fecha: null,
          dato: 'Permisos',
          detalle: `${plural(vigentes.permisos.length, 'permiso', 'permisos')} · ${horasCortas(vigentes.permisos.reduce((n, x) => n + x.horas, 0))} · ${horasCortas(vigentes.permisos.reduce((n, x) => n + x.por_justificar, 0))} por justificar`,
        }]
      : []),
    { seccion: 'Resumen', fecha: null, dato: 'Faltas sin justificar', detalle: String(faltas) },
    {
      seccion: 'Resumen',
      fecha: null,
      dato: 'Observaciones',
      detalle: `${plural(vigentes.observaciones.length, 'registro', 'registros')} · ${plural(amonestaciones, 'amonestación o suspensión', 'amonestaciones o suspensiones')}`,
    },
    ...(llevaElPersonal
      ? [{
          seccion: 'Resumen',
          fecha: null,
          dato: 'Pagos',
          detalle: [
            `${plural(sumaPagos.cuantos, 'pago', 'pagos')} · ${moneda(sumaPagos.pagado)}`,
            sumaPagos.porPagar > 0 && `${moneda(sumaPagos.porPagar)} por pagar`,
            sumaPagos.deOtroPeriodo > 0 && `${plural(sumaPagos.deOtroPeriodo, 'pago de la oficina se cuenta', 'pagos de la oficina se cuentan')} en el ${rango.periodo === 'mes' ? 'mes' : 'año'} en que termina`,
            sumaPagos.soloCosteo > nadieLosPaga && `${sumaPagos.soloCosteo - nadieLosPaga} solo para el costeo`,
            nadieLosPaga > 0 && `${nadieLosPaga} sin quien lo deposite`,
          ]
            .filter(Boolean)
            .join(' · '),
        }]
      : []),

    ...[
      ...tardanzas.map((t) => ({
        seccion: 'Tardanza',
        fecha: t.fecha,
        dato: `Ingreso a las ${horaCorta(t.hora)}`,
        detalle: [`${minutosLargos(t.minutos)} tarde`, t.justificada !== null && `justificada: ${t.justificada}`, anulado(t.anulado_en, t.motivo_anulacion)]
          .filter(Boolean)
          .join(' · '),
      })),
      ...permisos.map((x) => ({
        seccion: 'Permiso',
        fecha: x.fecha,
        dato: horasCortas(x.horas),
        detalle: [x.motivo, x.por_justificar > 0 ? `${horasCortas(x.por_justificar)} por justificar` : 'justificado o descontado', anulado(x.anulado_en, x.motivo_anulacion)]
          .filter(Boolean)
          .join(' · '),
      })),
      ...observaciones.map((o) => ({
        seccion: 'Observación',
        fecha: o.fecha,
        dato: `${TIPO_OBSERVACION[o.tipo]?.etiqueta ?? o.tipo} · ${MOTIVO_OBSERVACION[o.motivo]?.etiqueta ?? o.motivo}`,
        detalle: [o.detalle, o.dias_suspension ? plural(o.dias_suspension, 'día de suspensión', 'días de suspensión') : null, anulado(o.anulado_en, o.motivo_anulacion)]
          .filter(Boolean)
          .join(' · '),
      })),
      ...pagosUnicos.map((x) => ({
        seccion: 'Pago',
        fecha: x.fecha,
        dato: x.clase === 'OFICINA' ? `Pago de la oficina, del ${fecha(x.desde)} al ${fecha(x.hasta)}` : `Planilla diaria ${x.numero}`,
        detalle: [
          moneda(x.clase === 'OFICINA' ? x.monto : x.total),
          x.clase === 'PLANILLA_DIARIA'
            ? x.pagado_el
              ? `pagada el ${fecha(x.pagado_el)}`
              : 'por pagar'
            : x.solo_costeo
              ? !x.anulado_en && nadieLoDeposita(x)
                ? 'solo para el costeo, y hoy ningún recibo paga todos esos días'
                : 'solo para el costeo'
              : x.ya_depositado
                ? 'ya estaba depositado'
                : x.deposito &&
                  (x.deposito.pagado_el
                    ? `pagado el ${fecha(x.deposito.pagado_el)}${x.deposito.monto !== null && x.deposito.monto < x.monto ? `, se depositó ${moneda(x.deposito.monto)}` : ''}`
                    : 'por pagar'),
          anulado(x.anulado_en, x.motivo_anulacion),
        ]
          .filter(Boolean)
          .join(' · '),
      })),
      ...evaluaciones.map((e) => ({
        seccion: 'Evaluación',
        fecha: e.fecha_evaluacion,
        dato: `Evaluación de desempeño: ${puntajeDiseno(e.respuestas)} / 100`,
        detalle: [e.area_servicio, e.evaluador_nombre ? `evaluó ${e.evaluador_nombre}` : null, definir(ESTADO_EVALUACION_DISENO, e.estado).etiqueta].filter(Boolean).join(' · '),
      })),
    ].sort((a, b) => a.fecha.localeCompare(b.fecha)),
  ]

  const etiqueta = etiquetaDelPeriodo(periodo, meses)
  const titulo = 'PERFIL DEL TRABAJADOR'
  const detalle = [nombre, ...(llevaElPersonal ? [] : ['sin DNI, cuenta, sueldo ni pagos: los lleva Recursos Humanos'])]
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const archivo = `MW-PERFIL-${persona.apellidos}-${persona.nombres}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9-]+/g, '-').toUpperCase()
  const nombreArchivo = `${archivo}-${periodo.valor}`
  const vacio = 'Sin datos de la persona.'
  const nota = 'Lo anulado sale marcado, con su motivo. El resumen no cuenta lo anulado.'
  const responder = (contenido: Buffer) =>
    new NextResponse(new Uint8Array(contenido), {
      headers: {
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Type': TIPOS[formato].tipo,
        'Content-Disposition': `attachment; filename="${nombreArchivo}.${TIPOS[formato].extension}"`,
      },
    })

  if (formato === 'excel') {
    return responder(
      await generarReporteExcel({
        titulo,
        periodo: etiqueta,
        detalle,
        hoja: 'Perfil',
        vacio,
        columnas: [
          { titulo: 'Sección', ancho: 14 },
          { titulo: 'Fecha', ancho: 12, tipo: 'fecha' },
          { titulo: 'Dato', ancho: 36 },
          { titulo: 'Detalle', ancho: 60 },
        ],
        filas: filas.map((f) => [f.seccion, f.seccion === 'Ficha' || f.seccion === 'Resumen' ? null : f.fecha, f.dato, f.detalle]),
        generadoEn: new Date(),
        generadoPor,
        logo: await logo,
      }),
    )
  }

  const reporte: ReportePdf = {
    titulo,
    periodo: etiqueta,
    detalle,
    vacio,
    columnas: [
      { titulo: 'Sección', ancho: 70, negrita: true },
      { titulo: 'Fecha', ancho: 58 },
      { titulo: 'Dato', peso: 1 },
      { titulo: 'Detalle', peso: 1.6 },
    ],
    filas: filas.map((f) => ({ celdas: [f.seccion, f.seccion === 'Ficha' || f.seccion === 'Resumen' || !f.fecha ? '' : fecha(f.fecha), f.dato, f.detalle] })),
    nota,
    generado: fechaHora(new Date()),
    generadoPor,
  }
  if (formato === 'word') return responder(await generarReporteWord(reporte, await logo))
  return responder(await renderToBuffer(<DocumentoReporte logo={await logo} r={reporte} />))
}
