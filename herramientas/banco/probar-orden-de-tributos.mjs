/**
 * La orden de pago de tributos (migración 20261230601000), con clic real y la
 * cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Contabilidad la emite desde su menú con su declaración: toma su número
 *      OPT, tres toques al botón emiten una, y la segunda del mismo tributo y
 *      mes pide su nota.
 *   2. Gerencia la ve en «Por decidir», aprueba una y rechaza otra con motivo.
 *   3. Contabilidad lee el motivo y la vuelve a emitir: la nueva la reemplaza.
 *      Desde «Emitir orden de pago», la ventana pregunta si reemplaza a la
 *      rechazada; por otra parte del mismo mes (los intereses) pide su nota.
 *   4. Tesorería la paga con su constancia desde una cuenta de la caja: el
 *      egreso sale solo en la caja diaria. Anula ese pago y la paga otra vez,
 *      cerrando la ventana con el envío en camino: el botón gira y entra uno.
 *      El que no entró sin conexión se dice al volver a su fila. La que
 *      Contabilidad anula con la ventana de pagar abierta no se paga, dice por
 *      qué y no deja la constancia suelta.
 *   5. Contabilidad anula una sin pagar: queda con su número y su motivo.
 *   6. Logística y RR. HH. no la tienen en el menú ni entran por la dirección.
 *   7. Lo que la aplicación cuenta (globo, «Te toca») es lo que hay en la base,
 *      y un aviso abre la orden en la pestaña en la que está hoy.
 *
 * Capturas a 390 y 1440 en CAPTURAS. Deja en la base las órdenes que emite.
 * Variables: BANCO_CLAVE, BASE, CAPTURAS, BANCO_BASE.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const cuenta = (puesto) => `${puesto}.local@metalwork.test`
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const archivo = (nombre) => {
  const ruta = join(CAPTURAS, nombre)
  writeFileSync(ruta, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
  return ruta
}
const DECLARACION = archivo('declaracion-de-prueba.pdf')
const CONSTANCIA = archivo('constancia-de-prueba.pdf')

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
async function hasta(leer, cumple, ms = 15000) {
  const fin = Date.now() + ms
  let v = await leer()
  while (!cumple(v) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 250))
    v = await leer()
  }
  return v
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(puesto, viewport = { width: 1440, height: 900 }) {
  const telefono = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, isMobile: telefono, hasTouch: telefono, timezoneId: 'America/Lima', locale: 'es-PE' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', cuenta(puesto))
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  return { pagina, contexto, errores }
}
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
async function captura(pagina, nombre, fullPage = true) {
  // El botón de Next en desarrollo no es de la pantalla.
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none }' }).catch(() => {})
  await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage })
}
const cerrada = (v) => v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})

/** El menú del monitor trae «Pago de tributos» una vez y entra a 760 px de alto. */
async function mirarElMenu(pagina, puesto) {
  await pagina.setViewportSize({ width: 1440, height: 760 })
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  const menu = await pagina.evaluate(() => {
    const nav = [...document.querySelectorAll('aside nav, nav')].find((n) => n.querySelector('a[href="/codigos-internos"], a[href="/adquisiciones"], a[href="/"]'))
    if (!nav) return null
    return { alto: nav.scrollHeight, cabe: nav.clientHeight }
  })
  comprobar(menu !== null && menu.alto <= menu.cabe, `el menú de ${puesto} entra a 760 px de alto (${JSON.stringify(menu)})`)
  const enlaces = await pagina.locator('aside a[href="/tributos"]').count()
  comprobar(enlaces === 1, `y trae «Pago de tributos» una vez (${enlaces})`)
  await pagina.setViewportSize({ width: 1440, height: 900 })
}

