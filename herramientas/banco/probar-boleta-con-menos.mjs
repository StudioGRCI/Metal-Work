/**
 * La OC con boleta dada por pagada con menos de su total (migración
 * 20270122100000, supervisión del 2026-12-23, informe 04).
 *
 * Tesorería paga S/ 100 a cuenta de una OC con boleta y después el resto
 * menos S/ 12 con «Sí, queda pagada» (un descuento del proveedor). Anular el de
 * S/ 100 dice que la OC vuelve a deber lo que falta, porque el «queda pagada»
 * contaba con él y deja de valer. Se anula: la OC vuelve a deberlo, la tarjeta
 * ofrece pagarla y el pago de lo que falta entra (antes, «ya está pagada»).
 * Una ventana de pago abierta antes de que otra pestaña anule un pago no la da
 * por pagada con «Sí, queda pagada»: dice que lo que falta cambió y hay que
 * volver a elegir. Lo mismo la ventana «Registrar devolución» con «Sí, queda
 * pagada con S/ X».
 *
 * Todo con la cuenta de Tesorería, en el monitor (1440) y lo que dice la fila
 * también en el teléfono (390). Siembra sus datos en la base del banco con un sufijo
 * nuevo. Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS,
 * BANCO_BASE, BANCO_ARCHIVOS y el correo de cada cuenta si no es
 * `<puesto>.local@metalwork.test`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'
import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ARCHIVOS = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
const cuenta = (puesto) => process.env[puesto.toUpperCase()] ?? `${puesto}.local@metalwork.test`
const CUENTAS = Object.fromEntries(['logistica', 'tesoreria', 'gerencia', 'requerimientos', 'almacen'].map((p) => [p, cuenta(p)]))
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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const fallas = []
function comprobar(cond, texto) {
  if (cond) console.log(`  ok · ${texto}`)
  else {
    console.log(`  ✘ ${texto}`)
    fallas.push(texto)
  }
}
async function hasta(leer, cumple, ms = 15000) {
  const fin = Date.now() + ms
  let v = await leer()
  while (!cumple(v) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 250))
    v = await leer()
  }
  return v
}

const ids = Object.fromEntries((await consulta(`select correo, id from usuarios where correo = any($1)`, [Object.values(CUENTAS)])).map((f) => [f.correo, f.id]))
for (const [p, c] of Object.entries(CUENTAS)) if (!ids[c]) throw new Error(`Falta la cuenta de ${p} (${c}) en la base del banco.`)

/** Lo que hace la sesión de esa cuenta: los disparadores y las funciones leen el usuario de aquí. */
async function como(puesto) {
  const sub = puesto ? ids[CUENTAS[puesto]] : ''
  await consulta(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false),
                         set_config('request.jwt.claims', $2, false)`, [sub, puesto ? JSON.stringify({ sub, role: 'authenticated' }) : ''])
}
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
)
/** Un PDF subido por esa cuenta, en el disco del banco y en storage.objects, como lo deja Storage. */
async function subir(bucket, ruta, puesto) {
  const destino = join(ARCHIVOS, bucket, ruta)
  mkdirSync(dirname(destino), { recursive: true })
  writeFileSync(destino, PDF)
  await consulta(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ($1, $2, $3::uuid, $3::text, jsonb_build_object('mimetype', 'application/pdf', 'size', $4::bigint)) on conflict do nothing`,
    [bucket, ruta, ids[CUENTAS[puesto]], PDF.length],
  )
  return ruta
}

// ---------------------------------------------------------------- siembra
const SUFIJO = String(100000 + (Date.now() % 900000))
const PROVEEDOR = `PROVEEDOR CON MENOS ${SUFIJO}`
const CAJA = `Banco con menos ${SUFIJO}`
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())

