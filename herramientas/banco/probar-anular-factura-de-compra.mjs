/**
 * Anular un comprobante de compra mal registrado (migración 20270122110000,
 * decisión 12 del dueño), con clic real y la cuenta de cada puesto, nunca ADMIN,
 * a 1440 y a 390 px:
 *
 *   1. Contabilidad anula en Adquisiciones una factura sin pagos: la ventana dice
 *      qué va a pasar, sin motivo no pasa, y con motivo la fila queda tachada con
 *      quién, cuándo, por qué y de qué OC era. La OC vuelve a esperar su factura.
 *   2. Tesorería deja de verla en Cuentas por pagar y recibe su aviso. El mismo
 *      número se registra otra vez.
 *      El aviso la lleva a la fila tachada.
 *   3. Dos pestañas: la segunda se entera de que ya está anulada, y al cerrar la ve tachada.
 *   4. Desde «Por pagar» la fila se va y el aviso se queda, con el cursor.
 *   5. La que tiene un pago dice que Tesorería lo anula primero, sin pedir motivo.
 *   6. El borrador también se descarta. Sin respuesta, lo dice la ventana y, al cerrarla, la lista.
 *   7. La que tomó sola lo pagado por la boleta de su OC: ni la ventana ni el aviso
 *      dicen que ya no se paga, sino que lo pagado sigue en la OC.
 *   8. La que descontó lo pagado a cuenta de otra OC del proveedor: dice de cuál es y
 *      que lo descuenta la factura siguiente.
 *   9. La que era una parte de su OC: la que la completaba queda como parcial, y la buena entra.
 *      Si esa otra completa dos OC, la ventana no da por hecho lo que solo sabe la base.
 *  10. Logística, Tesorería y Gerencia no ven el botón, y la base no los deja.
 *
 * Emite sus OC y facturas (nueve y once por ancho) y las deja: un documento numerado no
 * se borra. Emitir, aprobar, registrar y pagar se hace con las funciones de la base
 * y la sesión de quien lo hace.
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

const usuario = async (puesto) => (await consulta('select id::text from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`]))[0]?.id

/** Un paso con la función de la base y la sesión de quien lo da, confirmado. */
async function como(puesto, sql, valores = []) {
  const id = await usuario(puesto)
  if (!id) throw new Error(`No hay cuenta de ${puesto}: prepara el banco de nuevo.`)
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

// ------------------------------------------------------------ las compras de la prueba
const [material] = await consulta(
  `select m.id::text, m.descripcion from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id
    where m.activo and u.codigo = 'UND' order by m.codigo limit 1`,
)
const [proveedor] = await consulta(
  `select id::text, razon_social, numero_documento as ruc from public.proveedores where activo and tipo_documento = 'RUC' and direccion is not null order by razon_social limit 1`,
)
const [{ hoy }] = await consulta(`select (now() at time zone 'America/Lima')::date::text as hoy`)
const [{ id: caja }] = await consulta(`select id::text from public.cajas where activa and moneda = 'PEN' and tipo = 'BANCO' order by nombre limit 1`)
if (!material || !proveedor || !caja) throw new Error('Al banco le faltan materiales, proveedor o caja: prepáralo de nuevo.')

/** Una OC directa, con factura o con boleta, aprobada por Gerencia. */
async function compra(conFactura = true, de = proveedor, precio = 12.5) {
  const id = randomUUID()
  await como(
    'logistica',
    `select public.emitir_compra_directa($1, $2, $3, 'Reposición del almacén', jsonb_build_array(jsonb_build_object('material_id', $4::text, 'cantidad', 20, 'precio', $6::numeric)),
       (now() at time zone 'America/Lima')::date + 3, 'CONTADO', 0, 'PEN', $5, 'STOCK')`,
    [id, de.id, `COT-${id.slice(0, 6)}`, material.id, conFactura, precio],
  )
  await como('gerencia', 'select public.aprobar_compra($1)', [id])
  const [{ numero, total }] = await consulta('select numero, public.total_orden_compra(id)::float8 as total from public.ordenes_compra_materiales where id = $1', [id])
  return { id, numero, total }
}

/** El archivo que la pantalla sube antes de registrar, con quien lo sube. */
async function subir(bucket, ruta, puesto) {
  const id = await usuario(puesto)
  await consulta(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ($1, $2, $3::uuid, $3, '{"mimetype": "application/pdf", "size": 2048}')`,
    [bucket, ruta, id],
  )
  return ruta
}

/** Contabilidad registra la factura de la OC, como la deja su pantalla; `borrador`, sin su PDF; `anexo`, el que subió Logística; `parte`, por menos que la OC, si es parcial y las demás OC que cubre enteras. */
async function facturar(oc, numero, borrador = false, anexo = null, de = proveedor, parte = null) {
  const id = randomUUID()
  await como(
    'contabilidad',
    `insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, orden_compra_id, documento_compra_id)
     values ($1, 'FACTURA_COMPRA', $2, $3, $4, $5::date, $5::date, 'PEN', $6, 'CONTADO', $7, $8)`,
    [id, de.razon_social, de.ruc, numero, hoy, parte?.total ?? oc.total, parte ? null : oc.id, anexo],
  )
  if (parte) await como('contabilidad', 'insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values ($1, $2, $3)', [id, oc.id, parte.parcial])
  for (const mas of parte?.con ?? []) await como('contabilidad', 'insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id) values ($1, $2)', [id, mas.id])
  if (!borrador) {
    const ruta = await subir('comprobantes-financieros', `adquisiciones/${id}/comprobante.pdf`, 'contabilidad')
    await como('contabilidad', `update public.adquisiciones set ruta_storage = $2, estado = 'REGISTRADA' where id = $1`, [id, ruta])
  }
  return { id, numero }
}
const comoQuedo = async (f) =>
  (await consulta('select a.estado, a.motivo_anulacion as motivo, u.correo as por, a.orden_compra_id as oc from public.adquisiciones a left join public.usuarios u on u.id = a.anulada_por where a.id = $1', [f.id]))[0]
const esperaFactura = async (oc) => (await como('contabilidad', 'select 1 from public.compras_sin_factura() c where c.orden_compra_id = $1', [oc.id])).length === 1

const avisos = async (puesto, titulo, trozo) =>
  (await consulta(`select count(*)::int as n from public.notificaciones where usuario_id = $1 and titulo = $2 and cuerpo like '%' || $3 || '%'`,
    [await usuario(puesto), titulo, trozo]))[0].n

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
  escuchar(pagina, `${puesto} (${ancho})`)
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

/** Mientras se corta a propósito la respuesta: el navegador lo anota en la consola. */
let sinRespuesta = false
function escuchar(pagina, quien) {
  const anotar = (texto) => sinRespuesta || errores.push(`${quien}: ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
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

/** Con el cursor encima, dentro de la pantalla y sin que nada lo tape. */
const aLaVista = (donde) =>
  donde.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const encima = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2)
    return document.activeElement === el && r.top >= 0 && r.bottom <= window.innerHeight && (el === encima || el.contains(encima))
  })

