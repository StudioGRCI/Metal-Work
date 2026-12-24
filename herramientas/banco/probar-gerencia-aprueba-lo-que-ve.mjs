/**
 * Gerencia decide sobre lo que tiene en la pantalla (supervisión del 23/12/2026,
 * punto 10; migración 20270110100000). Dos sesiones a la vez: Gerencia abre la
 * pantalla y, con ella abierta, Logística o Ventas corrige. Con clic real:
 *
 *   1. Aprobación de compras: Logística corrige el precio con su botón; otras OC
 *      pasan a dólares, a boleta, a crédito o cambian sus cantidades por el mismo
 *      monto. Gerencia toca «Aprobar» con lo de antes: no se aprueba, la tarjeta
 *      dice qué cambió y tiene el cursor. «Ver lo de ahora» se ve entero y la pone
 *      al día sin recargar, el rojo pasa a ámbar, y entonces sí se aprueba. Si la
 *      corrigen otra vez, vuelve a decirlo; si deshacen la corrección, también. La
 *      directa dice la unidad para la que es y si pasó a otra; la que compra un
 *      requerimiento, si la de él pasó a otra, y la del material nuevo, si Almacén
 *      le cambió el código, el nombre o la unidad. Un rojo sin atender pasa a ámbar
 *      en su sitio: no se lleva el cursor ni mueve la página, y si el cursor estaba
 *      en su botón, que se va, pasa al aviso.
 *   2. «Rechazar» sigue la misma regla, y el motivo escrito no se pierde, tampoco
 *      al cerrar la ventana para mirar la tarjeta. Cerrada y vuelta a abrir, el
 *      motivo escrito sobre lo de antes no rechaza lo de ahora sin decirlo.
 *   3. Orden de servicio: igual con su código interno y su detracción, también la
 *      que se aprueba sin la cuenta del proveedor, con su motivo.
 *   4. Cotización: Ventas la corrige con la tarjeta abierta. «Aprobar» y
 *      «Rechazar» no entran sobre la versión que no se vio, y dicen si cambió su
 *      total o su IGV; lo escrito sigue al cancelar. Tampoco entran si la pantalla
 *      se puso al día sola con el rechazo a medio escribir, abierto o cancelado.
 *      Gerencia recibe el aviso de la corregida.
 *   5. Una pestaña de antes de este cambio, que no manda lo que mostraba, pide
 *      recargar en vez de aprobar a ciegas.
 *
 * Solo en el banco. Prende la regla de aprobación y la deja como estaba.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHO (1440 o 390).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHO = Number(process.env.ANCHO ?? 1440)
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
async function comoPuesto(puesto, ...sentencias) {
  const id = await idDe(puesto)
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
    )
    await base.query('set local role authenticated')
    let filas = []
    for (const [sql, valores] of sentencias) filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------ armazón
const regla = await uno('select activa, monto_desde, rol_aprobador_id from public.regla_aprobacion_compras')
const gerente = await uno(`select id from public.roles where codigo = 'GERENTE'`)
await comoPuesto('gerencia', [`select public.fijar_regla_aprobacion_compras(true, 1, $1)`, [gerente.id]])

const ruc = (prefijo) =>
  uno(
    `select n from (select $1 || lpad(i::text, 4, '0') || d as n from generate_series(0, 400) i, generate_series(0, 9) d) x
      where public.ruc_es_valido(n) and not exists (select 1 from public.proveedores p where p.numero_documento = n) order by random() limit 1`,
    [prefijo],
  )
async function proveedorNuevo(nombre, conCuenta) {
  const { n } = await ruc('205997')
  const { id } = await uno(`insert into public.proveedores (numero_documento, razon_social) values ($1, $2) returning id`, [n, nombre])
  if (conCuenta) {
    await consulta(`insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular) values ($1, 'BCP', $2, $3)`, [id, `191${Date.now()}`.slice(0, 13), nombre])
  }
  return id
}
const conCuenta = await proveedorNuevo(`PROVEEDOR VISTO ${SUFIJO}`, true)
const sinCuenta = await proveedorNuevo(`PROVEEDOR SIN CUENTA ${SUFIJO}`, false)
const material = await uno(`select id from public.materiales where activo and not coalesce(unidad_pendiente, false) order by codigo limit 1`)
const area = await uno(`select id from public.areas where codigo = 'ACB'`)

const otroMaterial = await uno(`select id from public.materiales where activo and not coalesce(unidad_pendiente, false) order by codigo offset 1 limit 1`)
async function compra(ref, insumo = material.id) {
  const lineas = [{ material_id: insumo, cantidad: 7, precio: '25.00', con_igv: ref === 'PRECIO' }]
  if (ref === 'LINEAS') lineas.push({ material_id: otroMaterial.id, cantidad: 3, precio: '25.00', con_igv: false })
  const { id } = (
    await comoPuesto('logistica', [
      `select public.emitir_compra_directa(gen_random_uuid(), $1, $2, 'Reposición del almacén, prueba de lo que se ve', $3::jsonb,
                                           current_date + 5, 'CONTADO', 0, 'PEN', true, 'PLANTA') as id`,
      [conCuenta, `COT-${SUFIJO}-${ref}`, JSON.stringify(lineas)],
    ])
  )[0]
  return uno('select id, numero from public.ordenes_compra_materiales where id = $1', [id])
}
async function servicio(proveedor, codigo) {
  const { id } = (
    await comoPuesto('logistica', [
      `select public.emitir_orden_servicio(gen_random_uuid(), $1, null, $2, $3, 'Arenado y fondo del chasis completo', null, null, null, 'PEN', 1000,
                                           'CONTADO', 0, 'NO_SUJETA', 'El proveedor no cobra IGV') as id`,
      [proveedor, area.id, codigo],
    ])
  )[0]
  return uno('select id, numero, codigo_interno from public.ordenes_servicio where id = $1', [id])
}
const oc = {
  precio: await compra('PRECIO'),
  moneda: await compra('MONEDA'),
  boleta: await compra('BOLETA'),
  pago: await compra('PAGO'),
  lineas: await compra('LINEAS'),
  rechazo: await compra('RECHAZO'),
  quieta: await compra('QUIETA'),
  otra: await compra('OTRA'),
  vuelve: await compra('VUELVE'),
  codigo: await compra('CODIGO'),
}
// La de un requerimiento: su unidad la dice el RQ, y Requerimientos puede pasarlo a otra.
const consumible = await uno(
  `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
   values ($1, $2, (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1),
           (select id from public.unidades_medida where codigo = 'UND')) returning id`,
  [`QAV-${SUFIJO}`, `Disco de lo que se ve ${SUFIJO}`],
)
const rq = (await uno('select gen_random_uuid() as id')).id
const unidad = { antes: `QAV_${SUFIJO}_26/11`, ahora: `QAV_${SUFIJO}_26/12` }
await comoPuesto('requerimientos', [
  `select public.emitir_requerimiento($1, 'OPERACION', (select id from public.areas where codigo = 'MTZ'), $2, 'Prueba de lo que se ve', null, $3::jsonb)`,
  [rq, unidad.antes, JSON.stringify([{ material_id: consumible.id, cantidad: 4 }])],
])
await comoPuesto('almacen', [`select public.rq_revisar_stock($1, '[{"item": 1, "en_stock": 0}]', null)`, [rq]])
{
  const linea = await uno('select id from public.requerimiento_lineas where requerimiento_id = $1', [rq])
  const id = (await uno('select gen_random_uuid() as id')).id
  await comoPuesto('logistica', [
    `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, null, null, 'CONTADO', 0, 'PEN', true)`,
    [id, JSON.stringify([{ material_id: consumible.id, cantidad: 4, precio: 20, insumos: [linea.id] }]), conCuenta],
  ])
  oc.unidad = await uno('select id, numero from public.ordenes_compra_materiales where id = $1', [id])
}
// La del material que Logística dio de alta en la compra: lo revisa Almacén, con la orden ya esperando.
const nuevo = (await uno('select gen_random_uuid() as id')).id
await comoPuesto('logistica', [
  `select public.logistica_alta_material($1, $2, (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
                                         (select id from public.unidades_medida where codigo = 'UND'), null)`,
  [nuevo, `Remache de lo que se ve ${SUFIJO}`],
])
oc.insumo = await compra('INSUMO', nuevo)
const os = {
  codigo: await servicio(conCuenta, `QAV_${SUFIJO}_26/01`),
  detraccion: await servicio(conCuenta, `QAV_${SUFIJO}_26/07`),
  sinCuenta: await servicio(sinCuenta, `QAV_${SUFIJO}_26/03`),
  vieja: await servicio(sinCuenta, `QAV_${SUFIJO}_26/05`),
}

const cliente = await uno('select id from public.clientes order by creado_en limit 1')
const carroceria = await uno('select id from public.tipos_carroceria where activo order by creado_en limit 1')
const ventas = await idDe('ventas')
async function cotizacion(sufijo) {
  const { id } = await uno('select gen_random_uuid() as id')
  const numero = `QAV-${SUFIJO}-${sufijo}`
  await comoPuesto(
    'ventas',
    [`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('cotizaciones-pdf', $1, $2, '{"mimetype":"application/pdf","size":2048}')`, [`cot/${id}/v1.pdf`, ventas]],
    [
      `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
       values ($1, $2, $3, $4, 'v1.pdf', $5, 'application/pdf', 2048, $6, 10000, 'PEN', 1)`,
      [id, numero, cliente.id, carroceria.id, `cot/${id}/v1.pdf`, ventas],
    ],
  )
  return { id, numero }
}
/** Lo mismo que manda «Corregir» de Ventas: otro PDF y otro monto; vuelve a revisión con la versión siguiente. */
async function corregirCotizacion(c, version, monto) {
  const ruta = `cot/${c.id}/v${version}.pdf`
  await comoPuesto(
    'ventas',
    [`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('cotizaciones-pdf', $1, $2, '{"mimetype":"application/pdf","size":2048}')`, [ruta, ventas]],
    [
      `update public.cotizaciones_pdf set estado = 'POR_REVISAR', ruta_storage = $2, nombre_archivo = $3, monto_venta = $4, motivo_correccion = 'El monto estaba mal escrito' where id = $1`,
      [c.id, ruta, `v${version}.pdf`, monto],
    ],
  )
}
const conIgv = (c, incluye) => comoPuesto('ventas', [`select public.confirmar_igv_cotizacion($1, $2)`, [c.id, incluye]])
const cot = { aprobar: await cotizacion('A'), rechazar: await cotizacion('R'), sola: await cotizacion('S'), cerrada: await cotizacion('C'), vieja: await cotizacion('V') }
await conIgv(cot.vieja, true)
console.log(`Sembradas las OC ${Object.values(oc).map((o) => o.numero).join(', ')}, las OS ${Object.values(os).map((o) => o.numero).join(', ')} y las cotizaciones QAV-${SUFIJO}-A, R, S, C y V`)