let ruc
while (!ruc) {
  const prefijo = `20${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
  ;[ruc] = await consulta(
    `select n from (select $1 || d as n from generate_series(0, 9) d) x
      where public.ruc_es_valido(n) and not exists (select 1 from proveedores p where p.numero_documento = n) limit 1`,
    [prefijo],
  )
}
const [{ id: proveedor }] = await consulta(
  `insert into proveedores (numero_documento, razon_social, direccion, telefono) values ($1, $2, 'Av. Argentina 595, Lima', '999 595 595') returning id`,
  [ruc.n, PROVEEDOR],
)
const [{ id: caja }] = await consulta(
  `insert into cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
   values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 10000, $2::date - 30, $3) returning id`,
  [CAJA, hoy, ids[CUENTAS.tesoreria]],
)
const [{ id: area }] = await consulta(`select id from areas where codigo = 'MTZ'`)
const [{ id: und }] = await consulta(`select id from unidades_medida where codigo = 'UND'`)
const [{ id: cat }] = await consulta(`select id from categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)
const [{ id: material }] = await consulta(
  `insert into materiales (codigo, descripcion, categoria_id, unidad_medida_id) values ($1, $2, $3, $4) returning id`,
  [`CONMENOS-${SUFIJO}`, `Plancha LAF 3 mm 4x8 (${SUFIJO})`, cat, und],
)
const [{ id: rq }] = await consulta(`select gen_random_uuid() as id`)
await como('requerimientos')
await consulta(
  `select public.emitir_requerimiento($1, $2, 'PLA_SR_O4_1_26/21', $3, null,
     jsonb_build_array(jsonb_build_object('descripcion', 'Insumo 1', 'cantidad', 3, 'unidad_medida_id', $4::text, 'categoria_id', $5::text)))`,
  [rq, area, `Prueba de la boleta con menos ${SUFIJO}`, und, cat],
)
await como('almacen')
await consulta(`select public.rq_marcar_sin_stock($1, 'No hay nada de esto')`, [rq])
await como('logistica')
const [{ id: oc }] = await consulta(
  `select public.emitir_compra_del_requerimiento(gen_random_uuid(), $1, array[1]::smallint[], $2, null,
     jsonb_build_array(jsonb_build_object('material_id', $3::text, 'cantidad', 3, 'precio', 64)), null, 'CONTADO', 0, 'PEN', false) as id`,
  [rq, proveedor, material],
)
const [{ id: boleta }] = await consulta(`select gen_random_uuid() as id`)
await subir('documentos-compras', `compra/${oc}/${boleta}.pdf`, 'logistica')
await consulta(
  `insert into documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento)
   values ($1, $2, 'COMPROBANTE', 'boleta.pdf', $3, 'application/pdf', $4, $5, $6)`,
  [boleta, oc, `compra/${oc}/${boleta}.pdf`, PDF.length, ids[CUENTAS.logistica], `B001-${SUFIJO}`],
)
await como('gerencia')
await consulta(`select public.aprobar_compra($1)`, [oc])
const [{ total }] = await consulta(`select public.total_orden_compra($1)::float as total`, [oc])
const resto = Math.round((total - 100 - 12) * 100) / 100

/** Con la sesión puesta y el rol de la gente, como la pantalla (sin él, la base no mira la política). */
async function conElRol(sql, valores) {
  await consulta('begin')
  try {
    await consulta('set local role authenticated')
    const filas = await consulta(sql, valores)
    await consulta('commit')
    return filas
  } catch (e) {
    await consulta('rollback')
    throw e
  }
}

// Tesorería: S/ 100 a cuenta y el resto menos S/ 12 con «Sí, queda pagada».
await como('tesoreria')
async function pagar(monto, cancela) {
  const [{ id }] = await consulta(`select gen_random_uuid() as id`)
  const ruta = await subir('pagos-compras', `${oc}/${id}.pdf`, 'tesoreria')
  await conElRol(`select public.registrar_pago_compra($1, $2, $3::date, $4, $5, null, null, $6, $7, null)`, [id, oc, hoy, monto, cancela, ruta, caja])
  return id
}
const aCuenta = await pagar(100, false)
const conMenos = await pagar(resto, true)
// La situación de pago se lee con la sesión de Tesorería, como la pantalla.
const [{ numero }] = await consulta(`select public.nombre_de_oc(numero, referencia) as numero from ordenes_compra_materiales where id = $1`, [oc])
console.log(`Sembrado ${SUFIJO}: ${numero} con boleta de S/ ${total}, pagada con S/ 100 y S/ ${resto} («Sí, queda pagada»)`)

