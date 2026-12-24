/**
 * Clic real sobre lo que cierra la migración 20270104100000 (supervisión del
 * 2026-12-23, punto 04): que la pantalla diga lo mismo que la base cuando un
 * cobro, un pago de servicio o el pago de una póliza no cuadra. Con la cuenta de
 * cada puesto, nunca ADMIN, y mirando la base después de cada clic:
 *
 *   1. Tesorería cobra una factura en dos partes. En el primer cobro, «Anular»
 *      explica que se anula antes el que la dejó cobrada y no pide motivo; con
 *      una pantalla abierta de antes, la base lo rechaza y la ventana lo dice.
 *      Anulado el último, el mensaje dice cuánto le falta a la factura, y el
 *      primero ya se anula.
 *   2. Al registrar el cobro, si Tesorería ya anotó a mano un ingreso igual en
 *      esa cuenta, la ventana lo pregunta con su día y su detalle. Con otro
 *      importe, u otra cuenta, no. Lo que pasa al contestar que sí lo mira
 *      `probar-es-este-que-ya-anote.mjs`.
 *   3. Tesorería paga una orden de servicio: con un cero de más la ventana lo
 *      marca y no envía; con menos, «No, es a cuenta» y cuánto queda; con lo que
 *      falta, «Sí». Entra una vez con tres toques, y sale de la caja.
 *   4. Logística no anula la orden con un pago vivo: la ventana dice quién hace
 *      qué. Con la detracción depositada, corrige el código y no el tipo;
 *      Contabilidad lo lee, y en la «no sujeta» ya pagada corrige solo el porqué.
 *      Anulado el pago, Logística la anula.
 *   5. Tesorería paga el SOAT en dos partes, con el mismo tope, y no anula la
 *      primera antes que la que lo dejó pagado.
 *   6. Con la ventana abierta, otra persona paga, cobra, cierra o corrige el
 *      mismo documento: si todavía falta algo, el rechazo la pone al día sin
 *      tocar lo escrito; si ya no se paga, se queda abierta con su motivo; y el
 *      segundo toque nunca registra el pago en otra parte ni en otra póliza.
 *      Desde una pestaña de otro despliegue, tampoco se pierde el motivo, y dice
 *      qué hacer. Lo mismo desde la lista de «Control de activos» si la póliza
 *      se renovó, y con la ventana cancelada en camino y vuelta a abrir.
 *   7. En el teléfono (390 px) ninguna de esas ventanas se sale de la pantalla.
 *
 * Siembra sus datos en la base del banco con un sufijo nuevo. Variables:
 * BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_ARCHIVOS y el correo de cada cuenta si no es `<puesto>.local@metalwork.test`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { escribirCodigo } from './campo-codigo.mjs'
import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const cuenta = (puesto) => process.env[puesto.toUpperCase()] ?? `${puesto}.local@metalwork.test`
const CUENTAS = Object.fromEntries(['tesoreria', 'logistica', 'contabilidad', 'gerencia', 'administracion'].map((p) => [p, cuenta(p)]))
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
const una = async (sql, valores = []) => (await consulta(sql, valores))[0]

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
    await new Promise((r) => setTimeout(r, 200))
    v = await leer()
  }
  return v
}
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
)
const VOUCHER = join(CAPTURAS, 'voucher.pdf')
writeFileSync(VOUCHER, PDF)

// ---------------------------------------------------------------- siembra
const SUFIJO = String(100000 + (Date.now() % 900000))
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
const menos = (dias) => new Date(Date.parse(hoy) - dias * 86400000).toISOString().slice(0, 10)
const corta = (dia) => dia.split('-').reverse().join('/')
const ids = Object.fromEntries((await consulta(`select correo, id from usuarios where correo = any($1)`, [Object.values(CUENTAS)])).map((f) => [f.correo, f.id]))
for (const [p, c] of Object.entries(CUENTAS)) if (!ids[c]) throw new Error(`Falta la cuenta de ${p} (${c}) en la base del banco.`)
const de = (puesto) => ids[CUENTAS[puesto]]

const { id: caja } = await una(
  `insert into cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
   values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 10000, $2::date - 60, $3) returning id`,
  [`Banco ${SUFIJO}`, hoy, de('tesoreria')],
)
const { id: cajaOtra } = await una(
  `insert into cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
   values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 10000, $2::date - 60, $3) returning id`,
  [`Banco sin nada ${SUFIJO}`, hoy, de('tesoreria')],
)
// Lo que Tesorería ya había escrito a mano: un depósito de hace cuatro días, con la cuenta cerrada hasta hace dos.
const DEPOSITO = `Depósito del cliente ${SUFIJO}`
await consulta(
  `insert into movimientos_caja (caja_id, fecha, tipo, monto, descripcion, registrado_por) values ($1, $2::date - 4, 'INGRESO', 1000, $3, $4)`,
  [caja, hoy, DEPOSITO, de('tesoreria')],
)
const cotizacion = await una(`select id, numero, cliente_id from cotizaciones_pdf where estado = 'APROBADA' order by numero limit 1`)
const { cliente } = await una(`select razon_social as cliente from clientes where id = $1`, [cotizacion.cliente_id])
const FACTURA = `E001-9${SUFIJO}`
const { id: factura } = await una(`select gen_random_uuid() as id`)
const { ruc } = await una(
  `select n as ruc from (select '20' || lpad(($1::bigint * 7 % 100000000)::text, 8, '0') || d as n from generate_series(0, 9) d) x where public.ruc_es_valido(n) limit 1`,
  [SUFIJO],
)
const PROVEEDOR = `TALLER DE PRUEBA ${SUFIJO} S.A.C.`
const { id: proveedor } = await una(
  `insert into proveedores (numero_documento, razon_social, direccion, telefono) values ($1, $2, 'Av. Argentina 640, Lima', '999 640 640') returning id`,
  [ruc, PROVEEDOR],
)
await consulta(`insert into proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular, moneda) values ($1, 'BCP', $2, $3, 'PEN')`, [
  proveedor, `1910${SUFIJO}0064`, PROVEEDOR,
])
// Órdenes de S/ 1,000: con detracción del 12 % (S/ 1,038 al proveedor y S/ 142 a depositar) y no sujetas (S/ 1,180).
const OS = { con: `QA-OS-${SUFIJO}-A`, sin: `QA-OS-${SUFIJO}-B`, parte: `QA-OS-${SUFIJO}-C`, cerro: `QA-OS-${SUFIJO}-D`, cambia: `QA-OS-${SUFIJO}-E`, version: `QA-OS-${SUFIJO}-F`, anulada: `QA-OS-${SUFIJO}-G`, vuelo: `QA-OS-${SUFIJO}-H`, deposito: `QA-OS-${SUFIJO}-I` }
const os = {}
const PLACA = `Q${SUFIJO.slice(0, 2)}-${SUFIJO.slice(2, 5)}`
await base.query('begin')
await base.query('set local session_replication_role = replica')
await consulta(
  `insert into facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente_id, cliente, numero, fecha_emision, fecha_vencimiento,
                               moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por)
   values ($1, 'PLANTA', $2, $3, $4, $5, $6, $7::date - 10, $7::date, 'PEN', 1000, $8, 'factura.pdf', 200, $9)`,
  [factura, cotizacion.id, cotizacion.numero, cotizacion.cliente_id, cliente, FACTURA, hoy, `${factura}/factura.pdf`, de('contabilidad')],
)
for (const [clave, numero] of Object.entries(OS)) {
  const afecta = clave === 'con' || clave === 'cambia' || clave === 'deposito'
  os[clave] = (
    await una(
      `insert into ordenes_servicio (numero, proveedor_id, proveedor, descripcion, monto, monto_pen, moneda, codigo_interno, aprobacion, aprobado_por, aprobado_en,
                                     creado_por, estado, iniciado_en, conformidad_por, conformidad_en,
                                     detraccion_afecta, detraccion_codigo, detraccion_porcentaje, detraccion_minimo, detraccion_motivo)
       values ($1, $2, $3, 'Rectificado de dos ejes', 1000, 1000, 'PEN', 'PLANTA', 'APROBADA', $4, now(), $5, $6::text, now(),
               case when $6::text = 'CONFORME' then $5::uuid end, case when $6::text = 'CONFORME' then now() end,
               $7, case when $7 then '020' end, case when $7 then 12 end, case when $7 then 700 end, case when not $7 then 'El proveedor está en el RUS' end)
       returning id`,
      [numero, proveedor, PROVEEDOR, de('gerencia'), de('logistica'), clave === 'con' || clave === 'anulada' ? 'EN_EJECUCION' : 'CONFORME', afecta],
    )
  ).id
}
const { id: activo } = await una(
  `insert into activos (id, tipo, descripcion, marca, modelo, anio, placa, creado_por) values (gen_random_uuid(), 'VEHICULO', 'CAMIONETA DE PRUEBA', 'TOYOTA', 'HILUX', 2022, $1, $2) returning id`,
  [PLACA, de('administracion')],
)
const { id: soat } = await una(
  `insert into activo_polizas (id, activo_id, tipo, aseguradora, numero, vigente_desde, vigente_hasta, monto, moneda, registrada_por)
   values (gen_random_uuid(), $1, 'SOAT', 'RIMAC', $2, $3::date - 5, $3::date + 360, 180, 'PEN', $4) returning id`,
  [activo, `SOAT-${SUFIJO}`, hoy, de('administracion')],
)
await base.query('commit')
// Dos cierres, con los saldos que pide su tabla, como los dejaría `cerrar_dia_caja`: el del día del depósito y el último.
await base.query('begin')
await base.query('set local session_replication_role = replica')
await consulta(
  `insert into cierres_caja (caja_id, fecha, saldo_inicial, ingresos, egresos, saldo_final, saldo_banco, cerrado_por)
   values ($1, $2::date - 4, 10000, 1000, 0, 11000, 11000, $3), ($1, $2::date - 2, 11000, 0, 0, 11000, 11000, $3)`,
  [caja, hoy, de('tesoreria')],
)
await base.query('commit')
console.log(`Sembrado ${SUFIJO}: factura ${FACTURA}, ${OS.con} con detracción, ${OS.sin} no sujeta, SOAT de ${PLACA}`)

// ---------------------------------------------------------------- navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const TELEFONO = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }
const sesiones = {}
/** Una pestaña con la sesión de ese puesto; se ingresa una sola vez por cuenta. */
async function abrir(puesto, viewport = MONITOR) {
  const telefono = viewport.width < 500
  const contexto = await navegador.newContext({
    viewport, isMobile: telefono, hasTouch: telefono, timezoneId: 'America/Lima', deviceScaleFactor: 2, storageState: sesiones[puesto],
  })
  contexto.setDefaultTimeout(15000)
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${puesto}: ${m.text().slice(0, 300)}`)
  })
  pagina.on('pageerror', (e) => errores.push(`${puesto}: ${String(e).slice(0, 300)}`))
  if (!sesiones[puesto]) {
    await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
    await pagina.fill('input[type="email"]', CUENTAS[puesto])
    await pagina.fill('input[type="password"]', CLAVE)
    await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }), pagina.click('button[type="submit"]')])
    await pagina.waitForLoadState('networkidle')
    sesiones[puesto] = await contexto.storageState()
  }
  return { pagina, contexto }
}
const ventana = (pagina) => pagina.locator('[role="dialog"]')
async function retratar(pagina, nombre) {
  await pagina.waitForTimeout(350)
  await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`) })
}
/** Lo mismo en el teléfono, con la ventana abierta por `abrirla`; y que nada se salga de costado. */
async function enElTelefono(puesto, ruta, nombre, abrirla, abajo) {
  const { pagina, contexto } = await abrir(puesto, TELEFONO)
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await abrirla(pagina)
  const v = ventana(pagina)
  await v.waitFor()
  const m = await v.evaluate((el) => {
    // El botón «i» tiene un área de toque más grande que su círculo, a propósito.
    const pasan = [...el.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX === 'visible' && x.clientWidth > 0 && !x.closest('.sr-only, [data-ayuda]'))
    return { ancho: Math.round(el.getBoundingClientRect().width), pasan: pasan.map((x) => `${x.tagName} ${x.className?.toString().slice(0, 60)} ${x.scrollWidth}>${x.clientWidth}: ${x.textContent.slice(0, 50)}`), pagina: document.documentElement.scrollWidth }
  })
  comprobar(m.ancho <= 390 && m.pasan.length === 0 && m.pagina <= 390, `${nombre} entra en 390 px (ventana ${m.ancho}, página ${m.pagina}, ${m.pasan.length} piezas fuera${m.pasan.length ? `: ${m.pasan.join(' | ')}` : ''})`)
  if (abajo) await v.locator(abajo).last().scrollIntoViewIfNeeded()
  await retratar(pagina, `${nombre}-390`)
  await contexto.close()
}
/** Tres toques seguidos: tiene que entrar uno. */
async function tresToques(boton) {
  await boton.evaluate((b) => { b.click(); b.click(); b.click() })
}
/** El aviso rojo de un envío que la base o la acción no dejaron pasar. */
async function rechazoDe(pagina) {
  const aviso = ventana(pagina).locator('form [role="alert"]').filter({ hasText: /\S/ }).last()
  await aviso.waitFor({ timeout: 15000 })
  return limpio(await aviso.innerText())
}
const cerrada = (pagina) => ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
const dicho = (pagina) => pagina.locator('[data-aviso-caja]').first().innerText().catch(() => '')

