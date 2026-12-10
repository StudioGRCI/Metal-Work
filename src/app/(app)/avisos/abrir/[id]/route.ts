import { NextResponse } from 'next/server'
import { z } from 'zod'

import { destinoAviso } from '@/lib/dominio/destino-aviso'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Adonde lleva el aviso que se toca en el celular (migración 20261209100000):
 * lo marca leído y abre su pantalla, como tocarlo en la campana. El id va en la
 * ruta y no en `?id=`: sin sesión, el proxy manda a ingresar y vuelve aquí con
 * la ruta, no con lo de después del «?».
 *
 * Solo encuentra los avisos de la cuenta de la sesión (la política de
 * `notificaciones`). El de otra cuenta, el que ya no existe o un id que no es
 * id llevan a la lista de avisos, sin error: es lo que se abre al tocar uno
 * viejo después de cambiar de cuenta en el celular.
 */
export async function GET(request: Request, context: RouteContext<'/avisos/abrir/[id]'>) {
  await exigirSesion()
  const { id } = await context.params
  const lista = new URL('/avisos', request.url)
  if (!z.guid().safeParse(id).success) return NextResponse.redirect(lista, 303)

  const supabase = await createClient()
  // Primero se lee (también si ya estaba leído), después se marca. Si la base
  // no contesta, la lista: ahí el aviso sigue, y se abre desde ella.
  const { data: aviso, error } = await supabase.from('notificaciones').select('ruta, origen_id, leida_en').eq('id', id).maybeSingle()
  if (error || !aviso) return NextResponse.redirect(lista, 303)
  if (!aviso.leida_en) {
    const marcado = await supabase.from('notificaciones').update({ leida_en: new Date().toISOString() }).eq('id', id).is('leida_en', null)
    if (marcado.error) console.error(`No se pudo marcar leído el aviso ${id}: ${marcado.error.message}`)
  }
  const destino = destinoAviso(aviso.ruta, aviso.origen_id)
  return NextResponse.redirect(destino ? new URL(destino, request.url) : lista, 303)
}
