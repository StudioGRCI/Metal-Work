import type { NextRequest } from 'next/server'

import { actualizarSesion } from '@/lib/supabase/sesion-proxy'

/**
 * Se ejecuta antes de cada navegación: refresca el token de Supabase y manda a
 * ingresar a quien no trae sesión. No es la barrera: quién es lo comprueba cada
 * pantalla (`exigirSesion`). En Next 16 esta convención se llama "proxy".
 */
export default async function proxy(request: NextRequest) {
  return actualizarSesion(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw\\.js|sin-conexion\\.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
