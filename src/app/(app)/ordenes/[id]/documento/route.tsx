import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { documentoDeLaOt } from '@/lib/datos/documento-ot'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoOrdenDeTrabajo } from '@/lib/documentos/orden-de-trabajo'
import { ordenDeTrabajoEnExcel, ordenDeTrabajoEnWord } from '@/lib/documentos/orden-de-trabajo-archivos'
import { soloVeLaOrdenEnPapel, trabajaPorCodigo } from '@/lib/dominio/acceso-orden'
import { verOBajar } from '@/lib/dominio/archivos'
import { fechaHora } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

const TIPO = {
  pdf: { contenido: 'application/pdf', extension: 'pdf' },
  word: { contenido: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: 'docx' },
  excel: { contenido: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
} as const

/**
 * La OT para descargar, en PDF, Word o Excel (observaciones de Administración,
 * pedido 6, 2026-12-10). La baja quien abre la OT, con lo que ve en ella: cada
 * lectura pasa por su RLS, y lo comercial va solo a quien lo ve en la pantalla
 * (`documentoDeLaOt`). Quien trabaja por código y el colaborador de Diseño, que
 * no abren la OT entera, no la bajan.
 */
export async function GET(request: NextRequest, context: RouteContext<'/ordenes/[id]/documento'>) {
  const perfil = await exigirPermiso('ordenes.ver')
  if (trabajaPorCodigo(perfil) || soloVeLaOrdenEnPapel(perfil)) {
    return NextResponse.json({ error: 'Tu puesto no descarga la orden de trabajo.' }, { status: 403 })
  }
  const formato = request.nextUrl.searchParams.get('formato')
  if (formato !== 'pdf' && formato !== 'word' && formato !== 'excel') {
    return NextResponse.json({ error: 'Elige si la orden sale en PDF, Word o Excel.' }, { status: 400 })
  }
  const { id } = await context.params
  const logo = leerLogoDocumento()
  const ot = await documentoDeLaOt(id, perfil)
  if (!ot) return NextResponse.json({ error: 'No se encontró la orden de trabajo.' }, { status: 404 })

  const ahora = new Date()
  const generado = fechaHora(ahora.toISOString())
  const generadoPor = `${perfil.nombres} ${perfil.apellidos}`.trim()
  const archivo =
    formato === 'pdf'
      ? await renderToBuffer(<DocumentoOrdenDeTrabajo ot={ot} logo={await logo} generado={generado} generadoPor={generadoPor} />)
      : formato === 'word'
        ? await ordenDeTrabajoEnWord(ot, await logo, generado, generadoPor)
        : await ordenDeTrabajoEnExcel(ot, await logo, ahora, generado, generadoPor)

  // El número va tal cual en el nombre del archivo, sin lo que un sistema de
  // archivos no acepta.
  const nombre = `MW-OT-${ot.numero.replace(/[^0-9A-Za-z_-]+/g, '-')}.${TIPO[formato].extension}`
  return new NextResponse(new Uint8Array(archivo), {
    headers: {
      'Content-Type': TIPO[formato].contenido,
      // `?ver=1` la abre en el navegador («Abrir aparte» del visor): sin él, la
      // pestaña nueva quedaba en blanco y el archivo caía en descargas. Solo el PDF.
      'Content-Disposition': `${formato === 'pdf' ? verOBajar(request.url) : 'attachment'}; filename="${nombre}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
