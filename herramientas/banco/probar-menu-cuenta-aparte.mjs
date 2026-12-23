/**
 * El menú cuenta lo que espera sin frenar la pantalla (supervisión del
 * 2026-12-23, punto 08). Con la base tardando 300 ms de más en cada consulta
 * (`PUT /demora`, que solo tiene el banco):
 *
 *   1. Con la cuenta de cada puesto, a 1440 × 760: el menú y el encabezado del
 *      Dashboard salen antes que las cuentas; mientras tanto cada entrada que
 *      lleva globo dice «contando» (a la vista y para el lector), nunca nada;
 *      al llegar los números, ninguna entrada cambia de sitio y ningún globo se
 *      queda contando.
 *   2. Lo mismo a 390: la barra de abajo, «Más», la campana y «Te toca».
 *   3. Al ponerse la pantalla al día, los números de antes siguen a la vista:
 *      no vuelve a «contando» en cada envío.
 *   4. Si la lectura de los avisos falla, la pantalla abre igual y la campana lo
 *      dice; no parece que no haya avisos.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO, CAPTURAS,
 * BANCO_BASE, BANCO_CHROMIUM. `SOLO=1,3` corre esas partes.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const BANCO = process.env.BANCO ?? 'http://127.0.0.1:5599'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR =
  process.env.BANCO_CHROMIUM ??
  ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium'].find((r) => existsSync(r))
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const SOLO = process.env.SOLO?.split(',')
const DEMORA_MS = 300
const PUESTOS = [
  'gerencia', 'gerencia.comercial', 'gerencia.produccion', 'administracion', 'almacen', 'logistica', 'mantenimiento',
  'conductor', 'contabilidad', 'diseno', 'colaborador', 'porteria', 'rrhh', 'requerimientos', 'ssoma', 'calidad',
  'sup.prd', 'sup.mtz', 'sup.acb', 'tesoreria', 'tramitador', 'ventas',
]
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
const demorar = (ms) => fetch(`${BANCO}/demora`, { method: 'PUT', body: String(ms) })

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(puesto, viewport) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, isMobile: movil, hasTouch: movil, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => m.type() === 'error' && errores.push(m.text().slice(0, 300)))
  pagina.on('pageerror', (e) => errores.push(`pageerror ${e.message.slice(0, 300)}`))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'load' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  return { pagina, contexto, errores }
}

/** Lo que se ve de un menú: su estado, y de cada entrada dónde está, qué dice su globo y qué lee el lector. */
const leer = (pagina, menu) =>
  pagina.evaluate((menu) => {
    const nav = document.querySelector(menu)
    return {
      estado: nav.dataset.cuentas,
      alto: nav.scrollHeight,
      cabe: nav.scrollHeight <= nav.clientHeight + 1,
      encabezado: document.querySelector('main h1')?.textContent ?? null,
      campana: document.querySelector('button[data-cuentas]')?.dataset.cuentas,
      teToca: document.querySelector('[data-te-toca-contando]') ? 'contando' : document.querySelector('[data-te-toca]') ? 'contado' : null,
      entradas: [...nav.querySelectorAll('a, button')].map((e) => ({
        nombre: e.getAttribute('aria-label') ?? e.innerText.trim(),
        arriba: Math.round(e.getBoundingClientRect().top + window.scrollY),
        globo: e.querySelector('[data-globo]')?.textContent ?? null,
        contando: e.querySelector('[data-globo="contando"]') !== null,
      })),
    }
  }, menu)

/** Abre el Dashboard y lo mira dos veces: apenas sale el menú y cuando llegan las cuentas. */
async function abrir(pagina, menu) {
  await pagina.goto(`${BASE}/`, { waitUntil: 'commit' })
  await pagina.waitForSelector(`${menu} a`)
  await pagina.waitForSelector('main h1')
  const antes = await leer(pagina, menu)
  const foto = await pagina.screenshot()
  await pagina.waitForSelector(`${menu}[data-cuentas="contado"]`, { timeout: 30000 })
  await pagina.waitForSelector('button[data-cuentas="contado"]', { timeout: 30000 })
  return { antes, foto, despues: await leer(pagina, menu) }
}

