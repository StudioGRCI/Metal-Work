/**
 * Clic real sobre «Es este que ya anoté» y sobre lo que ahora sale solo de la
 * caja (migraciones 20270104200000 y 20270104300000; StudioGRCI, 2026-12-23,
 * punto 04), con la cuenta de cada puesto y mirando la base después de cada clic:
 *
 *   1. Tesorería cobra una factura cuyo depósito ya había escrito a mano, con el
 *      día cerrado: sin contestar no sale; dice que es ese y la caja no suma
 *      otro ingreso ni se toca el cierre. En Caja diaria la fila dice de qué
 *      cobro es, lleva a él y ya no se anula suelta.
 *   2. Un solo egreso de S/ 500 paga el alquiler (S/ 300) y la luz (S/ 200) del
 *      mes: el primero dice que es parte de él y el segundo es justo lo que
 *      queda. Anulado el alquiler, su parte se suelta y el egreso sigue.
 *   3. «No, es otro pago» deja su propio egreso, y si cambia el importe se
 *      vuelve a preguntar.
 *   4. El SOAT de una camioneta es el egreso que ya anotó; anulado el pago, el
 *      egreso queda libre y se puede anular en Caja diaria.
 *   5. Con la ventana abierta, otra pestaña lo toma primero: la base no lo deja
 *      tomar dos veces y la ventana dice de qué documento es ya. Y si con la
 *      ventana abierta se anota uno igual, no se suma callado: lo pregunta.
 *      Si después de contestar cambia el día y ya no calza, pide contestar otra vez.
 *   6. Gerencia lo ve sin botones; Contabilidad ve el gasto sin la cuenta.
 *   7. En el teléfono (390 px) nada se sale de costado.
 *
 * Siembra sus datos en la base del banco con un sufijo nuevo. Variables:
 * BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE y el correo de
 * cada cuenta si no es `<puesto>.local@metalwork.test`.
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
const cuenta = (puesto) => process.env[puesto.toUpperCase()] ?? `${puesto}.local@metalwork.test`
const CUENTAS = Object.fromEntries(['tesoreria', 'contabilidad', 'gerencia', 'administracion'].map((p) => [p, cuenta(p)]))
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
const VOUCHER = join(CAPTURAS, 'voucher-anotado.pdf')
writeFileSync(
  VOUCHER,
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
)

// ---------------------------------------------------------------- siembra
const SUFIJO = String(100000 + (Date.now() % 900000))
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
const menos = (dias) => new Date(Date.parse(hoy) - dias * 86400000).toISOString().slice(0, 10)
const corta = (dia) => dia.split('-').reverse().join('/')
const ids = Object.fromEntries((await consulta(`select correo, id from usuarios where correo = any($1)`, [Object.values(CUENTAS)])).map((f) => [f.correo, f.id]))
for (const [p, c] of Object.entries(CUENTAS)) if (!ids[c]) throw new Error(`Falta la cuenta de ${p} (${c}) en la base del banco.`)
const de = (puesto) => ids[CUENTAS[puesto]]

const BANCO = `Banco de siempre ${SUFIJO}`
const { id: caja } = await una(
  `insert into cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
   values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 50000, $2::date - 60, $3) returning id`,
  [BANCO, hoy, de('tesoreria')],
)
const anotar = async (tipo, monto, dias, descripcion, codigo = null) =>
  (await una(`insert into movimientos_caja (caja_id, fecha, tipo, monto, descripcion, registrado_por, codigo_interno) values ($1, $2::date - $3::int, $4, $5, $6, $7, $8) returning id`, [
    caja, hoy, dias, tipo, monto, descripcion, de('tesoreria'), codigo,
  ])).id
const DEPOSITO = `Depósito del cliente ${SUFIJO}`
const JUNTOS = `Transferencia por alquiler y luz ${SUFIJO}`
const deposito = await anotar('INGRESO', 1000, 4, DEPOSITO)
const { codigo: CODIGO } = await una(`select codigo_interno as codigo from ordenes_trabajo where codigo_interno is not null and estado <> 'ANULADA' order by numero limit 1`)
const juntos = await anotar('EGRESO', 500, 0, JUNTOS, CODIGO)
/** Lo que ese egreso anotado a mano suma todavía al costeo de su código. */
const enElCosteo = async (id) => (await una(`select coalesce(sum(monto), 0)::float as n from codigo_interno_lineas_caja($1) where referencia_id = $2`, [CODIGO, id])).n
const agua = await anotar('EGRESO', 80, 0, `Recibo del agua ${SUFIJO}`)
const delSoat = await anotar('EGRESO', 180, 1, `SOAT de la camioneta ${SUFIJO}`)
const cotizacion = await una(`select id, numero, cliente_id from cotizaciones_pdf where estado = 'APROBADA' order by numero limit 1`)
const { cliente } = await una(`select razon_social as cliente from clientes where id = $1`, [cotizacion.cliente_id])
const FACTURA = `E001-8${SUFIJO}`
const { id: factura } = await una(`select gen_random_uuid() as id`)
const PLACA = `T${SUFIJO.slice(0, 2)}-${SUFIJO.slice(2, 5)}`
await base.query('begin')
await base.query('set local session_replication_role = replica')
await consulta(
  `insert into facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente_id, cliente, numero, fecha_emision, fecha_vencimiento,
                               moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por)
   values ($1, 'PLANTA', $2, $3, $4, $5, $6, $7::date - 10, $7::date, 'PEN', 1000, $8, 'factura.pdf', 200, $9)`,
  [factura, cotizacion.id, cotizacion.numero, cotizacion.cliente_id, cliente, FACTURA, hoy, `${factura}/factura.pdf`, de('contabilidad')],
)
const { id: activo } = await una(
  `insert into activos (id, tipo, descripcion, marca, modelo, anio, placa, creado_por) values (gen_random_uuid(), 'VEHICULO', 'CAMIONETA DE PRUEBA', 'TOYOTA', 'HILUX', 2022, $1, $2) returning id`,
  [PLACA, de('administracion')],
)
const { id: soat } = await una(
  `insert into activo_polizas (id, activo_id, tipo, aseguradora, numero, vigente_desde, vigente_hasta, monto, moneda, registrada_por)
   values (gen_random_uuid(), $1, 'SOAT', 'RIMAC', $2, $3::date - 5, $3::date + 360, 180, 'PEN', $4) returning id`,
  [activo, `SOAT-${SUFIJO}`, hoy, de('administracion')],
)
// Cerrada hasta hace dos días, con los saldos que pide su tabla, como lo dejaría `cerrar_dia_caja`.
await consulta(
  `insert into cierres_caja (caja_id, fecha, saldo_inicial, ingresos, egresos, saldo_final, saldo_banco, cerrado_por)
   values ($1, $2::date - 4, 50000, 1000, 0, 51000, 51000, $3), ($1, $2::date - 2, 51000, 0, 0, 51000, 51000, $3)`,
  [caja, hoy, de('tesoreria')],
)
await base.query('commit')
console.log(`Sembrado ${SUFIJO}: ${BANCO}, factura ${FACTURA}, SOAT de ${PLACA}`)

