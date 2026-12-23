/**
 * La OC con boleta dada por pagada con menos de su total (migración
 * 20270116100000, supervisión del 2026-12-23, informe 04).
 *
 * Tesorería paga S/ 100 a cuenta de una OC con boleta y después el resto
 * menos S/ 12 con «Sí, queda pagada» (un descuento del proveedor). El pago de
 * S/ 100 ya no ofrece «Anular»: dice que antes se anula el que dio la OC por
 * pagada contando con él (la base lo rechaza igual: check 421). Se anula el que
 * la dio por pagada: la OC vuelve a deber lo que falta y el de S/ 100 vuelve a
 * ofrecer «Anular». Se anula después el de S/ 100: la OC vuelve a pedir su pago
 * entero.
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

// Tesorería: S/ 100 a cuenta y el resto menos S/ 12 con «Sí, queda pagada».
await como('tesoreria')
async function pagar(monto, cancela) {
  const [{ id }] = await consulta(`select gen_random_uuid() as id`)
  const ruta = await subir('pagos-compras', `${oc}/${id}.pdf`, 'tesoreria')
  await consulta(`select public.registrar_pago_compra($1, $2, $3::date, $4, $5, null, null, $6, $7, null)`, [id, oc, hoy, monto, cancela, ruta, caja])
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
/** Abre «Anular el pago» de ese pago, dice que no salió y lo envía. */
async function anular(pagina, pago, motivo) {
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
  await v.locator('textarea[name="motivo"]').fill(motivo)
  await v.getByRole('button', { name: 'Anular' }).click()
  return esperarVentana(pagina)
}

/** La fila del pago de S/ 100: sin «Anular» y con lo que hay que anular antes. */
async function filaBloqueada(pagina) {
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const motivo = pagina.locator(`[data-anular-antes="${conMenos}"]`)
  const plegada = pagina.locator('details', { has: motivo })
  if ((await plegada.count()) > 0 && !(await plegada.first().evaluate((d) => d.open))) await plegada.first().locator('summary').first().click()
  const texto = limpio(await motivo.first().innerText().catch(() => ''))
  const boton = await pagina.locator(`[data-anular-pago-compra="${aCuenta}"]`).count()
  // El aviso lleva a la fila del pago que se anula antes.
  const href = await motivo.first().locator('a').getAttribute('href').catch(() => null)
  const destino = await pagina.locator(`li#pago-compra-${conMenos} [data-anular-pago-compra="${conMenos}"]`).count()
  comprobar(href === `#pago-compra-${conMenos}` && destino === 1, `el aviso enlaza la fila del pago que se anula antes (${href})`)
  return { texto, boton }
}
const esperado = `Para anularlo, anula antes el pago del`

// 1. En el teléfono: el pago de S/ 100 no ofrece «Anular» y dice qué anular antes.
{
  const { pagina, contexto } = await entrar({ width: 390, height: 844 })
  const { texto, boton } = await filaBloqueada(pagina)
  comprobar(boton === 0 && texto.startsWith(esperado) && texto.includes(String(resto)),
    `en el teléfono, el pago de S/ 100 no ofrece «Anular» y dice qué anular antes: «${texto}»`)
  await pagina.locator(`[data-anular-antes="${conMenos}"]`).first().scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-con-menos-390.png'), fullPage: false })
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(ancho <= 0, `la pantalla no se ensancha en el teléfono (${ancho} px de más)`)
  await contexto.close()
}

// 2. En el monitor: lo mismo; se anula el que la dio por pagada y después el de S/ 100.
{
  const { pagina, contexto } = await entrar({ width: 1440, height: 900 })
  const { texto, boton } = await filaBloqueada(pagina)
  comprobar(boton === 0 && texto.startsWith(esperado), `en el monitor, lo mismo: «${texto}»`)
  await pagina.locator(`[data-anular-antes="${conMenos}"]`).first().scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-con-menos-1440.png'), fullPage: false })

  const errorMarca = await anular(pagina, conMenos, 'Se registró contando un voucher de otra compra')
  comprobar(!errorMarca, `se anula primero el que la dio por pagada${errorMarca ? ` (dijo «${errorMarca}»)` : ''}`)
  const tras = await hasta(situacion, (s) => !s.cancelada)
  comprobar(!tras.cancelada && tras.saldo === Math.round((total - 100) * 100) / 100 && tras.pagos_vigentes === 1,
    `la OC vuelve a deber lo que falta (S/ ${tras.saldo})`)
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`article#compra-${oc} [data-pagar-compra]`).count()) === 1, 'la tarjeta vuelve a ofrecer pagarla')
  comprobar((await pagina.locator(`[data-anular-pago-compra="${aCuenta}"]`).count()) === 1
            && (await pagina.locator(`[data-anular-antes="${conMenos}"]`).count()) === 0, 'y el de S/ 100 vuelve a ofrecer «Anular»')

  const errorCuenta = await anular(pagina, aCuenta, 'El voucher era de otra compra')
  comprobar(!errorCuenta, `después se anula el de S/ 100${errorCuenta ? ` (dijo «${errorCuenta}»)` : ''}`)
  const final = await hasta(situacion, (s) => s.pagos_vigentes === 0)
  comprobar(final.pagos_vigentes === 0 && !final.cancelada && final.saldo === total, `y la OC vuelve a deberse entera (S/ ${final.saldo})`)
  await contexto.close()
}

await navegador.close()
await base.end()
comprobar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`)
console.log(fallas.length ? `\n${fallas.length} fallan.` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
