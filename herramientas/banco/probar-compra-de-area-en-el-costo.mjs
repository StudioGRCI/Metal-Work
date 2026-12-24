/**
 * Lo que compra un área suma al costo de su código (migración 20270123100000),
 * con clic real y la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. RR. HH. emite desde «Mis órdenes de compra» una OC con boleta para una
 *      unidad vendida. Mientras espera a Gerencia no suma, y Códigos internos
 *      dice cuántas esperan, cuánto son y desde cuándo sumarán.
 *   2. Antes de aprobarla, Gerencia lee en la tarjeta a qué unidad se carga y
 *      que suma a su costo; si Administración le cambia el código a la suya
 *      mientras tanto, la aprobación no entra y dice de cuál a cuál pasó.
 *      Aprobada con su botón, la lista y el detalle de Códigos
 *      internos suman la boleta entera en «Gastos y caja», baja el margen, y la
 *      OC de abajo dice que ya está sumada. La de Contabilidad, con factura,
 *      suma sin su IGV; la rechazada, nada.
 *   3. Administración ve el mismo costo: de lo de RR. HH., cuánto y qué área; de
 *      lo suyo, también el proveedor y el número. La lista de compras le dice
 *      cuántas hicieron otras áreas. En la OT, el mismo costo.
 *   4. Al cerrar el costeo se avisa lo que todavía espera a Gerencia. Cerrado, anular la OC no mueve lo congelado y baja el de hoy,
 *      y la tarjeta de otra OC para esa unidad dice que lo congelado no cambia. La que el proveedor devolvió entera no suma, y la
 *      lista, el detalle y «Costeo» lo dicen igual.
 *   5. Con PLANTA, está en el gasto operativo del área que compró; el supervisor
 *      de otra área no la ve. Con OFICINA, en los Resultados del mes; con TODOS
 *      LOS ACTIVOS también, y la lista dice que no se reparte.
 *   6. Requerimientos, en su gasto por código, sigue sin ver esos montos; de un código que solo tiene la compra de un área no
 *      lee que nada lo lleva, sino que nada de Logística.
 *   7. En el teléfono (390) ninguna de esas pantallas se sale de costado.
 *
 * Las OC de la corrida quedan: un documento numerado no se borra. Variables:
 * BANCO_CLAVE, BASE (http://localhost:3111), BANCO_CHROMIUM, CAPTURAS,
 * BANCO_BASE, BANCO_ARCHIVOS (el mismo del servidor del banco).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = join(process.env.CAPTURAS ?? '/tmp/banco-capturas', 'compra-de-area')
const ALMACEN = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
const cuenta = (puesto) => `${puesto}.local@metalwork.test`
const PUESTOS = ['rrhh', 'contabilidad', 'administracion', 'gerencia', 'ventas', 'tesoreria', 'requerimientos', 'sup.mtz']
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
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const soles = (n) => `S/ ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const pct = (n) => `${Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
async function hasta(leer, cumple, ms = 20000) {
  const fin = Date.now() + ms
  let v = await leer()
  while (!cumple(v) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 250))
    v = await leer()
  }
  return v
}

const ids = Object.fromEntries((await consulta('select correo, id from public.usuarios where correo = any($1)', [PUESTOS.map(cuenta)])).map((f) => [f.correo, f.id]))
for (const p of PUESTOS) if (!ids[cuenta(p)]) throw new Error(`Falta la cuenta ${cuenta(p)}: rehaz la base con preparar.sh.`)

/** Lo que hace un puesto por SQL va con su sesión y su RLS, como desde la pantalla. */
async function como(puesto, sql, valores = []) {
  const sub = ids[cuenta(puesto)]
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [sub],
    )
    await base.query('set local role authenticated')
    const { rows } = await base.query(sql, valores)
    await base.query('commit')
    return rows
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ---------------------------------------------------------------- siembra
const sello = Date.now().toString().slice(-6)
const rucLibre = async (tabla) =>
  (
    await uno(
      `select n::text as ruc from generate_series(20990200000::bigint + floor(random() * 90000)::bigint, 20990399999::bigint) n
        where public.ruc_es_valido(n::text) and not exists (select 1 from public.${tabla} c where c.numero_documento = n::text) limit 1`,
    )
  ).ruc