const situacion = async () => (await consulta(`select cancelada, saldo::float as saldo, pagos_vigentes from public.situacion_de_pago_de_compra($1)`, [oc]))[0]
comprobar((await situacion()).cancelada, 'la OC queda pagada con S/ 12 por debajo de su total')

// ---------------------------------------------------------------- navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
async function entrar(viewport) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', CUENTAS.tesoreria)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error('No se pudo entrar con la cuenta de Tesorería')
  await pagina.waitForLoadState('networkidle')
  return { pagina, contexto }
}
/** Espera a que la ventana se cierre (salió bien) o muestre su error. */
async function esperarVentana(pagina) {
  const v = pagina.locator('[role="dialog"]')
  await Promise.race([
    v.waitFor({ state: 'hidden', timeout: 30000 }),
    v.locator('[role="alert"]').waitFor({ timeout: 30000 }),
  ]).catch(() => {})
  const error = limpio(await v.locator('[role="alert"]').textContent({ timeout: 500 }).catch(() => ''))
  await pagina.waitForLoadState('networkidle')
  return error
}
/** Abre «Anular el pago» de ese pago y dice que no salió. */
async function abrirAnular(pagina, pago) {
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const boton = pagina.locator(`[data-anular-pago-compra="${pago}"]`)
  const plegada = pagina.locator('details', { has: boton })
  if ((await plegada.count()) > 0 && !(await plegada.first().evaluate((d) => d.open))) await plegada.first().locator('summary').first().click()
  await boton.scrollIntoViewIfNeeded()
  await boton.click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  const noSalio = v.locator('input[name="que_paso"][value="no_salio"]')
  if ((await noSalio.count()) > 0) await noSalio.check()
  return v
}
const debe = Math.round((total - resto) * 100) / 100
const enSoles = debe.toFixed(2)
/** Lo que la ventana del pago de S/ 100 dice que va a pasar. */
async function loQueDice(v) {
  const texto = limpio(await v.innerText())
  comprobar(texto.includes(`La OC vuelve a deber S/ ${enSoles}`) && texto.includes(`del pago de S/ ${resto.toFixed(2)} contaba con este de S/ 100.00`)
            && texto.includes('deja de valer') && texto.includes('di otra vez si queda pagada'),
    `la ventana dice que la OC vuelve a deber S/ ${enSoles} y que la marca deja de valer: «${texto.slice(0, 400)}»`)
}

// 1. En el teléfono: «Anular» del pago de S/ 100 dice lo que va a pasar.
{
  const { pagina, contexto } = await entrar({ width: 390, height: 844 })
  const v = await abrirAnular(pagina, aCuenta)
  await loQueDice(v)
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-con-menos-390.png'), fullPage: false })
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(ancho <= 0, `la pantalla no se ensancha en el teléfono (${ancho} px de más)`)
  await contexto.close()
}

// 2. En el monitor: lo mismo, y se anula. La OC vuelve a deber lo que falta y se le puede pagar.
{
  const { pagina, contexto } = await entrar({ width: 1440, height: 900 })
  const v = await abrirAnular(pagina, aCuenta)
  await loQueDice(v)
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-con-menos-1440.png'), fullPage: false })
  await v.locator('textarea[name="motivo"]').fill('El voucher era de otra compra')
  await v.getByRole('button', { name: 'Anular' }).click()
  const error = await esperarVentana(pagina)
  comprobar(!error, `se anula el de S/ 100${error ? ` (dijo «${error}»)` : ''}`)
  const tras = await hasta(situacion, (s) => !s.cancelada)
  comprobar(!tras.cancelada && tras.saldo === debe && tras.pagos_vigentes === 1,
    `la OC vuelve a deber lo que falta (S/ ${tras.saldo} de S/ ${debe}), con un pago vigente (${tras.pagos_vigentes})`)
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`article#compra-${oc} [data-pagar-compra]`).count()) === 1, 'la tarjeta vuelve a ofrecer pagarla')
  await pagina.locator(`article#compra-${oc}`).scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-con-menos-1440-despues.png'), fullPage: false })
  await contexto.close()
}

