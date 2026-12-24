/**
 * «Ya no va a llegar» (migración 20270122100500, decisión 11 del dueño), con
 * clic real y la cuenta de cada puesto, nunca ADMIN, a 1440 y a 390 px:
 *
 *   1. Una OC de un RQ con dos insumos llega incompleta. Logística la ve en
 *      «Llegaron incompletas» de Órdenes de compra, con lo que falta y para quién
 *      es, y dice que un insumo ya no va a llegar: sin motivo no pasa, con motivo
 *      la OC deja de esperarlo y su fila guarda qué, por qué, quién y cuándo.
 *   2. El otro insumo sigue esperándose: Almacén lo recibe en su Control de
 *      compras, que ya no ofrece el que no llega, y la OC termina diciendo que el
 *      resto ya no viene.
 *   3. Lo que no llegó vuelve a la lista de Logística para comprarlo, y quien lo
 *      pidió lo lee en su RQ y en su aviso, con el motivo. Almacén y Contabilidad
 *      reciben el suyo.
 *   4. Dos pestañas: la segunda que cierra el mismo material se entera de que ya
 *      está cerrado, sin cambiar el motivo.
 *   5. Con el envío en camino la ventana no se cierra, y el rechazo del motivo deja
 *      el cursor en el motivo. Cerrado lo último, la tarjeta se va y el aviso se queda,
 *      a la vista y con el cursor.
 *   6. De la que no llegó nada, sin pagar, no se pide pago ni comprobante; la que
 *      llegó en parte propone pagar solo lo que llegó. De la que ya se pagó entera,
 *      Tesorería lee cuánto pedir de vuelta. La factura registrada por todo no se
 *      paga por todo: Contabilidad lee que espera la nota de crédito. Si la OC va en
 *      dos facturas, o en boletas de una parte que suman más de lo que llegó, no se
 *      sabe cuál lo cobra: la pantalla pide revisarlas antes de pagarlas, no esconde
 *      el botón y no propone el importe. Pagado lo que llegó, la factura sale de lo que
 *      Tesorería tiene por pagar y espera su nota de crédito: Contabilidad la registra
 *      como «Lo que se compró y no llegó», y la factura calza. Lo que se le devolvió al
 *      proveedor tampoco se paga, y una boleta se compara junto con las facturas de su OC.
 *   7. La OC con factura que Contabilidad todavía no registra se paga a cuenta (regla 24): de la
 *      que Tesorería ya pagó entera, lee cuánto sobra y que lo descuenta la próxima factura del
 *      proveedor; de la que no pagó, paga con clic solo lo que llegó, y con la factura por eso no
 *      queda nada que pagar ni que pedir.
 *   7b. Si otra factura del proveedor se lleva lo pagado a cuenta de esa OC, la fila dice lo que
 *      falta por su factura arriba y abajo, y nunca que lo que llegó ya está pagado.
 *   8. Si se corta la señal al enviar y sí entró, la pantalla lo dice aunque la
 *      línea ya no esté. El insumo del que no llegó nada también vuelve a la lista.
 *   9. Gerencia, Administración y Almacén no ven la tarjeta ni el botón.
 *
 * Emite sus propios RQ, OC y factura (dos, catorce y siete por ancho), da de alta un proveedor
 * de prueba por ancho, anexa dos boletas
 * de una parte, registra una nota de crédito y los deja: un documento numerado no se
 * borra. Lo que no es de este arreglo —pedir, emitir, aprobar, recoger, validar el
 * ingreso, devolver, pagar— se hace con las funciones de la base y la sesión de quien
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
const materiales = await consulta(
  `select m.id::text, m.descripcion from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id
    where m.activo and u.codigo = 'UND' order by m.codigo limit 2`,
)
const [proveedor] = await consulta(
  `select id::text, razon_social, numero_documento as ruc from public.proveedores where activo and tipo_documento = 'RUC' and direccion is not null order by razon_social limit 1`,
)
// Los de lo pagado a cuenta, uno por ancho: sin facturas, para que nadie más tome el adelanto. Con uno
// solo, la factura de S/ 100.00 del segundo ancho tomaba lo que sobró a cuenta en el primero (el más
// antiguo del RUC, como manda la regla 24) y no el de su vuelta.
const adelantados = await consulta(
  `select p.id::text, p.razon_social, p.numero_documento as ruc from public.proveedores p
    where p.activo and p.tipo_documento = 'RUC' and p.direccion is not null and p.id <> $1
      and p.razon_social not like 'PROVEEDOR DE PRUEBA %'  -- los del paso 7b pueden quedar con un anticipo libre
    order by (select count(*) from public.adquisiciones a where a.ruc_proveedor = p.numero_documento), p.razon_social limit $2`, [proveedor?.id ?? null, ANCHOS.length],
)
const [maestranza] = await consulta(`select id::text from public.areas where codigo = 'MTZ'`)
if (materiales.length < 2 || !proveedor || adelantados.length < ANCHOS.length || !maestranza) throw new Error(`Al banco le faltan materiales, área o proveedores con RUC (uno más un proveedor del pago a cuenta por ancho, ${ANCHOS.length + 1} en total): prepáralo de nuevo.`)
const [uno, dos] = materiales

const lineas = async (oc) =>
  consulta(`select d.id::text, d.material_id::text, d.cantidad::float8, d.no_llega::float8, d.no_llega_motivo
              from public.orden_compra_material_detalles d where d.orden_compra_id = $1`, [oc])
const numeroDe = async (oc) => (await consulta('select numero from public.ordenes_compra_materiales where id = $1', [oc]))[0].numero

/** La aprueba Gerencia, va y vuelve el conductor, y Almacén valida `llego` de cada material. */
async function llegaEnParte(oc, llego, nota) {
  await como('gerencia', 'select public.aprobar_compra($1)', [oc])
  await como('logistica', 'select public.programar_recojo($1, 30, null)', [oc])
  await como('conductor', 'select public.marcar_compra_en_recojo($1), public.marcar_compra_recogida($1)', [oc])
  await como('conductor', 'select public.marcar_compra_dejada_almacen($1)', [oc])
  await como(
    'almacen',
    `select public.validar_ingresos_compra($1, (
        select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', gen_random_uuid(), 'cantidad', ($2::jsonb ->> i.material_id::text)::numeric, 'observacion', $3::text))
          from public.ingresos_por_validar() i where i.orden_compra_id = $1), 'T001-9001')`,
    [oc, JSON.stringify(llego), nota],
  )
}

/** Un RQ de Maestranza con 10 de un insumo y 6 de otro, en una OC de la que llegan 7 y 2, o lo que se diga. */
async function compraDeRq(llego = { [uno.id]: 7, [dos.id]: 2 }) {
  const rq = randomUUID()
  const oc = randomUUID()
  await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, 'PLANTA', 'Consumibles para el armado de la tolva', null, $3::jsonb)`, [
    rq, maestranza.id, JSON.stringify([{ material_id: uno.id, cantidad: 10 }, { material_id: dos.id, cantidad: 6 }]),
  ])
  await como('almacen', `select public.rq_revisar_stock($1, '[{"item":1,"en_stock":0},{"item":2,"en_stock":0}]', null)`, [rq])
  const insumos = await consulta('select id::text, material_id::text from public.requerimiento_lineas where requerimiento_id = $1', [rq])
  const insumo = (m) => insumos.find((i) => i.material_id === m.id).id
  await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, $4, null, 'CONTADO', 0, 'PEN', true)`, [
    oc,
    JSON.stringify([
      { material_id: uno.id, cantidad: 10, precio: 12, insumos: [insumo(uno)] },
      { material_id: dos.id, cantidad: 6, precio: 20, insumos: [insumo(dos)] },
    ]),
    proveedor.id,
    `COT-${oc.slice(0, 6)}`,
  ])
  await llegaEnParte(oc, llego, 'El proveedor dijo que manda el resto')
  const [{ numero: numeroRq }] = await consulta('select numero from public.requerimientos where id = $1', [rq])
  return { id: oc, numero: await numeroDe(oc), rq: { id: rq, numero: numeroRq } }
}

