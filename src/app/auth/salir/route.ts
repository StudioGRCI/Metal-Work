import { NextResponse, type NextRequest } from 'next/server'

import { GALLETA_DEL_APARATO, leerLaGalleta } from '@/lib/dominio/avisos-celular'
import { createClient } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  const supabase = await createClient()

  // Si en este navegador se activaron los avisos, se sueltan antes de salir: en
  // un celular compartido, a quien entre después no le llegan los de quien
  // salió. La base solo quita el aparato si es de la cuenta de la sesión. Si
  // falla, se sale igual: salir no puede quedar trabado por esto.
  const aparato = leerLaGalleta(request.cookies.get(GALLETA_DEL_APARATO)?.value)
  if (aparato) {
    await Promise.resolve(supabase.rpc('quitar_aparato_de_avisos', { p_endpoint: aparato.endpoint })).catch(() => null)
  }

  await supabase.auth.signOut()
  const respuesta = NextResponse.redirect(new URL('/ingresar', request.url), { status: 303 })
  if (aparato) respuesta.cookies.delete(GALLETA_DEL_APARATO)
  return respuesta
}
