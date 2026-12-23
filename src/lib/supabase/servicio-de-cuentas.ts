import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js'

/**
 * El servicio de cuentas de Supabase dice quién es la persona en cada pedido.
 * Cuando tropieza —no contesta, 429 por demasiados pedidos, 5xx— no está
 * diciendo que la sesión no valga: dice que ahora no puede mirarla. Tratarlo
 * como «sin sesión» sacaba a la gente a la pantalla de ingreso en medio del
 * trabajo, también a quien no estaba haciendo nada, por el sondeo de cada
 * minuto (supervisión del 2026-12-23).
 */

/** Los estados con que el servicio dice que ahora no puede, no que la sesión no valga. */
const ahoraNoPuede = (estado: number | undefined) => estado === 429 || (estado ?? 0) >= 500

/**
 * Si el error de `getUser` es una falla del servicio y no de la sesión. Sin
 * cookie de sesión no hay falla posible: la biblioteca contesta «falta la
 * sesión» sin preguntar.
 */
export function esFallaDelServicio(error: unknown): boolean {
  if (!isAuthError(error)) return false
  // `AuthUnknownError`: contestó algo que no se entiende, como la página de
  // error de un intermediario en lugar de la respuesta del servicio.
  return isAuthRetryableFetchError(error) || error.name === 'AuthUnknownError' || ahoraNoPuede(error.status)
}

/** Cuánto se insiste en renovar un pase vencido antes de decir que el servicio falla. */
const INSISTIR_MS = 2_000

/**
 * El `fetch` del cliente de Supabase, que además lleva la cuenta de si el
 * servicio de cuentas está fallando. Es por el pase vencido (una pestaña que
 * quedó quieta más de una hora), que la biblioteca renueva antes de preguntar
 * quién es:
 *
 * - Si a esa renovación el servicio contesta 429, la biblioteca da la sesión por
 *   perdida y manda borrar sus cookies. Reintentar ya no servía: la persona
 *   quedaba fuera de verdad. `borraPorUnaFalla` lo reconoce.
 * - Si contesta 5xx o nada, la biblioteca insiste 25 s, el proxy primero y la
 *   pantalla después: 51 s en blanco antes de decir algo. Pasados dos segundos
 *   de fallas se le contesta 429, que es con lo que deja de insistir.
 */
export function vigilarElServicioDeCuentas() {
  let fallaDesde: number | null = null

  const pedir: typeof fetch = async (entrada, opciones) => {
    const direccion = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
    if (!direccion.includes('/auth/v1/')) return fetch(entrada, opciones)

    const respuesta = await fetch(entrada, opciones).catch((corte: unknown) => corte)
    if (respuesta instanceof Response && !ahoraNoPuede(respuesta.status)) {
      fallaDesde = null
      return respuesta
    }
    fallaDesde ??= Date.now()
    if (Date.now() - fallaDesde > INSISTIR_MS) {
      return Response.json({ message: 'El servicio de cuentas no contesta.' }, { status: 429 })
    }
    if (respuesta instanceof Response) return respuesta
    throw respuesta
  }

  return {
    fetch: pedir,
    /** Si estas cookies solo borran la sesión, y el motivo es que el servicio falló. */
    borraPorUnaFalla: (cookies: { value: string }[]) => fallaDesde !== null && cookies.every(({ value }) => !value),
  }
}
