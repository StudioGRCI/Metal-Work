/**
 * El margen congelado, lo que cuesta aparte y lo que no llega a ninguna OT
 * (supervisión del 23/12/2026, punto 02: codi2, nuevo-1, estr8 y nuevo-0), con
 * clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Gerencia ve «Margen a hoy» en la lista y en el detalle del código, y
 *      cierra el costeo con su botón: pasa a «Margen al cierre», el mismo número.
 *   2. Tesorería registra después otro egreso con el código. La lista, el
 *      detalle, el expediente, la ficha de la unidad y el Dashboard siguen
 *      diciendo el margen congelado, y aparte cuánto sería hoy.
 *   3. Un código cerrado sin margen (sin cotización) al que después se le pone
 *      precio dice «Se cerró sin margen», no el de hoy; y el que tampoco tiene
 *      margen hoy, también lo dice.
 *   4. Administración, en la ficha de la unidad: el costo del código sin las
 *      garantías, lo que costaron la garantía y el mantenimiento aparte, y cada
 *      uno en su fila. En el Dashboard, la OT de garantía con su costo y no con
 *      el de la fabricación de su unidad. Quien ve el costo y no el precio
 *      (Supervisión General) ve lo mismo sin ningún margen.
 *   5. Gerencia filtra «Sin unidad registrada»: están los códigos que ninguna
 *      unidad ni OT lleva, los mismos que cuenta la base, con qué hacer; el que
 *      solo quedó en un requerimiento anulado ya no espera a nadie y no sale.
 *   6. Contabilidad, en Facturación: la corrección por revisar dice «En
 *      corrección» y, rechazada, «Corrección rechazada»; el total no se mueve.
 *      En el detalle del código, Gerencia lee quién la tiene.
 *   7. Gerencia fija a mano el presupuesto de un código sin costo: el aviso dice
 *      cuándo se va a ver, y no que ya se ve. Con costo y sin cotización, al
 *      devolverlo dice que falta la cotización, no el costo.
 *   8. Administración tiene abierto el expediente de antes del cierre: guardar
 *      otro presupuesto o devolverlo a la cotización se rechaza, con el porqué y
 *      quién reabre, y la base no cambia (migración 20270121100000).
 *   9. Con una corrección abierta, el recorrido del código dice a quién espera
 *      la factura; con dos cotizaciones, cuál es la que espera.
 *  10. «Historia en el taller» dice la entrega en cualquier ancho, sin salirse.
 *
 * Todo lo de la corrida lleva su sello; nada numerado se borra después.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_ARCHIVOS (el mismo del servidor del banco).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ALMACEN = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
const CUENTAS = {
  gerencia: 'gerencia.local@metalwork.test',
  administracion: 'administracion.local@metalwork.test',
  contabilidad: 'contabilidad.local@metalwork.test',
  tesoreria: 'tesoreria.local@metalwork.test',
  ventas: 'ventas.local@metalwork.test',
  requerimientos: 'requerimientos.local@metalwork.test',
  general: 'general.margen@banco.test',
  costos: 'costos.margen@banco.test',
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
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const soles = (n) => `S/ ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const pct = (n) => `${Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`

/** Lo que hace un puesto por SQL va con su sesión y su RLS, como desde la pantalla. */
async function como(usuario, sql, valores = []) {
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [usuario],
    )
    await base.query('set local role authenticated')
    const r = await base.query(sql, valores)
    await base.query('commit')
    return r
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
const idDe = async (correo) => {
  const fila = await uno('select id from public.usuarios where correo = $1', [correo])
  if (!fila) throw new Error(`Falta la cuenta ${correo}: rehaz la base con preparar.sh.`)
  return fila.id
}

// ---------------------------------------------------------------- siembra
const sello = Date.now().toString().slice(-6)
// Los dos puestos que ven costos sin ver el precio de venta: la demostración no trae una cuenta de cada uno con esta clave.
for (const [correo, rol, area] of [
  [CUENTAS.general, 'SUPERVISOR_GENERAL', 'PRD'],
  [CUENTAS.costos, 'COSTOS_MATERIALES', 'ADM'],
]) {
  if (!(await uno('select 1 from public.usuarios where correo = $1', [correo]))) {
    const { id } = await uno(`insert into auth.users (id, email) values (gen_random_uuid(), $1) returning id`, [correo])
    await consulta(
      `insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
       select $1, $2, 'Banco margen', $3, r.id, (select id from public.areas where codigo = $4)
         from public.roles r where r.codigo = $2`,
      [id, rol, correo, area],
    )
  }
  await consulta(`update auth.users set encrypted_password = crypt($2, gen_salt('bf')) where email = $1`, [correo, CLAVE])
}

const gerencia = await idDe(CUENTAS.gerencia)
const administracion = await idDe(CUENTAS.administracion)
const tesoreria = await idDe(CUENTAS.tesoreria)
const ventas = await idDe(CUENTAS.ventas)
const requerimientos = await idDe(CUENTAS.requerimientos)
const anio = (await uno(`select to_char((now() at time zone 'America/Lima')::date, 'YYYY') as a`)).a
const { ruc } = await uno(
  `select n::text as ruc from generate_series(20990150000::bigint, 20990199999::bigint) n
    where public.ruc_es_valido(n::text) and not exists (select 1 from public.clientes c where c.numero_documento = n::text) limit 1`,
)
const CLIENTE = `TRANSPORTES DEL MARGEN ${sello} S.A.C.`
const cliente = (
  await uno(`insert into public.clientes (tipo_documento, numero_documento, razon_social, direccion_fiscal) values ('RUC', $1, $2, 'Av. de Prueba 345') returning id`, [ruc, CLIENTE])
).id
const carroceria = (await uno(`select id from public.tipos_carroceria where activo order by orden_secuencia limit 1`)).id
const sede = (await uno(`select id from public.sedes order by nombre limit 1`)).id

