/**
 * Una ventana larga se queda en su sitio al rodarla, en el teléfono (390, y
 * acostado) y en el monitor (1440, y 1366 con poco alto).
 *
 * Los textos que solo lee el lector de pantalla van en absoluto; si el contenido
 * de la ventana no los contiene, miden desde el fondo gris, que crece lo que mide
 * el contenido entero y se puede rodar: al bajar por la OC directa en el teléfono,
 * la ventana se iba hacia arriba (2026-12-23). Abre cada ventana con la cuenta del
 * puesto que la usa, rueda hasta el final con la rueda del ratón y mira que:
 *
 *   1. El fondo no se pueda rodar.
 *   2. La ventana no se haya movido ni se salga de la pantalla.
 *   3. Su último botón se vea entero.
 *
 * Solo mira: no envía nada. Variables: BANCO_CLAVE, BASE (http://localhost:3111).
 */
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}

/** Las ventanas más largas de cada puesto: [cuenta, pantalla, botón que la abre]. */
const VENTANAS = [
  ['logistica', '/compras/ordenes', 'Nueva OC directa'],
  ['logistica', '/compras/servicios', 'Nueva orden de servicio'],
  ['rrhh', '/compras/mi-area', 'Nueva OC de tu área'],
  ['almacen', '/almacen/compras?vista=pendientes', 'Anotar'],
  ['almacen', '/almacen/inventario?vista=repetidos', 'Son el mismo'],
]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function mirar(cuenta, viewport) {
  const contexto = await navegador.newContext({ viewport, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${cuenta}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }),
    pagina.click('button[type="submit"]'),
  ])
  for (const [, ruta, boton] of VENTANAS.filter(([c]) => c === cuenta)) {
    const donde = `${viewport.width}×${viewport.height} · ${ruta} · «${boton}»`
    await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
    await pagina.locator('main button:visible', { hasText: boton }).first().click()
    const ventana = pagina.locator('[role="dialog"][aria-modal="true"]').last()
    await ventana.waitFor()
    const medir = () =>
      ventana.evaluate((caja) => {
        const fondo = caja.parentElement
        const contenido = caja.children[1]
        const { top, bottom } = caja.getBoundingClientRect()
        return {
          rodado: fondo.scrollTop,
          sobra: fondo.scrollHeight - fondo.clientHeight,
          arriba: Math.round(top),
          abajo: Math.round(bottom),
          falta: Math.round(contenido.scrollHeight - contenido.clientHeight - contenido.scrollTop),
        }
      })
    const antes = await medir()
    // Con la rueda sobre la ventana: al llegar al final, lo que sigue rueda es el fondo.
    await pagina.mouse.move(viewport.width / 2, viewport.height * 0.7)
    for (let i = 0; i < 12; i += 1) await pagina.mouse.wheel(0, 400)
    await pagina.waitForTimeout(400)
    const despues = await medir()
    comprobar(antes.sobra === 0 && despues.rodado === 0, `${donde}: el fondo no se rueda (sobran ${antes.sobra} px, rodó ${despues.rodado})`)
    comprobar(
      despues.arriba === antes.arriba && despues.abajo === antes.abajo && despues.arriba >= 0 && despues.abajo <= viewport.height,
      `${donde}: la ventana sigue en su sitio (${despues.arriba} a ${despues.abajo} de ${viewport.height})`,
    )
    const ultimo = await ventana.locator('button:visible').last().boundingBox()
    comprobar(
      despues.falta <= 1 && ultimo !== null && ultimo.y >= despues.arriba && ultimo.y + ultimo.height <= despues.abajo,
      `${donde}: rueda hasta el final y su último botón se ve entero`,
    )
  }
  await contexto.close()
}

try {
  const cuentas = [...new Set(VENTANAS.map(([c]) => c))]
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1440, height: 900 }, { width: 1366, height: 650 }]) {
    await Promise.all(cuentas.map((c) => mirar(c, viewport)))
  }
} finally {
  await navegador.close()
}

console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