/** Lo que de verdad movió la cuenta: tiene que ser lo mismo antes y después de decir «es este». */
const enLaCuenta = () => una(`select count(*)::int as cuantos, coalesce(sum(case tipo when 'INGRESO' then monto else -monto end), 0)::float as neto from movimientos_caja where caja_id = $1 and anulado_en is null`, [caja])
const tomados = (movimiento) => consulta(`select origen, origen_id, monto::float, detalle, anulado_en is not null as anulado from caja_movimientos_reconocidos where movimiento_id = $1 order by creado_en`, [movimiento])
const gastoDe = (descripcion) => una(`select id, monto::float, estado from gastos_generales_mes where descripcion = $1`, [descripcion])

// ---------------------------------------------------------------- navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const TELEFONO = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }
const sesiones = {}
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
const cerrada = (pagina) => ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
async function retratar(pagina, nombre, entera = false) {
  await pagina.waitForTimeout(350)
  await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: entera })
}
async function tresToques(boton) {
  await boton.evaluate((b) => { b.click(); b.click(); b.click() })
}
const opcion = (v, texto) => v.locator('label', { hasText: texto }).locator('input[type="radio"]')
const elegida = (v, movimiento) => v.locator(`input[name="ya_anotado"][value="${movimiento}"]`)
/** La tarjeta de la cuenta en Caja diaria, el día pedido. */
async function verCaja(pagina, dia) {
  await pagina.goto(`${BASE}/tesoreria/caja-diaria?fecha=${dia}`, { waitUntil: 'networkidle' })
  return pagina.locator(`#cuenta-${caja}`)
}
const filaDe = (tarjeta, texto) => tarjeta.locator('tr', { hasText: texto })
async function abrirGasto(pagina, { concepto, detalle, monto }) {
  await pagina.locator('[data-registrar-gasto-del-mes]').click()
  const v = ventana(pagina)
  await v.waitFor()
  await v.locator('#gm-concepto').selectOption(concepto)
  await v.locator('#gm-descripcion').fill(detalle)
  await v.locator('#gm-monto').fill(monto)
  await v.locator('select[name="caja_id"]').selectOption(caja)
  await v.locator('#gm-archivo').setInputFiles(VOUCHER)
  return v
}