/** Una cotización de Ventas en soles, con su archivo en el almacenamiento del banco. */
async function cotizacion(monto) {
  const { id } = await uno('select gen_random_uuid() as id')
  const { numero } = await uno(
    `select n || '-' || $1 as numero from generate_series(3900, 8999) n
      where not exists (select 1 from public.cotizaciones_pdf c where c.numero = n || '-' || $1) order by n limit 1`,
    [anio],
  )
  const subir = async (ruta) => {
    const contenido = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')
    const destino = join(ALMACEN, 'cotizaciones-pdf', ruta)
    mkdirSync(dirname(destino), { recursive: true })
    writeFileSync(destino, contenido)
    await consulta(
      `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
       values ('cotizaciones-pdf', $1, $2::uuid, $2::text, jsonb_build_object('mimetype', 'application/pdf', 'size', $3::bigint))`,
      [ruta, ventas, contenido.length],
    )
    return contenido.length
  }
  const ruta = `cot/${id}/${numero}.pdf`
  const tamano = await subir(ruta)
  await consulta(
    `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, monto_venta, moneda)
     values ($1, $2, $3, $4, $5, $6, 'application/pdf', $7, $8, $9, 'PEN')`,
    [id, numero, cliente, carroceria, `${numero}.pdf`, ruta, tamano, ventas, monto],
  )
  return { id, numero, subir }
}
const unidad = async (codigo, placa) =>
  (
    await uno(
      `insert into public.unidades (cliente_id, placa, marca, modelo, tipo_vehiculo, codigo_interno) values ($1, $2, 'VOLVO', 'FMX', 'VOLQUETE', $3) returning id`,
      [cliente, placa, codigo],
    )
  ).id
// Con la entrega comprometida antes que la de cualquier otra: el Dashboard muestra las ocho que primero tienen que salir.
const { primera } = await uno(`select least(min(fecha_entrega_comprometida), (now() at time zone 'America/Lima')::date)::text as primera from public.ordenes_trabajo`)
const orden = async (unidadId, tipo, descripcion, dias, cot = null) =>
  uno(
    `insert into public.ordenes_trabajo (sede_id, tipo_trabajo, descripcion, cliente_id, unidad_id, cotizacion_pdf_id, fecha_entrega_comprometida)
     values ($1, $2, $3, $4, $5, $6, $7::date - $8::int) returning id, numero`,
    [sede, tipo, descripcion, cliente, unidadId, cot, primera, dias],
  )
const abrirEnElTaller = (id) => como(gerencia, `update public.ordenes_trabajo set estado = 'APROBADA' where id = $1 and estado = 'BORRADOR'`, [id])
const caja = (
  await uno(
    `insert into public.cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
     values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 500000, (now() at time zone 'America/Lima')::date - 30, $2) returning id`,
    [`Caja del margen ${sello}`, tesoreria],
  )
).id
const egreso = (codigo, monto, que) =>
  como(
    tesoreria,
    `select public.registrar_movimiento_caja(gen_random_uuid(), $1, (now() at time zone 'America/Lima')::date - 1, 'EGRESO', $2, $3, $4, null, null)`,
    [caja, monto, que, codigo],
  )
/** Un gasto que Administración ya aprobó en esa OT: entra al costo del código con que se costea. */
const gastoDeLaOt = (ot, monto, que) =>
  consulta(
    `insert into public.ot_gastos_areas (id, orden_id, area_id, tipo, descripcion, fecha, monto, moneda, comprobante_ruta, comprobante_nombre,
                                         estado, registrado_por, revisado_por, revisado_en)
     select g.id, $1::uuid, (select id from public.areas where codigo = 'ADM'), 'TRAMITE', $4, (now() at time zone 'America/Lima')::date, $2, 'PEN',
            'ot/' || $1::text || '/gastos/' || g.id || '.pdf', 'banco.pdf', 'APROBADO', $3::uuid, $3::uuid, now()
       from (select gen_random_uuid() as id) g`,
    [ot, monto, administracion, que],
  )

// La unidad vendida en 118 000 con IGV (100 000 sin él), con 60 000 de costo, y sus dos OT aparte.
const CODIGO = `MGN_A_${sello}`
const cot = await cotizacion(118000)
const unidadA = await unidad(CODIGO, `M${sello.slice(0, 2)}-${sello.slice(3)}`)
const fabricacion = await orden(unidadA, 'FABRICACION', 'Volquete de prueba del margen', 1, cot.id)
await como(gerencia, `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [cot.id])
await como(ventas, `select public.confirmar_igv_cotizacion($1, true)`, [cot.id])
const garantia = await orden(unidadA, 'GARANTIA', 'Garantía: fuga en el pistón', 2)
const mantenimiento = await orden(unidadA, 'MANTENIMIENTO', 'Mantenimiento de frenos', 3)
for (const o of [fabricacion, garantia, mantenimiento]) await abrirEnElTaller(o.id)
await egreso(CODIGO, 60000, 'Pago de prueba de la unidad')
await gastoDeLaOt(garantia.id, 2000, 'Repuesto de la garantía (prueba)')
await gastoDeLaOt(mantenimiento.id, 350, 'Trámite del mantenimiento (prueba)')

// Otra unidad que se cierra con su cotización todavía sin aprobar: recién después tiene precio.
const SIN_MARGEN = `MGN_B_${sello}`
const unidadB = await unidad(SIN_MARGEN, `N${sello.slice(0, 2)}-${sello.slice(3)}`)
const cotB = await cotizacion(11800)
const otB = await orden(unidadB, 'FABRICACION', 'Unidad con la cotización por aprobar', 1, cotB.id)
await abrirEnElTaller(otB.id)
await egreso(SIN_MARGEN, 5000, 'Pago de prueba de la segunda unidad')
await como(gerencia, `select public.cerrar_costeo_codigo($1, 'Entregada con la cotización por aprobar (prueba del banco)')`, [SIN_MARGEN])
await como(gerencia, `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [cotB.id])
await como(ventas, `select public.confirmar_igv_cotizacion($1, true)`, [cotB.id])

