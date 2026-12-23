/**
 * Las compras que se quedaban sin salida (migración 20270105100000), con clic
 * real y la cuenta de cada puesto, nunca ADMIN, a 1440 y a 390 px:
 *
 *   1. Almacén valida en el kardex menos de lo que dejó el conductor: el aviso
 *      dice dónde se recibe lo que falta. En el Control de compras esa OC ofrece
 *      «Recibir lo que falta», sin pedir motivo; entra en dos viajes, cada uno
 *      contra la misma línea de la OC, y la fila queda en «Llegó».
 *   2. Con la regla 18 en «Frena», lo que falta se sigue recibiendo y la compra
 *      que nadie entregó deja de ofrecerse.
 *   3. Logística le sube el precio a dos OC aprobadas. El conductor no sale por
 *      la que está en su lista y lee por qué; Gerencia la rechaza y sale de sus
 *      recojos, con su aviso. La que él ya recogió no se rechaza: la ventana
 *      dice la salida y la OC queda como estaba; Gerencia la aprueba y a él le
 *      llega que ya puede dejarla.
 *
 * Emite sus propias OC (cinco por ancho) y las deja: un documento numerado no
 * se borra. Lo que no es de este arreglo —emitir, aprobar, programar, recoger,
 * corregir el precio— se hace con las funciones de la base y la sesión de quien
 * lo hace.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHOS = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
const REGLA = 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA'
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

async function hasta(leer, listo, ms = 20000) {
  const limite = Date.now() + ms
  let valor = await leer()
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 250))
    valor = await leer()
  }
  return valor
}

const usuario = async (correo) => (await consulta('select id::text from public.usuarios where correo = $1', [correo]))[0]?.id

/** Un paso con la función de la base y la sesión de quien lo da, confirmado. */
async function comoCuenta(correo, sql, valores = []) {
  const id = await usuario(correo)
  if (!id) throw new Error(`No hay cuenta ${correo}: prepara el banco de nuevo.`)
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true),
                             set_config('request.jwt.claim.role', 'authenticated', true)`, [JSON.stringify({ sub: id, role: 'authenticated' }), id])
    await base.query('set local role authenticated')
    const { rows } = await base.query(sql, valores)
    await base.query('commit')
    return rows
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
const como = (puesto, sql, valores) => comoCuenta(`${puesto}.local@metalwork.test`, sql, valores)
const admin = (await consulta(`select u.correo from public.usuarios u join public.roles r on r.id = u.rol_id
                                where r.codigo = 'ADMIN' and u.activo order by u.creado_en limit 1`))[0]?.correo
const ponerRegla = (modo) =>
  comoCuenta(admin, 'select public.cambiar_regla_entre_areas($1, $2, null, $3)', [REGLA, modo, 'Prueba del banco: lo que falta de una compra'])

// ------------------------------------------------------------ las compras de la prueba
const [material] = await consulta(
  `select m.id::text, m.descripcion from public.materiales m
     join public.unidades_medida u on u.id = m.unidad_medida_id
    where m.activo and u.codigo = 'UND' order by m.codigo limit 1`,
)
const [proveedor] = await consulta(
  `select id::text from public.proveedores where activo and tipo_documento = 'RUC' and direccion is not null order by razon_social limit 1`,
)
if (!material || !proveedor) throw new Error('El banco no tiene material ni proveedor: prepáralo de nuevo.')

/** Una OC directa de 20 unidades, aprobada por Gerencia. */
async function compraAprobada() {
  const id = randomUUID()
  await como(
    'logistica',
    `select public.emitir_compra_directa($1, $2, $3, 'Prueba de las compras que se quedaban atascadas',
       jsonb_build_array(jsonb_build_object('material_id', $4::text, 'cantidad', 20, 'precio', 12.5)),
       (now() at time zone 'America/Lima')::date + 3, 'CONTADO', 0, 'PEN', true, 'STOCK')`,
    [id, proveedor.id, `COT-${id.slice(0, 6)}`, material.id],
  )
  await como('gerencia', 'select public.aprobar_compra($1)', [id])
  const [oc] = await consulta(
    `select o.id::text, o.numero, d.id::text as linea from public.ordenes_compra_materiales o
       join public.orden_compra_material_detalles d on d.orden_compra_id = o.id where o.id = $1`,
    [id],
  )
  return oc
}
const programar = (oc) => como('logistica', 'select public.programar_recojo($1, 35, null)', [oc.id])
const recoger = (oc) => como('conductor', 'select public.marcar_compra_en_recojo($1), public.marcar_compra_recogida($1)', [oc.id])
const dejar = (oc) => como('conductor', 'select public.marcar_compra_dejada_almacen($1)', [oc.id])
const subirPrecio = (oc) =>
  como(
    'logistica',
    `select public.corregir_orden_compra(gen_random_uuid(), $1, 'El proveedor subió el precio', null, null,
       jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('detalle_id', $2::text, 'precio_unitario', 18))))`,
    [oc.id, oc.linea],
  )
const entro = async (oc) =>
  Number((await consulta(`select coalesce(sum(cantidad), 0) as n from public.movimientos_materiales where orden_compra_detalle_id = $1 and tipo = 'INGRESO'`, [oc.linea]))[0].n)
const estado = async (oc) => (await consulta('select aprobacion, recojo from public.ordenes_compra_materiales where id = $1', [oc.id]))[0]

// ------------------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const abiertas = new Map()

async function sesion(puesto, ancho) {
  const llave = `${puesto}:${ancho}`
  if (abiertas.has(llave)) return abiertas.get(llave).pagina
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  const anotar = (texto) => errores.push(`${puesto} (${ancho}): ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  await conReact(pagina)
  abiertas.set(llave, { pagina, contexto })
  return pagina
}