/** La página y su lista no se salen de costado. */
async function noSeSale(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de costado (${sobra})`)
}

const antes = new Set((await consulta('select id from ordenes_tributo')).map((o) => o.id))
const nuevas = async () => (await consulta('select * from ordenes_tributo order by creado_en, numero')).filter((o) => !antes.has(o.id))
const [{ hoy }] = await consulta(`select to_char((now() at time zone 'America/Lima')::date, 'YYYY-MM-DD') hoy`)
const mas = (dias) => {
  const d = new Date(`${hoy}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

// Para volver a correrla: el último mes cerrado sin órdenes de IGV ni de renta.
const [{ mes: MES }] = await consulta(
  `select to_char(m, 'YYYY-MM') mes
     from generate_series(date_trunc('month', $1::date) - interval '36 months', date_trunc('month', $1::date) - interval '1 month', interval '1 month') m
    where not exists (select 1 from ordenes_tributo o where o.periodo = m::date and o.tributo in ('IGV', 'RENTA_MENSUAL'))
    order by m desc limit 1`,
  [hoy],
)

async function llenar(v, { tributo, detalle, monto, vence, nota }) {
  if (await v.locator('input[name="mes"]').count()) await v.locator('input[name="mes"]').fill(MES)
  if (tributo) await v.locator('select[name="tributo"]').selectOption(tributo)
  if (detalle) await v.locator('input[name="detalle"]').fill(detalle)
  if (monto) await v.locator('input[name="monto"]').fill(monto)
  if (vence) await v.locator('input[name="vence"]').fill(vence)
  if (nota) await v.locator('input[name="nota"]').fill(nota)
  await v.locator('input[name="archivo"]').setInputFiles(DECLARACION)
}

// 1. Contabilidad emite.
let igv, renta, otro
{
  const { pagina, contexto, errores } = await entrar('contabilidad')
  await mirarElMenu(pagina, 'Contabilidad')
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await pagina.locator('aside a[href="/tributos"]').click()
  await pagina.waitForURL((u) => u.pathname === '/tributos')
  comprobar(limpio(await pagina.locator('h1').innerText()) === 'Pago de tributos', 'Contabilidad entra desde su menú')
  comprobar((await pagina.locator('[data-aprobar-orden], [data-rechazar-orden], [data-pagar-orden]').count()) === 0, 'sin botones de aprobar ni de pagar')

  const emitir = pagina.locator('[data-emitir-orden=""]')
  const v = pagina.locator(VENTANA)
  await emitir.click()
  await v.waitFor()
  await captura(pagina, 'contabilidad-emitir-vacia-1440', false)
  comprobar(/^\d{4}-\d{2}$/.test(await v.locator('input[name="mes"]').inputValue()), 'el mes viene propuesto: el anterior')
  // Sin declaración el navegador no envía.
  await llenar(v, { tributo: 'IGV', monto: '18452.30', vence: mas(20) })
  await captura(pagina, 'contabilidad-emitir-1440', false)
  const boton = v.locator('button[type="submit"]')
  await boton.click()
  await boton.click({ timeout: 400 }).catch(() => {})
  await boton.click({ timeout: 400 }).catch(() => {})
  await cerrada(v)
  const [o] = await hasta(nuevas, (f) => f.length >= 1)
  igv = o
  comprobar((await nuevas()).length === 1, 'tres toques emiten una sola orden')
  comprobar(/^OPT-\d{4}-\d{4}$/.test(o?.numero ?? ''), `toma su número (${o?.numero})`)
  comprobar(o?.estado === 'POR_APROBAR' && Number(o?.monto) === 18452.3 && o?.nota === null, 'queda por aprobar, con su monto')
  const [obj] = await consulta(`select count(*)::int n from storage.objects where bucket_id = 'tributos' and name = $1`, [o?.declaracion_ruta])
  comprobar(obj.n === 1, 'su declaración está en Storage')
  const fila = pagina.locator(`[data-orden-tributo="${o?.numero}"]`)
  await fila.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(limpio(await fila.innerText()).includes('Espera a Gerencia'), 'la fila dice «Espera a Gerencia»')
  comprobar(limpio(await pagina.locator('[data-aviso-tributos]').innerText()).includes('Gerencia recibió el aviso'), 'y el encabezado, que Gerencia recibió el aviso')

  // La segunda del mismo mes avisa y pide su nota.
  await emitir.click()
  await v.waitFor()
  await llenar(v, { tributo: 'IGV', monto: '120', vence: mas(20) })
  comprobar(limpio(await v.locator('[data-ya-hay-orden]').innerText()).includes(igv.numero), 'la segunda del mismo tributo y mes avisa cuál ya está')
  await captura(pagina, 'contabilidad-ya-hay-orden-1440', false)
  await boton.click()
  comprobar((await v.count()) === 1 && (await nuevas()).length === 1, 'y sin nota no sale')
  // Cambiada a otro tributo ya no la pide.
  await llenar(v, { tributo: 'RENTA_MENSUAL', monto: '6150', vence: mas(3) })
  comprobar(limpio(await v.locator('[data-ya-hay-orden]').innerText()) === '', 'con otro tributo el aviso se va')
  await boton.click()
  await cerrada(v)
  renta = (await hasta(nuevas, (f) => f.length >= 2)).find((x) => x.tributo === 'RENTA_MENSUAL')
  comprobar(Boolean(renta), `la renta mensual sale (${renta?.numero})`)

  // El otro tributo dice cuál es; con vencimiento pasado, avisa.
  await emitir.click()
  await v.waitFor()
  await v.locator('select[name="tributo"]').selectOption('OTRO')
  // La opción de las retenciones sí nombra a SUNAT: solo vale para lo que ella cobra.
  const deRetenciones = limpio(await v.locator('label:has(input[name="forma"][value="retenciones"])').innerText())
  comprobar(deRetenciones.includes('Solo si lo cobra SUNAT'), 'con «Otro», las retenciones dicen que solo valen para lo que cobra SUNAT')
  comprobar(!/declara|SUNAT/i.test(limpio(await v.locator('form').innerText()).replace(deRetenciones, '')), 'y el resto de la ventana no habla de declaración ni de SUNAT')
  await llenar(v, { tributo: 'OTRO', detalle: 'arbitrios de la municipalidad', monto: '890.5', vence: mas(-1), nota: 'Cuota del trimestre' })
  comprobar(limpio(await v.locator('[data-ya-vencio]').innerText()) !== '', 'un vencimiento pasado se avisa')
  await boton.click()
  await cerrada(v)
  otro = (await hasta(nuevas, (f) => f.length >= 3)).find((x) => x.tributo === 'OTRO')
  comprobar(otro?.detalle === 'ARBITRIOS DE LA MUNICIPALIDAD', 'el otro tributo guarda su nombre en mayúsculas')
  await pagina.locator(`[data-orden-tributo="${otro?.numero}"]`).waitFor({ timeout: 15000 }).catch(() => {})
  await captura(pagina, 'contabilidad-lista-1440')
  await noSeSale(pagina, 'Contabilidad a 1440')
  comprobar(errores.length === 0, `sin errores de consola en Contabilidad (${errores.join(' | ')})`)
  await contexto.close()
}

// 2. Gerencia decide.
{
  const { pagina, contexto, errores } = await entrar('gerencia')
  await mirarElMenu(pagina, 'Gerencia')
  const [cuentas] = await consulta(
    `select count(*) filter (where vence < $1::date)::int vencidas, count(*) filter (where vence >= $1::date)::int resto
       from ordenes_tributo where estado = 'POR_APROBAR' and anulada_en is null`,
    [hoy],
  )
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  const teToca = limpio(await pagina.locator('main').innerText())
  comprobar(new RegExp(`${cuentas.resto} (orden|órdenes) de pago de tributos por aprobar`).test(teToca), `«Te toca» dice las ${cuentas.resto} por aprobar`)
  comprobar(new RegExp(`${cuentas.vencidas} (orden de tributos vencida|órdenes de tributos vencidas) por aprobar`).test(teToca), `y aparte las ${cuentas.vencidas} que ya vencieron`)
  await pagina.goto(`${BASE}/por-decidir`, { waitUntil: 'networkidle' })
  const enlace = pagina.locator(`main a[href="/tributos?orden=${igv.id}#opt-${igv.id}"]:visible`).first()
  comprobar((await enlace.count()) === 1, '«Por decidir» trae la orden con su enlace')
  comprobar(limpio(await pagina.locator('#tributos').innerText()).includes('Nota: CUOTA DEL TRIMESTRE'), 'y la nota de Contabilidad')
  await pagina.locator('#tributos').scrollIntoViewIfNeeded()
  await captura(pagina, 'gerencia-por-decidir-1440')
  await enlace.click()
  await pagina.waitForURL((u) => u.pathname === '/tributos' && u.searchParams.get('ver') === 'por-aprobar')
  await pagina.locator(`[data-orden-tributo="${igv.numero}"]`).waitFor()
  comprobar(await pagina.locator(`[data-orden-tributo="${igv.numero}"]`).evaluate((f) => f.getBoundingClientRect().top < window.innerHeight), 'el enlace abre la pestaña de la orden con su fila a la vista')
  comprobar((await pagina.locator('[data-emitir-orden], [data-anular-orden], [data-pagar-orden]').count()) === 0, 'Gerencia no emite, no anula ni paga')
  await captura(pagina, 'gerencia-por-aprobar-1440')

  const v = pagina.locator(VENTANA)
  await pagina.locator(`[data-aprobar-orden="${igv.numero}"]`).click()
  await v.waitFor()
  await captura(pagina, 'gerencia-aprobar-1440', false)
  await v.locator('button[type="submit"]').click()
  await cerrada(v)
  await pagina.locator(`[data-orden-tributo="${igv.numero}"]`).waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  const [a] = await consulta('select estado, decidida_por from ordenes_tributo where id = $1', [igv.id])
  comprobar(a.estado === 'APROBADA' && a.decidida_por !== null, 'aprobada en la base, con quién la decidió')
  comprobar(limpio(await pagina.locator('[data-aviso-tributos]').innerText()).includes(`${igv.numero} · Orden aprobada`), 'el encabezado dice cuál aprobó')

  await pagina.locator(`[data-aprobar-orden="${otro.numero}"]`).click()
  await v.waitFor()
  comprobar(limpio(await v.innerText()).includes('venció el') && limpio(await v.locator('[data-nota-de-la-orden]').innerText()).includes('CUOTA DEL TRIMESTRE'), 'la ventana dice que ya venció y muestra la nota')
  await pagina.keyboard.press('Escape')
  await cerrada(v)
  await pagina.locator(`[data-rechazar-orden="${renta.numero}"]`).click()
  await v.waitFor()
  await v.locator('textarea[name="motivo"]').fill('El monto no calza con la declaración')
  await v.locator('button[type="submit"]').click()
  await cerrada(v)
  const [r] = await hasta(() => consulta('select estado, motivo_rechazo from ordenes_tributo where id = $1', [renta.id]), (f) => f[0].estado !== 'POR_APROBAR')
  comprobar(r.estado === 'RECHAZADA' && r.motivo_rechazo.includes('no calza'), 'rechazada, con su motivo')
  comprobar(errores.length === 0, `sin errores de consola en Gerencia (${errores.join(' | ')})`)
  await contexto.close()

  const tel = await entrar('gerencia', { width: 390, height: 844 })
  await tel.pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  comprobar((await tel.pagina.locator(`[data-orden-tributo="${otro.numero}"]`).count()) === 1, 'Gerencia entra a lo que espera su decisión')
  await noSeSale(tel.pagina, 'Gerencia a 390')
  await captura(tel.pagina, 'gerencia-por-aprobar-390')
  await tel.contexto.close()
}

// 3. Contabilidad vuelve a emitir la rechazada.
let nueva
{
  const { pagina, contexto, errores } = await entrar('contabilidad')
  await pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  const fila = pagina.locator(`[data-orden-tributo="${renta.numero}"]`)
  comprobar((await fila.count()) === 1 && limpio(await fila.innerText()).includes('no calza con la declaración'), 'entra a la rechazada y lee el motivo')
  await captura(pagina, 'contabilidad-rechazada-1440')
  const v = pagina.locator(VENTANA)
  await pagina.locator('[data-emitir-orden=""]').click()
  await v.waitFor()
  await llenar(v, { tributo: 'RENTA_MENSUAL', monto: '6015', vence: mas(3) })
  comprobar(limpio(await v.locator('[data-ya-hay-orden]').innerText()).includes(`Gerencia rechazó la orden ${renta.numero}`), 'desde «Emitir orden de pago», la ventana dice cuál está rechazada')
  const reemplaza = v.locator('[data-reemplaza]')
  comprobar((await reemplaza.isChecked()) && (await v.locator('input[name="corrige"]').inputValue()) === renta.id, 'y propone reemplazarla')
  comprobar((await v.locator('[data-ya-hay-orden]').innerText()).includes('quita la marca'), 'y dice qué hacer si es por otra parte')
  await captura(pagina, 'contabilidad-reemplaza-1440', false)
  await reemplaza.uncheck()
  comprobar((await v.locator('input[name="corrige"]').count()) === 0 && (await v.locator('input[name="nota"][required]').count()) === 1, 'sin la marca sale aparte y pide su nota')
  await pagina.keyboard.press('Escape')
  await cerrada(v)
  await pagina.locator(`[data-emitir-orden="${renta.numero}"]`).click()
  await v.waitFor()
  comprobar((await v.locator('input[name="monto"]').inputValue()) === '6150' && (await v.locator('select[name="tributo"]').inputValue()) === 'RENTA_MENSUAL', 'la nueva sale con los datos de la rechazada')
  await llenar(v, { monto: '6015' })
  await v.locator('button[type="submit"]').click()
  await cerrada(v)
  nueva = (await hasta(nuevas, (f) => f.length >= 4)).find((o) => o.corrige_a === renta.id)
  comprobar(nueva?.numero !== renta.numero && Number(nueva?.monto) === 6015, `la reemplaza con otro número (${nueva?.numero})`)
  await fila.locator(`text=${nueva?.numero}`).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(limpio(await fila.innerText()).includes(`Se volvió a emitir con la ${nueva?.numero}`), 'la rechazada dice con cuál se volvió a emitir')
  comprobar((await fila.locator('button').count()) === 0, 'y ya no ofrece nada')
  await fila.getByRole('link', { name: nueva?.numero }).click()
  await pagina.waitForURL((u) => u.searchParams.get('ver') === 'por-aprobar', { timeout: 15000 }).catch(() => {})
  comprobar((await pagina.locator(`[data-orden-tributo="${nueva?.numero}"]`).count()) === 1, 'y su número lleva a la nueva, donde está hoy')
  // El aviso del rechazo es de antes: la orden se abre igual donde está.
  const [aviso] = await consulta(`select ruta from notificaciones where origen_id = $1 and titulo ilike '%rechaz%' order by creado_en desc limit 1`, [renta.id])
  await pagina.goto(`${BASE}${aviso?.ruta}`, { waitUntil: 'networkidle' })
  await pagina.waitForURL((u) => u.searchParams.get('ver') === 'rechazadas', { timeout: 15000 }).catch(() => {})
  comprobar((await fila.count()) === 1, 'el aviso del rechazo abre la rechazada')

  // 5. Anula una sin pagar.
  await pagina.goto(`${BASE}/tributos?ver=por-aprobar`, { waitUntil: 'networkidle' })
  await pagina.locator(`[data-anular-orden="${otro.numero}"]`).click()
  await v.waitFor()
  await v.locator('textarea[name="motivo"]').fill('Se pagó en la municipalidad con otra orden')
  await v.locator('button[type="submit"]').click()
  await cerrada(v)
  const [x] = await hasta(() => consulta('select anulada_en, motivo_anulacion from ordenes_tributo where id = $1', [otro.id]), (f) => f[0].anulada_en)
  comprobar(Boolean(x.anulada_en) && x.motivo_anulacion.includes('municipalidad'), 'anulada, con su motivo')
  await pagina.goto(`${BASE}/tributos?ver=anuladas`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`[data-orden-tributo="${otro.numero}"]`).count()) === 1, 'y sigue en «Anuladas» con su número')
  comprobar(errores.length === 0, `sin errores de consola al volver a emitir (${errores.join(' | ')})`)
  await contexto.close()
}