// Una unidad sin nada costeado, para el presupuesto fijado a mano.
const SIN_COSTO = `MGN_C_${sello}`
const otC = await orden(await unidad(SIN_COSTO, `P${sello.slice(0, 2)}-${sello.slice(3)}`), 'FABRICACION', 'Unidad sin costo todavía', 1)
await abrirEnElTaller(otC.id)

// Un código que nadie registró como unidad.
const SUELTO = `MGN_SIN_UNIDAD_${sello}`
await egreso(SUELTO, 75, 'Pago de prueba con un código sin unidad')

// Uno mal escrito en un requerimiento que ya se anuló: no queda nada por arreglar.
const ANULADO = `MGN_ANULADO_${sello}`
{
  const { id } = await uno('select gen_random_uuid() as id')
  const { area } = await uno(`select id as area from public.areas where codigo = 'MTZ'`)
  const material = await uno(`select id from public.materiales where activo order by codigo limit 1`)
  await como(requerimientos, `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Prueba del código mal escrito en el banco', null, $4::jsonb)`, [
    id,
    area,
    ANULADO,
    JSON.stringify([{ material_id: material.id, cantidad: 1 }]),
  ])
  await como(requerimientos, `select public.anular_requerimiento($1, 'El código estaba mal escrito (prueba del banco)')`, [id])
}

// Una unidad con costo y sin ninguna cotización: su presupuesto solo existe fijado a mano, y se cierra sin margen.
const SIN_COTIZACION = `MGN_D_${sello}`
const otD = await orden(await unidad(SIN_COTIZACION, `Q${sello.slice(0, 2)}-${sello.slice(3)}`), 'FABRICACION', 'Unidad con costo y sin cotización', 1)
await abrirEnElTaller(otD.id)
await egreso(SIN_COTIZACION, 4000, 'Pago de prueba de la unidad sin cotización')

// Otra con su presupuesto fijado a mano, para el expediente que se quedó abierto desde antes del cierre.
const ABIERTA_DE_ANTES = `MGN_E_${sello}`
const otE = await orden(await unidad(ABIERTA_DE_ANTES, `R${sello.slice(0, 2)}-${sello.slice(3)}`), 'FABRICACION', 'Unidad con el expediente abierto de antes', 1)
await abrirEnElTaller(otE.id)
await egreso(ABIERTA_DE_ANTES, 3000, 'Pago de prueba de la unidad del expediente abierto')

// Cuatro códigos con dos cotizaciones aprobadas cada uno: la de la fabricación y la de una reparación, la que el
// recorrido pone en su primer paso por ser la última. Una de las dos se corrige después, con la otra facturada o no.
const conDosCotizaciones = async (codigo, placa) => {
  const u = await unidad(codigo, placa)
  const primera = await cotizacion(23600)
  const fabrica = await orden(u, 'FABRICACION', 'Unidad con dos cotizaciones', 1, primera.id)
  const segunda = await cotizacion(5900)
  const repara = await orden(u, 'REPARACION', 'Reparación de la misma unidad', 1, segunda.id)
  for (const c of [primera, segunda]) {
    await como(gerencia, `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [c.id])
    await como(ventas, `select public.confirmar_igv_cotizacion($1, true)`, [c.id])
  }
  for (const o of [fabrica, repara]) await abrirEnElTaller(o.id)
  return { codigo, primera, segunda }
}
const F = await conDosCotizaciones(`MGN_F_${sello}`, `S${sello.slice(0, 2)}-${sello.slice(3)}`)
const G = await conDosCotizaciones(`MGN_G_${sello}`, `T${sello.slice(0, 2)}-${sello.slice(3)}`)
const I = await conDosCotizaciones(`MGN_I_${sello}`, `X${sello.slice(0, 2)}-${sello.slice(3)}`)
const J = await conDosCotizaciones(`MGN_J_${sello}`, `Y${sello.slice(0, 2)}-${sello.slice(3)}`)
for (const [cotizacion, monto, serie] of [
  [F.primera, 23600, 'E001'],
  [J.segunda, 5900, 'E002'],
]) {
  const contabilidad = await idDe(CUENTAS.contabilidad)
  const { id } = await uno('select gen_random_uuid() as id')
  const ruta = `${id}/${id}.pdf`
  await consulta(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('facturas-venta', $1, $2::uuid, $2::text, '{"mimetype": "application/pdf", "size": 100}')`,
    [ruta, contabilidad],
  )
  await como(
    contabilidad,
    `select public.registrar_factura_venta($1, $2, $3, (now() at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date + 30, 'PEN', $5, null, $4, 'factura.pdf')`,
    [id, cotizacion.id, `${serie}-${Number(sello)}`, ruta, monto],
  )
}

// Una unidad sin código, vendida: su OT lleva el costo y el margen en la fila, la más ancha de «Historia en el taller».
const cotH = await cotizacion(118000)
const unidadH = await unidad(null, `V${sello.slice(0, 2)}-${sello.slice(3)}`)
const otH = await orden(unidadH, 'FABRICACION', 'Volquete de prueba en una unidad sin código interno', 1, cotH.id)
await como(gerencia, `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [cotH.id])
await como(ventas, `select public.confirmar_igv_cotizacion($1, true)`, [cotH.id])
await abrirEnElTaller(otH.id)
await gastoDeLaOt(otH.id, 60000, 'Gasto de prueba de la unidad sin código')

const costoDe = async (codigo) =>
  uno(
    `select costo_pen::float as costo, margen_pct::float as margen, margen_pen::float as margen_pen, margen_cerrado_pct::float as cerrado, margen_cerrado_pen::float as cerrado_pen
       from public.codigos_internos_costo_calculado($1)`,
    [codigo],
  )

// --------------------------------------------------------------- navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, url) {
  await pagina.goto(url.startsWith('http') ? url : `${BASE}${url}`, { waitUntil: 'load' })
  await quieta(pagina)
}
async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${correo}: ${m.text().slice(0, 300)}`)
  })
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  await quieta(pagina)
  return { pagina, contexto }
}
const TELEFONO = { width: 390, height: 844 }
const sobra = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const texto = async (l) => limpio(await l.first().innerText({ timeout: 5000 }).catch(() => ''))
const dato = (l, nombre) => l.first().getAttribute(nombre, { timeout: 5000 }).catch(() => null)
const detalle = (codigo, vista) => `/codigos-internos/detalle?${new URLSearchParams({ codigo, ...(vista ? { vista } : {}) })}`
const buscado = (codigo, mas = {}) => `/codigos-internos?${new URLSearchParams({ q: codigo, ...mas })}`
const captura = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: true })
/** La misma pantalla en el teléfono: que no se salga de costado, y su captura. */
async function enElTelefono(correo, paradas) {
  const { pagina, contexto } = await entrar(correo, TELEFONO)
  for (const [url, nombre] of paradas) {
    await ir(pagina, url)
    comprobar((await sobra(pagina)) <= 0, `a 390 px, ${nombre} no se sale de costado`)
    await captura(pagina, `${nombre}-390`)
  }
  await contexto.close()
}

