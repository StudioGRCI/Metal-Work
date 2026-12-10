import { NextResponse, type NextRequest } from 'next/server'

import { estadoDeCuentaContratistas } from '@/lib/datos/subcontratos'
import { generarEstadoDeCuentaContratistas } from '@/lib/documentos/excel-estado-de-cuenta-contratistas'
import { hoyLima } from '@/lib/format'
import { PERMISOS_DE_LA_LISTA } from '@/lib/dominio/subcontratos'
import { exigirPermiso } from '@/lib/sesion'

/**
 * Un día de verdad: «2026-02-31» pasaba por `Date.parse` y Postgres lo rechazaba
 * con un 500, y el año 0000 también, que Postgres no tiene.
 */
const esDia = (v: string | null): v is string =>
  v !== null && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= '2000-01-01' && !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v

/**
 * El ESTADO DE CUENTA GENERAL CONTRATISTAS en Excel, con el modelo de la empresa:
 * los subcontratos de mano de obra a una fecha de corte (`corte`, hoy si no se
 * dice), con su avance y lo pagado. Quién lo lee lo decide la base, como la
 * lista: RR. HH., y quien consulta los subcontratos.
 */
export async function GET(pedido: NextRequest) {
  // Los mismos de la lista, que son los de la política de la tabla.
  await exigirPermiso(PERMISOS_DE_LA_LISTA)
  const hoy = hoyLima()
  const pedida = pedido.nextUrl.searchParams.get('corte')
  // Nunca después de hoy: el avance y los pagos de mañana no existen todavía.
  const corte = esDia(pedida) && pedida <= hoy ? pedida : hoy
  const antes = new Date(Date.parse(`${corte}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10)
  const filas = await estadoDeCuentaContratistas(corte)
  const contenido = await generarEstadoDeCuentaContratistas({ filas, corte, antes })
  return new NextResponse(new Uint8Array(contenido), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="MW-Estado-de-cuenta-contratistas-${corte}.xlsx"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
