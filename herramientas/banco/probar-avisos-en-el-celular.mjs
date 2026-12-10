/**
 * Activar los avisos en el celular (migración 20261209100000), con clic real en
 * el banco y la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Almacén, en el teléfono: «Más» ofrece «Activar avisos en este celular»;
 *      tres toques dejan un solo aparato, a su nombre. «Enviarme uno de prueba»
 *      deja el aviso en su campana, y otro dentro del minuto se rechaza.
 *   2. El aviso que llega: el trabajador lo muestra con su título y su detalle,
 *      y tocarlo (`/avisos/abrir/<id>`) lo marca leído y abre su pantalla.
 *   3. Recargada la pantalla, sigue activo. Al salir del sistema, el aparato
 *      se suelta: en el mismo celular, Logística lo ve apagado, lo activa y
 *      queda a su nombre; «Dejar de recibirlos» lo quita.
 *   4. En la aplicación instalada que no los activó, el aviso de arriba
 *      ofrece activarlos y se descarta; bloqueados, se dice dónde cambiarlo; en
 *      el iPhone sin instalar, que primero hay que instalarla.
 *   5. En el monitor, /avisos no muestra el bloque (es del teléfono) y la
 *      página no se sale de ancho en 390.
 *
 * Chromium sin cabeza no tiene servicio de avisos (Google le contesta
 * «Registration failed»): la prueba le da al navegador una suscripción de
 * mentira con la misma forma que la real, y el aviso que llega lo entrega con
 * el protocolo de DevTools (`ServiceWorker.deliverPushMessage`). Lo que hace la
 * función con Google y Apple lo prueba `probar-envio-al-celular.mjs`.
 *
 * Necesita `next build` + `next start` (el trabajador solo se registra en
 * producción) y BANCO_CLAVE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas/avisos-celular'
const ALMACEN = process.env.ALMACEN ?? 'almacen.local@metalwork.test'
const LOGISTICA = process.env.LOGISTICA ?? 'logistica.local@metalwork.test'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

let fallas = 0
const ok = (cond, texto) => {
  console.log(`${cond ? '  ok' : '  FALLA'} · ${texto}`)
  if (!cond) fallas++
}

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const idDe = async (correo) => (await base.query('select id from public.usuarios where correo = $1', [correo])).rows[0]?.id
const aparatosDe = async (id) => (await base.query("select endpoint, aparato from public.aparatos_de_avisos where usuario_id = $1 and endpoint like 'https://push.banco.test/%'", [id])).rows
const yoAlmacen = await idDe(ALMACEN)
const yoLogistica = await idDe(LOGISTICA)
if (!yoAlmacen || !yoLogistica) throw new Error('Faltan las cuentas del banco: corre preparar.sh.')
await base.query("delete from public.aparatos_de_avisos where endpoint like 'https://push.banco.test/%'")
// La prueba del minuto anterior dejaría la de ahora fuera: se corre una hora atrás.
await base.query(
  "update public.notificaciones set creado_en = creado_en - interval '1 hour' where origen_tabla = 'aparatos_de_avisos' and usuario_id in ($1, $2) and creado_en > now() - interval '1 minute'",
  [yoAlmacen, yoLogistica],
)

/**
 * La suscripción de mentira: misma forma que la de Chrome (endpoint https,
 * claves p256dh y auth, la clave del servidor en `options`), guardada en el
 * almacenamiento de la página para que sobreviva a recargar, como la real.
 */