const abierto = await costoDe(CODIGO)
comprobar(abierto.margen === 40, `la siembra deja el código con 40 % de margen (base ${abierto.margen})`)

// ------------------------------------------------- 1. Gerencia cierra el costeo
{
  const { pagina, contexto } = await entrar(CUENTAS.gerencia)
  await ir(pagina, buscado(CODIGO))
  const fila = pagina.locator(`[data-codigo="${CODIGO}"]`)
  comprobar((await texto(fila)).includes(`Margen a hoy ${pct(40)}`), 'abierto, la lista dice «Margen a hoy 40.0 %»')
  comprobar((await fila.locator('[data-margen-hoy]').count()) === 0, 'y no repite el de hoy')
  await ir(pagina, `/unidades/${unidadA}`)
  const enLaFicha = await texto(pagina.locator('section[aria-label="Costo de la unidad"]'))
  comprobar(
    enLaFicha.includes(soles(60000)) && enLaFicha.includes('sus garantías y mantenimientos van aparte') && !enLaFicha.includes('incluidas'),
    'la ficha de la unidad, abierta: lo del código, y que lo demás va aparte',
  )
  await captura(pagina, 'unidad-abierta-1440')
  await ir(pagina, detalle(CODIGO))
  comprobar(Number(await dato(pagina.locator('main [data-margen]'), 'data-margen')) === 40, 'el indicador del detalle dice 40 %')
  comprobar((await texto(pagina.locator('main'))).includes('previsto al cotizar'), 'con el costeo abierto dice lo previsto al cotizar')
  await pagina.click('[data-cerrar-costeo]')
  await pagina.fill('#cierre-observacion', 'Unidad entregada al cliente (prueba del banco)')
  await pagina.locator('[role="dialog"] button[type="submit"]').click()
  await pagina.locator('[data-cierre="cerrado"]').waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await pagina.locator('[data-cierre="cerrado"]').count()) === 1, 'Gerencia cierra el costeo con su botón')
  const recien = await texto(pagina.locator('main'))
  comprobar(recien.includes('Margen al cierre') && !recien.includes('hoy sería'), 'recién cerrado, «Margen al cierre» y nada del de hoy: es el mismo')
  await contexto.close()
}

