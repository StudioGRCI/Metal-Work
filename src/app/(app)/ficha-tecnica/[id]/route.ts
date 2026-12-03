import { NextResponse } from 'next/server'
import { z } from 'zod'

import { PERMISOS_VER_FICHA } from '@/lib/dominio/ficha-tecnica'
import { exigirPermiso } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Abrir un archivo de la ficha técnica de una unidad (medidas generales o
 * vistas). El enlace firmado se pide en el momento del toque y no al pintar la
 * pantalla: el Tramitador y el supervisor la dejan abierta toda la mañana, y un
 * enlace de hace diez minutos ya no abriría. Quién lo abre lo deciden la
 * política de `ot_adjuntos` y la de su archivo (`puede_ver_ficha_tecnica`,
 * migración 20261203300000): quien abre la OT, el Tramitador y los supervisores
 * de Acabados y de Producción. Solo la ficha: el PDF de la orden no sale por aquí.
 */
const texto = (mensaje: string, status: number) =>
  new NextResponse(mensaje, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } })

export async function GET(_request: Request, context: RouteContext<'/ficha-tecnica/[id]'>) {
  await exigirPermiso([...PERMISOS_VER_FICHA])
  const { id } = await context.params
  if (!z.guid().safeParse(id).success) return texto('Este archivo de la ficha técnica no está disponible.', 404)
  const supabase = await createClient()
  const { data: fila, error } = await supabase
    .from('ot_adjuntos')
    .select('ruta_storage, nombre_archivo')
    .eq('id', id)
    .eq('tipo', 'FICHA_VEHICULO')
    .maybeSingle()
  if (error) return texto('No se pudo leer la ficha técnica. Vuelve a intentar en un momento.', 500)
  // Texto llano y no JSON: es lo que ve quien tocó el archivo en una pantalla vieja.
  if (!fila) return texto('Este archivo ya no está en la ficha técnica: Diseño lo quitó, o no es de tu puesto. Vuelve a la pantalla anterior y recárgala.', 404)

  const { data: enlace } = await supabase.storage.from('adjuntos-ot').createSignedUrl(fila.ruta_storage, 300)
  if (!enlace?.signedUrl) return texto(`No se pudo abrir ${fila.nombre_archivo}. Vuelve a intentar en un momento.`, 502)
  return NextResponse.redirect(enlace.signedUrl, 303)
}