// 3. La ventana de pago abierta antes de que otra pestaña anule un pago: con «Sí, queda pagada» propuesto,
//    no da la OC por pagada perdonando lo anulado (auditoría del 2026-12-23).
{
  const { pagina, contexto } = await entrar({ width: 1440, height: 900 })
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  await pagina.locator(`article#compra-${oc} [data-pagar-compra]`).click()
  const v = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
  await v.waitFor()
  comprobar(limpio(await v.innerText()).includes(`Falta pagar S/ ${enSoles}`), `la ventana de pago dice que faltan S/ ${enSoles}`)
  // Otra pestaña anula el de S/ 80: ahora falta todo.
  await conElRol(`select public.anular_pago_compra($1, 'El voucher era de otra compra')`, [conMenos])
  const voucher = join(ARCHIVOS, `voucher-${SUFIJO}.pdf`)
  writeFileSync(voucher, PDF)
  await v.locator('input[name="operacion"]').fill(`OP-${SUFIJO}`)
  const opcion = await v.locator('select[name="caja_id"] option', { hasText: CAJA }).first().getAttribute('value')
  if (opcion) await v.locator('select[name="caja_id"]').selectOption(opcion)
  await v.locator('input[type="file"][name="archivo"]').setInputFiles(voucher)
  await v.locator('button[type="submit"]').last().click()
  const aviso = limpio(await v.locator('[role="alert"]').first().textContent({ timeout: 20000 }).catch(() => ''))
  const ahora = await situacion()
  comprobar(aviso.includes('Lo que falta cambió mientras tenías esta ventana abierta') && aviso.includes(`S/ ${total.toFixed(2)}`)
            && !ahora.cancelada && ahora.pagos_vigentes === 0,
    `con lo que falta cambiado, el pago con «Sí» no entra y lo dice: «${aviso}» (pagos vigentes ${ahora.pagos_vigentes})`)
  // La ventana se pone al día sin cerrarse: dice lo que falta ahora.
  const alDia = await v.getByText(`Falta pagar S/ ${total.toFixed(2)}`).first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false)
  comprobar(alDia, `y la ventana se pone al día sin cerrarse: falta pagar S/ ${total.toFixed(2)}`)
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-con-menos-1440-cambio.png'), fullPage: false })
  // El «Sí» que venía ya no vale: se vuelve a elegir, y otro toque sin elegir no envía nada.
  comprobar((await v.locator('select[name="cancela"]').inputValue()) === '', '«¿Cancela la OC?» queda en «Elige una»')
  await v.locator('button[type="submit"]').last().click()
  await pagina.waitForTimeout(2500)
  comprobar((await situacion()).pagos_vigentes === 0, 'y otro toque sin elegir no registra nada')
  await contexto.close()
}

// 4. Se le paga lo que falta, en dos pagos: la base ya no dice «ya está pagada».
const [pagoDe100, pagoDe92] = [await pagar(100, false), await pagar(Math.round((total - 100) * 100) / 100, false)]
{
  const final = await situacion()
  comprobar(final.cancelada && final.saldo <= 0 && pagoDe100 && pagoDe92, 'se le paga lo que falta y queda pagada')
}