// ------------------------------------ 2. entra un pago después, y el del cierre no se mueve
await egreso(CODIGO, 30000, 'Recibo que llegó tarde (prueba)')
const cerrado = await costoDe(CODIGO)
comprobar(cerrado.cerrado === 40 && cerrado.margen === 10, `la base: congelado ${cerrado.cerrado} %, hoy ${cerrado.margen} %`)
{
  const { pagina, contexto } = await entrar(CUENTAS.gerencia)
  await ir(pagina, buscado(CODIGO, { costeo: 'cerrados' }))
  const fila = pagina.locator(`[data-codigo="${CODIGO}"]`)
  const enLista = await texto(fila)
  comprobar(
    Number(await dato(fila.locator('[data-margen]'), 'data-margen')) === 40 && enLista.includes(`Margen al cierre ${pct(40)} · ${soles(40000)}`),
    'la lista sigue en «Margen al cierre 40.0 % · S/ 40,000.00»',
  )
  comprobar(enLista.includes(`hoy sería ${pct(10)}`), 'y aparte, «hoy sería 10.0 %»')
  await captura(pagina, 'lista-cerrado-1440')

  await ir(pagina, detalle(CODIGO))
  const margenes = await pagina.locator('main [data-margen]').evaluateAll((es) => es.map((e) => e.dataset.margen))
  comprobar(margenes.length === 1 && Number(margenes[0]) === 40, `el detalle pinta un solo margen, el congelado (${margenes.join(', ')})`)
  const enDetalle = await texto(pagina.locator('main'))
  comprobar(enDetalle.includes(`${soles(40000)} de ${soles(100000)} sin IGV`) && enDetalle.includes(`hoy sería ${pct(10)}`), 'con la venta de ese día y cuánto sería hoy')
  comprobar((await texto(pagina.locator('[data-cierre="cerrado"]'))).includes(`margen ${pct(40)}`), 'la línea del cierre dice el mismo margen que el indicador')
  comprobar(Number(await dato(pagina.locator('[data-despues-del-cierre]'), 'data-despues-del-cierre')) === 30000, 'y que el costo subió S/ 30,000.00')
  await captura(pagina, 'detalle-cerrado-1440')

  // Cerrado sin margen y con precio después: no se pinta el de hoy como si fuera el del cierre.
  const b = await costoDe(SIN_MARGEN)
  comprobar(b.cerrado === null && b.margen === 50, `la base: cerrado sin margen, hoy ${b.margen} %`)
  await ir(pagina, buscado(SIN_MARGEN, { costeo: 'cerrados' }))
  const filaB = await texto(pagina.locator(`[data-codigo="${SIN_MARGEN}"]`))
  comprobar(filaB.includes('Se cerró sin margen') && filaB.includes(`hoy sería ${pct(50)}`), 'el cerrado sin margen lo dice en la lista')
  await ir(pagina, detalle(SIN_MARGEN))
  comprobar((await dato(pagina.locator('main [data-margen]'), 'data-margen')) === 'sin-margen', 'y en el detalle, «—» y no 50 %')
  await captura(pagina, 'detalle-cerrado-sin-margen-1440')

  // ------------------------------------------------- 5. lo que ninguna unidad lleva
  await ir(pagina, '/codigos-internos?costeo=todos&ver=sin-unidad')
  const pastilla = await texto(pagina.locator('a', { hasText: 'Sin unidad registrada' }))
  const enPantalla = Number(pastilla.replace(/\D/g, ''))
  // La lista la da la base con la cuenta de Gerencia; si alguna unidad los lleva se mira aparte, en su tabla.
  // El que no cuenta ningún documento vigente ni cuesta nada solo quedó en anulados.
  const { rows: todos } = await como(
    gerencia,
    `select codigo from public.codigos_internos_costo() where costo_pen > 0 or usd_sin_cambio > 0 or egresos_caja > 0
     union select codigo from public.codigos_internos_resumen() where requerimientos + compras + salidas + reportes + vehiculos > 0 or horas > 0
     union select codigo from public.codigos_internos_servicios() where servicios + por_aprobar > 0
     union select codigo from public.codigos_internos_subcontratos() where recibos > 0
     union select codigo from public.codigos_internos_de_diseno() where planos + materiales + etapas > 0`,
  )
  const { n } = await uno(
    `select count(*)::int as n from unnest($1::text[]) c
      where c not in ('PLANTA', 'OFICINA', 'TODOS LOS ACTIVOS') and not public.es_codigo_de_ot(c)
        and not exists (select 1 from public.unidades u where public.normalizar_codigo_interno(u.codigo_interno) = c)`,
    [todos.map((t) => t.codigo)],
  )
  comprobar(enPantalla === n && enPantalla > 0, `«Sin unidad registrada» cuenta ${enPantalla} (base ${n})`)
  comprobar((await texto(pagina.locator('[data-que-hacer-sin-unidad]'))).includes('Administración le pone ese mismo código'), 'y dice qué hacer y quién')
  await ir(pagina, buscado(SUELTO, { ver: 'sin-unidad' }))
  comprobar((await pagina.locator(`[data-codigo="${SUELTO}"]`).count()) === 1, 'el código sin unidad está en el filtro')
  await ir(pagina, buscado(ANULADO, { costeo: 'todos' }))
  comprobar((await texto(pagina.locator(`[data-codigo="${ANULADO}"]`))).includes('Solo en documentos anulados'), 'el del requerimiento anulado sigue en la lista')
  await ir(pagina, buscado(ANULADO, { costeo: 'todos', ver: 'sin-unidad' }))
  comprobar((await pagina.locator('[data-codigo]').count()) === 0, 'pero no en el filtro: anularlo ya lo arregló')
  await ir(pagina, buscado(`MGN_C_${sello}`, { ver: 'sin-unidad' }))
  comprobar((await pagina.locator('[data-codigo]').count()) === 0, 'y el que tiene unidad y OT, no')
  await ir(pagina, buscado(`OT ${garantia.numero}`, { ver: 'sin-unidad' }))
  comprobar((await pagina.locator('[data-codigo]').count()) === 0, 'ni el código de una garantía («OT N»)')
  await ir(pagina, '/codigos-internos?ver=sin-unidad')
  await captura(pagina, 'sin-unidad-1440')

  // ------------------------------------------------- 7. el presupuesto de un código sin costo
  const listo = pagina.locator('#costo [role="status"]', { hasText: 'presupuesto' })
  const fijar = async (ot) => {
    await ir(pagina, `/ordenes/${ot.id}/expediente`)
    await pagina.getByText('Fijar el presupuesto a mano', { exact: true }).first().click()
    await pagina.fill('#presupuesto-monto', '80000')
    await pagina.fill('#presupuesto-motivo', 'Adicional aprobado por el cliente (prueba)')
    await pagina.getByRole('button', { name: 'Guardar el presupuesto' }).click()
    await listo.first().waitFor({ timeout: 20000 }).catch(() => {})
    return texto(listo)
  }
  const dice = await fijar(otC)
  comprobar(dice.includes('Se verá arriba con el primer costo del código') && !dice.includes('ya se ve'), `sin costo todavía, el aviso no dice que ya se ve: «${dice}»`)
  const conCosto = await fijar(otD)
  comprobar(conCosto.includes('Arriba ya se ve el presupuesto nuevo'), `con costo, sí: «${conCosto}»`)
  await pagina.getByRole('button', { name: 'Volver al de la cotización' }).click()
  const vuelto = pagina.locator('#costo [role="status"]', { hasText: 'cotización aprobada' })
  await vuelto.first().waitFor({ timeout: 20000 }).catch(() => {})
  const alVolver = await texto(vuelto)
  comprobar(alVolver.includes('Se verá arriba cuando haya una cotización aprobada'), `devuelto sin cotización, dice que falta ella y no el costo: «${alVolver}»`)

  // Cerrado sin margen y hoy tampoco lo tiene: la fila no se queda callada.
  await como(gerencia, `select public.cerrar_costeo_codigo($1, 'Entregada sin cotización (prueba del banco)')`, [SIN_COTIZACION])
  await ir(pagina, buscado(SIN_COTIZACION, { costeo: 'cerrados' }))
  const filaD = await texto(pagina.locator(`[data-codigo="${SIN_COTIZACION}"]`))
  comprobar(filaD.includes('Margen al cierre Se cerró sin margen') && !filaD.includes('hoy sería'), 'la lista dice «Se cerró sin margen» también del que hoy tampoco tiene')
  await contexto.close()
}

