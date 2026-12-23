import { NextResponse } from 'next/server'
import { z } from 'zod'

import { BUCKET_IMAGENES_CODIGO } from '@/lib/dominio/imagen-de-codigo'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Abrir el PDF completo del diseño de un código interno. El enlace firmado se
 * pide en el momento del toque, como el de los planos (`/planos/archivo`): la
 * ficha queda abierta toda la mañana y un enlace de hace una hora ya no abriría.
 * Quién lo abre lo decide la política del bucket (`ve_pdf_de_codigos`): quien ve
 * solo la imagen recibe que no es de su puesto.
 */
export async function GET(_peticion: Request, contexto: RouteContext<'/codigos-internos/imagen/[id]/pdf'>) {
  await exigirSesion()
  const { id } = await contexto.params
  const noEsta = () => NextResponse.json({ error: 'El PDF de este diseño no existe o no es de tu puesto.' }, { status: 404 })
  if (!z.guid().safeParse(id).success) return noEsta()
  const db = await createClient()
  const [{ data: diseno, error }, { data: puede, error: sinSaber }] = await Promise.all([
    db.from('codigo_imagenes').select('pdf_ruta').eq('id', id).maybeSingle(),
    db.rpc('ve_pdf_de_codigos'),
  ])
  if (error || sinSaber) {
    console.error('PDF del diseño de un código: no se pudo leer su fila.', (error ?? sinSaber)?.message)
    return NextResponse.json({ error: 'No se pudo consultar el PDF del diseño.' }, { status: 500 })
  }
  if (!diseno?.pdf_ruta || puede !== true) return noEsta()
  const { data: enlace } = await db.storage.from(BUCKET_IMAGENES_CODIGO).createSignedUrl(diseno.pdf_ruta, 300)
  if (!enlace?.signedUrl) return NextResponse.json({ error: 'No se pudo abrir el PDF del diseño. Vuelve a intentar.' }, { status: 502 })
  return NextResponse.redirect(enlace.signedUrl, 303)
}
