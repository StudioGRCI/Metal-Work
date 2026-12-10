/**
 * Lo que comparten el navegador y el servidor para los avisos en el celular
 * (migración 20261209100000).
 *
 * La clave pública VAPID dice a Google y a Apple que los avisos de este sistema
 * los firma la función `avisos-al-celular`, que tiene la privada en sus
 * secretos de Supabase. La pública no es secreta: el navegador la necesita
 * para pedir la dirección del aparato. Si un día se cambia el par, los
 * aparatos activados con la anterior dejan de recibir hasta activarlos otra vez.
 */
export const CLAVE_PUBLICA_AVISOS =
  'BHQ9i8xXAgbF7tsZMorZcGsXGX87z00-MwdMPSCKJlILfJPcwrHA7Gw2FxxtxQRAhT5dFqW6jjySfixAkxKQ6fY'

/**
 * La galleta que dice qué aparato activó quién en este navegador. La escribe
 * el navegador al activar y la lee `/auth/salir`, que suelta el aparato antes
 * de cerrar la sesión: en un celular compartido, al salir no le siguen llegando
 * a ese celular los avisos de quien salió.
 */
export const GALLETA_DEL_APARATO = 'mw-avisos-aparato'

/** El valor de la galleta: de qué cuenta y a qué dirección. */
export function valorDeLaGalleta(usuario: string, endpoint: string) {
  return encodeURIComponent(`${usuario}|${endpoint}`)
}

export function leerLaGalleta(valor: string | undefined | null): { usuario: string; endpoint: string } | null {
  if (!valor) return null
  let claro: string
  try {
    claro = decodeURIComponent(valor)
  } catch {
    return null
  }
  const corte = claro.indexOf('|')
  if (corte <= 0) return null
  const endpoint = claro.slice(corte + 1)
  if (!endpoint.startsWith('https://')) return null
  return { usuario: claro.slice(0, corte), endpoint }
}

/** La clave en base64url, como la pide `pushManager.subscribe`. */
export function claveEnBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const relleno = '='.repeat((4 - (base64url.length % 4)) % 4)
  const binario = atob((base64url + relleno).replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(new ArrayBuffer(binario.length))
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return bytes
}

/** Cómo se reconoce el aparato en la lista: «Android · Chrome», «iPhone · app instalada». */
export function nombreDelAparato(agente: string, instalada: boolean): string {
  const sistema = /iphone/i.test(agente)
    ? 'iPhone'
    : /ipad/i.test(agente)
      ? 'iPad'
      : /android/i.test(agente)
        ? 'Android'
        : /windows/i.test(agente)
          ? 'Windows'
          : /mac os/i.test(agente)
            ? 'Mac'
            : 'Otro equipo'
  if (instalada) return `${sistema} · app instalada`
  const navegador = /edg\//i.test(agente)
    ? 'Edge'
    : /samsungbrowser/i.test(agente)
      ? 'Samsung Internet'
      : /firefox|fxios/i.test(agente)
        ? 'Firefox'
        : /chrome|crios/i.test(agente)
          ? 'Chrome'
          : /safari/i.test(agente)
            ? 'Safari'
            : 'navegador'
  return `${sistema} · ${navegador}`
}
