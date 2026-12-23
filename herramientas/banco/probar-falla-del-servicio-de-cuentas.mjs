// Una falla del servicio de cuentas de Supabase no saca a nadie al ingreso
// (supervisión del 2026-12-23, estr3), con clic real y la cuenta de
// Administración. El banco falla a pedido (`PUT /falla-de-cuentas`):
//
//   1. 429, 500, 503, 504 o un corte al abrir una pantalla: sale la de error con
//      «Reintentar» en la misma dirección, y al volver el servicio la abre.
//   2. Abrir una pantalla pregunta quién es una sola vez: si esa falla, error sin
//      decir «tu cuenta todavía no tiene un perfil»; si fallan las que sigan, abre
//      igual. El proxy comprueba la firma del pase sin preguntar.
//   3. Con el pase vencido (429, 503 o un corte al renovarlo) la sesión no se
//      borra, la pantalla no se queda en blanco y al volver el servicio se sigue
//      sin escribir la clave otra vez.
//   4. Al ir por el menú, el menú sigue y falla solo el módulo.
//   5. Lo que se envía mientras falla no se pierde ni entra dos veces.
//   6. El sondeo de cada minuto no saca a quien no está haciendo nada.
//   7. Lo que sí es quedarse sin sesión sigue llevando al ingreso, con la
//      dirección completa: al entrar se vuelve a la pantalla con sus filtros.
//      También la que se cerró desde otro lado y cuyo pase aún vale por su firma.
//   8. «Cerrar sesión» cierra aunque el servicio falle: quien se siente después
//      en esa computadora no entra con la cuenta de antes.
//   9. La pestaña que renueva su pase por su cuenta tampoco pierde la sesión.
//
// Uso (banco local arriba):
//   BANCO_CLAVE=… node herramientas/banco/probar-falla-del-servicio-de-cuentas.mjs
// `SOLO=1,3` corre esas partes. La 6 espera el sondeo, algo más de un minuto.
// Registra un cliente QA_CUENTAS_…, que se queda.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import pg from 'pg'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const BANCO = process.env.BANCO ?? 'http://127.0.0.1:5599'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const SOLO = process.env.SOLO?.split(',')
const CORREO = 'administracion.local@metalwork.test'
const PANTALLA = '/ordenes?estado=EN_PROCESO&prioridad=ALTA'
if (!CLAVE) throw new Error('Falta BANCO_CLAVE')
mkdirSync(CAPTURAS, { recursive: true })

const db = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
const fallas = []
const comprobar = (ok, mensaje) => {
  console.log(`  ${ok ? 'ok' : 'FALLA'} · ${mensaje}`)
  if (!ok) fallas.push(mensaje)
}
const COOKIE = /^sb-.+-auth-token(\.\d+)?$/
let navegador

/** Las fallas que siguen; sin ninguna, el servicio vuelve. */
const fallar = (...lista) => fetch(`${BANCO}/falla-de-cuentas`, { method: 'PUT', body: JSON.stringify(lista) })
const donde = (pagina) => pagina.url().slice(BASE.length)
const texto = async (pagina) => (await pagina.locator('body').innerText()).replace(/\s+/g, ' ')
const reintentar = (pagina) => pagina.getByRole('button', { name: 'Reintentar' })

async function escribirLaClave(pagina) {
  await pagina.fill('input[type="email"]', CORREO)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
}

async function entrar(viewport = { width: 1440, height: 900 }) {
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}) })
  const pagina = await contexto.newPage()
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'load' })
  await escribirLaClave(pagina)
  if (donde(pagina).startsWith('/ingresar')) throw new Error(`No se pudo entrar como ${CORREO}`)
  return { pagina, contexto }
}

