/**
 * Clic real sobre «Lleva IGV» en la orden de servicio (migración 20270129100000;
 * DKS, 2026-12-23: «No, que Logística marque si lleva IGV»), con la cuenta de
 * cada puesto, nunca ADMIN, y mirando la base después de cada clic:
 *
 *   1. Logística emite un flete de S/ 100 sin IGV: al quitar la marca se va la
 *      detracción y el total es el monto. Con la marca, todo sigue como antes.
 *   2. Logística corrige las dos direcciones antes de que Gerencia decida: la que
 *      llevaba IGV deja de llevarlo, y la que no, pasa a llevarlo con su detracción.
 *   3. Gerencia ve «Monto» y «el total es el mismo», y aprueba lo que ve: con la
 *      bandeja abierta de antes de que Logística quite el IGV, no entra.
 *   4. Tesorería ve el total sin 18 % y paga justo el monto.
 *   5. La que se pagó a cuenta por el monto, con IGV puesto de más, queda pagada
 *      cuando Logística quita la marca, y Tesorería la ve entre las pagadas sin
 *      rehacer nada. A la que Gerencia aprobó sin IGV no se le ofrece la marca, y
 *      la ventana dice qué hacer: anularla y emitir otra, o, conforme, otra orden
 *      por la diferencia.
 *   6. Almacén ve en Control de compras lo pagado, no S/ 118.
 *   7. Contabilidad lee que no lleva IGV ni detracción, y no tiene qué guardar.
 *   8. El PDF sale con un solo total, y pide boleta o recibo en vez de factura.
 *   9. En el teléfono (390 px) nada de eso se sale de la pantalla.
 *
 * Siembra sus datos en la base del banco con un sufijo nuevo. Variables:
 * BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE (mw_demo) y el
 * correo de cada cuenta si no es `<puesto>.local@metalwork.test`. Necesita
 * `pdftotext` (poppler).
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { escribirCodigo } from './campo-codigo.mjs'
import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const cuenta = (puesto) => process.env[puesto.toUpperCase()] ?? `${puesto}.local@metalwork.test`
const CUENTAS = Object.fromEntries(['logistica', 'gerencia', 'tesoreria', 'almacen', 'contabilidad'].map((p) => [p, cuenta(p)]))
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
const CAPTURAS = join(process.env.CAPTURAS ?? '/tmp/banco-capturas', 'os-sin-igv')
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

// ---------------------------------------------------------------- siembra
const SUFIJO = String(100000 + (Date.now() % 900000))
const CODIGO = `PRB_OS_IGV_${SUFIJO}`
const ids = Object.fromEntries((await consulta(`select correo, id from usuarios where correo = any($1)`, [Object.values(CUENTAS)])).map((f) => [f.correo, f.id]))
for (const [p, c] of Object.entries(CUENTAS)) if (!ids[c]) throw new Error(`Falta la cuenta de ${p} (${c}) en la base del banco.`)
const de = (puesto) => ids[CUENTAS[puesto]]

/** La sesión con que corren las funciones que llama este archivo. */
async function como(puesto) {
  await consulta(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false),
                         set_config('request.jwt.claims', $2, false)`, [de(puesto), JSON.stringify({ sub: de(puesto), role: 'authenticated' })])
}
const { ruc } = await una(
  `select n as ruc from (select '10' || lpad(($1::bigint * 11 % 100000000)::text, 8, '0') || d as n from generate_series(0, 9) d) x where public.ruc_es_valido(n) limit 1`,
  [SUFIJO],
)
const PROVEEDOR = `FLETES DE PRUEBA ${SUFIJO}`
const { id: proveedor } = await una(
  `insert into proveedores (numero_documento, razon_social, direccion, telefono) values ($1, $2, 'Av. de prueba 123, Trujillo', '999 000 111') returning id`,
  [ruc, PROVEEDOR],
)
await consulta(`insert into proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular, moneda) values ($1, 'BCP', $2, $3, 'PEN')`, [
  proveedor, `1910${SUFIJO}0070`, PROVEEDOR,
])
const { id: caja } = await una(
  `insert into cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
   values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 10000, current_date - 60, $2) returning id`,
  [`Caja chica ${SUFIJO}`, de('tesoreria')],
)
const VOUCHER = join(CAPTURAS, 'voucher.pdf')
writeFileSync(VOUCHER, '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')

await como('logistica')
const os = {}
/** Órdenes de Logística por aprobar; `detraccion` nula es sin IGV. */
async function sembrar(clave, monto, detraccion, motivo = null) {
  const { id } = await una(
    `select public.emitir_orden_servicio(gen_random_uuid(), $1, null, null, $2, $3, null, null, null, 'PEN', $4, 'CONTADO', 0, $5, $6, $7) as id`,
    [proveedor, CODIGO, `Servicio de prueba (${clave})`, monto, detraccion, motivo, detraccion !== null],
  )
  os[clave] = await una(`select id, numero from ordenes_servicio where id = $1`, [id])
}
await sembrar('quita', 1000, '025')
await sembrar('pone', 1000, null)
await sembrar('cruzada', 1000, '025')
await sembrar('demas', 100, 'NO_SUJETA', 'SUNAT no le pone detracción a este flete')
await sembrar('partes', 100, null)
await sembrar('depositada', 1000, '025')
await como('gerencia')
for (const clave of ['demas', 'partes', 'depositada']) await consulta(`select public.aprobar_orden_servicio($1)`, [os[clave].id])
console.log(`Sembradas ${Object.values(os).map((o) => o.numero).join(', ')} con el código ${CODIGO}`)

const osAhora = (id) => una(
  `select lleva_igv, aprobada_con_igv, aprobacion::text, total_con_igv_pen::float as total, detraccion_afecta, detraccion_codigo, detraccion_motivo, detraccion_monto::float as detraccion
     from ordenes_servicio where id = $1`, [id])
async function saldo(id) {
  await como('tesoreria')
  return una(`select cancelada, total::float, saldo_proveedor::float as falta from public.saldos_de_servicios(array[$1::uuid])`, [id])
}

// ---------------------------------------------------------------- navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const TELEFONO = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }
const sesiones = {}
async function abrir(puesto, viewport = MONITOR) {
  const telefono = viewport.width < 500
  const contexto = await navegador.newContext({
    viewport, isMobile: telefono, hasTouch: telefono, timezoneId: 'America/Lima', deviceScaleFactor: 2, acceptDownloads: true, storageState: sesiones[puesto],
  })
  contexto.setDefaultTimeout(20000)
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
  return { pagina, contexto, ir: (ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' }) }
}
const ventana = (pagina) => pagina.locator('[role="dialog"]')
const cerrada = (pagina) => ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
async function retratar(pagina, nombre, entera = false) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  await pagina.waitForTimeout(350)
  await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: entera })
}
async function entraEn390(pagina, que) {
  const m = await pagina.evaluate(() => {
    const v = document.querySelector('[role="dialog"]')
    return { pagina: document.documentElement.scrollWidth, ventana: v ? Math.round(v.getBoundingClientRect().width) : 0, sobra: v ? v.scrollWidth - v.clientWidth : 0 }
  })
  comprobar(m.pagina <= 390 && m.ventana <= 390 && m.sobra <= 1, `${que} entra en 390 px (página ${m.pagina}, ventana ${m.ventana})`)
}
const LISTA = `/compras/servicios?codigo=${CODIGO}`
const fila = (pagina, numero) => pagina.locator(`tr[data-servicio="${numero}"]`)
const corregir = (pagina, numero) => fila(pagina, numero).getByRole('button', { name: /detracción de la/i })
const visible = async (loc) => limpio(await loc.innerText())

try {
  // ============================================ 1. Logística emite el flete de caja chica
  {
    const { pagina, contexto, ir } = await abrir('logistica')
    await ir('/compras/servicios')
    await pagina.getByRole('button', { name: 'Nueva orden de servicio' }).click()
    const v = ventana(pagina)
    await v.waitFor()
    const casilla = v.getByRole('checkbox', { name: 'Lleva IGV', exact: true })
    comprobar(await casilla.isChecked(), 'la orden nueva sale con «Lleva IGV» marcada')
    comprobar((await v.locator('label[for="os-monto"]').innerText()).startsWith('Monto sin IGV') && (await v.locator('#os-detraccion').count()) === 1, 'y con ella pide el monto sin IGV y la detracción, como antes')
    await v.locator('#os-proveedor').click()
    await pagina.keyboard.type(PROVEEDOR)
    await pagina.locator('[role="option"]').first().click()
    await v.locator('#os-descripcion').fill('Flete de una plancha desde el proveedor, pagado con caja chica')
    await escribirCodigo(v.locator('#os-codigo'), CODIGO)
    await v.locator('#os-monto').fill('100')
    await v.locator('#os-detraccion').selectOption('NO_SUJETA')
    await v.locator('#os-detraccion-motivo').fill('Motivo de prueba que no se pierde')
    await casilla.scrollIntoViewIfNeeded()
    await retratar(pagina, 'logistica-nueva-con-igv-1440')
    await casilla.uncheck()
    await casilla.check()
    comprobar((await v.locator('#os-detraccion').inputValue()) === 'NO_SUJETA' && (await v.locator('#os-detraccion-motivo').inputValue()) === 'Motivo de prueba que no se pierde', 'quitar la marca y volver a ponerla no pierde la detracción escrita')
    await casilla.uncheck()
    comprobar(limpio(await v.locator('label[for="os-monto"]').innerText()).replace(/\W+$/, '') === 'Monto', `sin la marca pide «${limpio(await v.locator('label[for="os-monto"]').innerText())}»`)
    comprobar(!(await v.locator('#os-detraccion').isVisible()), 'y no pregunta por la detracción')
    comprobar((await visible(v.locator('[data-lleva-igv]'))) === 'El total es el monto: no se suma el 18 % ni se deposita detracción.', 'y dice en qué queda el total')
    await retratar(pagina, 'logistica-nueva-sin-igv-1440')
    await v.getByRole('button', { name: 'Emitir orden de servicio' }).click()
    await cerrada(pagina)
    os.caja = await una(`select id, numero from ordenes_servicio where codigo_interno = $1 and monto = 100 and not lleva_igv and id <> $2`, [CODIGO, os.partes.id])
    comprobar(Boolean(os.caja), `el flete quedó emitido sin IGV: ${os.caja?.numero}`)
    const o = await osAhora(os.caja.id)
    comprobar(o.total === 100 && o.detraccion_afecta === false && o.detraccion_codigo === null && o.detraccion_motivo === 'La orden no lleva IGV.', `en la base el total es S/ 100 y no hay detracción (${JSON.stringify(o)})`)
    await ir(LISTA)
    const t = await visible(fila(pagina, os.caja.numero))
    comprobar(t.includes('S/ 100.00') && t.includes('Es el total') && t.includes('No lleva IGV ni detracción'), `la lista lo dice: «${t.slice(0, 260)}»`)
    comprobar(!(await visible(fila(pagina, os.quita.numero))).includes('Es el total'), 'y no lo dice de la que lleva IGV')
    const papeles = async (numero) => {
      const pliegue = fila(pagina, numero).locator(`[data-control-documental="${numero}"]`)
      if (!(await pliegue.evaluate((e) => e.open))) await pliegue.locator('summary').click()
      return visible(pliegue.locator('[data-punto-documental="comprobante"]'))
    }
    const sinPapel = await papeles(os.caja.numero)
    comprobar(sinPapel.includes('No aplica: la orden no lleva IGV. Si el proveedor dio boleta o recibo, adjúntalo'), `el control documental no le pide el comprobante: «${sinPapel}»`)
    comprobar((await papeles(os.quita.numero)).includes('Falta'), 'y a la que lleva IGV sí')
    await retratar(pagina, 'logistica-control-documental-1440')

    // ============================================ 2. Corrige las dos direcciones
    await corregir(pagina, os.quita.numero).click()
    await v.waitFor()
    comprobar((await v.locator('h2').first().innerText()).startsWith('Código, IGV y detracción'), `la ventana se llama «${limpio(await v.locator('h2').first().innerText())}»`)
    const marca = v.getByRole('checkbox', { name: 'Lleva IGV', exact: true })
    comprobar((await marca.isChecked()) && (await v.locator('select[name="detraccion"]').inputValue()) === '025', 'abre con la marca y el tipo que tiene')
    await marca.uncheck()
    comprobar((await visible(v.locator('[data-lleva-igv]'))) === 'El total es S/ 1,000.00: no se suma el 18 % ni se deposita detracción.' && !(await v.locator('select[name="detraccion"]').isVisible()), 'al quitarla dice el total y se va la detracción')
    await retratar(pagina, 'logistica-corrige-quita-igv-1440')
    await v.getByRole('button', { name: 'Guardar' }).click()
    await cerrada(pagina)
    let b = await osAhora(os.quita.id)
    comprobar(!b.lleva_igv && b.total === 1000 && b.detraccion_afecta === false && b.detraccion === null, `en la base ya no lleva IGV ni detracción (${JSON.stringify(b)})`)
    comprobar((await visible(fila(pagina, os.quita.numero))).includes('No lleva IGV ni detracción'), 'y la fila queda al día al cerrar la ventana')

    await corregir(pagina, os.pone.numero).click()
    await v.waitFor()
    comprobar(!(await marca.isChecked()), 'la que no lleva IGV abre sin la marca')
    await marca.check()
    comprobar((await v.locator('select[name="detraccion"]').inputValue()) === '', 'al marcarla pide la detracción, sin proponer ninguna')
    await v.getByRole('button', { name: 'Guardar' }).click()
    await pagina.waitForTimeout(600)
    comprobar((await v.isVisible()) && !(await osAhora(os.pone.id)).lleva_igv, 'y sin elegirla no se envía')
    await v.locator('select[name="detraccion"]').selectOption('025')
    comprobar((await visible(v.locator('[data-detraccion]'))).includes('S/ 1,180.00'), 'con ella anticipa el depósito sobre el total con IGV')
    await v.getByRole('button', { name: 'Guardar' }).click()
    await cerrada(pagina)
    b = await osAhora(os.pone.id)
    comprobar(b.lleva_igv && b.total === 1180 && b.detraccion_codigo === '025' && b.detraccion === 118, `en la base lleva IGV y su detracción (${JSON.stringify(b)})`)

    // ============================================ 3. Gerencia, con la bandeja abierta de antes
    const ger = await abrir('gerencia')
    await ger.ir('/compras/aprobacion')
    const tarjeta = (o) => ger.pagina.locator(`#OS-${o.id}`)
    let c = await visible(tarjeta(os.caja))
    comprobar(c.includes('Monto S/ 100.00') && c.includes('No lleva IGV: el total es el mismo') && !c.includes('118.00') && !c.includes('Monto sin IGV'), `Gerencia ve lo que va a salir: «${c.slice(0, 260)}»`)
    comprobar((await visible(tarjeta(os.cruzada))).includes('IGV S/ 180.00 · total S/ 1,180.00'), 'y en la que lleva IGV, su 18 % y el total')
    await tarjeta(os.caja).scrollIntoViewIfNeeded()
    await retratar(ger.pagina, 'gerencia-aprobacion-1440')
    // Mientras tanto Logística le quita el IGV a la que Gerencia tiene delante.
    await corregir(pagina, os.cruzada.numero).click()
    await v.waitFor()
    await marca.uncheck()
    await v.getByRole('button', { name: 'Guardar' }).click()
    await cerrada(pagina)
    await ger.pagina.locator(`[data-aprobar="${os.cruzada.numero}"]`).click()
    const alerta = tarjeta(os.cruzada).locator('[role="alert"]').filter({ hasText: /\S/ }).first()
    await alerta.waitFor()
    comprobar((await osAhora(os.cruzada.id)).aprobacion === 'POR_APROBAR', `lo que cambió mientras lo miraba no se aprueba: «${await visible(alerta)}»`)
    await tarjeta(os.cruzada).getByRole('button', { name: 'Ver lo de ahora' }).click()
    await tarjeta(os.cruzada).getByText('No lleva IGV: el total es el mismo').waitFor()
    comprobar(true, '«Ver lo de ahora» trae la orden sin IGV')
    await ger.pagina.locator(`[data-aprobar="${os.caja.numero}"]`).click()
    // La decidida se queda en su sitio y lo dice donde estaban los botones.
    const decidida = tarjeta(os.caja).locator(`[data-decidida="${os.caja.numero}"]`)
    await decidida.waitFor()
    c = await visible(decidida)
    comprobar(/Aprobada/.test(c) && !/cambió/.test(c), `la tarjeta dice que quedó aprobada, sin dar por cambiado su monto: «${c}»`)
    b = await osAhora(os.caja.id)
    comprobar(b.aprobacion === 'APROBADA' && b.aprobada_con_igv === false, 'Gerencia aprueba el flete, y queda dicho que lo aprobó sin IGV')
    await ger.contexto.close()

    // ============================================ 4. Tesorería paga el monto
    const teso = await abrir('tesoreria')
    const enPagos = (numero) => teso.pagina.locator(`article[data-servicio="${numero}"]`)
    const abrirPago = async (numero) => {
      await teso.ir('/tesoreria/pagos-de-servicio')
      await enPagos(numero).locator('[data-pagar-servicio]').first().click()
      await ventana(teso.pagina).waitFor()
    }
    const pagar = async (que = {}) => {
      const w = ventana(teso.pagina)
      if (que.monto) await w.locator('input[name="monto"]').fill(que.monto)
      if (que.cancela) await w.locator('select[name="cancela"]').selectOption(que.cancela)
      if (que.comprobante) await w.locator('input[name="comprobante"]').fill(que.comprobante)
      await w.locator('select[name="caja_id"]').selectOption(caja)
      await w.locator('input[type="file"]').setInputFiles(VOUCHER)
      await w.getByRole('button', { name: 'Registrar el pago' }).click()
      await cerrada(teso.pagina)
    }
    const dicho = (texto) => teso.pagina.getByText(texto).first().waitFor({ state: 'attached', timeout: 15000 }).then(() => true, () => false)
    await abrirPago(os.demas.numero)
    await pagar({ monto: '100', cancela: 'no' })
    comprobar(await dicho('Pago a cuenta registrado.'), 'el pago a cuenta que no la completa se dice a cuenta')
    const debe = await saldo(os.demas.id)
    comprobar(debe.falta === 18 && !debe.cancelada, 'el flete con IGV de más, pagado a cuenta por S/ 100, queda debiendo S/ 18')

    await abrirPago(os.caja.numero)
    c = await visible(enPagos(os.caja.numero))
    comprobar(c.includes('Total S/ 100.00, no lleva IGV'), 'Tesorería ve el total sin IGV')
    comprobar(!/adjunto a la OS|boleta o el recibo/.test(c), `y no le pide un papel que en la caja chica puede no haber: «${c.slice(0, 320)}»`)
    comprobar(/la factura o el recibo del proveedor, adjunto a la OS/.test(await visible(enPagos(os.depositada.numero))), 'el de la que lleva IGV sí lo sigue pidiendo')
    const w = ventana(teso.pagina)
    const dice = await visible(w)
    comprobar(dice.includes('Falta pagar S/ 100.00 al proveedor, del total de S/ 100.00. La orden no lleva IGV.'), `la ventana lo dice: «${dice.slice(0, 220)}»`)
    comprobar((await w.locator('input[name="monto"]').inputValue()) === '100.00' && (await w.locator('select[name="cancela"]').inputValue()) === 'si', 'y propone S/ 100 y «queda pagada»')
    await retratar(teso.pagina, 'tesoreria-paga-sin-igv-1440')
    await pagar({ comprobante: 'B001-45' })
    const s = await saldo(os.caja.id)
    comprobar(s.cancelada && s.total === 100 && s.falta === 0, `la orden queda pagada con S/ 100 (${JSON.stringify(s)})`)
    // En dos partes, las dos a cuenta: la que completa el monto la deja pagada, y así lo dice.
    await abrirPago(os.partes.numero)
    await pagar({ monto: '60', cancela: 'no' })
    comprobar(await dicho('Pago a cuenta registrado.'), 'el primero de dos pagos a cuenta')
    await abrirPago(os.partes.numero)
    await pagar({ cancela: 'no' })
    comprobar((await dicho('Pago registrado: la orden de servicio queda cancelada.')) && (await saldo(os.partes.id)).cancelada, 'el que completa el monto dice que la orden queda cancelada, aunque se marcó a cuenta')
    // La detracción depositada fija el tipo, y con él el IGV.
    await abrirPago(os.depositada.numero)
    await ventana(teso.pagina).locator('select[name="destino"]').selectOption('DETRACCION')
    await pagar()
    await teso.contexto.close()

    // ============================================ 5. Lo que se descubre al rendir la caja chica
    await ir(LISTA)
    comprobar((await papeles(os.caja.numero)).includes('Falta'), 'si Tesorería anotó el número de la boleta al pagar, el control documental pide su PDF')
    await corregir(pagina, os.depositada.numero).click()
    await v.waitFor()
    comprobar((await marca.count()) === 0 && (await visible(v)).includes('Tesorería ya depositó la detracción: el tipo ya no se cambia ni se le quita el IGV. Si está mal, Tesorería anula primero ese depósito y después se corrige aquí.'), `con la detracción depositada no se ofrece la marca, y dice por qué: «${(await visible(v)).slice(0, 420)}»`)
    await retratar(pagina, 'logistica-detraccion-depositada-1440')
    await pagina.keyboard.press('Escape')
    await cerrada(pagina)
    await corregir(pagina, os.demas.numero).click()
    await v.waitFor()
    await marca.uncheck()
    await v.getByRole('button', { name: 'Guardar' }).click()
    await cerrada(pagina)
    const d = await saldo(os.demas.id)
    b = await osAhora(os.demas.id)
    comprobar(!b.lleva_igv && b.aprobada_con_igv && d.total === 100 && d.falta === 0 && d.cancelada, `al quitarle el IGV, la que se pagó por S/ 100 ya no debe nada y está pagada (${JSON.stringify(d)})`)
    comprobar((await visible(fila(pagina, os.demas.numero))).includes('Gerencia la aprobó con IGV; Logística se lo quitó después.'), 'y la fila dice que el total ya no es el que aprobó Gerencia')
    {
      const t2 = await abrir('tesoreria')
      await t2.ir('/tesoreria/pagos-de-servicio')
      const seccion = t2.pagina.locator('details', { has: t2.pagina.locator('summary', { hasText: /^Pagados/ }) }).first()
      await seccion.locator('summary').first().click()
      const pagada = seccion.locator(`article[data-servicio="${os.demas.numero}"]`)
      await pagada.scrollIntoViewIfNeeded()
      const dicho = await visible(pagada)
      comprobar(dicho.includes('Pagada') && !dicho.includes('Pagada en parte') && !dicho.includes('Falta') && (await pagada.locator('[data-pagar-servicio]').count()) === 0, `Tesorería la ve pagada, sin rehacer el pago: «${dicho.slice(0, 260)}»`)
      await retratar(t2.pagina, 'tesoreria-pagada-al-quitar-igv-1440')
      await t2.contexto.close()
    }
    await ir(LISTA)
    const botonCaja = corregir(pagina, os.caja.numero)
    comprobar((await botonCaja.count()) === 1, 'la aprobada y pagada sin IGV todavía se abre para corregir su código')
    await botonCaja.click()
    await v.waitFor()
    comprobar((await v.getByRole('checkbox', { name: 'Lleva IGV' }).count()) === 0 && (await visible(v)).includes('Gerencia la aprobó así. Si el proveedor cobra IGV, Tesorería anula primero sus pagos, y después Logística anula la orden y emite otra.'), `y dice qué hacer si lleva IGV: «${(await visible(v)).slice(0, 320)}»`)
    await retratar(pagina, 'logistica-pagada-sin-igv-1440')
    await pagina.keyboard.press('Escape')
    await cerrada(pagina)
    await retratar(pagina, 'logistica-lista-1440', true)

    // La que Gerencia aprobó sin IGV no pasa a llevarlo.
    await como('gerencia')
    await consulta(`select public.aprobar_orden_servicio($1)`, [os.cruzada.id])
    await ir(LISTA)
    await corregir(pagina, os.cruzada.numero).click()
    await v.waitFor()
    comprobar((await marca.count()) === 0 && (await visible(v)).includes('Gerencia la aprobó así. Si el proveedor cobra IGV, Logística la anula y emite otra.'), 'a la aprobada sin IGV no se le ofrece la marca, y dice qué hacer')
    await retratar(pagina, 'logistica-aprobada-sin-igv-1440')
    await pagina.keyboard.press('Escape')
    await cerrada(pagina)
    // La ventana abierta de antes de que Gerencia decidiera: lo dice la base.
    await como('logistica')
    const deLaBase = await una(`select public.corregir_orden_servicio($1, null, '025', null, true)`, [os.cruzada.id]).catch((e) => e.message)
    comprobar(String(deLaBase).includes(`Gerencia aprobó la ${os.cruzada.numero} sin IGV, y con IGV costaría más de lo que aprobó: anúlala y emite otra.`) && !(await osAhora(os.cruzada.id)).lleva_igv, 'y la base tampoco la deja')
    // Conforme ya no se anula: la salida es otra.
    await como('logistica')
    await consulta(`select public.avanzar_orden_servicio($1, 'CONFORME', null)`, [os.caja.id])
    await ir(LISTA)
    const soloDice = fila(pagina, os.caja.numero).getByRole('button', { name: /^IGV y detracción de la/ })
    comprobar((await limpio(await soloDice.innerText())) === 'IGV y detracción', 'conforme ya no tiene nada que corregir: el botón dice qué explica')
    await soloDice.click()
    await v.waitFor()
    comprobar((await visible(v)).includes('ya está conforme: ya no cambia. Si el proveedor cobró el IGV, Logística emite otra orden por la diferencia.') && (await v.getByRole('button', { name: 'Guardar' }).count()) === 0, `y la ventana, la salida que existe: «${(await visible(v)).slice(0, 320)}»`)
    await retratar(pagina, 'logistica-conforme-sin-igv-1440')
    await pagina.keyboard.press('Escape')
    await cerrada(pagina)

    // ============================================ 8. El PDF
    const [descarga] = await Promise.all([pagina.waitForEvent('download'), fila(pagina, os.cruzada.numero).locator('a[download]', { hasText: 'PDF' }).click()])
    const ruta = join(CAPTURAS, 'os-sin-igv.pdf')
    await descarga.saveAs(ruta)
    const pdf = limpio(execFileSync('pdftotext', ['-layout', ruta, '-']).toString())
    comprobar(pdf.includes('TOTAL S/ 1,000.00') && !pdf.includes('IGV 18%') && !pdf.includes('SUBTOTAL') && !pdf.includes('TOTAL INCL IGV') && !pdf.includes('1,180'), `el PDF trae un solo total, S/ 1,000`)
    comprobar(pdf.includes('Sin factura: boleta o recibo.') && pdf.includes('Servicio sin IGV: entregar boleta o recibo'), 'y pide boleta o recibo, no factura')
    comprobar(pdf.includes('NO SUJETO A DETRACCIÓN') && pdf.includes('La orden no lleva IGV.'), 'y dice por qué no hay detracción')
    execFileSync('pdftoppm', ['-r', '80', '-png', ruta, join(CAPTURAS, 'os-sin-igv')])
    await contexto.close()
  }

  // ============================================ 6. Almacén: Control de compras
  {
    const { pagina, contexto, ir } = await abrir('almacen')
    await ir('/almacen/compras')
    const compra = pagina.locator(`tr[data-compra="${os.caja.numero}"]`)
    const t = await visible(compra)
    comprobar(t.includes('S/ 100.00') && !t.includes('S/ 118.00'), `Almacén ve lo que se pagó: «${t.slice(0, 200)}»`)
    comprobar((await visible(pagina.locator(`tr[data-compra="${os.pone.numero}"]`))).includes('S/ 1,180.00'), 'y en la que lleva IGV, el total con IGV')
    await compra.scrollIntoViewIfNeeded()
    await retratar(pagina, 'almacen-control-1440')
    await contexto.close()
  }

  // ============================================ 7. Contabilidad
  {
    const { pagina, contexto, ir } = await abrir('contabilidad')
    await ir(LISTA)
    const v = ventana(pagina)
    await corregir(pagina, os.quita.numero).click()
    await v.waitFor()
    const t = await visible(v)
    comprobar(t.includes('La orden no lleva IGV, y por eso tampoco detracción. Si el proveedor sí cobra IGV, Logística lo marca aquí.') && (await v.getByRole('checkbox').count()) === 0 && (await v.getByRole('button', { name: 'Guardar' }).count()) === 0, `Contabilidad lo lee y no tiene qué guardar: «${t}»`)
    await retratar(pagina, 'contabilidad-sin-igv-1440')
    await v.locator('[data-solo-cerrar]').click()
    await cerrada(pagina)
    await corregir(pagina, os.pone.numero).click()
    await v.waitFor()
    comprobar((await v.getByRole('checkbox').count()) === 0 && (await v.locator('select[name="detraccion"]').count()) === 1, 'y en la que lleva IGV sigue corrigiendo solo la detracción')
    await v.locator('select[name="detraccion"]').selectOption('037')
    await v.getByRole('button', { name: 'Guardar' }).click()
    await cerrada(pagina)
    const o = await osAhora(os.pone.id)
    comprobar(o.lleva_igv && o.detraccion_codigo === '037', 'su cambio entra y no toca el IGV')
    await contexto.close()
  }

  // ============================================ 9. En el teléfono
  {
    const log = await abrir('logistica', TELEFONO)
    await log.ir(LISTA)
    comprobar((await visible(fila(log.pagina, os.quita.numero))).includes('S/ 1,000.00, no lleva IGV'), 'en el teléfono la ficha dice que no lleva IGV')
    await entraEn390(log.pagina, 'la lista de órdenes')
    await retratar(log.pagina, 'logistica-lista-390', true)
    await log.pagina.getByRole('button', { name: 'Nueva orden de servicio' }).click()
    const v = ventana(log.pagina)
    await v.waitFor()
    await v.getByText('Lleva IGV', { exact: true }).click()
    comprobar(!(await v.locator('#os-detraccion').isVisible()), 'tocar el texto de la casilla la cambia')
    const alto = await v.locator('label', { hasText: 'Lleva IGV' }).evaluate((e) => Math.round(e.getBoundingClientRect().height))
    comprobar(alto >= 44, `la casilla tiene ${alto} px de alto para el dedo`)
    await v.locator('[data-lleva-igv]').scrollIntoViewIfNeeded()
    await entraEn390(log.pagina, 'la orden nueva')
    await retratar(log.pagina, 'logistica-nueva-sin-igv-390')
    await log.pagina.keyboard.press('Escape')
    await cerrada(log.pagina)
    await corregir(log.pagina, os.quita.numero).click()
    await v.waitFor()
    await entraEn390(log.pagina, 'la corrección')
    await retratar(log.pagina, 'logistica-corrige-390')
    await log.contexto.close()

    const ger = await abrir('gerencia', TELEFONO)
    await ger.ir('/compras/aprobacion')
    await ger.pagina.locator(`#OS-${os.quita.id}`).scrollIntoViewIfNeeded()
    await entraEn390(ger.pagina, 'Aprobación')
    await retratar(ger.pagina, 'gerencia-aprobacion-390')
    await ger.contexto.close()

    const teso = await abrir('tesoreria', TELEFONO)
    await teso.ir('/tesoreria/pagos-de-servicio')
    await teso.pagina.locator(`article[data-servicio="${os.cruzada.numero}"] [data-pagar-servicio]`).first().click()
    await ventana(teso.pagina).waitFor()
    await entraEn390(teso.pagina, 'el pago')
    await retratar(teso.pagina, 'tesoreria-paga-sin-igv-390')
    await teso.contexto.close()

    const alm = await abrir('almacen', TELEFONO)
    await alm.ir('/almacen/compras')
    const compra = alm.pagina.locator(`tr[data-compra="${os.caja.numero}"]`)
    await compra.scrollIntoViewIfNeeded()
    comprobar((await visible(compra)).includes('S/ 100.00'), 'Almacén ve lo pagado en el teléfono')
    await entraEn390(alm.pagina, 'Control de compras')
    await retratar(alm.pagina, 'almacen-control-390')
    await alm.contexto.close()
  }
  comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`)
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} falla(s).` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
