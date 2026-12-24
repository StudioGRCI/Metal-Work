/**
 * La red quieta, sin colgarse. Con Next 16, Chromium deja a veces para
 * Playwright una precarga del menú «abierta» para siempre: la que el enrutador
 * abandonó al cambiar de página, sin respuesta ni error, aunque el servidor la
 * contesta en milisegundos y el socket ya está cerrado. `networkidle` no llega
 * nunca y el `goto` con `waitUntil: 'networkidle'` muere a los 30 s, en una de
 * cada tres o cuatro navegaciones.
 *
 * Se espera la carga completa y, a lo sumo diez segundos, la red quieta: es una
 * espera, no una comprobación. Lo que la pantalla debe mostrar lo comprueba
 * cada recorrido después.
 */
const TOPE = 10000

export const quieta = (pagina, tope = TOPE) => pagina.waitForLoadState('networkidle', { timeout: tope }).catch(() => {})

/** Abre la dirección completa (con su `BASE`) y devuelve la respuesta, como `goto`. */
export async function abrir(pagina, url, tope = TOPE) {
  const respuesta = await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina, tope)
  return respuesta
}

export async function recargar(pagina, tope = TOPE) {
  const respuesta = await pagina.reload({ waitUntil: 'load' })
  await quieta(pagina, tope)
  return respuesta
}