/** El botón de esa factura que se ve a ese ancho: la tabla y la ficha del teléfono van las dos en la página. */
const boton = (pagina, f) => pagina.locator(`[data-anular-factura="${f.numero}"]`).locator('visible=true')
const anulada = (pagina, f) => pagina.locator(`[data-anulada="${f.numero}"]`).locator('visible=true')

async function anular(ancho) {
  console.log(`\n— ${ancho} px · Contabilidad anula una factura mal registrada`)
  const n = `${ancho}${String(Date.now()).slice(-4)}`
  const oc = await compra()
  const f = await facturar(oc, `F654-${n}`)
  const con = await sesion('contabilidad', ancho)
  const otra = await con.context().newPage()
  escuchar(otra, `contabilidad, segunda pestaña (${ancho})`)
  await ir(otra, '/adquisiciones?vista=facturas')
  await ir(con, '/adquisiciones?vista=facturas')
  comprobar(!(await esperaFactura(oc)), `la ${oc.numero} no espera factura: la tiene`)
  await capturar(con, `anular-factura-${ancho}-01-fila.png`, boton(con, f))
  await boton(con, f).click()
  const ventana = con.getByRole('dialog')
  await ventana.waitFor({ timeout: 10000 })
  const dice = limpio(await ventana.innerText())
  comprobar(/Queda tachado en la lista/.test(dice) && /ya no se paga/.test(dice) && dice.includes(`La ${oc.numero} queda sin él`) && /No vuelve atrás/.test(dice), `la ventana dice qué va a pasar: «${dice.slice(0, 330)}»`)
  const motivo = ventana.locator('textarea[name="motivo"]')
  const porque = 'Se registró dos veces: la buena es la que sigue'
  await motivo.fill(porque)
  await capturar(con, `anular-factura-${ancho}-02-ventana.png`)
  await motivo.fill('no va             ')
  await ventana.locator('button[type="submit"]').click()
  comprobar(await hasta(() => ventana.getByText('Cuenta por qué se anula, en al menos 10 caracteres.').isVisible(), Boolean, 8000) &&
    (await hasta(() => motivo.evaluate((el) => document.activeElement === el), Boolean, 5000)) && (await comoQuedo(f)).estado === 'REGISTRADA', 'sin un motivo de verdad no pasa, y el cursor queda en él')
  await motivo.fill(porque)
  await ventana.locator('button[type="submit"]').click()
  const quedo = await hasta(() => comoQuedo(f), (q) => q.estado === 'ANULADA')
  comprobar(quedo.estado === 'ANULADA' && quedo.motivo === porque && /^contabilidad/.test(quedo.por) && quedo.oc === null, 'la base la anula con su motivo y quién')
  const verde = con.locator('main [role="status"]', { hasText: `Comprobante ${f.numero} anulado` })
  await verde.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(await hasta(() => aLaVista(verde), Boolean, 5000), `y la pantalla lo dice, con el cursor: «${limpio(await verde.innerText().catch(() => ''))}»`)
  await anulada(con, f).waitFor({ timeout: 15000 }).catch(() => {})
  const enLaFila = limpio(await anulada(con, f).innerText().catch(() => ''))
  const tachados = await con.getByText(f.numero, { exact: true }).locator('visible=true').first().evaluate((el) => getComputedStyle(el).textDecorationLine)
  comprobar(enLaFila.includes(porque) && enLaFila.includes(`era de la ${oc.numero}`) && tachados === 'line-through' && (await boton(con, f).count()) === 0,
    `la fila queda tachada, con por qué, quién y de qué OC era, y sin botón: «${enLaFila}»`)
  const laOc = anulada(con, f).getByRole('link', { name: oc.numero })
  comprobar((await laOc.getAttribute('href').catch(() => '')) === `/compras/${oc.id}/pdf`, 'y desde la fila anulada se abre su OC')
  await capturar(con, `anular-factura-${ancho}-03-anulada.png`, anulada(con, f))
  await sinDesborde(con, 'Adquisiciones, con la anulada')
  comprobar(await esperaFactura(oc), `la ${oc.numero} vuelve a esperar su factura`)

  // La segunda pestaña no la anula otra vez.
  await boton(otra, f).click()
  await otra.getByRole('dialog').locator('textarea[name="motivo"]').fill('Otro motivo distinto, desde otra pestaña')
  await otra.getByRole('dialog').locator('button[type="submit"]').click()
  const alerta = otra.getByRole('dialog').getByRole('alert')
  await alerta.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/ya está anulado desde el/.test(limpio(await alerta.innerText().catch(() => ''))) && (await comoQuedo(f)).motivo === porque, `la segunda pestaña se entera: «${limpio(await alerta.innerText().catch(() => ''))}»`)
  await otra.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  await anulada(otra, f).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await anulada(otra, f).count()) === 1 && (await boton(otra, f).count()) === 0, 'y al cerrar la ventana, la fila ya sale tachada')
  await otra.close()

  const tes = await sesion('tesoreria', ancho)
  await ir(tes, '/tesoreria/por-pagar')
  comprobar((await tes.locator(`#factura-${f.id}`).count()) === 0 && (await avisos('tesoreria', `Ya no se paga: ${f.numero}`, porque)) === 1, 'Tesorería ya no la tiene por pagar, y recibió su aviso')
  const [{ ruta }] = await consulta('select ruta from public.notificaciones where origen_id = $1 and titulo = $2 limit 1', [f.id, `Ya no se paga: ${f.numero}`])
  await ir(tes, ruta)
  comprobar(await hasta(() => anulada(tes, f).evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight }), Boolean, 8000), `y el aviso la lleva a la fila tachada (${ruta.split('#')[0]})`)
  comprobar((await anulada(tes, f).count()) === 1 && (await tes.locator('[data-anular-factura]').count()) === 0, 'la lee tachada en Adquisiciones, sin el botón')

  // El mismo número, ahora bien; desde «Por pagar» la fila se va y el aviso se queda.
  const buena = await facturar(oc, f.numero)
  comprobar((await comoQuedo(buena)).estado === 'REGISTRADA' && !(await esperaFactura(oc)), 'el mismo número se registra otra vez, y cubre la OC')
  await ir(con, '/adquisiciones?vista=por-pagar')
  await boton(con, buena).click()
  await con.getByRole('dialog').locator('textarea[name="motivo"]').fill('El proveedor la dio de baja y mandará otra')
  await con.getByRole('dialog').locator('button[type="submit"]').click()
  await verde.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await hasta(() => aLaVista(verde), Boolean, 5000)) && (await hasta(() => boton(con, buena).count(), (c) => c === 0, 8000)) === 0, 'anulada desde «Por pagar», la fila se va y el aviso queda a la vista')
  await con.screenshot({ path: `${CAPTURAS}/anular-factura-${ancho}-04-por-pagar.png` })
}

