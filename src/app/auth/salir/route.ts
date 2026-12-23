import { NextResponse, type NextRequest } from 'next/server'

import { GALLETA_DEL_APARATO, leerLaGalleta } from '@/lib/dominio/avisos-celular'
import { createClient } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  const supabase = await createClient()

  // Si en este navegador se activaron los avisos, se sueltan antes de salir: en
  // un celular compartido, a quien entre después no le llegan los de quien
  // salió. La base solo quita el aparato si es de la cuenta de la sesión. Si
  // falla, se sale igual: salir no puede quedar trabado por esto.
  // Si no se pudo, la galleta se queda: al entrar la cuenta siguiente, la
  // pantalla suelta el aparato demostrando que lo tiene (`soltar_aparato_de_avisos`).
  const aparato = leerLaGalleta(request.cookies.get(GALLETA_DEL_APARATO)?.value)
  let soltado = false
  if (aparato) {
    const { data, error } = await Promise.resolve(supabase.rpc('quitar_aparato_de_avisos', { p_endpoint: aparato.endpoint })).catch(
      (e: unknown) => ({ data: null, error: e }),
    )
    // `false` sin error es que la base no lo encontró a nombre de la sesión (la
    // sesión ya había vencido, o lo quitó otro lado): no se sabe soltado.
    soltado = !error && data === true
  }

  await supabase.auth.signOut()
  const respuesta = NextResponse.redirect(new URL('/ingresar', request.url), { status: 303 })
  if (soltado) respuesta.cookies.delete(GALLETA_DEL_APARATO)
  // La sesión de este aparato se borra aquí pase lo que pase: con el pase vencido
  // y el servicio de cuentas caído, `signOut` vuelve sin haberla borrado, y en una
  // computadora compartida el siguiente entraba con ella.
  for (const { name } of request.cookies.getAll()) {
    if (/^sb-.+-auth-token/.test(name)) respuesta.cookies.delete(name)
  }
  return respuesta
}
