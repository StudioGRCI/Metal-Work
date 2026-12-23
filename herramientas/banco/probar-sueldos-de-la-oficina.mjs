/**
 * Clic real sobre los sueldos de la oficina, de RR. HH. a la caja (migración
 * 20270124100000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. RR. HH. registra el sueldo de una quincena: si los días ya pasaron, el
 *      formulario pide decir si ya se depositó, y lo pide otra vez con otros días.
 *      Entra al costeo como antes y su fila dice «Por pagar en Tesorería».
 *   2. Tesorería lo encuentra en su Dashboard, en el aviso (que baja a su fila) y
 *      en «Sueldos de la oficina», con la cuenta de la persona, que la ventana
 *      repite. El monto sale vacío: lo que se deposita casi nunca es el sueldo
 *      entero, y no deja poner más; tres toques registran un pago, por menos que el
 *      sueldo (se le retuvo la ONP), y el egreso sale en la caja sin el nombre.
 *   3. RR. HH. recibe el aviso, ve el día y lo depositado en Pagos de la oficina
 *      y en la hoja de la persona, y ya no puede anular ese sueldo.
 *   4. El sueldo que Tesorería ya había anotado a mano se marca «Es este que ya
 *      anoté»: la cuenta no se mueve otra vez.
 *   5. Tesorería anula su pago con su motivo: se va su egreso y el sueldo vuelve
 *      a quedar por pagar; RR. HH. ya puede anularlo, sale de la lista y a
 *      Tesorería le llega que ya no se paga.
 *   6. El sueldo del mes pasado, que ya se depositó, no le llega a Tesorería.
 *   7. Quien cobra con recibo por honorarios: de unos días que ya pasaron también se
 *      pregunta. Si los paga su recibo, van solo para el costeo, no cuentan como
 *      pagados en su hoja ni en su perfil, y al dejar de emitir sin recibo de esos
 *      días lo avisan su fila y la pantalla de los otros meses. Si ya se depositaron,
 *      el recibo de esos días se rechaza. El recibo que paga una parte se dice antes
 *      de enviar, y la base también dice cuáles.
 *   8. Gerencia ve el egreso en la caja, sin el nombre ni enlace, y no entra a la
 *      pantalla; en el teléfono nada se sale de ancho.
 *
 * La persona, su cuenta y la cuenta del banco las crea el script, distintas en
 * cada corrida; al final, aunque algo falle, la deja de baja y con lo suyo
 * anulado. Variables: BANCO_CLAVE, BASE, CAPTURAS, BANCO_BASE, BANCO_CHROMIUM.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = Object.fromEntries(['rrhh', 'tesoreria', 'gerencia'].map((p) => [p, `${p}.local@metalwork.test`]))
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
const soles = (n) => `S/ ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const corta = (dia) => dia.split('-').reverse().join('/')

// ---------------------------------------------------------------- siembra
const SUFIJO = String(100000 + (Date.now() % 900000))
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
const mes = hoy.slice(0, 7)
const mesPasado = new Date(Date.parse(`${mes}-01T12:00:00Z`) - 86_400_000).toISOString().slice(0, 7)
const ids = Object.fromEntries((await consulta(`select correo, id from usuarios where correo = any($1)`, [Object.values(CUENTAS)])).map((f) => [f.correo, f.id]))
const de = (puesto) => {
  if (!ids[CUENTAS[puesto]]) throw new Error(`Falta la cuenta ${CUENTAS[puesto]} en la base del banco.`)
  return ids[CUENTAS[puesto]]
}

const BANCO = `Banco de sueldos ${SUFIJO}`
const { id: caja } = await una(
  `insert into cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
   values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 20000, $2::date - 60, $3) returning id`,
  [BANCO, hoy, de('tesoreria')],
)
const NOMBRES = 'Secretaria'
const APELLIDOS = `Banco ${SUFIJO}`
const { id: persona } = await una(
  `insert into trabajadores (nombres, apellidos, dni, cargo, area_id, planilla, fecha_ingreso, creado_por)
   values ($1, $2, $3, 'Secretaria', (select id from areas order by (codigo = 'ADM') desc, codigo limit 1), 'ADMINISTRATIVA', $4::date, $5) returning id`,
  [NOMBRES, APELLIDOS, `7${SUFIJO}0`.slice(0, 8), `${mesPasado}-01`, de('rrhh')],
)
// Otra persona, que cobra con recibo por honorarios.
const { id: conRecibo } = await una(
  `insert into trabajadores (nombres, apellidos, dni, cargo, area_id, planilla, fecha_ingreso, creado_por)
   values ('Asistente', $1, $2, 'Asistente', (select id from areas order by (codigo = 'ADM') desc, codigo limit 1), 'ADMINISTRATIVA', $3::date, $4) returning id`,
  [`Honorarios ${SUFIJO}`, `8${SUFIJO}0`.slice(0, 8), `${mesPasado}-01`, de('rrhh')],
)
const { ruc: RUC } = await una(`select $1::text || d as ruc from generate_series(0, 9) d where public.ruc_es_valido($1::text || d) limit 1`, [`10${`8${SUFIJO}0`.slice(0, 8)}`])
const recibo = randomUUID()
const CUENTA = `191-${SUFIJO}`
await consulta(`insert into trabajador_cuentas (trabajador_id, banco, tipo_cuenta, numero_cuenta) values ($1, 'BCP', 'AHORROS', $2)`, [persona, CUENTA])
console.log(`Sembrado ${SUFIJO}: ${APELLIDOS}, ${BANCO}`)

/** Corre `sql` con la cuenta del puesto y `set local role authenticated`. */
async function comoPuesto(puesto, sql, valores = []) {
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
      JSON.stringify({ sub: de(puesto), role: 'authenticated' }), de(puesto),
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
const emite = (si) => comoPuesto('rrhh', `select public.rrhh_guardar_rxh_trabajador($1, $2, 900, 'MENSUAL', false, $3)`, [conRecibo, RUC, si])
await emite(true)
/** El PDF de un recibo, ya subido. */
async function subirPdf() {
  const ruta = `${conRecibo}/${randomUUID()}.pdf`
  await consulta(`insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ('rxh-personal', $1, $2::uuid, $2::text, '{"mimetype": "application/pdf", "size": 2048}')`, [ruta, de('rrhh')])
  return ruta
}
const enLaCuenta = () => una(`select count(*)::int as cuantos, coalesce(sum(case tipo when 'INGRESO' then monto else -monto end), 0)::float as neto from movimientos_caja where caja_id = $1 and anulado_en is null`, [caja])
const depositos = (pago) => consulta(`select id, monto::float, fecha_pago::text, operacion, anulado_en is not null as anulado, motivo_anulacion from oficina_pagos_tesoreria where pago_id = $1 order by creado_en`, [pago])
const avisosDe = (puesto, titulo) => consulta(`select id, titulo, cuerpo, ruta, origen_id, leida_en is not null as leida from notificaciones where usuario_id = $1 and titulo = $2 order by creado_en desc`, [de(puesto), titulo])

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
  return { pagina, contexto }
}
const ventana = (pagina) => pagina.locator('[role="dialog"]')
const cerrada = (pagina) => ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
async function retratar(pagina, nombre, entera = false) {
  await pagina.waitForTimeout(350)
  await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: entera })
}
const tresToques = (boton) => boton.evaluate((b) => { b.click(); b.click(); b.click() })
const cabe = async (pagina, donde) => {
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `${donde}: en el teléfono mide ${ancho} px de ancho`)
}

