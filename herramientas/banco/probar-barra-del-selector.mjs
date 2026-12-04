/**
 * La barra de desplazamiento de la lista de un `SeleccionBuscable` responde:
 * presionarla o arrastrarla no cierra la lista, y se puede bajar con ella.
 * Antes, al presionar la barra el foco salía de la caja de búsqueda sin ir a
 * ningún lado, `onBlur` cerraba la lista y no había cómo bajar con ella
 * (Logística, 2026-12-02: «no deja usar la barra de desplazamiento»).
 *
 * Con la cuenta de Logística, en «Nueva OC directa», con el catálogo largo del
 * banco, y con ratón real (el botón baja, pasa un instante y sube):
 *   1. Presionar la barra no cierra la lista.
 *   2. Arrastrarla baja la lista (`scrollTop` crece) y sigue abierta.
 *   3. Escribir en la caja sigue filtrando y elegir una opción con clic la pone.
 *
 * No registra nada. Variables: BANCO_CLAVE, BASE (http://localhost:3111),
 * CAPTURAS, BANCO_CHROMIUM.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

// Con las barras de verdad: el modo sin pantalla las esconde y no habría qué presionar.
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'], ignoreDefaultArgs: ['--hide-scrollbars'] })
const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Lima' })
const pagina = await contexto.newPage()

await pagina.goto(`${BASE}/ingresar`)
await pagina.fill('input[type="email"]', 'logistica.local@metalwork.test')
await pagina.fill('input[type="password"]', CLAVE)
await pagina.click('button[type="submit"]')
await pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 })

await pagina.goto(`${BASE}/compras/ordenes`)
await pagina.getByRole('button', { name: /Nueva OC directa/ }).click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const campo = ventana.locator('[id^="ocd-mat-"]').first()
await campo.click()
const lista = ventana.getByRole('listbox')
await lista.waitFor()
comprobar((await lista.getByRole('option').count()) > 5, 'la lista del catálogo es larga')

// La barra de desplazamiento está en el borde derecho de la lista.
const caja = await lista.boundingBox()
const x = caja.x + caja.width - 4
const y = caja.y + 20
const antes = await lista.evaluate((el) => ({ top: el.scrollTop, hay: el.scrollHeight > el.clientHeight }))
comprobar(antes.hay, 'la lista tiene barra de desplazamiento')

await pagina.mouse.move(x, y)
await pagina.mouse.down()
await pagina.waitForTimeout(150)
comprobar(await lista.isVisible(), 'presionar la barra no cierra la lista')
await pagina.mouse.move(x, y + 120, { steps: 8 })
await pagina.mouse.up()
await pagina.waitForTimeout(150)
comprobar(await lista.isVisible(), 'arrastrar la barra no cierra la lista')
const despues = await lista.evaluate((el) => el.scrollTop)
comprobar(despues > antes.top, `arrastrar la barra baja la lista (scrollTop ${antes.top} → ${despues})`)
await pagina.screenshot({ path: join(CAPTURAS, 'barra-del-selector-1440.png') })

// Lo de siempre sigue: escribir filtra y un clic elige.
const primera = (await lista.getByRole('option').first().innerText()).split('\n')[0].trim()
const palabra = primera.split(/\s+/)[0].slice(0, 5)
await ventana.getByRole('searchbox').fill(palabra)
const opciones = await lista.getByRole('option').count()
comprobar(opciones > 0 && opciones < 100, `escribir filtra la lista (${opciones} opciones)`)
const nombre = (await lista.getByRole('option').first().innerText()).split('\n')[0].trim()
await lista.getByRole('option').first().click()
comprobar(!(await lista.isVisible().catch(() => false)), 'elegir una opción cierra la lista')
comprobar((await campo.innerText()).includes(nombre), `la opción elegida queda en el campo («${nombre}»)`)

await navegador.close()
if (fallas.length) {
  console.error(`\n${fallas.length} comprobación(es) fallaron.`)
  process.exit(1)
}
console.log('\nTodo bien.')