// 4. Tesorería paga.
{
  const { pagina, contexto, errores } = await entrar('tesoreria')
  await mirarElMenu(pagina, 'Tesorería')
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  comprobar(/tributos? por pagar/.test(limpio(await pagina.locator('main').innerText())), '«Te toca» trae el tributo por pagar')
  await pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`[data-orden-tributo="${igv.numero}"]`).count()) === 1, 'entra a lo que tiene por pagar')
  comprobar((await pagina.locator(`[data-orden-tributo="${nueva.numero}"]`).count()) === 0, 'la que Gerencia no aprobó no está')
  comprobar((await pagina.locator('[data-emitir-orden], [data-aprobar-orden], [data-anular-orden]').count()) === 0, 'Tesorería no emite, no aprueba ni anula')
  await captura(pagina, 'tesoreria-por-pagar-1440')
  const [caja] = await consulta(
    `select id, nombre from cajas
      where activa and moneda = 'PEN' and fecha_inicio <= $1::date
        and not exists (select 1 from cierres_caja k where k.caja_id = cajas.id and k.fecha >= $1::date and k.anulado_en is null)
      order by nombre limit 1`,
    [hoy],
  )
  if (!caja) throw new Error('No hay en el banco una cuenta de la caja en soles, activa y con el día abierto.')
  const v = pagina.locator(VENTANA)
  // Demora lo que envía la pantalla, no lo que lee.
  async function despacio(ruta) {
    if (ruta.request().headers()['next-action']) await new Promise((r) => setTimeout(r, 2500))
    await ruta.continue()
  }
  async function pagar(operacion, { foto, cerrarEnCamino } = {}) {
    await pagina.locator(`[data-pagar-orden="${igv.numero}"]`).click()
    await v.waitFor()
    await v.locator('input[name="operacion"]').fill(operacion)
    await v.locator('select[name="caja_id"]').selectOption(caja.id)
    await v.locator('input[name="archivo"]').setInputFiles(CONSTANCIA)
    if (foto) await captura(pagina, foto, false)
    const boton = v.locator('button[type="submit"]')
    if (cerrarEnCamino) {
      await pagina.route('**/tributos**', despacio)
      await boton.click()
      await v.getByRole('button', { name: 'Cancelar' }).click()
      await cerrada(v)
      const fila = pagina.locator(`[data-orden-tributo="${igv.numero}"]`)
      comprobar(limpio(await fila.innerText()).includes('El pago se sigue enviando'), 'cerrada con el pago en camino, la fila dice que se sigue enviando')
      await pagina.locator(`[data-pagar-orden="${igv.numero}"]`).click({ timeout: 800 }).catch(() => {})
      comprobar((await v.count()) === 0, 'y su botón no abre otra ventana')
      await fila.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
      await pagina.unroute('**/tributos**', despacio)
    } else {
      await boton.click()
      await boton.click({ timeout: 400 }).catch(() => {})
      await cerrada(v)
    }
    return hasta(() => consulta('select * from ordenes_tributo_pagos where orden_id = $1 and anulado_en is null', [igv.id]), (f) => f.length === 1)
  }
  const [pago] = await pagar('00451278', { foto: 'tesoreria-pagar-1440' })
  comprobar(Number(pago?.monto) === 18452.3 && pago?.operacion === '00451278', 'el pago queda entero, con su operación')
  const mov = async (id) =>
    (await consulta(`select caja_id, tipo::text, monto, anulado_en from movimientos_caja where origen = 'PAGO_TRIBUTO' and origen_id = $1`, [id]))[0]
  const m = await mov(pago?.id)
  comprobar(m?.caja_id === caja.id && m?.tipo === 'EGRESO' && Number(m?.monto) === 18452.3, `el egreso sale solo en ${caja.nombre}`)
  await pagina.locator(`[data-orden-tributo="${igv.numero}"]`).waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  await pagina.goto(`${BASE}/tesoreria/caja-diaria?fecha=${hoy}&caja=${caja.id}`, { waitUntil: 'networkidle' })
  comprobar(limpio(await pagina.locator('main').innerText()).includes(`Pago de la orden ${igv.numero}`), 'la caja diaria lo muestra')
  await captura(pagina, 'tesoreria-caja-1440')

  await pagina.goto(`${BASE}/tributos?ver=pagadas`, { waitUntil: 'networkidle' })
  await captura(pagina, 'tesoreria-pagadas-1440')
  await pagina.locator(`[data-anular-pago-orden="${igv.numero}"]`).click()
  await v.waitFor()
  await v.locator('textarea[name="motivo"]').fill('El número de operación era de otro pago')
  await v.locator('button[type="submit"]').click()
  await cerrada(v)
  const [anulado] = await hasta(() => consulta('select anulado_en from ordenes_tributo_pagos where id = $1', [pago.id]), (f) => f[0].anulado_en)
  comprobar(Boolean(anulado.anulado_en) && Boolean((await mov(pago.id))?.anulado_en), 'anulado el pago, su egreso también')
  await pagina.goto(`${BASE}/tributos?ver=por-pagar`, { waitUntil: 'networkidle' })
  comprobar(limpio(await pagina.locator(`[data-orden-tributo="${igv.numero}"]`).innerText()).includes('El número de operación era de otro pago'), 'vuelve a quedar por pagar y dice por qué se anuló')
  const [otra] = await pagar('00451300', { cerrarEnCamino: true })
  comprobar(otra?.id !== pago.id, 'y se paga otra vez')

  // Contabilidad anula una aprobada mientras Tesorería la tiene abierta para pagar.
  const otros = await entrar('contabilidad')
  await otros.pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  const w = otros.pagina.locator(VENTANA)
  await otros.pagina.locator('[data-emitir-orden=""]').click()
  await w.waitFor()
  await llenar(w, { tributo: 'IGV', monto: '35', vence: mas(20), nota: 'Intereses' })
  await w.locator('button[type="submit"]').click()
  await cerrada(w)
  const mora = (await hasta(nuevas, (f) => f.some((x) => x.tributo === 'IGV' && x.id !== igv.id))).find((x) => x.tributo === 'IGV' && x.id !== igv.id)
  const ger = await entrar('gerencia')
  await ger.pagina.goto(`${BASE}/tributos?ver=por-aprobar`, { waitUntil: 'networkidle' })
  await ger.pagina.locator(`[data-aprobar-orden="${mora.numero}"]`).click()
  await ger.pagina.locator(VENTANA).locator('button[type="submit"]').click()
  await cerrada(ger.pagina.locator(VENTANA))
  await ger.contexto.close()
  await pagina.goto(`${BASE}/tributos?ver=por-pagar`, { waitUntil: 'networkidle' })
  const laMora = pagina.locator(`[data-orden-tributo="${mora.numero}"]`)
  const llenarElPago = async () => {
    await pagina.locator(`[data-pagar-orden="${mora.numero}"]`).click()
    await v.waitFor()
    await v.locator('input[name="operacion"]').fill('00451399')
    await v.locator('select[name="caja_id"]').selectOption(caja.id)
    await v.locator('input[name="archivo"]').setInputFiles(CONSTANCIA)
  }
  // Sin conexión, cerrando la ventana y pasando a otra pestaña: al volver, la fila dice cómo terminó.
  const sinRed = (ruta) => (ruta.request().headers()['next-action'] ? ruta.abort() : ruta.continue())
  await llenarElPago()
  comprobar(limpio(await v.locator('[data-nota-de-la-orden]').innerText()) === 'Nota de Contabilidad: INTERESES', 'la ventana del pago dice la nota de Contabilidad')
  await pagina.route('**/tributos**', sinRed)
  await v.locator('button[type="submit"]').click()
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(v)
  await pagina.getByRole('link', { name: /^Rechazadas/ }).click()
  await pagina.waitForURL((u) => u.searchParams.get('ver') === 'rechazadas', { timeout: 20000 }).catch(() => {})
  await pagina.unroute('**/tributos**', sinRed)
  await pagina.getByRole('link', { name: /^En Tesorería/ }).click()
  await laMora.filter({ hasText: 'El pago que se estaba enviando' }).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(limpio(await laMora.innerText()).includes('El pago que se estaba enviando'), 'el pago que no entró se dice al volver a su fila')

  await llenarElPago()
  await otros.pagina.goto(`${BASE}/tributos?ver=por-pagar`, { waitUntil: 'networkidle' })
  await otros.pagina.locator(`[data-anular-orden="${mora.numero}"]`).click()
  await w.waitFor()
  await w.locator('textarea[name="motivo"]').fill('Los intereses van con la declaración')
  await w.locator('button[type="submit"]').click()
  await cerrada(w)
  await otros.contexto.close()
  await v.locator('button[type="submit"]').click()
  const dice = v.locator('[role="alert"]').filter({ hasText: 'Contabilidad anuló la orden' })
  await dice.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await dice.count()) === 1, 'la que se anuló con la ventana abierta no se paga y dice que Contabilidad la anuló')
  const suyos = await consulta(`select (select count(*)::int from ordenes_tributo_pagos where orden_id = $1) pagos,
    (select count(*)::int from storage.objects where bucket_id = 'tributos' and name like $1::text || '/%' and name <> $2) sueltos`, [mora.id, mora.declaracion_ruta])
  comprobar(suyos[0].pagos === 0 && suyos[0].sueltos === 0, 'sin pago ni constancia suelta')
  await pagina.keyboard.press('Escape')
  await cerrada(v)
  // Los de «sin conexión» los provoca la prueba.
  const deVerdad = errores.filter((e) => !e.includes('net::ERR_FAILED'))
  comprobar(deVerdad.length === 0, `sin errores de consola en Tesorería (${deVerdad.join(' | ')})`)
  await contexto.close()

  const tel = await entrar('tesoreria', { width: 390, height: 844 })
  await tel.pagina.goto(`${BASE}/tributos?ver=pagadas`, { waitUntil: 'networkidle' })
  await noSeSale(tel.pagina, 'Tesorería a 390')
  await captura(tel.pagina, 'tesoreria-pagadas-390')
  await tel.contexto.close()
}