async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}

async function capturar(pagina, archivo, en = null) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  if (en) await en.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  else await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: `${CAPTURAS}/${archivo}` })
}

async function sinDesborde(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de la pantalla (sobran ${sobra} px)`)
}

const control = (oc) => `/almacen/compras?vista=pendientes&q=${encodeURIComponent(oc.numero)}`

// ------------------------------------------------------------ 1. Lo que falta se recibe
async function recibirLoQueFalta(ancho, oc, sinEntregar, completa) {
  console.log(`\n— ${ancho} px · Almacén recibe lo que falta de la ${oc.numero}`)
  const alm = await sesion('almacen', ancho)

  // Llegó completa y con una observación: no hay nada que esperar, y el aviso no lo inventa.
  await ir(alm, '/almacen/kardex')
  const conNota = alm.locator('#por-validar form', { hasText: completa.numero })
  await conNota.getByRole('button', { name: /^Observar/ }).first().click()
  await conNota.locator('textarea[name^="observacion_"]').fill('Llegaron todas; dos vinieron rayadas')
  await conNota.locator('input[name="documento"]').fill(`T000-${ancho}`)
  await conNota.locator('button[type="submit"]').click()
  const nota = alm.getByRole('status').filter({ hasText: /Lo observado le llegó a Logística/ })
  await nota.first().waitFor({ timeout: 20000 }).catch(() => {})
  const loQueDice = limpio(await alm.locator(`#por-validar [data-decidida="${completa.numero}"]`).innerText({ timeout: 5000 }).catch(() => ''))
  comprobar(loQueDice !== '' && !/lo que falta/.test(loQueDice) && (await entro(completa)) === 20, `completa y observada, el aviso no manda a esperar nada: «${loQueDice}»`)

  // Dejada y sin validar: se valida en el kardex; el control todavía no la ofrece.
  await ir(alm, control(oc))
  comprobar((await alm.locator(`[data-recibir-sin-entrega="${oc.numero}"]`).count()) === 0, 'sin validar, el control no la ofrece: se recibiría dos veces')

  await ir(alm, '/almacen/kardex')
  const entrega = alm.locator('#por-validar form', { hasText: oc.numero })
  await entrega.locator('input[name^="cantidad_"]').fill('12')
  await entrega.locator('textarea[name^="observacion_"]').fill('Llegaron 12; el proveedor manda 8 el lunes')
  await entrega.locator('input[name="documento"]').fill(`T001-${ancho}`)
  await entrega.locator('button[type="submit"]').click()
  // La validada sigue en su sitio (`ListaQueSeDecide`): el aviso va donde estaba el botón.
  const validada = alm.locator(`#por-validar [data-decidida="${oc.numero}"]`)
  const aviso = validada.getByRole('status').filter({ hasText: /Lo observado le llegó a Logística/ })
  await aviso.first().waitFor({ timeout: 20000 }).catch(() => {})
  comprobar(
    (await aviso.count()) === 1 && /Cuando llegue lo que falta, recíbelo en el Control de compras/.test(limpio(await validada.innerText())),
    'validada en parte, dice dónde se recibe lo que falta',
  )
  // Antes de la captura, que centra el aviso.
  const aLaVista = await aviso.first().evaluate((el) => { const r = el.getBoundingClientRect(); return document.activeElement === el && r.top >= 0 && r.bottom <= innerHeight }).catch(() => false)
  comprobar(aLaVista, 'el aviso queda a la vista y con el cursor')
  await capturar(alm, `compras-atascadas-${ancho}-01-kardex-validado.png`, aviso.first())
  comprobar((await hasta(() => entro(oc), (n) => n > 0)) === 12, 'entraron 12 de 20')

  // La validada lleva a esa OC en el control.
  await validada.getByRole('link', { name: 'Control de compras' }).click()
  await alm.waitForURL((u) => u.pathname === '/almacen/compras' && u.searchParams.get('q') === oc.numero, { timeout: 20000 }).catch(() => {})
  await alm.waitForLoadState('networkidle')
  comprobar(alm.url().includes(encodeURIComponent(oc.numero)), 'y su enlace abre esa OC en el control')
  const boton = alm.locator(`[data-recibir-sin-entrega="${oc.numero}"][data-ya-recibida]`).first()
  comprobar((await boton.count()) === 1 && /Recibir lo que falta/.test(await boton.innerText()), 'el control ofrece «Recibir lo que falta»')
  const fila = alm.locator(`tr[data-compra="${oc.numero}"]`).first()
  const texto = limpio(await fila.innerText())
  comprobar(/Llegó una parte/.test(texto) && /Cuando llegue lo que falta, recíbelo aquí/.test(texto) && !/sin la entrega de Logística/.test(texto),
    `la fila lo dice sin nombrar una entrega que sí se hizo: «${texto.slice(0, 220)}»`)
  await capturar(alm, `compras-atascadas-${ancho}-02-control-falta.png`, boton)
  await sinDesborde(alm, 'Control de compras')

  await boton.click()
  let ventana = alm.locator(`form#recibir-${oc.id}`)
  await ventana.waitFor({ timeout: 10000 })
  const dice = limpio(await ventana.innerText())
  comprobar((await ventana.locator('input[name="motivo_para_seguir"]').count()) === 0 && /Faltan llegar 8/.test(dice) && /Entra contra esta misma orden/.test(dice),
    `la ventana dice cuánto falta y no pide motivo: «${dice.slice(0, 260)}»`)
  comprobar((await ventana.locator('input[name^="cantidad_"]').inputValue()) === '8', 'y trae puesto lo que falta')
  await ventana.locator('input[name^="cantidad_"]').fill('5')
  await ventana.locator(`#doc-${oc.id}`).fill(`T002-${ancho}`)
  await capturar(alm, `compras-atascadas-${ancho}-03-ventana.png`)
  await ventana.locator('button[type="submit"]').click()
  comprobar((await hasta(() => entro(oc), (n) => n > 12)) === 17, 'entran 5 contra la misma línea de la OC')
  const verde = alm.locator(`[data-recibido-sin-entrega="${oc.numero}"]`).first()
  await verde.getByText(/recibido/).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/recibido 1 material más/.test(limpio(await verde.innerText())), `y lo dice: «${limpio(await verde.innerText())}»`)

  // Con la regla en «Frena» se sigue recibiendo lo que falta; la que nadie entregó, no.
  await ir(alm, control(sinEntregar))
  comprobar((await alm.locator(`[data-recibir-sin-entrega="${sinEntregar.numero}"]`).count()) === 1, 'con la regla en «Avisa», la que espera entrega también se recibe, con su motivo')
  await ponerRegla('FRENA')
  try {
    await ir(alm, control(sinEntregar))
    comprobar((await alm.locator(`[data-recibir-sin-entrega="${sinEntregar.numero}"]`).count()) === 0, 'en «Frena», la que nadie entregó deja de ofrecerse: la base la rechazaría')
    await ir(alm, control(oc))
    await alm.locator(`[data-recibir-sin-entrega="${oc.numero}"][data-ya-recibida]`).first().click()
    ventana = alm.locator(`form#recibir-${oc.id}`)
    await ventana.waitFor({ timeout: 10000 })
    await ventana.locator(`#doc-${oc.id}`).fill(`T003-${ancho}`)
    await ventana.locator('button[type="submit"]').click()
    comprobar((await hasta(() => entro(oc), (n) => n > 17)) === 20, 'y los 3 últimos entran aunque la regla frene')
  } finally {
    await ponerRegla('AVISA')
  }
  await ir(alm, control(oc))
  const alFinal = limpio(await alm.locator(`tr[data-compra="${oc.numero}"]`).first().innerText())
  comprobar(/Llegó(?! una parte)/.test(alFinal) && (await alm.locator(`[data-recibir-sin-entrega="${oc.numero}"]`).count()) === 0, 'completa, la fila dice «Llegó» y no ofrece recibir nada más')
  await capturar(alm, `compras-atascadas-${ancho}-04-control-llego.png`)

  // Logística: la que se completó ya no es un problema; la que llegó entera con una nota sigue siéndolo, y se lee cuál.
  const log = await sesion('logistica', ancho)
  const enLaLista = async (c) => {
    await ir(log, `/compras/ordenes?q=${encodeURIComponent(c.numero)}`)
    return log.locator(`tr[data-compra="${c.numero}"]`).first()
  }
  const lista = limpio(await (await enLaLista(oc)).innerText())
  comprobar(/Llegó completa/.test(lista) && !/Observada por Almacén/.test(lista), 'en Órdenes de compra, la que se completó dice «Llegó completa»')
  const observada = await enLaLista(completa)
  const deLaNota = limpio(await observada.innerText())
  comprobar(/Observada por Almacén/.test(deLaNota) && /Almacén anotó: Llegaron todas; dos vinieron rayadas/.test(deLaNota), 'y la que llegó entera con una nota sigue observada, con lo que anotó Almacén')
  await capturar(log, `compras-atascadas-${ancho}-07-ordenes-observada.png`, observada)
  await sinDesborde(log, 'Órdenes de compra')
}