const dice = (e) => e.nombre.includes('contando lo pendiente')

const partes = {
  async 1() {
    console.log('1. Cada puesto, a 1440 × 760')
    const menu = 'aside nav[aria-label="Menú principal"]'
    // De a cuatro: la demora es de cada consulta, no del banco entero.
    const cola = [...PUESTOS]
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let puesto = cola.shift(); puesto; puesto = cola.shift()) {
        const { pagina, contexto, errores } = await entrar(puesto, { width: 1440, height: 760 })
        const { antes, despues } = await abrir(pagina, menu)
        const quienes = antes.entradas.filter((e) => e.contando)
        comprobar(antes.estado === 'contando' && antes.encabezado === 'Dashboard' && quienes.length > 0, `${puesto}: el menú y el encabezado salen antes que las cuentas (${quienes.length} dicen que cuentan)`)
        comprobar(quienes.every((e) => dice(e)) && antes.entradas.filter(dice).length === quienes.length, `${puesto}: y el lector de pantalla oye «contando lo pendiente» en esas mismas`)
        const calladas = despues.entradas.filter((e, i) => e.globo !== null && !antes.entradas[i].contando)
        comprobar(calladas.length === 0, `${puesto}: ninguna estuvo callada y después tuvo número${calladas.length ? ` (${calladas.map((e) => e.nombre).join(', ')})` : ''}`)
        const corridas = despues.entradas.filter((e, i) => e.arriba !== antes.entradas[i].arriba)
        comprobar(corridas.length === 0 && despues.alto === antes.alto, `${puesto}: al llegar los números nada cambia de sitio${corridas.length ? ` (${corridas.map((e) => e.nombre).join(', ')})` : ''}`)
        comprobar(despues.cabe && !despues.entradas.some((e) => e.contando || dice(e)), `${puesto}: el menú entra sin deslizar y ningún globo se queda contando`)
        comprobar(antes.teToca === 'contando' && despues.campana === 'contado', `${puesto}: «Te toca» también dijo que contaba`)
        comprobar(errores.length === 0, `${puesto}: sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
        await contexto.close()
      }
    }))
  },

  async 2() {
    console.log('2. En el teléfono, a 390')
    const barra = 'nav[aria-label="Secciones"]'
    for (const puesto of ['tesoreria', 'almacen']) {
      const { pagina, contexto, errores } = await entrar(puesto, { width: 390, height: 844 })
      const { antes, despues } = await abrir(pagina, barra)
      const conNumero = despues.entradas.filter((e) => e.globo !== null)
      comprobar(antes.estado === 'contando' && antes.campana === 'contando' && antes.teToca === 'contando', `${puesto}: la barra, la campana y «Te toca» dicen que cuentan`)
      comprobar(conNumero.length > 0 && conNumero.every((e) => antes.entradas.find((a) => a.arriba === e.arriba && a.contando)), `${puesto}: después salen los números (${conNumero.map((e) => e.nombre).join(' · ')})`)
      comprobar(!despues.entradas.some((e) => e.contando), `${puesto}: y ninguna se queda contando`)
      await pagina.goto(`${BASE}/`, { waitUntil: 'commit' })
      await pagina.waitForSelector(`${barra}[data-cuentas="contando"]`)
      await pagina.waitForLoadState('domcontentloaded').catch(() => {})
      // «Más» abierto mientras cuenta: la misma lista, con lo mismo.
      const mas = pagina.locator(`${barra} button`)
      await pagina.waitForFunction(() => Object.keys(document.querySelector('nav[aria-label="Secciones"] button') ?? {}).some((k) => k.startsWith('__react')))
      await mas.click()
      const cajon = pagina.locator('dialog nav, [role="dialog"] nav').first()
      await cajon.waitFor({ timeout: 10000 }).catch(() => {})
      comprobar(await cajon.isVisible(), `${puesto}: «Más» abre sin esperar las cuentas`)
      await pagina.waitForSelector(`${barra}[data-cuentas="contado"]`, { state: 'attached', timeout: 30000 })
      comprobar(await cajon.isVisible(), `${puesto}: y sigue abierto cuando llegan`)
      comprobar(errores.length === 0, `${puesto}: sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
      await contexto.close()
    }
  },

  async 3() {
    console.log('3. Al ponerse la pantalla al día')
    const menu = 'aside nav[aria-label="Menú principal"]'
    const { pagina, contexto, errores } = await entrar('tesoreria', { width: 1440, height: 900 })
    const { despues } = await abrir(pagina, menu)
    await pagina.waitForLoadState('networkidle')
    // Lo que se vio en el menú desde ahora: si alguna vez vuelve a decir que cuenta, queda anotado.
    await pagina.evaluate((menu) => {
      window.__volvio = []
      window.__espero = false
      new MutationObserver(() => {
        const nav = document.querySelector(menu)
        if (nav.dataset.cuentas === 'contando') window.__espero = true
        for (const g of nav.querySelectorAll('[data-globo="contando"]')) window.__volvio.push(g.closest('a, button')?.getAttribute('aria-label'))
      }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
      window.next.router.refresh()
    }, menu)
    await pagina.waitForFunction(() => window.__espero, null, { timeout: 15000 }).catch(() => {})
    await pagina.waitForSelector(`${menu}[data-cuentas="contado"]`, { timeout: 30000 })
    const { volvio, espero } = await pagina.evaluate(() => ({ volvio: window.__volvio, espero: window.__espero }))
    const otra = await leer(pagina, menu)
    comprobar(espero, 'la pantalla se puso al día y volvió a contar')
    comprobar(volvio.length === 0, `y los números de antes siguieron a la vista${volvio.length ? ` (${volvio[0]})` : ''}`)
    comprobar(JSON.stringify(otra.entradas) === JSON.stringify(despues.entradas), 'y son los mismos')
    comprobar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
    await contexto.close()
  },

  async 4() {
    console.log('4. Los avisos no se pueden leer')
    const { rows: [u] } = await base.query(`select id from public.usuarios where correo = 'tesoreria.local@metalwork.test'`)
    await base.query(`create policy prb_campana_falla on public.notificaciones as restrictive for select to authenticated using (case when auth.uid() = '${u.id}' then 1 / 0 = 1 else true end)`)
    try {
      const { pagina, contexto } = await entrar('tesoreria', { width: 1440, height: 900 })
      await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
      const campana = pagina.locator('button[data-cuentas]')
      comprobar((await pagina.locator('main h1').first().textContent()) === 'Dashboard' && (await pagina.locator('[data-te-toca]').count()) === 1, 'la pantalla abre igual')
      comprobar((await campana.getAttribute('aria-label')) === 'Avisos, no se pudieron leer', `la campana lo dice (${await campana.getAttribute('aria-label')})`)
      await campana.click()
      comprobar((await pagina.locator('#panel-avisos').innerText()).includes('No se pudieron leer tus avisos'), 'y su lista también, no «No hay avisos»')
      await pagina.screenshot({ path: join(CAPTURAS, 'menu-cuenta-aparte-avisos-1440.png') })
      await contexto.close()
    } finally {
      await base.query('drop policy if exists prb_campana_falla on public.notificaciones')
    }
  },
}

try {
  await base.connect()
  await demorar(DEMORA_MS)
  for (const [numero, parte] of Object.entries(partes)) {
    if (SOLO && !SOLO.includes(numero)) continue
    if (numero === '4') await demorar(0)
    await parte().catch((e) => comprobar(false, `parte ${numero}: ${String(e?.message ?? e).split('\n')[0]}`))
  }
} finally {
  await demorar(0).catch(() => {})
  await navegador.close().catch(() => {})
  await base.end().catch(() => {})
}
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