/** Una OC directa para el almacén, de la que llegan 5 de 20 (o lo que se diga), con factura o con boleta. */
async function compraParaElAlmacen(llego = 5, conFactura = true, de = proveedor) {
  const id = randomUUID()
  await como(
    'logistica',
    `select public.emitir_compra_directa($1, $2, $3, 'Reposición del almacén', jsonb_build_array(jsonb_build_object('material_id', $4::text, 'cantidad', 20, 'precio', 12.5)),
       (now() at time zone 'America/Lima')::date + 3, 'CONTADO', 0, 'PEN', $5, 'STOCK')`,
    [id, de.id, `COT-${id.slice(0, 6)}`, uno.id, conFactura],
  )
  await llegaEnParte(id, { [uno.id]: llego }, llego === 0 ? 'No trajeron nada' : `Solo trajeron ${llego}`)
  return { id, numero: await numeroDe(id) }
}

const [{ hoy }] = await consulta(`select (now() at time zone 'America/Lima')::date::text as hoy`)
const [{ id: caja }] = await consulta(`select id::text from public.cajas where activa and moneda = 'PEN' and tipo = 'BANCO' order by nombre limit 1`)

/** El archivo que la pantalla sube antes de registrar, con quien lo sube. */
async function subir(bucket, ruta, puesto) {
  const id = await usuario(puesto)
  await consulta(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ($1, $2, $3::uuid, $3, '{"mimetype": "application/pdf", "size": 2048}')`,
    [bucket, ruta, id],
  )
  return ruta
}

/** Tesorería paga la OC con boleta entera. */
async function pagarTodo(oc) {
  const pago = randomUUID()
  const ruta = await subir('pagos-compras', `${oc.id}/${pago}.pdf`, 'tesoreria')
  await como('tesoreria', 'select public.registrar_pago_compra($1, $2, $3::date, 250, true, null, null, $4, $5, null)', [pago, oc.id, hoy, ruta, caja])
}

/** Tesorería paga a cuenta una OC con factura que Contabilidad todavía no registra (regla 24). */
async function pagarACuenta(oc, monto) {
  await como('tesoreria', `select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', $1, 'El proveedor no despacha sin el adelanto')`, [oc.id])
  const pago = randomUUID()
  const ruta = await subir('pagos-compras', `${oc.id}/${pago}.pdf`, 'tesoreria')
  await como('tesoreria', 'select public.registrar_pago_compra($1, $2, $3::date, $4, false, null, null, $5, $6, null)', [pago, oc.id, hoy, monto, ruta, caja])
}

/** Contabilidad registra la factura por el total de la OC, como la deja su pantalla. */
async function facturar(oc, numero) {
  const id = randomUUID()
  const [{ total }] = await consulta('select public.total_orden_compra($1)::float8 as total', [oc.id])
  await como(
    'contabilidad',
    `insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, orden_compra_id)
     values ($1, 'FACTURA_COMPRA', $2, $3, $4, $5::date, $5::date, 'PEN', $6, 'CONTADO', $7)`,
    [id, proveedor.razon_social, proveedor.ruc, numero, hoy, total, oc.id],
  )
  const ruta = await subir('comprobantes-financieros', `adquisiciones/${id}/comprobante.pdf`, 'contabilidad')
  await como('contabilidad', `update public.adquisiciones set ruta_storage = $2, estado = 'REGISTRADA' where id = $1`, [id, ruta])
  return { id, numero, total }
}

/** Tesorería paga esa factura. */
async function pagarFactura(factura, monto) {
  const pago = randomUUID()
  const ruta = await subir('pagos-facturas', `${factura.id}/${pago}.pdf`, 'tesoreria')
  await como('tesoreria', 'select public.registrar_pago_factura($1, $2, $3::date, $4, $5, $6, $7, null)', [pago, factura.id, hoy, monto, `OP-${pago.slice(0, 8)}`, ruta, caja])
}

/** Almacén le devuelve al proveedor algo de lo que llegó, y no lo repone. */
async function devolver(oc, cantidad) {
  const [{ id }] = await consulta(
    `select m.id::text from public.movimientos_materiales m join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id where d.orden_compra_id = $1 and m.tipo = 'INGRESO' limit 1`,
    [oc.id],
  )
  await como('almacen', `select public.devolver_al_proveedor($1, $2, $3, 'T001-9002', 'Llegaron golpeados y no sirven', false)`, [randomUUID(), id, cantidad])
}

/** Contabilidad registra una factura por una parte de la OC. */
async function facturarUnaParte(oc, numero, total, de = proveedor) {
  const id = randomUUID()
  await como(
    'contabilidad',
    `insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
     values ($1, 'FACTURA_COMPRA', $2, $3, $4, $5::date, $5::date, 'PEN', $6, 'CONTADO')`,
    [id, de.razon_social, de.ruc, numero, hoy, total],
  )
  if (oc) await como('contabilidad', 'insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values ($1, $2, true)', [id, oc.id])
  const ruta = await subir('comprobantes-financieros', `adquisiciones/${id}/comprobante.pdf`, 'contabilidad')
  await como('contabilidad', `update public.adquisiciones set ruta_storage = $2, estado = 'REGISTRADA' where id = $1`, [id, ruta])
  return { id, numero }
}

/** Logística anexa la boleta de una parte de la OC. */
async function anexarBoleta(oc, numero, monto) {
  const id = randomUUID()
  const ruta = await subir('documentos-compras', `compra/${oc.id}/${id}.pdf`, 'logistica')
  await como(
    'logistica',
    `insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
     values ($1, $2, 'COMPROBANTE', 'boleta.pdf', $3, 'application/pdf', 2048, $4, $5, $6::date, $7, true)`,
    [id, oc.id, ruta, await usuario('logistica'), numero, hoy, monto],
  )
  return { id, numero }
}

const avisos = async (puesto, titulo, trozo) =>
  (await consulta(`select count(*)::int as n from public.notificaciones where usuario_id = $1 and titulo = $2 and cuerpo like '%' || $3 || '%'`,
    [await usuario(puesto), titulo, trozo]))[0].n

const sinLeer = async (puesto, titulo) =>
  (await consulta('select count(*)::int as n from public.notificaciones where usuario_id = $1 and titulo = $2 and leida_en is null', [await usuario(puesto), titulo]))[0].n

/** Abre el aviso como desde la campana y dice qué fila quedó marcada. */
async function abrirAviso(pagina, puesto, titulo) {
  const [aviso] = await consulta('select id from public.notificaciones where usuario_id = $1 and titulo = $2 order by creado_en desc limit 1', [await usuario(puesto), titulo])
  await ir(pagina, `/avisos/abrir/${aviso?.id}`)
  const marcada = pagina.locator('[data-del-aviso]').first()
  await marcada.waitFor({ timeout: 10000 }).catch(() => {})
  return limpio(await marcada.innerText().catch(() => ''))
}

// ------------------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const abiertas = new Map()
let senalCortada = false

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

function escuchar(pagina, quien) {
  const anotar = (texto) => errores.push(`${quien}: ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    // La respuesta que la propia prueba corta deja su error en la consola: es lo esperado.
    if (m.type() === 'error' && !senalCortada && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) anotar(m.text())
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

const tarjetaDe = (pagina, oc) => pagina.locator(`#incompletas [data-incompleta="${oc.numero}"]`)

/** La tarjeta muestra las primeras tres: si la de la prueba quedó detrás de «Ver las otras», se abre. */
async function mostrar(pagina, oc) {
  const fila = tarjetaDe(pagina, oc)
  if (!(await fila.isVisible())) await pagina.locator('#incompletas summary').click()
  return fila
}

/** Con el cursor encima, dentro de la pantalla y sin que nada lo tape. */
const aLaVista = (donde) =>
  donde.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const encima = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2)
    return document.activeElement === el && r.top >= 0 && r.bottom <= window.innerHeight && (el === encima || el.contains(encima))
  })
const avisoVerde = (pagina, oc) => pagina.locator('main [role="status"]', { hasText: `Listo: la ${oc.numero}` })

