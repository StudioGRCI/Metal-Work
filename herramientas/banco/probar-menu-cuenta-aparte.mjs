/**
 * El menú cuenta lo que espera sin frenar la pantalla (supervisión del
 * 2026-12-23, punto 08). Con la base tardando 1,2 s de más en cada consulta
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
 *   5. Si una cuenta falla, su entrada lleva «!», la cabecera del menú dice qué
 *      es y nada cambia de sitio.
 *   6. Si la conexión se corta a media carga, no se queda «contando»: a los 30 s
 *      dice que no se pudo, también en «Te toca», y «Volver a cargar» lo trae.
 *   7. Si las cuentas llegan antes que la pantalla, no la hacen empezar de nuevo;
 *      abrir «Más» mientras carga, tampoco.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO, CAPTURAS,
 * BANCO_BASE, BANCO_CHROMIUM. `SOLO=1,3` corre esas partes.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { createServer, request } from 'node:http'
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
// Con todas las cuentas en una consulta, 300 ms se iban antes de que la prueba mirara.
const DEMORA_MS = 1200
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

async function entrar(puesto, viewport, app = BASE) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, isMobile: movil, hasTouch: movil, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => m.type() === 'error' && errores.push(m.text().slice(0, 300)))
  pagina.on('pageerror', (e) => errores.push(`pageerror ${e.message.slice(0, 300)}`))
  await pagina.goto(`${app}/ingresar`, { waitUntil: 'load' })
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
      aviso: nav.querySelector('[data-aviso-cuentas]')?.textContent ?? null,
      punto: Math.round(nav.querySelector('a[aria-current="page"] .bg-current')?.getBoundingClientRect().left ?? 0),
      teToca: document.querySelector('[data-te-toca-contando]') ? 'contando' : document.querySelector('[data-te-toca]') ? 'contado' : null,
      entradas: [...nav.querySelectorAll('a, button')].map((e) => ({
        ruta: e.getAttribute('href'),
        nombre: e.getAttribute('aria-label') ?? e.innerText.trim(),
        arriba: Math.round(e.getBoundingClientRect().top + window.scrollY),
        globo: e.querySelector('[data-globo]')?.textContent ?? null,
        contando: e.querySelector('[data-globo="contando"]') !== null,
      })),
    }
  }, menu)

/** Abre el Dashboard (o la pantalla que se pida) y lo mira dos veces: apenas sale el menú y cuando llegan las cuentas. */
async function abrir(pagina, menu, ruta = '/') {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'commit' })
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
        // La pantalla abierta lleva un punto: si su cuenta queda en nada, tampoco se corre.
        const sinNada = despues.entradas.find((e, i) => e.ruta && antes.entradas[i].contando && e.globo === null)
        if (sinNada) {
          const ella = await abrir(pagina, menu, sinNada.ruta)
          comprobar(ella.antes.punto > 0 && ella.despues.punto === ella.antes.punto, `${puesto}: y en ${sinNada.nombre}, abierta y sin nada pendiente, su punto sigue en su sitio (${ella.antes.punto} y ${ella.despues.punto})`)
        }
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
    // En «Avisos», que no espera a las cuentas: el Dashboard trae «Te toca» y, al ponerse al día, llegan juntos.
    const { despues } = await abrir(pagina, menu, '/avisos')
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

  async 5() {
    console.log('5. Una cuenta que falla')
    const menu = 'aside nav[aria-label="Menú principal"]'
    const { rows: [u] } = await base.query(`select id from public.usuarios where correo = 'rrhh.local@metalwork.test'`)
    await base.query(`create policy prb_menu_falla on public.reportes_diarios as restrictive for select to authenticated using (case when auth.uid() = '${u.id}' then 1 / 0 = 1 else true end)`)
    try {
      const { pagina, contexto } = await entrar('rrhh', { width: 1440, height: 760 })
      const { antes, despues } = await abrir(pagina, menu)
      const conFalla = despues.entradas.filter((e) => e.globo === '!')
      comprobar(conFalla.length > 0 && conFalla.every((e) => e.nombre.includes('no se pudo comprobar')), `la entrada lleva «!» y el lector oye por qué (${conFalla.map((e) => e.nombre).join(' · ')})`)
      comprobar(antes.aviso === 'Contando lo pendiente…' && despues.aviso === '«!»: no se pudo contar', `y la cabecera del menú dice qué es (${despues.aviso})`)
      const corridas = despues.entradas.filter((e, i) => e.arriba !== antes.entradas[i].arriba)
      comprobar(corridas.length === 0 && despues.alto === antes.alto, `sin que nada cambie de sitio${corridas.length ? ` (${corridas.map((e) => e.nombre).join(', ')})` : ''}`)
      await pagina.screenshot({ path: join(CAPTURAS, 'menu-cuenta-aparte-falla-1440.png') })
      await contexto.close()
    } finally {
      await base.query('drop policy if exists prb_menu_falla on public.reportes_diarios')
    }
  },

  async 6() {
    console.log('6. La señal se corta a media carga')
    // Un paso intermedio que deja salir la pantalla y corta la conexión antes de que lleguen las cuentas.
    const app = new URL(BASE)
    let cortar = false
    const paso = createServer((pedido, respuesta) => {
      const cabeceras = { ...pedido.headers, host: app.host }
      if (cabeceras.origin) cabeceras.origin = app.origin
      const ida = request({ host: app.hostname, port: app.port, path: pedido.url, method: pedido.method, headers: cabeceras }, (vuelta) => {
        respuesta.writeHead(vuelta.statusCode, vuelta.headers)
        if (!cortar || pedido.url !== '/') return vuelta.pipe(respuesta)
        cortar = false
        vuelta.pipe(respuesta, { end: false })
        // La primera entrega trae el menú y el encabezado; con la demora puesta, las cuentas todavía no están.
        vuelta.once('data', () => setTimeout(() => respuesta.socket?.destroy(), 150))
      })
      ida.on('error', () => respuesta.destroy())
      pedido.pipe(ida)
    })
    await new Promise((r) => paso.listen(0, r))
    try {
      const { pagina, contexto } = await entrar('tesoreria', { width: 390, height: 844 }, `http://localhost:${paso.address().port}`)
      await pagina.waitForLoadState('networkidle')
      cortar = true
      await pagina.goto(`http://localhost:${paso.address().port}/`, { waitUntil: 'commit' }).catch(() => {})
      const barra = 'nav[aria-label="Secciones"]'
      await pagina.waitForSelector(`${barra} a`)
      const antes = await leer(pagina, barra)
      comprobar(antes.estado === 'contando' && antes.campana === 'contando', 'la pantalla salió y las cuentas quedaron en camino')
      await pagina.waitForSelector(`${barra}[data-cuentas="contado"]`, { timeout: 45000 }).catch(() => {})
      const despues = await leer(pagina, barra)
      comprobar(despues.entradas.some((e) => e.globo === '!') && !despues.entradas.some((e) => e.contando), `no se queda contando: dice que no se pudo (${despues.entradas.filter((e) => e.globo).map((e) => e.nombre).join(' · ')})`)
      comprobar((await pagina.locator('button[data-cuentas]').getAttribute('aria-label')) === 'Avisos, no se pudieron leer', 'y la campana también')
      const noLlego = pagina.locator('main [data-no-llego]')
      await noLlego.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
      comprobar((await noLlego.count()) === 1 && !(await pagina.locator('[data-te-toca-contando]').isVisible()), `«Te toca» tampoco: «${(await noLlego.innerText().catch(() => '')).replace(/\s+/g, ' ')}»`)
      await pagina.getByRole('button', { name: /^Más/ }).click()
      const cajon = pagina.locator('[role="dialog"] [data-aviso-cuentas]')
      await cajon.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
      const alto = await cajon.evaluate((e) => Math.round(e.getBoundingClientRect().height)).catch(() => 0)
      comprobar(/Vuelve a cargar/.test(await cajon.innerText().catch(() => '')) && alto > 0 && alto <= 18, `y el cajón «Más» dice cómo se arregla, en un renglón (${alto} px)`)
      await pagina.setViewportSize({ width: 320, height: 640 })
      const angosto = await cajon.evaluate((e) => Math.round(e.getBoundingClientRect().height)).catch(() => 0)
      comprobar(angosto > 0 && angosto <= 18, `también en un teléfono de 320 (${angosto} px)`)
      await pagina.setViewportSize({ width: 390, height: 844 })
      await pagina.screenshot({ path: join(CAPTURAS, 'menu-cuenta-aparte-sin-senal-390.png') })
      await pagina.keyboard.press('Escape')
      await noLlego.getByRole('button', { name: 'Volver a cargar' }).click()
      await pagina.locator('[data-te-toca]:visible').waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
      comprobar((await pagina.locator('[data-te-toca]:visible').count()) === 1 && (await noLlego.count()) === 0, '«Volver a cargar» trae lo que faltaba')
      await contexto.close()
    } finally {
      paso.closeAllConnections()
      paso.close()
    }
  },

  async 7() {
    console.log('7. Las cuentas llegan antes que la pantalla')
    // Si lo que cambia al llegar está por encima de lo que todavía se carga, React tira lo que mandó el servidor y
    // lo arma otra vez en el navegador: el esqueleto de antes ya no es el mismo.
    await demorar('2500 /clientes')
    for (const [medida, menu] of [[{ width: 1440, height: 900 }, 'aside nav[aria-label="Menú principal"]'], [{ width: 390, height: 844 }, 'nav[aria-label="Secciones"]']]) {
      const { pagina, contexto, errores } = await entrar('ventas', medida)
      // El último esqueleto que se vio mientras el menú contaba.
      await pagina.addInitScript(() => {
        const mira = () => {
          const esqueleto = document.querySelector('main [aria-busy="true"]')
          if (esqueleto && document.querySelector('nav[data-cuentas]')?.dataset.cuentas === 'contando') window.__esqueleto = esqueleto
          requestAnimationFrame(mira)
        }
        requestAnimationFrame(mira)
      })
      await pagina.goto(`${BASE}/clientes`, { waitUntil: 'commit' })
      await pagina.waitForSelector(`${menu}[data-cuentas="contado"]`, { timeout: 20000 })
      await pagina.waitForTimeout(300)
      const mientras = await pagina.evaluate(() => ({ cargando: document.querySelector('main h1') === null, elMismo: window.__esqueleto?.isConnected === true }))
      comprobar(mientras.cargando, `${medida.width}: las cuentas llegaron con la pantalla todavía en camino`)
      comprobar(mientras.elMismo, `${medida.width}: y lo que mandó el servidor sigue en su sitio, sin armarse otra vez`)
      if (medida.width === 390) {
        await pagina.locator(`${menu} button`).tap()
        await pagina.waitForSelector('[role="dialog"] nav[aria-label="Menú principal"]')
        const conMas = await pagina.evaluate(() => document.querySelector('main h1') === null && window.__esqueleto?.isConnected === true)
        comprobar(conMas, '390: abrir «Más» mientras carga tampoco la arma otra vez')
        await pagina.keyboard.press('Escape')
      }
      await pagina.waitForSelector('main h1', { timeout: 20000 })
      comprobar(errores.length === 0, `${medida.width}: abre sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
      await contexto.close()
    }
  },
}

try {
  await base.connect()
  await demorar(DEMORA_MS)
  for (const [numero, parte] of Object.entries(partes)) {
    if (SOLO && !SOLO.includes(numero)) continue
    await demorar(numero === '4' ? 0 : DEMORA_MS)
    await parte().catch((e) => comprobar(false, `parte ${numero}: ${String(e?.message ?? e).split('\n')[0]}`))
  }
} finally {
  await demorar(0).catch(() => {})
  await navegador.close().catch(() => {})
  await base.end().catch(() => {})
}
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
