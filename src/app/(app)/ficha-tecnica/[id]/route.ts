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
 * migración 20261203300000): quien abre la OT, el Tramitador, los supervisores
 * de Acabados y de Producción y la Gerencia de Producción. Solo la ficha: el PDF
 * de la orden no sale por aquí.
 */
const escapar = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

const COMO_SEGUIR = 'Cierra esta pestaña y recarga la pantalla desde la que lo abriste.'

/**
 * El aviso de que no abrió, como página y no como texto suelto: quien lo abre
 * aparte (Ctrl y clic, «Abrir aparte») lo lee en otra pestaña, y en el teléfono
 * un texto sin `viewport` sale en letra de seis píxeles. Esa pestaña no tiene
 * pantalla anterior: se cierra. El visor de archivos lee solo el motivo (`data-motivo`).
 */
const aviso = (mensaje: string, status: number) =>
  new NextResponse(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>Ficha técnica</title></head><body style="font: 16px/1.5 system-ui, sans-serif; margin: 0; padding: 24px; max-width: 34rem"><h1 style="font-size: 18px; margin: 0 0 8px">No se abrió el archivo</h1><p style="margin: 0"><span data-motivo>${escapar(mensaje)}</span> ${COMO_SEGUIR}</p></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
  )

export async function GET(_request: Request, context: RouteContext<'/ficha-tecnica/[id]'>) {
  await exigirPermiso([...PERMISOS_VER_FICHA])
  const { id } = await context.params
  if (!z.guid().safeParse(id).success) return aviso('Este archivo de la ficha técnica no está disponible.', 404)
  const supabase = await createClient()
  const { data: fila, error } = await supabase
    .from('ot_adjuntos')
    .select('ruta_storage, nombre_archivo')
    .eq('id', id)
    .eq('tipo', 'FICHA_VEHICULO')
    .maybeSingle()
  if (error) {
    console.error('Ficha técnica: no se pudo leer la fila del archivo.', error.message)
    return aviso('No se pudo leer la ficha técnica.', 500)
  }
  if (!fila) return aviso('Este archivo ya no está en la ficha técnica: Diseño lo quitó, o no es de tu puesto.', 404)

  const { data: enlace, error: errorDelEnlace } = await supabase.storage.from('adjuntos-ot').createSignedUrl(fila.ruta_storage, 300)
  if (!enlace?.signedUrl) {
    console.error('Ficha técnica: no se pudo firmar el enlace del archivo.', errorDelEnlace?.message)
    return aviso(`No se pudo abrir ${fila.nombre_archivo}.`, 502)
  }
  return NextResponse.redirect(enlace.signedUrl, 303)
}