/** La sesión de la cookie con otros valores (vencida, con un pase de renovación inventado…). */
async function cambiarLaSesion(contexto, cambios) {
  const partes = (await contexto.cookies()).filter((c) => COOKIE.test(c.name)).sort((a, b) => a.name.localeCompare(b.name))
  const nombre = partes[0].name.replace(/\.\d+$/, '')
  const sesion = JSON.parse(Buffer.from(decodeURIComponent(partes.map((c) => c.value).join('')).slice('base64-'.length), 'base64url').toString('utf8'))
  const valor = 'base64-' + Buffer.from(JSON.stringify({ ...sesion, ...cambios }), 'utf8').toString('base64url')
  await contexto.clearCookies({ name: COOKIE })
  await contexto.addCookies([{ ...partes[0], name: nombre, value: valor }])
}
const tieneSesion = async (contexto) => (await contexto.cookies()).some((c) => COOKIE.test(c.name) && c.value)
/** Un enlace del menú que se ve (los grupos cerrados esconden los suyos) y que lleva a otra pantalla. */
async function otroDelMenu(pagina) {
  const rutas = await pagina.locator('nav a[href^="/"]:visible').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  const ruta = rutas.find((r) => /^\/[a-z]/.test(r) && !r.startsWith('/ordenes'))
  if (!ruta) throw new Error('El menú no muestra otra pantalla')
  return { ruta, enlace: pagina.locator(`nav a[href="${ruta}"]:visible`).first() }
}
const vencida = () => ({ expires_at: Math.floor(Date.now() / 1000) - 30 })

