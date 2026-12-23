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

/** Lo mismo, en la respuesta: el servicio siempre contesta JSON. */
const noPudo = (respuesta: Response) =>
  ahoraNoPuede(respuesta.status) || (!respuesta.ok && !respuesta.headers.get('content-type')?.includes('json'))

const direccionDe = (entrada: Parameters<typeof fetch>[0]) =>
  typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url

/** La renovación del pase vencido, el único pedido cuya falla le cuesta la sesión a la persona. */
const esRenovacion = (direccion: string) => direccion.includes('/auth/v1/token?grant_type=refresh_token')

/** Cuánto se insiste en renovar un pase vencido antes de decir que el servicio falla. */
const INSISTIR_MS = 2_000
/** Y cuánto se espera cada respuesta del servicio, que normalmente llega en milisegundos. */
const ESPERAR_MS = 5_000

/**
 * El `fetch` del cliente de Supabase en el servidor. Es por el pase vencido (una
 * pestaña que quedó quieta más de una hora), que la biblioteca renueva antes de
 * preguntar quién es:
 *
 * - Si a esa renovación el servicio contesta 429, la biblioteca da la sesión por
 *   perdida y manda borrar sus cookies. Reintentar ya no servía: la persona
 *   quedaba fuera de verdad. `borraPorUnaFalla` lo reconoce.
 * - Si contesta 5xx o nada, la biblioteca insiste 25 s, el proxy primero y la
 *   pantalla después: 51 s en blanco antes de decir algo. Pasados dos segundos
 *   de fallas se le contesta 429, que es con lo que deja de insistir.
 */
export function vigilarElServicioDeCuentas() {
  let sinRenovarDesde: number | null = null

  const pedir: typeof fetch = async (entrada, opciones) => {
    const direccion = direccionDe(entrada)
    if (!direccion.includes('/auth/v1/')) return fetch(entrada, opciones)
    const conTope = { ...opciones, signal: opciones?.signal ?? AbortSignal.timeout(ESPERAR_MS) }
    if (!esRenovacion(direccion)) return fetch(entrada, conTope)

    sinRenovarDesde ??= Date.now()
    const respuesta = await fetch(entrada, conTope).catch((corte: unknown) => corte)
    if (respuesta instanceof Response && !noPudo(respuesta)) {
      sinRenovarDesde = null
      return respuesta
    }
    if (Date.now() - sinRenovarDesde > INSISTIR_MS) {
      return Response.json({ message: 'El servicio de cuentas no contesta.' }, { status: 429 })
    }
    if (respuesta instanceof Response) return respuesta
    throw respuesta
  }

  return {
    fetch: pedir,
    /** Si estas cookies solo borran la sesión, y el motivo es que no se pudo renovar. */
    borraPorUnaFalla: (cookies: { value: string }[]) =>
      sinRenovarDesde !== null && cookies.every(({ value }) => !value),
  }
}

/**
 * El `fetch` del cliente del navegador, que renueva el pase por su cuenta: la
 * falla del servicio le llega siempre como un 503, con el que la biblioteca
 * vuelve a intentarlo más tarde en vez de borrar la sesión.
 */
export const renovarSinPerderLaSesion: typeof fetch = async (entrada, opciones) => {
  const respuesta = await fetch(entrada, opciones)
  if (!esRenovacion(direccionDe(entrada)) || !noPudo(respuesta)) return respuesta
  return Response.json({ message: 'El servicio de cuentas no contesta.' }, { status: 503 })
}
