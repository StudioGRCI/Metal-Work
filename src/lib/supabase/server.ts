import 'server-only'

import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'

import type { Database } from '@/types/database'

import { vigilarElServicioDeCuentas } from './servicio-de-cuentas'

/**
 * Cliente de Supabase para Server Components, Server Actions y Route Handlers.
 * Debe crearse en cada petición: las cookies no se pueden compartir entre ellas.
 */
export async function createClient() {
  const cookieStore = await cookies()
  const servicio = vigilarElServicioDeCuentas()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: servicio.fetch },
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          if (servicio.borraPorUnaFalla(cookiesToSet)) return
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            )
          } catch {
            // Los Server Components no pueden escribir cookies. El proxy ya
            // refrescó la sesión; si no pudo y se refresca aquí, el pase nuevo se
            // pierde y el pedido siguiente vuelve a renovar el de antes.
          }
        },
      },
    },
  )
}
