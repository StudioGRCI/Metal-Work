import { renderToBuffer } from '@react-pdf/renderer'
import { NextResponse } from 'next/server'

import { fotosParaElPdf, reporteDiario, type ReporteDetalle } from '@/lib/datos/reportes-diarios'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporteDiario, type CodigoReportePdf } from '@/lib/documentos/reporte-diario'
import { verOBajar } from '@/lib/dominio/archivos'
import { AREA_QUE_VALIDA, ESTADO_REPORTE, estadoDeReporte } from '@/lib/dominio/reporte-diario'
import { fechaHora } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Los vistos de Gerencia y de RR. HH., o lo que falta, como en la tarjeta «Validación». */
function validacion(r: ReporteDetalle) {
  const lado = (area: string, visto: string | null) => `${area}: ${visto ? `visto bueno el ${fechaHora(visto)}` : r.observado_en ? 'sin visto' : 'falta su visto bueno'}`
  return `${lado(AREA_QUE_VALIDA.GERENCIA, r.visto_gerencia_en)} · ${lado(AREA_QUE_VALIDA.RRHH, r.visto_rrhh_en)}`
}

function codigoParaElPdf(r: ReporteDetalle, fotos: { fotos: Buffer[]; fuera: number }): CodigoReportePdf {
  const numeroDe = new Map(r.trabajos.map((t) => [t.id, t.orden]))
  return {
    codigo: r.codigo_interno,
    estado: ESTADO_REPORTE[estadoDeReporte(r)].etiqueta,
    validacion: validacion(r),
    anulacion: r.anulado_en ? { en: r.anulado_en, motivo: r.motivo_anulacion } : null,
    trabajos: r.trabajos.map((t) => ({ orden: t.orden, descripcion: t.descripcion, avance: t.avance })),
    personal: [
      ...r.personal.map((p) => ({
        nombre: p.nombre,
        cargo: p.cargo,
        horas: p.horas,
        trabajo: p.trabajo_id === null ? null : (numeroDe.get(p.trabajo_id) ?? null),
      })),
      // Quien entró sin ficha de taller (regla 11): va en el papel, dicho como está.
      ...r.por_confirmar
        .filter((p) => !p.sin_pasar)
        .map((p) => ({
          nombre: p.nombre,
          cargo: 'Por confirmar por RR. HH.',
          horas: p.horas,
          trabajo: p.trabajo_id === null ? null : (numeroDe.get(p.trabajo_id) ?? null),
        })),
    ],
    fotos: fotos.fotos,
    fotosFuera: fotos.fuera,
  }
}

/**
 * El reporte diario en PDF, para enviarlo fuera del sistema: este código y los
 * que subieron con él en el mismo envío, y al final lo del siguiente día. El
 * mismo permiso que la pantalla del reporte, y el RLS decide: quien no lo puede
 * ver recibe «no está disponible», igual que si no existiera.
 */
export async function GET(request: Request, context: RouteContext<'/reportes-diarios/[id]/pdf'>) {
  await exigirPermiso(['reporte_diario.registrar', 'reporte_diario.ver'])
  const { id } = await context.params
  const noEsta = () => NextResponse.json({ error: 'El reporte no está disponible.' }, { status: 404 })
  if (!GUID.test(id)) return noEsta()

  const logo = leerLogoDocumento()
  // Sin el estado del costeo: el PDF sale de la empresa y no lleva nada de RR. HH.
  const r = await reporteDiario(id, false)
  if (!r) return noEsta()
  // Del mismo envío va lo vigente: el código que se observó y se corrigió va con
  // su corrección, no con lo anulado; el anulado sin corrección no va. El que se
  // descarga va siempre, anulado o no, con su marca.
  const vigentes = await Promise.all(
    r.del_mismo_envio.map(async (h) => {
      const hermano = await reporteDiario(h.id, false)
      if (!hermano?.anulado_en) return hermano
      return hermano.corregido_por ? reporteDiario(hermano.corregido_por, false) : null
    }),
  )
  const todos = [r, ...vigentes.filter((h): h is ReporteDetalle => h !== null && h.anulado_en === null)].sort((a, b) =>
    a.codigo_interno.localeCompare(b.codigo_interno, 'es'),
  )
  const fotos = await Promise.all(todos.map((x) => fotosParaElPdf(x.fotos.map((f) => f.ruta))))

  const buffer = await renderToBuffer(
    <DocumentoReporteDiario
      logo={await logo}
      r={{
        fecha: r.fecha,
        area: r.area,
        asunto: r.asunto,
        descripcion: r.descripcion,
        subidoEn: r.creado_en,
        planSiguiente: r.plan_siguiente ?? todos.find((x) => x.plan_siguiente)?.plan_siguiente ?? null,
        codigos: todos.map((x, i) => codigoParaElPdf(x, fotos[i])),
      }}
    />,
  )
  const area = (r.area ?? 'supervision').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')
  // Dos reportes del mismo día y la misma área no bajan con el mismo nombre.
  const codigo = r.codigo_interno.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '')
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${verOBajar(request.url)}; filename="MW-Reporte-diario-${area || 'supervision'}-${r.fecha}-${codigo}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
