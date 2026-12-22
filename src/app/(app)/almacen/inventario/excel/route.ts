import { NextRequest, NextResponse } from 'next/server'

import { inventarioParaCompartir } from '@/lib/datos/inventario'
import { generarInventarioExcel } from '@/lib/documentos/excel-almacen'
import { nombreDelArchivo, queSeComparte } from '@/lib/dominio/inventario'
import { hoyLima } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

/**
 * Una familia del inventario en Excel, con el filtro de la pantalla (entrega 3
 * del plan del 2026-12-09). La baja quien ve el inventario (`almacen.ver`),
 * igual que la pantalla; sin precios.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso('almacen.ver')
  const r = await inventarioParaCompartir(Object.fromEntries(request.nextUrl.searchParams), { conProveedor: true })
  if (!r) return NextResponse.json({ error: 'Esa familia no está en el inventario.' }, { status: 404 })
  const { familia, detalle } = queSeComparte(r)

  const archivo = await generarInventarioExcel({
    familia: familia.toLocaleUpperCase('es-PE'),
    detalle,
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
      proveedor: m.proveedor?.nombre ?? null,
      proveedorSegun: m.proveedor ? (m.proveedor.orden ?? 'Almacén') : null,
    })),
    generadoEn: new Date(),
    generadoPor: `${perfil.nombres} ${perfil.apellidos}`.trim(),
  })
  return new NextResponse(new Uint8Array(archivo), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombreDelArchivo(r, hoyLima(), 'xlsx')}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
