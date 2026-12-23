import { NextResponse } from 'next/server'
import sharp from 'sharp'
import { z } from 'zod'

import { ANCHOS_DE_MINIATURA, BUCKET_IMAGENES_CODIGO, type TamanoDeMiniatura } from '@/lib/dominio/imagen-de-codigo'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * La imagen del diseño de un código interno, achicada para el cuadro donde se
 * pinta. Las listas bajaban la entera (2000 px) para un cuadro de 80 px, y de
 * nuevo en cada visita, porque el enlace firmado cambia; con la señal del taller
 * se notaba. Aquí el enlace es siempre el mismo y el archivo de una imagen no
 * cambia nunca (la que se cambia es otra, con otro id): el navegador la guarda.
 *
 * Quién la ve lo deciden la política de `codigo_imagenes` y la de su bucket
 * (`ve_imagen_de_codigos`), con la sesión de quien la pide. Lo guardado vale para
 * esa sesión (`Vary: Cookie`): si en la misma computadora entra otra cuenta, el
 * navegador vuelve a preguntar, y se contesta 304 solo si ella también la ve.
 */
export async function GET(peticion: Request, contexto: RouteContext<'/codigos-internos/imagen/[id]'>) {
  await exigirSesion()
  const { id } = await contexto.params
  const tamano = new URL(peticion.url).searchParams.get('tamano') ?? 'chica'
  if (!z.guid().safeParse(id).success || !Object.hasOwn(ANCHOS_DE_MINIATURA, tamano)) {
    return NextResponse.json({ error: 'El diseño no existe.' }, { status: 404 })
  }
  const lado = ANCHOS_DE_MINIATURA[tamano as TamanoDeMiniatura]
  const guardar = {
    'Cache-Control': 'private, max-age=2592000, immutable',
    Vary: 'Cookie',
    ETag: `"${id}-${tamano}"`,
  }
  const db = await createClient()
  const { data: imagen, error } = await db.from('codigo_imagenes').select('ruta').eq('id', id).maybeSingle()
  if (error) {
    console.error('Imagen de un código: no se pudo leer su fila.', error.message)
    return NextResponse.json({ error: 'No se pudo consultar el diseño.' }, { status: 500 })
  }
  if (!imagen) return NextResponse.json({ error: 'El diseño no existe o no es de tu puesto.' }, { status: 404 })
  if (peticion.headers.get('if-none-match')?.includes(guardar.ETag)) return new NextResponse(null, { status: 304, headers: guardar })
  const archivo = await db.storage.from(BUCKET_IMAGENES_CODIGO).download(imagen.ruta)
  if (archivo.error || !archivo.data) {
    console.error('Imagen de un código: no se pudo bajar de Storage.', archivo.error?.message)
    return NextResponse.json({ error: 'No se pudo abrir la imagen.' }, { status: 502 })
  }
  try {
    const chica = await sharp(Buffer.from(await archivo.data.arrayBuffer()))
      .rotate()
      .resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true })
      // Achicada dos veces (aquí y en el cuadro), la línea fina de un plano salía gris.
      .sharpen({ sigma: 1 })
      .webp({ quality: 82 })
      .toBuffer()
    return new NextResponse(new Uint8Array(chica), {
      headers: {
        'Content-Type': 'image/webp',
        'Content-Disposition': 'inline',
        ...guardar,
      },
    })
  } catch (e) {
    // El archivo no es una imagen que se pueda leer: el cuadro lo dice con su ícono.
    console.error('Imagen de un código: no se pudo achicar.', e)
    return NextResponse.json({ error: 'No se pudo abrir la imagen.' }, { status: 422 })
  }
}