const enCaja = async (origen, origenId) => una(`select tipo, monto::float, anulado_en is not null as anulado from movimientos_caja where origen = $1 and origen_id = $2`, [origen, origenId])
const facturaAhora = () => una(`select cobrado::float, saldo::float, cancelada from v_facturas_venta where id = $1`, [factura])
const cobros = () => consulta(`select id, monto::float, cancela, anulado_en is not null as anulado from cobros_factura_venta where factura_id = $1 order by creado_en`, [factura])

// ============================================ 1 y 2. Tesorería cobra la factura, y el ingreso que ya anotó a mano
const enFactura = (pagina) => pagina.locator(`article[data-factura="${FACTURA}"]`)
async function abrirCobro(pagina) {
  await enFactura(pagina).locator('[data-cobrar-factura]').click()
  await ventana(pagina).waitFor()
}
async function llenarCobro(pagina, { monto, cancela, dia }) {
  const v = ventana(pagina)
  if (dia) await v.locator('input[name="fecha"]').fill(dia)
  if (monto) await v.locator('input[name="monto"]').fill(monto)
  await v.locator('select[name="cancela"]').selectOption(cancela)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
}
{
  const { pagina, contexto } = await abrir('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
  await abrirCobro(pagina)
  const v = ventana(pagina)
  const ya = v.locator('[data-ya-anotado]')
  comprobar(limpio(await ya.innerText()) === '', 'sin cuenta elegida no dice nada de lo anotado a mano')
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  comprobar(limpio(await ya.innerText()) === '', 'en otra cuenta, tampoco')
  await v.locator('select[name="caja_id"]').selectOption(caja)
  let t = limpio(await ya.innerText())
  comprobar(
    t.startsWith('Ya anotaste a mano un ingreso igual en esta cuenta. ¿Es este cobro?') && t.includes(`Es este que ya anoté ${corta(menos(4))} · S/ 1,000.00 · «${DEPOSITO}»`) && t.includes('No, es otro cobro'),
    `pregunta por el ingreso igual, con su día: «${t.slice(0, 190)}»`,
  )
  const ULTIMO = corta(menos(2))
  await v.locator('input[name="fecha"]').fill(menos(4))
  const deLaCuenta = limpio(await v.locator('[role="alert"]').allInnerTexts().then((x) => x.join(' ')))
  comprobar(deLaCuenta.includes(`La cuenta está cerrada hasta el ${ULTIMO}. Si ya lo anotaste a mano, elígelo aquí abajo; si no, elige un día posterior.`), `con el día cerrado dice las dos salidas: «${deLaCuenta}»`)
  await ya.scrollIntoViewIfNeeded()
  await retratar(pagina, 'cobro-ya-anotado-1440')
  comprobar((await ya.locator('a').getAttribute('href')) === `/tesoreria/caja-diaria?fecha=${menos(4)}#cuenta-${caja}` && t.includes(`Ver el ${corta(menos(4))} en Caja diaria`), 'con el enlace al día en que lo anotó')
  const arribas = []
  for (let i = 0; i < 6; i++) {
    const [nueva] = await Promise.all([contexto.waitForEvent('page'), ya.locator('a').click()])
    const tarjeta = nueva.locator(`#cuenta-${caja}`)
    await tarjeta.waitFor()
    arribas.push(await hasta(async () => Math.round((await tarjeta.boundingBox())?.y ?? 9999), (y) => y >= 0 && y < 200, 6000))
    await nueva.close()
  }
  comprobar(arribas.every((y) => y >= 0 && y < 200), `seis de seis veces abre con esa cuenta a la vista (a ${arribas.join(', ')} px del borde)`)
  await v.locator('input[name="monto"]').fill('999.99')
  // El texto que queda es solo para el lector de pantalla: dice que más abajo se puede decir de cuál es parte.
  comprobar(!limpio(await ya.innerText()).includes('Ya anotaste a mano') && (await ya.locator('input[type="radio"]').count()) === 0, 'un céntimo menos y ya no es el mismo')
  comprobar(limpio(await v.locator('[data-parte-de-lo-anotado]').innerText()).startsWith('¿Es parte de un ingreso más grande que ya anotaste ese día?'), 'pero puede ser parte de él, y también lo pregunta')
  await v.locator('input[name="fecha"]').fill(menos(5))
  t = limpio(await v.locator('[role="alert"]').allInnerTexts().then((x) => x.join(' ')))
  comprobar(t.includes('elige un día posterior o reabre ese cierre en Caja diaria.'), 'y otro día cerrado, sin nada anotado, lleva el consejo de siempre')
  // El enlace llega a donde está «Reabrir»; el depósito está en su día, donde se anula.
  const otra = await contexto.newPage()
  await otra.goto(`${BASE}/tesoreria/caja-diaria?fecha=${menos(2)}#cuenta-${caja}`, { waitUntil: 'networkidle' })
  comprobar((await otra.locator(`#cuenta-${caja}`).getByRole('button', { name: /Reabrir/ }).count()) === 1, 'el enlace llega al cierre que se puede reabrir')
  await otra.goto(`${BASE}/tesoreria/caja-diaria?fecha=${menos(4)}#cuenta-${caja}`, { waitUntil: 'networkidle' })
  comprobar(limpio(await otra.locator(`#cuenta-${caja}`).innerText()).includes(DEPOSITO), 'y el depósito está en su cuenta, el día que dice el aviso')
  await otra.close()

  await llenarCobro(pagina, { monto: '300', cancela: 'si', dia: hoy })
  const quedaria = async (p) => limpio(await ventana(p).locator('[data-lo-que-queda]').innerText().catch(() => ''))
  comprobar((await quedaria(pagina)) === 'Se da por cobrada con S/ 700.00 menos: solo si es la detracción, la retención u otro descuento.', `«Sí» con menos lo advierte: «${await quedaria(pagina)}»`)
  await v.locator('select[name="cancela"]').scrollIntoViewIfNeeded()
  await retratar(pagina, 'cobro-con-menos-1440')
  await v.locator('select[name="cancela"]').selectOption('no')
  comprobar((await quedaria(pagina)) === 'Quedarían S/ 700.00 por cobrar.', `a cuenta, dice lo que quedaría: «${await quedaria(pagina)}»`)
  await tresToques(v.getByRole('button', { name: 'Registrar el cobro' }))
  await cerrada(pagina)
  let c = await cobros()
  comprobar(c.length === 1 && c[0].monto === 300 && (await facturaAhora()).saldo === 700, 'tres toques: un cobro de S/ 300, quedan S/ 700')
  // Otra pestaña, abierta cuando el primer cobro todavía era el único: su ventana pide el motivo.
  const vieja = await abrir('tesoreria')
  await vieja.pagina.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
  await vieja.pagina.locator(`[data-anular-cobro="${c[0].id}"]`).click()
  await ventana(vieja.pagina).locator('textarea').fill('El voucher rebotó en el banco')

  await enFactura(pagina).getByText('S/ 700.00').first().waitFor({ timeout: 15000 })
  await abrirCobro(pagina)
  await llenarCobro(pagina, { monto: '700', cancela: 'si' })
  comprobar((await quedaria(pagina)) === '', 'con lo que falta, sin decir más')
  await ventana(pagina).getByRole('button', { name: 'Registrar el cobro' }).click()
  await cerrada(pagina)
  c = await cobros()
  comprobar(c.length === 2 && (await facturaAhora()).cancelada, 'con S/ 700 más queda cobrada')

  await ventana(vieja.pagina).getByRole('button', { name: 'Anular', exact: true }).click()
  const rechazo = ventana(vieja.pagina).locator('[role="alert"]').first()
  await rechazo.waitFor({ timeout: 15000 })
  t = limpio(await rechazo.innerText())
  comprobar(t.includes(`El cobro de S/ 700.00 del ${corta(hoy)} canceló la factura contando este: anula primero ese`), `en la pantalla de antes, la base lo dice: «${t}»`)
  comprobar((await cobros()).every((x) => !x.anulado) && (await facturaAhora()).cobrado === 1000, 'y no anuló nada')
  await vieja.contexto.close()

  // La factura cobrada baja a «Cobradas», plegada.
  await pagina.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
  const cobradas = pagina.locator('details', { has: enFactura(pagina) }).first()
  if (await cobradas.count()) await cobradas.locator('summary').first().click()
  await pagina.locator(`[data-anular-cobro="${c[0].id}"]`).click()
  const w = ventana(pagina)
  await w.waitFor()
  t = limpio(await w.innerText())
  comprobar(t.includes(`El cobro de S/ 700.00 del ${corta(hoy)} dejó cobrada la factura contando este. Anula primero ese`), `«Anular» del primero lo explica: «${t.slice(0, 150)}»`)
  comprobar((await w.locator('textarea').count()) === 0 && (await w.getByRole('button', { name: 'Anular', exact: true }).count()) === 0, 'sin pedir motivo ni ofrecer anular')
  await retratar(pagina, 'cobro-anular-primero-1440')
  await w.locator('[data-solo-cerrar]').click()
  await cerrada(pagina)
  comprobar(await pagina.evaluate((id) => document.activeElement?.getAttribute('data-anular-cobro') === id, c[0].id), 'al cerrar, el cursor vuelve a su botón')

  await pagina.locator(`[data-anular-cobro="${c[1].id}"]`).click()
  await ventana(pagina).locator('textarea').fill('El cliente pidió que se le devuelva')
  await tresToques(ventana(pagina).getByRole('button', { name: 'Anular', exact: true }))
  await cerrada(pagina)
  t = limpio(await hasta(() => dicho(pagina), (x) => x.includes('por cobrar'), 8000))
  comprobar(t.includes(`Cobro anulado: a la factura ${FACTURA} le faltan S/ 700.00 por cobrar.`), `dice cuánto le falta: «${t.slice(0, 160)}»`)
  comprobar((await facturaAhora()).saldo === 700 && (await enCaja('COBRO_FACTURA_VENTA', c[1].id)).anulado, 'la factura debe S/ 700 y el ingreso queda anulado en la caja')

  // Otra pestaña abre el cobro de los S/ 700 que faltan; mientras tanto se anula el de S/ 300.
  const deAntes = await abrir('tesoreria')
  await deAntes.pagina.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
  await abrirCobro(deAntes.pagina)
  // El importe se deja como lo propone: es lo que dice el voucher.
  await llenarCobro(deAntes.pagina, { cancela: 'si' })

  await pagina.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
  await pagina.locator(`[data-anular-cobro="${c[0].id}"]`).click()
  await ventana(pagina).locator('textarea').fill('El voucher rebotó en el banco')
  await ventana(pagina).getByRole('button', { name: 'Anular', exact: true }).click()
  await cerrada(pagina)
  comprobar((await facturaAhora()).saldo === 1000 && (await cobros()).every((x) => x.anulado), 'ahora el primero se anula y la factura vuelve a deber S/ 1,000')

  await ventana(deAntes.pagina).getByRole('button', { name: 'Registrar el cobro' }).click()
  t = await rechazoDe(deAntes.pagina)
  comprobar(t.includes('Lo que falta cambió mientras tenías esta ventana abierta: ahora faltan S/ 1,000.00 por cobrar. Revisa el importe y si queda cobrada'), `la ventana de antes no la cierra con S/ 300 pendientes: «${t}»`)
  comprobar((await cobros()).every((x) => x.anulado) && !(await facturaAhora()).cancelada, 'y no registró nada')
  await hasta(async () => limpio(await ventana(deAntes.pagina).innerText()), (x) => x.includes('Le quedan S/ 1,000.00 por cobrar'))
  const enVentana = async () => `${await ventana(deAntes.pagina).locator('input[name="monto"]').inputValue()} · ${await ventana(deAntes.pagina).locator('select[name="cancela"]').inputValue()} · ${await quedaria(deAntes.pagina)}`
  comprobar(limpio(await ventana(deAntes.pagina).innerText()).includes('Le quedan S/ 1,000.00 por cobrar') && (await enVentana()) === '700.00 · no · Quedarían S/ 300.00 por cobrar.', `la ventana queda al día sin cambiar lo enviado, y vuelve a preguntar si queda cobrada: «${await enVentana()}»`)
  await retratar(deAntes.pagina, 'cobro-cambio-lo-que-falta-1440')
  // El segundo toque, sin mirar nada, registra lo del voucher y nada más.
  await ventana(deAntes.pagina).getByRole('button', { name: 'Registrar el cobro' }).click()
  await cerrada(deAntes.pagina)
  const segundo = (await cobros()).filter((x) => !x.anulado)
  comprobar(segundo.length === 1 && segundo[0].monto === 700 && !segundo[0].cancela && (await facturaAhora()).saldo === 300, 'un segundo toque registra los S/ 700 del voucher, a cuenta')
  await deAntes.contexto.close()
  await pagina.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
  await pagina.locator(`[data-anular-cobro="${segundo[0].id}"]`).click()
  await ventana(pagina).locator('textarea').fill('Se vuelve a registrar con otro voucher')
  await ventana(pagina).getByRole('button', { name: 'Anular', exact: true }).click()
  await cerrada(pagina)
  await contexto.close()
}
await enElTelefono('tesoreria', '/tesoreria/por-cobrar', 'cobro-ya-anotado', async (p) => {
  await abrirCobro(p)
  await ventana(p).locator('select[name="caja_id"]').selectOption(caja)
  await ventana(p).locator('input[name="fecha"]').fill(menos(4))
}, '[data-ya-anotado]')

// ============================================ 3. Tesorería paga la orden de servicio
/** Lo que falta de la orden, leído con la sesión de Tesorería: la función mira su permiso. */
async function saldoOs(id) {
  await consulta(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [
    de('tesoreria'), JSON.stringify({ sub: de('tesoreria'), role: 'authenticated' }),
  ])
  return una(`select cancelada, saldo_proveedor::float as proveedor, saldo_detraccion::float as detraccion from public.saldos_de_servicios(array[$1::uuid])`, [id])
}
const pagosDe = (id) => consulta(`select id, destino, monto::float, cancela, anulado_en is not null as anulado from pagos_orden_servicio where orden_servicio_id = $1 order by creado_en`, [id])
const enOs = (pagina, numero) => pagina.locator(`article[data-servicio="${numero}"]`)
async function abrirPago(pagina, numero) {
  await enOs(pagina, numero).locator('[data-pagar-servicio]').first().click()
  await ventana(pagina).waitFor()
}
async function terminarPago(pagina) {
  const v = ventana(pagina)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await tresToques(v.getByRole('button', { name: 'Registrar el pago' }))
  await cerrada(pagina)
}
{
  const { pagina, contexto } = await abrir('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.con)
  const v = ventana(pagina)
  const monto = v.locator('input[name="monto"]')
  const cancela = v.locator('select[name="cancela"]')
  const queda = async () => limpio(await v.locator('[data-lo-que-queda]').innerText().catch(() => ''))
  comprobar((await monto.inputValue()) === '1038.00' && (await cancela.inputValue()) === 'no', 'propone los S/ 1,038 del proveedor y, con la detracción pendiente, a cuenta')
  comprobar((await queda()) === 'Quedan por pagar S/ 142.00 de detracción.', `dice lo que queda: «${await queda()}»`)
  await cancela.selectOption('si')
  comprobar((await queda()).startsWith('Falta depositar S/ 142.00 de detracción'), `y si se marca «Sí», lo advierte: «${await queda()}»`)
  await cancela.selectOption('no')
  // Un cero de más.
  await monto.fill('10380')
  let t = limpio(await v.locator('[role="alert"]').allInnerTexts().then((x) => x.join(' ')))
  comprobar(t.includes('Pasa de lo que falta pagarle al proveedor: S/ 1,038.00.'), `con un cero de más lo marca: «${t}»`)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await monto.scrollIntoViewIfNeeded()
  await retratar(pagina, 'servicio-un-cero-de-mas-1440')
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await pagina.waitForTimeout(800)
  comprobar((await v.isVisible()) && (await pagosDe(os.con)).length === 0, 'y no lo envía')
  await monto.fill('500')
  comprobar((await cancela.inputValue()) === 'no' && (await queda()) === 'Quedan por pagar S/ 538.00 al proveedor y S/ 142.00 de detracción.', `con S/ 500: «${await queda()}»`)
  await retratar(pagina, 'servicio-a-cuenta-1440')
  await terminarPago(pagina)
  let p = await pagosDe(os.con)
  comprobar(p.length === 1 && p[0].monto === 500 && !p[0].cancela && (await enCaja('PAGO_ORDEN_SERVICIO', p[0].id))?.monto === 500, 'tres toques: un pago a cuenta de S/ 500 y su egreso')

  // La detracción, exacta.
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.con)
  await v.locator('select[name="destino"]').selectOption('DETRACCION')
  await monto.fill('143')
  t = limpio(await v.locator('[role="alert"]').allInnerTexts().then((x) => x.join(' ')))
  comprobar(t.includes('Pasa de lo que falta de la detracción: S/ 142.00.'), `la detracción no lleva margen: «${t}»`)
  await monto.fill('142')
  comprobar((await queda()) === 'Quedan por pagar S/ 538.00 al proveedor.', `y dice lo que queda: «${await queda()}»`)
  await terminarPago(pagina)
  p = await pagosDe(os.con)
  comprobar(p.length === 2 && p[1].destino === 'DETRACCION' && (await saldoOs(os.con)).detraccion === 0, 'la detracción queda depositada')

  // La no sujeta, entera: se propone «Sí» sola; con menos, «No», y si se marca «Sí» avisa del descuento.
  await abrirPago(pagina, OS.sin)
  comprobar((await monto.inputValue()) === '1180.00' && (await cancela.inputValue()) === 'si' && (await queda()) === '', 'con lo que falta, «Sí, queda pagada» sin decir más')
  await monto.fill('900')
  comprobar((await cancela.inputValue()) === 'no', 'con menos pasa sola a «No, es a cuenta»')
  await cancela.selectOption('si')
  comprobar((await queda()) === 'Se da por pagada con S/ 280.00 menos para el proveedor: solo si te los descontó.', `«Sí» con menos lo advierte: «${await queda()}»`)
  await monto.fill('1180')
  await terminarPago(pagina)
  comprobar((await saldoOs(os.sin)).cancelada, 'y queda pagada')
  await contexto.close()
}
await enElTelefono('tesoreria', '/tesoreria/pagos-de-servicio', 'servicio-un-cero-de-mas', async (p) => {
  await abrirPago(p, OS.con)
  await ventana(p).locator('input[name="monto"]').fill('5380')
}, 'input[name="monto"]')

// ============================================ 4. Logística y Contabilidad con la orden que ya tiene pagos
const enFila = (pagina, numero) => pagina.locator(`tr[data-servicio="${numero}"]`)
const osAhora = (id) => una(`select estado, codigo_interno, detraccion_afecta, detraccion_codigo, detraccion_motivo, motivo_anulacion from ordenes_servicio where id = $1`, [id])
{
  const { pagina, contexto } = await abrir('logistica')
  await pagina.goto(`${BASE}/compras/servicios`, { waitUntil: 'networkidle' })
  await enFila(pagina, OS.con).getByRole('button', { name: 'Anular', exact: true }).click()
  const v = ventana(pagina)
  await v.waitFor()
  let t = limpio(await v.innerText())
  comprobar(t.includes('Tesorería ya pagó una parte de la orden, y todavía no se puede anular. Cuando el proveedor devuelva el dinero, Tesorería anula sus pagos'), `«Anular» dice quién hace qué: «${t.slice(0, 190)}»`)
  comprobar((await v.locator('textarea').count()) === 0, 'sin pedir motivo')
  await retratar(pagina, 'orden-con-pagos-1440')
  await v.locator('[data-solo-cerrar]').click()
  await cerrada(pagina)

  await enFila(pagina, OS.con).getByRole('button', { name: /^Corregir código/ }).click()
  await v.waitFor()
  t = limpio(await v.locator('[data-detraccion-fija]').innerText())
  comprobar(t.includes('020 · ') && t.includes('12 %') && t.includes('Tesorería ya depositó la detracción: el tipo ya no se cambia ni se le quita el IGV.'), `la detracción depositada se lee y no se cambia: «${t}»`)
  comprobar((await v.locator('select[name="detraccion"]').count()) === 0, 'sin el desplegable')
  await retratar(pagina, 'orden-detraccion-fija-1440')
  await escribirCodigo(v.locator('input[name="codigo_interno"]'), 'PLA_SR_O4_1_26/21')
  await v.getByRole('button', { name: 'Guardar' }).click()
  await cerrada(pagina)
  let o = await osAhora(os.con)
  comprobar(o.codigo_interno === 'PLA_SR_O4_1_26/21' && o.detraccion_codigo === '020', 'el código interno sí se corrige, y la detracción sigue igual')
  await contexto.close()

  // Contabilidad: en la depositada solo lo lee; en la «no sujeta» ya pagada corrige el porqué.
  const conta = await abrir('contabilidad')
  await conta.pagina.goto(`${BASE}/compras/servicios`, { waitUntil: 'networkidle' })
  const w = ventana(conta.pagina)
  await enFila(conta.pagina, OS.con).getByRole('button', { name: 'Detracción' }).click()
  await w.waitFor()
  comprobar((await w.locator('[data-solo-cerrar]').count()) === 1 && (await w.getByRole('button', { name: 'Guardar' }).count()) === 0, 'Contabilidad lee por qué no se cambia, y no hay nada que guardar')
  await w.locator('[data-solo-cerrar]').click()
  await cerrada(conta.pagina)
  await enFila(conta.pagina, OS.sin).getByRole('button', { name: 'Detracción' }).click()
  await w.waitFor()
  comprobar(limpio(await w.innerText()).includes('Tesorería ya pagó la orden: el tipo ya no se cambia.'), 'en la pagada dice que ya está pagada')
  await w.locator('input[name="motivo_detraccion"]').fill('El proveedor está en el RUS desde este año')
  await w.getByRole('button', { name: 'Guardar' }).click()
  await cerrada(conta.pagina)
  o = await osAhora(os.sin)
  comprobar(o.detraccion_motivo === 'El proveedor está en el RUS desde este año' && o.detraccion_afecta === false, 'y el porqué de la «no sujeta» se corrige')
  await conta.contexto.close()
}
await enElTelefono('logistica', '/compras/servicios', 'orden-con-pagos', async (p) => {
  await enFila(p, OS.con).getByRole('button', { name: 'Anular', exact: true }).click()
})
await enElTelefono('logistica', '/compras/servicios', 'orden-detraccion-fija', async (p) => {
  await enFila(p, OS.con).getByRole('button', { name: /^Corregir código/ }).click()
})
{
  // Una ventana abierta con S/ 500 ya pagados propone S/ 538 y «Sí»; mientras tanto se anulan los S/ 500.
  const deAntes = await abrir('tesoreria')
  await deAntes.pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(deAntes.pagina, OS.con)
  const vieja = ventana(deAntes.pagina)
  comprobar((await vieja.locator('input[name="monto"]').inputValue()) === '538.00' && (await vieja.locator('select[name="cancela"]').inputValue()) === 'si', 'con la detracción depositada propone los S/ 538 que faltan, «Sí, queda pagada»')
  await vieja.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await vieja.locator('input[type="file"]').setInputFiles(VOUCHER)
  const [aCuenta] = await pagosDe(os.con)
  const pestana = await deAntes.contexto.newPage()
  await pestana.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await pestana.locator(`[data-anular-pago-servicio="${aCuenta.id}"]`).click()
  await ventana(pestana).locator('textarea').fill('El voucher era de otra orden')
  await ventana(pestana).getByRole('button', { name: 'Anular', exact: true }).click()
  await cerrada(pestana)
  await vieja.getByRole('button', { name: 'Registrar el pago' }).click()
  const porQue = await rechazoDe(deAntes.pagina)
  comprobar(porQue.includes('Lo que falta cambió mientras tenías esta ventana abierta: ahora faltan S/ 1,038.00 para el proveedor. Revisa el importe y si queda pagada'), `la ventana de antes no cierra la orden con S/ 500 pendientes: «${porQue}»`)
  comprobar((await pagosDe(os.con)).length === 2 && !(await saldoOs(os.con)).cancelada, 'y no registró nada')
  const enVentana = async () => `${await vieja.locator('input[name="monto"]').inputValue()} · ${await vieja.locator('select[name="cancela"]').inputValue()} · ${limpio(await vieja.locator('[data-lo-que-queda]').innerText().catch(() => ''))}`
  await hasta(enVentana, (x) => x.includes('no'))
  comprobar((await enVentana()) === '538.00 · no · Quedan por pagar S/ 500.00 al proveedor.', `el importe sigue siendo el del voucher y pasa a cuenta, con lo que queda: «${await enVentana()}»`)
  await retratar(deAntes.pagina, 'servicio-cambio-lo-que-falta-1440')
  // El segundo toque, sin volver a elegir el voucher ni mirar nada: S/ 538 a cuenta, no los S/ 1,038.
  await vieja.getByRole('button', { name: 'Registrar el pago' }).click()
  await cerrada(deAntes.pagina)
  comprobar((await saldoOs(os.con)).proveedor === 500 && !(await saldoOs(os.con)).cancelada, 'un segundo toque registra los S/ 538 del voucher, a cuenta')
  await deAntes.contexto.close()
  // Tesorería paga lo que falta, y el primero ya no se puede anular solo: lo explica sin pedir el motivo.
  const teso = await abrir('tesoreria')
  await teso.pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(teso.pagina, OS.con)
  await terminarPago(teso.pagina)
  const tres = (await pagosDe(os.con)).filter((p) => !p.anulado).sort((a, b) => a.cancela - b.cancela)
  comprobar(tres.length === 3 && tres[2].monto === 500 && tres[2].cancela, 'Tesorería paga los S/ 500 que faltaban y la orden queda pagada')
  await teso.pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  const plegadas = teso.pagina.locator('details', { has: enOs(teso.pagina, OS.con) }).first()
  if (await plegadas.count()) await plegadas.locator('summary').first().click()
  await teso.pagina.locator(`[data-anular-pago-servicio="${tres[0].id}"]`).click()
  const explica = ventana(teso.pagina)
  await explica.waitFor()
  const dice = limpio(await explica.innerText())
  comprobar(dice.includes(`El pago de S/ 500.00 del ${corta(hoy)} dejó pagada la orden contando este. Anula primero ese`) && (await explica.locator('textarea').count()) === 0, `«Anular» del primero lo explica: «${dice.slice(0, 160)}»`)
  await retratar(teso.pagina, 'servicio-anular-primero-1440')
  await explica.locator('[data-solo-cerrar]').click()
  await cerrada(teso.pagina)
  // Los anula del último al primero; Logística ya puede anular la orden, con su motivo.
  for (const p of tres.toReversed()) {
    await teso.pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
    const pliegue = teso.pagina.locator('details:not([open])', { has: enOs(teso.pagina, OS.con) }).first()
    if (await pliegue.count()) await pliegue.locator('summary').first().click()
    await teso.pagina.locator(`[data-anular-pago-servicio="${p.id}"]`).click()
    await ventana(teso.pagina).locator('textarea').fill('El proveedor devolvió el dinero')
    await ventana(teso.pagina).getByRole('button', { name: 'Anular', exact: true }).click()
    await cerrada(teso.pagina)
  }
  comprobar((await pagosDe(os.con)).every((p) => p.anulado), 'Tesorería anula los tres pagos, del último al primero')
  // Contabilidad corrige la detracción con la ventana abierta de antes; mientras tanto Tesorería la depositó.
  const conta = await abrir('contabilidad')
  await conta.pagina.goto(`${BASE}/compras/servicios`, { waitUntil: 'networkidle' })
  await enFila(conta.pagina, OS.con).getByRole('button', { name: 'Detracción' }).click()
  const corrige = ventana(conta.pagina)
  await corrige.locator('select[name="detraccion"]').selectOption('037')
  await teso.pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(teso.pagina, OS.con)
  await ventana(teso.pagina).locator('select[name="destino"]').selectOption('DETRACCION')
  await terminarPago(teso.pagina)
  await corrige.getByRole('button', { name: 'Guardar' }).click()
  const noSePuede = await rechazoDe(conta.pagina)
  comprobar(noSePuede.includes('ya tiene depositada su detracción'), `la base no deja cambiarla: «${noSePuede}»`)
  comprobar(await hasta(() => conta.pagina.evaluate(() => document.activeElement?.getAttribute('role') === 'alert'), (x) => x, 3000), 'y el cursor queda en el aviso, no detrás de la ventana')
  await conta.contexto.close()
  const depositada = (await pagosDe(os.con)).find((p) => !p.anulado)
  await teso.pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await teso.pagina.locator(`[data-anular-pago-servicio="${depositada.id}"]`).click()
  await ventana(teso.pagina).locator('textarea').fill('El Banco de la Nación la devolvió')
  await ventana(teso.pagina).getByRole('button', { name: 'Anular', exact: true }).click()
  await cerrada(teso.pagina)
  await teso.contexto.close()
  const { pagina, contexto } = await abrir('logistica')
  await pagina.goto(`${BASE}/compras/servicios`, { waitUntil: 'networkidle' })
  await enFila(pagina, OS.con).getByRole('button', { name: 'Anular', exact: true }).click()
  await ventana(pagina).locator('textarea').fill('El proveedor no puede hacerlo a tiempo')
  await ventana(pagina).getByRole('button', { name: 'Anular', exact: true }).click()
  await cerrada(pagina)
  comprobar((await osAhora(os.con)).estado === 'ANULADA', 'y Logística anula la orden')
  await contexto.close()
}

// ============================================ 5. El SOAT en dos partes
const pagosSoat = () => consulta(`select id, monto::float, cancela, anulado_en is not null as anulado from activo_pagos where poliza_id = $1 order by creado_en`, [soat])
async function abrirPagoSoat(pagina) {
  await pagina.locator(`[data-registrar-pago-activo="poliza:${soat}"], [data-registrar-pago-activo*="${soat}"]`).first().click()
  await ventana(pagina).waitFor()
  await ventana(pagina).locator('select[name="caja_id"]').selectOption(cajaOtra)
}
{
  const { pagina, contexto } = await abrir('tesoreria')
  await pagina.goto(`${BASE}/activos/${activo}`, { waitUntil: 'networkidle' })
  await abrirPagoSoat(pagina)
  const v = ventana(pagina)
  const monto = v.locator('input[name="monto"]')
  const marca = v.locator('input[name="cancela"]')
  comprobar((await monto.inputValue()) === '180' && (await marca.isChecked()), 'propone los S/ 180 de la prima, pagada')
  await monto.fill('1800')
  let t = limpio(await v.locator('[role="alert"]').allInnerTexts().then((x) => x.join(' ')))
  comprobar(t.includes('Pasa de lo que falta de la prima: S/ 180.00.'), `con un cero de más lo marca: «${t}»`)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await v.getByRole('button', { name: 'Registrar pago' }).click()
  await pagina.waitForTimeout(800)
  comprobar((await v.isVisible()) && (await pagosSoat()).length === 0, 'y no lo envía')
  await monto.fill('100')
  comprobar(!(await marca.isChecked()) && limpio(await v.innerText()).includes('Es una cuota: le quedarían S/ 80.00 por pagar.'), 'con S/ 100 es una cuota, y dice que quedarían S/ 80')
  await retratar(pagina, 'soat-una-cuota-1440')
  await marca.check()
  comprobar(limpio(await v.innerText()).includes('Queda pagada con S/ 80.00 menos que la prima'), 'marcada con menos, lo advierte')
  await marca.uncheck()
  await tresToques(v.getByRole('button', { name: 'Registrar pago' }))
  await cerrada(pagina)
  comprobar((await pagosSoat()).length === 1, 'tres toques: un pago')
  // Una ventana abierta con S/ 100 ya pagados propone S/ 80 y la marca; mientras tanto se anulan los S/ 100.
  const deAntes = await abrir('tesoreria')
  await deAntes.pagina.goto(`${BASE}/activos/${activo}`, { waitUntil: 'networkidle' })
  await abrirPagoSoat(deAntes.pagina)
  const vieja = ventana(deAntes.pagina)
  await vieja.locator('input[type="file"]').setInputFiles(VOUCHER)
  // Marcada a mano: con la prima de antes estaba bien.
  await vieja.locator('input[name="cancela"]').uncheck()
  await vieja.locator('input[name="cancela"]').check()
  await pagina.goto(`${BASE}/activos/${activo}`, { waitUntil: 'networkidle' })
  await pagina.locator(`[data-pago-activo="${(await pagosSoat())[0].id}"] [data-anular-activo]`).click()
  await v.locator('textarea').fill('Se registró el voucher de otro vehículo')
  await v.getByRole('button', { name: 'Anular pago' }).click()
  await cerrada(pagina)
  await vieja.getByRole('button', { name: 'Registrar pago' }).click()
  t = await rechazoDe(deAntes.pagina)
  comprobar(t.includes('ahora faltan S/ 180.00 de la prima. Revisa el importe y si queda pagada'), `la ventana de antes no da el SOAT por pagado con S/ 80: «${t}»`)
  await hasta(() => vieja.locator('input[name="cancela"]').isChecked(), (x) => !x)
  comprobar((await pagosSoat()).every((x) => x.anulado) && !(await vieja.locator('input[name="cancela"]').isChecked()) && (await vieja.locator('input[name="monto"]').inputValue()) === '80', 'no registró nada; los S/ 80 del voucher siguen, y ahora son una cuota')
  // Se sigue ahí mismo con los S/ 100 de la cuota.
  await vieja.locator('input[name="monto"]').fill('100')
  await vieja.getByRole('button', { name: 'Registrar pago' }).click()
  await cerrada(deAntes.pagina)
  await deAntes.contexto.close()
  await pagina.goto(`${BASE}/activos/${activo}`, { waitUntil: 'networkidle' })
  await abrirPagoSoat(pagina)
  comprobar((await monto.inputValue()) === '80' && (await marca.isChecked()), 'el siguiente propone los S/ 80 que faltan')
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await v.getByRole('button', { name: 'Registrar pago' }).click()
  await cerrada(pagina)
  const vivos = async () => (await pagosSoat()).filter((x) => !x.anulado)
  const p = await vivos()
  comprobar(p.length === 2 && p[1].cancela, 'y queda pagado')
  await pagina.goto(`${BASE}/activos/${activo}`, { waitUntil: 'networkidle' })
  const fila = (id) => pagina.locator(`[data-pago-activo="${id}"]`)
  await fila(p[0].id).locator('[data-anular-activo]').click()
  await v.waitFor()
  t = limpio(await v.innerText())
  comprobar(t.includes(`El pago de S/ 80.00 del ${corta(hoy)} dejó pagado el SOAT contando este. Anula primero ese`) && (await v.locator('textarea').count()) === 0, `«Anular» de la primera lo explica: «${t.slice(0, 170)}»`)
  await retratar(pagina, 'soat-anular-primero-1440')
  await v.locator('[data-solo-cerrar]').click()
  await cerrada(pagina)
  for (const id of [p[1].id, p[0].id]) {
    await fila(id).locator('[data-anular-activo]').click()
    await v.locator('textarea').fill('Se registró el voucher de otro vehículo')
    await v.getByRole('button', { name: 'Anular pago' }).click()
    await cerrada(pagina)
  }
  comprobar((await vivos()).length === 0, 'anulada la última, la primera también se anula, sin recargar')
  await contexto.close()
}
// El seguro en dólares con una parte pagada en soles: cada moneda se mira por su lado.
{
  const { id: seguro } = await una(
    `insert into activo_polizas (id, activo_id, tipo, aseguradora, numero, vigente_desde, vigente_hasta, monto, moneda, registrada_por)
     values (gen_random_uuid(), $1, 'SEGURO', 'RIMAC', $2, $3::date - 5, $3::date + 360, 500, 'USD', $4) returning id`,
    [activo, `SEG-${SUFIJO}`, hoy, de('administracion')],
  )
  const pagado = async (monto, moneda) =>
    (await una(
      `insert into activo_pagos (id, activo_id, poliza_id, concepto, fecha, monto, moneda, comprobante_ruta, comprobante_nombre, comprobante_mime, comprobante_tamano, registrado_por)
       values (gen_random_uuid(), $1, $2, 'SEGURO', $3, $4, $5, 'prueba/' || gen_random_uuid(), 'voucher.pdf', 'application/pdf', 200, $6) returning id`,
      [activo, seguro, hoy, monto, moneda, de('tesoreria')],
    )).id
  const enDolares = await pagado(200, 'USD')
  await pagado(300, 'PEN')
  const { pagina, contexto } = await abrir('tesoreria')
  await pagina.goto(`${BASE}/activos/${activo}`, { waitUntil: 'networkidle' })
  await pagina.locator(`[data-registrar-pago-activo*="${seguro}"]`).first().click()
  const v = ventana(pagina)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[name="monto"]').fill('220')
  await v.locator('select[name="moneda"]').selectOption('USD')
  // La cuenta es en soles: pide además lo que salió de ella.
  await v.locator('input[name="monto_cuenta"]').fill('830')
  await v.locator('input[name="cancela"]').check()
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  // Se anula lo pagado en dólares y se registra más en soles: la suma de las dos cifras sube.
  await consulta(`update activo_pagos set anulado_en = now(), anulado_por = $2, motivo_anulacion = 'Era de otro vehículo' where id = $1`, [enDolares, de('tesoreria')])
  await pagado(400, 'PEN')
  await v.getByRole('button', { name: 'Registrar pago' }).click()
  const t = await rechazoDe(pagina)
  const vivos = await consulta(`select monto::float from activo_pagos where poliza_id = $1 and anulado_en is null`, [seguro])
  comprobar(t.includes('ahora faltan US$ 500.00 de la prima') && vivos.length === 2, `lo anulado en dólares no se tapa con lo pagado después en soles: «${t}»`)
  await hasta(() => v.locator('input[name="cancela"]').isChecked(), (x) => !x)
  comprobar(!(await v.locator('input[name="cancela"]').isChecked()), 'y la marca se vuelve a pedir')
  await contexto.close()
}
await enElTelefono('tesoreria', `/activos/${activo}`, 'soat-una-cuota', async (p) => {
  await abrirPagoSoat(p)
  await ventana(p).locator('input[name="monto"]').fill('100')
}, 'input[name="cancela"]')

// ============================================ 6. La ventana abierta mientras otra persona mueve el mismo documento
/** El motivo, dentro de una ventana que sigue abierta un rato después: la que se cierra sola parece un pago que entró. */
async function rechazoQueSeQueda(pagina) {
  const motivo = await rechazoDe(pagina)
  await pagina.waitForTimeout(2500)
  return { motivo, abierta: (await ventana(pagina).count()) === 1 && limpio(await ventana(pagina).innerText()).includes(motivo) }
}
/** Registra en otra pestaña un pago de la orden, con lo que se le pide. */
async function pagarOs(contexto, numero, { monto, cancela }) {
  const otra = await contexto.newPage()
  await otra.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(otra, numero)
  await ventana(otra).locator('input[name="monto"]').fill(monto)
  await ventana(otra).locator('select[name="cancela"]').selectOption(cancela)
  await terminarPago(otra)
  await otra.close()
}
{
  const { pagina, contexto } = await abrir('tesoreria')
  const v = ventana(pagina)
  const monto = v.locator('input[name="monto"]')
  const cancela = v.locator('select[name="cancela"]')
  const queda = async () => limpio(await v.locator('[data-lo-que-queda]').innerText().catch(() => ''))
  const registrar = v.getByRole('button', { name: 'Registrar el pago' })

  // La factura: con «Sí, queda cobrada» por los S/ 1,000 en la ventana, otra pestaña cobra S/ 300.
  await pagina.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
  await abrirCobro(pagina)
  await llenarCobro(pagina, { cancela: 'si' })
  const otra = await contexto.newPage()
  await otra.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
  await abrirCobro(otra)
  await llenarCobro(otra, { monto: '300', cancela: 'no' })
  await ventana(otra).getByRole('button', { name: 'Registrar el cobro' }).click()
  await cerrada(otra)
  await otra.close()
  const antes = (await cobros()).length
  await v.getByRole('button', { name: 'Registrar el cobro' }).click()
  let r = await rechazoQueSeQueda(pagina)
  comprobar(r.abierta && r.motivo.includes('pasaría de su total: le quedan S/ 700.00 por cobrar') && (await cobros()).length === antes, `el cobro que ya no cabe se rechaza, sin registrar nada: «${r.motivo}»`)
  await hasta(async () => limpio(await v.innerText()), (x) => x.includes('Le quedan S/ 700.00 por cobrar'))
  comprobar(limpio(await v.innerText()).includes('Le quedan S/ 700.00 por cobrar') && (await monto.inputValue()) === '1000.00', 'y la ventana queda al día, con lo escrito')
  await monto.fill('700')
  comprobar((await queda()) === '', 'con los S/ 700 ya no habla de lo que falta')
  await v.getByRole('button', { name: 'Registrar el cobro' }).click()
  await cerrada(pagina)
  comprobar((await facturaAhora()).cancelada, 'y la factura queda cobrada')

  // La orden de S/ 1,180, con «Sí, queda pagada» por el total: otra pestaña ya pagó S/ 300 a cuenta.
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.parte)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await pagarOs(contexto, OS.parte, { monto: '300', cancela: 'no' })
  await registrar.click()
  r = await rechazoQueSeQueda(pagina)
  comprobar(r.abierta && r.motivo.includes('le quedan S/ 880.00 por pagar') && (await pagosDe(os.parte)).length === 1, `el pago que ya no cabe se rechaza: «${r.motivo}»`)
  await hasta(async () => limpio(await v.innerText()), (x) => x.includes('Falta pagar S/ 880.00 al proveedor'))
  comprobar(limpio(await v.innerText()).includes('Falta pagar S/ 880.00 al proveedor') && (await monto.inputValue()) === '1180.00', 'la ventana dice lo que falta ahora, con lo escrito')
  await retratar(pagina, 'servicio-ya-no-cabe-1440')
  await monto.fill('880')
  comprobar((await cancela.inputValue()) === 'si' && (await queda()) === '', 'con los S/ 880 que dice el aviso, «Sí, queda pagada» sale sola')
  await registrar.click()
  await cerrada(pagina)
  comprobar((await saldoOs(os.parte)).cancelada, 'y la orden queda pagada y cerrada, no solo pagada')

  // Otra pestaña cierra la orden con menos: ya no se paga, y la ventana no se cierra sola como si hubiera entrado.
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await pagarOs(contexto, OS.cerro, { monto: '500', cancela: 'no' })
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.cerro)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  const [aCuenta] = await pagosDe(os.cerro)
  const corrige = await contexto.newPage()
  await corrige.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await corrige.locator(`[data-anular-pago-servicio="${aCuenta.id}"]`).click()
  await ventana(corrige).locator('textarea').fill('El voucher era de otra orden')
  await ventana(corrige).getByRole('button', { name: 'Anular', exact: true }).click()
  await cerrada(corrige)
  await corrige.close()
  await pagarOs(contexto, OS.cerro, { monto: '400', cancela: 'si' })
  await registrar.click()
  r = await rechazoQueSeQueda(pagina)
  comprobar(r.abierta && r.motivo.includes('ya está cancelada'), `la orden cerrada con menos no se paga, y la ventana sigue abierta diciéndolo: «${r.motivo}»`)
  comprobar((await pagosDe(os.cerro)).filter((x) => !x.anulado).length === 1, 'sin registrar nada')
  await retratar(pagina, 'servicio-ya-cerrada-1440')
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)
  comprobar((await hasta(() => pagina.locator(`[data-pagar-servicio="${OS.cerro}"]`).count(), (n) => n === 0)) === 0, 'al cerrarla, la pantalla ya no ofrece pagar esa orden')

  // Contabilidad le quita la detracción con la ventana del depósito abierta: el depósito no pasa a ser del proveedor.
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.cambia)
  await v.locator('select[name="destino"]').selectOption('DETRACCION')
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  const conta = await abrir('contabilidad')
  await conta.pagina.goto(`${BASE}/compras/servicios`, { waitUntil: 'networkidle' })
  await enFila(conta.pagina, OS.cambia).getByRole('button', { name: 'Detracción' }).click()
  await ventana(conta.pagina).locator('select[name="detraccion"]').selectOption('NO_SUJETA')
  await ventana(conta.pagina).locator('input[name="motivo_detraccion"]').fill('El proveedor está en el RUS')
  await ventana(conta.pagina).getByRole('button', { name: 'Guardar' }).click()
  await cerrada(conta.pagina)
  await conta.contexto.close()
  await registrar.click()
  r = await rechazoQueSeQueda(pagina)
  comprobar(r.abierta && r.motivo.includes('no lleva detracción: el pago va al proveedor'), `el depósito de una orden que ya no lleva detracción se rechaza: «${r.motivo}»`)
  await hasta(async () => limpio(await v.innerText()), (x) => x.includes('La orden ya no lleva detracción.'))
  comprobar((await v.locator('select[name="destino"]').inputValue()) === 'DETRACCION' && limpio(await v.innerText()).includes('La orden ya no lleva detracción.'), 'la ventana sigue diciendo qué parte se eligió, y por qué ya no va')
  await retratar(pagina, 'servicio-ya-sin-detraccion-1440')
  await registrar.click()
  await pagina.waitForTimeout(2500)
  comprobar((await v.count()) === 1 && (await pagosDe(os.cambia)).length === 0, 'el segundo toque tampoco lo registra como pago al proveedor')
  await v.locator('select[name="destino"]').selectOption('PROVEEDOR')
  comprobar((await monto.inputValue()) === '1180.00' && (await cancela.inputValue()) === 'si', 'eligiendo al proveedor propone el total con IGV')
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)

  // Logística anula la orden con la ventana del pago abierta: dice que está anulada, no que le falta la aprobación.
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.anulada)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  const logis = await abrir('logistica')
  await logis.pagina.goto(`${BASE}/compras/servicios`, { waitUntil: 'networkidle' })
  await enFila(logis.pagina, OS.anulada).getByRole('button', { name: 'Anular', exact: true }).click()
  await ventana(logis.pagina).locator('textarea').fill('El proveedor no se presentó')
  await ventana(logis.pagina).getByRole('button', { name: 'Anular', exact: true }).click()
  await cerrada(logis.pagina)
  await logis.contexto.close()
  await registrar.click()
  r = await rechazoQueSeQueda(pagina)
  comprobar(r.abierta && r.motivo.includes(`${OS.anulada} está anulada: no se paga`) && (await pagosDe(os.anulada)).length === 0, `la orden que Logística anuló no se paga, y lo dice: «${r.motivo}»`)
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)
  comprobar((await hasta(() => pagina.locator(`[data-pagar-servicio="${OS.anulada}"]`).count(), (n) => n === 0)) === 0, 'al cerrarla, la pantalla ya no ofrece pagarla')

  // Cancelada en camino y vuelta a abrir, con la orden ya cerrada en otra pestaña: la nueva no se cierra sola.
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.vuelo)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await pagarOs(contexto, OS.vuelo, { monto: '400', cancela: 'si' })
  let contesto = false
  await pagina.route('**/tesoreria/pagos-de-servicio', async (ruta) => {
    if (ruta.request().method() !== 'POST' || !(ruta.request().postData() ?? '').includes('orden_servicio_id"')) return ruta.continue()
    const respuesta = await ruta.fetch()
    await new Promise((listo) => setTimeout(listo, 3000))
    await ruta.fulfill({ response: respuesta })
    contesto = true
  })
  await registrar.click()
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)
  await abrirPago(pagina, OS.vuelo)
  const abiertaAntes = !contesto && (await v.count()) === 1
  await hasta(async () => contesto, (x) => x)
  await pagina.waitForTimeout(2500)
  comprobar(abiertaAntes && (await v.count()) === 1, 'la ventana vuelta a abrir sigue ahí cuando llega el rechazo del primer envío')
  await pagina.unroute('**/tesoreria/pagos-de-servicio')
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)
  comprobar((await hasta(() => pagina.locator(`[data-pagar-servicio="${OS.vuelo}"]`).count(), (n) => n === 0)) === 0, 'y al cerrarla, la pantalla ya no ofrece esa orden')
  comprobar((await pagosDe(os.vuelo)).length === 1, 'con el pago de la otra pestaña y ninguno más')

  // La pestaña de otro despliegue: Next recargaría el documento entero al repintar, y el motivo se iba con él.
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await pagarOs(contexto, OS.version, { monto: '500', cancela: 'no' })
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.version)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await consulta(`update pagos_orden_servicio set anulado_en = now(), anulado_por = $2, motivo_anulacion = 'Era de otra orden' where orden_servicio_id = $1`, [os.version, de('tesoreria')])
  let cambiadas = 0
  await pagina.route('**/tesoreria/pagos-de-servicio', async (ruta) => {
    const pedido = ruta.request()
    const cuerpo = pedido.postData() ?? ''
    if (pedido.method() !== 'POST' || !cuerpo.includes('compilacion"')) return ruta.continue()
    cambiadas++
    return ruta.continue({ postData: cuerpo.replace(/(compilacion"\r\n\r\n)[^\r]*/, '$1otro-despliegue') })
  })
  await registrar.click()
  r = await rechazoQueSeQueda(pagina)
  comprobar(cambiadas === 1 && r.abierta && r.motivo.includes('ahora faltan S/ 1,180.00 para el proveedor. Copia lo escrito, vuelve a cargar la pantalla'), `desde otro despliegue no repinta y dice qué hacer: «${r.motivo}»`)
  comprobar((await monto.inputValue()) === '680.00' && (await pagosDe(os.version)).every((x) => x.anulado), 'con lo escrito todavía en la ventana y sin registrar nada')

  // Y si lo rechaza la base: corregido ahí a los S/ 880, la ventana lo daba «a cuenta» y la orden quedaba sin cerrar.
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.version)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await pagarOs(contexto, OS.version, { monto: '300', cancela: 'no' })
  await registrar.click()
  r = await rechazoQueSeQueda(pagina)
  comprobar(cambiadas === 2 && r.abierta && r.motivo.includes('le quedan S/ 880.00 por pagar. Copia lo escrito, vuelve a cargar la pantalla'), `el rechazo de la base desde otro despliegue también dice qué hacer: «${r.motivo}»`)

  // Lo mismo si lo que cambió es la detracción: lo del proveedor sigue igual, y la ventana proponía pagarlo «a cuenta».
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(pagina, OS.deposito)
  await v.locator('select[name="destino"]').selectOption('DETRACCION')
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  const deposita = await contexto.newPage()
  await deposita.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  await abrirPago(deposita, OS.deposito)
  await ventana(deposita).locator('select[name="destino"]').selectOption('DETRACCION')
  await terminarPago(deposita)
  await deposita.close()
  await registrar.click()
  r = await rechazoQueSeQueda(pagina)
  comprobar(cambiadas === 3 && r.abierta && r.motivo.includes('no se deposita más. Copia lo escrito, vuelve a cargar la pantalla') && (await pagosDe(os.deposito)).length === 1, `y con la detracción ya depositada en otra pestaña: «${r.motivo}»`)
  await contexto.close()
}
// Las pólizas: el SOAT cerrado con menos en otra pestaña, desde su fila y desde «Pagos y cobros».
{
  const { id: carro } = await una(
    `insert into activos (id, tipo, descripcion, marca, modelo, anio, placa, creado_por) values (gen_random_uuid(), 'VEHICULO', 'FURGÓN DE PRUEBA', 'HYUNDAI', 'H1', 2021, $1, $2) returning id`,
    [`R${SUFIJO.slice(0, 2)}-${SUFIJO.slice(2, 5)}`, de('administracion')],
  )
  const poliza = async (tipo, monto) => (await una(
    `insert into activo_polizas (id, activo_id, tipo, aseguradora, numero, vigente_desde, vigente_hasta, monto, moneda, registrada_por)
     values (gen_random_uuid(), $1, $2, 'PACÍFICO', $3, $4::date - 2, $4::date + 363, $5, 'PEN', $6) returning id`,
    [carro, tipo, `${tipo}-C-${SUFIJO}`, hoy, monto, de('administracion')],
  )).id
  const elSoat = await poliza('SOAT', 180)
  const elSeguro = await poliza('SEGURO', 900)
  const pagosDeLaPoliza = (id) => consulta(`select id, monto::float, cancela, anulado_en is not null as anulado from activo_pagos where poliza_id = $1 order by creado_en`, [id])
  const pago = async (id, concepto, monto, cancela) => (await una(
    `insert into activo_pagos (id, activo_id, poliza_id, concepto, fecha, monto, moneda, cancela, comprobante_ruta, comprobante_nombre, comprobante_mime, comprobante_tamano, registrado_por)
     values (gen_random_uuid(), $1, $2, $3, $4, $5, 'PEN', $6, 'prueba/' || gen_random_uuid(), 'voucher.pdf', 'application/pdf', 200, $7) returning id`,
    [carro, id, concepto, hoy, monto, cancela, de('tesoreria')],
  )).id
  const anular = (id) => consulta(`update activo_pagos set anulado_en = now(), anulado_por = $2, motivo_anulacion = 'Era de otro vehículo' where id = $1`, [id, de('tesoreria')])
  const { pagina, contexto } = await abrir('tesoreria')
  const v = ventana(pagina)
  const registrar = v.getByRole('button', { name: 'Registrar pago' })
  const general = pagina.locator('[data-pagos-del-activo] [data-registrar-pago-activo]').first()

  // Con S/ 100 pagados, las dos ventanas proponen los S/ 80 y la marca; mientras tanto se anulan y se cierra con S/ 90.
  for (const [donde, abrirla] of [
    ['su fila', async () => pagina.locator(`[data-registrar-pago-activo*="${elSoat}"]`).first().click()],
    ['«Pagos y cobros»', async () => {
      await general.click()
      await v.locator('select[name="destino"]').selectOption(`poliza:${elSoat}:SOAT`)
    }],
  ]) {
    const cuota = await pago(elSoat, 'SOAT', 100, false)
    await pagina.goto(`${BASE}/activos/${carro}`, { waitUntil: 'networkidle' })
    await abrirla()
    await v.waitFor()
    await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
    comprobar((await v.locator('input[name="monto"]').inputValue()) === '80' && (await v.locator('input[name="cancela"]').isChecked()), `desde ${donde} propone los S/ 80 que faltan`)
    await v.locator('input[type="file"]').setInputFiles(VOUCHER)
    await anular(cuota)
    const cerro = await pago(elSoat, 'SOAT', 90, true)
    await registrar.click()
    const r = await rechazoQueSeQueda(pagina)
    comprobar(r.abierta && r.motivo.includes('ya está pagado'), `desde ${donde}, el SOAT cerrado con menos no se paga y la ventana sigue abierta: «${r.motivo}»`)
    if (donde !== 'su fila') {
      comprobar((await v.locator('select[name="destino"]').inputValue()) === `poliza:${elSoat}:SOAT`, 'y sigue eligiendo el SOAT, no salta al seguro')
      await registrar.click()
      await pagina.waitForTimeout(2500)
      comprobar((await pagosDeLaPoliza(elSeguro)).length === 0, 'el segundo toque no lo registra en el seguro')
    }
    comprobar((await pagosDeLaPoliza(elSoat)).filter((x) => !x.anulado).length === 1, 'sin registrar nada')
    await v.getByRole('button', { name: 'Cancelar' }).click()
    await cerrada(pagina)
    comprobar((await hasta(() => pagina.locator(`[data-registrar-pago-activo*="${elSoat}"]`).count(), (n) => n === 0)) === 0, 'al cerrarla, la ficha dice que el SOAT ya está pagado y no lo ofrece')
    await anular(cerro)
  }

  // Si la pantalla se pone al día con el SOAT ya pagado, pide elegir otra vez en vez de tomar la primera de la lista.
  await pagina.goto(`${BASE}/activos/${carro}`, { waitUntil: 'networkidle' })
  await general.click()
  await v.locator('select[name="destino"]').selectOption(`poliza:${elSoat}:SOAT`)
  await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
  await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  await v.locator('input[name="monto"]').fill('60')
  await pago(elSoat, 'SOAT', 180, true)
  await pagina.evaluate(() => window.next.router.refresh())
  await hasta(() => v.locator('select[name="destino"]').inputValue(), (x) => x === '')
  comprobar((await v.locator('select[name="destino"]').inputValue()) === '' && limpio(await v.innerText()).includes('Lo que elegiste ya no está por pagar'), 'al ponerse al día, dice que lo elegido ya no está por pagar')
  await retratar(pagina, 'activo-ya-no-esta-1440')
  await registrar.click()
  await pagina.waitForTimeout(2000)
  comprobar((await pagosDeLaPoliza(elSeguro)).length === 0 && (await v.count()) === 1, 'y no registra los S/ 60 en el seguro')
  await contexto.close()
}
// Desde la lista «SOAT y seguro por pagar»: Administración renueva el SOAT con la ventana abierta, y su fila se va de la lista.
{
  const { id: carro } = await una(
    `insert into activos (id, tipo, descripcion, marca, modelo, anio, placa, creado_por) values (gen_random_uuid(), 'VEHICULO', 'CAMIÓN DE PRUEBA', 'HINO', '300', 2020, $1, $2) returning id`,
    [`L${SUFIJO.slice(0, 2)}-${SUFIJO.slice(2, 5)}`, de('administracion')],
  )
  const renovar = async (dias) => (await una(
    `insert into activo_polizas (id, activo_id, tipo, aseguradora, numero, vigente_desde, vigente_hasta, monto, moneda, registrada_por)
     values (gen_random_uuid(), $1, 'SOAT', 'LA POSITIVA', $2, $3::date - 1, $3::date + $4::int, 180, 'PEN', $5) returning id`,
    [carro, `SOAT-${dias}-${SUFIJO}`, hoy, dias, de('administracion')],
  )).id
  const aCuenta = async (poliza) => (await una(
    `insert into activo_pagos (id, activo_id, poliza_id, concepto, fecha, monto, moneda, comprobante_ruta, comprobante_nombre, comprobante_mime, comprobante_tamano, registrado_por)
     values (gen_random_uuid(), $1, $2, 'SOAT', $3, 100, 'PEN', 'prueba/' || gen_random_uuid(), 'voucher.pdf', 'application/pdf', 200, $4) returning id`,
    [carro, poliza, hoy, de('tesoreria')],
  )).id
  const vivos = async (poliza) => (await consulta(`select id from activo_pagos where poliza_id = $1 and anulado_en is null`, [poliza])).length
  const { pagina, contexto } = await abrir('tesoreria')
  const v = ventana(pagina)
  const enLaLista = (poliza) => pagina.locator(`[data-registrar-pago-activo*="${poliza}"]`)
  const abrirla = async (poliza) => {
    await pagina.goto(`${BASE}/activos`, { waitUntil: 'networkidle' })
    await enLaLista(poliza).first().click()
    await v.waitFor()
    await v.locator('select[name="caja_id"]').selectOption(cajaOtra)
    await v.locator('input[type="file"]').setInputFiles(VOUCHER)
  }
  const cerrarla = async (vieja, nueva) => {
    await v.getByRole('button', { name: 'Cancelar' }).click()
    await cerrada(pagina)
    await hasta(() => enLaLista(vieja).count(), (n) => n === 0)
    comprobar((await enLaLista(vieja).count()) === 0 && (await enLaLista(nueva).count()) === 1, 'al cerrarla, la lista ofrece el SOAT renovado y no el de antes')
  }

  // Lo rechaza la base: con S/ 180 en la ventana, otra persona pagó S/ 100 a cuenta.
  const primero = await renovar(100)
  await abrirla(primero)
  await aCuenta(primero)
  const segundo = await renovar(200)
  await v.getByRole('button', { name: 'Registrar pago' }).click()
  let r = await rechazoQueSeQueda(pagina)
  comprobar(r.abierta && r.motivo.includes('le quedan S/ 80.00 por pagar. Esa póliza ya no sale en esta lista') && (await vivos(primero)) === 1, `desde la lista, la ventana sigue abierta aunque el SOAT se renovó: «${r.motivo}»`)
  await retratar(pagina, 'activos-lista-renovado-1440')
  await cerrarla(primero, segundo)

  // Lo ve la acción: con la marca por los S/ 80 que faltaban, se anula lo pagado.
  const cuota = await aCuenta(segundo)
  await abrirla(segundo)
  comprobar((await v.locator('input[name="monto"]').inputValue()) === '80' && (await v.locator('input[name="cancela"]').isChecked()), 'propone los S/ 80 que faltan, con la marca')
  await consulta(`update activo_pagos set anulado_en = now(), anulado_por = $2, motivo_anulacion = 'Era de otro vehículo' where id = $1`, [cuota, de('tesoreria')])
  const tercero = await renovar(300)
  await v.getByRole('button', { name: 'Registrar pago' }).click()
  r = await rechazoQueSeQueda(pagina)
  comprobar(r.abierta && r.motivo.includes('ahora faltan S/ 180.00 de la prima. Esa póliza ya no sale en esta lista') && (await vivos(segundo)) === 0, `y si lo pagado se anuló, tampoco se cierra ni la da por pagada: «${r.motivo}»`)
  comprobar(r.motivo.endsWith('regístralo desde la ficha del activo.'), 'y manda a la ficha, no a la lista, que ahora ofrece la póliza renovada')
  await cerrarla(segundo, tercero)
  await contexto.close()
}

await navegador.close()
// La caja de la prueba no se queda ofreciéndose en las demás.
await consulta(`update cajas set activa = false where id = any($1)`, [[caja, cajaOtra]]).catch(() => {})
await base.end()
comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`)
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo en orden')
process.exit(fallas.length ? 1 : 0)