async function laPagadaYElBorrador(ancho) {
  console.log(`\n— ${ancho} px · La que ya tiene un pago y el borrador`)
  const n = `${ancho}${String(Date.now()).slice(-4)}`
  const oc = await compra()
  const f = await facturar(oc, `F655-${n}`)
  const pago = randomUUID()
  const ruta = await subir('pagos-facturas', `${f.id}/${pago}.pdf`, 'tesoreria')
  await como('tesoreria', `select public.registrar_pago_factura($1, $2, $3::date, 100, 'OP-654', $4, $5, null)`, [pago, f.id, hoy, ruta, caja])
  const suelto = await facturar(await compra(), `F656-${n}`, true)
  const con = await sesion('contabilidad', ancho)
  await ir(con, '/adquisiciones?vista=facturas')
  await boton(con, f).click()
  const ventana = con.getByRole('dialog')
  const dice = limpio(await ventana.innerText())
  comprobar(/Todavía no se puede anular/.test(dice) && /Tesorería ya pagó S\/ 100\.00/.test(dice) && /primero anule esos pagos/.test(dice) && (await ventana.locator('textarea').count()) === 0, `con un pago, dice quién lo destraba y no pide motivo: «${dice.slice(0, 260)}»`)
  await con.screenshot({ path: `${CAPTURAS}/anular-factura-${ancho}-05-con-pago.png` })
  await ventana.getByRole('button', { name: 'Cerrar' }).last().click()
  const no = await como('contabilidad', `select public.anular_adquisicion($1, 'Un motivo suficientemente largo')`, [f.id]).then(() => '', (e) => e.message)
  comprobar(/ya tiene pagos de Tesorería/.test(no) && (await comoQuedo(f)).estado === 'REGISTRADA', `la base tampoco lo deja: «${no}»`)

  await boton(con, suelto).click()
  comprobar(/Anular el borrador/.test(limpio(await ventana.innerText())), 'el borrador también se anula')
  // Sin señal, la primera vez: con la ventana abierta el cursor sigue en ella; al cerrarla se dice arriba.
  await ventana.locator('textarea[name="motivo"]').fill('Se empezó con la OC equivocada')
  sinRespuesta = true
  await con.route('**/*', (r) => (r.request().headers()['next-action'] && (r.request().postData() ?? '').includes(suelto.id) ? r.abort('failed') : r.continue()))
  await ventana.locator('button[type="submit"]').click()
  await ventana.getByRole('alert').waitFor({ timeout: 30000 }).catch(() => {})
  const adentro = await hasta(() => ventana.evaluate((el) => el.contains(document.activeElement)), Boolean, 5000)
  const rojo = limpio(await ventana.getByRole('alert').innerText().catch(() => ''))
  await con.unrouteAll({ behavior: 'ignoreErrors' })
  sinRespuesta = false
  const duda = con.locator('main').getByText(`No llegó la respuesta al anular ${suelto.numero}`)
  comprobar(/No llegó la respuesta/.test(rojo) && adentro && (await duda.count()) === 0, `sin respuesta, la ventana lo dice y se queda con el cursor: «${rojo}»`)
  await ventana.getByRole('button', { name: 'Cancelar' }).click()
  comprobar(await hasta(() => duda.isVisible().catch(() => false), Boolean, 8000), 'y al cerrarla, arriba queda dicho que no se sabe si se anuló')
  await boton(con, suelto).click()
  await ventana.locator('textarea[name="motivo"]').fill('Se empezó con la OC equivocada')
  await ventana.locator('button[type="submit"]').click()
  await hasta(() => comoQuedo(suelto), (q) => q.estado === 'ANULADA')
  await anulada(con, suelto).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await comoQuedo(suelto)).estado === 'ANULADA' && (await anulada(con, suelto).count()) === 1, 'y queda tachado, con su motivo')
  comprobar((await avisos('tesoreria', `Ya no se paga: ${suelto.numero}`, '')) === 0, 'del borrador no se avisa a Tesorería: nunca lo tuvo por pagar')

  for (const puesto of ['logistica', 'gerencia']) {
    const pagina = await sesion(puesto, ancho)
    await ir(pagina, '/adquisiciones?vista=facturas')
    comprobar((await pagina.locator('[data-anular-factura]').count()) === 0, `${puesto}: sin el botón`)
  }
  for (const puesto of ['logistica', 'gerencia', 'tesoreria', 'administracion', 'almacen']) {
    const rechazo = await como(puesto, `select public.anular_adquisicion($1, 'Un motivo suficientemente largo')`, [f.id]).then(() => '', (e) => e.message)
    comprobar(/No tiene el permiso adquisiciones\.registrar/.test(rechazo), `${puesto}: la base no lo deja`)
  }
}

