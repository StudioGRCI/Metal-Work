/**
 * Recorre con clic real la entrega 24B de la regla 24 (migración
 * 20270127100000): las pantallas dicen adónde va lo que Tesorería paga a cuenta
 * de una OC con factura. Con la cuenta de cada puesto, nunca ADMIN:
 *
 *   A. Tesorería, en el primer ancho (1440): la ventana «Pagar a cuenta» de una
 *      OC nombra, antes de pagar, las facturas del proveedor con saldo que lo
 *      van a tomar y reparte lo escrito entre ellas mientras se escribe. Paga
 *      100: lo toma la primera factura. En «Facturas por pagar» esa factura
 *      dice «anticipo descontado» con la OC de la que salió, y la OC que pagó
 *      dice adónde fue y no baja lo que falta (la cifra salía en dos filas).
 *   B. Tesorería, en el segundo ancho (390): otra OC del mismo proveedor paga
 *      lo que les queda a esas facturas y 7 más; la ventana dice que 7 quedan
 *      a cuenta, y la base los deja sin descontar.
 *   C. Contabilidad, en los dos anchos: en Adquisiciones la OC de B dice que
 *      siguen 7 sin descontar, la OC de la primera factura dice de qué OC tomó
 *      el anticipo, y al escribir el RUC en el formulario de la factura dice
 *      cuánto le pagaron a cuenta, de qué OC y cuánto descuenta con su total.
 *
 * Las OC y las facturas se buscan en la base (un proveedor con dos facturas
 * con saldo y dos OC con factura sin pagar): no se escribe ningún número.
 * Deja pagos hechos: para repetir, preparar el banco de nuevo.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const [ANCHO_A, ANCHO_B] = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
// En el disco local: leído recién escrito desde una carpeta de red, la subida fallaba.
const VOUCHER = join(tmpdir(), 'voucher-24b-de-prueba.png')
writeFileSync(VOUCHER, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))

const TESORERIA = 'tesoreria.local@metalwork.test'
const CONTABILIDAD = 'contabilidad.local@metalwork.test'

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

/** Lee con la sesión del puesto y `set local role authenticated`, en una transacción que se deshace. */
async function comoPuesto(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [u] = await consulta('select id from public.usuarios where correo = $1', [correo])
    await base.query(
      `select set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true),
              set_config('request.jwt.claim.sub', $1::text, true)`,
      [u.id],
    )
    await base.query('set local role authenticated')
    return await consulta(sql, valores)
  } finally {
    await base.query('rollback')
  }
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const soles = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Un proveedor con dos o más facturas que toman lo pagado a cuenta, con saldo, y dos OC con factura sin pagar ni facturar.
const compras = await comoPuesto(
  TESORERIA,
  `select c.id, public.nombre_de_oc(c.numero, c.referencia) as nombre, c.proveedor_documento as ruc, c.moneda,
          c.total::float as total, c.por_pagar::float as por_pagar
     from public.compras_con_factura_sin_registrar() c
    where not c.cancelada and not c.sin_precio and c.pagado = 0 and c.facturas_parciales is null
      and c.factura_anexada is null and c.condicion_pago <> 'CREDITO' and c.proveedor_documento is not null`,
)
const facturasDe = async (ruc, moneda) =>
  consulta(
    `select a.id, a.numero_documento as numero,
            (a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x where x.adquisicion_id = a.id and x.anulado_en is null), 0))::float as saldo
       from public.facturas_a_cuenta_del_ruc($1, $2) r
       join public.adquisiciones a on a.id = r.adquisicion_id
      order by a.fecha_emision, a.creado_en, a.id`,
    [ruc, moneda],
  ).then((fs) => fs.filter((f) => f.saldo > 0.005))
let elegido = null
for (const ruc of new Set(compras.map((c) => `${c.ruc}|${c.moneda}`))) {
  const [r, moneda] = ruc.split('|')
  const ocs = compras.filter((c) => c.ruc === r && c.moneda === moneda).sort((a, b) => b.por_pagar - a.por_pagar)
  const facturas = await facturasDe(r, moneda)
  if (ocs.length >= 2 && facturas.length >= 2 && facturas[0].saldo > 100) {
    elegido = { ruc: r, moneda, ocs, facturas }
    break
  }
}
if (!elegido) {
  console.error('El banco no tiene un proveedor con dos facturas con saldo y dos OC con factura sin pagar: prepáralo de nuevo.')
  process.exit(1)
}
// La de B es la de más saldo: tiene que alcanzar para lo que les queda a las facturas y 7 más.
const ocB = elegido.ocs[0]
const ocA = elegido.ocs[1]
const [fUno] = elegido.facturas
console.log(`Proveedor con ${elegido.facturas.length} facturas con saldo · OC A ${ocA.nombre} · OC B ${ocB.nombre}`)