// ------------------------------------------------ navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(puesto, ancho = ANCHO) {
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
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
  return { pagina, contexto }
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
const capturar = (donde, archivo) => donde.screenshot({ path: `${CAPTURAS}/${archivo}-${ANCHO}.png` })
const estadoOc = async (o) => (await uno('select aprobacion from public.ordenes_compra_materiales where id = $1', [o.id])).aprobacion
const estadoOs = async (o) => (await uno('select aprobacion from public.ordenes_servicio where id = $1', [o.id])).aprobacion
const enDb = (c) => uno('select estado, version from public.cotizaciones_pdf where id = $1', [c.id])

/** La orden decidida se queda en su sitio y dice cómo quedó. */
const yaDecidida = (pagina, o) => pagina.locator(`[data-decidida="${o.numero}"]`).waitFor({ timeout: 15000 }).catch(() => {})

/** Toca «Aprobar» o «Rechazar» y espera el rechazo en el mismo sitio. */
async function noEntra(donde, boton) {
  // La fila que cambió de sitio no toma toques por un segundo.
  await new Promise((listo) => setTimeout(listo, 1100))
  await boton.click()
  const alerta = donde.locator('[role="alert"]').filter({ hasText: /./ }).first()
  await alerta.waitFor({ timeout: 15000 }).catch(() => {})
  return (await alerta.count()) ? limpio(await alerta.innerText()) : ''
}
/** El cursor, en un aviso de ese sitio que se ve entero: ni debajo de la barra de arriba ni de la del teléfono. */
async function cursorEnElAviso(donde, rol) {
  const aviso = donde.locator(`[role="${rol}"]`).filter({ hasText: 'cambió mientras la mirabas' }).first()
  return hasta(
    () =>
      aviso
        .evaluate((e) => {
          const c = e.getBoundingClientRect()
          const arriba = document.elementFromPoint(c.x + c.width / 2, c.y + 4)
          const abajo = document.elementFromPoint(c.x + c.width / 2, c.bottom - 4)
          return e === document.activeElement && (e === arriba || e.contains(arriba)) && (e === abajo || e.contains(abajo))
        })
        .catch(() => false),
    (v) => v,
    4000,
  )
}
/** «Ver lo de ahora» es la salida del aviso: se ve entero, no a medias bajo la barra del teléfono. */
async function botonALaVista(donde) {
  const boton = donde.getByRole('button', { name: 'Ver lo de ahora' })
  return hasta(
    () =>
      boton
        .evaluate((e) => {
          const c = e.getBoundingClientRect()
          const es = (y) => {
            const alli = document.elementFromPoint(c.x + c.width / 2, y)
            return alli !== null && (e === alli || e.contains(alli))
          }
          return es(c.y + 2) && es(c.bottom - 2)
        })
        .catch(() => false),
    (v) => v,
    4000,
  )
}
/** «Ver lo de ahora»: la pantalla se pone al día sin recargar y el rojo pasa a ámbar. */
async function verLoDeAhora(donde) {
  await donde.getByRole('button', { name: 'Ver lo de ahora' }).click()
  const aviso = donde.locator('[role="status"]').filter({ hasText: 'cambió mientras la mirabas' }).first()
  await aviso.waitFor({ timeout: 15000 }).catch(() => {})
  return (await aviso.count()) ? limpio(await aviso.innerText()) : ''
}