/** Lo que Tesorería ya pagó por la boleta sigue pagado en la OC: decir «ya no se paga» mandaba a reclamarlo. */
async function laPagadaConBoleta(ancho) {
  console.log(`\n— ${ancho} px · La que tomó sola lo pagado por la boleta de su OC`)
  const numero = `F657-${ancho}${String(Date.now()).slice(-4)}`
  const oc = await compra(false)
  const pago = randomUUID()
  await como('tesoreria', `select public.registrar_pago_compra($1, $2, $3::date, $4, true, 'OP-657', 'B001-657', $5, $6, null)`,
    [pago, oc.id, hoy, oc.total, await subir('pagos-compras', `${oc.id}/${randomUUID()}.pdf`, 'tesoreria'), caja])
  const anexo = randomUUID()
  const ruta = await subir('documentos-compras', `compra/${oc.id}/${anexo}.pdf`, 'logistica')
  await como('logistica',
    `insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision)
     values ($1, $2, 'FACTURA', 'factura.pdf', $3, 'application/pdf', 2048, $4, $5, $6::date)`, [anexo, oc.id, ruta, await usuario('logistica'), numero, hoy])
  const f = await facturar(oc, numero, false, anexo)
  const con = await sesion('contabilidad', ancho)
  await ir(con, '/adquisiciones?vista=facturas')
  await boton(con, f).click()
  const ventana = con.getByRole('dialog')
  const dice = limpio(await ventana.innerText())
  comprobar(!/ya no se paga/.test(dice) && dice.includes(`ya pagados por la boleta de la ${oc.numero} siguen pagados: los toma la factura buena`), `la ventana dice que lo pagado sigue pagado: «${dice.slice(0, 330)}»`)
  await ventana.locator('textarea[name="motivo"]').fill('Se registró con el proveedor equivocado')
  await con.screenshot({ path: `${CAPTURAS}/anular-factura-${ancho}-06-con-boleta.png` })
  await ventana.locator('button[type="submit"]').click()
  await hasta(() => comoQuedo(f), (q) => q.estado === 'ANULADA')
  const verde = con.locator('main [role="status"]', { hasText: `Comprobante ${f.numero} anulado` })
  await verde.waitFor({ timeout: 15000 }).catch(() => {})
  const texto = limpio(await verde.innerText().catch(() => ''))
  comprobar((await comoQuedo(f)).estado === 'ANULADA' && !/ya no se paga/.test(texto) && texto.includes('siguen pagados: los toma la factura buena'), `se anula, y el aviso de la pantalla dice lo mismo: «${texto}»`)
  comprobar((await avisos('tesoreria', `Comprobante anulado: ${numero}`, 'siguen pagados en ella')) === 1 && (await avisos('tesoreria', `Ya no se paga: ${numero}`, '')) === 0, 'y a Tesorería le llega que lo pagado sigue pagado')
  const [{ vigente }] = await consulta('select anulado_en is null as vigente from public.pagos_orden_compra where id = $1', [pago])
  comprobar(vigente, 'el pago de la OC sigue en su sitio')
}