const PROVEEDOR = `COMERCIAL DE PRUEBA DEL AREA ${sello} S.A.C.`
const { id: proveedor } = await uno(
  `insert into public.proveedores (numero_documento, razon_social, direccion, telefono, de_administracion) values ($1, $2, 'Jr. de prueba 645, Trujillo', '999 645 645', true) returning id`,
  [await rucLibre('proveedores'), PROVEEDOR],
)
const MATERIAL = `Extintor de prueba ${sello}`
const { id: material } = await uno(
  `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, de_oficina)
   values ($1, $2, (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
           (select id from public.unidades_medida where codigo = 'UND'), true) returning id`,
  [`EXT-${sello}`, MATERIAL],
)

// Una unidad vendida en 11 800 con IGV (10 000 sin él), con 4 000 de costo: 60 % de margen.
const CODIGO = `ARE_A_${sello}`
const { id: cliente } = await uno(
  `insert into public.clientes (tipo_documento, numero_documento, razon_social, direccion_fiscal) values ('RUC', $1, $2, 'Av. de Prueba 645') returning id`,
  [await rucLibre('clientes'), `TRANSPORTES DEL AREA ${sello} S.A.C.`],
)
const { id: unidad } = await uno(
  `insert into public.unidades (cliente_id, placa, marca, modelo, tipo_vehiculo, codigo_interno) values ($1, $2, 'VOLVO', 'FMX', 'VOLQUETE', $3) returning id`,
  [cliente, `A${sello.slice(0, 2)}-${sello.slice(3)}`, CODIGO],
)
const carroceria = (await uno('select id from public.tipos_carroceria where activo order by orden_secuencia limit 1')).id
const cot = (await uno('select gen_random_uuid() as id')).id
const numeroCot = (
  await uno(
    `select n || '-' || to_char((now() at time zone 'America/Lima')::date, 'YYYY') as numero from generate_series(3900, 8999) n
      where not exists (select 1 from public.cotizaciones_pdf c where c.numero = n || '-' || to_char((now() at time zone 'America/Lima')::date, 'YYYY')) order by n limit 1`,
  )
).numero
{
  const contenido = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')
  const ruta = `cot/${cot}/${numeroCot}.pdf`
  const destino = join(ALMACEN, 'cotizaciones-pdf', ruta)
  mkdirSync(dirname(destino), { recursive: true })
  writeFileSync(destino, contenido)
  await consulta(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('cotizaciones-pdf', $1, $2::uuid, $2::text, jsonb_build_object('mimetype', 'application/pdf', 'size', $3::bigint))`,
    [ruta, ids[cuenta('ventas')], contenido.length],
  )
  await consulta(
    `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, monto_venta, moneda)
     values ($1, $2, $3, $4, $5, $6, 'application/pdf', $7, $8, 11800, 'PEN')`,
    [cot, numeroCot, cliente, carroceria, `${numeroCot}.pdf`, ruta, contenido.length, ids[cuenta('ventas')]],
  )
}
const orden = await uno(
  `insert into public.ordenes_trabajo (sede_id, tipo_trabajo, descripcion, cliente_id, unidad_id, cotizacion_pdf_id, fecha_entrega_comprometida)
   values ((select id from public.sedes order by nombre limit 1), 'FABRICACION', 'Volquete de prueba de la compra de un área', $1, $2, $3, (now() at time zone 'America/Lima')::date + 20)
   returning id, numero`,
  [cliente, unidad, cot],
)
await como('gerencia', `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [cot])
await como('ventas', 'select public.confirmar_igv_cotizacion($1, true)', [cot])
await como('gerencia', `update public.ordenes_trabajo set estado = 'APROBADA' where id = $1 and estado = 'BORRADOR'`, [orden.id])
const { id: caja } = await uno(
  `insert into public.cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
   values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 500000, (now() at time zone 'America/Lima')::date - 30, $2) returning id`,
  [`Caja del área ${sello}`, ids[cuenta('tesoreria')]],
)
await como(
  'tesoreria',
  `select public.registrar_movimiento_caja(gen_random_uuid(), $1, (now() at time zone 'America/Lima')::date - 1, 'EGRESO', 4000, 'Pago de prueba de la unidad', $2, null, null)`,
  [caja, CODIGO],
)