const nav = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(correo, ancho) {
  const ctx = await nav.newContext({
    viewport: { width: ancho, height: 900 },
    deviceScaleFactor: 2,
    isMobile: ancho < 500,
    hasTouch: ancho < 500,
    timezoneId: 'America/Lima',
  })
  const p = await ctx.newPage()
  const errores = []
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await p.fill('input[type="email"]', correo)
  await p.fill('input[type="password"]', CLAVE)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }), p.click('button[type="submit"]')])
  return { p, ctx, errores }
}
async function abrirPorPagar(p) {
  await p.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle', timeout: 120000 })
  const seccion = p.locator('#compras-a-cuenta')
  if (!(await seccion.evaluate((d) => d.open))) await seccion.locator('summary').click()
  return seccion
}

/** Abre «Pagar a cuenta», escribe el importe y devuelve la ventana con lo que dice antes de pagar. */
async function abrirVentana(p, oc, importe) {
  const seccion = await abrirPorPagar(p)
  await seccion.locator(`[data-compra-a-cuenta="${oc}"] [data-pagar-compra="${oc}"]`).click()
  const d = p.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
  await d.waitFor({ timeout: 15000 })
  const facturas = await d.locator('[data-factura-que-toma]').allInnerTexts()
  await d.locator('input[name="monto"]').fill(String(importe))
  const queda = d.locator('[data-queda-a-cuenta]')
  await queda.filter({ hasText: soles(importe) }).waitFor({ timeout: 5000 }).catch(() => {})
  return { d, facturas: facturas.map(limpio), queda: limpio(await queda.innerText()), reparto: (await d.locator('[data-factura-que-toma]').allInnerTexts()).map(limpio) }
}
async function pagar(p, d, captura) {
  await d.locator('input[name="operacion"]').fill('OP-24B')
  const caja = d.locator('select[name="caja_id"]')
  if ((await caja.count()) && !(await caja.inputValue())) {
    // Una cuenta en la moneda de la OC: de otra moneda la base no deja pagar.
    const enSuMoneda = caja.locator('option:not([value=""])', { hasText: elegido.moneda === 'USD' ? 'dólares' : 'soles' })
    const o = await ((await enSuMoneda.count()) ? enSuMoneda : caja.locator('option:not([value=""])')).first().getAttribute('value')
    if (o) await caja.selectOption(o)
  }
  await d.locator('input[type="file"][name="archivo"]').setInputFiles(VOUCHER)
  const motivo = d.locator('input[name="motivo_para_seguir"]')
  if (await motivo.count()) await motivo.fill('El proveedor no despacha sin el adelanto')
  await p.screenshot({ path: join(CAPTURAS, captura) })
  await d.locator('button[type="submit"]').last().click()
  await d.waitFor({ state: 'detached', timeout: 30000 }).catch(async () => {
    throw new Error(`La ventana no se cerró: ${limpio(await d.locator('[role="alert"]').allInnerTexts().then((t) => t.join(' | ')))}`)
  })
}

