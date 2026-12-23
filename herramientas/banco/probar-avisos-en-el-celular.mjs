/**
 * Activar los avisos en el celular (migración 20261210200000), con clic real en
 * el banco y la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Almacén, en el teléfono: «Más» ofrece «Activar avisos en este celular»;
 *      tres toques en el mismo instante dejan un solo aparato, a su nombre.
 *      «Enviarme uno de prueba» dice si de verdad salió, mirando lo que la
 *      función de envío anota: salió, falló con su motivo, o el envío no está
 *      configurado. Otra dentro del minuto se rechaza.
 *   2. El aviso que llega: el trabajador lo muestra con su título y su detalle;
 *      tocarlo con la aplicación abierta lo abre en la misma pantalla, sin
 *      recargarla; con la aplicación cerrada, `/avisos/abrir/<id>` lo marca
 *      leído y abre su pantalla.
 *   3. Recargada la pantalla, sigue activo; si la base lo quitó (el servicio
 *      dijo que ya no existe), sale apagado. Al salir del sistema se suelta; si
 *      la sesión terminó sin salir, la cuenta que entra en el mismo celular lo
 *      suelta. «Dónde te llegan» en /avisos lista los aparatos.
 *   4. En la aplicación instalada que no los activó, el aviso de arriba
 *      ofrece activarlos y se descarta; bloqueados, se dice una vez y dónde
 *      cambiarlo; en el iPhone sin instalar, cómo instalarla.
 *   5. En el monitor, /avisos lista los aparatos y «Quitar» quita el celular
 *      perdido; sin aparatos, no muestra nada del celular.
 *
 * Chromium sin cabeza no tiene servicio de avisos (Google le contesta
 * «Registration failed»): la prueba le da al navegador una suscripción de
 * mentira con la misma forma que la real, y el aviso que llega lo entrega con
 * el protocolo de DevTools (`ServiceWorker.deliverPushMessage`). El banco no
 * tiene pg_net ni Vault: se imitan mientras dura la prueba, y lo que anotaría
 * la función de envío se anota a mano. Lo que hace esa función con Google y
 * Apple lo prueba `probar-envio-al-celular.mjs`.
 *
 * La base del banco nombra su servicio de mentira (`avisos.servicio_de_prueba`).
 * La primera vez lo pone la prueba y espera a que `servidor.mjs` suelte las
 * conexiones que tenía abiertas de antes, que no lo ven: las cierra solas a los
 * diez segundos sin uso. No hace falta reiniciarlo.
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
const SERVICIO = 'push.banco.test'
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
const aparatosDe = async (id) =>
  (await base.query(`select id, endpoint, aparato from public.aparatos_de_avisos where usuario_id = $1 and endpoint like 'https://${SERVICIO}/%'`, [id])).rows
const yoAlmacen = await idDe(ALMACEN)
const yoLogistica = await idDe(LOGISTICA)
if (!yoAlmacen || !yoLogistica) throw new Error('Faltan las cuentas del banco: corre preparar.sh.')

// El servicio de mentira, nombrado en la base del banco.
const { rows: [ajuste] } = await base.query("select current_setting('avisos.servicio_de_prueba', true) as valor")
if (ajuste?.valor !== SERVICIO) {
  await base.query(`alter database ${base.escapeIdentifier(base.database)} set avisos.servicio_de_prueba = '${SERVICIO}'`)
  const { rows: [{ ahora }] } = await base.query('select clock_timestamp()::text as ahora')
  const deAntes = async () =>
    (await base.query(
      `select count(*)::int as n from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and backend_start < $1::timestamptz`,
      [ahora],
    )).rows[0].n
  for (let i = 0; i < 60 && (await deAntes()) > 0; i++) await new Promise((r) => setTimeout(r, 1000))
  if ((await deAntes()) > 0) {
    console.error(`La base ahora nombra ${SERVICIO}, pero el servidor del banco no suelta sus conexiones de antes: reinicia servidor.mjs y vuelve a correr la prueba.`)
    process.exit(1)
  }
  console.log(`  · la base ahora nombra ${SERVICIO}, y las conexiones del banco ya lo ven`)
}

// pg_net y el Vault de mentira, solo mientras dura la prueba.
const { rows: [esquemas] } = await base.query("select to_regnamespace('net') is not null as net, to_regnamespace('vault') is not null as vault")
if (esquemas.net || esquemas.vault) throw new Error('El banco ya tiene net o vault: esta prueba los imita y no los pisa.')
await base.query(`
  create schema net;
  create table net.llamadas (en timestamptz default clock_timestamp(), url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer)
  returns bigint language sql as $$ insert into net.llamadas (url, body, headers) values (url, body, headers); select 1::bigint $$;
  create schema vault;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
  insert into vault.decrypted_secrets values
    ('avisos_celular_url', 'https://funciones.banco.test/avisos-al-celular'),
    ('avisos_celular_secreto', 'secreto-del-banco');
`)

await base.query(`delete from public.aparatos_de_avisos where endpoint like 'https://${SERVICIO}/%'`)
/** La prueba del minuto anterior dejaría la de ahora fuera: se corre una hora atrás. */
const correrLasPruebas = () =>
  base.query(
    "update public.notificaciones set creado_en = creado_en - interval '1 hour' where origen_tabla = 'aparatos_de_avisos' and usuario_id in ($1, $2) and creado_en > now() - interval '1 minute'",
    [yoAlmacen, yoLogistica],
  )
