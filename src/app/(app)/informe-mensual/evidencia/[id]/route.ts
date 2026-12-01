import { NextResponse } from 'next/server'
import { z } from 'zod'

import { BUCKET_INFORMES } from '@/lib/dominio/informes'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Abrir un archivo de evidencia del informe mensual. El enlace firmado se pide
 * en el momento del toque, no al pintar el informe: un enlace de hace una hora
 * ya no abriría. Quién lo ve lo deciden la política de
 * `informe_mensual_archivos` y la de su archivo en Storage (migración
 * 20261201300000): el jefe del área, RR. HH., Gerencia y el administrador. Si
 * no se puede, vuelve al informe con un aviso, o a «Mi informe mensual» si ni
 * el informe se puede leer.
 */
export async function GET(request: Request, context: RouteContext<'/informe-mensual/evidencia/[id]'>) {
  const perfil = await exigirSesion()
  const { id } = await context.params
  const volver = (ruta: string) => NextResponse.redirect(new URL(ruta, request.url), 303)
  if (!z.guid().safeParse(id).success) return volver('/mi-informe?evidencia=fallo')
  const supabase = await createClient()
  const { data: archivo, error } = await supabase
    .from('informe_mensual_archivos')
    .select('archivo_ruta, archivo_nombre, informe:informes_mensuales!informe_mensual_archivos_informe_id_fkey(id, area:areas!informes_mensuales_area_id_fkey(jefe_id))')
    .eq('id', id)
    .maybeSingle()
  if (error || !archivo) return volver('/mi-informe?evidencia=fallo')
  const informe = archivo.informe as unknown as { id: string; area: { jefe_id: string | null } } | null
  const deVuelta = informe
    ? informe.area?.jefe_id === perfil.id
      ? `/mi-informe/${informe.id}?evidencia=fallo`
      : `/rrhh/informes/${informe.id}?evidencia=fallo`
    : '/mi-informe?evidencia=fallo'

  const { data: enlace } = await supabase.storage
    .from(BUCKET_INFORMES)
    .createSignedUrl(archivo.archivo_ruta, 300, archivo.archivo_ruta.endsWith('.xlsx') ? { download: archivo.archivo_nombre ?? true } : undefined)
  if (!enlace?.signedUrl) return volver(deVuelta)
  return NextResponse.redirect(enlace.signedUrl, 303)
}