try {
  const { pagina: ger, contexto: conGerencia } = await entrar('gerencia')

  // ---------------------------------------------- 1 y 2. Las OC
  await ir(ger, '/compras/aprobacion')
  const tarjetaOc = (o) => ger.locator(`#OC-${o.id}`)
  comprobar(/148[.,]31/.test(await tarjetaOc(oc.precio).innerText()), `Gerencia ve la ${oc.precio.numero} con su monto sin IGV (148.31)`)
  comprobar(limpio(await tarjetaOc(oc.codigo).innerText()).includes('PLANTA · Almacén'), `y que la ${oc.codigo.numero}, directa, va a PLANTA por el almacén`)

  // Con la pantalla de Gerencia abierta, Logística corrige el precio con su botón…
  {
    const { pagina: log, contexto } = await entrar('logistica', 1440)
    await ir(log, '/compras/ordenes')
    await log.getByRole('button', { name: `Corregir la compra ${oc.precio.numero}` }).click()
    const v = log.locator('[role="dialog"]')
    await v.locator('[id^="corregir-precio-"]').first().waitFor({ timeout: 30000 })
    await v.locator('[id^="corregir-precio-"]').first().fill('90')
    await v.locator('[id^="correccion-motivo-"]').fill('El proveedor confirmó otro precio en su cotización')
    await v.getByRole('button', { name: 'Corregir', exact: true }).click()
    const monto = await hasta(
      async () => Number((await uno('select subtotal from public.montos_de_compras(array[$1::uuid])', [oc.precio.id])).subtotal),
      (m) => m !== 148.31,
    )
    comprobar(monto === 533.9 && (await estadoOc(oc.precio)) === 'POR_APROBAR', `Logística corrige el precio y la OC sigue por aprobar, ahora en ${monto}`)
    await contexto.close()
  }
  // …y las otras cambian de moneda, de factura a boleta, de pago y de cantidades por el mismo monto.
  await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CONTADO', 0, 'USD')`, [oc.moneda.id]])
  await comoPuesto('logistica', [`select public.corregir_orden_compra(gen_random_uuid(), $1, 'El proveedor solo emite boleta de venta', null, null, '{"con_factura": false}'::jsonb)`, [oc.boleta.id]])
  await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 60, 'PEN')`, [oc.pago.id]])
  const paraOtra = `QAV_${SUFIJO}_26/09`
  await comoPuesto('logistica', [`select public.corregir_orden_compra(gen_random_uuid(), $1, 'Era para la unidad, no para la planta', null, null, $2::jsonb)`, [oc.codigo.id, JSON.stringify({ codigo_interno: paraOtra })]])
  const detalles = await consulta('select id, cantidad::float8 as cantidad from public.orden_compra_material_detalles where orden_compra_id = $1', [oc.lineas.id])
  const correccion = (await uno('select gen_random_uuid() as id')).id
  const justificante = `${oc.lineas.id}/${correccion}.pdf`
  await comoPuesto(
    'logistica',
    [`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('justificantes-correccion', $1, $2, '{"mimetype":"application/pdf","size":2048}')`, [justificante, await idDe('logistica')]],
    [
      `select public.corregir_orden_compra($1, $2, 'Las cantidades estaban cambiadas entre sí', $3, 'cantidades.pdf', $4::jsonb)`,
      [correccion, oc.lineas.id, justificante, JSON.stringify({ lineas: detalles.map((d) => ({ detalle_id: d.id, cantidad: d.cantidad === 7 ? 3 : 7 })) })],
    ],
  )
  const otraUnidad = (await uno('select gen_random_uuid() as id')).id
  const correo = `${rq}/${otraUnidad}.pdf`
  await comoPuesto(
    'requerimientos',
    [`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('justificantes-correccion', $1, $2, '{"mimetype":"application/pdf","size":2048}')`, [correo, await idDe('requerimientos')]],
    [`select public.corregir_requerimiento($1, $2, 'Era para la otra unidad', $3, 'correo.pdf', $4::jsonb)`, [otraUnidad, rq, correo, JSON.stringify({ codigo_interno: unidad.ahora })]],
  )

  const cajas = await uno(`select id, codigo from public.unidades_medida where activo and codigo <> 'UND' order by codigo limit 1`)
  await comoPuesto('almacen', [
    `select public.almacen_revisar_material(m.id, $2, m.categoria_id, $3, $4, null) from public.materiales m where m.id = $1`,
    [nuevo, `Perno de lo que se ve ${SUFIJO}`, cajas.id, `PER-${SUFIJO}`],
  ])

  const cambios = [
    ['el precio', oc.precio, 'el monto sin IGV pasó de S/ 148.31 a S/ 533.90.'],
    ['la moneda', oc.moneda, 'el monto sin IGV pasó de S/ 175.00 a US$ 175.00.'],
    ['la factura', oc.boleta, 'ahora va con boleta.'],
    ['el pago', oc.pago, 'el pago pasó de contado a crédito a 60 días.'],
    ['las cantidades, por el mismo monto', oc.lineas, 'cambiaron sus insumos, sus cantidades o sus precios, por el mismo monto.'],
    ['la unidad para la que es', oc.codigo, `el código interno pasó de PLANTA a ${paraOtra}.`],
    ['la unidad de su requerimiento', oc.unidad, `el código interno pasó de ${unidad.antes} a ${unidad.ahora}.`],
    ['el código, el nombre y la unidad de su insumo', oc.insumo, `cambió un insumo, que ahora dice «Perno de lo que se ve ${SUFIJO}» (${cajas.codigo}, código PER-${SUFIJO}).`],
  ]
  for (const [que, o, dice] of cambios) {
    const dijo = await noEntra(tarjetaOc(o), ger.locator(`[data-aprobar="${o.numero}"]`))
    comprobar(dijo === `La ${o.numero} cambió mientras la mirabas: ${dice} Mira lo de ahora antes de decidir.`, `cambió ${que}: la tarjeta lo dice («${dijo}»)`)
    comprobar(await cursorEnElAviso(tarjetaOc(o), 'alert'), 'y el aviso tiene el cursor, a la vista')
    comprobar(await botonALaVista(tarjetaOc(o)), 'con «Ver lo de ahora» entero debajo')
    if (o === oc.precio) await capturar(ger, 'oc-cambio-mientras-la-miraba')
    comprobar((await estadoOc(o)) === 'POR_APROBAR', `y la ${o.numero} sigue por aprobar`)
  }
  comprobar(await ger.locator(`[data-aprobar="${oc.precio.numero}"]`).isEnabled(), 'tras el aviso, el botón no queda girando')

  // «Rechazar» también: con el motivo escrito, Logística la cambia y no se rechaza lo que no se vio.
  {
    const motivo = 'El precio está por encima de la última compra'
    const ventana = ger.locator('[role="dialog"]')
    await tarjetaOc(oc.rechazo).getByRole('button', { name: 'Rechazar', exact: true }).click()
    await ventana.locator('textarea[name="motivo"]').fill(motivo)
    // La cierra para mirar la tarjeta, y mientras tanto la corrigen y la pantalla se pone al día por otra tarjeta.
    await ventana.getByRole('button', { name: 'Cancelar' }).click()
    await ventana.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
    await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 30, 'PEN')`, [oc.rechazo.id]])
    await verLoDeAhora(tarjetaOc(oc.precio))
    comprobar(await cursorEnElAviso(tarjetaOc(oc.precio), 'status'), 'con varios avisos a la vez, «Ver lo de ahora» deja el cursor en el de su tarjeta')
    const enAmbar = await ger.locator('[role="status"]').filter({ hasText: 'cambió mientras la mirabas' }).count()
    comprobar(enAmbar === cambios.length, `y los otros también dejan de estar en rojo (${enAmbar} de ${cambios.length})`)
    comprobar(/30 días/.test(await tarjetaOc(oc.rechazo).innerText()), 'la que se iba a rechazar ya dice el pago de ahora')
    comprobar(limpio(await tarjetaOc(oc.codigo).innerText()).includes(`${paraOtra} · Almacén`), 'y la directa, la unidad para la que es ahora')
    await new Promise((listo) => setTimeout(listo, 1100))
    await tarjetaOc(oc.rechazo).getByRole('button', { name: 'Rechazar', exact: true }).click()
    comprobar((await ventana.locator('textarea[name="motivo"]').inputValue()) === motivo, 'y su motivo, escrito sobre el pago de antes, sigue en la ventana')
    const dijo = await noEntra(ventana, ventana.getByRole('button', { name: 'Rechazar', exact: true }))
    comprobar(dijo.includes('el pago pasó de contado a crédito a 30 días.') && (await estadoOc(oc.rechazo)) === 'POR_APROBAR', `«Rechazar» tampoco entra sobre lo que no se vio («${dijo}»)`)
    comprobar(await cursorEnElAviso(ventana, 'alert'), 'y el aviso tiene el cursor, a la vista, dentro de la ventana')
    await capturar(ger, 'oc-rechazar-cambio')
    const ambar = await verLoDeAhora(ventana)
    comprobar(
      ambar === `La ${oc.rechazo.numero} cambió mientras la mirabas. La tarjeta ya muestra lo de ahora: cierra esta ventana para mirarla, lo que escribiste se queda.`,
      `«Ver lo de ahora» deja la ventana abierta y dice qué hacer («${ambar}»)`,
    )
    await ventana.getByRole('button', { name: 'Cancelar' }).click()
    await ventana.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
    comprobar(/30 días/.test(await tarjetaOc(oc.rechazo).innerText()), 'cerrada la ventana, la tarjeta ya dice el pago de ahora')
    await tarjetaOc(oc.rechazo).getByRole('button', { name: 'Rechazar', exact: true }).click()
    comprobar((await ventana.locator('textarea[name="motivo"]').inputValue()) === motivo, 'y al volver a abrirla, el motivo sigue escrito')
    // La corrigen otra vez con la ventana abierta.
    await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 45, 'PEN')`, [oc.rechazo.id]])
    const otra = await noEntra(ventana, ventana.getByRole('button', { name: 'Rechazar', exact: true }))
    comprobar(otra.includes('el pago pasó de crédito a 30 días a crédito a 45 días.'), `corregida otra vez con la ventana abierta, tampoco entra («${otra}»)`)
    // Sin conexión, «Ver lo de ahora» no se lleva la pantalla ni lo escrito.
    await conGerencia.setOffline(true)
    await ventana.getByRole('button', { name: 'Ver lo de ahora' }).click()
    const sinRed = ventana.locator('[role="alert"]').filter({ hasText: 'No se pudo traer lo de ahora' })
    await sinRed.waitFor({ timeout: 15000 }).catch(() => {})
    comprobar((await sinRed.count()) === 1 && (await ventana.locator('textarea[name="motivo"]').inputValue()) === motivo, 'sin conexión lo dice, y la ventana sigue con lo escrito')
    await conGerencia.setOffline(false)
    comprobar(/cierra esta ventana para mirarla/.test(await verLoDeAhora(ventana)), 'con la conexión de vuelta, se pone al día')
    await ventana.getByRole('button', { name: 'Rechazar', exact: true }).click()
    comprobar((await hasta(() => estadoOc(oc.rechazo), (a) => a === 'RECHAZADA')) === 'RECHAZADA', `la ${oc.rechazo.numero} se rechaza con lo que ahora se ve`)
    await yaDecidida(ger, oc.rechazo)
  }

  // Un rojo sin atender, y se sigue con otra tarjeta: la que nadie tocó entra con el mismo toque, y
  // al ponerse la pantalla al día el aviso cambia en su sitio, sin traer la página de vuelta.
  await ir(ger, '/compras/aprobacion')
  await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 10, 'PEN')`, [oc.precio.id]])
  await noEntra(tarjetaOc(oc.precio), ger.locator(`[data-aprobar="${oc.precio.numero}"]`))
  await ger.locator(`[data-aprobar="${oc.quieta.numero}"]`).click()
  comprobar((await hasta(() => estadoOc(oc.quieta), (a) => a === 'APROBADA')) === 'APROBADA', `la ${oc.quieta.numero}, que nadie corrigió, se aprueba con un toque`)
  {
    const aviso = tarjetaOc(oc.precio).locator('[role="status"]').filter({ hasText: 'cambió mientras la mirabas' })
    await aviso.waitFor({ timeout: 15000 }).catch(() => {})
    await ger.waitForTimeout(300)
    comprobar(
      (await aviso.count()) === 1 && (await aviso.evaluate((e) => e !== document.activeElement)),
      'el rojo sin atender de otra tarjeta pasa a ámbar solo, sin llevarse el cursor',
    )
  }
  // Con el cursor en «Ver lo de ahora» (el tabulador), la pantalla se pone al día por otra: el botón se va
  // y el cursor pasa al aviso, no a la página. El toque va por código, que no mueve el cursor.
  await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 12, 'PEN')`, [oc.precio.id]])
  await noEntra(tarjetaOc(oc.precio), ger.locator(`[data-aprobar="${oc.precio.numero}"]`))
  {
    const boton = tarjetaOc(oc.precio).getByRole('button', { name: 'Ver lo de ahora' })
    await boton.focus()
    await ger.locator(`[data-aprobar="${oc.otra.numero}"]`).evaluate((e) => e.click())
    await boton.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
    comprobar(
      (await estadoOc(oc.otra)) === 'APROBADA' &&
        (await hasta(
          () => ger.evaluate(() => document.activeElement?.getAttribute('role') === 'status' && /cambió mientras la mirabas/.test(document.activeElement.textContent ?? '')),
          (v) => v,
          4000,
        )),
      'con el cursor en su botón, al ponerse al día sola el cursor pasa al aviso',
    )
  }

  // «Ver lo de ahora» en la tarjeta: la del precio. El resto ya se puso al día con ella.
  await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 15, 'PEN')`, [oc.precio.id]])
  await noEntra(tarjetaOc(oc.precio), ger.locator(`[data-aprobar="${oc.precio.numero}"]`))
  const ambar = await verLoDeAhora(tarjetaOc(oc.precio))
  comprobar(
    ambar === `La ${oc.precio.numero} cambió mientras la mirabas. La tarjeta ya muestra lo de ahora: revísala antes de decidir.`,
    `«Ver lo de ahora» pone la tarjeta al día sin recargar («${ambar}»)`,
  )
  comprobar(await cursorEnElAviso(tarjetaOc(oc.precio), 'status'), 'y el cursor pasa al aviso, a la vista')
  comprobar((await tarjetaOc(oc.precio).locator('[role="alert"]').filter({ hasText: /./ }).count()) === 0, 'sin el rojo de antes')
  const texto = await tarjetaOc(oc.precio).innerText()
  comprobar(/533[.,]90/.test(texto) && /15 días/.test(texto), 'la tarjeta dice el monto y el pago de ahora')
  await capturar(tarjetaOc(oc.precio), 'oc-ya-se-ve')
  // La corrigen otra vez con el ámbar a la vista: lo vuelve a decir, con lo que cambió desde lo que ya se ve.
  await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 20, 'PEN')`, [oc.precio.id]])
  {
    const dijo = await noEntra(tarjetaOc(oc.precio), ger.locator(`[data-aprobar="${oc.precio.numero}"]`))
    comprobar(dijo.includes('el pago pasó de crédito a 15 días a crédito a 20 días.') && (await estadoOc(oc.precio)) === 'POR_APROBAR', `corregida otra vez, lo dice otra vez («${dijo}»)`)
    const otroAmbar = await verLoDeAhora(tarjetaOc(oc.precio))
    comprobar(/revísala antes de decidir\.$/.test(otroAmbar) && /20 días/.test(await tarjetaOc(oc.precio).innerText()), 'y la tarjeta vuelve a ponerse al día')
  }
  // Deshacen la corrección antes de que Gerencia la mire: el rojo tampoco se queda.
  await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 30, 'PEN')`, [oc.vuelve.id]])
  {
    const t = tarjetaOc(oc.vuelve)
    const dijo = await noEntra(t, ger.locator(`[data-aprobar="${oc.vuelve.numero}"]`))
    await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CONTADO', 0, 'PEN')`, [oc.vuelve.id]])
    await t.getByRole('button', { name: 'Ver lo de ahora' }).click()
    const aviso = t.locator('[role="status"]').filter({ hasText: 'volvió a como la viste' })
    await aviso.waitFor({ timeout: 15000 }).catch(() => {})
    const dice = (await aviso.count()) ? limpio(await aviso.innerText()) : ''
    comprobar(dijo.includes('crédito a 30 días') && dice === `La ${oc.vuelve.numero} volvió a como la viste: ya puedes decidir.`, `si deshacen la corrección, lo dice («${dice}»)`)
    await ger.locator(`[data-aprobar="${oc.vuelve.numero}"]`).click()
    comprobar((await hasta(() => estadoOc(oc.vuelve), (a) => a === 'APROBADA')) === 'APROBADA', `y la ${oc.vuelve.numero} se aprueba con un toque`)
    await yaDecidida(ger, oc.vuelve)
  }
  for (const [, o] of cambios) {
    await ger.locator(`[data-aprobar="${o.numero}"]`).click()
    comprobar((await hasta(() => estadoOc(o), (a) => a === 'APROBADA')) === 'APROBADA', `la ${o.numero} se aprueba con lo que ahora se ve`)
    await yaDecidida(ger, o)
  }

  // ---------------------------------------------- 3. Las OS
  await ir(ger, '/compras/aprobacion')
  const tarjetaOs = (o) => ger.locator(`#OS-${o.id}`)
  await comoPuesto('logistica', [`select public.corregir_orden_servicio($1, $2, null, null)`, [os.codigo.id, `QAV_${SUFIJO}_26/02`]])
  await comoPuesto('logistica', [`select public.corregir_orden_servicio($1, $2, null, null)`, [os.sinCuenta.id, `QAV_${SUFIJO}_26/04`]])
  await comoPuesto('logistica', [`select public.corregir_orden_servicio($1, null, (select codigo from public.detracciones_servicio where activo order by codigo limit 1), null)`, [os.detraccion.id]])
  {
    const dijo = await noEntra(tarjetaOs(os.codigo), ger.locator(`[data-aprobar="${os.codigo.numero}"]`))
    comprobar(dijo.includes(`el código interno pasó de QAV_${SUFIJO}_26/01 a QAV_${SUFIJO}_26/02.`) && (await estadoOs(os.codigo)) === 'POR_APROBAR',
      `cambió el código de la ${os.codigo.numero}: no se aprueba y lo dice («${dijo}»)`)
    await capturar(tarjetaOs(os.codigo), 'os-cambio-su-codigo')

    const dijo4 = await noEntra(tarjetaOs(os.detraccion), ger.locator(`[data-aprobar="${os.detraccion.numero}"]`))
    comprobar(/ahora lleva la detracción \S+, del \d+ %\./.test(dijo4) && (await estadoOs(os.detraccion)) === 'POR_APROBAR', `cambió la detracción de la ${os.detraccion.numero}: tampoco («${dijo4}»)`)

    const t = tarjetaOs(os.sinCuenta)
    await t.locator('input[name="motivo_para_seguir"]').fill('El servicio es urgente; el proveedor envía su cuenta hoy')
    const dijo2 = await noEntra(t, ger.locator(`[data-aprobar-sin-cuenta="${os.sinCuenta.numero}"]`))
    comprobar(dijo2.includes('cambió mientras la mirabas') && (await estadoOs(os.sinCuenta)) === 'POR_APROBAR', `la que va sin la cuenta, igual («${dijo2}»)`)
    comprobar((await t.locator('input[name="motivo_para_seguir"]').inputValue()).startsWith('El servicio es urgente'), 'y el motivo escrito sigue en su campo')
    const pendiente = await uno(`select count(*)::int as n from public.pendientes_entre_areas where documento_id = $1 and estado = 'ABIERTO'`, [os.sinCuenta.id])
    comprobar(pendiente.n === 0, 'Logística no recibe el pendiente de la cuenta de una OS que no se aprobó')

    // 5: la pestaña de antes no manda qué código mostraba.
    const vieja = tarjetaOs(os.vieja)
    await vieja.locator('input[name="visto"]').evaluateAll((e) => e.forEach((x) => x.remove()))
    await vieja.locator('input[name="motivo_para_seguir"]').fill('El servicio es urgente; el proveedor envía su cuenta hoy')
    const dijo3 = await noEntra(vieja, ger.locator(`[data-aprobar-sin-cuenta="${os.vieja.numero}"]`))
    comprobar(/El sistema se actualizó mientras tenías la pantalla abierta/.test(dijo3) && (await estadoOs(os.vieja)) === 'POR_APROBAR',
      `la pestaña de antes pide recargar en vez de aprobar a ciegas («${dijo3}»)`)
  }
  await ir(ger, '/compras/aprobacion')
  comprobar((await tarjetaOs(os.codigo).innerText()).includes(`QAV_${SUFIJO}_26/02`), 'al recargar, la OS dice su código de ahora')
  await ger.locator(`[data-aprobar="${os.codigo.numero}"]`).click()
  comprobar((await hasta(() => estadoOs(os.codigo), (a) => a === 'APROBADA')) === 'APROBADA', `la ${os.codigo.numero} se aprueba con el código que ahora se ve`)
  await tarjetaOs(os.sinCuenta).locator('input[name="motivo_para_seguir"]').fill('El servicio es urgente; el proveedor envía su cuenta hoy')
  await ger.locator(`[data-aprobar-sin-cuenta="${os.sinCuenta.numero}"]`).click()
  comprobar((await hasta(() => estadoOs(os.sinCuenta), (a) => a === 'APROBADA')) === 'APROBADA', `y la ${os.sinCuenta.numero}, sin la cuenta, también`)

  // ---------------------------------------------- 4. Las cotizaciones
  await ir(ger, `/cotizaciones/pdf?q=QAV-${SUFIJO}`)
  const tarjetaCot = (c) => ger.locator(`[id="${c.id}"]`)
  comprobar((await tarjetaCot(cot.aprobar).count()) === 1 && (await tarjetaCot(cot.rechazar).count()) === 1, 'Gerencia ve las cotizaciones por revisar')
  await corregirCotizacion(cot.aprobar, 2, 30000)
  await corregirCotizacion(cot.rechazar, 2, 45000)
  await tarjetaCot(cot.sola).getByRole('button', { name: 'Rechazar', exact: true }).click()
  await tarjetaCot(cot.sola).locator('textarea[name="observacion"]').fill('S/ 10,000 está por debajo del costo')
  await corregirCotizacion(cot.sola, 2, 30000)
  await tarjetaCot(cot.cerrada).getByRole('button', { name: 'Rechazar', exact: true }).click()
  await tarjetaCot(cot.cerrada).locator('textarea[name="observacion"]').fill('S/ 10,000 está por debajo del costo')
  await tarjetaCot(cot.cerrada).getByRole('button', { name: 'Cancelar' }).click()
  await corregirCotizacion(cot.cerrada, 2, 30000)
  {
    const dijo = await noEntra(tarjetaCot(cot.aprobar), tarjetaCot(cot.aprobar).getByRole('button', { name: 'Aprobar', exact: true }))
    const hoy = await enDb(cot.aprobar)
    comprobar(
      dijo === `La cotización ${cot.aprobar.numero} cambió mientras la mirabas: ya va en la versión 2 y el total de venta pasó de S/ 10,000.00 a S/ 30,000.00. Mira lo de ahora antes de decidir.` &&
        hoy.estado === 'POR_REVISAR' &&
        hoy.version === 2,
      `Ventas la corrigió: «Aprobar» no entra y lo dice («${dijo}»)`)
    comprobar(await botonALaVista(tarjetaCot(cot.aprobar)), 'con «Ver lo de ahora» entero debajo')
    await tarjetaCot(cot.aprobar).scrollIntoViewIfNeeded()
    await capturar(tarjetaCot(cot.aprobar), 'cotizacion-cambio-de-version')

    const t = tarjetaCot(cot.rechazar)
    await t.getByRole('button', { name: 'Rechazar', exact: true }).click()
    await t.locator('textarea[name="observacion"]').fill('El precio está por debajo del costo')
    const dijo2 = await noEntra(t, t.getByRole('button', { name: 'Rechazar la cotización' }))
    comprobar(dijo2.includes('ya va en la versión 2') && (await enDb(cot.rechazar)).estado === 'POR_REVISAR', `«Rechazar» tampoco («${dijo2}»)`)
    comprobar(await cursorEnElAviso(t, 'alert'), 'y el aviso tiene el cursor, a la vista')
    const ambar2 = await verLoDeAhora(t)
    comprobar(
      ambar2 === `La cotización ${cot.rechazar.numero} cambió mientras la mirabas. La tarjeta ya muestra lo de ahora: si lo que escribiste sigue valiendo, recházala.`,
      `«Ver lo de ahora» la pone al día («${ambar2}»)`,
    )
    comprobar((await t.locator('textarea[name="observacion"]').inputValue()) === 'El precio está por debajo del costo', 'y lo escrito sigue en su campo')
    await capturar(t, 'cotizacion-rechazar-ya-se-ve')
    await t.getByRole('button', { name: 'Cancelar' }).click()
    await t.getByRole('button', { name: 'Rechazar', exact: true }).click()
    comprobar((await t.locator('textarea[name="observacion"]').inputValue()) === 'El precio está por debajo del costo', 'también al cancelar y volver')

    // Con el rechazo a medio escribir, la pantalla se acaba de poner al día sola: la tarjeta ya va en la
    // versión 2 y lo escrito habla de la 1. No entra a la primera, y lo dice. Ventas la corrigió otra vez
    // entretanto: lo de ahora es la 3, y dicho y mirado, el toque siguiente entra.
    const s = tarjetaCot(cot.sola)
    comprobar(/30[.,]000/.test(await s.innerText()), 'la otra tarjeta se puso al día con su rechazo abierto')
    await corregirCotizacion(cot.sola, 3, 35000)
    const dice = await noEntra(s, s.getByRole('button', { name: 'Rechazar la cotización' }))
    comprobar(
      dice.includes('ya va en la versión 3 y el total de venta pasó de S/ 10,000.00 a S/ 35,000.00. Mira lo de ahora') && (await enDb(cot.sola)).estado === 'POR_REVISAR',
      `y lo escrito sobre la versión 1 no rechaza la 3: lo dice primero, con lo que cambió («${dice}»)`,
    )
    comprobar(await botonALaVista(s), 'con «Ver lo de ahora» entero debajo')
    await verLoDeAhora(s)
    comprobar(/35[.,]000/.test(await s.innerText()), 'que la pone en la 3')
    await s.getByRole('button', { name: 'Rechazar la cotización' }).click()
    comprobar((await hasta(() => enDb(cot.sola), (e) => e.estado === 'RECHAZADA')).estado === 'RECHAZADA', 'dicho, el segundo toque sí la rechaza')

    // Lo mismo si se canceló antes de que la pantalla se pusiera al día y se vuelve a abrir.
    const k = tarjetaCot(cot.cerrada)
    comprobar(/30[.,]000/.test(await k.innerText()), 'la que se canceló a medio escribir también se puso al día')
    await k.getByRole('button', { name: 'Rechazar', exact: true }).click()
    comprobar((await k.locator('textarea[name="observacion"]').inputValue()) === 'S/ 10,000 está por debajo del costo', 'al volver a abrirla, lo escrito sigue')
    const dice2 = await noEntra(k, k.getByRole('button', { name: 'Rechazar la cotización' }))
    comprobar(dice2.includes('ya va en la versión 2') && (await enDb(cot.cerrada)).estado === 'POR_REVISAR', `y tampoco rechaza la 2 sin decirlo («${dice2}»)`)
    await k.getByRole('button', { name: 'Rechazar la cotización' }).click()
    comprobar((await hasta(() => enDb(cot.cerrada), (e) => e.estado === 'RECHAZADA')).estado === 'RECHAZADA', 'dicho, el segundo toque sí')

    // 5: la pestaña de antes no manda la versión.
    const vieja = tarjetaCot(cot.vieja)
    await vieja.locator('input[name="version"]').evaluateAll((e) => e.forEach((x) => x.remove()))
    const dijo3 = await noEntra(vieja, vieja.getByRole('button', { name: 'Aprobar', exact: true }))
    comprobar(/El sistema se actualizó mientras tenías la pantalla abierta/.test(dijo3) && (await enDb(cot.vieja)).estado === 'POR_REVISAR',
      `la pestaña de antes pide recargar («${dijo3}»)`)
  }
  const gerencia = await idDe('gerencia')
  const avisos = await consulta(`select cuerpo from public.notificaciones where usuario_id = $1 and origen_id = $2 and titulo = 'Cotización corregida'`, [gerencia, cot.aprobar.id])
  comprobar(avisos.length === 1 && /antes de que la revisaras: ahora va en la versión 2\.$/.test(avisos[0].cuerpo), `Gerencia recibe un aviso de la corregida («${avisos[0]?.cuerpo ?? ''}»)`)
  await ir(ger, '/avisos')
  comprobar((await ger.getByText(`corrigió la ${cot.aprobar.numero}`).count()) >= 1, 'y lo lee en sus avisos')

  await ir(ger, `/cotizaciones/pdf?q=QAV-${SUFIJO}`)
  comprobar(/30[.,]000/.test(await tarjetaCot(cot.aprobar).innerText()), 'al recargar, la tarjeta dice el monto de ahora')
  await tarjetaCot(cot.aprobar).getByRole('button', { name: 'Aprobar', exact: true }).click()
  comprobar((await hasta(() => enDb(cot.aprobar), (e) => e.estado === 'APROBADA')).estado === 'APROBADA', 'y la versión 2 se aprueba con un toque')
  // El mismo monto en otra versión también se dice, y si dejó de incluir el IGV: la tarjeta no lo muestra.
  await corregirCotizacion(cot.vieja, 2, 10000)
  await conIgv(cot.vieja, false)
  {
    const t = tarjetaCot(cot.vieja)
    const dijo = await noEntra(t, t.getByRole('button', { name: 'Aprobar', exact: true }))
    comprobar(dijo.includes('ya va en la versión 2, con el mismo monto de venta, que ahora no incluye IGV.'), `la corregida solo en su IGV lo dice («${dijo}»)`)
  }
  const r = tarjetaCot(cot.rechazar)
  await r.getByRole('button', { name: 'Rechazar', exact: true }).click()
  await r.locator('textarea[name="observacion"]').fill('El precio está por debajo del costo')
  await r.getByRole('button', { name: 'Rechazar la cotización' }).click()
  comprobar((await hasta(() => enDb(cot.rechazar), (e) => e.estado === 'RECHAZADA')).estado === 'RECHAZADA', 'la otra se rechaza en la versión que se ve')

  await conGerencia.close()
  const distintos = [...new Set(errores)]
  comprobar(distintos.length === 0, `sin errores en la consola del navegador${distintos.length ? `: ${distintos.join(' | ')}` : ''}`)
} catch (e) {
  console.error(`\nLa prueba se cortó: ${e.stack ?? e}`)
  fallas.push(`se cortó: ${String(e).split('\n')[0]}`)
} finally {
  // La regla, como estaba.
  await comoPuesto('gerencia', [`select public.fijar_regla_aprobacion_compras($1, $2, $3)`, [regla.activa, regla.monto_desde, regla.rol_aprobador_id]]).catch((e) =>
    console.error(`No se pudo devolver la regla: ${e.message}`),
  )
  await navegador.close()
  await base.end()
}
console.log(fallas.length ? `\n${fallas.length} falla(s).` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