// ------------------------------------------------------------ 3. Rechazar la que ya salió
async function rechazarLaQueSalio(ancho, enLista, recogida) {
  console.log(`\n— ${ancho} px · Gerencia rechaza la ${enLista.numero} y no puede con la ${recogida.numero}`)
  const cond = await sesion('conductor', ancho)
  await ir(cond, '/recojos')
  const parada = cond.locator('main').locator('div', { has: cond.getByRole('heading', { name: new RegExp(enLista.numero) }) }).last()
  const tarjeta = parada.locator('xpath=ancestor-or-self::div[.//button[contains(., "Salgo a recoger")]][1]')
  await tarjeta.getByRole('button', { name: /Salgo a recoger/ }).first().click()
  const no = cond.getByRole('alert').filter({ hasText: /espera la aprobación de Gerencia/ })
  await no.first().waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await no.count()) >= 1, `el conductor no sale y lee por qué: «${limpio(await no.first().innerText().catch(() => ''))}»`)
  comprobar((await estado(enLista)).recojo === 'POR_RECOGER', 'y la OC sigue por recoger')
  await capturar(cond, `compras-atascadas-${ancho}-05-conductor-espera.png`, no.first())

  const ger = await sesion('gerencia', ancho)
  const rechazar = async (oc) => {
    await ir(ger, '/compras/aprobacion')
    const ficha = ger.locator(`#OC-${oc.id}`)
    await ficha.getByRole('button', { name: /Rechazar/ }).first().click()
    const formulario = ger.locator('form', { has: ger.locator(`#motivo-${oc.id}`) })
    await formulario.locator(`#motivo-${oc.id}`).fill('El precio nuevo no va, busquen otro proveedor')
    await formulario.getByRole('button', { name: /Rechazar/ }).click()
    return formulario
  }
  const formulario = await rechazar(recogida)
  const alerta = formulario.getByRole('alert')
  await alerta.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/ya recogió la OC-.* no se rechaza.*Tu motivo no se guardó.*pídele a Logística que la corrija/.test(limpio(await alerta.innerText().catch(() => ''))),
    `la recogida no se rechaza y dice la salida: «${limpio(await alerta.innerText().catch(() => ''))}»`)
  await capturar(ger, `compras-atascadas-${ancho}-06-gerencia-no-puede.png`)
  const quedo = await estado(recogida)
  comprobar(quedo.aprobacion === 'POR_APROBAR' && quedo.recojo === 'RECOGIDO', 'y queda como estaba')

  await rechazar(enLista)
  const rechazada = await hasta(() => estado(enLista), (e) => e.aprobacion === 'RECHAZADA')
  comprobar(rechazada.aprobacion === 'RECHAZADA' && rechazada.recojo === null, 'la que estaba en la lista se rechaza y sale del recojo')
  await ir(cond, '/recojos')
  comprobar((await cond.getByRole('heading', { name: new RegExp(enLista.numero) }).count()) === 0, 'el conductor ya no la ve en sus recojos')
  comprobar(
    (await consulta(`select count(*)::int as n from public.notificaciones where usuario_id = $1 and origen_id = $2 and titulo = $3`,
      [await usuario('conductor.local@metalwork.test'), enLista.id, `No recojas la ${enLista.numero}`]))[0].n === 1,
    'y le llegó «No recojas la OC»',
  )

  // La recogida: Gerencia la aprueba, al conductor le llega que ya la puede dejar, y la deja.
  await ir(ger, '/compras/aprobacion')
  await ger.locator(`#OC-${recogida.id}`).getByRole('button', { name: /^Aprobar/ }).first().click()
  const confirmar = ger.getByRole('dialog').getByRole('button', { name: /Aprobar/ })
  if (await confirmar.first().waitFor({ timeout: 2500 }).then(() => true, () => false)) await confirmar.first().click()
  comprobar((await hasta(() => estado(recogida), (e) => e.aprobacion === 'APROBADA')).aprobacion === 'APROBADA', 'la que ya traía el conductor, Gerencia la aprueba')
  comprobar(
    (await consulta(`select count(*)::int as n from public.notificaciones where usuario_id = $1 and origen_id = $2 and titulo = $3`,
      [await usuario('conductor.local@metalwork.test'), recogida.id, `Ya puedes dejar la ${recogida.numero}`]))[0].n === 1,
    'y al conductor le llega «Ya puedes dejar la OC»',
  )
}