function suscripcionDeMentira({ estado = 'granted', instalada = false, sinPush = false } = {}) {
  if (sinPush) {
    delete window.PushManager
    return
  }
  if (estado !== 'granted') {
    Object.defineProperty(Notification, 'permission', { get: () => estado })
    Notification.requestPermission = async () => estado
  }
  if (instalada) {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (q) =>
      q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, onchange: null } : original(q)
  }
  const CLAVE = 'banco:suscripcion'
  const comoSuscripcion = (d) => ({
    endpoint: d.endpoint,
    options: { applicationServerKey: new Uint8Array(d.clave).buffer, userVisibleOnly: true },
    toJSON: () => ({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }),
    unsubscribe: async () => (localStorage.removeItem(CLAVE), true),
  })
  PushManager.prototype.getSubscription = async function () {
    const d = localStorage.getItem(CLAVE)
    return d ? comoSuscripcion(JSON.parse(d)) : null
  }
  PushManager.prototype.subscribe = async function (opciones) {
    if (Notification.permission !== 'granted') throw new DOMException('Registration failed - permission denied', 'NotAllowedError')
    const aleatorio = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    const d = {
      endpoint: `https://push.banco.test/${aleatorio()}`,
      p256dh: `B${aleatorio()}${aleatorio()}${aleatorio()}${aleatorio()}`.slice(0, 87),
      auth: aleatorio().slice(0, 22),
      clave: Array.from(new Uint8Array(opciones.applicationServerKey)),
    }
    localStorage.setItem(CLAVE, JSON.stringify(d))
    return comoSuscripcion(d)
  }
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const TELEFONO = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function contexto(viewport, opciones = {}) {
  const movil = viewport.width < 500
  const ctx = await navegador.newContext({
    viewport,
    isMobile: movil,
    hasTouch: movil,
    timezoneId: 'America/Lima',
    userAgent: opciones.iphone
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
      : movil
        ? 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
        : undefined,
    permissions: opciones.estado === undefined || opciones.estado === 'granted' ? ['notifications'] : [],
  })
  await ctx.addInitScript(suscripcionDeMentira, opciones)
  return ctx
}

async function entrar(ctx, correo) {
  const pagina = await ctx.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error') errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 300)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  await conReact(pagina)
  return { pagina, errores }
}

async function abrirMas(pagina) {
  await pagina.locator('[data-barra-inferior] button').filter({ hasText: 'Más' }).tap()
  const mas = pagina.getByRole('dialog', { name: 'Tus secciones' })
  await mas.waitFor()
  return mas
}

const desborde = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