// A. Tesorería paga 100 a cuenta de la OC A: lo toma la primera factura.
{
  const { p, ctx, errores } = await entrar(TESORERIA, ANCHO_A)
  const v = await abrirVentana(p, ocA.nombre, 100)
  comprobar(v.facturas.length === elegido.facturas.length, `A · la ventana nombra las ${elegido.facturas.length} facturas con saldo del proveedor (${v.facturas.length})`)
  comprobar(v.facturas[0]?.startsWith(fUno.numero), `A · la primera es la que la base toma primero, ${fUno.numero}`)
  comprobar(/toma S\/ 100\.00/.test(v.reparto[0] ?? ''), `A · al escribir 100, la primera «toma S/ 100.00»: ${v.reparto[0]}`)
  comprobar(!/toma/.test(v.reparto[1] ?? ''), 'A · la segunda no toma nada')
  comprobar(/no queda nada a cuenta/.test(v.queda) && v.queda.includes(fUno.numero), `A · dice que no queda nada a cuenta y de cuál se descuenta: ${v.queda}`)
  await pagar(p, v.d, `24b-ventana-a-cuenta-${ANCHO_A}.png`)
  const [toma] = await consulta(
    `select x.adquisicion_id, x.monto::float as monto from public.pagos_adquisicion x
       join public.pagos_orden_compra po on po.id = x.pago_orden_compra_id and po.anulado_en is null
      where po.orden_compra_id = $1 and x.anulado_en is null`,
    [ocA.id],
  )
  comprobar(toma?.adquisicion_id === fUno.id && Math.abs(toma.monto - 100) < 0.005, `A · en la base, ${fUno.numero} tomó S/ 100.00 del pago de la OC A`)

  const seccion = await abrirPorPagar(p)
  const factura = p.locator(`#factura-${fUno.id}`)
  const anticipo = limpio(await factura.locator('[data-anticipo-de]').first().innerText().catch(() => ''))
  comprobar(anticipo.startsWith('Anticipo descontado') && anticipo.includes(ocA.nombre), `A · «Facturas por pagar»: ${fUno.numero} dice de qué OC salió: ${anticipo}`)
  comprobar(/anticipo descontado S\/ 100\.00/.test(limpio(await factura.innerText())), 'A · su cabecera suma «anticipo descontado S/ 100.00» aparte de lo pagado')
  const filaA = seccion.locator(`[data-compra-a-cuenta="${ocA.nombre}"]`)
  const adonde = limpio(await filaA.locator('[data-adonde-fue]').innerText().catch(() => ''))
  comprobar(adonde.includes(`Descontado de la ${fUno.numero}`), `A · la OC A dice adónde fue su pago: ${adonde}`)
  const textoA = limpio(await filaA.innerText())
  comprobar(!/Falta pagar/.test(textoA) || new RegExp(`Falta pagar S/ ${soles(ocA.total)}`).test(textoA), 'A · la OC A no baja lo que falta: la factura de esta OC llega sin esos 100')
  comprobar(/descontado en otras facturas S\/ 100\.00/.test(textoA), 'A · y dice «descontado en otras facturas S/ 100.00» junto a lo pagado')
  const porSuFactura = limpio(await filaA.locator('[data-descontado-en-otra]').innerText().catch(() => ''))
  comprobar(/que faltan, S\/ 100\.00 se pagan por la factura de esta OC/.test(porSuFactura), `A · y que esos 100 se pagan por su factura, no a cuenta: ${porSuFactura}`)
  await filaA.scrollIntoViewIfNeeded()
  await p.screenshot({ path: join(CAPTURAS, `24b-oc-adonde-fue-${ANCHO_A}.png`) })
  await factura.scrollIntoViewIfNeeded()
  await p.screenshot({ path: join(CAPTURAS, `24b-factura-anticipo-${ANCHO_A}.png`) })
  comprobar(errores.length === 0, `A · sin errores en la consola de la página${errores.length ? `: ${errores[0]}` : ''}`)
  await ctx.close()
}