// ----------------------------------------- 2 y 4. Administración: expediente, unidad y Dashboard
{
  const { pagina, contexto } = await entrar(CUENTAS.administracion)
  await ir(pagina, `/ordenes/${fabricacion.id}/expediente`)
  const enExpediente = await texto(pagina.locator('main'))
  comprobar(
    enExpediente.includes(`Margen al cierre ${pct(40)} · ${soles(40000)} · hoy sería ${pct(10)} · el costo del código ${CODIGO}`),
    'el indicador del expediente dice el margen al cierre y cuánto sería hoy, junto al costo de hoy',
  )
  const tarjeta = await texto(pagina.locator('[data-costo-del-codigo]'))
  comprobar(tarjeta.includes('Margen al cierre') && tarjeta.includes(pct(40)) && tarjeta.includes(`hoy sería ${pct(10)}`), 'la tarjeta del costo, el congelado y cuánto sería hoy')
  await captura(pagina, 'expediente-cerrado-1440')

  await ir(pagina, `/unidades/${unidadA}`)
  const seccion = await texto(pagina.locator('section[aria-label="Costo de la unidad"]'))
  comprobar(seccion.includes(soles(90000)) && seccion.includes(`en ${soles(60000)}`) && !seccion.includes('incluidas'), 'la ficha: el costo del código a hoy y el del cierre')
  comprobar(
    seccion.includes('Costo aparte') && seccion.includes('En sus garantías y mantenimientos') && seccion.includes(soles(2350)) && seccion.includes(`la unidad suma ${soles(92350)}`),
    'lo que costaron la garantía y el mantenimiento, y lo que suma la unidad',
  )
  comprobar(seccion.includes('1 garantía y 1 mantenimiento') && !seccion.includes('mismo código'), 'y cuántas son')
  const filaDe = (o) => texto(pagina.locator('tr', { has: pagina.locator(`a[href="/ordenes/${o.id}"]`) }))
  comprobar((await filaDe(garantia)).includes(soles(2000)), 'la fila de la garantía, con lo suyo')
  comprobar((await filaDe(mantenimiento)).includes(soles(350)), 'la del mantenimiento, con lo suyo')
  comprobar((await filaDe(fabricacion)).includes('En el código'), 'la de fabricación, en el código')
  comprobar(seccion.includes(`Margen al cierre ${pct(40)}`) && seccion.includes(`hoy sería ${pct(10)}`), 'la ficha de la unidad, el margen congelado')
  await captura(pagina, 'unidad-1440')

  await ir(pagina, '/')
  const enTablero = async (o) => texto(pagina.locator(`a[href="/ordenes/${o.id}"]`, { has: pagina.locator('[data-costo-orden]') }))
  const f = await enTablero(fabricacion)
  comprobar(f.includes(`Margen al cierre ${pct(40)}`) && f.includes(`Hoy sería ${pct(10)}`), 'el Dashboard: la OT de fabricación con el margen congelado')
  const g = await enTablero(garantia)
  comprobar(g.includes(soles(2000)) && !g.includes(soles(90000)), 'la de garantía, con su costo y no con el de la unidad')
  await captura(pagina, 'dashboard-1440')
  await contexto.close()
}