// ------------------------------------------------------------ 1 a 4
async function yaNoVaALlegar(ancho, oc, stock) {
  console.log(`\n— ${ancho} px · Logística dice que parte de la ${oc.numero} ya no llega`)
  const log = await sesion('logistica', ancho)
  // La segunda pestaña, abierta antes de que nada cambie.
  const otra = await log.context().newPage()
  escuchar(otra, `logistica, segunda pestaña (${ancho})`)
  await ir(otra, '/compras/ordenes')

  await ir(log, '/compras/ordenes')
  const compra = await mostrar(log, oc)
  const dice = limpio(await compra.innerText())
  comprobar(dice.includes('Faltan 3 UND de 10') && dice.includes('Faltan 4 UND de 6') && dice.includes(oc.rq.numero),
    `la OC sale en «Llegaron incompletas» con lo que falta y su RQ: «${dice.slice(0, 260)}»`)
  comprobar(/Almacén anotó: El proveedor dijo que manda el resto/.test(dice), 'y con lo que anotó Almacén')
  await capturar(log, `ya-no-llega-${ancho}-01-incompletas.png`, compra)
  await sinDesborde(log, 'Órdenes de compra')

  const lasLineas = await lineas(oc.id)
  const linea = lasLineas.find((l) => l.material_id === uno.id)
  const boton = compra.locator(`[data-ya-no-llega="${linea.id}"]`)
  await boton.click()
  const ventana = log.getByRole('dialog')
  await ventana.waitFor({ timeout: 10000 })
  const loQueAvisa = limpio(await ventana.innerText())
  comprobar(/deja de esperar 3 UND/.test(loQueAvisa) && loQueAvisa.includes(oc.rq.numero) && /vuelve a «por comprar»/.test(loQueAvisa) && /No vuelve atrás/.test(loQueAvisa),
    `la ventana dice qué va a pasar: «${loQueAvisa.slice(0, 300)}»`)
  await ventana.locator('textarea[name="motivo"]').fill('no hay')
  await ventana.locator('button[type="submit"]').click()
  comprobar((await lineas(oc.id)).every((l) => l.no_llega === 0) && (await ventana.isVisible()), 'con un motivo de dos palabras no pasa')
  // El mismo motivo hecho de espacios pasa el navegador y lo rechaza la acción: el cursor queda en el campo.
  await ventana.locator('textarea[name="motivo"]').fill('no hay            ')
  await ventana.locator('button[type="submit"]').click()
  const rechazo = ventana.getByRole('alert').or(ventana.locator('[id$="-error"]')).first()
  await rechazo.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(await hasta(() => ventana.locator('textarea[name="motivo"]').evaluate((el) => document.activeElement === el), Boolean, 5000), `y el rechazo deja el cursor en el motivo: «${limpio(await rechazo.innerText().catch(() => ''))}»`)
  const motivo = 'El proveedor se quedó sin ese material y no lo va a reponer'
  await ventana.locator('textarea[name="motivo"]').fill(motivo)
  await capturar(log, `ya-no-llega-${ancho}-02-ventana.png`)
  // Con el envío en camino, ni Escape ni «Cancelar» la cierran.
  await log.route('**/compras/ordenes*', async (r) => {
    if (r.request().method() === 'POST') await new Promise((f) => setTimeout(f, 1500))
    await r.continue()
  })
  await ventana.locator('button[type="submit"]').click()
  await log.waitForTimeout(500)
  await log.keyboard.press('Escape')
  comprobar((await ventana.isVisible()) && (await ventana.getByRole('button', { name: 'Cancelar' }).isDisabled()), 'mientras se envía, la ventana no se cierra')
  const cerrada = await hasta(async () => (await lineas(oc.id)).find((l) => l.id === linea.id), (l) => l.no_llega > 0)
  comprobar(cerrada.no_llega === 3 && cerrada.no_llega_motivo === motivo && cerrada.cantidad === 10, 'la base guarda 3 con su motivo, y lo pedido sigue en 10')
  await log.unroute('**/compras/ordenes*')
  const verde = avisoVerde(log, oc)
  await verde.waitFor({ timeout: 15000 }).catch(() => {})
  await log.screenshot({ path: `${CAPTURAS}/ya-no-llega-${ancho}-02b-aviso.png` })
  comprobar(/ya no espera 3 UND de /.test(limpio(await verde.innerText().catch(() => ''))) && /Atención de requerimiento/.test(limpio(await verde.innerText().catch(() => ''))) && (await hasta(() => aLaVista(verde), Boolean, 5000)), `y la pantalla lo dice, con el cursor: «${limpio(await verde.innerText().catch(() => ''))}»`)
  comprobar((await ventana.count()) === 0, 'y la ventana se cierra')
  await hasta(() => compra.locator('[data-ya-no-llega]').count(), (n) => n === 1)
  comprobar((await compra.locator('[data-ya-no-llega]').count()) === 1, 'el otro insumo sigue esperándose')

  // La segunda pestaña no lo cierra otra vez.
  const enLaOtra = await mostrar(otra, oc)
  await enLaOtra.locator(`[data-ya-no-llega="${linea.id}"]`).click()
  await otra.getByRole('dialog').locator('textarea[name="motivo"]').fill('Otro motivo distinto, desde otra pestaña')
  await otra.getByRole('dialog').locator('button[type="submit"]').click()
  const alerta = otra.getByRole('dialog').getByRole('alert')
  await alerta.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/ya quedó cerrado la primera vez que lo enviaste/.test(limpio(await alerta.innerText().catch(() => ''))) &&
    (await lineas(oc.id)).find((l) => l.id === linea.id).no_llega_motivo === motivo, `la segunda pestaña se entera: «${limpio(await alerta.innerText().catch(() => ''))}»`)
  await otra.close()

  // Almacén: el control ofrece solo lo que sí se espera, y lo recibe.
  const alm = await sesion('almacen', ancho)
  const control = `/almacen/compras?vista=pendientes&q=${encodeURIComponent(oc.numero)}`
  await ir(alm, control)
  await alm.locator(`[data-recibir-sin-entrega="${oc.numero}"]`).first().click()
  const recibir = alm.locator(`form#recibir-${oc.id}`)
  await recibir.waitFor({ timeout: 10000 })
  const seEspera = limpio(await recibir.innerText())
  comprobar((await recibir.locator('input[name^="cantidad_"]').count()) === 1 && /Faltan llegar 4/.test(seEspera), `el Control de compras ofrece solo lo que sí viene: «${seEspera.slice(0, 200)}»`)
  await recibir.locator(`#doc-${oc.id}`).fill(`T009-${ancho}`)
  await recibir.locator('button[type="submit"]').click()
  await hasta(async () => (await consulta(`select coalesce(sum(m.cantidad), 0)::float8 as n from public.movimientos_materiales m join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
    where d.orden_compra_id = $1 and m.tipo = 'INGRESO'`, [oc.id]))[0].n, (n) => n === 13)
  await ir(alm, `/almacen/compras?q=${encodeURIComponent(oc.numero)}`)
  const enElControl = limpio(await alm.locator(`tr[data-compra="${oc.numero}"]`).first().innerText())
  comprobar(/Llegó una parte: el resto ya no viene/.test(enElControl) && enElControl.includes(motivo) && (await alm.locator(`[data-recibir-sin-entrega="${oc.numero}"]`).count()) === 0,
    `y la fila termina en que el resto ya no viene, con el motivo: «${enElControl.slice(0, 200)}»`)
  await capturar(alm, `ya-no-llega-${ancho}-03-control.png`, alm.locator(`tr[data-compra="${oc.numero}"]`).first())
  await sinDesborde(alm, 'Control de compras')
  comprobar((await avisos('almacen', `Ya no lo esperes: ${oc.numero}`, motivo)) === 1, 'y a Almacén le llegó «Ya no lo esperes»')
  const delAviso = await abrirAviso(alm, 'almacen', `Ya no lo esperes: ${oc.numero}`)
  comprobar(delAviso.includes(oc.numero) && /Llegó una parte: el resto ya no viene/.test(delAviso) && alm.url().includes('/almacen/compras?fecha='),
    `que abre el día de esa OC con su fila marcada: «${delAviso.slice(0, 160)}»`)
  comprobar((await avisos('contabilidad', `No llegó todo: ${oc.numero}`, 'revisa que no lo cobre')) === 1, 'a Contabilidad, que la factura no lo cobre')

  // La fila de la OC guarda la evidencia.
  await ir(log, `/compras/ordenes?q=${encodeURIComponent(oc.numero)}`)
  const fila = log.locator(`tr[data-compra="${oc.numero}"]`).first()
  const evidencia = limpio(await fila.innerText())
  comprobar(/Llegó una parte: el resto ya no viene/.test(evidencia) && evidencia.includes(`Ya no llegan 3 UND de ${uno.descripcion}`) && evidencia.includes(motivo),
    `la fila de la OC guarda qué no llegó y por qué: «${evidencia.slice(0, 420)}»`)
  comprobar((await tarjetaDe(log, oc).count()) === 0, 'y la OC sale de «Llegaron incompletas»')
  await capturar(log, `ya-no-llega-${ancho}-04-fila.png`, fila)
  await sinDesborde(log, 'Órdenes de compra, con lo que no llegó')

  // Vuelve a la lista para comprarlo, y quien lo pidió se entera.
  const [recompra] = await consulta(`select cantidad::float8, orden_compra_id from public.requerimiento_lineas where requerimiento_id = $1 and recompra_de is not null`, [oc.rq.id])
  comprobar(recompra?.cantidad === 3 && recompra.orden_compra_id === null, 'los 3 vuelven a estar por comprar en el mismo RQ')
  await ir(log, '/requerimientos/atencion')
  const porComprar = log.locator('main table tr', { hasText: oc.rq.numero }).filter({ hasText: uno.descripcion })
  comprobar((await porComprar.count()) === 1 && limpio(await porComprar.innerText()).includes(`Se compra otra vez: ya no llega con la ${oc.numero} («${motivo}»)`), `y Logística los tiene en su lista para comprarlos: «${limpio(await porComprar.first().innerText().catch(() => ''))}»`)
  await capturar(log, `ya-no-llega-${ancho}-05-por-comprar.png`, porComprar.first())
  const req = await sesion('requerimientos', ancho)
  await ir(req, `/requerimientos?q=${encodeURIComponent(oc.rq.numero)}`)
  const elRq = req.locator('main').getByText(`Se compra otra vez: ya no llega con la ${oc.numero} («${motivo}»)`).first()
  if (!(await elRq.isVisible().catch(() => false))) await req.locator('main').getByText(oc.rq.numero).first().click()
  await elRq.waitFor({ timeout: 10000 }).catch(() => {})
  comprobar(await elRq.isVisible().catch(() => false), 'quien lo pidió lee en su RQ que se compra otra vez y por qué')
  await capturar(req, `ya-no-llega-${ancho}-06-requerimiento.png`, elRq).catch(() => capturar(req, `ya-no-llega-${ancho}-06-requerimiento.png`))
  await sinDesborde(req, 'Requerimientos')
  comprobar((await consulta(`select count(*)::int as n from public.notificaciones where usuario_id = $1 and cuerpo like '%' || $2 || '%' and cuerpo like '%' || $3 || '%'`,
    [await usuario('requerimientos'), oc.numero, motivo]))[0].n >= 1, 'y le llegó su aviso con el motivo')

  // La del almacén: nadie la pidió, y la ventana lo dice.
  await ir(log, '/compras/ordenes')
  const delAlmacen = await mostrar(log, stock)
  comprobar(/para el almacén/.test(limpio(await delAlmacen.innerText())), 'la compra del almacén dice que es para el almacén')
  await delAlmacen.locator('[data-ya-no-llega]').click()
  comprobar(/Es para el almacén: si hace falta, vuelve a salir en Reposición/.test(limpio(await log.getByRole('dialog').innerText())), 'y su ventana, que la Reposición la vuelve a pedir si hace falta')
  await log.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  comprobar((await lineas(stock.id))[0].no_llega === 0, 'cancelar no cambia nada')
}

