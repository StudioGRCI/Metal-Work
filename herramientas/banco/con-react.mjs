/**
 * Que la prueba toque la pantalla cuando React ya la tomó.
 *
 * `networkidle` no quiere decir que la pantalla responda. Con la lista larga de
 * Tesorería del banco (más de 200 facturas que dejaron las corridas anteriores)
 * React todavía no había hidratado: el toque a «Registrar pago» caía antes que
 * él, se perdía y la ventana no se abría (2026-10-23). Se espera a que React
 * haya tomado cada control de <main>, no solo <main>: lo que llega en partes
 * (Suspense) se hidrata después, y una captura en ese momento le pone al campo
 * enfocado un `caret-color` que React no reconoce. Una pantalla sin <main>
 * espera a los controles de la página. Si la pantalla redirige ya en el
 * navegador, la espera vuelve a empezar en la página de llegada: tras ingresar
 * caía con «Execution context was destroyed» (vigésima pasada).
 *
 * Y a que se pinte lo que ya llegó. El menú sale primero y la pantalla llega
 * después: React la deja escondida al final de la página y la pone en su sitio
 * hasta 0,3 s más tarde, para no parpadear. En ese rato <main> tiene solo el
 * esqueleto, que ya está tomado, y la prueba leía cero filas donde había tres
 * (Tipo de cambio, 2026-12-23). Se mira con la página ya cargada entera: una
 * prueba que retiene una cuenta a propósito no se queda esperándola.
 */
export async function conReact(pagina, ms = 60000) {
  const limite = Date.now() + ms
  for (;;) {
    try {
      await pagina.waitForFunction(() => {
        const raiz = document.querySelector('main') ?? document.body
        if (!raiz) return false
        const tomado = (el) => Object.keys(el).some((k) => k.startsWith('__reactFiber'))
        return tomado(raiz) && [...raiz.querySelectorAll('button, input, select, textarea, a[href], summary')].every(tomado)
      }, null, { timeout: Math.max(1000, limite - Date.now()), polling: 100 })
      if (await pintarLoQueLlego(pagina)) continue
      // Lo hidratado se confirma en el cuadro siguiente.
      await pagina.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))))
      return
    } catch (e) {
      if (/Execution context was destroyed|navigat/i.test(e.message) && Date.now() < limite) {
        await pagina.waitForLoadState('domcontentloaded').catch(() => {})
        continue
      }
      const como = await pagina.evaluate(() => ({
        ruta: location.pathname + location.search,
        mains: document.querySelectorAll('main').length,
        claves: Object.keys(document.querySelector('main') ?? document.body ?? {}).join(',') || 'ninguna',
        estado: document.readyState,
      })).catch(() => null)
      throw new Error(`React no tomó la pantalla en ${ms / 1000} s: ${JSON.stringify(como)} (${e.message.split('\n')[0]})`)
    }
  }
}

/** Espera a que lo que ya llegó ocupe su sitio. Dice si algo cambió: hay que volver a esperar a React. */
async function pintarLoQueLlego(pagina) {
  const porPintar = () => document.readyState === 'complete' && document.querySelector('template[id^="B:"], div[hidden][id^="S:"]') !== null
  if (!(await pagina.evaluate(porPintar))) return false
  return pagina.waitForFunction(() => !document.querySelector('template[id^="B:"], div[hidden][id^="S:"]'), null, { timeout: 3000, polling: 50 })
    // Lo que no llega (la conexión se cortó) no se espera más: la prueba mira lo que hay.
    .then(() => true, () => false)
}

/** Cada `goto` y `reload` de la página espera a React (`conReact`). */
export function esperarReactAlNavegar(pagina) {
  for (const metodo of ['goto', 'reload']) {
    const original = pagina[metodo].bind(pagina)
    pagina[metodo] = async (...argumentos) => {
      const respuesta = await original(...argumentos)
      await conReact(pagina)
      return respuesta
    }
  }
  return pagina
}