/** Lo pagado a cuenta de una OC lo descuenta la primera factura del proveedor, aunque sea de otra OC: al anularse, vuelve a quedar a cuenta. */
async function laQueDescontoLoAdelantado(ancho) {
  console.log(`\n— ${ancho} px · La que descontó lo pagado a cuenta de otra OC del proveedor`)
  // Uno propio y sin facturas con saldo, para que no tome otra lo adelantado.
  const [de] = await consulta(
    `insert into public.proveedores (tipo_documento, numero_documento, razon_social, direccion)
     select 'RUC', x.ruc, 'PROVEEDOR ADELANTO QA ' || x.ruc, 'Av. de Prueba 100, Lima'
       from (select '20' || lpad((600000000 + g)::text, 9, '0') as ruc from generate_series(1, 5000) g) x
      where public.ruc_es_valido(x.ruc) and not exists (select 1 from public.proveedores p where p.numero_documento = x.ruc)
      limit 1 returning id::text, razon_social, numero_documento as ruc`)
  const adelantada = await compra(true, de)
  const oc = await compra(true, de)
  const pago = randomUUID()
  await como('tesoreria', `select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', $1, 'El proveedor pide el adelanto para despachar')`, [adelantada.id])
  await como('tesoreria', `select public.registrar_pago_compra($1, $2, $3::date, 100, false, 'OP-658', null, $4, $5, null)`,
    [pago, adelantada.id, hoy, await subir('pagos-compras', `${adelantada.id}/${randomUUID()}.pdf`, 'tesoreria'), caja])
  const numero = `F658-${ancho}${String(Date.now()).slice(-4)}`
  const f = await facturar(oc, numero, false, null, de)
  const tomado = async (cual) => (await consulta('select coalesce(sum(monto), 0)::float8 as m from public.pagos_adquisicion where adquisicion_id = $1 and anulado_en is null', [cual.id]))[0].m
  comprobar((await tomado(f)) === 100, `la factura de la ${oc.numero} descontó sola los S/ 100.00 de la ${adelantada.numero}`)
  const con = await sesion('contabilidad', ancho)
  await ir(con, '/adquisiciones?vista=facturas')
  await boton(con, f).click()
  const ventana = con.getByRole('dialog')
  const dice = limpio(await ventana.innerText())
  const siguen = `Los S/ 100.00 ya pagados a cuenta de la ${adelantada.numero} siguen pagados al proveedor: los descuenta otra factura suya con saldo o, si no hay, la siguiente que registres.`
  comprobar(/y ya no se paga/.test(dice) && dice.includes(`La ${oc.numero} queda sin él`) && dice.includes(siguen), `la ventana dice de qué OC es lo pagado y que sigue a cuenta: «${dice.slice(0, 420)}»`)
  await ventana.locator('textarea[name="motivo"]').fill('El proveedor la dio de baja y mandará otra')
  await con.screenshot({ path: `${CAPTURAS}/anular-factura-${ancho}-07-a-cuenta.png` })
  await ventana.locator('button[type="submit"]').click()
  await hasta(() => comoQuedo(f), (q) => q.estado === 'ANULADA')
  const verde = con.locator('main [role="status"]', { hasText: `Comprobante ${numero} anulado` })
  await verde.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await comoQuedo(f)).estado === 'ANULADA' && (await tomado(f)) === 0 && limpio(await verde.innerText().catch(() => '')).includes(siguen), 'se anula, lo suelta y la pantalla lo dice')
  comprobar((await avisos('tesoreria', `Ya no se paga: ${numero}`, `Los S/ 100.00 que ya pagaste de la ${adelantada.numero} siguen a cuenta del proveedor`)) === 1, 'y a Tesorería le llega con la misma OC')
  const otra = await facturar(oc, numero, false, null, de)
  comprobar((await tomado(otra)) === 100, 'la que se registra después lo descuenta')
}