/** Logística cierra lo único que falta de una OC buscada: la tarjeta se va y el aviso se queda. */
async function cierraLoUltimo(ancho, oc, motivo) {
  const log = await sesion('logistica', ancho)
  await ir(log, `/compras/ordenes?q=${encodeURIComponent(oc.numero)}`)
  const fila = log.locator(`tr[data-compra="${oc.numero}"]`).first()
  comprobar(/Espera el resto/.test(limpio(await fila.innerText())), `la fila de la ${oc.numero} lleva a la tarjeta con «Espera el resto»`)
  await tarjetaDe(log, oc).locator('[data-ya-no-llega]').click()
  const ventana = log.getByRole('dialog')
  await ventana.locator('textarea[name="motivo"]').fill(motivo)
  await ventana.locator('button[type="submit"]').click()
  const verde = avisoVerde(log, oc)
  await verde.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await log.locator('#incompletas').count()) === 0 && (await hasta(() => aLaVista(verde), Boolean, 5000)),
    `cerrado lo último, la tarjeta se va y el aviso queda a la vista con el cursor: «${limpio(await verde.innerText().catch(() => ''))}»`)
  await log.screenshot({ path: `${CAPTURAS}/ya-no-llega-${ancho}-07-lo-ultimo-${oc.numero}.png` })
  return limpio(await fila.innerText())
}