// 5. La ventana «Registrar devolución» abierta antes de que otra pestaña anule un pago: «Sí, queda pagada con
//    S/ X» no la da por pagada con menos de X.
{
  const { pagina, contexto } = await entrar({ width: 1440, height: 900 })
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const boton = pagina.locator(`[data-registrar-devolucion="${numero}"]`).first()
  const plegada = pagina.locator('details', { has: boton })
  if ((await plegada.count()) > 0 && !(await plegada.first().evaluate((d) => d.open))) await plegada.first().locator('summary').first().click()
  await boton.scrollIntoViewIfNeeded()
  await boton.click()
  const v = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
  await v.waitFor()
  await v.locator('input[name="monto"]').fill('20')
  const deja = v.locator('select[name="deja"]')
  await deja.waitFor()
  await deja.selectOption('si')
  const opcion = await v.locator('select[name="caja_id"] option', { hasText: CAJA }).first().getAttribute('value')
  if (opcion) await v.locator('select[name="caja_id"]').selectOption(opcion)
  const constancia = join(ARCHIVOS, `devolucion-${SUFIJO}.pdf`)
  writeFileSync(constancia, PDF)
  await v.locator('input[type="file"][name="archivo"]').setInputFiles(constancia)
  // Otra pestaña anula el de S/ 100: quedarían S/ 72, no S/ 172.
  await conElRol(`select public.anular_pago_compra($1, 'El voucher era de otra compra')`, [pagoDe100])
  await v.locator('button[type="submit"]').last().click()
  const aviso = limpio(await v.locator('[role="alert"]').first().textContent({ timeout: 20000 }).catch(() => ''))
  const [{ n }] = await consulta(`select count(*)::int as n from devoluciones_orden_compra where orden_compra_id = $1`, [oc])
  comprobar(aviso.startsWith('Lo que queda pagado cambió') && aviso.includes('S/ 72.00') && n === 0,
    `con lo pagado cambiado, la devolución con «Sí» no entra y lo dice: «${aviso}» (devoluciones ${n})`)
  comprobar((await deja.inputValue()) === '', 'y «¿queda pagada?» vuelve a «Elige una»')
  // La ventana no se va con la tarjeta: sigue abierta con lo escrito y el aviso (auditoría del 2026-12-23).
  await pagina.waitForTimeout(3000)
  const sigue = (await v.isVisible()) && (await v.locator('input[name="monto"]').inputValue()) === '20'
                && limpio(await v.locator('[role="alert"]').first().textContent().catch(() => '')).startsWith('Lo que queda pagado cambió')
  comprobar(sigue, 'a los 3 s la ventana sigue abierta, con el monto y el aviso')
  comprobar(await v.locator('select[name="deja"] option[value="si"]').isDisabled(), 'y ya no ofrece el «Sí» con el importe de antes')
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-con-menos-1440-devolucion.png'), fullPage: false })
  // Con «No» entra: la OC queda debiendo el resto.
  await deja.selectOption('no')
  // Con lo pagado cambiado no dice un importe de antes («queda debiendo S/ 20.00» cuando eran 120).
  const enVivo = limpio(await v.locator('p[role="status"]').first().textContent().catch(() => ''))
  comprobar(!/S\/\s?\d/.test(enVivo), `con «No» no muestra lo que quedaría con los importes de antes («${enVivo}»)`)
  await v.locator('button[type="submit"]').last().click()
  // El aviso de antes sigue a la vista hasta que contesta: se espera a que la ventana se cierre o cambie de aviso.
  await pagina.waitForFunction(() => {
    const ventana = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])')].pop()
    const aviso = ventana?.querySelector('[role="alert"]')?.textContent ?? ''
    return !ventana || (aviso !== '' && !aviso.startsWith('Lo que queda pagado'))
  }, null, { timeout: 30000 }).catch(() => {})
  const error = (await v.isVisible()) ? limpio(await v.locator('[role="alert"]').first().textContent().catch(() => '')) : ''
  const [d] = await consulta(`select count(*)::int as n, bool_or(deja_pagada) as deja from devoluciones_orden_compra where orden_compra_id = $1 and anulado_en is null`, [oc])
  comprobar(!error && d.n === 1 && !d.deja, `con «No» la devolución entra sin darla por pagada${error ? ` (dijo «${error}»)` : ''}`)
  await contexto.close()
}

await navegador.close()
await base.end()
comprobar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`)
console.log(fallas.length ? `\n${fallas.length} fallan.` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
