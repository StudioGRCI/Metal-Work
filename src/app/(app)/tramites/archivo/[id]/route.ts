import { NextResponse } from 'next/server'
import { z } from 'zod'

import { BUCKET_TRAMITES, PERMISOS_TRAMITES } from '@/lib/dominio/tramites'
import { exigirPermiso } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Abrir un archivo del expediente de un trámite. El enlace firmado se pide en
 * el momento del toque y no al pintar la ficha: quien lleva los trámites deja
 * la pantalla abierta toda la mañana, y un enlace de hace una hora ya no
 * abriría. Quién lo ve lo deciden la política de `tramite_archivos` y la de su
 * archivo en Storage (migración 20261127002000): quien ve el trámite; los
 * retirados, solo quien ve todos. Si no se puede, vuelve a la lista con un
 * aviso: el visor de archivos lo entiende y dice que no está disponible, y quien lo
 * abrió aparte (Ctrl y clic) no se queda con un texto suelto sin saber qué pasó
 * ni cómo seguir (como la cotización).
 */
export async function GET(request: Request, context: RouteContext<'/tramites/archivo/[id]'>) {
  // Los mismos permisos que la lista a la que vuelve si falla.
  await exigirPermiso([...PERMISOS_TRAMITES])
  const { id } = await context.params
  const fallo = () => NextResponse.redirect(new URL('/tramites?archivo=fallo', request.url), 303)
  if (!z.guid().safeParse(id).success) return fallo()
  const supabase = await createClient()
  const { data: archivo, error } = await supabase.from('tramite_archivos').select('archivo_ruta').eq('id', id).maybeSingle()
  if (error || !archivo) return fallo()

  const { data: enlace } = await supabase.storage.from(BUCKET_TRAMITES).createSignedUrl(archivo.archivo_ruta, 300)
  if (!enlace?.signedUrl) return fallo()
  return NextResponse.redirect(enlace.signedUrl, 303)
}