/** Anulada la parte, la que completaba la OC ya no la completa: si no, la buena no entraba. */
async function laParteDeUnaOc(ancho) {
  console.log(`\n— ${ancho} px · La que era una parte de su OC`)
  const n = `${ancho}${String(Date.now()).slice(-4)}`
  const oc = await compra()
  const f = await facturar(oc, `F659-${n}`, false, null, proveedor, { total: 95, parcial: true })
  const completa = await facturar(oc, `F660-${n}`, false, null, proveedor, { total: oc.total - 95, parcial: false })
  comprobar(!(await esperaFactura(oc)), `entre las dos cubren la ${oc.numero}`)
  const con = await sesion('contabilidad', ancho)
  await ir(con, '/adquisiciones?vista=facturas')
  await boton(con, f).click()
  const ventana = con.getByRole('dialog')
  const dice = limpio(await ventana.innerText())
  const queda = `La ${completa.numero}, que completaba la ${oc.numero}, queda como parcial`
  comprobar(dice.includes(queda), `la ventana dice qué pasa con la otra: «${dice.slice(0, 420)}»`)
  await ventana.locator('textarea[name="motivo"]').fill('Esa parte se registró con otro total')
  await con.screenshot({ path: `${CAPTURAS}/anular-factura-${ancho}-08-una-parte.png` })
  await ventana.locator('button[type="submit"]').click()
  await hasta(() => comoQuedo(f), (q) => q.estado === 'ANULADA')
  const [{ parcial }] = await consulta('select parcial from public.adquisiciones_ordenes_compra where adquisicion_id = $1', [completa.id])
  comprobar((await comoQuedo(f)).estado === 'ANULADA' && parcial && (await esperaFactura(oc)), 'se anula, la otra queda como parcial y la OC vuelve a esperar')
  await facturar(oc, f.numero, false, null, proveedor, { total: 95, parcial: true })
  comprobar(!(await esperaFactura(oc)), 'la buena entra con el mismo número, y la OC queda cubierta')
}