const partes = {
  async 1() {
    const { pagina, contexto } = await entrar()
    for (const estado of [429, 500, 503, 504, 0]) {
      const que = estado || 'sin respuesta'
      await fallar({ ruta: '/user', estado })
      await pagina.goto(BASE + PANTALLA, { waitUntil: 'load' })
      comprobar(donde(pagina) === PANTALLA && (await reintentar(pagina).isVisible()), `${que}: sigue en ${PANTALLA} con «Reintentar» (quedó en ${donde(pagina)})`)
    }
    await pagina.screenshot({ path: `${CAPTURAS}/falla-de-cuentas-1440.png` })
    await fallar()
    if (await reintentar(pagina).isVisible()) await reintentar(pagina).click()
    await pagina.getByRole('heading', { level: 1, name: /órdenes/i }).waitFor({ timeout: 15000 }).catch(() => {})
    comprobar(donde(pagina) === PANTALLA && /Órdenes/.test(await pagina.title()) && !(await reintentar(pagina).isVisible()), 'al volver el servicio, «Reintentar» abre la pantalla con sus filtros')
    await contexto.close()

    const telefono = await entrar({ width: 390, height: 844 })
    await fallar({ ruta: '/user', estado: 429 })
    await telefono.pagina.goto(BASE + PANTALLA, { waitUntil: 'load' })
    comprobar(await reintentar(telefono.pagina).isVisible(), 'en el teléfono también sale «Reintentar»')
    await telefono.pagina.screenshot({ path: `${CAPTURAS}/falla-de-cuentas-390.png` })
    await telefono.contexto.close()
  },

  async 2() {
    const { pagina, contexto } = await entrar()
    // Quieta: lo que la pantalla de llegada siga pidiendo gastaría la falla.
    await pagina.waitForLoadState('networkidle')
    await fallar({ ruta: '/user', estado: 503, veces: 1 })
    await pagina.goto(BASE + PANTALLA, { waitUntil: 'load' })
    comprobar(donde(pagina) === PANTALLA && (await reintentar(pagina).isVisible()), `falla la única pregunta: error con «Reintentar» (quedó en ${donde(pagina)})`)
    comprobar(!/perfil/.test(await texto(pagina)), 'y no dice que la cuenta no tiene un perfil')
    await pagina.waitForLoadState('networkidle')
    await fallar({ ruta: '/user', estado: 503, saltar: 1 })
    await pagina.goto(BASE + PANTALLA, { waitUntil: 'networkidle' })
    comprobar(donde(pagina) === PANTALLA && !(await reintentar(pagina).isVisible()), `fallan de la segunda en adelante: abre igual, porque no hay segunda (quedó en ${donde(pagina)})`)
    // Con los enlaces del menú que Next adelanta: cada uno preguntaba quién es.
    let adelantados = 0
    pagina.on('request', (r) => { if (r.headers()['next-router-prefetch']) adelantados++ })
    await fallar({ ruta: '/user', veces: 0 })
    await pagina.goto(BASE + PANTALLA, { waitUntil: 'networkidle' })
    const [{ vistos = 0 }] = await (await fetch(`${BANCO}/falla-de-cuentas`)).json()
    comprobar(vistos === 1, `la pantalla y los ${adelantados} enlaces que Next adelanta preguntan una vez en total (${vistos})`)
    await contexto.close()
  },

  async 3() {
    for (const falla of [{ estado: 429 }, { estado: 503 }, { estado: 0 }, { estado: 404, pagina: true }, { estado: 504, tarda: 30_000 }]) {
      const { estado } = falla
      const que = `pase vencido y ${falla.tarda ? 'el servicio colgado' : falla.pagina ? 'una página de error' : estado || 'sin respuesta'} al renovarlo`
      const { pagina, contexto } = await entrar()
      // Quieta: si la pantalla de llegada todavía está pidiendo algo, lo renueva ella.
      await pagina.waitForLoadState('networkidle')
      await cambiarLaSesion(contexto, vencida())
      await fallar({ ruta: '/token', ...falla }, { ruta: '/user', estado: 503 })
      const inicio = Date.now()
      await pagina.goto(BASE + PANTALLA, { waitUntil: 'load', timeout: 90000 })
      const segundos = (Date.now() - inicio) / 1000
      comprobar(donde(pagina) === PANTALLA && (await reintentar(pagina).isVisible()), `${que}: error con «Reintentar» (quedó en ${donde(pagina)})`)
      comprobar(segundos < 15, `y no deja la pantalla en blanco (${segundos.toFixed(1)} s)`)
      comprobar(await tieneSesion(contexto), 'la sesión sigue en el navegador')
      await fallar()
      await pagina.goto(BASE + PANTALLA, { waitUntil: 'load' })
      comprobar(donde(pagina) === PANTALLA && !(await reintentar(pagina).isVisible()), `al volver el servicio se sigue sin escribir la clave (quedó en ${donde(pagina)})`)
      await contexto.close()
    }
  },

  async 4() {
    const { pagina, contexto } = await entrar()
    await pagina.goto(BASE + '/ordenes', { waitUntil: 'networkidle' })
    await fallar({ ruta: '/user', estado: 429 })
    const { ruta, enlace } = await otroDelMenu(pagina)
    await enlace.click()
    await reintentar(pagina).waitFor({ timeout: 15000 }).catch(() => {})
    comprobar(donde(pagina) === ruta && (await reintentar(pagina).isVisible()), `por el menú: error del módulo en ${ruta} (quedó en ${donde(pagina)})`)
    comprobar(await enlace.isVisible(), 'y el menú sigue a la vista')
    await pagina.screenshot({ path: `${CAPTURAS}/falla-de-cuentas-modulo-1440.png` })
    await contexto.close()
  },

  async 5() {
    const { pagina, contexto } = await entrar()
    const nombre = `QA_CUENTAS_${Date.now()}`
    await pagina.goto(BASE + '/clientes/nuevo', { waitUntil: 'networkidle' })
    await pagina.fill('input[name="razon_social"]', nombre)
    await pagina.selectOption('select[name="tipo_documento"]', 'DNI').catch(() => {})
    await pagina.fill('input[name="numero_documento"]', String(Date.now()).slice(-8))
    await fallar({ ruta: '/user', estado: 429 })
    const enviar = pagina.locator('main form button[type="submit"]').last()
    await enviar.click()
    await pagina.waitForTimeout(4000)
    const cuantos = async () => (await db.query('select count(*)::int as n from clientes where razon_social = $1', [nombre])).rows[0].n
    comprobar(donde(pagina) === '/clientes/nuevo' && (await pagina.inputValue('input[name="razon_social"]').catch(() => '')) === nombre, `lo escrito sigue en el formulario (quedó en ${donde(pagina)})`)
    comprobar((await cuantos()) === 0, 'y no entró nada a medias')
    console.log(`       dice: ${(await pagina.locator('main [role="alert"], main [role="status"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ')}`)
    await pagina.screenshot({ path: `${CAPTURAS}/falla-de-cuentas-envio-1440.png` })
    await fallar()
    if (donde(pagina) === '/clientes/nuevo') await enviar.click()
    await pagina.waitForURL((u) => !u.pathname.endsWith('/nuevo'), { timeout: 15000 }).catch(() => {})
    comprobar((await cuantos()) === 1, 'al volver el servicio, el mismo envío entra una vez')
    await contexto.close()
  },

  async 6() {
    const { pagina, contexto } = await entrar()
    await pagina.goto(BASE + PANTALLA, { waitUntil: 'networkidle' })
    await fallar({ ruta: '/user', estado: 429 })
    const sondeo = await pagina.waitForResponse((r) => r.request().method() === 'POST', { timeout: 80000 }).catch(() => null)
    await pagina.waitForTimeout(3000)
    comprobar(sondeo !== null, `el sondeo salió con el servicio fallando (${sondeo?.status()})`)
    comprobar(donde(pagina) === PANTALLA && !(await reintentar(pagina).isVisible()), `quien no estaba haciendo nada sigue en su pantalla (quedó en ${donde(pagina)})`)
    await contexto.close()
  },

  async 7() {
    const { pagina, contexto } = await entrar()
    await cambiarLaSesion(contexto, { ...vencida(), refresh_token: 'ya-no-vale' })
    await pagina.goto(BASE + PANTALLA, { waitUntil: 'load' })
    comprobar(donde(pagina).startsWith('/ingresar') && !(await tieneSesion(contexto)), `la sesión que el servicio rechaza lleva al ingreso y se borra (quedó en ${donde(pagina)})`)
    comprobar(new URL(pagina.url()).search === `?redirigir=${encodeURIComponent(PANTALLA)}`, 'con la dirección completa y nada más')
    await escribirLaClave(pagina)
    comprobar(donde(pagina) === PANTALLA, `al entrar vuelve a la pantalla con sus filtros (quedó en ${donde(pagina)})`)

    // La sesión ya no vale y el proxy no lo supo: lo dice la pantalla, sin inventar que falta el perfil.
    await pagina.waitForLoadState('networkidle')
    await cambiarLaSesion(contexto, { ...vencida(), refresh_token: 'ya-no-vale' })
    await fallar({ ruta: '/token', estado: 429, veces: 1 })
    await pagina.goto(BASE + PANTALLA, { waitUntil: 'load' })
    comprobar(donde(pagina).startsWith('/ingresar') && !/perfil/.test(await texto(pagina)), `si solo el proxy tropieza, ingreso sin «no tiene un perfil» (quedó en ${donde(pagina)})`)
    await fallar()
    await contexto.clearCookies()
    await pagina.goto(`${BASE}/ingresar?redirigir=${encodeURIComponent(PANTALLA)}`, { waitUntil: 'load' })
    await escribirLaClave(pagina)

    // Le cambiaron la clave o salió en otro aparato: la firma todavía vale, y quién es ya no.
    await pagina.waitForLoadState('networkidle')
    await fallar({ ruta: '/user', estado: 403 })
    await pagina.goto(BASE + PANTALLA, { waitUntil: 'load' })
    await pagina.waitForURL((u) => u.pathname === '/ingresar', { timeout: 15000 }).catch(() => {})
    comprobar(donde(pagina) === `/ingresar?redirigir=${encodeURIComponent(PANTALLA)}`, `la sesión cerrada desde otro lado lleva al ingreso, con la dirección completa (quedó en ${donde(pagina)})`)
    await fallar()
    await contexto.clearCookies()
    await pagina.goto(`${BASE}/ingresar?redirigir=${encodeURIComponent(PANTALLA)}`, { waitUntil: 'load' })
    await escribirLaClave(pagina)

    await pagina.waitForLoadState('networkidle')
    await contexto.clearCookies()
    const { ruta, enlace } = await otroDelMenu(pagina)
    await enlace.click()
    await pagina.waitForURL((u) => u.pathname === '/ingresar', { timeout: 15000 }).catch(() => {})
    comprobar(donde(pagina) === `/ingresar?redirigir=${encodeURIComponent(ruta)}`, `sin sesión, el menú también lleva al ingreso (quedó en ${donde(pagina)})`)
    await contexto.close()
  },

  async 8() {
    for (const { que, vence, fallas } of [
      { que: 'el cierre contesta 429', fallas: [{ ruta: '/logout', estado: 429 }] },
      { que: 'el cierre contesta 503', fallas: [{ ruta: '/logout', estado: 503 }] },
      { que: 'el cierre se corta', fallas: [{ ruta: '/logout', estado: 0 }] },
      { que: 'el pase venció y todo contesta 503', vence: true, fallas: ['/logout', '/token', '/user'].map((ruta) => ({ ruta, estado: 503 })) },
    ]) {
      const { pagina, contexto } = await entrar()
      await pagina.waitForLoadState('networkidle')
      if (vence) await cambiarLaSesion(contexto, vencida())
      await fallar(...fallas)
      await Promise.all([
        pagina.waitForURL((u) => u.pathname === '/ingresar', { timeout: 30000 }).catch(() => {}),
        pagina.locator('form[action="/auth/salir"] button').first().click(),
      ])
      comprobar(!(await tieneSesion(contexto)), `${que}: la sesión se borra del navegador`)
      await fallar()
      await pagina.goto(`${BASE}/ordenes`, { waitUntil: 'load' })
      comprobar(donde(pagina).startsWith('/ingresar'), `y al volver el servicio pide la clave (quedó en ${donde(pagina)})`)
      await contexto.close()
    }
  },

  async 9() {
    for (const estado of [429, 503]) {
      const { pagina, contexto } = await entrar()
      // «Olvidé mi clave» crea el cliente del navegador, que mira la sesión al abrir.
      await pagina.goto(`${BASE}/restablecer-clave`, { waitUntil: 'networkidle' })
      await cambiarLaSesion(contexto, vencida())
      await fallar({ ruta: '/token', estado, saltar: 0 }, { ruta: '/user', estado: 503 })
      const pedido = pagina.waitForResponse((r) => r.url().includes('/token?grant_type=refresh_token'), { timeout: 40000 }).catch(() => null)
      await pagina.goto(`${BASE}/restablecer-clave`, { waitUntil: 'load' })
      comprobar((await pedido)?.status() === estado, `la pestaña quiso renovar su pase y el servicio contestó ${estado}`)
      await pagina.waitForTimeout(1500)
      comprobar(await tieneSesion(contexto), 'y la sesión sigue en el navegador')
      await fallar()
      await contexto.close()
    }
  },
}

try {
  await db.connect()
  await fallar()
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
  for (const [numero, parte] of Object.entries(partes)) {
    if (SOLO && !SOLO.includes(numero)) continue
    console.log(`Parte ${numero}`)
    const inicio = Date.now()
    // Una parte que se cae no se lleva a las demás ni deja el servicio fallando.
    await parte().catch((e) => comprobar(false, `parte ${numero}: ${String(e?.message ?? e).split('\n')[0]}`))
    await fallar()
    console.log(`       ${((Date.now() - inicio) / 1000).toFixed(1)} s`)
  }
} catch (e) {
  fallas.push(String(e?.message ?? e))
  console.error(e)
} finally {
  await fallar().catch(() => {})
  await navegador?.close().catch(() => {})
  await db.end().catch(() => {})
}
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
