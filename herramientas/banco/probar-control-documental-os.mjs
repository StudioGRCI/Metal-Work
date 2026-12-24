/**
 * Clic real sobre la OS con la cuenta del proveedor y su control documental
 * (migración 20261212140000, pedidos 16 y 17 de Administración), con la cuenta
 * de cada puesto (nunca ADMIN):
 *
 *   1. Logística emite una OS a un proveedor nuevo sin cuenta bancaria.
 *   2. Gerencia la ve en Aprobación con el aviso de que no tiene cuenta y, en
 *      vez de «Aprobar», «Aprobar sin la cuenta» con su motivo (regla 28, que
 *      desde la migración 20261225100000 avisa y ya no frena). Sin motivo no
 *      sale, ni en la pantalla ni en la base. El camino con motivo entero lo
 *      recorre `probar-compras-sin-esperar.mjs`.
 *   3. Logística le agrega la cuenta en el padrón: Gerencia ve la cuenta y la
 *      aprueba con un clic.
 *   4. Logística ve en Órdenes de servicio la cuenta bajo el proveedor y el
 *      control documental: la OS aprobada, lo que falta, y marca la guía como
 *      «No aplica» y la vuelve a pedir; la base lo anota con su nombre.
 *   5. En el teléfono (390 px) la fila sigue diciendo la cuenta y los documentos.
 *
 * Al final, aunque algo falle, la OS queda anulada.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_CHROMIUM.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { abrir, recargar } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  logistica: 'logistica.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
}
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

/** Corre `sql` con la cuenta del puesto y `set local role authenticated`. */
async function comoPuesto(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from usuarios where correo = $1', [correo])
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
      JSON.stringify({ sub: id, role: 'authenticated' }),
      id,
    ])
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const contexto = await navegador.newContext({ viewport, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

const sello = Date.now().toString().slice(-6)
let ruc
while (!ruc) {
  const prefijo = `20${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
  ;[ruc] = await consulta(
    `select n from (select $1 || d as n from generate_series(0, 9) d) x
      where public.ruc_es_valido(n) and not exists (select 1 from proveedores p where p.numero_documento = n) limit 1`,
    [prefijo],
  )
}
const PROVEEDOR = `SERVICIOS SIN CUENTA ${sello} S.A.C.`
const [{ id: proveedor }] = await consulta(
  `insert into proveedores (numero_documento, razon_social, direccion, telefono, de_logistica)
   values ($1, $2, 'Av. de prueba 417, Trujillo', '999 417 417', true) returning id`,
  [ruc.n, PROVEEDOR],
)
const [modelo] = await consulta(`select codigo_interno, area_id from ordenes_servicio where codigo_interno is not null order by creado_en desc limit 1`)
const OS = randomUUID()
let numero = null

try {
  // ------------------------------------------------------------------ 1. Logística emite
  await comoPuesto(
    CUENTAS.logistica,
    `select public.emitir_orden_servicio($1, $2, null, $3, $4, 'Rolado de dos planchas de 4 mm según plano, prueba del control', null,
                                         null, null, 'PEN', 2000, 'CONTADO', 0, '037', null)`,
    [OS, proveedor, modelo.area_id, modelo.codigo_interno],
  )
  ;[{ numero }] = await consulta('select numero from ordenes_servicio where id = $1', [OS])
  console.log(`  · ${numero} de ${PROVEEDOR}`)

  // ------------------------------------------------------------------ 2. Gerencia: sin cuenta, no se aprueba sin un motivo
  const g = await entrar(CUENTAS.gerencia)
  await abrir(g.pagina, `${BASE}/compras/aprobacion`)
  const tarjeta = g.pagina.locator(`[id="OS-${OS}"]`)
  await tarjeta.waitFor({ timeout: 15000 })
  const aviso = tarjeta.locator('[data-sin-cuenta-proveedor]')
  comprobar((await aviso.count()) === 1, `Gerencia ve que ${numero} no tiene cuenta: «${limpio(await aviso.textContent().catch(() => ''))}»`)
  // La regla 28 pasó de «Frena» a «Avisa» (migración 20261225100000, 2026-12-18): el botón ya no va apagado, pide el motivo.
  const [{ modo }] = await consulta(`select modo from reglas_entre_areas where codigo = 'CUENTA_BANCARIA_PARA_APROBAR'`)
  comprobar(modo === 'AVISA' && limpio(await aviso.textContent()).includes('puedes aprobarla igual con un motivo'),
    `el aviso dice que se puede aprobar con un motivo (la regla 28 está en ${modo})`)
  const aprobar = tarjeta.locator('[data-aprobar]')
  comprobar((await aprobar.count()) === 1 && limpio(await aprobar.textContent()) === 'Aprobar sin la cuenta' && (await aprobar.isEnabled()),
    `en vez de «Aprobar» va «${limpio(await aprobar.textContent())}», encendido`)
  const motivo = tarjeta.getByLabel('Por qué la apruebas sin la cuenta')
  comprobar(((await motivo.getAttribute('aria-describedby')) ?? '').split(/\s+/).includes(await aviso.getAttribute('id')), 'y su motivo nombra el aviso que dice por qué')
  const sigueSinAprobar = async () => (await consulta('select aprobacion from ordenes_servicio where id = $1', [OS]))[0].aprobacion === 'POR_APROBAR'
  await aprobar.click()
  await g.pagina.waitForTimeout(800)
  comprobar((await motivo.evaluate((e) => e.validity.valueMissing)) && (await sigueSinAprobar()), 'sin escribir el motivo no se envía')
  await motivo.fill('          ')
  await aprobar.click()
  const pide = tarjeta.locator('[role="alert"]', { hasText: /por qué/i }).first()
  await pide.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await pide.count()) === 1 && (await sigueSinAprobar()), `con el motivo en blanco, el servidor lo pide: «${limpio(await pide.textContent().catch(() => ''))}»`)
  await motivo.fill('')
  await tarjeta.scrollIntoViewIfNeeded()
  await tarjeta.screenshot({ path: `${CAPTURAS}/os-sin-cuenta-1440.png` })
  await g.pagina.setViewportSize({ width: 390, height: 844 })
  await tarjeta.scrollIntoViewIfNeeded()
  comprobar((await aviso.isVisible()) && (await motivo.isVisible()) && (await aprobar.isVisible()), 'en el teléfono también se ven el aviso, el motivo y «Aprobar sin la cuenta»')
  await tarjeta.screenshot({ path: `${CAPTURAS}/os-sin-cuenta-390.png` })
  let rechazo = ''
  try {
    await comoPuesto(CUENTAS.gerencia, 'select public.aprobar_orden_servicio($1)', [OS])
  } catch (e) {
    rechazo = e.message
  }
  comprobar(rechazo.includes('no tiene una cuenta bancaria'), `la base tampoco la aprueba sin motivo: «${rechazo}»`)

  // ------------------------------------------------------------------ 3. Logística agrega la cuenta; Gerencia aprueba
  await comoPuesto(CUENTAS.logistica, `select public.guardar_cuentas_proveedor($1, $2::jsonb)`, [
    proveedor,
    JSON.stringify([{ banco: 'BCP', numero_cuenta: `19${sello}0417`, titular: PROVEEDOR, moneda: 'PEN' }]),
  ])
  await recargar(g.pagina)
  await tarjeta.waitFor({ timeout: 15000 })
  const linea = tarjeta.locator('[data-cuenta-proveedor]')
  comprobar((await tarjeta.locator('[data-sin-cuenta-proveedor]').count()) === 0, 'con la cuenta, el aviso se va')
  const textoCuenta = limpio(await linea.textContent().catch(() => ''))
  comprobar(textoCuenta.includes(`19${sello}0417`) || textoCuenta.includes('registrada'), `Gerencia ve la cuenta: «${textoCuenta}»`)
  comprobar((await tarjeta.locator('[data-aprobar]').isEnabled()) && limpio(await tarjeta.locator('[data-aprobar]').textContent()) === 'Aprobar' && (await motivo.count()) === 0,
    'y se aprueba con «Aprobar», sin pedir motivo')
  await tarjeta.locator('[data-aprobar]').click()
  await tarjeta.locator('[data-decidida]').waitFor({ timeout: 15000 }).catch(() => {})
  const [{ aprobacion }] = await consulta('select aprobacion from ordenes_servicio where id = $1', [OS])
  comprobar(aprobacion === 'APROBADA', `con un clic queda ${aprobacion}`)
  comprobar(g.errores.length === 0, `sin errores en la consola de Gerencia (${g.errores.join(' | ')})`)
  await g.contexto.close()

  // ------------------------------------------------------------------ 4. Logística: cuenta y control documental
  const l = await entrar(CUENTAS.logistica)
  await abrir(l.pagina, `${BASE}/compras/servicios`)
  const fila = l.pagina.locator(`[data-servicio="${numero}"]`).first()
  await fila.waitFor({ timeout: 15000 })
  const cuentaFila = limpio(await fila.textContent())
  comprobar(cuentaFila.includes(`19${sello}0417`), 'la fila dice la cuenta del proveedor')
  const control = fila.locator(`[data-control-documental="${numero}"]`)
  comprobar((await control.count()) === 1, `la fila lleva su control documental: «${limpio(await control.locator('summary').textContent().catch(() => ''))}»`)
  await control.locator('summary').click()
  const estado = async (clave) => fila.locator(`[data-punto-documental="${clave}"]`).getAttribute('data-estado')
  comprobar((await estado('aprobada')) === 'TIENE', 'la OS aprobada cuenta como hecha')
  comprobar((await estado('conformidad')) === 'FALTA', 'falta la conformidad del supervisor')
  comprobar((await estado('comprobante')) === 'FALTA', 'falta la factura')
  comprobar((await estado('guia')) === 'FALTA', 'la guía se pide mientras no se diga que no aplica')
  comprobar((await estado('detraccion')) === 'FALTA', 'la OS afecta pide el voucher de la detracción')

  await fila.locator('[data-punto-documental="guia"] [data-marcar-no-aplica="GUIA"]').click()
  await fila.locator('[data-punto-documental="guia"][data-estado="NO_APLICA"]').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await estado('guia')) === 'NO_APLICA', 'tras «No aplica», la guía queda como que no aplica')
  const [marca] = await consulta(
    `select n.no_aplica, u.correo from documentos_servicio_no_aplican n join usuarios u on u.id = n.marcado_por
      where n.orden_servicio_id = $1 and n.documento = 'GUIA'`,
    [OS],
  )
  comprobar(marca?.no_aplica === true && marca?.correo === CUENTAS.logistica, `la base lo anota a nombre de Logística (${JSON.stringify(marca)})`)
  await l.pagina.screenshot({ path: `${CAPTURAS}/os-control-1440.png`, fullPage: false })

  await fila.locator('[data-punto-documental="guia"] [data-marcar-no-aplica="GUIA"]').click()
  await fila.locator('[data-punto-documental="guia"][data-estado="FALTA"]').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await estado('guia')) === 'FALTA', 'tras «Sí aplica», la guía se vuelve a pedir')
  const [otra] = await consulta(`select no_aplica from documentos_servicio_no_aplican where orden_servicio_id = $1 and documento = 'GUIA'`, [OS])
  comprobar(otra?.no_aplica === false, 'y la base la deja pedida, sin borrar la marca')
  comprobar(l.errores.length === 0, `sin errores en la consola de Logística (${l.errores.join(' | ')})`)
  await l.contexto.close()

  // ------------------------------------------------------------------ 5. En el teléfono
  const t = await entrar(CUENTAS.logistica, { width: 390, height: 844 })
  await abrir(t.pagina, `${BASE}/compras/servicios`)
  const filaT = t.pagina.locator(`[data-servicio="${numero}"]`).first()
  await filaT.waitFor({ timeout: 15000 })
  comprobar(limpio(await filaT.textContent()).includes(`19${sello}0417`), 'en el teléfono la fila también dice la cuenta')
  comprobar((await filaT.locator('[data-control-documental]').isVisible()), 'y el control documental se ve')
  const sobra = await t.pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `la página no se sale de costado a 390 (sobran ${sobra} px)`)
  await t.pagina.screenshot({ path: `${CAPTURAS}/os-control-390.png`, fullPage: false })
  await t.contexto.close()
} catch (e) {
  fallas.push(e.message)
  console.error(e)
} finally {
  await comoPuesto(CUENTAS.logistica, `select public.avanzar_orden_servicio($1, 'ANULADA', 'Prueba del banco del control documental')`, [OS]).catch((e) =>
    console.error('No se pudo anular la OS de la prueba:', e.message),
  )
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} fallaron.` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