// ------------------------------------------------------------ 6. El dinero
async function loQueSePaga(ancho, { vacia, parte, pagada, conFactura, conDos, enPartes, devuelta, mixta }) {
  console.log(`\n— ${ancho} px · Lo que no llegó no se paga`)
  const motivo = 'El proveedor cerró su almacén y no va a mandar el resto'
  const tes = await sesion('tesoreria', ancho)
  await ir(tes, '/tesoreria/por-pagar')
  const boleta = (oc) => tes.locator(`#compra-${oc.id}`)
  comprobar((await boleta(vacia).count()) === 1 && (await boleta(parte).count()) === 1, 'antes, Tesorería tiene las dos por pagar')

  const deLaVacia = await cierraLoUltimo(ancho, vacia, motivo)
  comprobar(/No llegó: ya no viene/.test(deLaVacia) && /No llegó nada: no se espera comprobante/.test(deLaVacia) && !/a tiempo/.test(deLaVacia), `de la que no llegó nada, la fila no dice que llegó ni pide su boleta: «${deLaVacia.slice(0, 300)}»`)
  const deLaParte = await cierraLoUltimo(ancho, parte, motivo)
  comprobar(/Llegó una parte: el resto ya no viene/.test(deLaParte) && !/a tiempo/.test(deLaParte) && /Cerrada/.test(deLaParte), 'la que llegó en parte dice que se cerró, no que llegó a tiempo')

  await ir(tes, '/tesoreria/por-pagar')
  comprobar((await boleta(vacia).count()) === 0, 'la que no trajo nada sale de Cuentas por pagar')
  const tarjeta = boleta(parte)
  const dice = limpio(await tarjeta.innerText())
  comprobar(/Ya no llegan 15 UND/.test(dice) && dice.includes(motivo) && /Lo que no llegó vale S\/ 187\.50\. Por lo que sí llegó falta pagar S\/ 62\.50/.test(dice), `la otra dice qué no llegó y cuánto queda por pagar: «${dice.slice(0, 420)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-08-por-pagar.png`, tarjeta)
  await sinDesborde(tes, 'Cuentas por pagar')
  await tarjeta.locator('[data-pagar-compra]').click()
  const pago = tes.getByRole('dialog')
  comprobar((await pago.locator('input[name="monto"]').inputValue()) === '62.50' && /Los S\/ 187\.50 de lo que no llegó no se pagan/.test(limpio(await pago.innerText())), `y la ventana propone pagar solo eso: «${await pago.locator('input[name="monto"]').inputValue()}»`)
  await tes.screenshot({ path: `${CAPTURAS}/ya-no-llega-${ancho}-09-pago.png` })
  await pago.getByRole('button', { name: 'Cancelar' }).click()

  // La que Tesorería ya había pagado entera: sale a pedir la devolución, primero.
  await pagarTodo(pagada)
  await cierraLoUltimo(ancho, pagada, motivo)
  await ir(tes, '/tesoreria/por-pagar')
  const deMas = limpio(await boleta(pagada).innerText().catch(() => ''))
  comprobar(/Se pagaron S\/ 187\.50 de lo que no llegó: pídele al proveedor que los devuelva/.test(deMas) && /Pagado de más S\/ 187\.50/.test(deMas) && !/Registrar pago/.test(deMas),
    `de la pagada entera, Tesorería lee cuánto pedir de vuelta: «${deMas.slice(0, 420)}»`)
  comprobar((await boleta(pagada).getByRole('button', { name: /Registrar devolución/ }).count()) === 1, 'y registra ahí mismo la devolución')
  await capturar(tes, `ya-no-llega-${ancho}-10-pagada-de-mas.png`, boleta(pagada))

  // La que ya tenía su factura registrada por todo: lo que no llegó no se paga y espera la nota de crédito.
  const factura = await facturar(conFactura, `F653-${ancho}${String(Date.now()).slice(-4)}`)
  const llegado = (factura.total / 4).toFixed(2)
  const noLlego = (factura.total * 0.75).toFixed(2)
  await cierraLoUltimo(ancho, conFactura, motivo)
  comprobar((await avisos('tesoreria', `No pagues lo que no llegó: ${conFactura.numero}`, `Paga solo S/ ${llegado}`)) === 1, 'a Tesorería le llegó cuánto pagar de la factura')
  await ir(tes, '/tesoreria/por-pagar')
  const fila = tes.locator(`#factura-${factura.id}`)
  const deLaFactura = limpio(await fila.innerText().catch(() => ''))
  comprobar(/Ya no llegan 15 UND/.test(deLaFactura) && deLaFactura.includes(`Por lo que sí llegó paga solo S/ ${llegado}: lo demás lo baja la nota de crédito`) && /la nota de crédito del proveedor por lo que no llegó/.test(deLaFactura),
    `la factura dice cuánto se paga y qué espera: «${deLaFactura.slice(0, 520)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-11-factura.png`, fila)
  await sinDesborde(tes, 'Cuentas por pagar, con la factura')
  await fila.locator('[data-pagar-factura]').click()
  const deFactura = tes.getByRole('dialog')
  comprobar((await deFactura.locator('input[name="monto"]').inputValue()) === llegado && limpio(await deFactura.innerText()).includes(`S/ ${noLlego} de lo que no llegó: no los pagues`), `y su ventana propone solo eso: «${limpio(await deFactura.innerText()).slice(0, 260)}»`)
  await deFactura.getByRole('button', { name: 'Cancelar' }).click()
  const con = await sesion('contabilidad', ancho)
  await ir(con, '/adquisiciones?vista=facturas')
  const enAdquisiciones = con.getByText(`Cobra S/ ${noLlego} de lo que no llegó: espera la nota de crédito del proveedor.`).locator('visible=true').first()
  await enAdquisiciones.waitFor({ timeout: 10000 }).catch(() => {})
  comprobar(await enAdquisiciones.isVisible().catch(() => false), 'y Contabilidad lee en la factura que espera la nota de crédito')
  await capturar(con, `ya-no-llega-${ancho}-12-adquisiciones.png`, enAdquisiciones).catch(() => {})
  await sinDesborde(con, 'Adquisiciones')

  // Dos facturas de la misma OC: S/ 73.75 por los 5 que llegaron y S/ 150.00 a cuenta del resto. Cuál cobra qué no se
  // sabe: las dos se pueden pagar, ninguna sin mirarla.
  const sello = `${ancho}${String(Date.now()).slice(-4)}`
  const resto = await facturarUnaParte(conDos, `F654-${sello}`, 150)
  const justa = await facturarUnaParte(conDos, `F655-${sello}`, 73.75)
  await cierraLoUltimo(ancho, conDos, motivo)
  comprobar((await avisos('tesoreria', `No pagues lo que no llegó: ${conDos.numero}`, `Lo que sí llegó vale S/ 73.75, con IGV. Antes de pagar la ${resto.numero} y la ${justa.numero}, revisa que no cobren lo que no llegó`)) === 1,
    'con dos facturas, a Tesorería le llegó cuánto vale lo que llegó y cuáles revisar')
  const laDelAviso = await abrirAviso(tes, 'tesoreria', `No pagues lo que no llegó: ${conDos.numero}`)
  comprobar(laDelAviso.includes(resto.numero), `y al abrirlo queda marcada la primera de las dos: «${laDelAviso.slice(0, 120)}»`)
  await ir(tes, '/tesoreria/por-pagar')
  for (const [f, otra] of [[justa, resto], [resto, justa]]) {
    const suya = tes.locator(`#factura-${f.id}`)
    const texto = limpio(await suya.innerText().catch(() => ''))
    comprobar(
      texto.includes(`De la ${conDos.numero} no llegó todo: lo que sí llegó vale S/ 73.75 y también va en ${otra.numero}. Revisa que esta factura no cobre lo que no llegó`) &&
        /revisar que no cobre lo que no llegó, y el pago con su voucher/.test(texto) && !/Paga solo|no la pagues/i.test(texto),
      `la ${f.numero} pide revisarla y no dice un monto: «${texto.slice(0, 520)}»`,
    )
    comprobar((await suya.locator('[data-pagar-factura]').count()) === 1, 'y se puede pagar')
  }
  await capturar(tes, `ya-no-llega-${ancho}-14-dos-facturas.png`, tes.locator(`#factura-${resto.id}`))
  await sinDesborde(tes, 'Cuentas por pagar, con dos facturas')
  await tes.locator(`#factura-${resto.id} [data-pagar-factura]`).click()
  const deLaDuda = tes.getByRole('dialog')
  comprobar((await deLaDuda.locator('input[name="monto"]').inputValue()) === '' && /de su OC no llegó todo\. Mira la factura: si cobra lo que no llegó, paga solo lo que sí llegó/.test(limpio(await deLaDuda.innerText())),
    `su ventana no propone el importe y dice por qué: «${limpio(await deLaDuda.innerText()).slice(0, 260)}»`)
  await tes.screenshot({ path: `${CAPTURAS}/ya-no-llega-${ancho}-15-pago-por-revisar.png` })
  await deLaDuda.getByRole('button', { name: 'Cancelar' }).click()
  await ir(con, `/adquisiciones?vista=no-calzan&q=${encodeURIComponent(resto.numero)}`)
  comprobar((await con.getByText('Revisa: no llegó todo').locator('visible=true').count()) >= 1, 'Contabilidad la ve entre las que no calzan')
  await ir(con, `/adquisiciones?q=${encodeURIComponent(conDos.numero)}`)
  const enCompras = limpio(await con.locator('main').innerText())
  comprobar(/Lo facturado pasa de lo que sí llegó: falta la nota de crédito/.test(enCompras) && /Revisa si la factura cobra lo que no llegó/.test(enCompras) && !/Falta facturar S\/ 0\.00/.test(enCompras), `y en Compras, que falta la nota de crédito y no otra factura: «${enCompras.slice(0, 200)}»`)
  await sinDesborde(con, 'Adquisiciones, con las dos facturas')
  await ir(con, '/adquisiciones?vista=sin-factura')
  const laQueEspera = con.locator('tr:visible, li:visible').filter({ hasText: conDos.numero }).filter({ hasText: 'Espera su nota de crédito' })
  comprobar((await laQueEspera.count()) === 1 && !/falta S\/ 0\.00/i.test(limpio(await laQueEspera.innerText())), 'y en Facturas, que espera su nota de crédito')

  // La OC con boleta que llega en partes: su boleta es de S/ 100 y lo que llegó vale S/ 62.50.
  const boletaDeParte = await anexarBoleta(enPartes, `B001-${sello}`, 100)
  await cierraLoUltimo(ancho, enPartes, motivo)
  comprobar((await avisos('tesoreria', `Revisa sus boletas: ${enPartes.numero}`, 'Lo que sí llegó vale S/ 62.50, sin IGV. Sus boletas de una parte suman S/ 100.00')) === 1, 'de la que va en partes, a Tesorería le llegó que revise sus boletas')
  const laParteDelAviso = await abrirAviso(tes, 'tesoreria', `Revisa sus boletas: ${enPartes.numero}`)
  comprobar(laParteDelAviso.includes(boletaDeParte.numero), `y al abrirlo queda marcada su boleta: «${laParteDelAviso.slice(0, 120)}»`)
  await ir(tes, '/tesoreria/por-pagar')
  const laBoleta = tes.locator(`#parte-${boletaDeParte.id}`)
  const deLaBoleta = limpio(await laBoleta.innerText().catch(() => ''))
  comprobar(/Ya no llegan 15 UND/.test(deLaBoleta) && /Lo que sí llegó de la OC vale S\/ 62\.50 y sus boletas suman S\/ 100\.00: antes de pagarla, revisa que no cobre lo que no llegó/.test(deLaBoleta), `y la boleta lo dice: «${deLaBoleta.slice(0, 420)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-16-boleta-de-una-parte.png`, laBoleta)
  await sinDesborde(tes, 'Cuentas por pagar, con la boleta de una parte')
  await laBoleta.locator('[data-pagar-parte]').click()
  comprobar((await tes.getByRole('dialog').locator('input[name="monto"]').inputValue()) === '', 'y su ventana tampoco propone el importe')
  await tes.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()

  // Pagados los S/ 73.75 que llegaron, de la factura no queda nada que pagar hoy: espera su nota de crédito.
  await pagarFactura(factura, llegado)
  await ir(tes, '/tesoreria/por-pagar')
  const cabecera = limpio(await tes.locator('main').innerText())
  comprobar(/espera su nota de crédito|esperan su nota de crédito/.test(cabecera), `el encabezado cuenta aparte la que espera su nota de crédito: «${cabecera.slice(0, 200)}»`)
  const grupo = limpio(await fila.evaluate((el) => {
    const nodos = [...document.querySelectorAll('#facturas-por-pagar h3, #facturas-por-pagar summary, #facturas-por-pagar [data-grupo]')]
    return nodos.filter((n) => n.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)?.textContent ?? ''
  }))
  const pagadaLoQueLlego = limpio(await fila.innerText().catch(() => ''))
  comprobar(/No se pagan todavía/.test(grupo) && /Lo que sí llegó ya está pagado: no pagues más mientras Contabilidad consigue la nota de crédito/.test(pagadaLoQueLlego),
    `va en «${grupo.slice(0, 60)}» y dice que no se pague más: «${pagadaLoQueLlego.slice(0, 420)}»`)
  const sinContar = await como('tesoreria', 'select adquisicion_id::text as id from public.facturas_que_solo_cobran_lo_que_no_llego()')
  comprobar(sinContar.some((x) => x.id === factura.id), 'y los pendientes de Tesorería no la cuentan por pagar')
  await capturar(tes, `ya-no-llega-${ancho}-17-espera-su-nota.png`, fila)
  comprobar((await sinLeer('tesoreria', `No pagues lo que no llegó: ${conFactura.numero}`)) === 1 && (await sinLeer('contabilidad', `No llegó todo: ${conFactura.numero}`)) === 1,
    'los avisos siguen sin cerrarse: falta la nota de crédito')

  // Contabilidad registra la nota de crédito, con clic, diciendo que es por lo que no llegó.
  const notaNumero = `FC53-${String(Date.now()).slice(-5)}${ancho === 390 ? 1 : 2}`
  await ir(con, '/adquisiciones?vista=facturas')
  await con.locator(`[data-registrar-nota="${factura.numero}"]`).locator('visible=true').first().click()
  const deNota = con.getByRole('dialog')
  await deNota.locator('select[name="tipo"]').selectOption({ label: 'Lo que se compró y no llegó' })
  await deNota.locator('input[name="numero"]').fill(notaNumero)
  await deNota.locator('input[name="monto"]').fill(noLlego)
  await deNota.locator('textarea[name="motivo"]').fill('El proveedor no entregó 15 de las 20 unidades')
  await deNota.locator('input[name="archivo"]').setInputFiles({ name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') })
  await con.screenshot({ path: `${CAPTURAS}/ya-no-llega-${ancho}-18-nota-de-credito.png` })
  await deNota.locator('button[type="submit"]').click()
  const notaGuardada = await hasta(
    async () => (await consulta('select tipo, por_lo_que_no_llego, monto::float8 from public.notas_credito_compra where numero = $1', [notaNumero]))[0],
    Boolean,
  )
  comprobar(notaGuardada?.por_lo_que_no_llego === true && notaGuardada.tipo === 'DEVOLUCION' && notaGuardada.monto === Number(noLlego), 'la base guarda que la nota es por lo que no llegó')
  comprobar((await sinLeer('tesoreria', `No pagues lo que no llegó: ${conFactura.numero}`)) === 0 && (await sinLeer('contabilidad', `No llegó todo: ${conFactura.numero}`)) === 0,
    'y con ella se cierran solos el de Tesorería y el de Contabilidad')
  await ir(con, '/adquisiciones?vista=facturas')
  // La lista trae también las facturas de otras vueltas: se lee solo la fila de esta.
  const laNota = con.locator(`[data-nota-credito="${notaNumero}"]`).locator('visible=true').first()
  const conSuNota = limpio(
    await laNota.evaluate((el, numero) => {
      let fila = el
      while (fila && !fila.innerText.includes(numero)) fila = fila.parentElement
      return (fila?.closest('tr, article, li') ?? fila)?.innerText
    }, factura.numero),
  )
  comprobar(conSuNota.includes(`−S/ ${noLlego} · por lo que no llegó`) && /Calza/.test(conSuNota) && !/espera la nota de crédito/.test(conSuNota), `y la factura, con su nota por lo que no llegó, calza: «${conSuNota.slice(0, 300)}»`)
  await con.locator(`[aria-label="Corregir el comprobante ${factura.numero}"]`).locator('visible=true').first().click()
  const cuenta = con.getByRole('dialog').getByText(/Las OC marcadas suman/)
  comprobar(limpio(await cuenta.innerText()).includes(`y la factura dice S/ ${factura.total.toFixed(2)}, menos S/ ${noLlego} de su nota de crédito por lo que no llegó.`) && /text-exito/.test((await cuenta.getAttribute('class')) ?? ''),
    `«Corregir» también cuadra: «${limpio(await cuenta.innerText())}»`)
  await con.keyboard.press('Escape')
  await capturar(con, `ya-no-llega-${ancho}-19-con-su-nota.png`, laNota)
  await sinDesborde(con, 'Adquisiciones, con la nota de crédito')

  // Con boleta: llegaron 10 (S/ 125.00) y Almacén regresó 4 (S/ 50.00) que no se reponen. Se deben S/ 75.00.
  await devolver(devuelta, 4)
  await cierraLoUltimo(ancho, devuelta, motivo)
  comprobar((await avisos('tesoreria', `No llegó todo: ${devuelta.numero}`, 'págale sin eso y sin lo que se le devolvió')) === 1, 'con algo devuelto, el aviso dice que tampoco se paga')
  await ir(tes, '/tesoreria/por-pagar')
  const laDevuelta = boleta(devuelta)
  const deLaDevuelta = limpio(await laDevuelta.innerText().catch(() => ''))
  comprobar(/Lo que no llegó vale S\/ 125\.00 y lo que se devolvió, S\/ 50\.00\. Por lo demás falta pagar S\/ 75\.00/.test(deLaDevuelta) && /Saldo S\/ 75\.00/.test(deLaDevuelta), `la fila cuenta lo mismo: «${deLaDevuelta.slice(0, 420)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-20-con-algo-devuelto.png`, laDevuelta)
  await laDevuelta.locator('[data-pagar-compra]').click()
  comprobar((await tes.getByRole('dialog').locator('input[name="monto"]').inputValue()) === '75.00' && /No se pagan los S\/ 125\.00 de lo que no llegó ni los S\/ 50\.00 de lo que se devolvió/.test(limpio(await tes.getByRole('dialog').innerText())), 'y la ventana propone S/ 75.00')
  await tes.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()

  // La factura de lo que llegó, ya pagada, y la boleta de otra parte: sola no pasa de lo que llegó; juntas, sí.
  const pagadaAntes = await facturarUnaParte(mixta, `F656-${sello}`, 73.75)
  await pagarFactura(pagadaAntes, 73.75)
  const laOtraParte = await anexarBoleta(mixta, `B002-${sello}`, 60)
  await cierraLoUltimo(ancho, mixta, motivo)
  comprobar((await avisos('tesoreria', `Revisa sus boletas: ${mixta.numero}`, 'Sus facturas y sus boletas de una parte suman S/ 133.75')) === 1, 'la boleta se cuenta junto con la factura ya pagada')
  await ir(tes, '/tesoreria/por-pagar')
  const deLaMixta = limpio(await tes.locator(`#parte-${laOtraParte.id}`).innerText().catch(() => ''))
  comprobar(/Lo que sí llegó de la OC vale S\/ 73\.75 y sus facturas y boletas suman S\/ 133\.75: antes de pagarla, revisa que no cobre lo que no llegó/.test(deLaMixta), `y su fila también: «${deLaMixta.slice(0, 420)}»`)
  await sinDesborde(tes, 'Cuentas por pagar, con lo devuelto y la boleta')
}

// ------------------------------------------------------------ 7. Lo pagado a cuenta
async function aCuenta(ancho, { entera, porPagar }, adelantado) {
  console.log(`\n— ${ancho} px · La OC con factura que se paga a cuenta`)
  const motivo = 'El proveedor cerró su almacén y no va a mandar el resto'
  const tes = await sesion('tesoreria', ancho)
  const fila = (oc) => tes.locator(`#a-cuenta-${oc.id}`)
  const abrir = async () => {
    await ir(tes, '/tesoreria/por-pagar')
    const seccion = tes.locator('#compras-a-cuenta')
    if ((await seccion.count()) && !(await seccion.evaluate((d) => d.open))) await seccion.locator('summary').first().click()
  }
  // S/ 295.00 con IGV, pagados enteros; llegaron 5 de 20: S/ 73.75.
  await pagarACuenta(entera, 295)
  await cierraLoUltimo(ancho, entera, motivo)
  comprobar((await avisos('tesoreria', `No llegó todo: ${entera.numero}`, 'Se le pagaron S/ 295.00 a cuenta y lo que sí llegó vale S/ 73.75: los S/ 221.25 que sobran los descuenta la primera factura suya con saldo')) === 1,
    'de la pagada entera a cuenta, a Tesorería le llega cuánto sobra')
  await cierraLoUltimo(ancho, porPagar, motivo)
  const marcada = await abrirAviso(tes, 'tesoreria', `No llegó todo: ${entera.numero}`)
  comprobar(marcada.includes(entera.numero), `y el aviso lleva a su fila: «${marcada.slice(0, 120)}»`)
  await abrir()
  const deLaEntera = limpio(await fila(entera).innerText().catch(() => ''))
  comprobar(/Ya no llegan 15 UND/.test(deLaEntera) && /Lo que sí llegó vale S\/ 73\.75 y se le pagaron S\/ 295\.00 a cuenta: los S\/ 221\.25 que sobran los descuenta la primera factura suya con saldo/.test(deLaEntera) && !/Pagar a cuenta/.test(deLaEntera),
    `la fila dice lo mismo y no pide pagar más: «${deLaEntera.slice(0, 480)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-22-sobra-a-cuenta.png`, fila(entera))
  const deLaOtra = limpio(await fila(porPagar).innerText().catch(() => ''))
  comprobar(/Lo que no llegó vale S\/ 221\.25\. Por lo que sí llegó falta pagar S\/ 73\.75/.test(deLaOtra) && /Falta pagar S\/ 73\.75/.test(deLaOtra), `la que no se pagó dice cuánto se paga por lo que llegó: «${deLaOtra.slice(0, 420)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-23-por-pagar-a-cuenta.png`, fila(porPagar))
  await sinDesborde(tes, 'Cuentas por pagar, con lo pagado a cuenta')
  await fila(porPagar).locator('[data-pagar-compra]').click()
  const ventana = tes.getByRole('dialog')
  comprobar(/A cuenta, hasta S\/ 73\.75\./.test(limpio(await ventana.innerText())), 'y la ventana pone ese tope, no el total de la OC')
  await ventana.locator('input[name="monto"]').fill('73.75')
  const deCaja = ventana.locator('select[name="caja_id"]')
  if ((await deCaja.count()) && !(await deCaja.inputValue())) await deCaja.selectOption(caja)
  await ventana.locator('input[type="file"][name="archivo"]').setInputFiles({ name: 'voucher.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') })
  await ventana.locator('input[name="motivo_para_seguir"]').fill('El proveedor no despacha sin el adelanto')
  await ventana.locator('button[type="submit"]').click()
  const pagos = await hasta(() => consulta('select monto::float8 from public.pagos_orden_compra where orden_compra_id = $1 and anulado_en is null', [porPagar.id]), (f) => f.length > 0)
  comprobar(pagos.length === 1 && pagos[0].monto === 73.75, `Tesorería paga a cuenta solo lo que llegó: ${JSON.stringify(pagos)}`)
  await ventana.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  await abrir()
  const pagada = limpio(await fila(porPagar).innerText().catch(() => ''))
  comprobar(/Lo que sí llegó ya está pagado/.test(pagada) && !/Pagar a cuenta/.test(pagada), `y la fila ya no pide más: «${pagada.slice(0, 420)}»`)
  // Contabilidad registra la factura por lo que llegó: toma lo pagado, y la OC sale de la lista.
  await facturarUnaParte(porPagar, `F657-${ancho}${String(Date.now()).slice(-4)}`, 73.75, adelantado)
  await abrir()
  comprobar((await fila(porPagar).count()) === 0 && (await fila(entera).count()) === 1, 'con la factura de lo que llegó sale de la lista; la que tiene de más, no')
  // Otra factura suya, sin OC, descuenta S/ 100.00 de lo que sobra.
  await facturarUnaParte(null, `F659-${ancho}${String(Date.now()).slice(-4)}`, 100, adelantado)
  await abrir()
  const conOtra = limpio(await fila(entera).innerText().catch(() => ''))
  comprobar(/se le pagaron S\/ 295\.00 a cuenta, de los que otra factura suya ya descontó S\/ 100\.00: los S\/ 121\.25 que sobran los descuenta/.test(conOtra), `lo que otra factura ya descontó no se cuenta como sobrante: «${conOtra.slice(150, 480)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-24-otra-factura-descuenta.png`, fila(entera))
  await sinDesborde(tes, 'Cuentas por pagar, con lo que otra factura descontó')
}

// ------------------------------------------------------------ 7b. Otra factura se lleva lo pagado a cuenta
/** Un proveedor solo para un paso: sin facturas ni pagos de otras vueltas que tomen o dejen anticipos. */
async function proveedorNuevo(nombre) {
  const [p] = await como(
    'logistica',
    `insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
     select r, $1, 'Av. de prueba 480, Lima', '999 480 001'
       from (select '206' || lpad((floor(random() * 1e8))::bigint::text, 8, '0') as r from generate_series(1, 500)) x
      where public.ruc_es_valido(r) and not exists (select 1 from public.proveedores where numero_documento = r) limit 1
     returning id::text, razon_social, numero_documento as ruc`,
    [nombre],
  )
  if (!p) throw new Error('No se pudo dar de alta el proveedor de prueba: vuelve a correrla.')
  return p
}

/**
 * Otra factura del proveedor se lleva lo pagado a cuenta de la OC (regla 24): la fila no puede decir que lo
 * que llegó ya está pagado mientras arriba dice que falta pagarlo por su factura (P2 del auditor del PR 480).
 */
async function seLoLlevaOtra(ancho) {
  console.log(`\n— ${ancho} px · Otra factura se lleva lo pagado a cuenta de una OC a la que no le llega todo`)
  const de = await proveedorNuevo(`PROVEEDOR DE PRUEBA ${ancho} ${String(Date.now()).slice(-5)}`)
  const oc = await compraParaElAlmacen(5, true, de)
  await cierraLoUltimo(ancho, oc, 'El proveedor dejó de traer ese material')
  // Contabilidad registra una factura suya sin OC por S/ 50.00; el pago a cuenta de la OC va a ella.
  await facturarUnaParte(null, `F480-${ancho}${String(Date.now()).slice(-4)}`, 50, de)
  await pagarACuenta(oc, 50)
  const tes = await sesion('tesoreria', ancho)
  const fila = tes.locator(`#a-cuenta-${oc.id}`)
  const abrir = async () => {
    await ir(tes, '/tesoreria/por-pagar')
    const seccion = tes.locator('#compras-a-cuenta')
    if ((await seccion.count()) && !(await seccion.evaluate((d) => d.open))) await seccion.locator('summary').first().click()
  }
  await abrir()
  const antes = limpio(await fila.innerText().catch(() => ''))
  comprobar(/De los S\/ 73\.75 que faltan, S\/ 50\.00 se pagan por la factura de esta OC/.test(antes) && /Por lo que sí llegó falta pagar S\/ 73\.75/.test(antes)
    && !/falta pagar S\/ 23\.75/.test(antes) && !/ya está pagado/.test(antes) && !/Pagada en parte/.test(antes),
    `lo que la otra factura se llevó sigue faltando, en la cabecera y abajo: «${antes.slice(0, 520)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-25-otra-se-lleva-lo-pagado.png`, fila)
  // Tesorería paga a cuenta lo que queda del tope: lo de la otra factura se paga por la de esta OC.
  await pagarACuenta(oc, 23.75)
  await abrir()
  const despues = limpio(await fila.innerText().catch(() => ''))
  comprobar(/Falta por su factura/.test(despues) && /S\/ 50\.00 se pagan por la factura de esta OC/.test(despues) && /Por lo que sí llegó falta pagar S\/ 50\.00, por su factura/.test(despues) && !/ya está pagado/.test(despues),
    `pagado el tope, la fila no dice que ya está pagado lo que falta por su factura: «${despues.slice(0, 520)}»`)
  await capturar(tes, `ya-no-llega-${ancho}-26-falta-por-su-factura.png`, fila)
  await sinDesborde(tes, 'Cuentas por pagar, con lo que otra factura se llevó')
}

// ------------------------------------------------------------ 8. Se corta la señal y sí entró
async function seCortaLaSenal(ancho, oc) {
  console.log(`\n— ${ancho} px · Se corta la señal al cerrar lo que falta de la ${oc.numero}`)
  const log = await sesion('logistica', ancho)
  await ir(log, `/compras/ordenes?q=${encodeURIComponent(oc.numero)}`)
  await tarjetaDe(log, oc).locator('[data-ya-no-llega]').click()
  const ventana = log.getByRole('dialog')
  const motivo = 'El proveedor dejó de importar esa medida'
  await ventana.locator('textarea[name="motivo"]').fill(motivo)
  let cortado = false
  await log.route('**/compras/ordenes*', async (r) => {
    if (r.request().method() !== 'POST' || cortado) return r.continue()
    cortado = senalCortada = true
    await r.fetch().catch(() => {})
    await r.abort('connectionreset')
  })
  await ventana.locator('button[type="submit"]').click()
  await hasta(async () => (await lineas(oc.id)).find((l) => l.material_id === dos.id), (l) => l.no_llega === 6)
  const dice = log.locator('main').getByText(`No llegó la respuesta al cerrar lo que falta de ${dos.descripcion}`)
  await dice.first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => {})
  await log.unroute('**/compras/ordenes*')
  if (await ventana.count()) await log.keyboard.press('Escape')
  comprobar(cortado && (await dice.first().isVisible().catch(() => false)), `sin respuesta, la pantalla dice cómo saber si quedó: «${limpio(await dice.first().innerText().catch(() => ''))}»`)
  await log.screenshot({ path: `${CAPTURAS}/ya-no-llega-${ancho}-13-sin-respuesta.png` })
  senalCortada = false
  // No entró nada: el mismo insumo vuelve a la lista, sin partirse, y su dueño lee por qué.
  const suyas = await consulta('select orden_compra_id, cantidad::float8 from public.requerimiento_lineas where requerimiento_id = $1 and material_id = $2', [oc.rq.id, dos.id])
  comprobar(suyas.length === 1 && suyas[0].orden_compra_id === null && suyas[0].cantidad === 6, 'el insumo del que no llegó nada vuelve entero a «por comprar», sin duplicarse')
  const req = await sesion('requerimientos', ancho)
  await ir(req, `/requerimientos?q=${encodeURIComponent(oc.rq.numero)}`)
  const elRq = req.locator('main').getByText(`Se compra otra vez: ya no llega con la ${oc.numero} («${motivo}»)`).first()
  if (!(await elRq.isVisible().catch(() => false))) await req.locator('main').getByText(oc.rq.numero).first().click()
  await elRq.waitFor({ timeout: 10000 }).catch(() => {})
  comprobar(await elRq.isVisible().catch(() => false), 'y quien lo pidió lee en su RQ por qué se compra otra vez')
}

