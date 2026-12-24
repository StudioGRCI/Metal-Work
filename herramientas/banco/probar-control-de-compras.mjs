/**
 * Recorre con clic real el «Control de compras» de Almacén (migración
 * 20261126160000 y 20270128100000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Almacén lo tiene en su menú y ve las OC y OS del día con su destino y
 *      su monto; la tabla trae las mismas filas que la base.
 *   2. Anota la factura escrita en minúsculas y con ceros, y la guía: la fila
 *      dice el número como lo trae el proveedor y la base lo guarda una vez.
 *      Tres toques a «Guardar» dejan una sola anotación.
 *   3. Un comprobante sin serie se rechaza con su motivo en su campo, el cursor
 *      ahí y la ventana abierta con lo escrito. Una segunda pantalla abierta
 *      antes no pisa lo que anotó la primera: «Ver lo de ahora» junta las dos
 *      en los campos y dice qué se quita al guardar.
 *   4. «Pendientes» trae lo que falta de cualquier día; la descarga es un Excel.
 *      Sin factura ni guía, cada OC dice cómo va su material: de la entrega que
 *      Almacén observó con cantidad 0 no dice que «ya entró».
 *   7. Varias facturas en una orden, pegadas en un campo o en los suyos; la que
 *      no se lee se dice en su campo. «Quitar» no pierde el cursor. La compra que
 *      sale de «Pendientes» lo dice en su sitio, con su enlace y el cursor ahí.
 *      Buscada por su factura donde no está, dice de qué día es y lleva a ella.
 *   8. La compra de caja chica sin comprobante sale de «Pendientes» y no pide
 *      factura; la fila dice quién la marcó. Se puede desmarcar.
 *   9. «Producto local o enviado» se anota, se ve en la fila y va en la descarga,
 *      con las columnas del CONTROL DE FACTURAS en su orden; con una de dos
 *      facturas en el sistema dice «1 DE 2», y la fila cuál falta.
 *  10. La ventana de una pestaña de antes del cambio (una factura, sin los campos
 *      nuevos) no borra las otras facturas: guarda lo demás o pide recargar.
 *  11. La lista que se pone al día sola con la ventana ya abierta no hace que
 *      guardar pise lo de la otra pantalla; y si vuelve a chocar, otra vez se
 *      puede ver lo de ahora. Lo leído para una ventana ya cerrada no entra en la
 *      siguiente; y corregir lo propio tras una respuesta perdida no choca.
 *   5. En el teléfono (390) y en el monitor (1440) entra sin desbordarse.
 *   6. Contabilidad y Tesorería lo leen sin el botón de anotar; Ventas no entra.
 *
 * Deja en el banco la factura anotada y una entrega observada con cantidad 0.
 * Necesita al menos una OC u OS de hoy. Variables: BANCO_CLAVE,
 * BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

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
async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const contexto = await navegador.newContext({
    viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima', acceptDownloads: true,
  })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'

const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
const delDia = await consulta(
  `select tipo, id, coalesce(numero, 'OC sin número') as nombre from public.control_de_compras_almacen($1::date, $1::date) order by tipo, numero`,
  [hoy],
)
comprobar(delDia.length > 0, `el banco tiene compras de hoy (${delDia.length})`)

try {
  // ============================================ 1. Almacén
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test')
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  comprobar(await pagina.locator('a[href="/almacen/compras"]').first().count() > 0, '1. «Control de compras» está en el menú de Almacén')
  await pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
  comprobar(limpio(await pagina.locator('h1').first().textContent()) === 'Control de compras', '1. El título es «Control de compras»')
  const filas = pagina.locator('tbody tr[data-compra]')
  const nombres = await filas.evaluateAll((trs) => trs.map((t) => t.getAttribute('data-compra')))
  console.log('    filas:', nombres.join(', '))
  comprobar(nombres.length === delDia.length && delDia.every((d) => nombres.includes(d.nombre)),
    `1. La tabla trae las ${delDia.length} compras de hoy de la base`)
  await pagina.screenshot({ path: join(CAPTURAS, 'control-compras-1440.png'), fullPage: true })

  // ============================================ 2. Anotar la factura
  const oc = (await consulta(
    `select c.id, c.numero from public.control_de_compras_almacen($1::date, $1::date) c
      where c.tipo = 'OC' and c.recepcion_actualizada_en is null order by c.numero limit 1`, [hoy]))[0]
  comprobar(Boolean(oc), '2. Hay una OC de hoy sin nada anotado')
  if (oc) {
    const fila = pagina.locator(`tbody tr[data-compra="${oc.numero}"]`)
    // La otra pantalla, abierta antes de que esta anote.
    const otra = await entrar('almacen.local@metalwork.test')
    await otra.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
    await otra.pagina.locator(`tbody tr[data-compra="${oc.numero}"]`).getByRole('button', { name: new RegExp(`lo recibido de ${oc.numero}`) }).click()
    const otraVentana = otra.pagina.locator(VENTANA)
    await otraVentana.waitFor()

    await fila.getByRole('button', { name: new RegExp(`Anotar lo recibido de ${oc.numero}`) }).click()
    const ventana = pagina.locator(VENTANA)
    await ventana.waitFor()
    // 3. Primero lo que se rechaza.
    await ventana.locator('input[name="factura"]').fill('factura 12')
    await ventana.getByRole('button', { name: 'Guardar' }).click()
    const aviso = await hasta(async () => limpio(await ventana.locator('[role="alert"]').first().textContent().catch(() => '')), (t) => t.length > 0)
    comprobar(aviso.includes('serie de 4'), `3. El comprobante sin serie se rechaza con su motivo: «${aviso}»`)
    comprobar(await ventana.locator('input[name="factura"]').inputValue() === 'factura 12', '3. La ventana sigue con lo escrito')
    comprobar(await ventana.locator('input[name="factura"]').getAttribute('aria-invalid') === 'true', '3. El campo de la factura queda marcado')
    comprobar(await pagina.evaluate(() => document.activeElement?.getAttribute('name')) === 'factura', '3. El cursor vuelve a la factura')

    await ventana.locator('input[name="factura"]').fill('f001-0009472')
    await ventana.locator('input[name="guia"]').fill('t001-0456')
    await ventana.locator('textarea[name="observacion"]').fill('Llegó con la guía')
    const boton = ventana.getByRole('button', { name: 'Guardar' })
    await Promise.all([boton.click(), boton.click({ timeout: 2000 }).catch(() => {}), boton.click({ timeout: 2000 }).catch(() => {})])
    await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const texto = await hasta(async () => limpio(await fila.textContent()), (t) => t.includes('F001-9472'))
    comprobar(texto.includes('F001-9472') && texto.includes('Guía T001-0456'), '2. La fila dice la factura y la guía como las trae el proveedor')
    const guardado = await consulta(`select factura_numero, guia_numero, observacion, factura_recibida_por from public.recepcion_documentos_compra where orden_compra_id = $1`, [oc.id])
    // La tabla tiene un `unique` por orden: lo que dice si entró una vez es la auditoría.
    const cambios = await consulta(`select count(*) filter (where accion = 'INSERT')::int as altas, count(*) filter (where accion = 'UPDATE')::int as cambios
      from public.audit_log where tabla = 'recepcion_documentos_compra' and registro_id = (select id from public.recepcion_documentos_compra where orden_compra_id = $1)`, [oc.id])
    comprobar(cambios[0]?.altas === 1 && cambios[0]?.cambios === 0, `2. Tres toques, una anotación en la auditoría: ${JSON.stringify(cambios[0])}`)
    comprobar(guardado.length === 1 && guardado[0].factura_numero === 'F001-9472' && guardado[0].guia_numero === 'T001-0456',
      `2. La base la guardó una vez: ${JSON.stringify(guardado.map((g) => g.factura_numero))}`)
    const almacen = await consulta(`select id from public.usuarios where correo = 'almacen.local@metalwork.test'`)
    comprobar(guardado[0]?.factura_recibida_por === almacen[0]?.id, '2. Quedó a nombre de la cuenta de Almacén')
    comprobar(texto.includes('Corregir'), '2. El botón pasa a «Corregir»')

    // 3. La otra pantalla no vio esto: guardar no lo pisa.
    await otraVentana.locator('input[name="factura"]').fill('F003-77')
    await otraVentana.locator('input[name="guia"]').fill('T009-9')
    await otraVentana.getByRole('button', { name: 'Guardar' }).click()
    const avisoOtra = await hasta(async () => limpio(await otraVentana.locator('[role="alert"]').first().textContent().catch(() => '')), (t) => t.length > 0)
    comprobar(avisoOtra.includes('cambió después de que lo abriste'), `3. La pantalla vieja no pisa lo de la otra: «${avisoOtra}»`)
    const despues = await consulta(`select factura_numero from public.recepcion_documentos_compra where orden_compra_id = $1`, [oc.id])
    comprobar(despues[0]?.factura_numero === 'F001-9472', `3. La base sigue con la factura de la primera: ${despues[0]?.factura_numero}`)
    await otra.pagina.screenshot({ path: join(CAPTURAS, 'control-compras-otra-pantalla.png') })
    // «Ver lo de ahora» lee lo anotado sin refrescar la lista ni perder lo escrito.
    await otraVentana.getByRole('button', { name: 'Ver lo de ahora' }).click()
    const alDia = await hasta(async () => limpio(await otraVentana.locator('[role="status"]').filter({ hasText: 'Ahora dice' }).textContent({ timeout: 500 }).catch(() => '')), (t) => t.includes('Ahora dice'))
    comprobar(alDia.includes('F001-9472'), `3. «Ver lo de ahora» dice lo que anotó la otra pantalla: «${alDia}»`)
    comprobar(JSON.stringify(await otraVentana.locator('input[name="factura"]').evaluateAll((is) => is.map((i) => i.value))) === '["F003-77","F001-9472"]',
      '3. Los campos quedan con las dos facturas: la escrita y la que anotó la otra')
    comprobar(await otraVentana.locator('textarea[name="observacion"]').inputValue() === 'Llegó con la guía' && await otraVentana.locator('input[name="guia"]').inputValue() === 'T009-9',
      '3. La nota que no se tocó es la de ahora; la guía que se escribió, se queda')
    const seQuita = limpio(await otraVentana.locator('form').textContent())
    comprobar(seQuita.includes('Al guardar se quita la guía T001-0456.'), '3. Y dice qué se quita al guardar: la guía de la otra')
    await otra.pagina.screenshot({ path: join(CAPTURAS, 'control-compras-lo-de-las-dos.png') })
    await otraVentana.getByRole('button', { name: 'Guardar' }).click()
    await otraVentana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const corregido = await hasta(
      async () => (await consulta(`select facturas, guia_numero from public.recepcion_documentos_compra where orden_compra_id = $1`, [oc.id]))[0],
      (v) => v?.facturas.length === 2)
    comprobar(JSON.stringify(corregido) === '{"facturas":["F003-77","F001-9472"],"guia_numero":"T009-9"}', `3. Visto lo de ahora, entra sin borrar la de la otra: ${JSON.stringify(corregido)}`)

    // ============================================ 10. La ventana de antes del cambio
    // Una pestaña vieja manda una sola «factura», sin caja chica ni «llegada».
    const comoAntes = async () => {
      await otra.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
      await otra.pagina.locator(`tbody tr[data-compra="${oc.numero}"]`).getByRole('button', { name: `Corregir lo recibido de ${oc.numero}` }).click()
      await otraVentana.waitFor()
      // Al enviar y no antes: React vuelve a poner el `name` de cada campo que repinta.
      await otraVentana.locator('form').evaluate((f) => f.addEventListener('submit', () => {
        for (const e of [...f.querySelectorAll('input[name="factura"]')].slice(1)) e.removeAttribute('name')
        for (const n of ['sin_comprobante', 'llegada', 'ventana']) f.querySelector(`[name="${n}"]`)?.removeAttribute('name')
      }))
    }
    const guardada = async () => (await consulta(`select facturas, observacion from public.recepcion_documentos_compra where orden_compra_id = $1`, [oc.id]))[0]
    await comoAntes()
    await otraVentana.locator('textarea[name="observacion"]').fill('Nota de la pantalla vieja')
    await otraVentana.getByRole('button', { name: 'Guardar' }).click()
    await otraVentana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const vieja = await hasta(guardada, (v) => v.observacion === 'Nota de la pantalla vieja')
    comprobar(vieja.facturas.length === 2 && vieja.observacion === 'Nota de la pantalla vieja', `10. La pestaña vieja guarda su nota y las dos facturas se quedan: ${JSON.stringify(vieja)}`)
    await comoAntes()
    await otraVentana.locator('input[name="factura"]').first().fill('F003-78')
    await otraVentana.getByRole('button', { name: 'Guardar' }).click()
    const pideRecargar = await hasta(async () => limpio(await otraVentana.locator('[role="alert"]').first().textContent().catch(() => '')), (t) => t.length > 0)
    comprobar(pideRecargar.includes('tiene 2 facturas anotadas') && pideRecargar.includes('Vuelve a cargarla') && (await guardada()).facturas.length === 2,
      `10. Y si cambia la que muestra, pide volver a cargarla sin borrar nada: «${pideRecargar}»`)

    // ============================================ 11. La lista se pone al día con la ventana abierta
    const deLaOtra = async (guia) => {
      await pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
      await fila.getByRole('button', { name: `Corregir lo recibido de ${oc.numero}` }).click()
      await ventana.waitFor()
      await ventana.locator('input[name="guia"]').fill(guia)
      await ventana.getByRole('button', { name: 'Guardar' }).click()
      await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    }
    const suGuia = async () => (await consulta(`select guia_numero from public.recepcion_documentos_compra where orden_compra_id = $1`, [oc.id]))[0]?.guia_numero
    await otra.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
    // Vuelve a la pestaña tras más de 30 s: pide la lista de nuevo, y esa
    // respuesta se detiene hasta que la ventana ya está abierta.
    let soltar
    const detenida = new Promise((r) => (soltar = r))
    const esLaLista = (u) => u.pathname === '/almacen/compras'
    await otra.pagina.route(esLaLista, async (ruta) => {
      if (ruta.request().headers()['rsc']) await detenida
      await ruta.continue()
    })
    await otra.pagina.evaluate(() => {
      window.dispatchEvent(new Event('blur'))
      const ahora = Date.now.bind(Date)
      Date.now = () => ahora() + 31_000
    })
    await deLaOtra('T001-7701')
    const pedida = otra.pagina.waitForRequest((r) => r.method() === 'GET' && Boolean(r.headers()['rsc']) && esLaLista(new URL(r.url())), { timeout: 15000 }).then(() => true, () => false)
    await otra.pagina.evaluate(() => window.dispatchEvent(new Event('focus')))
    comprobar(await pedida, '11. Al volver a la pestaña, la lista se pide de nuevo')
    const filaOtra = otra.pagina.locator(`tbody tr[data-compra="${oc.numero}"]`)
    await filaOtra.getByRole('button', { name: `Corregir lo recibido de ${oc.numero}` }).click()
    await otraVentana.waitFor()
    soltar()
    const detras = await hasta(async () => limpio(await filaOtra.textContent()), (t) => t.includes('T001-7701'))
    comprobar(detras.includes('T001-7701') && await otraVentana.locator('input[name="guia"]').inputValue() === 'T009-9',
      '11. La fila de detrás ya dice lo de la otra; la ventana abierta sigue con lo que mostraba')
    await otra.pagina.unroute(esLaLista)
    const choca = async () => {
      await otraVentana.getByRole('button', { name: 'Guardar' }).click()
      return hasta(async () => limpio(await otraVentana.locator('[role="alert"]').first().textContent({ timeout: 500 }).catch(() => '')), (t) => t.length > 0, 8000)
    }
    await otraVentana.locator('textarea[name="observacion"]').fill('Nota con la ventana de antes')
    const choque = await choca()
    comprobar(choque.includes('cambió después de que lo abriste') && await suGuia() === 'T001-7701', `11. Guardar no pisa la guía de la otra: «${choque}», y la base dice ${await suGuia()}`)
    const verDeAhora = otraVentana.getByRole('button', { name: 'Ver lo de ahora' })
    const dice = otraVentana.locator('[role="status"]').filter({ hasText: 'Ahora dice' })
    await verDeAhora.click()
    await dice.waitFor({ timeout: 10000 }).catch(() => {})
    await deLaOtra('T001-7702')
    await choca()
    comprobar(await verDeAhora.count() === 1 && await dice.count() === 0, '11. Si vuelve a chocar, dice el rechazo y ofrece otra vez «Ver lo de ahora»')
    await verDeAhora.click()
    const segunda = await hasta(async () => limpio(await dice.textContent({ timeout: 500 }).catch(() => '')), (t) => t.includes('T001-7702'), 8000)
    comprobar(segunda.includes('T001-7702') && await otraVentana.locator('input[name="guia"]').inputValue() === 'T001-7702', `11. Y trae lo último: «${segunda}»`)
    await otraVentana.getByRole('button', { name: 'Guardar' }).click()
    await otraVentana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const alFinal = await hasta(guardada, (v) => v.observacion === 'Nota con la ventana de antes')
    comprobar(alFinal.observacion === 'Nota con la ventana de antes' && alFinal.facturas.length === 2 && await suGuia() === 'T001-7702', `11. Visto lo último, entra sin borrar nada: ${JSON.stringify(alFinal)}`)

    // «Ver lo de ahora» tarda, se cancela y se vuelve a abrir: lo que contesta tarde no entra.
    const abrir = async () => {
      await filaOtra.getByRole('button', { name: `Corregir lo recibido de ${oc.numero}` }).click()
      await otraVentana.waitFor()
    }
    await otra.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
    await abrir()
    await deLaOtra('T001-7703')
    await otraVentana.locator('input[name="guia"]').fill('T00A-1')
    await choca()
    let contestar
    const enEspera = new Promise((r) => (contestar = r))
    await otra.pagina.route(esLaLista, async (ruta) => {
      if (ruta.request().method() !== 'POST') return ruta.continue()
      const respuesta = await ruta.fetch()
      await enEspera
      await ruta.fulfill({ response: respuesta })
    })
    const llego = otra.pagina.waitForResponse((r) => r.request().method() === 'POST' && esLaLista(new URL(r.url())), { timeout: 15000 })
    await verDeAhora.click()
    await otraVentana.getByRole('button', { name: 'Cancelar' }).click()
    await otraVentana.waitFor({ state: 'detached' })
    await abrir()
    contestar()
    await llego
    await otra.pagina.waitForTimeout(500)
    await otra.pagina.unroute(esLaLista)
    const guiaAlReabrir = await otraVentana.locator('input[name="guia"]').inputValue()
    comprobar(guiaAlReabrir !== 'T00A-1' && await otraVentana.locator('fieldset').isEnabled(), `11. Lo cancelado no vuelve con la lectura que llegó tarde (la guía dice «${guiaAlReabrir}»)`)
    await otraVentana.locator('textarea[name="observacion"]').fill('Solo la nota')
    const trasReabrir = await choca()
    comprobar(trasReabrir.includes('cambió después de que lo abriste') && await suGuia() === 'T001-7703', `11. Y guardar sigue chocando, sin pisar la guía de la otra: la base dice ${await suGuia()}`)

    // El envío entra y su respuesta se pierde: corregirlo después es corregir lo propio.
    await otra.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
    await abrir()
    await otra.pagina.route(esLaLista, async (ruta) => {
      if (ruta.request().method() !== 'POST') return ruta.continue()
      await ruta.fetch()
      await ruta.abort('connectionreset')
    }, { times: 1 })
    await otraVentana.locator('input[name="guia"]').fill('T001-7704')
    await otraVentana.getByRole('button', { name: 'Guardar' }).click()
    await hasta(async () => limpio(await filaOtra.textContent()), (t) => t.includes('T001-7704'))
    comprobar(await otraVentana.count() === 1 && await suGuia() === 'T001-7704', '11. Sin la respuesta, la ventana sigue abierta aunque lo suyo entró')
    await otraVentana.locator('input[name="guia"]').fill('T001-7705')
    await otraVentana.getByRole('button', { name: 'Guardar' }).click()
    await otraVentana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    comprobar(await otraVentana.count() === 0 && await suGuia() === 'T001-7705', `11. Y corregirlo entra a la primera, sin chocar consigo: la base dice ${await suGuia()}`)
    await otra.contexto.close()
  }

  // ============================================ 4. Pendientes y Excel
  // Una entrega que Almacén observa con cantidad 0, con su sesión: no entró nada.
  const observadas = () => consulta(
    `select id, numero, material from public.control_de_compras_almacen(null, null)
      where tipo = 'OC' and material = 'OBSERVADO' and factura_numero is null and guia_numero is null`)
  if ((await observadas()).length === 0) {
    const [dejada] = await consulta(
      `select i.orden_compra_id as compra, jsonb_agg(jsonb_build_object('id', i.id, 'cantidad', 0, 'observacion', 'Prueba: llegó otra cosa y se devolvió')) as lineas
         from public.ingresos_pendientes_almacen i
         join public.control_de_compras_almacen(null, null) c on c.id = i.orden_compra_id
        where i.estado = 'PENDIENTE' and c.material = 'POR_VALIDAR' and c.factura_numero is null and c.guia_numero is null
        group by i.orden_compra_id limit 1`)
    if (dejada) {
      const [almacen] = await consulta(`select id from auth.users where email = 'almacen.local@metalwork.test'`)
      await base.query('begin')
      await base.query(
        `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
        [almacen.id])
      await base.query('set local role authenticated')
      await base.query('select public.validar_ingresos_compra($1, $2::jsonb, $3)', [dejada.compra, JSON.stringify(dejada.lineas), 'PRUEBA'])
      await base.query('commit')
    }
  }
  await pagina.goto(`${BASE}/almacen/compras?vista=pendientes`, { waitUntil: 'networkidle' })
  const pendientes = await consulta(
    `select count(*)::int as n from public.control_de_compras_almacen(null, null)
      where (factura_numero is null and sin_comprobante_en is null) or material not in ('LLEGO', 'NO_APLICA')`)
  const nPendientes = await pagina.locator('tbody tr[data-compra]').count()
  comprobar(nPendientes === pendientes[0].n, `4. «Pendientes» trae lo que falta de cualquier día (${nPendientes} de ${pendientes[0].n})`)
  const DICE = {
    LLEGO: 'El material ya entró.',
    PARCIAL: 'El material no está completo.',
    OBSERVADO: 'Nada quedó en almacén: la entrega está observada.',
  }
  const sinPapeles = await consulta(
    `select numero, material from public.control_de_compras_almacen(null, null)
      where tipo = 'OC' and numero is not null and factura_numero is null and sin_comprobante_en is null and guia_numero is null and material = any($1)`, [[...Object.keys(DICE), 'POR_VALIDAR']])
  comprobar(sinPapeles.some((c) => c.material === 'OBSERVADO'), '4. Hay una entrega observada con cantidad 0 y sin sus papeles')
  for (const c of sinPapeles) {
    const dice = limpio(await pagina.locator(`tbody tr[data-compra="${c.numero}"] td[data-rotulo="Almacén recibió"]`).textContent())
    const suya = DICE[c.material]
    comprobar(
      Object.values(DICE).every((d) => dice.includes(d) === (d === suya)) && /falta anotar/i.test(dice),
      `4. ${c.numero} (${c.material}) dice ${suya ? `«${suya}»` : 'solo que falta anotar sus papeles'}`)
  }
  await pagina.screenshot({ path: join(CAPTURAS, 'control-pendientes-1440.png'), fullPage: true })
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('link', { name: 'Descargar pendientes' }).click()])
  comprobar(descarga.suggestedFilename().endsWith('.xlsx'), `4. La descarga es un Excel: ${descarga.suggestedFilename()}`)

  // ============================================ 7. Varias facturas en una orden
  const suya = async (tipo, id) => (await consulta(
    `select facturas, factura_numero, sin_comprobante_en, sin_comprobante_por, guia_numero, llegada, observacion from public.recepcion_documentos_compra
      where ${tipo === 'OC' ? 'orden_compra_id' : 'orden_servicio_id'} = $1`, [id]))[0]
  const [os] = await consulta(
    `select id, numero from public.control_de_compras_almacen(null, null) where tipo = 'OS' and material = 'NO_APLICA' and recepcion_actualizada_en is null order by numero desc limit 1`)
  comprobar(Boolean(os), '7. Hay una OS aprobada sin nada anotado')
  const filaOs = pagina.locator(`tbody tr[data-compra="${os.numero}"]`)
  await filaOs.getByRole('button', { name: `Anotar lo recibido de ${os.numero}` }).click()
  const v7 = pagina.locator(VENTANA)
  await v7.waitFor()
  const numeros = v7.locator('input[name="factura"]')
  comprobar(await numeros.count() === 1, '7. La ventana abre con un solo campo de factura')
  await numeros.first().evaluate((i) => {
    const datos = new DataTransfer()
    datos.setData('text', 'F001-12 / F001-13\nE001-45')
    i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: datos, bubbles: true, cancelable: true }))
  })
  await hasta(() => numeros.count(), (n) => n === 3, 3000)
  comprobar(JSON.stringify(await numeros.evaluateAll((is) => is.map((i) => i.value))) === '["F001-12","F001-13","E001-45"]', '7. Tres pegadas en un campo van cada una al suyo')
  await v7.getByRole('button', { name: 'Quitar E001-45' }).click()
  await v7.getByRole('button', { name: 'Quitar F001-13' }).click()
  await numeros.first().fill('CAJA CHICA')
  await v7.getByRole('button', { name: 'Guardar' }).click()
  const avisoCaja = await hasta(async () => limpio(await v7.locator('[role="alert"]').first().textContent().catch(() => '')), (t) => t.length > 0)
  comprobar(avisoCaja.includes('marca «Caja chica, sin comprobante»') && await numeros.first().getAttribute('aria-invalid') === 'true', `7. «CAJA CHICA» escrito como número manda a la casilla: «${avisoCaja}»`)
  await numeros.first().fill('f001-0012 / F001-13')
  await v7.getByRole('button', { name: 'Agregar otra factura' }).click()
  comprobar(await numeros.count() === 2, '7. «Agregar otra factura» suma un campo')
  comprobar(await pagina.evaluate(() => document.activeElement === [...document.querySelectorAll('input[name="factura"]')].at(-1)), '7. El cursor va al campo nuevo')
  await numeros.nth(1).fill('sin serie 9')
  await v7.getByRole('button', { name: 'Agregar otra factura' }).click()
  await numeros.nth(2).fill('E001-45')
  await v7.locator('select[name="llegada"]').selectOption('ENVIADO')
  await pagina.screenshot({ path: join(CAPTURAS, 'control-ventana-varias-1440.png') })
  await v7.getByRole('button', { name: 'Guardar' }).click()
  const aviso7 = await hasta(async () => limpio(await v7.locator('[role="alert"]').first().textContent().catch(() => '')), (t) => t.length > 0)
  comprobar(aviso7.includes('SINSERIE9'), `7. El rechazo nombra la que no se lee: «${aviso7}»`)
  comprobar(JSON.stringify(await numeros.evaluateAll((is) => is.map((i) => i.getAttribute('aria-invalid') === 'true'))) === '[false,true,false]', '7. Y queda marcada solo la suya')
  await hasta(() => pagina.evaluate(() => document.activeElement?.value), (v) => v === 'sin serie 9', 3000)
  comprobar(await pagina.evaluate(() => document.activeElement?.value) === 'sin serie 9', '7. El cursor vuelve a ella')
  comprobar(await suya('OS', os.id) === undefined, '7. No se guardó nada a medias')
  await v7.getByRole('button', { name: 'Quitar sin serie 9' }).click()
  comprobar(await numeros.count() === 2 && await v7.locator('[role="alert"]').count() === 0, '7. «Quitar» se lleva el campo y su aviso')
  comprobar(await pagina.evaluate(() => document.activeElement?.value) === 'E001-45', '7. El cursor pasa al campo de al lado')
  await v7.getByRole('button', { name: 'Guardar' }).click()
  await v7.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const s7 = await suya('OS', os.id)
  comprobar(JSON.stringify(s7?.facturas) === '["F001-12","F001-13","E001-45"]', `7. La base guardó las tres, en su orden: ${JSON.stringify(s7?.facturas)}`)
  comprobar(s7?.llegada === 'ENVIADO', '9. Y que el producto vino enviado')
  // Una OS con su factura ya no debe nada: sale de «Pendientes».
  await filaOs.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  comprobar(await filaOs.count() === 0, '7. La OS con sus facturas sale de «Pendientes»')
  const salio = pagina.locator('[data-lo-que-salio]')
  const enSuSitio = pagina.locator('[data-en-su-sitio]')
  const dijo = await hasta(async () => limpio(await enSuSitio.textContent({ timeout: 500 }).catch(() => '')), (t) => t.length > 0, 5000)
  comprobar(dijo.includes(os.numero) && dijo.includes('llegaron las facturas') && dijo.includes('Salió de Pendientes'), `7. Y lo dice en su sitio: «${dijo}»`)
  comprobar(limpio(await salio.textContent()).includes(os.numero) && await salio.getByRole('link').count() === 0, '7. La región de arriba lo anuncia, sin repetir el enlace')
  const sitio = await enSuSitio.boundingBox()
  comprobar(sitio && sitio.y >= 56 && sitio.y + sitio.height <= 900, `7. A la vista, donde se estaba mirando (y=${Math.round(sitio?.y ?? -1)})`)
  comprobar(await hasta(() => pagina.evaluate(() => document.activeElement?.textContent), (t) => t === 'Ver la compra', 3000) === 'Ver la compra', '7. Y el cursor queda ahí, no al principio de la página')
  await pagina.screenshot({ path: join(CAPTURAS, 'control-salio-de-pendientes-1440.png') })
  await enSuSitio.getByRole('link', { name: 'Ver la compra' }).click()
  await filaOs.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(await filaOs.count() === 1 && (await salio.textContent()) === '', '7. «Ver la compra» lleva a su fila, y el aviso se va')
  const [diaOs] = await consulta(`select fecha::text from public.control_de_compras_almacen(null, null) where id = $1`, [os.id])
  await pagina.goto(`${BASE}/almacen/compras?fecha=${diaOs.fecha}`, { waitUntil: 'networkidle' })
  const textoOs = limpio(await filaOs.textContent())
  comprobar(['F001-12', 'F001-13', 'E001-45', 'Enviado por agencia'].every((t) => textoOs.includes(t)), '7. La fila dice las tres facturas y cómo llegó')
  await pagina.goto(`${BASE}/almacen/compras?vista=pendientes&q=E001-45`, { waitUntil: 'networkidle' })
  comprobar(await pagina.locator('tbody tr[data-compra]').count() === 0, '7. (ya no está en «Pendientes» tampoco al buscarla)')
  const enOtroLado = pagina.locator('[data-en-otro-lado]')
  const vacio = limpio(await pagina.locator('tbody').textContent())
  comprobar(vacio.includes('Nada pendiente coincide con «E001-45»') && vacio.includes('ya no tiene nada pendiente') && await enOtroLado.getByRole('link').count() === 1,
    `7. Pero dice que está y de qué día: «${vacio}»`)
  await pagina.screenshot({ path: join(CAPTURAS, 'control-en-otro-lado-1440.png') })
  await pagina.goto(`${BASE}/almacen/compras?fecha=2020-01-02&q=E001-45`, { waitUntil: 'networkidle' })
  comprobar(limpio(await pagina.locator('tbody').textContent()).includes('es de otro día'), '7. Y desde otro día, también')
  await enOtroLado.getByRole('link', { name: os.numero }).click()
  await filaOs.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(await filaOs.count() === 1 && await enOtroLado.count() === 0, '7. Su enlace lleva a la fila')
  await pagina.goto(`${BASE}/almacen/compras?q=ZZ99-404`, { waitUntil: 'networkidle' })
  comprobar(limpio(await pagina.locator('tbody').textContent()).includes('Ninguna compra vigente, de ningún día, coincide') && await enOtroLado.count() === 0, '7. Lo que no está en ningún lado, lo dice así')
  await pagina.goto(`${BASE}/almacen/compras?fecha=${diaOs.fecha}&q=E001-45`, { waitUntil: 'networkidle' })
  comprobar(await filaOs.count() === 1, '7. Se encuentra buscando su tercera factura')

  await pagina.goto(`${BASE}/almacen/compras?q=e001-00000045`, { waitUntil: 'networkidle' })
  comprobar(await enOtroLado.getByRole('link', { name: os.numero }).count() + await filaOs.count() === 1, '7. Y también escrita con los ceros del papel')
  // La que registró Contabilidad y Almacén todavía no anotó, por el número que dice la fila.
  const [soloEnElSistema] = await consulta(
    `select numero, comprobante_registrado as comprobante from public.control_de_compras_almacen(null, null)
      where cardinality(facturas) = 0 and comprobante_registrado ~ '^\\S+$' and numero is not null and fecha < $1::date limit 1`, [hoy])
  comprobar(Boolean(soloEnElSistema), '7. Hay una compra con su comprobante solo en el sistema')
  if (soloEnElSistema) {
    await pagina.goto(`${BASE}/almacen/compras?q=${soloEnElSistema.comprobante}`, { waitUntil: 'networkidle' })
    comprobar(await enOtroLado.getByRole('link', { name: soloEnElSistema.numero }).count() === 1, `7. ${soloEnElSistema.numero} se encuentra por el comprobante que registró Contabilidad, ${soloEnElSistema.comprobante}`)
  }

  // ============================================ 8. Caja chica, sin comprobante
  await pagina.goto(`${BASE}/almacen/compras?fecha=${diaOs.fecha}`, { waitUntil: 'networkidle' })
  await filaOs.getByRole('button', { name: `Corregir lo recibido de ${os.numero}` }).click()
  await v7.waitFor()
  comprobar(await numeros.count() === 3, '8. «Corregir» abre con un campo por factura')
  const marca = v7.getByRole('checkbox', { name: 'Caja chica, sin comprobante' })
  const antesDeMarcar = (await marca.boundingBox()).y
  await marca.check()
  comprobar(JSON.stringify(await numeros.evaluateAll((is) => is.map((i) => [i.disabled, i.value]))) === '[[true,""],[true,""],[true,""]]', '8. Marcada, los campos quedan vacíos y apagados')
  comprobar(Math.abs((await marca.boundingBox()).y - antesDeMarcar) < 1, '8. La casilla no se mueve al marcarla')
  comprobar(limpio(await v7.locator('form').textContent()).includes('Al guardar se quitan las 3 facturas anotadas.'), '8. Y dice que al guardar se quitan las tres')
  await marca.uncheck()
  comprobar(await numeros.nth(2).inputValue() === 'E001-45' && !limpio(await v7.locator('form').textContent()).includes('se quitan'), '8. Al desmarcar vuelve lo escrito')
  await marca.check()
  await v7.locator('select[name="llegada"]').selectOption('LOCAL')
  await pagina.screenshot({ path: join(CAPTURAS, 'control-ventana-caja-chica-1440.png') })
  await v7.getByRole('button', { name: 'Guardar' }).click()
  await v7.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const s8 = await suya('OS', os.id)
  const [cuentaAlmacen] = await consulta(`select id from public.usuarios where correo = 'almacen.local@metalwork.test'`)
  comprobar(s8.facturas.length === 0 && s8.factura_numero === null && s8.sin_comprobante_en !== null && s8.sin_comprobante_por === cuentaAlmacen.id && s8.llegada === 'LOCAL',
    `8. La base la guardó sin factura, de caja chica y a nombre de Almacén: ${JSON.stringify(s8)}`)
  await pagina.goto(`${BASE}/almacen/compras?fecha=${diaOs.fecha}`, { waitUntil: 'networkidle' })
  const texto8 = limpio(await filaOs.textContent())
  comprobar(texto8.includes('Caja chica, sin comprobante') && texto8.includes('No lleva') && texto8.includes('Producto local'), '8. La fila lo dice, y en el sistema «No lleva»')
  await pagina.goto(`${BASE}/almacen/compras?vista=pendientes`, { waitUntil: 'networkidle' })
  comprobar(await filaOs.count() === 0, '8. La compra de caja chica no está en «Pendientes»')
  // Desmarcarla la devuelve a pendientes.
  await pagina.goto(`${BASE}/almacen/compras?fecha=${diaOs.fecha}&q=sin+comprobante`, { waitUntil: 'networkidle' })
  await filaOs.getByRole('button', { name: `Corregir lo recibido de ${os.numero}` }).click()
  await v7.waitFor()
  comprobar(await marca.isChecked(), '8. Se encuentra por «sin comprobante» y abre marcada')
  await marca.uncheck()
  await v7.getByRole('button', { name: 'Guardar' }).click()
  await v7.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  comprobar((await suya('OS', os.id)).sin_comprobante_en === null, '8. Desmarcada, vuelve a deber su factura')
  await pagina.goto(`${BASE}/almacen/compras?vista=pendientes`, { waitUntil: 'networkidle' })
  comprobar(await filaOs.count() === 1, '8. Y vuelve a «Pendientes»')

  // La única de la búsqueda sale y la lista queda vacía: el cursor va a su enlace, arriba.
  await pagina.goto(`${BASE}/almacen/compras?vista=pendientes&q=${os.numero}`, { waitUntil: 'networkidle' })
  await filaOs.getByRole('button', { name: `Anotar la factura recibida de ${os.numero}` }).click()
  await v7.waitFor()
  await numeros.first().fill('E001-46')
  await numeros.first().press('Enter')
  await v7.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  await filaOs.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  const conElCursor = await hasta(() => pagina.evaluate(() => document.activeElement?.textContent), (t) => t === 'Ver la compra', 3000)
  comprobar(conElCursor === 'Ver la compra' && await salio.getByRole('link', { name: 'Ver la compra' }).count() === 1, '7. Si era la única de la búsqueda, lo dice arriba y el cursor va a su enlace')

  // ============================================ 9. La descarga, como el CONTROL DE FACTURAS
  const libro = new ExcelJS.Workbook()
  const [delMes] = await Promise.all([
    pagina.waitForEvent('download'),
    pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' }).then(() => pagina.getByRole('link', { name: 'Descargar el mes' }).click()),
  ])
  await libro.xlsx.readFile(await delMes.path())
  const todas = []
  libro.eachSheet((h) => h.eachRow((r) => todas.push(Array.from({ length: 13 }, (_, i) => r.getCell(i + 1).value))))
  const cabecera = todas.find((r) => r[0] === 'FECHA')
  comprobar(
    JSON.stringify(cabecera?.slice(5, 13)) === JSON.stringify(['COMPROBANTE (Factura - RXH)', 'N° DE COMPROBANTE', 'PRODUCTO LOCAL O ENVIADO', 'PESO (KG)', 'EGRESO',
      'RECEPCIÓN DE ALMACÉN', 'RECEPCIÓN DE TESORERÍA', 'OBSERVACIONES (Devoluciones u otros)']),
    `9. Las columnas van en el orden del Excel: ${JSON.stringify(cabecera?.slice(5))}`)
  const enElMes = await consulta(
    `select numero, facturas, facturas_sin_registrar as faltan, comprobante_registrado, sin_comprobante_en, llegada, material, total::float8 as total from public.control_de_compras_almacen(date_trunc('month', $1::date)::date, $1::date)
      where recepcion_actualizada_en is not null and (cardinality(facturas) > 1 or sin_comprobante_en is not null or llegada is not null)`, [hoy])
  comprobar(enElMes.some((c) => c.faltan.length > 0 && c.faltan.length < c.facturas.length), '9. Hay una con unas facturas en el sistema y otras no')
  comprobar(enElMes.length > 0, `9. Este mes hay ${enElMes.length} compras con varias facturas, de caja chica o con su llegada`)
  for (const c of enElMes) {
    const r = todas.find((x) => x[2] === c.numero)
    const numero = c.facturas.length ? c.facturas.join(' / ') : (c.comprobante_registrado ?? '')
    const deCaja = c.sin_comprobante_en && !numero
    comprobar(
      r && (r[6] ?? '') === numero && (r[7] ?? '') === ({ LOCAL: 'LOCAL', ENVIADO: 'ENVIADO AGENCIA' }[c.llegada] ?? '') && r[9] === c.total
        && (!deCaja || r[5] === 'CAJA CHICA')
        && r[11] === (!c.comprobante_registrado ? (c.sin_comprobante_en ? 'NO LLEVA' : 'NO') : c.faltan.length === 0 ? 'SÍ' : c.faltan.length === c.facturas.length ? 'NO' : `${c.facturas.length - c.faltan.length} DE ${c.facturas.length}`)
        && r[10] === ((c.facturas.length || c.sin_comprobante_en) && ['LLEGO', 'NO_APLICA'].includes(c.material) ? 'SÍ' : 'NO'),
      `9. ${c.numero} en el Excel: ${JSON.stringify(r?.slice(5, 12))}`)
  }
  const aMedias = enElMes.find((c) => c.faltan.length > 0 && c.faltan.length < c.facturas.length)
  if (aMedias) {
    const [{ fecha }] = await consulta(`select fecha::text from public.control_de_compras_almacen(null, null) where numero = $1`, [aMedias.numero])
    await pagina.goto(`${BASE}/almacen/compras?fecha=${fecha}`, { waitUntil: 'networkidle' })
    const suFila = limpio(await pagina.locator(`tbody tr[data-compra="${aMedias.numero}"] td`).last().textContent())
    comprobar(suFila.includes(`Falta ${aMedias.faltan.join(' / ')}`), `9. Y la fila dice cuál falta en el sistema: «${suFila}»`)
  }
  comprobar(errores.length === 0, `Sin errores de consola en el monitor${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()

  // ============================================ 5. Teléfono
  const tel = await entrar('almacen.local@metalwork.test', { width: 390, height: 844 })
  await tel.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
  const ancho = await tel.pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `5. En el teléfono no se desborda (${ancho} px)`)
  await tel.pagina.screenshot({ path: join(CAPTURAS, 'control-compras-390.png'), fullPage: true })
  await tel.pagina.goto(`${BASE}/almacen/compras?vista=pendientes`, { waitUntil: 'networkidle' })
  await tel.pagina.screenshot({ path: join(CAPTURAS, 'control-pendientes-390.png'), fullPage: true })
  await tel.pagina.locator('tbody tr[data-compra]').first().getByRole('button', { name: /lo recibido de|la factura recibida de/ }).click()
  const vTel = tel.pagina.locator(VENTANA)
  await vTel.waitFor()
  await vTel.getByRole('button', { name: 'Agregar otra factura' }).click()
  const bajos = await vTel.locator('form input:not([type="hidden"]):not([type="checkbox"]), form select, form button, form label:has(input)').evaluateAll(
    (es) => es.map((e) => [e.getAttribute('aria-label') ?? e.getAttribute('name') ?? e.textContent.trim(), Math.round(e.getBoundingClientRect().height)]).filter(([n, h]) => h < 44 && !n.startsWith('Qué es')))
  comprobar(bajos.length === 0, `5. En la ventana todo se toca con el dedo (44 px)${bajos.length ? `: ${JSON.stringify(bajos)}` : ''}`)
  const caja = await vTel.evaluate((d) => d.scrollWidth - d.clientWidth)
  comprobar(caja <= 0, `5. La ventana no se desborda en el teléfono (${caja} px)`)
  await tel.pagina.screenshot({ path: join(CAPTURAS, 'control-ventana-390.png') })
  comprobar(tel.errores.length === 0, `Sin errores de consola en el teléfono${tel.errores.length ? `: ${tel.errores.join(' | ')}` : ''}`)
  await tel.contexto.close()

  // ============================================ 6. Contabilidad y Ventas
  const con = await entrar('contabilidad.local@metalwork.test')
  await con.pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  comprobar(await con.pagina.locator('nav[aria-label="Menú principal"] a[href="/almacen/compras"]').count() > 0, '6. Contabilidad lo tiene en su menú')
  await con.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
  comprobar(await con.pagina.locator('tbody tr[data-compra]').count() === delDia.length, '6. Contabilidad lee el control')
  comprobar(await con.pagina.getByRole('button', { name: /lo recibido/ }).count() === 0, '6. Contabilidad no tiene el botón de anotar')
  await con.contexto.close()
  const tes = await entrar('tesoreria.local@metalwork.test')
  await tes.pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  comprobar(await tes.pagina.locator('nav[aria-label="Menú principal"] a[href="/almacen/compras"]').count() > 0, '6. Tesorería lo tiene en su menú')
  await tes.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
  comprobar(await tes.pagina.locator('tbody tr[data-compra]').count() === delDia.length, '6. Tesorería lee el control')
  comprobar(await tes.pagina.getByRole('button', { name: /lo recibido/ }).count() === 0, '6. Tesorería no tiene el botón de anotar')
  await tes.contexto.close()
  const ven = await entrar('ventas.local@metalwork.test')
  await ven.pagina.goto(`${BASE}/almacen/compras`, { waitUntil: 'networkidle' })
  comprobar(!ven.pagina.url().includes('/almacen/compras') || (await ven.pagina.locator('tbody tr[data-compra]').count()) === 0,
    `6. Ventas no entra (${new URL(ven.pagina.url()).pathname})`)
  await ven.contexto.close()
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} fallan.` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
