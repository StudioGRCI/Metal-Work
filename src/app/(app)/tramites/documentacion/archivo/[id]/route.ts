import { NextResponse } from 'next/server'
import { z } from 'zod'

import { BUCKET_DOCUMENTOS_UNIDAD, PERMISOS_DOCUMENTACION } from '@/lib/dominio/documentacion-unidad'
import { exigirPermiso } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Abrir un documento de la unidad. El enlace firmado se pide en el momento del
 * toque y no al pintar la ficha: la pantalla queda abierta toda la mañana, y
 * un enlace de hace una hora ya no abriría. Quién lo ve lo deciden la política
 * de `unidad_documentos` y la de su archivo en Storage (migración
 * 20261216200000). Si no se puede, vuelve a la lista con un aviso: «Ver» abre
 * otra pestaña, y un error suelto ahí no decía qué pasó ni cómo seguir.
 */
export async function GET(request: Request, context: RouteContext<'/tramites/documentacion/archivo/[id]'>) {
  await exigirPermiso([...PERMISOS_DOCUMENTACION])
  const { id } = await context.params
  const fallo = (unidad?: string) =>
    NextResponse.redirect(new URL(unidad ? `/tramites/documentacion/${unidad}?archivo=fallo` : '/tramites/documentacion', request.url), 303)
  if (!z.guid().safeParse(id).success) return fallo()
  const supabase = await createClient()
  const { data: documento, error } = await supabase.from('unidad_documentos').select('unidad_id, archivo_ruta').eq('id', id).maybeSingle()
  if (error || !documento) return fallo()

  const { data: enlace } = await supabase.storage.from(BUCKET_DOCUMENTOS_UNIDAD).createSignedUrl(documento.archivo_ruta, 300)
  if (!enlace?.signedUrl) return fallo(documento.unidad_id)
  return NextResponse.redirect(enlace.signedUrl, 303)
}