// ------------------------------------------------- 8. el expediente abierto desde antes del cierre
{
  const { pagina, contexto } = await entrar(CUENTAS.administracion)
  const presupuestoDe = async () => (await uno(`select monto_pen::float as monto from public.ot_presupuestos where orden_id = $1 order by fijado_en desc limit 1`, [otE.id]))?.monto ?? null
  await ir(pagina, `/ordenes/${otE.id}/expediente`)
  await pagina.getByText('Fijar el presupuesto a mano', { exact: true }).first().click()
  await pagina.fill('#presupuesto-monto', '9000')
  await pagina.fill('#presupuesto-motivo', 'Lo acordado con el cliente (prueba)')
  await pagina.getByRole('button', { name: 'Guardar el presupuesto' }).click()
  await pagina.locator('#costo [role="status"]', { hasText: 'presupuesto' }).first().waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await presupuestoDe()) === 9000, 'con el costeo abierto, Administración fija el presupuesto')

  await como(gerencia, `select public.cerrar_costeo_codigo($1, 'Entregada (prueba del banco)')`, [ABIERTA_DE_ANTES])
  const rechazo = pagina.locator('#costo [role="alert"]')
  const POR_QUE = `El costeo del código ${ABIERTA_DE_ANTES} ya está cerrado: el presupuesto de la OT ${otE.numero} no se cambia mientras siga cerrado. Recarga la pantalla para ver el cierre; para corregirlo, Gerencia reabre el costeo en Códigos internos.`
  await pagina.fill('#presupuesto-monto', '12000')
  await pagina.fill('#presupuesto-motivo', 'Otro monto después del cierre (prueba)')
  await pagina.getByRole('button', { name: 'Guardar el presupuesto' }).click()
  await rechazo.first().waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await texto(rechazo)) === POR_QUE, `cerrado, guardar otro se rechaza y dice por qué: «${await texto(rechazo)}»`)
  comprobar(await rechazo.first().evaluate((e) => e === document.activeElement), 'con el cursor en el aviso')
  comprobar((await pagina.inputValue('#presupuesto-monto').catch(() => '')) === '12000', 'lo escrito sigue en el campo')
  comprobar((await presupuestoDe()) === 9000, 'y en la base sigue el de antes')
  await rechazo.first().scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'presupuesto-rechazado-1440.png') })
  await pagina.getByRole('button', { name: 'Volver al de la cotización' }).click()
  await pagina.waitForFunction(() => !document.querySelector('#costo [aria-busy="true"]'), null, { timeout: 20000 }).catch(() => {})
  await rechazo.first().waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await texto(rechazo)) === POR_QUE && (await presupuestoDe()) === 9000, 'devolverlo a la cotización, tampoco')
  await ir(pagina, `/ordenes/${otE.id}/expediente`)
  comprobar((await pagina.locator('#presupuesto-monto').count()) === 0, 'al recargar, el formulario ya no está')
  await como(gerencia, `select public.reabrir_costeo_codigo($1, 'Falta corregir el presupuesto (prueba del banco)')`, [ABIERTA_DE_ANTES])
  await ir(pagina, `/ordenes/${otE.id}/expediente`)
  await pagina.getByText('Cambiar el presupuesto', { exact: true }).first().click()
  await pagina.fill('#presupuesto-monto', '12000')
  await pagina.fill('#presupuesto-motivo', 'Corregido con el costeo reabierto (prueba)')
  await pagina.getByRole('button', { name: 'Guardar el presupuesto' }).click()
  await pagina.locator('#costo [role="status"]', { hasText: 'presupuesto' }).first().waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await presupuestoDe()) === 12000, 'reabierto por Gerencia, se corrige')

  // ------------------------------------------------- 10. «Historia en el taller», del teléfono al monitor
  // La entrega es columna donde cabe; en el teléfono y entre 1024 y 1279 px va bajo el trabajo.
  for (const [u, ot, cual] of [
    [unidadA, garantia, 'con código'],
    [unidadH, otH, 'sin código y con margen'],
  ]) {
    await ir(pagina, `/unidades/${u}`)
    for (const ancho of [390, 768, 1024, 1279, 1280, 1366, 1440]) {
      await pagina.setViewportSize({ width: ancho, height: 900 })
      const historia = await pagina
        .locator(`a[href="/ordenes/${ot.id}"]`)
        .first()
        .evaluate((a) => {
          const caja = a.closest('table').parentElement
          const fila = a.closest('tr')
          return { sobra: caja.scrollWidth - caja.clientWidth, dice: fila.innerText.replace(/\s+/g, ' ') }
        })
      const abajo = ancho < 640 || (ancho >= 1024 && ancho < 1280)
      const entrega = [historia.dice.includes('Entrega prometida'), / Prometida /.test(historia.dice)]
      const conMargen = u !== unidadH || historia.dice.includes(`Margen a hoy ${pct(40)} · ${soles(40000)}`)
      comprobar(
        historia.sobra <= 0 && entrega[0] === abajo && entrega[1] === !abajo && conMargen,
        `la unidad ${cual}, a ${ancho} px: la tabla no se sale (${historia.sobra}) y la entrega va ${abajo ? 'bajo el trabajo' : 'en su columna'}`,
      )
      if ([1024, 1280].includes(ancho)) await captura(pagina, `historia-${u === unidadH ? 'sin-codigo-' : ''}${ancho}`)
    }
  }
  await contexto.close()
}
{
  // Ve costos, pero ni el precio ni las órdenes: la ficha no le muestra costo ni margen, como antes.
  const { pagina, contexto } = await entrar(CUENTAS.general)
  await ir(pagina, `/unidades/${unidadA}`)
  const ficha = await texto(pagina.locator('main'))
  comprobar(ficha.includes(CODIGO) && !/margen al cierre|margen a hoy|S\/ /i.test(ficha), 'Supervisión General abre la ficha y no ve ni un sol ni un margen')
  await contexto.close()
}
{
  // Costos y Materiales sí ve las órdenes: el costo del código y lo que va aparte, sin ningún margen.
  const { pagina, contexto } = await entrar(CUENTAS.costos)
  await ir(pagina, `/unidades/${unidadA}`)
  const seccion = await texto(pagina.locator('section[aria-label="Costo de la unidad"]'))
  comprobar(seccion.includes(soles(90000)) && seccion.includes(soles(2350)) && !/margen/i.test(seccion), 'Costos y Materiales ve los dos costos en la ficha, y ningún margen')
  await ir(pagina, `/ordenes/${fabricacion.id}/expediente`)
  const suExpediente = await texto(pagina.locator('main'))
  comprobar(suExpediente.includes(fabricacion.numero) && !/margen al cierre|margen a hoy|hoy sería|se cerró sin margen/i.test(suExpediente), 'ni en el expediente')
  await captura(pagina, 'expediente-costos-1440')
  await contexto.close()
}