const reglaAntes = (await consulta('select modo from public.reglas_entre_areas where codigo = $1', [REGLA]))[0]?.modo
if (reglaAntes !== 'AVISA') throw new Error(`La regla 18 está en «${reglaAntes}»: prepara el banco de nuevo.`)

for (const ancho of ANCHOS) {
  const incompleta = await compraAprobada()
  const sinEntregar = await compraAprobada()
  const enLista = await compraAprobada()
  const recogida = await compraAprobada()
  const completa = await compraAprobada()
  await programar(completa)
  await recoger(completa)
  await dejar(completa)
  await programar(incompleta)
  await recoger(incompleta)
  await dejar(incompleta)
  await recibirLoQueFalta(ancho, incompleta, sinEntregar, completa)
  await programar(enLista)
  await programar(recogida)
  await recoger(recogida)
  await subirPrecio(enLista)
  await subirPrecio(recogida)
  await rechazarLaQueSalio(ancho, enLista, recogida)
  for (const { contexto } of abiertas.values()) await contexto.close()
  abiertas.clear()
}

comprobar(errores.length === 0, `sin errores en la consola del navegador${errores.length ? `: ${errores.slice(0, 5).join(' | ')}` : ''}`)
await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} comprobaciones fallan:\n - ${fallas.join('\n - ')}` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