// ------------------------------------------------------------ 9. Quien no debe, no lo ve
async function losDemas(ancho, oc) {
  console.log(`\n— ${ancho} px · Los demás puestos`)
  for (const puesto of ['gerencia', 'administracion', 'almacen']) {
    const pagina = await sesion(puesto, ancho)
    await ir(pagina, '/compras/ordenes')
    comprobar((await pagina.locator('#incompletas').count()) === 0 && (await pagina.locator('[data-ya-no-llega]').count()) === 0, `${puesto}: ni la tarjeta ni el botón`)
  }
  const [linea] = await lineas(oc.id)
  for (const puesto of ['gerencia', 'administracion', 'almacen', 'contabilidad']) {
    const no = await como(puesto, `select public.dejar_de_esperar_lo_que_falta($1, 'Un motivo suficientemente largo')`, [linea.id]).then(() => '', (e) => e.message)
    comprobar(no !== '', `${puesto}: la base tampoco se lo deja: «${no}»`)
  }
}

for (const [vuelta, ancho] of ANCHOS.entries()) {
  const adelantado = adelantados[vuelta]
  const oc = await compraDeRq()
  const stock = await compraParaElAlmacen()
  await yaNoVaALlegar(ancho, oc, stock)
  await loQueSePaga(ancho, {
    vacia: await compraParaElAlmacen(0, false),
    parte: await compraParaElAlmacen(5, false),
    pagada: await compraParaElAlmacen(5, false),
    conFactura: await compraParaElAlmacen(5, true),
    conDos: await compraParaElAlmacen(5, true),
    enPartes: await compraParaElAlmacen(5, false),
    devuelta: await compraParaElAlmacen(10, false),
    mixta: await compraParaElAlmacen(5, true),
  })
  await aCuenta(ancho, { entera: await compraParaElAlmacen(5, true, adelantado), porPagar: await compraParaElAlmacen(5, true, adelantado) }, adelantado)
  await seLoLlevaOtra(ancho)
  await seCortaLaSenal(ancho, await compraDeRq({ [uno.id]: 10, [dos.id]: 0 }))
  await losDemas(ancho, stock)
  for (const { contexto } of abiertas.values()) await contexto.close()
  abiertas.clear()
}

comprobar(errores.length === 0, `sin errores en la consola del navegador${errores.length ? `: ${errores.slice(0, 5).join(' | ')}` : ''}`)
await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} comprobaciones fallan:\n - ${fallas.join('\n - ')}` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
