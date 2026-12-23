/**
 * Recorre con clic real que cargar la OT de una cotización, o pasarla a otra
 * unidad, no deja el trabajo de un vehículo en dos códigos (migración
 * 20270103110000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. «Crear la OT» de una unidad cuya OT se anuló con trabajo: dice el código
 *      que tenía y, con otro, pregunta antes de emitir. No emite ni guarda el PDF
 *      hasta que se contesta; «Usar …» pone el de antes y la OT vuelve a su
 *      unidad. En el teléfono y en el monitor, claro y oscuro. A la otra unidad de
 *      la cotización, que es otro vehículo, ese código no se le ofrece.
 *   2. El código de otra OT del mismo cliente se confirma, y la OT se suma a esa
 *      unidad. Cambiar de unidad o de código quita la pregunta que ya no va. Escrito
 *      con otro separador es el mismo: se pregunta igual, y la unidad, el PDF y el
 *      aviso a Diseño llevan el que ya estaba.
 *   3. La factura que se registró antes de la OT se avisa también ahí, la de la
 *      unidad y la de toda la cotización, y toma el código que se puso.
 *   4. «Subir el PDF de la OT» pregunta lo mismo: las dos cosas a la vez, con una
 *      casilla cada una y las dos a la vista. El PDF del envío que solo preguntó no
 *      queda suelto.
 *   5. «Poner cliente» pasa la OT del taller a la unidad que el cliente ya tenía
 *      con esa placa, con su código y su trabajo, y dice qué pasó.
 *   6. «Editar OT» dice de qué OT es el código que ya tiene otra unidad, y guarda
 *      como ya estaba el que se escribe con otro separador.
 *   7. En una base sin la migración, la OT se carga como antes; si no se pudo
 *      preguntar, no se carga y se dice.
 *   8. Gerencia y Ventas no preguntan por la API lo que no cargan.
 *   9. El ícono de la fecha usa el tema del campo.
 *  10. Una persona pone el cliente y otra carga la OT con ese código a la vez: la
 *      segunda espera y no lee «elige otro» del código que es de su cliente.
 *
 * Siembra su cliente, sus siete cotizaciones y sus OT, con códigos PRB_CAR…; se
 * quedan en el banco: nada numerado se borra.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_URL
 * (http://127.0.0.1:5599), CAPTURAS, BANCO_BASE.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const API = process.env.BANCO_URL ?? 'http://127.0.0.1:5599'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const TELEFONO = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const CONEXION = {
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
}
const base = new pg.Client(CONEXION)
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const ADMINISTRACION = 'administracion.local@metalwork.test'
const VENTAS = 'ventas.local@metalwork.test'
const GERENCIA = 'gerencia.local@metalwork.test'
const CONTABILIDAD = 'contabilidad.local@metalwork.test'

/** Corre `sql` con la sesión de la cuenta y el RLS puesto, y confirma. */
async function comoCuenta(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const { id } = await uno('select id from public.usuarios where correo = $1', [correo])
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [id, JSON.stringify({ sub: id, role: 'authenticated' })])
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
/** Lo que ya estaba de antes: a mano, sin sus disparadores. */
async function deAntes(...pasos) {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  for (const [sql, valores] of pasos) await base.query(sql, valores)
  await base.query('commit')
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(correo, viewport, tema = 'light') {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, colorScheme: tema, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
const seSale = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const captura = async (pagina, nombre) => {
  await pagina.waitForTimeout(250)
  await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`) })
}
/** El texto atado a un campo: lo que dice el lector de pantalla al llegar a él. */
const loQueDice = async (campo) => limpio(await campo.evaluate((el) =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.innerText ?? '').join(' ')))
const preguntas = (donde) => donde.locator('[data-codigo-por-confirmar]')
const laPregunta = (donde) => preguntas(donde).locator('[data-pregunta-del-codigo] p').first()
/** El código con el último separador cambiado por una barra. */
const conBarra = (codigo) => codigo.replace(/_([^_]*)$/, '/$1')
/** Si la caja de las preguntas se ve entera, sin que nadie deslice: ni cortada ni debajo de una barra. */
const seVeEntera = (donde) => preguntas(donde).evaluate((caja) => {
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    return [[r.left + 12, r.top + 4], [r.left + 12, r.bottom - 4]].every(([x, y]) => caja.contains(document.elementFromPoint(x, y)))
  }
  return [caja, ...caja.querySelectorAll('p, input')].every(visible)
})
/** «Cambiar el código» lleva el cursor al campo, con él y su rótulo a la vista. */
async function llevaAlCampo(pagina, donde, campo) {
  await preguntas(donde).locator('[data-cambiar-el-codigo]').click()
  return campo.evaluate((el) => {
    const visible = (x) => {
      const r = x.getBoundingClientRect()
      const ahi = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2)
      return Boolean(ahi) && (x.contains(ahi) || ahi.contains(x))
    }
    return document.activeElement === el && visible(el) && visible(document.querySelector(`label[for="${el.id}"]`))
  })
}
const otsDe = async (cot) => (await uno('select count(*)::int as n from public.ordenes_trabajo where cotizacion_pdf_id = $1', [cot])).n
const enStorage = async () => (await uno(`select count(*)::int as n from storage.objects s
  where s.bucket_id = 'adjuntos-ot' and s.name like 'ot/%.pdf' and not exists (select 1 from public.ot_adjuntos a where a.ruta_storage = s.name)`)).n
const otNueva = (cot, unidad) => uno(
  `select o.id, o.numero, o.unidad_id, u.codigo_interno as codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
    where o.cotizacion_pdf_id = $1 and coalesce(o.numero_de_unidad, 1) = $2 and o.estado <> 'ANULADA'`, [cot, unidad])

// ------------------------------------------------------------ armazón
const sello = Date.now().toString().slice(-6)
const C = (que) => `PRB_CAR${sello}_${que}`
/** El de la OT anulada de D: cuarenta letras, para ver que quepa en su botón. */
const LARGO = C('D1_CON_CUARENTA_LETRA_26_9')
const { id: sede } = await uno('select id from public.sedes order by creado_en limit 1')
const { id: admin } = await uno('select id from public.usuarios where correo = $1', [ADMINISTRACION])
const { id: vendedor } = await uno('select id from public.usuarios where correo = $1', [VENTAS])
const { id: carroceria } = await uno(
  `select t.id from public.tipos_carroceria t
    where t.activo and exists (select 1 from public.plantillas_ficha p where p.tipo_carroceria_id = t.id and p.activa)
    order by t.orden_secuencia limit 1`)
const { id: cliente } = await uno(
  `insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', $1, $2) returning id`,
  [`20${sello}001`, `CLIENTE DE PRUEBA ${sello} S.A.C.`])

const cot = {}
for (const [cual, unidades] of [['A', 2], ['B', 1], ['C', 1], ['D', 1], ['E', 1], ['F', 2], ['G', 1]]) {
  const id = randomUUID()
  cot[cual] = { id, numero: `PRB-${sello}-${cual}` }
  await comoCuenta(VENTAS,
    `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
     values ($1, $2, $3, $4, 'cot.pdf', $5, 'application/pdf', 120, $6, 11800, 'PEN', $7)`,
    [id, cot[cual].numero, cliente, carroceria, `cot/${id}/cot.pdf`, vendedor, unidades])
  await deAntes([`insert into public.cotizaciones_pdf_igv (cotizacion_id, version, incluye_igv, confirmado_por) values ($1, 1, true, $2) on conflict (cotizacion_id) do nothing`, [id, vendedor]])
  await comoCuenta(GERENCIA, `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [id])
}
/** Un número de papel libre, de cuatro cifras: uno más largo adelantaría la serie de este banco. */
const numeroLibre = async () => (await uno(`select n || '-2026' as numero from generate_series(9100, 9999) n
  where not exists (select 1 from public.ordenes_trabajo o where o.numero = n || '-2026') order by random() limit 1`)).numero
/** Administración carga una OT con su PDF, por la misma función que la pantalla. */
async function cargar(cual, codigo, unidad = null) {
  const orden = randomUUID()
  const ruta = `ot/${orden}/${randomUUID()}.pdf`
  await base.query(`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('adjuntos-ot', $1, $2, '{"mimetype": "application/pdf", "size": 100}')`, [ruta, admin])
  await comoCuenta(ADMINISTRACION,
    `select public.cargar_codigo_y_ot_de_cotizacion($1, $2, $3, $4, 'SEMIRREMOLQUE', (now() at time zone 'America/Lima')::date + 30, $5, 'orden.pdf', 100, p_unidad => $6)`,
    [cot[cual].id, orden, codigo, await numeroLibre(), ruta, unidad]).catch(async (e) => {
      // Rechazada, su PDF no queda suelto: la sonda de otra pantalla lo contaba como suyo.
      await base.query(`delete from storage.objects where bucket_id = 'adjuntos-ot' and name = $1`, [ruta])
      throw e
    })
  return uno('select id, numero, unidad_id from public.ordenes_trabajo where id = $1', [orden])
}
const requerir = (codigo, cuantos) => deAntes([
  `insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado, creado_por)
   select 'RQ-PRB-' || $1 || '-' || $2 || '-' || k, (select id from public.areas order by nombre limit 1), $2, 'Prueba de la OT que se carga', 'POR_ATENDER', $4 from generate_series(1, $3::int) k`,
  [sello, codigo, cuantos, admin]])
const anular = (orden) => comoCuenta(GERENCIA, `update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Prueba: la OT salió con un dato mal' where id = $1 returning id`, [orden])

const anuladaA = await cargar('A', C('A1'), 1)
await requerir(C('A1'), 2)
const deB = await cargar('B', C('B'))
const anuladaD = await cargar('D', LARGO)
const deE = await cargar('E', C('E'))
await requerir(LARGO, 1)
await requerir(C('ADEL'), 1)
await requerir(C('SUELTO'), 1)
for (const o of [anuladaA, anuladaD]) if ((await anular(o.id)).length !== 1) throw new Error('Gerencia no pudo anular la OT de prueba.')
// Contabilidad facturó la C antes de su OT, y las dos unidades de la F en una sola factura (unidad 0).
const factura = randomUUID()
const facturaDeTodas = randomUUID()
for (const [id, cual, numero, unidad] of [[factura, 'C', `E001-${sello}`, 1], [facturaDeTodas, 'F', `E002-${sello}`, 0]]) {
  const ruta = `${id}/${randomUUID()}.pdf`
  await base.query(`insert into storage.objects (bucket_id, name, owner_id, metadata)
    select 'facturas-venta', $1, id::text, '{"mimetype": "application/pdf", "size": 900}' from public.usuarios where correo = $2`, [ruta, CONTABILIDAD])
  await comoCuenta(CONTABILIDAD,
    `select public.registrar_factura_venta_de_unidad($1, $2, $3, (now() at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date + 30, 'PEN', 5900, null, $4, 'f.pdf', $5)`,
    [id, cot[cual].id, numero, ruta, unidad])
}
// La OT que abrió el taller sin cliente, y la unidad con la misma placa que el cliente ya tenía.
const placa = `P${sello.slice(0, 2)}-${sello.slice(2, 5)}`
const { id: suUnidad } = await uno(`insert into public.unidades (cliente_id, placa, tipo_vehiculo) values ($1, $2, 'CAMION') returning id`, [cliente, placa])
const { id: delTaller } = await uno(`insert into public.unidades (placa, tipo_vehiculo, codigo_interno) values ($1, 'CAMION', $2) returning id`, [placa.replace('-', ''), C('TALLER')])
const sinCliente = await uno(
  `insert into public.ordenes_trabajo (unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
   values ($1, true, $2, $3, public.sumar_dias_habiles(current_date, 30)) returning id, numero`, [delTaller, sede, `Prueba ${sello} · la abrió el taller`])
await requerir(C('TALLER'), 1)
console.log(`     cotizaciones ${Object.values(cot).map((c) => c.numero).join(', ')}; anuladas ${anuladaA.numero} y ${anuladaD.numero}; de B, ${deB.numero}; sin cliente, ${sinCliente.numero}`)

const DICE_ANULADA_A = `La OT ${anuladaA.numero}, que se anuló, dejó registrado en ${C('A1')}: 2 requerimientos. Si es el mismo vehículo, usa ese código: con otro, todo eso se queda ahí.`

async function abrirCrear(pagina, cual, unidad = 1) {
  await pagina.goto(`${BASE}/ordenes/crear?cotizacion=${cot[cual].id}&unidad=${unidad}`, { waitUntil: 'networkidle' })
  const f = pagina.locator('form[data-crear-ot]')
  await f.waitFor({ timeout: 20000 })
  if (!(await f.locator('#crear-tipo').inputValue())) await f.locator('#crear-tipo').selectOption('SEMIRREMOLQUE')
  return { f, codigo: f.locator('#crear-codigo'), emitir: f.locator('[data-emitir-ot]') }
}

let escondida = null
try {
  // -------------------------------------------- 1. La OT anulada llevaba otro código
  for (const [nombre, tamano, tema] of [['1440', MONITOR], ['1440-oscuro', MONITOR, 'dark'], ['390-oscuro', TELEFONO, 'dark'], ['390', TELEFONO]]) {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, tamano, tema)
    const { f, codigo, emitir } = await abrirCrear(pagina, 'A')
    const linea = limpio(await f.locator('[data-codigo-sugerido]').innerText())
    comprobar(linea.startsWith(`La OT anulada de la unidad 1 tenía el código ${C('A1')}: si es el mismo vehículo, usa ese;`), `[Crear ${nombre}] la línea del código dice el de la OT anulada («${linea.slice(0, 110)}…»)`)
    comprobar((await loQueDice(codigo)).includes(C('A1')), `[Crear ${nombre}] y el lector lo lee al llegar al campo`)
    await f.locator('#crear-unidad').selectOption('2')
    const deLaDos = limpio(await f.locator('[data-codigo-sugerido]').innerText())
    comprobar(deLaDos.startsWith(`La OT que se anuló era de otra unidad: la 1, con el código ${C('A1')}. Para la unidad 2, el correlativo que sigue`) && (await f.locator('[data-usar-el-de-la-anulada]').count()) === 0,
      `[Crear ${nombre}] a la unidad 2 ese código no se le ofrece («${deLaDos.slice(0, 130)}…»)`)
    await f.locator('#crear-unidad').selectOption('1')
    const antes = { ots: await otsDe(cot.A.id), sueltos: await enStorage() }
    await codigo.fill(C('X'))
    await emitir.click()
    await preguntas(f).waitFor({ timeout: 30000 })
    comprobar(limpio(await laPregunta(f).innerText()) === DICE_ANULADA_A, `[Crear ${nombre}] con otro código, pregunta por el de antes («${limpio(await laPregunta(f).innerText())}»)`)
    comprobar((await f.locator('[role="alert"]').count()) === 0 && limpio(await preguntas(f).locator('p').first().innerText()) === 'La OT todavía no se emitió: confirma el código.',
      `[Crear ${nombre}] dice que todavía no se emitió, sin nada en rojo`)
    await pagina.waitForFunction(() => document.activeElement?.hasAttribute('data-usar-el-codigo-anulado'), null, { timeout: 5000 }).catch(() => {})
    comprobar((await pagina.evaluate(() => document.activeElement?.hasAttribute('data-usar-el-codigo-anulado'))) && (await loQueDice(preguntas(f).locator('button'))) === DICE_ANULADA_A && (await loQueDice(preguntas(f).locator('input'))) === DICE_ANULADA_A,
      `[Crear ${nombre}] el cursor va a «Usar…», que lee la pregunta, como la casilla`)
    comprobar(await seVeEntera(f), `[Crear ${nombre}] y la pregunta queda entera a la vista`)
    comprobar((await otsDe(cot.A.id)) === antes.ots && (await enStorage()) === antes.sueltos, `[Crear ${nombre}] no se emitió nada ni quedó un PDF suelto`)
    comprobar((await seSale(pagina)) <= 0, `[Crear ${nombre}] nada se sale de costado`)
    comprobar(await preguntas(f).evaluate((el) => el.scrollWidth <= el.clientWidth), `[Crear ${nombre}] ni dentro de la caja`)
    await captura(pagina, `crear-la-ot-pregunta-${nombre}`)

    // El ícono de la fecha, dibujado para el fondo que tiene.
    const icono = await f.locator('#crear-fecha').evaluate((el) => getComputedStyle(el).colorScheme)
    comprobar(tema === 'dark' ? icono === 'dark' : icono !== 'dark', `[Crear ${nombre}] el campo de la fecha se dibuja para su fondo (${icono})`)
    await f.locator('#crear-fecha').scrollIntoViewIfNeeded()
    await f.locator('#crear-fecha').screenshot({ path: join(CAPTURAS, `fecha-${nombre}.png`) })

    // Sin contestar no sale: el navegador pide la casilla.
    let envios = 0
    pagina.on('request', (r) => { if (r.method() === 'POST' && r.headers()['next-action']) envios++ })
    await emitir.click()
    await pagina.waitForTimeout(400)
    comprobar(envios === 0, `[Crear ${nombre}] sin la casilla no se envía (${envios})`)

    // Con el código de antes ya no hay qué preguntar.
    await preguntas(f).locator('[data-usar-el-codigo-anulado]').click()
    comprobar((await codigo.inputValue()) === C('A1') && (await preguntas(f).count()) === 0 && (await pagina.evaluate(() => document.activeElement?.id)) === 'crear-codigo',
      `[Crear ${nombre}] «Usar ${C('A1')}» lo pone, quita la pregunta y deja el cursor en el campo`)
    await codigo.fill(C('X'))
    comprobar((await preguntas(f).count()) === 1 && !(await preguntas(f).locator('input').isChecked()), `[Crear ${nombre}] con otro código otra vez, la pregunta vuelve sin marcar`)
    comprobar(errores.length === 0, `[Crear ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)

    if (nombre === '390') {
      await preguntas(f).locator('[data-usar-el-codigo-anulado]').click()
      await emitir.evaluate((b) => { b.click(); b.click(); b.click() })
      await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}/, { timeout: 45000 })
      const o = await otNueva(cot.A.id, 1)
      comprobar(o?.unidad_id === anuladaA.unidad_id && o.codigo === C('A1') && (await otsDe(cot.A.id)) === antes.ots + 1, `[Crear 390] la OT ${o?.numero} vuelve a la unidad de la anulada, con su código y su trabajo, una sola vez`)
    }
    await contexto.close()
  }

  // -------------------------------------------- 2. El código de otra OT del mismo cliente
  {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, TELEFONO)
    const { f, codigo, emitir } = await abrirCrear(pagina, 'A', 2)
    await codigo.fill(C('ADEL'))
    await emitir.click()
    await preguntas(f).waitFor({ timeout: 30000 })
    await pagina.waitForFunction(() => document.activeElement?.hasAttribute('data-cambiar-el-codigo'), null, { timeout: 5000 }).catch(() => {})
    comprobar(await seVeEntera(f), '[Crear 390] la pregunta sin código que ofrecer se ve entera')
    await captura(pagina, 'crear-la-ot-cambiar-el-codigo-390')
    comprobar(await llevaAlCampo(pagina, f, codigo), '[Crear 390] «Cambiar el código» lleva al campo, que queda a la vista')
    comprobar((await preguntas(f).count()) === 1 && (await codigo.inputValue()) === C('ADEL'), '[Crear 390] y mientras no se cambia, la pregunta sigue y lo escrito también')
    await captura(pagina, 'crear-la-ot-en-el-campo-390')
    comprobar(errores.length === 0, `[Crear 390] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }
  {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, MONITOR)
    const { f, codigo, emitir } = await abrirCrear(pagina, 'A', 2)
    await codigo.fill(conBarra(C('ADEL')))
    await emitir.click()
    await preguntas(f).waitFor({ timeout: 30000 })
    comprobar(limpio(await laPregunta(f).innerText()) === `El código ${C('ADEL')} todavía no es de ninguna unidad y ya tiene registrado: 1 requerimiento. Si se lo das a esta, después ya no se cambia. Si no es de esta unidad, cambia el código.`,
      '[Crear] el código que ya tiene algo y no es de ninguna unidad se confirma, aunque se escriba con otro separador')
    await pagina.waitForFunction(() => document.activeElement?.hasAttribute('data-cambiar-el-codigo'), null, { timeout: 5000 }).catch(() => {})
    comprobar(await pagina.evaluate(() => document.activeElement?.hasAttribute('data-cambiar-el-codigo')) && (await loQueDice(preguntas(f).locator('[data-cambiar-el-codigo]'))) === limpio(await laPregunta(f).innerText()),
      '[Crear] sin código que ofrecer, el cursor va a «Cambiar el código», que lee la pregunta')
    comprobar(await llevaAlCampo(pagina, f, codigo), '[Crear] y ese botón lleva al campo, que queda a la vista')
    await codigo.fill(conBarra(C('B')))
    comprobar((await preguntas(f).count()) === 0, '[Crear] al escribir otro, esa pregunta se va')
    await emitir.click()
    await preguntas(f).waitFor({ timeout: 30000 })
    const dice = limpio(await laPregunta(f).innerText())
    comprobar(dice === `El código ${C('B')} ya es de la unidad de la OT ${deB.numero}. Esta OT se suma a esa unidad: si es otro vehículo, cambia el código.`, `[Crear] el de otra OT del cliente se pregunta («${dice}»)`)
    await captura(pagina, 'crear-la-ot-se-suma-1440')
    await preguntas(f).locator('input').check()
    await emitir.click()
    await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}/, { timeout: 45000 })
    const sumada = await otNueva(cot.A.id, 2)
    comprobar(sumada?.unidad_id === deB.unidad_id && sumada.codigo === C('B'), '[Crear] confirmado, la OT entra en esa unidad, que conserva su código como estaba')
    const avisos = await consulta('select titulo, cuerpo, ruta from public.notificaciones where origen_id = any($1::uuid[])', [[sumada?.id, cot.A.id]])
    const conCodigo = avisos.map((a) => decodeURIComponent(`${a.titulo} ${a.cuerpo} ${a.ruta}`)).filter((a) => a.includes(`PRB_CAR${sello}`))
    comprobar(conCodigo.some((a) => a.includes(`/diseno/codigo?codigo=${C('B')}`)) && !conCodigo.some((a) => a.includes(conBarra(C('B')))),
      `[Crear] y el aviso a Diseño lleva a ese código, no al escrito con la barra (${conCodigo.length} avisos)`)
    comprobar(errores.length === 0, `[Crear] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }

  // -------------------------------------------- 3. La factura de antes de su OT
  for (const [nombre, tamano] of [['1440', MONITOR], ['390', TELEFONO]]) {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, tamano)
    const { f, codigo, emitir } = await abrirCrear(pagina, 'C')
    const nota = limpio(await f.locator('[data-unidad-ya-facturada]').innerText().catch(() => ''))
    comprobar(nota === 'La cotización ya tiene factura: Contabilidad la registró antes de su OT, y toma el código interno que pongas aquí. Revísalo bien: con la factura, después ya no se corrige.',
      `[Factura ${nombre}] «Crear la OT» avisa de la factura («${nota}»)`)
    comprobar((await loQueDice(codigo)).startsWith('La cotización ya tiene factura:'), `[Factura ${nombre}] y el lector lo lee al llegar al código`)
    comprobar((await seSale(pagina)) <= 0, `[Factura ${nombre}] nada se sale de costado`)
    await captura(pagina, `crear-la-ot-ya-facturada-${nombre}`)
    if (nombre === '390') {
      await codigo.fill(C('C1'))
      await emitir.click()
      await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}/, { timeout: 45000 })
      const { codigo_interno } = await uno('select codigo_interno from public.facturas_venta where id = $1', [factura])
      comprobar(codigo_interno === C('C1'), `[Factura] la factura tomó el código (${codigo_interno}), sin preguntar nada de más`)
    }
    comprobar(errores.length === 0, `[Factura ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }

  // La de toda la cotización: dos unidades en una factura, sin ninguna OT.
  {
    const DE_TODAS = (n) => `La cotización ya tiene una factura por todas sus unidades: Contabilidad la registró antes de esta OT, y la parte de la unidad ${n} toma el código que pongas aquí. Revísalo bien: con la factura, después ya no se corrige.`
    // La 1 se emite en la primera vuelta; en la segunda queda la 2, que sigue esperando el suyo.
    for (const [nombre, tamano, tema, libre, ofrece] of [['1440', MONITOR, 'light', 1, 'Unidad 1 de 2 | Unidad 2 de 2'], ['390-oscuro', TELEFONO, 'dark', 2, 'Unidad 2 de 2']]) {
      const { pagina, contexto, errores } = await entrar(ADMINISTRACION, tamano, tema)
      const { f, codigo, emitir } = await abrirCrear(pagina, 'F', libre)
      const nota = limpio(await f.locator('[data-unidad-ya-facturada]').innerText().catch(() => ''))
      const opciones = (await f.locator('#crear-unidad option').allInnerTexts()).map(limpio)
      comprobar(nota === DE_TODAS(libre) && opciones.join(' | ') === ofrece, `[Factura de todas ${nombre}] «Crear la OT» la avisa, sin decir que ayude a elegir («${nota}»; ${opciones.join(' | ')})`)
      comprobar((await loQueDice(codigo)).startsWith('La cotización ya tiene una factura por todas'), `[Factura de todas ${nombre}] y el lector lo lee al llegar al código`)
      comprobar((await seSale(pagina)) <= 0, `[Factura de todas ${nombre}] nada se sale de costado`)
      await captura(pagina, `crear-la-ot-factura-de-todas-${nombre}`)
      if (nombre === '1440') {
        await codigo.fill(C('F1'))
        await emitir.click()
        await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}/, { timeout: 45000 })
        const partes = await consulta('select numero_de_unidad as n, codigo_interno as c from public.facturas_venta_unidades where factura_id = $1 order by 1', [facturaDeTodas])
        comprobar(partes.length === 2 && partes[0].c === C('F1') && partes[1].c === null, `[Factura de todas] la parte de la unidad 1 tomó el código, y la 2 sigue esperando (${partes.map((p) => p.c ?? 'sin código').join(', ')})`)
      } else {
        await pagina.goto(`${BASE}/cotizaciones/pdf?q=${encodeURIComponent(cot.F.numero)}`, { waitUntil: 'networkidle' })
        await pagina.locator(`li[id="${cot.F.id}"]`).getByRole('button', { name: /^Subir el PDF de la OT/ }).click()
        const v = pagina.locator(VENTANA)
        const enLaVentana = limpio(await v.locator('[data-unidad-ya-facturada]').innerText({ timeout: 15000 }).catch(() => ''))
        comprobar(enLaVentana === DE_TODAS(libre), `[Factura de todas ${nombre}] «Subir el PDF» también («${enLaVentana.slice(0, 150)}…»)`)
      }
      comprobar(errores.length === 0, `[Factura de todas ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
      await contexto.close()
    }
  }

  // -------------------------------------------- 4. «Subir el PDF de la OT»
  const pdf = join(CAPTURAS, 'OT-DE-PRUEBA.pdf')
  writeFileSync(pdf, '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n')
  for (const [nombre, tamano] of [['1440', MONITOR], ['390', TELEFONO]]) {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, tamano)
    await pagina.goto(`${BASE}/cotizaciones/pdf?q=${encodeURIComponent(cot.D.numero)}`, { waitUntil: 'networkidle' })
    await pagina.locator(`li[id="${cot.D.id}"]`).getByRole('button', { name: 'Subir el PDF de la OT' }).click()
    const v = pagina.locator(VENTANA)
    const codigo = v.locator('#eo-codigo-interno')
    await codigo.waitFor({ timeout: 15000 })
    await v.locator('input[type="file"]').setInputFiles(pdf)
    await v.locator('#eo-numero').fill(await numeroLibre())
    await v.locator('#eo-tipo').selectOption('SEMIRREMOLQUE')
    await codigo.fill(C('ADEL').toLowerCase())
    const antes = { ots: await otsDe(cot.D.id), sueltos: await enStorage() }
    const guardar = v.getByRole('button', { name: 'Guardar código y OT' })
    await guardar.click()
    await preguntas(v).waitFor({ timeout: 30000 })
    const textos = (await preguntas(v).locator('[data-pregunta-del-codigo] p').allInnerTexts()).map(limpio)
    comprobar(textos.length === 2 && textos[0].startsWith(`La OT ${anuladaD.numero}, que se anuló, dejó registrado en ${LARGO}`) && textos[1].startsWith(`El código ${C('ADEL')} todavía no es de ninguna unidad`),
      `[PDF ${nombre}] pregunta las dos cosas (${textos.map((t) => t.slice(0, 60)).join(' | ')})`)
    comprobar((await v.locator('[role="alert"]').count()) === 0 && limpio(await preguntas(v).locator('p').first().innerText()) === 'La OT todavía no se guardó: confirma el código.',
      `[PDF ${nombre}] dice que todavía no se guardó, sin nada en rojo`)
    await pagina.waitForFunction(() => document.activeElement?.hasAttribute('data-usar-el-codigo-anulado'), null, { timeout: 5000 }).catch(() => {})
    comprobar(await pagina.evaluate(() => document.activeElement?.hasAttribute('data-usar-el-codigo-anulado')), `[PDF ${nombre}] el cursor va a «Usar…», lo primero de la primera pregunta`)
    comprobar(await seVeEntera(v), `[PDF ${nombre}] y las dos preguntas quedan enteras a la vista`)
    comprobar((await otsDe(cot.D.id)) === antes.ots && (await enStorage()) === antes.sueltos, `[PDF ${nombre}] no se cargó nada ni quedó el PDF suelto`)
    comprobar(await v.evaluate((el) => Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1, `[PDF ${nombre}] nada se sale de costado`)
    comprobar(await preguntas(v).evaluate((el) => el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('button')].every((b) => b.scrollWidth <= b.clientWidth && b.getBoundingClientRect().right <= el.getBoundingClientRect().right)),
      `[PDF ${nombre}] ni un código de ${LARGO.length} letras, dentro de la caja y de su botón`)
    await captura(pagina, `subir-el-pdf-pregunta-${nombre}`)
    if (nombre === '390') {
      const casillas = preguntas(v).locator('input')
      const alto = await preguntas(v).locator('label').first().evaluate((el) => el.getBoundingClientRect().height)
      comprobar(alto >= 44, `[PDF 390] la casilla se toca con el dedo (${Math.round(alto)} px)`)
      comprobar(await llevaAlCampo(pagina, v, codigo), '[PDF 390] «Cambiar el código» lleva al campo dentro de la ventana')
      await casillas.nth(0).check()
      await casillas.nth(1).check()
      await guardar.click()
      await v.waitFor({ state: 'hidden', timeout: 45000 })
      const o = await otNueva(cot.D.id, 1)
      comprobar(o?.codigo === C('ADEL') && o.unidad_id !== anuladaD.unidad_id, `[PDF 390] contestadas, la OT ${o?.numero} entra con ${o?.codigo}`)
      comprobar((await enStorage()) === antes.sueltos, '[PDF 390] con un solo PDF, el suyo')
    }
    comprobar(errores.length === 0, `[PDF ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }

  // -------------------------------------------- 5 y 6. «Poner cliente» y «Editar OT»
  {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, MONITOR)
    await pagina.goto(`${BASE}/ordenes/${sinCliente.id}`, { waitUntil: 'networkidle' })
    await pagina.getByRole('combobox', { name: 'Cliente de la orden' }).selectOption(cliente)
    await pagina.getByRole('button', { name: 'Poner el cliente' }).click()
    await pagina.getByRole('button', { name: 'Poner el cliente' }).waitFor({ state: 'detached', timeout: 20000 })
    const o = await uno('select o.unidad_id, u.codigo_interno as codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = $1', [sinCliente.id])
    const { codigo_interno: antes } = await uno('select codigo_interno from public.unidades where id = $1', [delTaller])
    comprobar(o.unidad_id === suUnidad && o.codigo === C('TALLER') && antes === null, `[Poner cliente] la OT pasa a la unidad del cliente con su código (${o.codigo}), y la de antes queda sin él`)
    const puesto = limpio(await pagina.locator('[data-cliente-puesto]').innerText({ timeout: 5000 }).catch(() => ''))
    comprobar(puesto === `Se le puso el cliente: CLIENTE DE PRUEBA ${sello} S.A.C. La OT pasó a la unidad ${placa} que ese cliente ya tenía registrada, con su código ${C('TALLER')}.`
      && (await pagina.evaluate(() => Boolean(document.activeElement?.querySelector('[data-cliente-puesto]')))), `[Poner cliente] y la pantalla dice qué pasó, con el cursor ahí («${puesto}»)`)
    await captura(pagina, 'poner-el-cliente-1440')
    await pagina.goto(`${BASE}/codigos-internos/detalle?codigo=${encodeURIComponent(C('TALLER'))}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('main').innerText()).includes(sinCliente.numero), '[Poner cliente] y el código sigue con su OT en Códigos internos')

    await pagina.goto(`${BASE}/ordenes/${deE.id}`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Editar OT', exact: true }).click()
    const v = pagina.locator(VENTANA)
    const campo = v.locator('#editar-codigo')
    await campo.waitFor({ timeout: 15000 })
    await campo.fill(C('B'))
    await v.locator('#editar-motivo').fill('Prueba: el código de otra unidad')
    await v.getByRole('button', { name: 'Guardar con historial' }).click()
    await v.locator('[role="alert"]').waitFor({ timeout: 20000 })
    const dice = await loQueDice(campo)
    comprobar(/^El código PRB_CAR\d+_B ya identifica otra unidad: la de la OT [\d-]+, de CLIENTE DE PRUEBA \d+ S\.A\.C\.$/.test(dice), `[Editar OT] dice de qué OT es («${dice}»)`)
    await captura(pagina, 'editar-ot-de-quien-es-1440')
    // El que ya tiene algo, escrito con otro separador: se confirma y queda como estaba.
    await campo.fill(conBarra(C('SUELTO')))
    await v.getByRole('button', { name: 'Guardar con historial' }).click()
    await v.locator('#editar-codigo-confirmado').waitFor({ timeout: 20000 })
    comprobar(limpio(await v.locator('#editar-codigo-por-confirmar').innerText()).startsWith(`El código ${C('SUELTO')} todavía no es de ninguna unidad y ya tiene registrado: 1 requerimiento.`), '[Editar OT] con otro separador pregunta por el que ya está')
    await v.locator('#editar-codigo-confirmado').check()
    await v.getByRole('button', { name: 'Guardar con historial' }).click()
    await v.waitFor({ state: 'hidden', timeout: 30000 })
    const { codigo: quedo } = await uno('select u.codigo_interno as codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = $1', [deE.id])
    comprobar(quedo === C('SUELTO') && (await pagina.getByText(`El código quedó ${C('SUELTO')}, como ya estaba escrito en lo registrado.`).count()) === 1, `[Editar OT] y lo guarda como estaba, y lo dice (${quedo})`)
    comprobar(errores.length === 0, `[Poner cliente y Editar OT] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }

  // -------------------------------------------- 7. Sin la migración, o sin poder preguntar
  {
    for (const o of [await otNueva(cot.D.id, 1)]) await anular(o.id)
    const { pagina, contexto } = await entrar(ADMINISTRACION, MONITOR)
    const { f, codigo, emitir } = await abrirCrear(pagina, 'D')
    await codigo.fill(C('Z'))
    escondida = 'revoke'
    await base.query('revoke execute on function public.antes_de_dar_el_codigo(uuid, integer, text, uuid) from authenticated')
    const antes = await otsDe(cot.D.id)
    await emitir.click()
    const alerta = f.locator('[role="alert"]')
    await alerta.waitFor({ timeout: 30000 })
    comprobar(limpio(await alerta.innerText()) === `No se pudo comprobar si el código ${C('Z')} ya tiene algo registrado. No se guardó nada: vuelve a intentar en un momento.` && (await otsDe(cot.D.id)) === antes,
      `[Sin poder preguntar] no se emite y se dice («${limpio(await alerta.innerText())}»)`)
    await base.query('grant execute on function public.antes_de_dar_el_codigo(uuid, integer, text, uuid) to authenticated')
    escondida = 'rename'
    await base.query('alter function public.antes_de_dar_el_codigo(uuid, integer, text, uuid) rename to antes_de_dar_el_codigo_escondida')
    await emitir.click()
    await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}/, { timeout: 45000 })
    comprobar((await otNueva(cot.D.id, 1))?.codigo === C('Z'), '[Sin la migración] la OT se emite como antes')
    await contexto.close()
    await base.query('alter function public.antes_de_dar_el_codigo_escondida(uuid, integer, text, uuid) rename to antes_de_dar_el_codigo')
    escondida = null
  }

  // -------------------------------------------- 8. Quién pregunta
  for (const [quien, correo] of [['Gerencia', GERENCIA], ['Ventas', VENTAS]]) {
    const r = await comoCuenta(correo, 'select * from public.antes_de_dar_el_codigo($1, 1, $2, gen_random_uuid())', [cot.D.id, C('B')]).then(() => 'contestó', (e) => e.code)
    comprobar(r === '42501', `[${quien}] no carga la OT, y no se le contesta (${r})`)
  }
  const anonimo = await fetch(`${API}/rest/v1/rpc/antes_de_dar_el_codigo`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_cotizacion: cot.D.id, p_unidad: 1, p_codigo: C('B'), p_orden: randomUUID() }),
  })
  comprobar(anonimo.status >= 400, `[Sin sesión] tampoco (${anonimo.status})`)

  // -------------------------------------------- 10. Dos personas a la vez
  {
    const suya = `Q${sello.slice(0, 2)}-${sello.slice(2, 5)}`
    await uno(`insert into public.unidades (cliente_id, placa, tipo_vehiculo) values ($1, $2, 'CAMION') returning id`, [cliente, suya])
    const { id: taller } = await uno(`insert into public.unidades (placa, tipo_vehiculo, codigo_interno) values ($1, 'CAMION', $2) returning id`, [suya, C('VEZ')])
    const { id: orden } = await uno(
      `insert into public.ordenes_trabajo (unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
       values ($1, true, $2, $3, public.sumar_dias_habiles(current_date, 30)) returning id`, [taller, sede, `Prueba ${sello} · a la vez`])
    await requerir(C('VEZ'), 1)
    // La otra persona pone el cliente y todavía no termina cuando esta carga la OT.
    const otra = new pg.Client(CONEXION)
    await otra.connect()
    await otra.query('begin')
    await otra.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [admin, JSON.stringify({ sub: admin, role: 'authenticated' })])
    await otra.query('set local role authenticated')
    await otra.query('select public.poner_cliente_a_orden($1, $2)', [orden, cliente])
    const carga = cargar('G', C('VEZ')).then(() => 'entró', (e) => e.message)
    await new Promise((listo) => setTimeout(listo, 1500))
    await otra.query('commit')
    await otra.end()
    const dijo = await carga
    comprobar(dijo === `El código interno ${C('VEZ')} acaba de pasar a otra unidad de este cliente: recarga la pantalla y vuelve a cargar la OT.` && (await otsDe(cot.G.id)) === 0,
      `[A la vez] quien carga la OT espera, y no se le manda a elegir otro código («${dijo}»)`)
    const pregunta = await comoCuenta(ADMINISTRACION, 'select que from public.antes_de_dar_el_codigo($1, 1, $2, gen_random_uuid())', [cot.G.id, C('VEZ')])
    comprobar(pregunta.length === 1 && pregunta[0].que === 'DE_OTRA_OT', `[A la vez] y al volver a cargarla se le pregunta por ese código (${JSON.stringify(pregunta)})`)
  }
} finally {
  if (escondida === 'revoke') await base.query('grant execute on function public.antes_de_dar_el_codigo(uuid, integer, text, uuid) to authenticated')
  if (escondida === 'rename') await base.query('alter function public.antes_de_dar_el_codigo_escondida(uuid, integer, text, uuid) rename to antes_de_dar_el_codigo').catch(() => {})
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