await correrLasPruebas()

/** Espera a que la base mande a la función de envío un aviso de prueba nuevo de esta persona, y lo devuelve. */
const yaVistas = new Set()
async function esperarLlamada(usuario) {
  for (let i = 0; i < 50; i++) {
    const { rows } = await base.query(
      `select n.id from net.llamadas l join public.notificaciones n on n.id = (l.body->>'notificacion')::uuid
        where n.usuario_id = $1 and n.origen_tabla = 'aparatos_de_avisos' order by l.en desc limit 1`,
      [usuario],
    )
    if (rows[0] && !yaVistas.has(rows[0].id)) {
      yaVistas.add(rows[0].id)
      return rows[0].id
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  return null
}
/** Lo que anotaría la función de envío. */
const anotarEnvio = (usuario, error = null) =>
  base.query(
    `update public.aparatos_de_avisos set ultimo_intento_en = now(), ultimo_envio_en = case when $2::text is null then now() else ultimo_envio_en end, ultimo_error = $2
      where usuario_id = $1 and endpoint like 'https://${SERVICIO}/%'`,
    [usuario, error],
  )

/**
 * La suscripción de mentira: misma forma que la de Chrome (endpoint https,
 * claves p256dh y auth, la clave del servidor en `options`), guardada en el
 * almacenamiento de la página para que sobreviva a recargar, como la real.
 */
function suscripcionDeMentira({ estado = 'granted', alPedir, instalada = false, sinPush = false, servicio } = {}) {
  if (sinPush) {
    delete window.PushManager
    return
  }
  if (estado !== 'granted' || alPedir) {
    let ahora = estado
    Object.defineProperty(Notification, 'permission', { get: () => ahora })
    Notification.requestPermission = async () => (ahora = alPedir ?? ahora)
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
    // Como Chrome: el mismo navegador da la misma dirección mientras no se quite.
    const ya = localStorage.getItem(CLAVE)
    if (ya) return comoSuscripcion(JSON.parse(ya))
    const aleatorio = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    const d = {
      endpoint: `https://${servicio}/${aleatorio()}`,
      p256dh: `B${aleatorio()}${aleatorio()}${aleatorio()}${aleatorio()}`.slice(0, 87),
      auth: aleatorio().slice(0, 22),
      clave: Array.from(new Uint8Array(opciones.applicationServerKey)),
    }
    localStorage.setItem(CLAVE, JSON.stringify(d))
    return comoSuscripcion(d)
  }
}

// El navegador se lanza dentro del `try`: si no arranca, el `finally` igual quita net y vault.
let navegador = null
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
    permissions: (opciones.estado ?? 'granted') === 'granted' && !opciones.alPedir ? ['notifications'] : [],
  })
  await ctx.addInitScript(suscripcionDeMentira, { ...opciones, servicio: SERVICIO })
  return ctx
}

/** La red quieta, a lo sumo diez segundos: con Next 16 una precarga abandonada la deja «abierta» para siempre. */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await quieta(pagina)
}
async function recargar(pagina) {
  await pagina.reload({ waitUntil: 'load' })
  await quieta(pagina)
}