try {
  // ============================================ 1. El cobro que ya estaba anotado, con el día cerrado
  const antesDelCobro = await enLaCuenta()
  {
    const { pagina, contexto } = await abrir('tesoreria')
    await pagina.goto(`${BASE}/tesoreria/por-cobrar`, { waitUntil: 'networkidle' })
    await pagina.locator(`article[data-factura="${FACTURA}"] [data-cobrar-factura]`).click()
    const v = ventana(pagina)
    await v.waitFor()
    await v.locator('input[name="fecha"]').fill(menos(4))
    await v.locator('select[name="cancela"]').selectOption('si')
    await v.locator('select[name="caja_id"]').selectOption(caja)
    await v.locator('input[type="file"]').setInputFiles(VOUCHER)
    await v.getByRole('button', { name: 'Registrar el cobro' }).click()
    await pagina.waitForTimeout(800)
    comprobar((await v.isVisible()) && !(await una(`select 1 from cobros_factura_venta where factura_id = $1`, [factura])), 'sin contestar si es el que ya anotó, no se envía')
    await elegida(v, deposito).check()
    const t = limpio(await v.innerText())
    comprobar(t.includes(`La caja no suma otro: el cobro es el ingreso que anotaste a mano el ${corta(menos(4))}.`) && !t.includes('La cuenta está cerrada hasta'), 'al elegirlo dice que la caja no suma otro, y el día cerrado deja de estorbar')
    await v.locator('[data-ya-anotado]').scrollIntoViewIfNeeded()
    await retratar(pagina, 'es-este-cobro-1440')
    await tresToques(v.getByRole('button', { name: 'Registrar el cobro' }))
    await cerrada(pagina)
    const cobros = await consulta(`select id from cobros_factura_venta where factura_id = $1 and anulado_en is null`, [factura])
    const suyo = await tomados(deposito)
    const ahora = await enLaCuenta()
    comprobar(cobros.length === 1 && suyo.length === 1 && suyo[0].origen === 'COBRO_FACTURA_VENTA' && suyo[0].origen_id === cobros[0].id && suyo[0].monto === 1000, `tres toques, un cobro, y es el depósito anotado («${suyo[0]?.detalle}»)`)
    comprobar(ahora.cuantos === antesDelCobro.cuantos && ahora.neto === antesDelCobro.neto, `la caja no se movió (${antesDelCobro.neto} → ${ahora.neto})`)
    comprobar((await una(`select count(*)::int as n from cierres_caja where caja_id = $1 and anulado_en is null`, [caja])).n === 2, 'y los dos cierres siguen cerrados')
    const dicho = limpio(await pagina.locator('main').innerText())
    comprobar(dicho.includes(`Ya estaba anotado a mano en ${BANCO}`) || limpio(await pagina.locator('body').innerText()).includes('la caja no suma otro'), 'el aviso lo dice')

    const tarjeta = await verCaja(pagina, menos(4))
    const fila = filaDe(tarjeta, DEPOSITO)
    const textoFila = limpio(await fila.innerText())
    comprobar(textoFila.includes(`Es «${suyo[0].detalle}»`) && textoFila.includes('Está en: Cuentas por cobrar') && !textoFila.includes('Para anularlo'), `en Caja diaria, con el día cerrado, la fila dice de qué cobro es: «${textoFila}»`)
    await contexto.close()
  }

  // ============================================ 2. Un egreso para dos gastos del mes
  const ALQUILER = `Alquiler del local ${SUFIJO}`
  const LUZ = `Luz del local ${SUFIJO}`
  {
    const { pagina, contexto } = await abrir('tesoreria')
    await pagina.goto(`${BASE}/costos/gastos-generales`, { waitUntil: 'networkidle' })
    const antes = await enLaCuenta()
    let v = await abrirGasto(pagina, { concepto: 'OTRO_LOCAL', detalle: ALQUILER, monto: '300' })
    const pliegue = v.locator('[data-parte-de-lo-anotado]')
    comprobar((await v.locator('[data-ya-anotado] input[type="radio"]').count()) === 0 && (await pliegue.locator('summary').count()) === 1, 'S/ 300 no es igual a ninguno: solo ofrece, plegado, el egreso más grande de hoy')
    comprobar(limpio(await v.locator('[data-ya-anotado] [role="status"]').textContent()) === 'Hay un egreso más grande que ya anotaste ese día: debajo puedes decir si este pago es parte de él.', 'y al lector se lo dice')
    await pliegue.locator('summary').click()
    await elegida(v, juntos).check()
    comprobar(limpio(await v.innerText()).includes(`La caja no suma otro: el pago es parte del egreso que anotaste a mano el ${corta(hoy)}.`), 'al elegirlo dice que es parte de él')
    comprobar((await enElCosteo(juntos)) === 500 && limpio(await v.innerText()).includes(`En el costeo deja de contar en ${CODIGO}, el que anotaste: se reparte entre las unidades por sus horas.`), 'y que en el costeo deja de contar en el código que se le puso')
    await pliegue.scrollIntoViewIfNeeded()
    await retratar(pagina, 'es-parte-gasto-1440')
    await tresToques(v.getByRole('button', { name: 'Registrar gasto' }))
    await cerrada(pagina)
    v = await abrirGasto(pagina, { concepto: 'ELECTRICIDAD', detalle: LUZ, monto: '200' })
    // Abierta enseguida, la pantalla todavía se está poniendo al día con el gasto anterior.
    await v.locator('[data-ya-anotado]').getByText('quedan').first().waitFor({ timeout: 10000 }).catch(() => {})
    const ya = limpio(await v.locator('[data-ya-anotado]').innerText())
    comprobar(ya.includes(`${corta(hoy)} · quedan S/ 200.00 de S/ 500.00 · «${JUNTOS}»`), `al de la luz le ofrece justo lo que queda: «${ya.slice(0, 200)}»`)
    await elegida(v, juntos).check()
    await tresToques(v.getByRole('button', { name: 'Registrar gasto' }))
    await cerrada(pagina)
    const suyos = await tomados(juntos)
    const ahora = await enLaCuenta()
    comprobar(suyos.map((x) => `${x.origen} ${x.monto}`).join(', ') === 'GASTO_DEL_MES 300, GASTO_DEL_MES 200', `el egreso de S/ 500 es de los dos gastos (${suyos.map((x) => x.monto).join(' + ')})`)
    comprobar(ahora.neto === antes.neto && ahora.cuantos === antes.cuantos, 'y la caja sigue igual')
    comprobar((await enElCosteo(juntos)) === 0, 'y en el código anotado ya no cuenta, como decía')
    await pagina.reload({ waitUntil: 'networkidle' })
    const enLista = limpio(await pagina.locator('tr', { hasText: ALQUILER }).innerText())
    comprobar(enLista.includes(`ya estaba anotado a mano en ${BANCO}`), `la lista de gastos dice que ya estaba anotado: «${enLista}»`)
    await retratar(pagina, 'gastos-del-mes-1440', true)

    // En Caja diaria: de quién es cada parte, y ya no se anula suelto.
    const tarjeta = await verCaja(pagina, hoy)
    const fila = filaDe(tarjeta, JUNTOS)
    const partes = (await fila.locator('[data-documento-de-lo-anotado]').allInnerTexts()).map(limpio)
    comprobar(partes.length === 2 && partes[0].includes('S/ 300.00') && partes[1].includes('S/ 200.00') && partes.every((x) => x.includes('Para anularlo aquí, anula antes ese pago en: Gastos del mes')), `la fila dice sus dos gastos: ${partes.map((x) => `«${x}»`).join(' y ')}`)
    comprobar((await fila.locator('[data-anular-movimiento]').count()) === 0 && (await filaDe(tarjeta, 'Recibo del agua').locator('[data-anular-movimiento]').count()) === 1, 'ya no se anula suelto; el que no es de nadie, sí')
    await fila.scrollIntoViewIfNeeded()
    await retratar(pagina, 'caja-diaria-1440')
    await fila.locator('[data-documento-de-lo-anotado] a').first().click()
    await pagina.waitForURL(`**/costos/gastos-generales?mes=${hoy.slice(0, 7)}`)
    comprobar(limpio(await pagina.locator('tr', { hasText: ALQUILER }).innerText()).includes('300.00'), 'el enlace llega al mes del gasto')

    // Anular el alquiler suelta su parte; el egreso anotado sigue.
    await pagina.locator('tr', { hasText: ALQUILER }).getByRole('button', { name: /^Anular/ }).click()
    v = ventana(pagina)
    comprobar(limpio(await v.innerText()).includes(`Lo que anotaste a mano en ${BANCO} el ${corta(hoy)} se queda en la caja; si también sobra, anúlalo allí.`), 'antes de anular dice que lo anotado a mano se queda')
    await v.locator('textarea').fill('Se cargó en el mes que no era')
    await v.getByRole('button', { name: 'Anular gasto' }).click()
    await cerrada(pagina)
    const despues = await tomados(juntos)
    comprobar((await gastoDe(ALQUILER)).estado === 'ANULADO' && despues[0].anulado && !despues[1].anulado, 'anulado el alquiler, se suelta su parte y la de la luz no')
    comprobar((await enLaCuenta()).neto === antes.neto, 'el egreso anotado a mano sigue en la caja')
    comprobar((await enElCosteo(juntos)) === 300, 'y lo que quedó suelto vuelve a contar en su código')
    const aMedias = limpio(await filaDe(await verCaja(pagina, hoy), JUNTOS).innerText())
    comprobar(aMedias.includes('Quedan S/ 300.00 sin documento.'), `y su fila dice cuánto le falta: «${aMedias}»`)
    await contexto.close()
  }

  // ============================================ 3. «No, es otro pago»
  const OTRO = `Agua del otro medidor ${SUFIJO}`
  {
    const { pagina, contexto } = await abrir('tesoreria')
    await pagina.goto(`${BASE}/costos/gastos-generales`, { waitUntil: 'networkidle' })
    const antes = await enLaCuenta()
    const v = await abrirGasto(pagina, { concepto: 'AGUA', detalle: OTRO, monto: '80' })
    await opcion(v, 'No, es otro pago').check()
    await v.locator('#gm-monto').fill('200')
    await v.locator('#gm-monto').fill('80')
    comprobar(await opcion(v, 'No, es otro pago').isChecked(), 'vuelto al mismo importe, la respuesta sigue')
    await v.locator('#gm-monto').fill('300')
    comprobar((await v.locator('[data-ya-anotado] input[type="radio"]:checked').count()) === 0, 'con otro importe pregunta de nuevo: S/ 300 vuelve a ser lo que quedó libre')
    await v.locator('#gm-monto').fill('80')
    await opcion(v, 'No, es otro pago').check()
    await tresToques(v.getByRole('button', { name: 'Registrar gasto' }))
    await cerrada(pagina)
    const ahora = await enLaCuenta()
    comprobar(ahora.cuantos === antes.cuantos + 1 && ahora.neto === antes.neto - 80 && (await tomados(agua)).length === 0, `deja su propio egreso de S/ 80 y el anotado sigue libre (${antes.neto} → ${ahora.neto})`)
    const tarjeta = await verCaja(pagina, hoy)
    const fila = limpio(await filaDe(tarjeta, OTRO).innerText())
    comprobar(fila.includes('Pago de gasto del mes') && fila.includes('Se anula en: Gastos del mes'), `en la caja sale como gasto del mes: «${fila}»`)
    await contexto.close()
  }

  // ============================================ 4. El SOAT que ya estaba anotado
  {
    const { pagina, contexto } = await abrir('tesoreria')
    await pagina.goto(`${BASE}/activos/${activo}`, { waitUntil: 'networkidle' })
    const antes = await enLaCuenta()
    await pagina.locator(`[data-registrar-pago-activo*="${soat}"]`).first().click()
    let v = ventana(pagina)
    await v.locator('select[name="caja_id"]').selectOption(caja)
    await elegida(v, delSoat).check()
    await v.locator('input[type="file"]').setInputFiles(VOUCHER)
    await v.locator('[data-ya-anotado]').scrollIntoViewIfNeeded()
    await retratar(pagina, 'es-este-soat-1440')
    await tresToques(v.getByRole('button', { name: 'Registrar pago' }))
    await cerrada(pagina)
    const [suyo] = await tomados(delSoat)
    // El botón de la póliza se va con su fila: el aviso sigue en la barra de arriba.
    const aviso = pagina.locator('[data-aviso-caja]')
    await aviso.waitFor({ state: 'attached', timeout: 15000 })
    await pagina.waitForTimeout(1500)
    comprobar(limpio((await aviso.count()) ? await aviso.textContent() : '').includes('Pago registrado con su comprobante.'), 'pagada la póliza, el aviso sigue aunque su botón ya no esté')
    comprobar(suyo?.origen === 'PAGO_ACTIVO' && suyo.monto === 180 && (await enLaCuenta()).neto === antes.neto, `el SOAT es el egreso que ya anotó («${suyo?.detalle}») y la caja sigue igual`)
    await pagina.reload({ waitUntil: 'networkidle' })
    const pago = pagina.locator(`[data-pago-activo="${suyo.origen_id}"]`)
    comprobar(limpio(await pago.innerText()).includes(`Ya estaba anotado a mano en ${BANCO}`), `la ficha lo dice: «${limpio(await pago.innerText())}»`)
    let tarjeta = await verCaja(pagina, menos(1))
    const enlace = filaDe(tarjeta, 'SOAT de la camioneta').locator('[data-documento-de-lo-anotado] a')
    comprobar((await enlace.getAttribute('href')) === `/activos/${activo}#pagos`, 'y la caja lleva a la ficha de ese activo')
    await enlace.click()
    await pagina.waitForURL(`**/activos/${activo}#pagos`)
    await pagina.locator(`[data-pago-activo="${suyo.origen_id}"] [data-anular-activo]`).click()
    v = ventana(pagina)
    comprobar(limpio(await v.innerText()).includes(`Lo que anotaste a mano en ${BANCO} el ${corta(menos(1))} se queda en la caja`), 'y en el activo, lo mismo')
    await v.locator('textarea').fill('Era de otro vehículo')
    await v.getByRole('button', { name: 'Anular pago' }).click()
    await cerrada(pagina)
    comprobar((await tomados(delSoat))[0].anulado && (await enLaCuenta()).neto === antes.neto, 'anulado el pago, el egreso queda libre en la caja')
    tarjeta = await verCaja(pagina, menos(1))
    comprobar((await filaDe(tarjeta, 'SOAT de la camioneta').locator('[data-anular-movimiento]').count()) === 1, 'y en Caja diaria ya se puede anular suelto')
    await contexto.close()
  }

  // ============================================ 5. Otra pestaña lo toma primero
  {
    const { pagina, contexto } = await abrir('tesoreria')
    await pagina.goto(`${BASE}/costos/gastos-generales`, { waitUntil: 'networkidle' })
    const v = await abrirGasto(pagina, { concepto: 'AGUA', detalle: `Agua tarde ${SUFIJO}`, monto: '80' })
    await elegida(v, agua).check()
    const otra = await contexto.newPage()
    await otra.goto(`${BASE}/costos/gastos-generales`, { waitUntil: 'networkidle' })
    const w = await abrirGasto(otra, { concepto: 'AGUA', detalle: `Agua primero ${SUFIJO}`, monto: '80' })
    await elegida(w, agua).check()
    await w.getByRole('button', { name: 'Registrar gasto' }).click()
    await cerrada(otra)
    await v.getByRole('button', { name: 'Registrar gasto' }).click()
    const aviso = v.locator('form [role="alert"]').filter({ hasText: /\S/ }).last()
    await aviso.waitFor()
    const motivo = limpio(await aviso.innerText())
    comprobar(motivo.includes(`ya es de «Agua de ${hoy.slice(5, 7)}/${hoy.slice(0, 4)} · Agua primero ${SUFIJO}». Si el pago es otro, elige la cuenta y regístralo aparte.`) && !(await gastoDe(`Agua tarde ${SUFIJO}`)), `no lo toma dos veces, y dice de quién es: «${motivo}»`)
    comprobar((await v.locator('#gm-descripcion').inputValue()) === `Agua tarde ${SUFIJO}`, 'lo escrito sigue en la ventana')
    comprobar((await tomados(agua)).length === 1, 'el egreso es de uno solo')
    await contexto.close()
  }
  {
    // Se anota uno igual con la ventana ya abierta y llena.
    const { pagina, contexto } = await abrir('tesoreria')
    await pagina.goto(`${BASE}/costos/gastos-generales`, { waitUntil: 'networkidle' })
    const DETALLE = `Limpieza del local ${SUFIJO}`
    const v = await abrirGasto(pagina, { concepto: 'OTRO_LOCAL', detalle: DETALLE, monto: '333.33' })
    const entretanto = await anotar('EGRESO', 333.33, 0, `Limpieza anotada entretanto ${SUFIJO}`)
    const antes = await enLaCuenta()
    await v.getByRole('button', { name: 'Registrar gasto' }).click()
    const aviso = v.locator('form [role="alert"]').filter({ hasText: /\S/ }).last()
    await aviso.waitFor()
    const motivo = limpio(await aviso.innerText())
    comprobar(motivo.startsWith('Falta una respuesta: en esa cuenta hay un egreso igual anotado a mano que esta pantalla no mostraba') && motivo.includes(`Limpieza anotada entretanto ${SUFIJO}`) && !(await gastoDe(DETALLE)), `lo anotado con la ventana abierta se pregunta: «${motivo}»`)
    await elegida(v, entretanto).waitFor()
    comprobar((await v.locator('#gm-descripcion').inputValue()) === DETALLE && (await v.locator('#gm-monto').inputValue()) === '333.33', 'la ventana trae la pregunta sin perder lo escrito')
    await retratar(pagina, 'anotado-entretanto-1440')
    await elegida(v, entretanto).check()
    if (!(await v.locator('#gm-archivo').evaluate((x) => x.files.length))) await v.locator('#gm-archivo').setInputFiles(VOUCHER)
    await tresToques(v.getByRole('button', { name: 'Registrar gasto' }))
    await cerrada(pagina)
    const ahora = await enLaCuenta()
    comprobar((await tomados(entretanto)).length === 1 && ahora.neto === antes.neto && ahora.cuantos === antes.cuantos, 'dicho que es ese, la caja no suma otro')
    await contexto.close()
  }
  {
    // Contesta, y después corrige el día: lo que eligió ya no calza.
    const grande = await anotar('EGRESO', 900, 0, `Transferencia grande ${SUFIJO}`)
    const { pagina, contexto } = await abrir('tesoreria')
    await pagina.goto(`${BASE}/costos/gastos-generales`, { waitUntil: 'networkidle' })
    const DETALLE = `Vigilancia ${SUFIJO}`
    const v = await abrirGasto(pagina, { concepto: 'OTRO_LOCAL', detalle: DETALLE, monto: '111' })
    await v.locator('[data-parte-de-lo-anotado] summary').click()
    await elegida(v, grande).check()
    await v.locator('#gm-fecha').fill(menos(1))
    const pregunta = v.locator('[data-ya-anotado]')
    comprobar(limpio(await pregunta.innerText()).includes(`El de S/ 900.00 del ${corta(hoy)} que elegiste ya no calza: cambió el día o el importe, o ya es de otro documento. Corrígelo, o di que este pago es otro`), `corregido el día, lo dice: «${limpio(await pregunta.innerText())}»`)
    await v.getByRole('button', { name: 'Registrar gasto' }).click()
    await pagina.waitForTimeout(800)
    comprobar((await v.isVisible()) && !(await gastoDe(DETALLE)), 'y sin contestar otra vez no se envía')
    await pregunta.scrollIntoViewIfNeeded()
    await retratar(pagina, 'ya-no-calza-1440')
    await v.locator('#gm-fecha').fill(hoy)
    comprobar(await elegida(v, grande).isChecked(), 'de vuelta al día, la respuesta sigue siendo la de antes')
    await v.locator('#gm-fecha').fill(menos(1))
    await opcion(v, 'No, es otro pago').check()
    comprobar((await opcion(v, 'No, es otro pago').isVisible()) && (await opcion(v, 'No, es otro pago').isChecked()), 'la respuesta queda a la vista')
    await v.getByRole('button', { name: 'Registrar gasto' }).click()
    await cerrada(pagina)
    comprobar((await gastoDe(DETALLE))?.monto === 111 && (await tomados(grande)).length === 0, 'dicho que es otro, sale aparte y el grande sigue libre')
    await contexto.close()
  }

  // ============================================ 6. Los que consultan
  {
    const { pagina, contexto } = await abrir('gerencia')
    const tarjeta = await verCaja(pagina, hoy)
    const fila = filaDe(tarjeta, JUNTOS)
    const t = limpio(await fila.innerText())
    comprobar(t.includes('Está en: Gastos del mes') && !t.includes('Para anularlo') && (await tarjeta.locator('[data-anular-movimiento]').count()) === 0, `Gerencia lo ve sin botones: «${t}»`)
    await contexto.close()
  }
  {
    const { pagina, contexto } = await abrir('contabilidad')
    await pagina.goto(`${BASE}/costos/gastos-generales`, { waitUntil: 'networkidle' })
    comprobar(pagina.url().includes('/sin-permiso'), 'Contabilidad no abre Gastos del mes: lo registra Tesorería y lo consultan Administración y Gerencia')
    await contexto.close()
  }

  // ============================================ 7. En el teléfono
  {
    const { pagina, contexto } = await abrir('tesoreria', TELEFONO)
    const medir = async (nombre) => {
      const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      const tablas = await pagina.locator('.tabla-con-corte').evaluateAll((x) => x.map((c) => c.scrollWidth - c.clientWidth))
      comprobar(sobra <= 0 && tablas.every((x) => x <= 1), `${nombre} a 390 px: nada se sale de costado (página ${sobra}, tablas ${tablas.join(',')})`)
    }
    const tarjeta = await verCaja(pagina, hoy)
    await medir('Caja diaria')
    await filaDe(tarjeta, JUNTOS).scrollIntoViewIfNeeded()
    await retratar(pagina, 'caja-diaria-390')
    await pagina.goto(`${BASE}/costos/gastos-generales`, { waitUntil: 'networkidle' })
    await medir('Gastos del mes')
    await pagina.locator('tr', { hasText: LUZ }).scrollIntoViewIfNeeded()
    await retratar(pagina, 'gastos-del-mes-390')
    const v = await abrirGasto(pagina, { concepto: 'OTRO_LOCAL', detalle: ALQUILER, monto: '300' })
    await elegida(v, juntos).check()
    const fuera = await v.evaluate((el) =>
      [...el.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX === 'visible' && x.clientWidth > 0 && !x.closest('.sr-only, [data-ayuda]')).map((x) => x.textContent.slice(0, 60)))
    comprobar(fuera.length === 0, `la ventana del gasto a 390 px entra entera${fuera.length ? `: ${fuera.join(' | ')}` : ''}`)
    const altos = await v.locator('[data-ya-anotado] label').evaluateAll((x) => x.map((l) => Math.round(l.getBoundingClientRect().height)))
    comprobar(altos.length > 0 && altos.every((h) => h >= 44), `cada respuesta mide 44 px o más para el dedo (${altos.join(', ')})`)
    await v.locator('[data-ya-anotado]').scrollIntoViewIfNeeded()
    await retratar(pagina, 'es-este-gasto-390')
    await contexto.close()
  }
} catch (e) {
  fallas.push(`se cortó: ${e.message}`)
  console.error(e)
} finally {
  await navegador.close()
  // La cuenta de la prueba no se queda ofreciéndose en las demás.
  await consulta(`update cajas set activa = false where id = $1`, [caja]).catch(() => {})
  await base.end()
}
comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`)
console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo en orden')
process.exit(fallas.length ? 1 : 0)