/** La que completaba dos OC: lo que falta en la chica se reparte entre las dos, y mirada sola parecía completa. */
async function laQueCompletabaDos(ancho) {
  console.log(`\n— ${ancho} px · La parte de una OC, y otra factura que completaba esa y una mayor`)
  const n = `${ancho}${String(Date.now()).slice(-4)}`
  const oc = await compra()
  const grande = await compra(true, proveedor, 900)
  const f = await facturar(oc, `F661-${n}`, false, null, proveedor, { total: 95, parcial: true })
  const completa = await facturar(oc, `F662-${n}`, false, null, proveedor, { total: oc.total + grande.total - 95, parcial: false, con: [grande] })
  const con = await sesion('contabilidad', ancho)
  await ir(con, '/adquisiciones?vista=facturas')
  await boton(con, f).click()
  const ventana = con.getByRole('dialog')
  const dice = limpio(await ventana.innerText())
  const queda = `La ${completa.numero} completaba la ${oc.numero}: si sola no la cubre entera, queda como parcial y la OC espera la factura de lo que falta.`
  comprobar(dice.includes(queda), `la ventana lo dice con un «si»: «${dice.slice(0, 420)}»`)
  await ventana.locator('textarea[name="motivo"]').fill('Esa parte era de otro cliente del proveedor')
  await con.screenshot({ path: `${CAPTURAS}/anular-factura-${ancho}-09-completaba-dos.png` })
  await ventana.locator('button[type="submit"]').click()
  await hasta(() => comoQuedo(f), (q) => q.estado === 'ANULADA')
  const parciales = await consulta('select orden_compra_id::text as oc from public.adquisiciones_ordenes_compra where adquisicion_id = $1 and parcial', [completa.id])
  comprobar(parciales.length === 1 && parciales[0].oc === oc.id && (await esperaFactura(oc)) && !(await esperaFactura(grande)),
    'queda como parcial solo en la OC de la parte, que vuelve a esperar; la otra sigue cubierta')
  await facturar(oc, f.numero, false, null, proveedor, { total: 95, parcial: true })
  comprobar(!(await esperaFactura(oc)), 'y la buena la cubre')
}

for (const ancho of ANCHOS) {
  await anular(ancho)
  await laPagadaYElBorrador(ancho)
  await laPagadaConBoleta(ancho)
  await laQueDescontoLoAdelantado(ancho)
  await laParteDeUnaOc(ancho)
  await laQueCompletabaDos(ancho)
  for (const { contexto } of abiertas.values()) await contexto.close()
  abiertas.clear()
}

comprobar(errores.length === 0, `sin errores en la consola del navegador${errores.length ? `: ${errores.slice(0, 5).join(' | ')}` : ''}`)
await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} comprobaciones fallan:\n - ${fallas.join('\n - ')}` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