async function entrar(ctx, correo) {
  const pagina = await ctx.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error') errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 300)))
  await ir(pagina, '/ingresar')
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
const galletaDe = async (ctx) => (await ctx.cookies()).find((c) => c.name === 'mw-avisos-aparato' && c.value)

try {
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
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
  await bloque.scrollIntoViewIfNeeded()
  await p1.screenshot({ path: join(CAPTURAS, '1-mas-apagado-390.png') })
  // Tres toques en el mismo instante, antes de que React pinte nada.
  await activar.evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  await mas.locator('[data-avisos-celular="activo"]').waitFor({ timeout: 15000 })
  ok(await mas.getByText('Este celular está anotado para recibir tus avisos.').isVisible(), 'Dice que el celular quedó anotado.')
  ok(await mas.getByRole('status').filter({ hasText: 'Listo: este celular quedó anotado' }).isVisible(), 'Y lo confirma con su siguiente paso.')
  let filas = await aparatosDe(yoAlmacen)
  ok(filas.length === 1, `Tres toques en el mismo instante dejan un solo aparato, a nombre de Almacén (${filas.length}).`)
  ok(filas[0]?.aparato === 'Android · Chrome', `Se reconoce como «${filas[0]?.aparato}».`)
  const galleta = await galletaDe(ctx1)
  ok(Boolean(galleta) && decodeURIComponent(galleta.value).startsWith(`${yoAlmacen}|https://${SERVICIO}/`), 'La galleta dice de quién es el aparato, para soltarlo al salir.')
  await p1.screenshot({ path: join(CAPTURAS, '2-mas-activo-390.png') })

  // La prueba que sale
  const probar = mas.getByRole('button', { name: /Enviarme uno de prueba|Mirando si salió/ })
  await probar.tap()
  const llamada = await esperarLlamada(yoAlmacen)
  ok(Boolean(llamada), 'La prueba sale de la base hacia la función de envío.')
  ok(await mas.getByRole('button', { name: 'Mirando si salió…' }).isVisible(), 'Mientras, el botón dice que está mirando si salió.')
  await anotarEnvio(yoAlmacen)
  await mas.getByRole('status').filter({ hasText: 'Salió a tu celular' }).waitFor({ timeout: 15000 })
  ok(true, 'Cuando la función anota que salió, lo dice: «Salió a tu celular».')
  const { rows: pruebas } = await base.query(
    "select id from public.notificaciones where usuario_id = $1 and origen_tabla = 'aparatos_de_avisos' and creado_en > now() - interval '1 minute'",
    [yoAlmacen],
  )
  ok(pruebas.length === 1, 'La prueba deja un aviso en la campana de Almacén.')
  await p1.screenshot({ path: join(CAPTURAS, '3-prueba-salio-390.png') })
  await probar.tap()
  let alerta = mas.getByRole('alert')
  await alerta.waitFor({ timeout: 15000 })
  ok((await alerta.innerText()).includes('menos de un minuto'), `Otra dentro del minuto se rechaza: «${await alerta.innerText()}».`)

  // La prueba que falla
  await correrLasPruebas()
  await probar.tap()
  ok(Boolean(await esperarLlamada(yoAlmacen)), 'La segunda prueba también sale hacia la función.')
  await anotarEnvio(yoAlmacen, 'El servicio de avisos no lo aceptó (500).')
  await alerta.filter({ hasText: 'no salió' }).waitFor({ timeout: 15000 })
  ok((await alerta.innerText()).includes('El aviso de prueba no salió. El servicio de avisos no lo aceptó (500).'),
    `Si la función anota un fallo, lo dice con su motivo: «${await alerta.innerText()}».`)

  // La función no anota nada (la clave entre la base y la función no coincide)
  await correrLasPruebas()
  await probar.tap()
  ok(Boolean(await esperarLlamada(yoAlmacen)), 'La tercera prueba sale hacia la función, que no contesta nada.')
  const noSeSabe = mas.locator('[role="status"][data-tono="aviso"]')
  await noSeSabe.waitFor({ timeout: 35000 })
  ok((await noSeSabe.innerText()).includes('todavía no se sabe si salió'), 'A los 20 s sin nada anotado, dice que no se sabe si salió.')
  ok(!(await noSeSabe.getAttribute('class')).includes('text-exito'), 'Y no lo pinta en verde, como lo que salió.')

  // Sin el envío configurado
  await correrLasPruebas()
  await base.query("update vault.decrypted_secrets set decrypted_secret = '' where name = 'avisos_celular_url'")
  await probar.tap()
  await alerta.filter({ hasText: 'no está configurado' }).waitFor({ timeout: 15000 })
  ok(true, `Sin el envío configurado no lo da por mandado: «${await alerta.innerText()}».`)
  await base.query("update vault.decrypted_secrets set decrypted_secret = 'https://funciones.banco.test/avisos-al-celular' where name = 'avisos_celular_url'")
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

  const carga = JSON.stringify({ id: aviso.id, usuario: yoAlmacen, titulo, cuerpo: 'RQ 0001: 4 planchas LAF 3 mm', ruta: '/requerimientos', origen: null, sinLeer: 3 })
  await entregar(carga)
  const mostrado = await esperarAviso((n) => n.titulo === titulo)
  ok(Boolean(mostrado), 'El trabajador muestra el aviso con su título.')
  ok(mostrado?.cuerpo === 'RQ 0001: 4 planchas LAF 3 mm', 'Con su detalle.')
  ok(mostrado?.url === `/avisos/abrir/${aviso.id}`, 'Y con la aplicación cerrada, al tocarlo abre ese aviso.')
  ok(mostrado?.tag === aviso.id, 'El mismo aviso repetido no se apila.')
  await entregar(carga)
  await p1.waitForTimeout(1500)
  ok((await enPantalla()).filter((n) => n.titulo === titulo).length === 1, 'Llegado dos veces, se ve una.')
  const insignia = await p1.request.get(new URL(mostrado?.insignia ?? '/x', BASE).href)
  ok(insignia.ok() && (insignia.headers()['content-type'] ?? '').includes('image/png'), 'La insignia de la barra de Android se sirve sin sesión.')

  // Tocarlo con la aplicación abierta: el trabajador le pide a la pantalla que lo abra.
  await ir(p1, '/avisos')
  await conReact(p1)
  await p1.evaluate(() => (window.__sinRecargar = true))
  const trabajador = ctx1.serviceWorkers().find((w) => w.url().endsWith('/sw.js'))
  let tocadoDesdeElTrabajador = false
  if (trabajador) {
    tocadoDesdeElTrabajador = await trabajador
      .evaluate(async (tag) => {
        const [n] = await self.registration.getNotifications({ tag })
        if (!n) return false
        // Un evento armado por la prueba no deja usar `waitUntil` (el trabajador
        // lo dice en la consola), pero lo que el trabajador hace corre igual.
        self.dispatchEvent(new NotificationEvent('notificationclick', { notification: n }))
        return true
      }, aviso.id)
      .catch(() => false)
  }
  if (!tocadoDesdeElTrabajador) {
    console.log('    (el trabajador no se dejó tocar desde la prueba: se le manda a la pantalla lo mismo que él)')
    await p1.evaluate((m) => {
      const canal = new MessageChannel()
      navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: m, ports: [canal.port2] }))
    }, { tipo: 'metal-work:abrir-aviso', id: aviso.id, usuario: yoAlmacen, ruta: '/requerimientos', origen: null })
  }
  await p1.waitForURL((u) => u.pathname === '/requerimientos', { timeout: 15000 }).catch(() => {})
  ok(new URL(p1.url()).pathname === '/requerimientos', `Con la aplicación abierta, tocar el aviso abre su pantalla (${new URL(p1.url()).pathname}).`)
  ok(await p1.evaluate(() => window.__sinRecargar === true), 'Sin recargar la pantalla: no se pierde lo que se estaba escribiendo.')
  let { rows: [leido] } = await base.query('select leida_en from public.notificaciones where id = $1', [aviso.id])
  ok(Boolean(leido?.leida_en), 'Y lo marca leído.')
  ok((await enPantalla()).filter((n) => n.titulo === titulo).length === 0 || !tocadoDesdeElTrabajador, 'El aviso tocado se va de la barra del celular.')

  // Con la aplicación cerrada: la ruta que abre el trabajador.
  await base.query('update public.notificaciones set leida_en = null where id = $1', [aviso.id])
  await ir(p1, `/avisos/abrir/${aviso.id}`)
  ok(new URL(p1.url()).pathname === '/requerimientos', `Con la aplicación cerrada, tocarlo abre su pantalla (${new URL(p1.url()).pathname}).`)
  ;({ rows: [leido] } = await base.query('select leida_en from public.notificaciones where id = $1', [aviso.id]))
  ok(Boolean(leido?.leida_en), 'Y lo marca leído.')
  const { rows: [ajeno] } = await base.query('select id, leida_en from public.notificaciones where usuario_id = $1 limit 1', [yoLogistica])
  if (ajeno) {
    await ir(p1, `/avisos/abrir/${ajeno.id}`)
    const { rows: [despues] } = await base.query('select leida_en from public.notificaciones where id = $1', [ajeno.id])
    ok(new URL(p1.url()).pathname === '/avisos', 'El aviso de otra cuenta lleva a la lista, sin abrirlo.')
    ok(String(despues?.leida_en) === String(ajeno.leida_en), 'Y no lo toca.')
  }

  // 3. Recargar, quitado por la base, salir y otra cuenta en el mismo celular ---------------------
  console.log('Recargar, salir y otra cuenta en el mismo celular')
  await ir(p1, '/avisos')
  await conReact(p1)
  const enLaPagina = p1.locator('main [data-avisos-celular]')
  await enLaPagina.waitFor()
  ok((await enLaPagina.getAttribute('data-avisos-celular')) === 'activo', 'En /avisos del teléfono sale activo después de recargar.')
  ok(await p1.locator('main [data-tus-aparatos]').getByText('Android · Chrome').isVisible(), '«Dónde te llegan» lista este celular.')
  ok(await p1.locator('main [data-tus-aparatos] [data-este]').getByText('Este celular').isVisible(), 'Y lo marca como «Este celular».')
  ok(await p1.getByRole('link', { name: 'Tus celulares (1)' }).isVisible(), 'Arriba, «Tus celulares (1)» lleva a la lista del pie.')
  ok((await desborde(p1)) <= 0, 'Y /avisos no se sale de ancho en 390.')
  await p1.locator('main [data-avisos-celular]').scrollIntoViewIfNeeded()
  await p1.screenshot({ path: join(CAPTURAS, '4-avisos-activo-390.png') })

  // El servicio dijo que el aparato ya no existe y la función lo quitó.
  await base.query(`delete from public.aparatos_de_avisos where usuario_id = $1 and endpoint like 'https://${SERVICIO}/%'`, [yoAlmacen])
  await recargar(p1)
  await conReact(p1)
  await p1.locator('main [data-avisos-celular="apagado"]').waitFor({ timeout: 10000 }).catch(() => {})
  ok((await p1.locator('main [data-avisos-celular]').getAttribute('data-avisos-celular')) === 'apagado',
    'Si la base lo quitó, sale apagado y no «activo» por lo que dice la galleta.')
  ok(!(await galletaDe(ctx1)), 'Y la galleta se va.')
  await p1.locator('main').getByRole('button', { name: 'Activar avisos en este celular' }).tap()
  await p1.locator('main [data-avisos-celular="activo"]').waitFor({ timeout: 15000 })
  ok((await aparatosDe(yoAlmacen)).length === 1, 'Se vuelve a activar con un toque.')

  mas = await abrirMas(p1)
  await Promise.all([p1.waitForURL(/\/ingresar/), mas.getByRole('button', { name: 'Cerrar sesión' }).tap()])
  ok((await aparatosDe(yoAlmacen)).length === 0, 'Al salir, el aparato se suelta: a Almacén ya no le llegan avisos ahí.')
  ok(!(await galletaDe(ctx1)), 'Y la galleta se borra.')

  const { pagina: p2, errores: e2 } = await entrar(ctx1, LOGISTICA)
  mas = await abrirMas(p2)
  await mas.locator('[data-avisos-celular]').waitFor()
  ok((await mas.locator('[data-avisos-celular]').getAttribute('data-avisos-celular')) === 'apagado',
    'Logística, en el mismo celular, los ve apagados: no hereda los de Almacén.')
  await mas.getByRole('button', { name: 'Activar avisos en este celular' }).tap()
  await mas.locator('[data-avisos-celular="activo"]').waitFor({ timeout: 15000 })
  ok((await aparatosDe(yoLogistica)).length === 1 && (await aparatosDe(yoAlmacen)).length === 0, 'Los activa y el aparato queda a nombre de Logística.')
  await p2.keyboard.press('Escape')

  // La sesión de Logística termina sin salir (venció) y entra Almacén en el mismo celular.
  const queda = (await ctx1.cookies()).filter((c) => c.name === 'mw-avisos-aparato')
  await ctx1.clearCookies()
  await ctx1.addCookies(queda)
  const { pagina: p2b, errores: e2b } = await entrar(ctx1, ALMACEN)
  mas = await abrirMas(p2b)
  await mas.locator('[data-avisos-celular]').waitFor()
  for (let i = 0; i < 25 && (await aparatosDe(yoLogistica)).length; i++) await p2b.waitForTimeout(200)
  ok((await aparatosDe(yoLogistica)).length === 0, 'Si Logística no salió, al entrar Almacén el celular se suelta: ya no le llegan los avisos de Logística.')
  ok((await mas.locator('[data-avisos-celular]').getAttribute('data-avisos-celular')) === 'apagado', 'Y Almacén lo ve apagado.')
  await mas.getByRole('button', { name: 'Activar avisos en este celular' }).tap()
  await mas.locator('[data-avisos-celular="activo"]').waitFor({ timeout: 15000 })
  ok((await aparatosDe(yoAlmacen)).length === 1, 'Almacén lo activa: queda a su nombre (se usa en el monitor, abajo).')
  await mas.getByRole('button', { name: 'Dejar de recibirlos' }).waitFor()
  await p2b.keyboard.press('Escape')
  ok(![...e1, ...e2, ...e2b].length, `Sin errores de consola (${[...e1, ...e2, ...e2b].join(' | ') || 'ninguno'}).`)

  // «Dejar de recibirlos», en otro celular de Logística
  const ctx1b = await contexto(TELEFONO)
  const { pagina: p2c } = await entrar(ctx1b, LOGISTICA)
  mas = await abrirMas(p2c)
  await mas.getByRole('button', { name: 'Activar avisos en este celular' }).tap()
  await mas.locator('[data-avisos-celular="activo"]').waitFor({ timeout: 15000 })
  await mas.getByRole('button', { name: 'Dejar de recibirlos' }).tap()
  await mas.locator('[data-avisos-celular="apagado"]').waitFor({ timeout: 15000 })
  ok((await aparatosDe(yoLogistica)).length === 0, '«Dejar de recibirlos» lo quita.')
  ok(await mas.getByRole('status').filter({ hasText: 'Ya no te llegarán avisos a este celular' }).isVisible(), 'Y lo dice.')
  await ctx1b.close()

  // 4. La aplicación instalada, bloqueados y el iPhone sin instalar -----------------------------
  console.log('La aplicación instalada')
  const ctx2 = await contexto(TELEFONO, { instalada: true })
  const { pagina: p3 } = await entrar(ctx2, LOGISTICA)
  const banda = p3.locator('[data-aviso-activar-avisos]')
  await banda.waitFor({ timeout: 10000 })
  ok(await banda.getByText('Activa los avisos: te llegan aunque la aplicación esté cerrada.').isVisible(), 'La aplicación instalada ofrece activarlos arriba.')
  const equis = await banda.getByRole('button', { name: 'No mostrar más este aviso' }).boundingBox()
  ok(equis && equis.width >= 44 && equis.height >= 44, `La ✕ mide 44 px para el dedo (${equis?.width}×${equis?.height}).`)
  await p3.screenshot({ path: join(CAPTURAS, '5-instalada-aviso-arriba-390.png') })
  await banda.getByRole('button', { name: 'Activar' }).tap()
  await banda.getByText('Los avisos te llegan a este celular.').waitFor({ timeout: 15000 })
  ok((await aparatosDe(yoLogistica)).length === 1, 'Con un toque quedan activos.')
  ok(await p3.evaluate(() => 'setAppBadge' in navigator), 'El navegador deja poner el número sobre el ícono.')
  await banda.getByRole('button', { name: 'Cerrar este aviso' }).tap()
  await banda.waitFor({ state: 'detached', timeout: 5000 })
  await recargar(p3)
  await conReact(p3)
  ok((await p3.locator('[data-aviso-activar-avisos]').count()) === 0, 'Activados, la banda se cierra y no vuelve al recargar.')

  // Salir suelta el celular. Al volver a entrar quedan apagados, y la banda lo dice:
  // cerrar el «te llegan a este celular» no era decir que no los quiere.
  await ctx2.addInitScript(() => {
    navigator.clearAppBadge = () => {
      sessionStorage.setItem('prueba:numero', 'quitado')
      return Promise.resolve()
    }
  })
  mas = await abrirMas(p3)
  await Promise.all([p3.waitForURL(/\/ingresar/), mas.getByRole('button', { name: 'Cerrar sesión' }).tap()])
  await quieta(p3)
  ok((await aparatosDe(yoLogistica)).length === 0, 'Al salir, el celular se suelta.')
  ok((await p3.evaluate(() => sessionStorage.getItem('prueba:numero'))) === 'quitado', 'Y el número del ícono, que era de la cuenta que salió, se quita.')
  await p3.close()
  const { pagina: p3b } = await entrar(ctx2, LOGISTICA)
  const bandaOtraVez = p3b.locator('[data-aviso-activar-avisos]')
  await bandaOtraVez.getByRole('button', { name: 'Activar' }).waitFor({ timeout: 10000 })
  ok(true, 'Al volver a entrar, la banda dice que están apagados y ofrece activarlos.')
  await p3b.screenshot({ path: join(CAPTURAS, '5b-instalada-volvio-a-entrar-390.png') })
  await bandaOtraVez.getByRole('button', { name: 'Activar' }).tap()
  await bandaOtraVez.getByText('Los avisos te llegan a este celular.').waitFor({ timeout: 15000 })

  // Apagarlos sí es decir que no los quiere: la banda no insiste.
  mas = await abrirMas(p3b)
  await mas.getByRole('button', { name: 'Dejar de recibirlos' }).tap()
  await mas.locator('[data-avisos-celular="apagado"]').waitFor({ timeout: 15000 })
  await recargar(p3b)
  await conReact(p3b)
  await p3b.waitForTimeout(1500)
  ok((await p3b.locator('[data-aviso-activar-avisos]').count()) === 0, 'Quien los apagó no los ve ofrecidos otra vez.')

  // Y quien descarta la invitación tampoco.
  await p3b.evaluate(() => localStorage.removeItem('metalwork:avisos-celular-descartado'))
  await recargar(p3b)
  await conReact(p3b)
  await p3b.locator('[data-aviso-activar-avisos]').getByRole('button', { name: 'No mostrar más este aviso' }).tap()
  await recargar(p3b)
  await conReact(p3b)
  await p3b.waitForTimeout(1500)
  ok((await p3b.locator('[data-aviso-activar-avisos]').count()) === 0, 'Descartada la invitación, no vuelve.')
  await ctx2.close()

  console.log('Bloqueados')
  const ctx3 = await contexto(TELEFONO, { estado: 'denied' })
  const { pagina: p4 } = await entrar(ctx3, LOGISTICA)
  mas = await abrirMas(p4)
  await mas.locator('[data-avisos-celular="bloqueado"]').waitFor({ timeout: 10000 })
  ok(await mas.getByText('Los avisos están bloqueados en este celular.').isVisible(), 'Bloqueados, lo dice.')
  ok(await mas.getByText(/Permisos › Notificaciones › Permitir/).isVisible(), 'Y dónde se cambia en el navegador.')
  await mas.locator('[data-avisos-celular]').scrollIntoViewIfNeeded()
  await p4.screenshot({ path: join(CAPTURAS, '6-bloqueados-390.png') })
  await ctx3.close()

  console.log('Instalada, y la persona dice que no')
  const ctx3b = await contexto(TELEFONO, { instalada: true, estado: 'default', alPedir: 'denied' })
  const { pagina: p4b } = await entrar(ctx3b, LOGISTICA)
  await p4b.evaluate(() => localStorage.removeItem('metalwork:avisos-celular-descartado'))
  await recargar(p4b)
  await conReact(p4b)
  const banda2 = p4b.locator('[data-aviso-activar-avisos]')
  await banda2.waitFor({ timeout: 10000 })
  await banda2.getByRole('button', { name: 'Activar' }).tap()
  await banda2.getByText('Los avisos están bloqueados en este celular.').waitFor({ timeout: 10000 })
  ok((await banda2.getByRole('alert').count()) === 0, 'Dicho que no, arriba lo dice una vez, sin un aviso rojo que lo repita.')
  ok(await banda2.getByText(/Información de la aplicación › Notificaciones/).isVisible(), 'Y en la aplicación instalada, dónde se cambia en el celular.')
  mas = await abrirMas(p4b)
  ok((await mas.locator('[data-avisos-celular="bloqueado"]').getByRole('alert').count()) === 0, 'En «Más» tampoco se repite.')
  await ctx3b.close()

  console.log('iPhone sin instalar')
  const ctx4 = await contexto(TELEFONO, { iphone: true, sinPush: true })
  const { pagina: p5 } = await entrar(ctx4, LOGISTICA)
  mas = await abrirMas(p5)
  await mas.locator('[data-avisos-celular="iphone-sin-instalar"]').waitFor({ timeout: 10000 })
  ok(await mas.getByText(/Compartir › «Agregar a inicio»/).isVisible(), 'En el iPhone sin instalar, dice cómo instalarla.')
  await mas.locator('[data-avisos-celular]').scrollIntoViewIfNeeded()
  await p5.screenshot({ path: join(CAPTURAS, '7-iphone-sin-instalar-390.png') })
  await ctx4.close()

  // 5. En el monitor ---------------------------------------------------------------------------
  console.log('En el monitor')
  const ctx5 = await contexto(MONITOR)
  const { pagina: p6, errores: e6 } = await entrar(ctx5, ALMACEN)
  await ir(p6, '/avisos')
  await conReact(p6)
  ok(!(await p6.locator('main [data-avisos-celular]').isVisible().catch(() => false)), 'En el monitor /avisos no ofrece activar este equipo.')
  const lista = p6.locator('main [data-tus-aparatos]')
  ok(await lista.getByText('Android · Chrome').isVisible(), 'Pero lista el celular de Almacén, para quitarlo si se pierde.')
  ok((await lista.locator('[data-este]').count()) === 0, 'En el monitor ninguno sale como «Este celular».')
  await p6.getByRole('link', { name: 'Tus celulares (1)' }).click()
  await p6.waitForTimeout(500)
  const caja = await lista.boundingBox()
  ok(caja && caja.y >= 0 && caja.y < MONITOR.height, `«Tus celulares (1)» lleva a la lista del pie (queda a ${Math.round(caja?.y ?? -1)} px).`)
  await p6.screenshot({ path: join(CAPTURAS, '8-avisos-monitor-1440.png') })
  await lista.getByRole('button', { name: /^Quitar Android · Chrome, activado el / }).click()
  const seQuito = lista.getByRole('status').filter({ hasText: 'Se quitó' })
  await seQuito.waitFor({ timeout: 15000 })
  ok(await seQuito.isVisible(), `Dice que se quitó: «${await seQuito.innerText()}».`)
  ok(await lista.getByText('Ya no te llegan a ningún aparato.').isVisible(), 'Y, quitado el último, la lista lo dice en vez de irse.')
  ok((await p6.getByRole('link', { name: /^Tus celulares/ }).count()) === 0, 'Y arriba se va «Tus celulares (1)», sin repintar la página.')
  ok(await p6.evaluate(() => document.activeElement?.textContent === 'Dónde te llegan los avisos'), 'El cursor vuelve al título de la lista.')
  ok((await aparatosDe(yoAlmacen)).length === 0, '«Quitar» lo quita: al celular perdido ya no le llegan los avisos.')
  await recargar(p6)
  await conReact(p6)
  ok(!(await p6.locator('main [data-tus-aparatos]').isVisible().catch(() => false)), 'Sin aparatos, el monitor no muestra nada del celular.')
  // Si la lista no se puede leer, lo dice: vacía, quien perdió el celular creería que ya no le llega nada.
  await base.query('revoke select on public.aparatos_de_avisos from authenticated')
  try {
    await recargar(p6)
    await conReact(p6)
    const sinLista = p6.locator('main [data-sin-lista-de-aparatos]')
    ok(await sinLista.isVisible(), `Si no se puede leer la lista, lo dice: «${await sinLista.innerText().catch(() => '')}».`)
    ok((await p6.locator('main').getByRole('listitem').count()) > 0 || (await p6.locator('main h1').innerText()) === 'Avisos', 'Y /avisos sigue en pie.')
  } finally {
    await base.query('grant select on public.aparatos_de_avisos to authenticated')
  }
  ok(e6.length === 0, `Sin errores de consola en el monitor (${e6.join(' | ') || 'ninguno'}).`)
  await ctx5.close()
  await ctx1.close()
} catch (e) {
  fallas++
  console.error(e)
} finally {
  await base.query(`delete from public.aparatos_de_avisos where endpoint like 'https://${SERVICIO}/%'`).catch(() => {})
  await base.query('grant select on public.aparatos_de_avisos to authenticated').catch(() => {})
  await base.query('drop schema if exists net cascade; drop schema if exists vault cascade').catch(() => {})
  await base.end()
  await navegador?.close()
}

console.log(fallas ? `✘ ${fallas} falla(s)` : '✔ los avisos se activan en el celular')
process.exit(fallas ? 1 : 0)