/** La OC de un área, con la función que llama su pantalla. */
async function emitir(puesto, codigo, cantidad, precio, conFactura, motivo) {
  const [{ id }] = await como(
    puesto,
    `select public.emitir_compra_del_area(gen_random_uuid(), $1, $2, $3, $4::jsonb, null, 'CONTADO', 0, 'PEN', $5, $6) as id`,
    [proveedor, `COT-${puesto}-${codigo}-${cantidad}`, motivo, JSON.stringify([{ material_id: material, cantidad, precio }]), conFactura, codigo],
  )
  return (await uno('select id, numero from public.ordenes_compra_materiales where id = $1', [id]))
}
const aprobar = (oc) => como('gerencia', 'select public.aprobar_compra($1)', [oc.id])
const costoDe = async (codigo) =>
  uno(
    `select costo_pen::float as costo, margen_pct::float as margen, costo_cerrado_pen::float as cerrado, margen_cerrado_pct::float as margen_cerrado
       from public.codigos_internos_costo_calculado($1)`,
    [codigo],
  )

// Otra unidad, para la OC que cambia de código mientras Gerencia la mira; y una de oficina, que se lee como siempre.
const OTRO = `ARE_B_${sello}`
const DEVUELTO = `ARE_C_${sello}`
const cambiada = await emitir('administracion', CODIGO, 2, 30, false, 'Gavetas para la unidad')
const deOficina = await emitir('contabilidad', 'OFICINA', 1, 40, false, `Sellos de la oficina (${sello})`)

// --------------------------------------------------------------- navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const MONITOR = { width: 1440, height: 900 }
const TELEFONO = { width: 390, height: 844 }
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
async function entrar(puesto, viewport = MONITOR) {
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${puesto}: ${m.text().slice(0, 300)}`)
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', cuenta(puesto))
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${cuenta(puesto)}`)
  await pagina.waitForLoadState('networkidle')
  return { pagina, contexto }
}
const ir = (pagina, url) => pagina.goto(`${BASE}${url}`, { waitUntil: 'networkidle' })
const texto = async (l) => limpio(await l.first().innerText({ timeout: 5000 }).catch(() => ''))
const dato = (l, nombre) => l.first().getAttribute(nombre, { timeout: 5000 }).catch(() => null)
const captura = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: true, animations: 'disabled' })
const lista = (codigo, mas = {}) => `/codigos-internos?${new URLSearchParams({ q: codigo, ...mas })}`
const detalle = (codigo, vista) => `/codigos-internos/detalle?${new URLSearchParams({ codigo, ...(vista ? { vista } : {}) })}`
async function elegir(pagina, disparador, que) {
  await disparador.click()
  const buscar = pagina.locator('input[type="search"]:focus')
  await buscar.waitFor({ timeout: 10000 })
  await buscar.fill(que)
  await pagina.locator('[role="option"]', { hasText: que }).first().click()
}

const deSiembra = await costoDe(CODIGO)
comprobar(deSiembra.costo === 4000 && deSiembra.margen === 60, `la siembra: ${soles(deSiembra.costo)} de costo y ${pct(deSiembra.margen)} de margen`)