// B. Tesorería paga a cuenta de la OC B lo que les queda a las facturas y 7 más: 7 quedan a cuenta.
{
  const restantes = await facturasDe(elegido.ruc, elegido.moneda)
  const importe = Math.round((restantes.reduce((t, f) => t + f.saldo, 0) + 7) * 100) / 100
  comprobar(ocB.por_pagar >= importe, `B · la OC B alcanza para pagar S/ ${soles(importe)} a cuenta (tope S/ ${soles(ocB.por_pagar)})`)
  const { p, ctx, errores } = await entrar(TESORERIA, ANCHO_B)
  const v = await abrirVentana(p, ocB.nombre, importe)
  comprobar(v.reparto.every((r) => /toma S\//.test(r)), `B · al escribir S/ ${soles(importe)}, cada factura toma su saldo`)
  comprobar(/quedan a cuenta S\/ 7\.00/.test(v.queda), `B · la ventana dice que 7 quedan a cuenta: ${v.queda}`)
  await v.d.screenshot({ path: join(CAPTURAS, `24b-ventana-queda-a-cuenta-${ANCHO_B}.png`) })
  await pagar(p, v.d, `24b-ventana-b-${ANCHO_B}.png`)
  const [libre] = await consulta(
    `select coalesce(sum(greatest(l.para_repartir - l.tomado_solo, 0)), 0)::float as sin from public.libre_de_los_pagos_de_compra($1) l`,
    [ocB.id],
  )
  comprobar(Math.abs((libre?.sin ?? 0) - 7) < 0.005, `B · en la base quedan S/ 7.00 sin descontar (${libre?.sin})`)
  const [lectura] = await comoPuesto(CONTABILIDAD, 'select monto::float as monto, oc from public.anticipos_sin_descontar() where orden_compra_id = $1', [ocB.id])
  comprobar(Math.abs((lectura?.monto ?? 0) - 7) < 0.005, 'B · Contabilidad lee esos 7 con su rol (anticipos_sin_descontar)')
  const seccion = await abrirPorPagar(p)
  const filaB = seccion.locator(`[data-compra-a-cuenta="${ocB.nombre}"]`)
  const adonde = limpio(await filaB.locator('[data-adonde-fue]').innerText().catch(() => ''))
  comprobar(/S\/ 7\.00 (siguen|quedan) a cuenta/.test(adonde), `B · la OC B dice cuánto sigue a cuenta: ${adonde}`)
  await filaB.scrollIntoViewIfNeeded()
  await p.screenshot({ path: join(CAPTURAS, `24b-oc-adonde-fue-${ANCHO_B}.png`) })
  // A 390 también la de A, para la captura del teléfono.
  await seccion.locator(`[data-compra-a-cuenta="${ocA.nombre}"]`).scrollIntoViewIfNeeded()
  await p.screenshot({ path: join(CAPTURAS, `24b-oc-a-${ANCHO_B}.png`) })
  await p.locator(`#factura-${fUno.id}`).scrollIntoViewIfNeeded()
  await p.screenshot({ path: join(CAPTURAS, `24b-factura-anticipo-${ANCHO_B}.png`) })
  const ancho = await p.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= ANCHO_B, `B · la página no se sale de costado a ${ANCHO_B} px (${ancho})`)
  comprobar(errores.length === 0, `B · sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await ctx.close()
}

// C. Contabilidad: su pendiente, y de qué OC salió cada anticipo.
for (const ancho of [ANCHO_A, ANCHO_B]) {
  const { p, ctx, errores } = await entrar(CONTABILIDAD, ancho)
  // Contabilidad entra en «Esperan su factura»: la OC que ya la tiene está en «Todas».
  await p.goto(`${BASE}/adquisiciones?situacion=todas`, { waitUntil: 'networkidle', timeout: 120000 })
  const fila = (oc) => p.locator(`[data-orden="${oc}"]:visible, [data-orden-telefono="${oc}"]:visible`).first()
  const sin = limpio(await fila(ocB.nombre).locator('[data-sin-descontar]').innerText().catch(() => ''))
  comprobar(/S\/ 7\.00 siguen sin descontar/.test(sin), `C ${ancho} · la OC B dice su pendiente: ${sin}`)
  await fila(ocB.nombre).scrollIntoViewIfNeeded()
  await p.screenshot({ path: join(CAPTURAS, `24b-contabilidad-pendiente-${ancho}.png`) })
  const [ocDeLaFactura] = await consulta(
    'select public.nombre_de_oc(o.numero, o.referencia) as nombre from public.adquisiciones a join public.ordenes_compra_materiales o on o.id = a.orden_compra_id where a.id = $1',
    [fUno.id],
  )
  if (ocDeLaFactura?.nombre) {
    const tomo = limpio(await fila(ocDeLaFactura.nombre).locator(`[data-tomo-anticipo-de="${ocA.nombre}"]`).innerText().catch(() => ''))
    comprobar(tomo.includes(`de la ${ocA.nombre}, otra OC del proveedor`), `C ${ancho} · la OC de ${fUno.numero} dice de qué OC tomó el anticipo: ${tomo}`)
  }
  await p.goto(`${BASE}/adquisiciones?vista=facturas#nuevo-comprobante`, { waitUntil: 'networkidle', timeout: 120000 })
  // En la lista de facturas, lo que la factura descontó de lo pagado a cuenta es el anticipo de la OC A, no un
  // «voucher de la boleta» (auditoría de diseño, cuarta vuelta).
  const anticipoEnLista = limpio(await p.locator(`[data-anticipo-de="${ocA.nombre}"]:visible`).first().innerText().catch(() => ''))
  comprobar(
    /^Anticipo descontado · lo pagó a cuenta la /.test(anticipoEnLista) && anticipoEnLista.includes(ocA.nombre),
    `C ${ancho} · en las facturas de Contabilidad, ${fUno.numero} dice que descontó el anticipo de la OC A: ${anticipoEnLista}`,
  )
  await p.locator('#adq-ruc').fill(elegido.ruc)
  const aviso = p.locator('[data-anticipo-del-proveedor]')
  await aviso.waitFor({ timeout: 10000 }).catch(() => {})
  const dice = limpio(await aviso.innerText().catch(() => ''))
  comprobar(dice.includes(ocB.nombre) && /S\/ 7\.00/.test(dice), `C ${ancho} · al escribir el RUC dice cuánto pagaron a cuenta y de qué OC: ${dice}`)
  await p.locator('input[name="total"]').fill('5')
  const conTotal = limpio(await aviso.innerText().catch(() => ''))
  comprobar(
    /queda pagada con lo pagado a cuenta, y S\/ 2\.00 siguen a cuenta/.test(conTotal),
    `C ${ancho} · con total 5 dice que queda pagada y S/ 2.00 siguen a cuenta: ${conTotal.slice(-120)}`,
  )
  await p.locator('input[name="total"]').fill('100')
  const conMas = limpio(await aviso.innerText().catch(() => ''))
  comprobar(/descuenta S\/ 7\.00 y le quedan S\/ 93\.00 por pagar/.test(conMas), `C ${ancho} · con total 100 descuenta 7 y le quedan 93`)
  await aviso.scrollIntoViewIfNeeded()
  await p.screenshot({ path: join(CAPTURAS, `24b-contabilidad-formulario-${ancho}.png`) })
  // La parcial de varias OC no toma lo pagado a cuenta (`facturas_a_cuenta_del_ruc`), y con lo pagado a cuenta de una
  // de ellas la base no la registra (`factura_que_no_toma_lo_pagado_a_cuenta`): la caja lo dice antes, con su motivo.
  const casilla = (oc) => p.locator(`input[name="ordenes_compra"][value="${oc.id}"]`)
  if ((await casilla(ocA).count()) && (await casilla(ocB).count())) {
    await casilla(ocA).check()
    await casilla(ocB).check()
    await p.locator(`input[name="parciales"][value="${ocA.id}"]`).check()
    const parcial = limpio(await aviso.innerText().catch(() => ''))
    comprobar(
      /Así no se puede registrar: Tesorería pagó a cuenta de la .*una factura parcial de varias OC no le puede descontar/.test(parcial) &&
        !/queda pagada|lo descuenta sola|descuenta S\//.test(parcial),
      `C ${ancho} · la parcial de dos OC no promete el descuento y dice lo que dirá la base: ${parcial.slice(-160)}`,
    )
    // La A ya no tiene nada a cuenta (lo descontó entero otra factura), pero su pago sigue vigente: con otra OC del
    // proveedor y marcada parcial, la base tampoco la registra, y la caja lo dice antes (P1 de diseño, cuarta vuelta).
    const otra = p.locator(`input[name="ordenes_compra"]:not([disabled]):not([value="${ocA.id}"]):not([value="${ocB.id}"])`).first()
    if (await otra.count()) {
      await casilla(ocB).uncheck()
      await otra.check()
      await p.locator(`input[name="parciales"][value="${ocA.id}"]`).check()
      const sinLibre = limpio(await p.locator('[data-antes-de-registrar="no-entra"]').innerText({ timeout: 5000 }).catch(() => ''))
      comprobar(
        sinLibre.includes(`Tesorería pagó a cuenta de la ${ocA.nombre}, y una factura parcial de varias OC`),
        `C ${ancho} · con el pago de la A ya descontado, la parcial de dos OC dice lo que dirá la base: ${sinLibre.slice(0, 120)}`,
      )
      await otra.uncheck()
      await casilla(ocB).check()
    } else console.log(`  (C ${ancho} · el proveedor no tiene una tercera OC por facturar: no se mira la parcial con el pago ya descontado)`)
    await p.locator(`input[name="parciales"][value="${ocA.id}"]`).uncheck()
    const entera = limpio(await aviso.innerText().catch(() => ''))
    comprobar(!/no lo descuenta/.test(entera), `C ${ancho} · sin marcarla parcial vuelve a decir que lo descuenta: ${entera.slice(-120)}`)
    // Solo la B, con sus 7 a cuenta, por 5 y sin marcarla parcial: la base no la registraría así, y la caja lo dice
    // antes con el mismo motivo, en vez de prometer «queda pagada».
    await casilla(ocA).uncheck()
    await p.locator('input[name="total"]').fill('5')
    const noEntra = p.locator('[data-antes-de-registrar="no-entra"]')
    await noEntra.waitFor({ timeout: 10000 }).catch(() => {})
    const motivo = limpio(await noEntra.innerText().catch(() => ''))
    comprobar(/Así no se puede registrar: .*márcala como parcial/.test(motivo), `C ${ancho} · por menos que su anticipo, dice lo que dirá la base: ${motivo.slice(0, 160)}`)
    comprobar(!/queda pagada/.test(limpio(await aviso.innerText().catch(() => ''))), `C ${ancho} · y ya no promete «queda pagada»`)
  } else comprobar(false, `C ${ancho} · las OC A y B se ofrecen para marcarlas en la factura`)
  comprobar(errores.length === 0, `C ${ancho} · sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await ctx.close()
}

await nav.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