// La lista entera de Contabilidad, y la ventana en el teléfono.
{
  const { pagina, contexto } = await entrar('contabilidad', { width: 390, height: 844 })
  await pagina.goto(`${BASE}/tributos?ver=todas`, { waitUntil: 'networkidle' })
  await noSeSale(pagina, 'Contabilidad a 390')
  await captura(pagina, 'contabilidad-todas-390')
  await pagina.locator('[data-emitir-orden=""]').click()
  const v = pagina.locator(VENTANA)
  await v.waitFor()
  await llenar(v, { tributo: 'ESSALUD', monto: '4310.75', vence: mas(20) })
  await captura(pagina, 'contabilidad-emitir-390', false)
  await contexto.close()
  const mon = await entrar('contabilidad')
  await mon.pagina.goto(`${BASE}/tributos?ver=todas`, { waitUntil: 'networkidle' })
  await captura(mon.pagina, 'contabilidad-todas-1440')
  await mon.contexto.close()
}

// 6. Quien no es del circuito no entra.
for (const puesto of ['logistica', 'rrhh']) {
  const { pagina, contexto } = await entrar(puesto)
  comprobar((await pagina.locator('a[href="/tributos"]').count()) === 0, `${puesto} no la tiene en el menú`)
  await pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  comprobar(pagina.url().includes('/sin-permiso'), `y ${puesto} no entra por la dirección`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