try {
  // 1. Almacén activa los avisos en su celular ------------------------------------------------
  console.log('Almacén, en el teléfono')
  const ctx1 = await contexto(TELEFONO)
  const { pagina: p1, errores: e1 } = await entrar(ctx1, ALMACEN)
  await p1.evaluate(() => navigator.serviceWorker.ready)
  let mas = await abrirMas(p1)
  const bloque = mas.locator('[data-avisos-celular]')
  await bloque.waitFor()
  ok((await bloque.getAttribute('data-avisos-celular')) === 'apagado', 'En «Más» los avisos salen apagados.')
  const activar = mas.getByRole('button', { name: 'Activar avisos en este celular' })
  ok(await activar.isVisible(), 'Ofrece «Activar avisos en este celular».')
  await mas.locator('[data-avisos-celular]').scrollIntoViewIfNeeded()
  await p1.screenshot({ path: join(CAPTURAS, '1-mas-apagado-390.png') })
  await activar.tap()
  await activar.tap({ timeout: 1000 }).catch(() => {})
  await activar.tap({ timeout: 1000 }).catch(() => {})
  await mas.locator('[data-avisos-celular="activo"]').waitFor({ timeout: 15000 })
  ok(await mas.getByText('Los avisos te llegan a este celular.').isVisible(), 'Dice que los avisos le llegan a este celular.')
  ok(await mas.getByRole('status').filter({ hasText: 'Listo: los avisos te llegarán' }).isVisible(), 'Y lo confirma con su siguiente paso.')
  let filas = await aparatosDe(yoAlmacen)
  ok(filas.length === 1, `Tres toques dejan un solo aparato, a nombre de Almacén (${filas.length}).`)
  ok(filas[0]?.aparato === 'Android · Chrome', `Se reconoce como «${filas[0]?.aparato}».`)
  const galleta = (await ctx1.cookies()).find((c) => c.name === 'mw-avisos-aparato')
  ok(Boolean(galleta) && decodeURIComponent(galleta.value).startsWith(`${yoAlmacen}|https://push.banco.test/`), 'La galleta dice de quién es el aparato, para soltarlo al salir.')
  await p1.screenshot({ path: join(CAPTURAS, '2-mas-activo-390.png') })

  // La prueba
  const probar = mas.getByRole('button', { name: 'Enviarme uno de prueba' })
  await probar.tap()
  await mas.getByRole('status').filter({ hasText: 'Te mandamos «Aviso de prueba»' }).waitFor({ timeout: 15000 })
  const { rows: pruebas } = await base.query(
    "select id from public.notificaciones where usuario_id = $1 and origen_tabla = 'aparatos_de_avisos' and creado_en > now() - interval '1 minute'",
    [yoAlmacen],
  )
  ok(pruebas.length === 1, 'La prueba deja un aviso en la campana de Almacén.')
  await p1.screenshot({ path: join(CAPTURAS, '3-prueba-enviada-390.png') })
  await probar.tap()
  const alerta = mas.getByRole('alert')
  await alerta.waitFor({ timeout: 15000 })
  ok((await alerta.innerText()).includes('menos de un minuto'), `Otra dentro del minuto se rechaza: «${await alerta.innerText()}».`)
  await p1.keyboard.press('Escape')

  // 2. El aviso que llega, y tocarlo ------------------------------------------------------------
  console.log('El aviso que llega')
  const titulo = `Material listo para recoger · ${Date.now()}`
  await base.query(`select public.notificar_a_usuario($1, $2, 'RQ 0001: 4 planchas LAF 3 mm', '/requerimientos', null, null)`, [yoAlmacen, titulo])
  const { rows: [aviso] } = await base.query('select id from public.notificaciones where titulo = $1', [titulo])
  const cdp = await ctx1.newCDPSession(p1)
  const registros = []
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => registros.push(...e.registrations))
  cdp.on('ServiceWorker.workerErrorReported', (e) => console.log('    error del trabajador:', e.errorMessage.errorMessage))
  await cdp.send('ServiceWorker.enable')
  for (let i = 0; i < 20 && !registros.some((r) => r.scopeURL === `${BASE}/`); i++) await p1.waitForTimeout(100)
  const registro = registros.find((r) => r.scopeURL === `${BASE}/`)
  ok(Boolean(registro), 'El trabajador de la aplicación está registrado.')
  /** Los avisos que el trabajador está mostrando, como los ve el celular. */
  const enPantalla = () =>
    p1.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({
        titulo: n.title, cuerpo: n.body, url: n.data?.url, tag: n.tag, insignia: n.badge,
      })),
    )
  async function esperarAviso(cumple) {
    for (let i = 0; i < 50; i++) {
      const hallado = (await enPantalla()).find(cumple)
      if (hallado) return hallado
      await p1.waitForTimeout(200)
    }
    return null
  }
  const entregar = (data) => cdp.send('ServiceWorker.deliverPushMessage', { origin: BASE, registrationId: registro.registrationId, data })

  // Primero uno que no se puede leer: el trabajador recién despertado por
  // DevTools a veces pierde el primero, y así ese no es el que se mide.
  await entregar('no es json')
  ok(Boolean(await esperarAviso((n) => n.titulo === 'Tienes un aviso nuevo en Metal Work' && n.url === '/avisos')),
    'Si el contenido no se puede leer, sale «Tienes un aviso nuevo en Metal Work» y lleva a la lista.')

  await entregar(JSON.stringify({ id: aviso.id, titulo, cuerpo: 'RQ 0001: 4 planchas LAF 3 mm', sinLeer: 3 }))
  const mostrado = await esperarAviso((n) => n.titulo === titulo)
  ok(Boolean(mostrado), 'El trabajador muestra el aviso con su título.')
  ok(mostrado?.cuerpo === 'RQ 0001: 4 planchas LAF 3 mm', 'Con su detalle.')
  ok(mostrado?.url === `/avisos/abrir/${aviso.id}`, 'Y al tocarlo abre ese aviso.')
  ok(mostrado?.tag === aviso.id, 'El mismo aviso repetido no se apila.')
  await entregar(JSON.stringify({ id: aviso.id, titulo, cuerpo: 'RQ 0001: 4 planchas LAF 3 mm', sinLeer: 3 }))
  await p1.waitForTimeout(1500)
  ok((await enPantalla()).filter((n) => n.titulo === titulo).length === 1, 'Llegado dos veces, se ve una.')
  const insignia = await p1.request.get(new URL(mostrado?.insignia ?? '/x', BASE).href)
  ok(insignia.ok() && (insignia.headers()['content-type'] ?? '').includes('image/png'), 'La insignia de la barra de Android se sirve sin sesión.')

  await p1.goto(`${BASE}/avisos/abrir/${aviso.id}`, { waitUntil: 'networkidle' })
  ok(new URL(p1.url()).pathname === '/requerimientos', `Tocar el aviso abre su pantalla (${new URL(p1.url()).pathname}).`)
  const { rows: [leido] } = await base.query('select leida_en from public.notificaciones where id = $1', [aviso.id])
  ok(Boolean(leido?.leida_en), 'Y lo marca leído.')
  const { rows: [ajeno] } = await base.query("select id from public.notificaciones where usuario_id = $1 limit 1", [yoLogistica])
  if (ajeno) {
    await p1.goto(`${BASE}/avisos/abrir/${ajeno.id}`, { waitUntil: 'networkidle' })
    const { rows: [sigue] } = await base.query('select leida_en from public.notificaciones where id = $1', [ajeno.id])
    ok(new URL(p1.url()).pathname === '/avisos', 'El aviso de otra cuenta lleva a la lista, sin abrirlo.')
    ok(sigue && (await base.query('select leida_en is not distinct from $2::timestamptz as igual from public.notificaciones where id = $1', [ajeno.id, sigue.leida_en])).rows[0].igual, 'Y no lo toca.')
  }

  // 3. Sigue activo al recargar; al salir se suelta ---------------------------------------------
  console.log('Recargar, salir y otra cuenta en el mismo celular')
  await p1.goto(`${BASE}/avisos`, { waitUntil: 'networkidle' })
  await conReact(p1)
  const tarjeta = p1.locator('main [data-avisos-celular]')
  await tarjeta.waitFor()
  ok((await tarjeta.getAttribute('data-avisos-celular')) === 'activo', 'En /avisos del teléfono sale activo después de recargar.')
  ok((await desborde(p1)) <= 0, 'Y /avisos no se sale de ancho en 390.')
  await p1.screenshot({ path: join(CAPTURAS, '4-avisos-activo-390.png') })

  mas = await abrirMas(p1)
  await Promise.all([p1.waitForURL(/\/ingresar/), mas.getByRole('button', { name: 'Cerrar sesión' }).tap()])
  ok((await aparatosDe(yoAlmacen)).length === 0, 'Al salir, el aparato se suelta: a Almacén ya no le llegan avisos ahí.')
  ok(!(await ctx1.cookies()).some((c) => c.name === 'mw-avisos-aparato' && c.value), 'Y la galleta se borra.')

  const { pagina: p2, errores: e2 } = await entrar(ctx1, LOGISTICA)
  mas = await abrirMas(p2)
  await mas.locator('[data-avisos-celular]').waitFor()
  ok((await mas.locator('[data-avisos-celular]').getAttribute('data-avisos-celular')) === 'apagado',
    'Logística, en el mismo celular, los ve apagados: no hereda los de Almacén.')
  await mas.getByRole('button', { name: 'Activar avisos en este celular' }).tap()
  await mas.locator('[data-avisos-celular="activo"]').waitFor({ timeout: 15000 })
  ok((await aparatosDe(yoLogistica)).length === 1 && (await aparatosDe(yoAlmacen)).length === 0, 'Los activa y el aparato queda a nombre de Logística.')
  await mas.getByRole('button', { name: 'Dejar de recibirlos' }).tap()
  await mas.locator('[data-avisos-celular="apagado"]').waitFor({ timeout: 15000 })
  ok((await aparatosDe(yoLogistica)).length === 0, '«Dejar de recibirlos» lo quita.')
  ok(await mas.getByRole('status').filter({ hasText: 'Ya no te llegarán avisos a este celular' }).isVisible(), 'Y lo dice.')
  await p2.keyboard.press('Escape')
  ok(e1.length === 0 && e2.length === 0, `Sin errores de consola (${[...e1, ...e2].join(' | ') || 'ninguno'}).`)
  await ctx1.close()

  // 4. La aplicación instalada, bloqueados y el iPhone sin instalar -----------------------------
  console.log('La aplicación instalada')
  const ctx2 = await contexto(TELEFONO, { instalada: true })
  const { pagina: p3 } = await entrar(ctx2, ALMACEN)
  const banda = p3.locator('[data-aviso-activar-avisos]')
  await banda.waitFor({ timeout: 10000 })
  ok(await banda.getByText('Activa los avisos: te llegan aunque la aplicación esté cerrada.').isVisible(), 'La aplicación instalada ofrece activarlos arriba.')
  await p3.screenshot({ path: join(CAPTURAS, '5-instalada-aviso-arriba-390.png') })
  await banda.getByRole('button', { name: 'Activar' }).tap()
  await banda.getByText('Los avisos te llegan a este celular.').waitFor({ timeout: 15000 })
  ok((await aparatosDe(yoAlmacen)).length === 1, 'Con un toque quedan activos.')
  const iconoNum = await p3.evaluate(() => 'setAppBadge' in navigator)
  ok(iconoNum, 'El navegador deja poner el número sobre el ícono.')
  await banda.getByRole('button', { name: 'No mostrar más este aviso' }).tap()
  await p3.reload({ waitUntil: 'networkidle' })
  await conReact(p3)
  ok((await p3.locator('[data-aviso-activar-avisos]').count()) === 0, 'Descartado, no vuelve.')
  mas = await abrirMas(p3)
  await mas.getByRole('button', { name: 'Dejar de recibirlos' }).tap()
  await mas.locator('[data-avisos-celular="apagado"]').waitFor({ timeout: 15000 })
  await ctx2.close()

  console.log('Bloqueados')
  const ctx3 = await contexto(TELEFONO, { estado: 'denied' })
  const { pagina: p4 } = await entrar(ctx3, ALMACEN)
  mas = await abrirMas(p4)
  await mas.locator('[data-avisos-celular="bloqueado"]').waitFor({ timeout: 10000 })
  ok(await mas.getByText('Los avisos están bloqueados para Metal Work en este celular.').isVisible(), 'Bloqueados, lo dice.')
  ok(await mas.getByText(/Notificaciones › Permitir/).isVisible(), 'Y dónde se cambia.')
  await mas.locator('[data-avisos-celular]').scrollIntoViewIfNeeded()
  await p4.screenshot({ path: join(CAPTURAS, '6-bloqueados-390.png') })
  await ctx3.close()

  console.log('iPhone sin instalar')
  const ctx4 = await contexto(TELEFONO, { iphone: true, sinPush: true })
  const { pagina: p5 } = await entrar(ctx4, ALMACEN)
  mas = await abrirMas(p5)
  await mas.locator('[data-avisos-celular="iphone-sin-instalar"]').waitFor({ timeout: 10000 })
  ok(await mas.getByText(/En el iPhone los avisos llegan solo a la aplicación instalada/).isVisible(), 'En el iPhone sin instalar, dice que primero hay que instalarla.')
  await mas.locator('[data-avisos-celular]').scrollIntoViewIfNeeded()
  await p5.screenshot({ path: join(CAPTURAS, '7-iphone-sin-instalar-390.png') })
  await ctx4.close()

  // 5. En el monitor ---------------------------------------------------------------------------
  console.log('En el monitor')
  const ctx5 = await contexto(MONITOR)
  const { pagina: p6, errores: e6 } = await entrar(ctx5, ALMACEN)
  await p6.goto(`${BASE}/avisos`, { waitUntil: 'networkidle' })
  await conReact(p6)
  ok(!(await p6.locator('main [data-avisos-celular]').isVisible().catch(() => false)), 'En el monitor /avisos no muestra el bloque del celular.')
  ok((await p6.locator('h1').innerText()).includes('Avisos'), 'La página de avisos abre igual.')
  await p6.screenshot({ path: join(CAPTURAS, '8-avisos-monitor-1440.png') })
  ok(e6.length === 0, `Sin errores de consola en el monitor (${e6.join(' | ') || 'ninguno'}).`)
  await ctx5.close()
} catch (e) {
  fallas++
  console.error(e)
} finally {
  await base.query("delete from public.aparatos_de_avisos where endpoint like 'https://push.banco.test/%'").catch(() => {})
  await base.end()
  await navegador.close()
}

console.log(fallas ? `✘ ${fallas} falla(s)` : '✔ los avisos se activan en el celular')
process.exit(fallas ? 1 : 0)
