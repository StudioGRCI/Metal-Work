import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { inventarioParaCompartir } from '@/lib/datos/inventario'
import { DocumentoInventario } from '@/lib/documentos/inventario'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { nombreDelArchivo, queSeComparte } from '@/lib/dominio/inventario'
import { fechaHora, hoyLima } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

/**
 * Una familia del inventario en PDF, con el filtro de la pantalla, para
 * compartirla (entrega 3 del plan del 2026-12-09). La baja quien ve el
 * inventario (`almacen.ver`), igual que la pantalla; sin precios.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso('almacen.ver')
  const logo = leerLogoDocumento()
  const r = await inventarioParaCompartir(Object.fromEntries(request.nextUrl.searchParams), { conProveedor: false })
  if (!r) return NextResponse.json({ error: 'Esa familia no está en el inventario.' }, { status: 404 })
  const { familia, detalle } = queSeComparte(r)

  const buffer = await renderToBuffer(
    <DocumentoInventario
      logo={await logo}
      inv={{
        familia: familia.toLocaleUpperCase('es-PE'),
        detalle,
        conSubfamilia: r.sub === null,
        generado: fechaHora(new Date()),
        generadoPor: `${perfil.nombres} ${perfil.apellidos}`.trim(),
        materiales: r.orden.map((m) => ({
          codigo: m.codigo,
          descripcion: m.descripcion,
          unidad: m.unidad,
          subfamilia: m.subfamilia,
          existencia: m.existencia,
          libre: m.libre,
          separado: m.separado,
          codigos: m.porCodigo.map((c) => c.codigo),
          stockMinimo: m.stockMinimo,
        })),
      }}
    />,
  )
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${nombreDelArchivo(r, hoyLima(), 'pdf')}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
