/**
 * La OC en dólares toma su monto en soles (supervisión del 23/12/2026, punto 10;
 * migración 20270110120000). Con clic real y la cuenta de cada puesto, con la
 * regla de aprobación desde S/ 5,000:
 *
 *   1. Logística, en los materiales de la OT, pasa a dólares una compra de
 *      S/ 2,500 que no pedía aprobación. El formulario avisa antes; al guardar
 *      dice que espera a Gerencia, sin irse de la pantalla; la compra queda
 *      detenida, sin recojo, y Logística le puede corregir la moneda ahí mismo (ya
 *      pedida, sigue esperando a Gerencia). La que en dólares tampoco llega al
 *      monto sigue su camino.
 *      La que Gerencia rechaza con la OT abierta delante de Logística no cambia de
 *      moneda ni de pago, y el formulario dice por qué.
 *   2. Gerencia la ve por aprobar, en dólares y con su monto en soles, y la aprueba.
 *   3. Sin ningún tipo de cambio registrado, una OC directa en dólares sale sin su
 *      monto en soles. Contabilidad registra el del día en su pantalla: Gerencia
 *      ve el monto. Lo corrige: Gerencia ve el corregido.
 *
 * Solo en el banco. Aparta los tipos de cambio y la regla, y los devuelve al final.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHO (390 o 1440).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHO = Number(process.env.ANCHO ?? 390)
const TELEFONO = ANCHO <= 480
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const SUFIJO = Date.now().toString(36).toUpperCase().slice(-5)

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]

const fallas = []
const errores = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const correoDe = (puesto) => `${puesto}.local@metalwork.test`
const idDe = async (puesto) => (await uno('select id from public.usuarios where correo = $1', [correoDe(puesto)]))?.id

/** Lo que hace un puesto por la API, con su sesión y el rol `authenticated`, y queda hecho. */
async function comoPuesto(puesto, sql, valores = []) {
  const id = await idDe(puesto)
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
    )
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
async function sinDisparadores(sql, valores = []) {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    await base.query(sql, valores)
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------ armazón
const regla = await uno('select activa, monto_desde, rol_aprobador_id from public.regla_aprobacion_compras')
const gerente = await uno(`select id from public.roles where codigo = 'GERENTE'`)
await comoPuesto('gerencia', `select public.fijar_regla_aprobacion_compras(true, 5000, $1)`, [gerente.id])
const hoy = (await uno(`select (now() at time zone 'America/Lima')::date::text as hoy`)).hoy
const cambios = await consulta('select to_jsonb(t) as fila from public.tipos_de_cambio t')
const ponerCambios = (filas) =>
  sinDisparadores(`insert into public.tipos_de_cambio select * from jsonb_populate_recordset(null::public.tipos_de_cambio, $1::jsonb)`, [JSON.stringify(filas.map((f) => f.fila))])
const quitarCambios = () => sinDisparadores('delete from public.tipos_de_cambio')

const { n: ruc } = await uno(
  `select n from (select '205995' || lpad(i::text, 4, '0') || d as n from generate_series(0, 400) i, generate_series(0, 9) d) x
    where public.ruc_es_valido(n) and not exists (select 1 from public.proveedores p where p.numero_documento = n) order by random() limit 1`,
)
const proveedor = await uno(`insert into public.proveedores (numero_documento, razon_social) values ($1, $2) returning id`, [ruc, `PROVEEDOR EN DÓLARES ${SUFIJO}`])
const materiales = await consulta(`select id from public.materiales where activo and not coalesce(unidad_pendiente, false) order by codigo offset 90 limit 4`)

// La OT con sus materiales ya derivados a compra: el armazón, como dueño. No es lo que se prueba.
const ot = await uno(
  `insert into public.ordenes_trabajo (cliente_id, abierta_en_taller, sede_id, descripcion)
   values (null, true, (select id from public.sedes order by creado_en limit 1), $1) returning id, numero`,
  [`Prueba de la compra en dólares ${SUFIJO}`],
)
const req = await uno(`insert into public.requerimientos_materiales (orden_id, area_destino, solicitado_por) values ($1, 'PRD', $2) returning id`, [ot.id, await idDe('logistica')])
async function derivado(material) {
  const om = await uno(`insert into public.ot_materiales (orden_id, material_id, cantidad, area_destino) values ($1, $2, 10, 'PRD') returning id`, [ot.id, material])
  const d = await uno(
    `insert into public.requerimiento_material_detalles (requerimiento_id, ot_material_id, cantidad_solicitada, aprobacion_diseno, decision_almacen, cantidad_stock)
     values ($1, $2, 10, 'APROBADO', 'COMPRA', 0) returning id`,
    [req.id, om.id],
  )
  await consulta(`update public.requerimiento_material_detalles set aprobacion_diseno = 'APROBADO', decision_almacen = 'COMPRA', cantidad_stock = 0 where id = $1`, [d.id])
  return d.id
}
/** Diez unidades a ese precio, en soles, de un material de la OT. */
async function deLaOt(ref, material, precio) {
  const detalle = await derivado(material)
  const [{ id }] = await comoPuesto(
    'logistica',
    `select public.emitir_compra_agrupada(gen_random_uuid(), $1, $2, $3::jsonb, null, 'CONTADO', 0, 'PEN', true, 'PLANTA') as id`,
    [proveedor.id, `COT-${SUFIJO}-${ref}`, JSON.stringify([{ id: detalle, cantidad: 10, precio }])],
  )
  return uno('select id, numero from public.ordenes_compra_materiales where id = $1', [id])
}

// ------------------------------------------------ navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(puesto) {
  const contexto = await navegador.newContext({
    viewport: { width: ANCHO, height: TELEFONO ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: TELEFONO,
    isMobile: TELEFONO,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${puesto}: ${m.text().slice(0, 300)}`)
  })
  pagina.on('pageerror', (e) => errores.push(`${puesto}: ${String(e).slice(0, 300)}`))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correoDe(puesto))
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  return pagina
}
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}
async function hasta(leer, listo, ms = 15000) {
  const limite = Date.now() + ms
  for (;;) {
    const v = await leer()
    if (listo(v) || Date.now() > limite) return v
    await new Promise((r) => setTimeout(r, 150))
  }
}
const enBase = (o) => uno('select aprobacion, moneda, monto_pen::float8 as pen from public.ordenes_compra_materiales where id = $1', [o.id])
const soles = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const desborde = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
let cambiosFuera = false

try {
  const venta = Number((await uno('select venta from public.tipos_de_cambio where fecha <= $1 order by fecha desc limit 1', [hoy])).venta)
  const pasa = await deLaOt('PASA', materiales[0].id, 250)
  const chica = await deLaOt('CHICA', materiales[1].id, 10)
  console.log(`Sembradas la ${pasa.numero} (S/ 2,500) y la ${chica.numero} (S/ 100) en la OT ${ot.numero}`)
  comprobar((await enBase(pasa)).aprobacion === 'NO_REQUERIDA', `la ${pasa.numero}, de S/ 2,500, no pide aprobación`)

  // ---------------------------------------------- 1. Logística la pasa a dólares
  const log = await entrar('logistica')
  await ir(log, `/ordenes/${ot.id}?vista=materiales`)
  const form = (o) => log.locator('form', { has: log.locator(`input[name="compra_id"][value="${o.id}"]`) })
  const caja = (o) => log.locator('div.space-y-2', { has: form(o) }).last()
  const pasar = async (o, moneda) => {
    await form(o).locator('select[name="moneda"]').selectOption(moneda)
    await form(o).getByRole('button', { name: 'Guardar pago' }).click()
    const dijo = form(o).locator('[role="status"]')
    await hasta(async () => (await enBase(o)).moneda, (m) => m === moneda)
    await dijo.waitFor({ timeout: 15000 }).catch(() => {})
    // Que la pantalla ya se puso al día: el mensaje tiene que seguir ahí después.
    await log.waitForTimeout(1500)
    return (await dijo.count()) ? limpio(await dijo.innerText()) : ''
  }
  const antes = limpio(await caja(pasa).innerText())
  comprobar(antes.includes('Compra y recojo') && antes.includes('Si en la otra moneda llega al monto que pide aprobación'), 'el formulario avisa antes de guardar que en la otra moneda puede quedar detenida')
  await form(pasa).scrollIntoViewIfNeeded()
  await log.screenshot({ path: `${CAPTURAS}/dolares-antes-${ANCHO}.png` })

  const dijo = await pasar(pasa, 'USD')
  const uno1 = await enBase(pasa)
  comprobar(uno1.aprobacion === 'POR_APROBAR' && uno1.pen === Math.round(2500 * venta * 100) / 100, `en dólares vale S/ ${soles(uno1.pen ?? 0)}: espera a Gerencia (${uno1.aprobacion})`)
  comprobar(dijo === 'Condición de pago guardada. La compra espera la aprobación de Gerencia.', `y la pantalla lo dice, y lo sigue diciendo al ponerse al día («${dijo}»)`)
  const ahora = limpio(await caja(pasa).innerText())
  comprobar(ahora.includes('Condición de pago') && !ahora.includes('Compra y recojo') && !/Mandar a recojo|El conductor la recoge/.test(ahora) && !ahora.includes('Si en la otra moneda'), 'detenida: queda su condición de pago, sin recojo ni el aviso de antes')
  await form(pasa).scrollIntoViewIfNeeded()
  await log.screenshot({ path: `${CAPTURAS}/dolares-detenida-${ANCHO}.png` })
  comprobar((await desborde(log)) <= 0, 'la pantalla no se desborda de costado')

  const deVuelta = await pasar(pasa, 'PEN')
  const uno2 = await enBase(pasa)
  comprobar(
    uno2.moneda === 'PEN' && uno2.pen === 2500 && uno2.aprobacion === 'POR_APROBAR' && deVuelta === dijo,
    `Logística la devuelve a soles en el mismo lugar: vale S/ ${soles(uno2.pen ?? 0)} y, ya pedida, sigue esperando a Gerencia`,
  )
  await pasar(pasa, 'USD')
  const otra = await pasar(chica, 'USD')
  comprobar((await enBase(chica)).aprobacion === 'NO_REQUERIDA' && otra === 'Condición de pago guardada para Tesorería.', `la ${chica.numero}, de US$ 100, no llega al monto y sigue su camino («${otra}»)`)

  // Gerencia la rechaza mientras Logística la mira: el formulario sigue ahí hasta recargar.
  const rechaza = await deLaOt('RECHAZA', materiales[3].id, 250)
  await ir(log, `/ordenes/${ot.id}?vista=materiales`)
  await pasar(rechaza, 'USD')
  const vista = await enBase(rechaza)
  await comoPuesto('gerencia', `select public.rechazar_compra($1, 'El precio está por encima de la última compra')`, [rechaza.id])
  await form(rechaza).locator('select[name="moneda"]').selectOption('PEN')
  await form(rechaza).getByRole('button', { name: 'Guardar pago' }).click()
  const rojo = form(rechaza).locator('[role="alert"]').filter({ hasText: /./ })
  await rojo.first().waitFor({ timeout: 15000 }).catch(() => {})
  const dijoRojo = limpio(await rojo.first().innerText().catch(() => ''))
  const quedo = await enBase(rechaza)
  comprobar(dijoRojo.includes(`La ${rechaza.numero} está rechazada`) && !(await form(rechaza).innerText()).includes('guardada'), `rechazada mientras Logística la mira, «Guardar pago» lo dice («${dijoRojo}»)`)
  comprobar(quedo.aprobacion === 'RECHAZADA' && quedo.moneda === vista.moneda && quedo.pen === vista.pen, `y queda como la vio Gerencia (${quedo.moneda}, S/ ${soles(quedo.pen ?? 0)})`)
  await form(rechaza).scrollIntoViewIfNeeded()
  await log.screenshot({ path: `${CAPTURAS}/dolares-rechazada-${ANCHO}.png` })

  // ---------------------------------------------- 2. Gerencia
  const ger = await entrar('gerencia')
  await ir(ger, '/compras/aprobacion')
  const tarjeta = (o) => ger.locator(`[id="OC-${o.id}"]`)
  const ve = limpio(await tarjeta(pasa).innerText())
  comprobar(ve.includes('US$ 2,500.00') && ve.includes(`≈ S/ ${soles(uno1.pen)}`), `Gerencia la ve en dólares y con su monto en soles (≈ S/ ${soles(uno1.pen)})`)
  await tarjeta(pasa).scrollIntoViewIfNeeded()
  await ger.screenshot({ path: `${CAPTURAS}/dolares-gerencia-${ANCHO}.png` })
  await ger.locator(`[data-aprobar="${pasa.numero}"]`).click()
  comprobar((await hasta(() => enBase(pasa), (f) => f.aprobacion === 'APROBADA')).aprobacion === 'APROBADA', 'y la aprueba')

  // ---------------------------------------------- 3. Sin tipo de cambio, y después sí
  await quitarCambios()
  cambiosFuera = true
  const [{ id }] = await comoPuesto(
    'logistica',
    `select public.emitir_compra_directa(gen_random_uuid(), $1, $2, 'Repuesto importado, prueba de la compra en dólares', $3::jsonb, null, 'CONTADO', 0, 'USD', true, 'PLANTA') as id`,
    [proveedor.id, `COT-${SUFIJO}-DIRECTA`, JSON.stringify([{ material_id: materiales[2].id, cantidad: 4, precio: 100 }])],
  )
  const directa = await uno('select id, numero from public.ordenes_compra_materiales where id = $1', [id])
  await ir(ger, '/compras/aprobacion')
  comprobar((await enBase(directa)).pen === null && !(await tarjeta(directa).innerText()).includes('≈'), `sin tipo de cambio, la ${directa.numero} sale sin su monto en soles`)
  const con = await entrar('contabilidad')
  const registrar = async (compra, valor) => {
    await ir(con, '/tesoreria/tipo-de-cambio')
    await con.fill('#tc-fecha', hoy)
    await con.fill('#tc-compra', compra)
    await con.fill('#tc-venta', valor)
    await con.locator('form', { has: con.locator('#tc-venta') }).locator('button[type="submit"]').click()
    return hasta(() => enBase(directa), (f) => f.pen === 400 * Number(valor))
  }
  for (const [compra, valor, que] of [['3.74', '37.5', 'registra el del día, mal escrito (37.50)'], ['3.74', '3.75', 'lo corrige a 3.75']]) {
    const f = await registrar(compra, valor)
    comprobar(f.pen === 400 * Number(valor) && f.aprobacion === 'POR_APROBAR', `Contabilidad ${que}: la ${directa.numero} toma S/ ${soles(f.pen ?? 0)}`)
    await ir(ger, '/compras/aprobacion')
    comprobar(limpio(await tarjeta(directa).innerText()).includes(`≈ S/ ${soles(400 * Number(valor))}`), 'y Gerencia lo ve en la tarjeta')
  }

  const distintos = [...new Set(errores)]
  comprobar(distintos.length === 0, `sin errores en la consola del navegador${distintos.length ? `: ${distintos.join(' | ')}` : ''}`)
} catch (e) {
  console.error(`\nLa prueba se cortó: ${e.stack ?? e}`)
  fallas.push(`se cortó: ${String(e).split('\n')[0]}`)
} finally {
  if (cambiosFuera) {
    await quitarCambios()
      .then(() => ponerCambios(cambios))
      .catch((e) => console.error(`No se pudieron devolver los tipos de cambio: ${e.message}`))
  }
  await comoPuesto('gerencia', `select public.fijar_regla_aprobacion_compras($1, $2, $3)`, [regla.activa, regla.monto_desde, regla.rol_aprobador_id]).catch((e) =>
    console.error(`No se pudo devolver la regla: ${e.message}`),
  )
  await navegador.close()
  await base.end()
}
console.log(fallas.length ? `\n${fallas.length} falla(s).` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