const MOTIVO_RRHH = `Extintores para la unidad (${sello})`
let deRrhh = null
let paraLaOtra = null
try {
  // ---------------------------------------------------------------- 1. RR. HH. la emite para la unidad
  {
    const { pagina, contexto } = await entrar('rrhh')
    await ir(pagina, '/compras/mi-area')
    await pagina.getByRole('button', { name: /Nueva OC de tu área/ }).click()
    const v = pagina.locator(VENTANA)
    await v.waitFor()
    await elegir(pagina, v.locator('#ocd-proveedor'), PROVEEDOR)
    await v.locator('#ocd-motivo').fill(MOTIVO_RRHH)
    await v.locator('#ocd-codigo').fill(CODIGO)
    await v.locator('#ocd-codigo').press('Tab')
    await elegir(pagina, v.locator('[id^="ocd-mat-"]').first(), MATERIAL)
    await v.locator('[id^="ocd-cant-"]').first().fill('10')
    await v.locator('[id^="ocd-precio-"]').first().fill('100')
    await v.locator('#ocd-comprobante').selectOption('false')
    await v.getByRole('button', { name: 'Emitir orden de compra' }).click()
    deRrhh = await hasta(
      () => uno(`select o.id, o.numero, o.aprobacion, o.codigo_interno, o.con_factura, a.codigo as area
                   from public.ordenes_compra_materiales o left join public.areas a on a.id = o.area_id where o.motivo = $1`, [MOTIVO_RRHH]),
      Boolean,
    )
    comprobar(deRrhh?.area === 'RRH' && deRrhh?.codigo_interno === CODIGO && deRrhh?.aprobacion === 'POR_APROBAR' && deRrhh?.con_factura === false,
      `RR. HH. emite su OC con boleta para la unidad: ${JSON.stringify(deRrhh)}`)
    await contexto.close()
  }
  if (!deRrhh) throw new Error('Sin la OC de RR. HH. no se puede seguir.')

  // ---------------------------------------------------------------- 1 y 2. Gerencia, antes y después de aprobarla
  {
    const { pagina, contexto } = await entrar('gerencia')
    const fila = pagina.locator(`[data-codigo="${CODIGO}"]`)
    await ir(pagina, lista(CODIGO))
    const antes = await texto(fila)
    comprobar(antes.includes(`Margen a hoy ${pct(60)}`) && !antes.includes('con lo que compró un área') && antes.includes(`Compras ${soles(1060)} sin IGV, aparte`),
      `por aprobar, no suma: el margen sigue en 60 % («${antes.slice(0, 260)}»)`)
    await ir(pagina, detalle(CODIGO))
    comprobar(antes.includes('2 OC de áreas por aprobar'), 'la lista la cuenta entre lo que falta')
    comprobar((await texto(pagina.locator('main'))).includes(`en 2 OC. 2 de las áreas (${soles(1060)}) esperan a Gerencia: suman cuando las apruebe.`), 'y el detalle dice desde cuándo sumará')
    await ir(pagina, detalle(CODIGO, 'costeo'))
    comprobar((await pagina.locator('[data-gastos-y-caja] [data-gasto="COMPRAS_AREA"]').count()) === 0 && (await pagina.locator('[data-ya-en-el-costo]').count()) === 0,
      'en «Costeo» está en la lista de compras, sin sumar')

    await ir(pagina, '/compras/aprobacion')
    const tarjeta = pagina.locator(`[id="OC-${deRrhh.id}"]`)
    const loQueLee = await texto(tarjeta)
    comprobar(loQueLee.includes(`${CODIGO} · Oficina de Recursos Humanos: la recibe el área`) && loQueLee.includes('Al aprobarla suma al costo de este código.'),
      `antes de aprobar, Gerencia lee a qué unidad se carga: «${loQueLee.slice(0, 420)}»`)
    comprobar((await texto(pagina.locator(`[id="OC-${cambiada.id}"]`))).includes(`${CODIGO} · Oficina de Administración: la recibe el área`), 'y la de Administración, también para esa unidad')
    comprobar((await pagina.locator(`[id="OC-${deOficina.id}"] [data-suma-al-aprobarla]`).count()) === 0 && (await texto(pagina.locator(`[id="OC-${deOficina.id}"]`))).includes('Oficina de Contabilidad: la recibe el área'),
      'la de oficina se lee como siempre')
    await tarjeta.screenshot({ path: join(CAPTURAS, 'aprobacion-tarjeta-1440.png'), animations: 'disabled' })

    // Administración le cambia el código a la suya mientras Gerencia la tiene a la vista.
    await como('administracion', `select public.corregir_orden_compra(gen_random_uuid(), $1, 'Era para la otra unidad', null, null, $2::jsonb)`,
      [cambiada.id, JSON.stringify({ codigo_interno: OTRO, lineas: [] })])
    const suTarjeta = pagina.locator(`[id="OC-${cambiada.id}"]`)
    await suTarjeta.getByRole('button', { name: 'Aprobar', exact: true }).click()
    const dijo = await hasta(() => texto(pagina.locator('main')), (t) => t.includes('el código interno pasó de'))
    comprobar(dijo.includes(`el código interno pasó de ${CODIGO} a ${OTRO}`) && (await uno('select aprobacion from public.ordenes_compra_materiales where id = $1', [cambiada.id])).aprobacion === 'POR_APROBAR',
      'si su código cambió mientras la miraba, no se aprueba y dice de cuál a cuál pasó')
    await ir(pagina, '/compras/aprobacion')
    comprobar((await texto(suTarjeta)).includes(`${OTRO} · Oficina de Administración: la recibe el área`), 'vuelta a abrir, dice el de ahora')

    await tarjeta.getByRole('button', { name: 'Aprobar', exact: true }).click()
    const estado = await hasta(() => uno('select aprobacion from public.ordenes_compra_materiales where id = $1', [deRrhh.id]), (f) => f?.aprobacion === 'APROBADA')
    comprobar(estado.aprobacion === 'APROBADA', 'Gerencia la aprueba con su botón')

    await ir(pagina, lista(CODIGO))
    const despues = await texto(fila)
    comprobar(despues.includes(`Margen a hoy ${pct(50)}`), `aprobada, el margen baja a 50 % («${despues.slice(0, 200)}»)`)
    const parte = await texto(fila.locator('[data-costo-parte="gastos"]'))
    comprobar(parte.includes(soles(5000)) && parte.includes('con lo que compró un área'), `«Gastos y caja» la lleva: «${parte}»`)
    comprobar(despues.includes(`Compras ${soles(1000)} sin IGV, ya en el costo`), 'y la línea de compras dice que ya está en el costo')
    await captura(pagina, 'lista-1440')
  }

  // ---------------------------------------------------------------- 2. Con factura, sin IGV; la rechazada, nada
  const deConta = await emitir('contabilidad', CODIGO, 5, 200, true, 'Rótulos para la unidad')
  await aprobar(deConta)
  comprobar((await costoDe(CODIGO)).costo === 6000, 'la de Contabilidad, con factura, suma sus S/ 1,000.00 sin IGV')
  const rechazada = await emitir('contabilidad', CODIGO, 7, 100, false, 'Una que no hacía falta')
  await como('gerencia', 'select public.rechazar_compra($1, $2)', [rechazada.id, 'No hace falta para esta unidad'])
  comprobar((await costoDe(CODIGO)).costo === 6000, 'la rechazada no suma')
  const deAdmin = await emitir('administracion', CODIGO, 5, 100, false, 'Botiquín para la unidad')
  await aprobar(deAdmin)
  const conLasTres = await costoDe(CODIGO)
  comprobar(conLasTres.costo === 6500 && conLasTres.margen === 35, `con las tres: ${soles(conLasTres.costo)} y ${pct(conLasTres.margen)}`)
  {
    const { pagina, contexto } = await entrar('gerencia')
    const espera = await emitir('administracion', CODIGO, 1, 70, false, 'Una que Gerencia todavía no mira')
    await ir(pagina, detalle(CODIGO))
    comprobar(Number(await dato(pagina.locator('main [data-costo]'), 'data-costo')) === 6500, 'el detalle dice S/ 6,500.00 de costo')
    const arriba = await texto(pagina.locator('main'))
    comprobar(arriba.includes(`${soles(2500)} en 3 compras de las áreas`), 'y en «Gastos y caja», S/ 2,500.00 en 3 compras de las áreas')
    comprobar(
      arriba.includes(`Las 3 que compraron las áreas (${soles(2500)}) ya están en el costo, en «Gastos y caja». 1 de un área (${soles(70)}) espera a Gerencia: suma cuando la apruebe.`),
      'la línea de las compras dice cuáles ya suman y cuál espera')
    await pagina.locator('#cierre-del-costeo').getByRole('button', { name: 'Cerrar el costeo' }).click()
    const alCerrar = await texto(pagina.locator(VENTANA))
    comprobar(alCerrar.includes(`No incluye 1 OC de un área que espera a Gerencia (${soles(70)}).`), `y al cerrar el costeo se avisa lo que no entra: «${alCerrar.slice(0, 260)}»`)
    await pagina.locator(VENTANA).screenshot({ path: join(CAPTURAS, 'cerrar-con-una-por-aprobar-1440.png'), animations: 'disabled' })
    await ir(pagina, lista(CODIGO))
    comprobar((await texto(pagina.locator(`[data-codigo="${CODIGO}"]`))).includes(`Compras ${soles(2570)} sin IGV, ${soles(2500)} ya en el costo`), 'y la lista, cuánto de lo comprado ya está en el costo')
    await captura(pagina, 'lista-con-una-por-aprobar-1440')
    await ir(pagina, detalle(CODIGO))
    await captura(pagina, 'detalle-1440')
    await ir(pagina, detalle(CODIGO, 'costeo'))
    const lineas = await pagina.locator('[data-gastos-y-caja] [data-gasto="COMPRAS_AREA"]').allInnerTexts()
    comprobar(lineas.length === 3, `en «Costeo», una línea por cada compra (${lineas.length})`)
    comprobar(lineas.map(limpio).some((l) => l.includes('Compra de Recursos Humanos') && l.includes(deRrhh.numero) && l.includes(PROVEEDOR) && l.includes('Con boleta') && l.includes(soles(1000))),
      `Gerencia lee el proveedor y el número de la de RR. HH.: «${limpio(lineas.find((l) => l.includes('Recursos')) ?? '')}»`)
    comprobar(lineas.map(limpio).some((l) => l.includes('Compra de Contabilidad') && l.includes('Sin IGV') && l.includes(soles(1000))), 'y que la de Contabilidad va sin IGV')
    comprobar((await pagina.locator('[data-ya-en-el-costo]').count()) === 3, 'las tres dicen «Ya sumada» en la lista de compras')
    comprobar((await pagina.locator('[data-compras-de-otras-areas]').count()) === 0, 'Gerencia las ve todas: no le dice que falten')
    await captura(pagina, 'costeo-1440')
    await como('gerencia', 'select public.rechazar_compra($1, $2)', [espera.id, 'No hace falta por ahora'])
    await contexto.close()
  }

  // ---------------------------------------------------------------- 3. Administración
  {
    const { pagina, contexto } = await entrar('administracion')
    await ir(pagina, detalle(CODIGO, 'costeo'))
    comprobar(Number(await dato(pagina.locator('main [data-costo]'), 'data-costo')) === 6500, 'Administración ve el mismo costo que Gerencia')
    const lineas = (await pagina.locator('[data-gastos-y-caja] [data-gasto="COMPRAS_AREA"]').allInnerTexts()).map(limpio)
    const ajena = lineas.find((l) => l.includes('Recursos Humanos')) ?? ''
    comprobar(ajena.includes(soles(1000)) && !ajena.includes(PROVEEDOR) && !ajena.includes(deRrhh.numero) && !ajena.includes('Extintores'),
      `de lo de RR. HH., cuánto y qué área, sin proveedor, motivo ni número: «${ajena}»`)
    const suya = lineas.find((l) => l.includes('Compra de Administración')) ?? ''
    comprobar(suya.includes(PROVEEDOR) && suya.includes(deAdmin.numero), `de lo suyo, todo: «${suya}»`)
    comprobar((await texto(pagina.locator('[data-compras-de-otras-areas]'))).startsWith('2 compras las hicieron Contabilidad y Recursos Humanos: su proveedor y su número no los ve tu puesto.'), 'y la lista de compras dice cuántas hicieron otras áreas')
    await captura(pagina, 'costeo-administracion-1440')
    paraLaOtra = await emitir('rrhh', OTRO, 1, 25, false, 'Cartel para la otra unidad')
    await como('gerencia', 'select public.rechazar_compra($1, $2)', [cambiada.id, 'Se compra después'])
    await ir(pagina, detalle(OTRO, 'costeo'))
    const vacia = await texto(pagina.locator('main'))
    comprobar(vacia.includes('1 compra la hizo Recursos Humanos') && !vacia.includes('Ninguna compra con este código'), 'si todas son de otra área, no dice que no hay ninguna')
    await captura(pagina, 'costeo-solo-de-otra-area-1440')
    await ir(pagina, `/ordenes/${orden.id}/expediente`)
    comprobar((await texto(pagina.locator('#costo'))).includes(soles(6500)), 'el expediente de la OT dice el mismo costo')
    await contexto.close()
  }

  // ---------------------------------------------------------------- 4. El cierre
  await como('gerencia', `select public.cerrar_costeo_codigo($1, 'Unidad entregada (prueba del banco)')`, [CODIGO])
  const alCierre = await costoDe(CODIGO)
  comprobar(alCierre.cerrado === 6500 && alCierre.margen_cerrado === 35, `el cierre congela ${soles(alCierre.cerrado)} y ${pct(alCierre.margen_cerrado)}`)
  await como('gerencia', 'select public.anular_orden_compra($1, $2)', [deConta.id, 'El proveedor ya no la atiende'])
  const anulada = await costoDe(CODIGO)
  comprobar(anulada.costo === 5500 && anulada.cerrado === 6500, `anulada una, hoy son ${soles(anulada.costo)} y lo congelado sigue en ${soles(anulada.cerrado)}`)
  {
    const { pagina, contexto } = await entrar('gerencia')
    await ir(pagina, lista(CODIGO, { costeo: 'cerrados' }))
    const cerrada = await texto(pagina.locator(`[data-codigo="${CODIGO}"]`))
    comprobar(cerrada.includes(`Margen al cierre ${pct(35)}`) && cerrada.includes(`hoy sería ${pct(45)}`), `la lista: «${cerrada.slice(0, 260)}»`)
    const tarde = await emitir('administracion', CODIGO, 3, 30, false, 'Una que llega con el costeo cerrado')
    await ir(pagina, '/compras/aprobacion')
    const suya = pagina.locator(`[id="OC-${tarde.id}"]`)
    comprobar((await texto(suya.locator('[data-costeo-cerrado]'))) === 'Su costeo ya está cerrado: lo congelado no cambia mientras Gerencia no lo reabra.', 'con el costeo cerrado, la tarjeta lo dice antes de aprobar')
    comprobar((await pagina.locator(`[id="OC-${paraLaOtra.id}"] [data-costeo-cerrado]`).count()) === 0, 'y la de una unidad abierta, no')
    await suya.screenshot({ path: join(CAPTURAS, 'aprobacion-con-costeo-cerrado-1440.png'), animations: 'disabled' })
    await como('gerencia', 'select public.rechazar_compra($1, $2)', [tarde.id, 'Ya se entregó la unidad'])

    // La boleta que se pagó y el proveedor devolvió entera.
    const devuelta = await emitir('rrhh', DEVUELTO, 4, 100, false, 'Señales que no eran')
    await aprobar(devuelta)
    await ir(pagina, lista(DEVUELTO))
    comprobar((await texto(pagina.locator(`[data-codigo="${DEVUELTO}"]`))).includes(`Compras ${soles(400)} sin IGV, ya en el costo`), 'pagada o no, la boleta aprobada ya está en el costo')
    for (const [funcion, resto] of [
      [`public.registrar_pago_compra(gen_random_uuid(), $1, (now() at time zone 'America/Lima')::date, 400, true, 'OP-${sello}', 'B001-${sello}', $2, $3, null)`, 'pago'],
      [`public.registrar_devolucion_compra(gen_random_uuid(), $1, (now() at time zone 'America/Lima')::date, 400, 'DEV-${sello}', $2, $3, null, null)`, 'devolucion'],
    ]) {
      const ruta = `${devuelta.id}/${(await uno('select gen_random_uuid() as id')).id}.pdf`
      await como('tesoreria', `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('pagos-compras', $1, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}')`, [ruta])
      await como('tesoreria', `select ${funcion} as ${resto}`, [devuelta.id, ruta, caja])
    }
    comprobar((await costoDe(DEVUELTO)).costo === 0, 'devuelta entera, no cuesta nada')
    await ir(pagina, lista(DEVUELTO))
    const enLaLista = await texto(pagina.locator(`[data-codigo="${DEVUELTO}"] [data-donde-van-las-compras]`))
    comprobar(enLaLista === 'devuelta al proveedor: no suma', `y la lista lo dice: «${enLaLista}»`)
    await ir(pagina, detalle(DEVUELTO))
    comprobar((await texto(pagina.locator('main'))).includes('La que compró un área se devolvió entera: no suma.'), 'el detalle, también')
    await ir(pagina, detalle(DEVUELTO, 'costeo'))
    comprobar((await texto(pagina.locator('[data-ya-en-el-costo]'))) === 'Devuelta entera: no suma', 'y en «Costeo» su fila no dice que ya está sumada')
    await captura(pagina, 'costeo-devuelta-entera-1440')
    await contexto.close()
  }

  // ---------------------------------------------------------------- 5. PLANTA y OFICINA
  const gastoDe = async () =>
    Number((await uno(`select coalesce(sum(monto) filter (where grupo = 'COMPRAS_AREA'), 0)::float as t
                         from public.gasto_operativo_lineas_calculado(date_trunc('month', (now() at time zone 'America/Lima')::date)::date, (now() at time zone 'America/Lima')::date)`)).t)
  const plantaAntes = await gastoDe()
  const paraPlanta = await emitir('rrhh', 'PLANTA', 3, 110, false, `Señalización de la planta (${sello})`)
  await aprobar(paraPlanta)
  comprobar((await gastoDe()) === plantaAntes + 330, 'la de PLANTA suma S/ 330.00 al gasto operativo del mes')
  {
    const { pagina, contexto } = await entrar('gerencia')
    await ir(pagina, '/gasto-operativo')
    const grupo = await texto(pagina.locator('[data-grupo="COMPRAS_AREA"]'))
    comprobar(grupo.includes('Compras directas del área') && grupo.includes(soles(plantaAntes + 330)), `Gasto operativo: «${grupo}»`)
    const linea = await texto(pagina.locator('[data-linea="COMPRAS_AREA"]', { hasText: paraPlanta.numero }))
    comprobar(linea.includes('Compra de Recursos Humanos') && linea.includes(soles(330)), `con su línea, en Recursos Humanos: «${linea}»`)
    await captura(pagina, 'gasto-operativo-1440')

    const paraOficina = await emitir('rrhh', 'OFICINA', 2, 90, false, `Archivadores (${sello})`)
    await aprobar(paraOficina)
    await ir(pagina, '/resultados')
    const total = await texto(pagina.locator('[data-total-metal-work]'))
    comprobar(total.includes('Compras directas de las áreas'), 'Resultados: lo de OFICINA sale en «Compras directas de las áreas»')
    await captura(pagina, 'resultados-1440')

    const paraTodos = await emitir('rrhh', 'TODOS LOS ACTIVOS', 1, 45, false, `Botiquines (${sello})`)
    await aprobar(paraTodos)
    await ir(pagina, lista('TODOS LOS ACTIVOS'))
    const todos = await texto(pagina.locator('[data-codigo="TODOS LOS ACTIVOS"] [data-donde-van-las-compras]'))
    comprobar(todos.endsWith('se restan en Resultados, no se reparten'), `y la de TODOS LOS ACTIVOS no se da por repartida: «${todos}»`)
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('sup.mtz')
    await ir(pagina, '/gasto-operativo')
    const todo = await texto(pagina.locator('main'))
    comprobar(todo.length > 0 && !todo.includes(paraPlanta.numero) && !todo.includes('Compra de Recursos Humanos'), 'el supervisor de Maestranza no ve la compra de Recursos Humanos')
    await contexto.close()
  }

  // ---------------------------------------------------------------- 6. Requerimientos
  {
    const { pagina, contexto } = await entrar('requerimientos')
    await ir(pagina, `/requerimientos/gasto-por-codigo/detalle?${new URLSearchParams({ codigo: CODIGO })}`)
    const todo = await texto(pagina.locator('main'))
    comprobar(todo.includes(CODIGO) && !todo.includes('Compra de Recursos Humanos') && !todo.includes(deRrhh.numero), 'Requerimientos no recibe las compras de otras áreas')
    await ir(pagina, `/requerimientos/gasto-por-codigo/detalle?${new URLSearchParams({ codigo: DEVUELTO })}`)
    comprobar((await texto(pagina.locator('main'))).includes('Ninguna salida del almacén, orden de compra de Logística ni requerimiento lo lleva.'), 'y de un código que solo tiene esa compra, no lee que nadie compró para él')
    await contexto.close()
  }

  // ---------------------------------------------------------------- 7. En el teléfono
  {
    const { pagina, contexto } = await entrar('gerencia', TELEFONO)
    for (const [url, nombre] of [
      [lista(CODIGO, { costeo: 'cerrados' }), 'lista'],
      [detalle(CODIGO), 'detalle'],
      [detalle(CODIGO, 'costeo'), 'costeo'],
      ['/gasto-operativo', 'gasto-operativo'],
      ['/resultados', 'resultados'],
      ['/compras/aprobacion', 'aprobacion'],
    ]) {
      await ir(pagina, url)
      const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      comprobar(sobra <= 0, `a 390 px, ${nombre} no se sale de costado (${sobra})`)
      await captura(pagina, `${nombre}-390`)
    }
    const suya = pagina.locator(`[id="OC-${paraLaOtra.id}"]`)
    comprobar((await texto(suya)).includes(`${OTRO} · Oficina de Recursos Humanos: la recibe el área`) && (await suya.locator('[data-suma-al-aprobarla]').isVisible()), 'en el teléfono, la tarjeta por aprobar también dice a qué unidad se carga')
    await suya.screenshot({ path: join(CAPTURAS, 'aprobacion-tarjeta-390.png'), animations: 'disabled' })
    await contexto.close()
  }
} finally {
  await navegador.close()
  await base.end()
}
comprobar(errores.length === 0, `sin errores en la consola (${errores.slice(0, 3).join(' | ') || 'ninguno'})`)
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