// ------------------------------------------------- 6. la corrección, por revisar y rechazada
const corregir = async () => {
  const ruta = `cot/${cot.id}/v2-${sello}.pdf`
  await cot.subir(ruta)
  await como(
    ventas,
    `update public.cotizaciones_pdf set monto_venta = 59000, motivo_correccion = 'El cliente pide descuento', ruta_storage = $2, nombre_archivo = 'v2.pdf', estado = 'POR_REVISAR' where id = $1`,
    [cot.id, ruta],
  )
}
const enFacturacion = async (insignia, frase, nombre) => {
  const { pagina, contexto } = await entrar(CUENTAS.contabilidad)
  await ir(pagina, '/contabilidad/facturacion')
  const tarjeta = pagina.locator(`[data-cotizacion="${cot.numero}"]`)
  const t = await texto(tarjeta)
  comprobar(t.includes(insignia) && (await texto(tarjeta.locator('[data-correccion]'))).includes(frase), `Facturación: «${insignia}», y el aviso dice «${frase}»`)
  comprobar(t.includes(`Total de venta: ${soles(118000)}`), 'el total sigue siendo el aprobado')
  comprobar((await texto(pagina.locator(`[data-por-facturar="${CODIGO}"]`))).includes(insignia), `y en «Por facturar», «${insignia}»`)
  await tarjeta.first().scrollIntoViewIfNeeded()
  await tarjeta.first().screenshot({ path: join(CAPTURAS, `${nombre}-1440.png`) })
  await contexto.close()
}
/** En el detalle del código, Gerencia lee el mismo total y quién tiene la corrección. */
const enElDetalle = async (frase, espera, nombre) => {
  const { pagina, contexto } = await entrar(CUENTAS.gerencia)
  await ir(pagina, detalle(CODIGO, 'facturacion'))
  const tarjeta = await texto(pagina.locator(`[data-cotizacion="${cot.numero}"]`))
  comprobar(
    tarjeta.includes(frase) && tarjeta.includes('el monto es el último aprobado') && tarjeta.includes(soles(118000)),
    `en el detalle del código, el total aprobado y «${frase}»`,
  )
  // En «Facturación» las cifras van plegadas (PR 453): el recorrido se lee en «Avance», que las lleva enteras.
  await ir(pagina, detalle(CODIGO, 'avance'))
  const paso = await texto(pagina.locator('[data-paso="facturado"]'))
  comprobar(
    paso.includes(`por facturar ${soles(118000)} con IGV · Contabilidad la registra ${espera}`) && !paso.includes('la registra Contabilidad'),
    `y el recorrido: «${paso}»`,
  )
  await captura(pagina, `${nombre}-1440`)
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.gerencia)
  await ir(pagina, detalle(CODIGO))
  const paso = await texto(pagina.locator('[data-paso="facturado"]'))
  comprobar(paso.includes('la registra Contabilidad') && !paso.includes('cuando'), 'con la cotización aprobada, el recorrido no dice que la factura espere a nadie')
  await contexto.close()
}
await corregir()
await enFacturacion('En corrección', 'todavía no aprueba la versión nueva', 'facturacion-en-correccion')
await enElDetalle('Gerencia todavía no aprueba la versión nueva', 'cuando Gerencia apruebe la corrección', 'detalle-en-correccion')
await como(gerencia, `update public.cotizaciones_pdf set estado = 'RECHAZADA', observacion = 'No va el descuento' where id = $1`, [cot.id])
await enFacturacion('Corrección rechazada', 'Ventas tiene que subir otra', 'facturacion-rechazada')
await enElDetalle('Gerencia rechazó la corrección y Ventas tiene que subir otra', 'cuando Ventas suba otra versión y Gerencia la apruebe', 'detalle-factura-y-cobro')
// Dos cotizaciones y una en corrección, la primera o la segunda: se dice cuál espera, y la otra, si falta, la registra Contabilidad.
const enCorreccion = async (c) => {
  const ruta = `cot/${c.id}/v2-${sello}.pdf`
  await c.subir(ruta)
  await como(
    ventas,
    `update public.cotizaciones_pdf set monto_venta = 4720, motivo_correccion = 'Se quitó un trabajo', ruta_storage = $2, nombre_archivo = 'v2.pdf', estado = 'POR_REVISAR' where id = $1`,
    [c.id, ruta],
  )
}
const rechazada = (c) => como(gerencia, `update public.cotizaciones_pdf set estado = 'RECHAZADA', observacion = 'No va ese cambio' where id = $1`, [c.id])
for (const [{ codigo }, cambio, dice, nombre] of [
  [F, () => enCorreccion(F.segunda), `falta facturar ${soles(5900)} · la ${F.segunda.numero} se factura cuando Gerencia apruebe la corrección`, 'detalle-dos-cotizaciones'],
  [
    G,
    () => enCorreccion(G.segunda),
    `por facturar ${soles(29500)} con IGV · la registra Contabilidad; la ${G.segunda.numero}, cuando Gerencia apruebe la corrección`,
    'detalle-dos-sin-factura',
  ],
  [
    I,
    () => enCorreccion(I.primera),
    `por facturar ${soles(29500)} con IGV · la registra Contabilidad; la ${I.primera.numero}, cuando Gerencia apruebe la corrección`,
    'detalle-corrige-la-primera',
  ],
  [
    I,
    () => enCorreccion(I.segunda),
    `por facturar ${soles(29500)} con IGV · la ${I.primera.numero} y la ${I.segunda.numero} se facturan cuando Gerencia apruebe la corrección de cada una`,
    'detalle-corrige-las-dos',
  ],
  [
    I,
    () => rechazada(I.primera),
    `la ${I.primera.numero} se factura cuando Ventas suba otra versión y Gerencia la apruebe · la ${I.segunda.numero} se factura cuando Gerencia apruebe la corrección`,
    'detalle-una-rechazada',
  ],
  [J, () => enCorreccion(J.primera), `falta facturar ${soles(23600)} · la ${J.primera.numero} se factura cuando Gerencia apruebe la corrección`, 'detalle-facturada-la-otra'],
]) {
  await cambio()
  for (const correo of [CUENTAS.administracion, CUENTAS.gerencia]) {
    const { pagina, contexto } = await entrar(correo)
    await ir(pagina, detalle(codigo))
    const paso = pagina.locator('[data-paso="facturado"]')
    const enElPaso = await texto(paso)
    // Al final de la línea: nada más después, como «la registra Contabilidad» cuando la base no la deja.
    comprobar(enElPaso.includes(`${dice} Ver factura y cobro`), `con dos cotizaciones, ${correo.split('.')[0]} lee cuál espera: «${enElPaso}»`)
    if (correo === CUENTAS.gerencia) {
      await captura(pagina, `${nombre}-1440`)
      // La cifra no pisa la columna de al lado en una laptop.
      for (const ancho of [1280, 1366]) {
        await pagina.setViewportSize({ width: ancho, height: 900 })
        const sale = await paso.evaluate((li) => Math.max(...[...li.querySelectorAll('span, p')].map((e) => e.getBoundingClientRect().right)) - li.getBoundingClientRect().right)
        comprobar(sale <= 0, `a ${ancho} px, «Facturado» no se sale de su columna`)
      }
      await pagina.setViewportSize({ width: 1280, height: 900 })
      await captura(pagina, `${nombre}-1280`)
    }
    await contexto.close()
  }
}

await enElTelefono(CUENTAS.gerencia, [
  [buscado(CODIGO, { costeo: 'cerrados' }), 'lista-cerrado'],
  ['/codigos-internos?ver=sin-unidad', 'sin-unidad'],
  [detalle(CODIGO), 'detalle-cerrado'],
  [detalle(CODIGO, 'facturacion'), 'detalle-factura-y-cobro'],
  [detalle(F.codigo), 'detalle-dos-cotizaciones'],
])
await enElTelefono(CUENTAS.administracion, [
  [`/ordenes/${fabricacion.id}/expediente`, 'expediente-cerrado'],
  [`/unidades/${unidadA}`, 'unidad'],
  ['/', 'dashboard'],
])
await enElTelefono(CUENTAS.contabilidad, [[`/contabilidad/facturacion#${cot.id}`, 'facturacion-rechazada']])

comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`)
await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