const PERSONA = `${APELLIDOS}, ${NOMBRES}`.toUpperCase()
let quincena
try {
  // ============================================ 1. RR. HH. registra el sueldo
  {
    const { pagina, contexto } = await abrir('rrhh')
    await pagina.goto(`${BASE}/rrhh/pagos-oficina`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Registrar pago' }).click()
    const v = ventana(pagina)
    await v.locator('select[name="trabajador_id"]').selectOption(persona)
    await v.getByLabel('Cada cuánto se le paga').selectOption('QUINCENA')
    await v.locator('input[name="desde"]').fill(`${mes}-01`)
    await v.locator('input[name="monto"]').fill('1200')
    await v.locator('input[name="aportes"]').fill('108')
    const deposito = v.locator('select[name="deposito"]')
    const hasta = await v.locator('input[name="hasta"]').inputValue()
    if (hasta < hoy) {
      comprobar((await deposito.inputValue()) === '' && limpio(await v.innerText()).includes('Esos días ya pasaron'), 'de unos días que ya pasaron no supone nada: pide decir si ya se depositó')
      await deposito.selectOption('hecho')
      await v.locator('input[name="desde"]').fill(`${mes}-02`)
      comprobar((await deposito.inputValue()) !== 'hecho', 'con otros días, lo elegido no se queda: se pregunta otra vez')
      await v.locator('input[name="desde"]').fill(`${mes}-01`)
      await deposito.selectOption('falta')
    }
    comprobar((await deposito.inputValue()) === 'falta' && limpio(await v.innerText()).includes('A Tesorería le llega el aviso para depositarlo'), 'lo que falta depositar dice que a Tesorería le llega el aviso')
    await tresToques(v.getByRole('button', { name: 'Registrar', exact: true }))
    const verde = pagina.getByRole('status').filter({ hasText: 'Pago registrado' })
    await verde.waitFor()
    comprobar(limpio(await verde.innerText()).includes('Tesorería recibe el aviso para depositarlo'), `y el aviso verde lo repite: «${limpio(await verde.innerText())}»`)
    const suyos = await consulta(`select id, monto::float, como_se_paga from oficina_pagos where trabajador_id = $1`, [persona])
    quincena = suyos[0]?.id
    comprobar(suyos.length === 1 && suyos[0].monto === 1200 && suyos[0].como_se_paga === 'TESORERIA', `tres toques, un sueldo, y lo paga Tesorería (${JSON.stringify(suyos)})`)
    const fila = pagina.locator(`tr[data-fila-de="${quincena}"]`)
    await fila.waitFor()
    comprobar(limpio(await fila.innerText()).includes('Por pagar en Tesorería'), `su fila dice en qué va: «${limpio(await fila.innerText())}»`)
    comprobar((await fila.getByRole('button', { name: /Anular/ }).count()) === 1, 'mientras no se paga, RR. HH. lo puede anular')
    comprobar((await una(`select count(*)::int as n from movimientos_caja where origen = 'PAGO_OFICINA' and origen_id = $1`, [quincena])).n === 0 && (await enLaCuenta()).cuantos === 0, 'registrarlo todavía no mueve la caja')
    await contexto.close()
  }

  // ============================================ 2. Tesorería lo paga
  const AVISO = `Sueldo de la oficina por pagar: ${PERSONA}`
  {
    const { pagina, contexto } = await abrir('tesoreria')
    const [aviso] = await avisosDe('tesoreria', AVISO)
    comprobar(aviso?.ruta === '/tesoreria/sueldos-oficina' && aviso.origen_id === quincena && !aviso.leida, `a Tesorería le llega el aviso: «${aviso?.titulo} · ${aviso?.cuerpo}»`)
    await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
    const [{ tesoreria_sueldos_por_pagar: cuantos }] = await comoPuesto('tesoreria', 'select public.tesoreria_sueldos_por_pagar()')
    comprobar(new RegExp(`${cuantos} sueldos? de la oficina por pagar`).test(limpio(await pagina.locator('main').innerText())), `el Dashboard dice «${cuantos} sueldo(s) de la oficina por pagar», como la base`)
    comprobar((await pagina.locator('nav a[href="/tesoreria/sueldos-oficina"]').count()) > 0, 'y está en su menú')
    await pagina.goto(`${BASE}/avisos`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: new RegExp(APELLIDOS, 'i') }).or(pagina.getByRole('link', { name: new RegExp(APELLIDOS, 'i') })).first().click()
    await pagina.waitForURL((u) => u.pathname === '/tesoreria/sueldos-oficina')
    const fila = pagina.locator(`li[data-sueldo="${quincena}"]`)
    await fila.waitFor()
    await pagina.waitForTimeout(600)
    comprobar(await fila.evaluate((f) => { const r = f.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight }), 'el aviso abre la pantalla con su fila a la vista')
    const texto = limpio(await fila.innerText())
    comprobar(texto.includes(PERSONA) && texto.includes(`BCP · ${CUENTA}`) && texto.includes(soles(1200)) && texto.includes(`del 01/${mes.slice(5)}/${mes.slice(0, 4)}`), `la fila dice a quién, qué días, cuánto y a qué cuenta: «${texto}»`)
    const [{ total }] = await comoPuesto('tesoreria', `select sum(monto)::float as total from public.tesoreria_sueldos_de_la_oficina() where not pagado`)
    comprobar(limpio(await pagina.locator('[data-total-por-pagar]').innerText()).includes(soles(total)), `arriba, el total por pagar de la base (${soles(total)})`)
    await retratar(pagina, 'sueldos-por-pagar-1440')

    await fila.locator('[data-pagar-sueldo]').click()
    const v = ventana(pagina)
    await v.waitFor()
    const monto = v.locator('input[name="monto"]')
    comprobar((await monto.inputValue()) === '' && limpio(await v.innerText()).includes(`Su sueldo es ${soles(1200)}`), 'el monto sale vacío, con su sueldo al lado')
    comprobar(limpio(await v.locator('[data-a-donde-va]').innerText()) === `A su cuenta: BCP · ${CUENTA}`, 'la ventana repite a qué cuenta va')
    await v.locator('select[name="caja_id"]').selectOption(caja)
    await monto.fill('1200.01')
    comprobar(!(await monto.evaluate((m) => m.checkValidity())), 'más que su sueldo no se puede')
    await v.getByRole('button', { name: 'Registrar el pago' }).click()
    await pagina.waitForTimeout(500)
    comprobar((await v.isVisible()) && (await depositos(quincena)).length === 0, 'y no se envía')
    await monto.fill('1044')
    await v.locator('input[name="operacion"]').fill(`77${SUFIJO}`)
    await retratar(pagina, 'pagar-sueldo-1440')
    await tresToques(v.getByRole('button', { name: 'Registrar el pago' }))
    await cerrada(pagina)
    const pagos = await depositos(quincena)
    comprobar(pagos.length === 1 && pagos[0].monto === 1044 && pagos[0].fecha_pago === hoy && pagos[0].operacion === `77${SUFIJO}`, `tres toques, un pago: ${JSON.stringify(pagos)}`)
    const egresos = await consulta(`select tipo, monto::float, fecha::text, descripcion from movimientos_caja where origen = 'PAGO_OFICINA' and origen_id = $1 and anulado_en is null`, [pagos[0]?.id])
    comprobar(egresos.length === 1 && egresos[0].tipo === 'EGRESO' && egresos[0].monto === 1044 && egresos[0].fecha === hoy, `la cuenta baja lo que se depositó: ${JSON.stringify(egresos)}`)
    comprobar(egresos.length === 1 && !egresos[0].descripcion.includes(SUFIJO), 'y el egreso no dice de quién es')
    comprobar((await avisosDe('tesoreria', AVISO)).every((a) => a.leida), 'el aviso de Tesorería queda atendido')
    comprobar(limpio(await pagina.locator('body').innerText()).includes(`Recursos Humanos recibe el aviso`), 'la pantalla dice que Recursos Humanos recibe el aviso')
    await pagina.locator(`li[data-sueldo="${quincena}"]`).waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
    comprobar((await pagina.locator(`li[data-sueldo="${quincena}"]`).count()) === 0, 'sale de «Por pagar»')

    await pagina.goto(`${BASE}/tesoreria/sueldos-oficina?ver=pagados`, { waitUntil: 'networkidle' })
    const pagada = limpio(await pagina.locator(`li[data-sueldo="${quincena}"]`).innerText())
    comprobar(pagada.includes(`Pagado el ${corta(hoy)}`) && pagada.includes(soles(1044)) && pagada.includes(`de ${soles(1200)} de sueldo`) && pagada.includes(BANCO) && !pagada.includes(CUENTA),
      `en «Pagados» dice cuándo, cuánto y de qué cuenta salió: «${pagada}»`)
    await retratar(pagina, 'sueldos-pagados-1440')
    await pagina.goto(`${BASE}/tesoreria/caja-diaria?fecha=${hoy}`, { waitUntil: 'networkidle' })
    const enCaja = pagina.locator(`#cuenta-${caja} tr`, { hasText: 'Pago de un sueldo de la oficina' })
    comprobar((await enCaja.count()) === 1 && (await pagina.locator(`#cuenta-${caja} a[href="/tesoreria/sueldos-oficina?ver=pagados"]`).count()) >= 1, `en Caja diaria sale el egreso, con el enlace a donde se anula: «${limpio(await enCaja.first().innerText())}»`)
    await contexto.close()
  }

  // ============================================ 3. RR. HH. ve que se pagó
  {
    const { pagina, contexto } = await abrir('rrhh')
    const [aviso] = await avisosDe('rrhh', `Sueldo de la oficina pagado: ${PERSONA}`)
    comprobar(aviso?.cuerpo.includes(`Tesorería lo depositó el ${corta(hoy)}`), `a RR. HH. le llega el aviso: «${aviso?.titulo} · ${aviso?.cuerpo}»`)
    await pagina.goto(`${BASE}${aviso?.ruta}`, { waitUntil: 'networkidle' })
    const fila = pagina.locator(`tr[data-fila-de="${quincena}"]`)
    const texto = limpio(await fila.innerText())
    comprobar(texto.includes(`Pagado el ${corta(hoy)}`) && texto.includes(`se depositó ${soles(1044)}`), `su fila dice cuándo y cuánto se depositó: «${texto}»`)
    comprobar((await fila.getByRole('button', { name: /Anular/ }).count()) === 0, 'y ya no ofrece anularlo')
    await retratar(pagina, 'rrhh-pagos-oficina-1440')
    const rechazo = await comoPuesto('rrhh', `select public.rrhh_anular_pago_oficina($1, 'Prueba del banco: no debe entrar')`, [quincena]).then(() => 'entró', (e) => e.message)
    comprobar(rechazo.startsWith('Tesorería ya pagó este sueldo'), `la base tampoco lo deja: «${rechazo}»`)
    await pagina.goto(`${BASE}/rrhh/personal/${persona}?ver=pagos`, { waitUntil: 'networkidle' })
    const hoja = limpio(await pagina.locator('[data-hoja-persona]').innerText())
    comprobar(hoja.includes(`Pagado el ${corta(hoy)}`) && hoja.includes(soles(1200)), `la hoja de la persona también lo dice: «${hoja.slice(0, 420)}»`)
    await contexto.close()
  }

  // ============================================ 4. El que Tesorería ya había anotado a mano
  const [{ rrhh_registrar_pago_oficina: segunda }] = await comoPuesto('rrhh', `select public.rrhh_registrar_pago_oficina(gen_random_uuid(), $1, $2::date, $2::date + 1, 160, 0, null)`, [persona, `${mes}-16`])
  const { id: aMano } = await una(
    `insert into movimientos_caja (caja_id, fecha, tipo, monto, descripcion, registrado_por) values ($1, $2::date, 'EGRESO', 160, $3, $4) returning id`,
    [caja, hoy, `Sueldo de la secretaria ${SUFIJO}`, de('tesoreria')],
  )
  {
    const { pagina, contexto } = await abrir('tesoreria', TELEFONO)
    await pagina.goto(`${BASE}/tesoreria/sueldos-oficina`, { waitUntil: 'networkidle' })
    await cabe(pagina, 'Sueldos de la oficina')
    await retratar(pagina, 'sueldos-por-pagar-390', true)
    const antes = await enLaCuenta()
    await pagina.locator(`[data-pagar-sueldo="${segunda}"]`).click()
    const v = ventana(pagina)
    await v.waitFor()
    await v.locator('select[name="caja_id"]').selectOption(caja)
    await v.locator('input[name="monto"]').fill('160')
    const suyo = v.locator(`input[name="ya_anotado"][value="${aMano}"]`)
    await suyo.waitFor()
    comprobar(limpio(await v.locator('[data-ya-anotado]').innerText()).startsWith('Ya anotaste a mano un egreso igual en esta cuenta'), 'el egreso igual que ya anotó a mano se pregunta')
    await suyo.check()
    await cabe(pagina, 'la ventana del pago')
    await v.locator('[data-ya-anotado]').scrollIntoViewIfNeeded()
    await retratar(pagina, 'sueldo-ya-anotado-390')
    await tresToques(v.getByRole('button', { name: 'Registrar el pago' }))
    await cerrada(pagina)
    const ahora = await enLaCuenta()
    const [pago] = await depositos(segunda)
    const tomado = await una(`select origen, origen_id, detalle from caja_movimientos_reconocidos where movimiento_id = $1 and anulado_en is null`, [aMano])
    comprobar(antes.cuantos === ahora.cuantos && antes.neto === ahora.neto && tomado?.origen === 'PAGO_OFICINA' && tomado.origen_id === pago?.id, `la cuenta no se mueve otra vez (${antes.neto} → ${ahora.neto}) y el egreso queda como este pago («${tomado?.detalle}»)`)
    comprobar(tomado && !new RegExp(APELLIDOS, 'i').test(tomado.detalle), 'sin el nombre de la persona')
    await contexto.close()
  }

  // ============================================ 5. Anular, de Tesorería a RR. HH.
  {
    const { pagina, contexto } = await abrir('tesoreria')
    await pagina.goto(`${BASE}/tesoreria/sueldos-oficina?ver=pagados`, { waitUntil: 'networkidle' })
    const [pago] = await depositos(quincena)
    await pagina.locator(`[data-anular-pago-sueldo="${pago.id}"]`).click()
    const v = ventana(pagina)
    await v.locator('textarea[name="motivo"]').fill('Corto')
    await v.getByRole('button', { name: 'Anular', exact: true }).click()
    await pagina.waitForTimeout(400)
    comprobar(!(await depositos(quincena))[0].anulado, 'con un motivo de menos de diez letras no se anula')
    await v.locator('textarea[name="motivo"]').fill('Prueba del banco: se depositó desde otra cuenta')
    await tresToques(v.getByRole('button', { name: 'Anular', exact: true }))
    await cerrada(pagina)
    const [anulado] = await depositos(quincena)
    const egreso = await una(`select anulado_en is not null as anulado from movimientos_caja where origen = 'PAGO_OFICINA' and origen_id = $1`, [pago.id])
    comprobar(anulado.anulado && anulado.motivo_anulacion.startsWith('Prueba del banco') && egreso?.anulado, 'se anulan el pago, con su motivo, y su egreso de la caja')
    await pagina.goto(`${BASE}/tesoreria/sueldos-oficina`, { waitUntil: 'networkidle' })
    const fila = limpio(await pagina.locator(`li[data-sueldo="${quincena}"]`).innerText())
    comprobar(fila.includes('Por pagar') && fila.includes('anulado el') && fila.includes('se depositó desde otra cuenta'), `vuelve a «Por pagar», con lo que pasó: «${fila}»`)
    comprobar((await avisosDe('rrhh', `Pago anulado: sueldo de ${PERSONA}`)).length > 0, 'y a RR. HH. le llega el aviso')

    const rrhh = await abrir('rrhh')
    await rrhh.pagina.goto(`${BASE}/rrhh/pagos-oficina`, { waitUntil: 'networkidle' })
    const suFila = rrhh.pagina.locator(`tr[data-fila-de="${quincena}"]`)
    comprobar(limpio(await suFila.innerText()).includes('Por pagar en Tesorería'), 'RR. HH. lo ve otra vez por pagar')
    await suFila.getByRole('button', { name: /Anular/ }).click()
    const a = ventana(rrhh.pagina)
    await a.locator('textarea[name="motivo"]').fill('Prueba del banco: el sueldo estaba mal escrito')
    await a.getByRole('button', { name: 'Anular', exact: true }).click()
    await cerrada(rrhh.pagina)
    comprobar((await una(`select anulado_en is not null as anulado from oficina_pagos where id = $1`, [quincena])).anulado, 'ahora sí lo anula')
    await rrhh.contexto.close()
    await pagina.goto(`${BASE}/tesoreria/sueldos-oficina`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator(`li[data-sueldo="${quincena}"]`).count()) === 0, 'y sale de la lista de Tesorería')
    const [yaNo] = await avisosDe('tesoreria', `Sueldo de la oficina anulado: ${PERSONA}`)
    comprobar(yaNo && !yaNo.leida && yaNo.cuerpo.includes('Ya no se paga') && (await avisosDe('tesoreria', AVISO)).every((a) => a.leida), `a Tesorería le llega que ya no se paga: «${yaNo?.titulo} · ${yaNo?.cuerpo}»`)
    await contexto.close()
  }

  // ============================================ 6. El del mes pasado, que ya se depositó
  {
    const { pagina, contexto } = await abrir('rrhh', TELEFONO)
    await pagina.goto(`${BASE}/rrhh/pagos-oficina?mes=${mesPasado}`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Registrar pago' }).click()
    const v = ventana(pagina)
    await v.locator('select[name="trabajador_id"]').selectOption(persona)
    await v.getByLabel('Cada cuánto se le paga').selectOption('QUINCENA')
    await v.locator('input[name="desde"]').fill(`${mesPasado}-01`)
    await v.locator('input[name="monto"]').fill('1100')
    const deposito = v.locator('select[name="deposito"]')
    comprobar((await deposito.inputValue()) === '' && limpio(await v.innerText()).includes('Esos días ya pasaron'), 'con el mes pasado no supone nada: pide elegir si ya se depositó')
    await v.getByRole('button', { name: 'Registrar', exact: true }).click()
    await pagina.waitForTimeout(500)
    const suyos = () => consulta(`select id, como_se_paga from oficina_pagos where trabajador_id = $1 and desde = $2::date`, [persona, `${mesPasado}-01`])
    comprobar((await v.isVisible()) && (await suyos()).length === 0, 'y sin elegirlo no se envía')
    await deposito.selectOption('hecho')
    comprobar(limpio(await v.innerText()).includes('a Tesorería no le llega para pagar'), 'elegido, dice que a Tesorería no le llega')
    await cabe(pagina, 'la ventana del sueldo')
    await deposito.scrollIntoViewIfNeeded()
    await retratar(pagina, 'rrhh-ya-se-deposito-390')
    await tresToques(v.getByRole('button', { name: 'Registrar', exact: true }))
    await pagina.getByRole('status').filter({ hasText: 'Pago registrado como ya depositado' }).waitFor()
    const [hecho, ...otros] = await suyos()
    comprobar(hecho && !otros.length && hecho.como_se_paga === 'YA_DEPOSITADO', 'tres toques, un sueldo, y no lo paga Tesorería')
    const fila = pagina.locator(`tr[data-fila-de="${hecho.id}"]`)
    await fila.waitFor()
    comprobar(limpio(await fila.innerText()).includes('Ya estaba depositado al registrarlo'), `su fila lo dice: «${limpio(await fila.innerText())}»`)
    const { n: avisados } = await una(`select count(*)::int as n from notificaciones where origen_id = $1`, [hecho.id])
    const [{ n: enSuLista }] = await comoPuesto('tesoreria', `select count(*)::int as n from public.tesoreria_sueldos_de_la_oficina() where id = '${hecho.id}'`)
    comprobar(avisados === 0 && enSuLista === 0, 'a Tesorería no le llega aviso ni le sale por pagar')
    await contexto.close()
  }

  // ============================================ 7. Quien cobra con recibo por honorarios
  {
    const { pagina, contexto } = await abrir('rrhh')
    await pagina.goto(`${BASE}/rrhh/pagos-oficina?mes=${mesPasado}`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Registrar pago' }).click()
    const v = ventana(pagina)
    await v.locator('select[name="trabajador_id"]').selectOption(conRecibo)
    await v.getByLabel('Cada cuánto se le paga').selectOption('QUINCENA')
    await v.locator('input[name="desde"]').fill(`${mesPasado}-01`)
    const pregunta = v.locator('select[name="deposito"]')
    comprobar((await pregunta.inputValue()) === '' && !limpio(await v.locator('[data-como-cobra]').innerText()).includes('solo para el costeo'),
      'de unos días que ya pasaron y sin recibo también se le pregunta: su sueldo de antes pudo depositarse')
    await v.locator('input[name="monto"]').fill('900')
    await tresToques(v.getByRole('button', { name: 'Registrar', exact: true }))
    await pagina.waitForTimeout(600)
    comprobar((await consulta(`select id from oficina_pagos where trabajador_id = $1`, [conRecibo])).length === 0, 'sin contestar no se registra')
    await pregunta.selectOption('falta')
    comprobar(limpio(await v.locator('[data-como-cobra]').innerText()).includes('solo para el costeo') && limpio(await pregunta.locator('option:checked').innerText()) === 'Todavía no: lo paga su recibo',
      'si lo paga su recibo, va solo para el costeo')
    await tresToques(v.getByRole('button', { name: 'Registrar', exact: true }))
    await pagina.getByRole('status').filter({ hasText: 'Pago registrado solo para el costeo' }).waitFor()
    const [costeo, ...otros] = await consulta(`select id, como_se_paga from oficina_pagos where trabajador_id = $1`, [conRecibo])
    comprobar(costeo?.como_se_paga === 'RECIBO' && !otros.length, `en la base queda como pagado por su recibo (${costeo?.como_se_paga})`)
    const fila = pagina.locator(`tr[data-fila-de="${costeo.id}"]`)
    await fila.waitFor()
    comprobar(limpio(await fila.locator('[data-deposito]').innerText()) === 'Solo para el costeo: lo paga su recibo por honorarios, que todavía no está cargado', 'y su fila lo dice, con que falta el recibo')
    await pagina.goto(`${BASE}/rrhh/personal/${conRecibo}?mes=${mesPasado}&ver=pagos`, { waitUntil: 'networkidle' })
    const hoja = limpio(await pagina.locator('[data-hoja-persona]').innerText())
    comprobar(hoja.includes('Nada pagado aún') && hoja.includes('1 solo para el costeo') && !hoja.includes('por pagar'), `en su hoja no cuenta como pagado ni por pagar: «${hoja.slice(0, 420)}»`)
    const resumenDelPerfil = async () => {
      const r = await contexto.request.get(`${BASE}/rrhh/personal/${conRecibo}/perfil?formato=excel&periodo=mes&fecha=${mesPasado}-01`)
      const libro = new ExcelJS.Workbook()
      await libro.xlsx.load(await r.body())
      const filas = []
      libro.eachSheet((h) => h.eachRow((f) => filas.push(f.values.filter((x) => typeof x === 'string').join(' | '))))
      return filas.find((f) => f.includes('Pagos |')) ?? `sin renglón de pagos (${r.status()})`
    }
    const suPerfil = await resumenDelPerfil()
    comprobar(suPerfil.includes('0 pagos · S/ 0.00') && suPerfil.includes('1 solo para el costeo'), `y su perfil cuenta lo mismo: «${suPerfil}»`)

    // Deja de emitir sin que ningún recibo haya pagado esos días: nadie los deposita, y se avisa.
    await emite(false)
    await pagina.goto(`${BASE}/rrhh/pagos-oficina?mes=${mesPasado}`, { waitUntil: 'networkidle' })
    comprobar(limpio(await fila.locator('[data-deposito]').innerText()).includes('hoy ningún recibo paga esos días'), `sin ficha ni recibo de esos días, la fila avisa: «${limpio(await fila.locator('[data-deposito]').innerText())}»`)
    await retratar(pagina, 'rrhh-solo-costeo-1440')
    await pagina.goto(`${BASE}/rrhh/personal/${conRecibo}?mes=${mesPasado}&ver=pagos`, { waitUntil: 'networkidle' })
    const suHoja = limpio(await pagina.locator('[data-hoja-persona]').innerText())
    comprobar(suHoja.includes('1 sin quien lo deposite') && suHoja.includes('Nadie lo deposita'), 'y su hoja también')
    // La pantalla abre en el mes de ahora: lo de otro mes se dice arriba, y su enlace baja a la fila.
    await pagina.goto(`${BASE}/rrhh/pagos-oficina`, { waitUntil: 'networkidle' })
    const pendiente = pagina.locator('[data-sin-quien-lo-deposite] a', { hasText: `Honorarios ${SUFIJO}` })
    comprobar((await pendiente.count()) === 1, 'y en el mes de ahora se avisa que nadie deposita ese sueldo')
    await retratar(pagina, 'rrhh-nadie-lo-deposita-1440')
    await pendiente.click()
    await pagina.waitForURL((u) => u.search.includes(mesPasado))
    await fila.waitFor()
    comprobar(new URL(pagina.url()).hash === `#${costeo.id}` && (await pagina.locator('[data-sin-quien-lo-deposite] a', { hasText: `Honorarios ${SUFIJO}` }).count()) === 0, 'su enlace lleva a la fila, y en su mes no se repite arriba')
    await comoPuesto('rrhh', `select public.rrhh_anular_pago_oficina($1, 'Prueba del banco: se registra de nuevo')`, [costeo.id])

    // Con la ficha marcada, el sueldo de antes de sus recibos que ya se había depositado: un recibo no lo paga otra vez.
    await emite(true)
    await pagina.goto(`${BASE}/rrhh/pagos-oficina?mes=${mesPasado}`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Registrar pago' }).click()
    await v.locator('select[name="trabajador_id"]').selectOption(conRecibo)
    await v.getByLabel('Cada cuánto se le paga').selectOption('QUINCENA')
    await v.locator('input[name="desde"]').fill(`${mesPasado}-01`)
    await v.locator('input[name="monto"]').fill('900')
    await pregunta.selectOption('hecho')
    comprobar(!limpio(await v.locator('[data-como-cobra]').innerText()).includes('solo para el costeo'), 'si ya se depositó, no se le dice que va solo para el costeo')
    const deSuSueldo = limpio(await v.locator('input[name="monto"]').locator('xpath=ancestor::div[.//label][1]').innerText())
    comprobar(deSuSueldo.includes('no se le resta nada aquí') && !deSuSueldo.includes('antes de descuentos'), `ni que se le restan las tardanzas: «${deSuSueldo}»`)
    await tresToques(v.getByRole('button', { name: 'Registrar', exact: true }))
    await pagina.getByRole('status').filter({ hasText: 'Pago registrado como ya depositado' }).waitFor()
    const antes = await consulta(`select id, como_se_paga from oficina_pagos where trabajador_id = $1 and anulado_en is null`, [conRecibo])
    comprobar(antes.length === 1 && antes[0].como_se_paga === 'YA_DEPOSITADO', `en la base queda como ya depositado (${antes.map((x) => x.como_se_paga)})`)
    await pagina.goto(`${BASE}/rrhh/personal/${conRecibo}?mes=${mesPasado}&ver=pagos`, { waitUntil: 'networkidle' })
    comprobar(limpio(await pagina.locator('[data-hoja-persona]').innerText()).includes('Ya estaba depositado'), 'y su hoja lo dice')
    const rutaDelRechazado = await subirPdf()
    const rechazo = await comoPuesto('rrhh', `select public.rrhh_registrar_rxh_personal($1, $2, $3, $4::date, $5::date, $5::date + 14, 900, false, null, $6, null)`, [randomUUID(), conRecibo, `E009-${SUFIJO.slice(-4)}`, hoy, `${mesPasado}-01`, rutaDelRechazado]).then(() => 'entró', (e) => e.message)
    comprobar(/ya se le depositó/.test(rechazo), `el recibo de esos días se rechaza: «${rechazo.slice(0, 160)}»`)
    await comoPuesto('rrhh', `select public.rrhh_anular_pago_oficina($1, 'Prueba del banco: se registra de nuevo')`, [antes[0].id])

    // Con un recibo vigente de esos días, el formulario tampoco los manda a Tesorería aunque ya no emita.
    await emite(true)
    const ruta = await subirPdf()
    await comoPuesto('rrhh', `select public.rrhh_registrar_rxh_personal($1, $2, $3, $4::date, $5::date, $5::date + 14, 900, false, null, $6, null)`, [recibo, conRecibo, `E001-${SUFIJO.slice(-4)}`, hoy, `${mesPasado}-01`, ruta])
    await emite(false)
    await pagina.goto(`${BASE}/rrhh/pagos-oficina?mes=${mesPasado}`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Registrar pago' }).click()
    await v.locator('select[name="trabajador_id"]').selectOption(conRecibo)
    await v.getByLabel('Cada cuánto se le paga').selectOption('QUINCENA')
    await v.locator('input[name="desde"]').fill(`${mesPasado}-01`)
    comprobar((await v.locator('select[name="deposito"]').count()) === 0 && limpio(await v.locator('[data-como-cobra]').innerText()).startsWith('Esos días los paga su recibo por honorarios'), 'los días que pagó un recibo van solo para el costeo, aunque ya no emita')
    await v.locator('input[name="desde"]').fill(`${mesPasado}-16`)
    comprobar((await v.locator('select[name="deposito"]').inputValue()) === '', 'y los demás se preguntan como los de cualquiera')
    // El mes entero, con un recibo que paga solo la primera quincena.
    await v.getByLabel('Cada cuánto se le paga').selectOption('MES')
    await v.locator('input[name="desde"]').fill(`${mesPasado}-01`)
    const deCuales = `del ${corta(`${mesPasado}-01`)} al ${corta(`${mesPasado}-15`)}`
    const partido = limpio(await v.locator('[data-pisa-un-recibo]').innerText())
    comprobar(partido.includes(`ya le paga ${deCuales}: esos días van en otro pago`) && partido.includes(`Los demás van aparte: del ${corta(`${mesPasado}-16`)}`), `si el recibo paga solo una parte, se dice cuál antes de enviar, y qué días quedan: «${partido}»`)
    await v.locator('input[name="monto"]').fill('1800')
    await v.locator('select[name="deposito"]').selectOption('falta')
    await retratar(pagina, 'rrhh-recibo-en-parte-1440')
    await tresToques(v.getByRole('button', { name: 'Registrar', exact: true }))
    const aviso = v.getByRole('alert').filter({ hasText: 'recibo por honorarios ya le paga' })
    await aviso.waitFor()
    comprobar(limpio(await aviso.innerText()).includes(deCuales), `y la base también dice cuáles: «${limpio(await aviso.innerText())}»`)
    await pagina.keyboard.press('Escape')
    // El mismo mes, con la ficha marcada: los demás días esperan su recibo, y se dice cuáles ya lo tienen.
    await emite(true)
    await pagina.reload({ waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Registrar pago' }).click()
    await v.locator('select[name="trabajador_id"]').selectOption(conRecibo)
    await v.getByLabel('Cada cuánto se le paga').selectOption('MES')
    await v.locator('input[name="desde"]').fill(`${mesPasado}-01`)
    const esperaRecibo = limpio(await v.locator('select[name="deposito"]').locator('xpath=ancestor::div[.//label][1]').innerText())
    comprobar(esperaRecibo.includes(`Su recibo ya le paga ${deCuales}; los demás días todavía no tienen recibo`), `con la ficha marcada, la pregunta también dice cuáles: «${esperaRecibo}»`)
    await pagina.keyboard.press('Escape')
    await contexto.close()
  }

  // ============================================ 8. Gerencia, y el teléfono de RR. HH.
  {
    const { pagina, contexto } = await abrir('gerencia')
    await pagina.goto(`${BASE}/tesoreria/caja-diaria?fecha=${hoy}`, { waitUntil: 'networkidle' })
    const cuenta = limpio(await pagina.locator(`#cuenta-${caja}`).innerText())
    comprobar(cuenta.includes('sueldo de la oficina') && !new RegExp(APELLIDOS, 'i').test(cuenta), 'Gerencia ve en la caja el pago del sueldo, sin el nombre')
    comprobar((await pagina.locator('a[href^="/tesoreria/sueldos-oficina"]').count()) === 0, 'ni un enlace a una pantalla que no puede abrir')
    await pagina.goto(`${BASE}/tesoreria/sueldos-oficina`, { waitUntil: 'networkidle' })
    comprobar(!(await pagina.locator('h1', { hasText: 'Sueldos de la oficina' }).count()), `y no entra a la pantalla (${new URL(pagina.url()).pathname})`)
    const filas = await comoPuesto('gerencia', 'select count(*)::int as n from oficina_pagos_tesoreria')
    comprobar(filas[0].n === 0, 'ni lee los depósitos por la API')
    await contexto.close()
  }
  {
    const { pagina, contexto } = await abrir('rrhh', TELEFONO)
    await pagina.goto(`${BASE}/rrhh/pagos-oficina`, { waitUntil: 'networkidle' })
    await cabe(pagina, 'Pagos de la oficina')
    const tabla = await pagina.locator('table').first().evaluate((t) => { const c = t.parentElement; return c.scrollWidth - c.clientWidth })
    comprobar(tabla <= 0, `y su tabla no se corre de costado: «Anular» queda a la vista (${tabla} px)`)
    await retratar(pagina, 'rrhh-pagos-oficina-390', true)
    await pagina.goto(`${BASE}/rrhh/personal/${persona}?ver=pagos`, { waitUntil: 'networkidle' })
    await cabe(pagina, 'la hoja de la persona')
    await contexto.close()
  }
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
} catch (e) {
  fallas.push(String(e))
  console.log('FALLA', e)
} finally {
  // Cada quien anula lo suyo, y la persona queda de baja.
  for (const d of await consulta(`select t.id from oficina_pagos_tesoreria t join oficina_pagos p on p.id = t.pago_id where p.trabajador_id = $1 and t.anulado_en is null`, [persona])) {
    await comoPuesto('tesoreria', `select public.tesoreria_anular_pago_sueldo_oficina($1, 'Prueba del banco: se deja anulado al terminar')`, [d.id]).catch((e) => fallas.push(`al limpiar: ${e.message}`))
  }
  for (const p of await consulta(`select id from oficina_pagos where trabajador_id = any($1) and anulado_en is null`, [[persona, conRecibo]])) {
    await comoPuesto('rrhh', `select public.rrhh_anular_pago_oficina($1, 'Prueba del banco: se deja anulado al terminar')`, [p.id]).catch((e) => fallas.push(`al limpiar: ${e.message}`))
  }
  if (await una(`select id from rxh_personal where id = $1 and anulado_en is null`, [recibo])) {
    await comoPuesto('rrhh', `select public.rrhh_anular_rxh_personal($1, 'Prueba del banco: se deja anulado al terminar')`, [recibo]).catch((e) => fallas.push(`al limpiar: ${e.message}`))
  }
  await consulta(`update trabajadores set activo = false, fecha_baja = greatest(fecha_ingreso, $2::date) where id = any($1)`, [[persona, conRecibo], hoy]).catch((e) => fallas.push(`al limpiar: ${e.message}`))
  await navegador.close()
  await base.end()
}
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
