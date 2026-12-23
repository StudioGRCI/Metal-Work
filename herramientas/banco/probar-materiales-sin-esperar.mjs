/**
 * Recorre con clic real la entrega 4 del plan de áreas conectadas pero
 * independientes (migración 20261226100000): materiales que ya no esperan a
 * otra área. Con la cuenta de cada puesto, nunca ADMIN, a 1440 y a 390 px:
 *
 *   1. Almacén (regla 15): el pedido de hoy dice hasta cuándo espera la
 *      validación de Requerimientos y no ofrece revisarlo; el que ya esperó sus
 *      dos días hábiles se revisa con «Revisar sin validar» y un motivo.
 *      Requerimientos tiene el pendiente abierto.
 *   2. Requerimientos: el RQ revisado sin su validación sale «Sin validar» con
 *      «Validar»; al validarlo, el pendiente se cierra.
 *   3. Logística (regla 17): el RQ que Almacén no revisó en dos días hábiles se
 *      compra desde «Generar OC» con un motivo; Almacén tiene el pendiente.
 *   4. Gerencia: la OC llega marcada «Sin revisión de stock».
 *   5. Almacén revisa tarde ese RQ: lo que tenía queda separado y el pendiente
 *      se cierra; Gerencia ve en la OC que Almacén revisó tarde y qué tenía.
 *   5b. El RQ que Logística compró a medias sin la revisión: lo que quedó vuelve
 *      a «Por comprar», marcado «Sin revisión de stock».
 *   6. Logística (regla 20 y la unión): en la OC directa, el material con la
 *      unidad por confirmar se compra y lo dice; el que ya pide un RQ abierto
 *      lo avisa para unirse; el RQ que espera la revisión no ofrece comprarlo, y
 *      los enlaces abren otra pestaña.
 *   7. Almacén: «Llegó material» y el ingreso general avisan del RQ abierto.
 *   8. El RQ que pide 110 KG de un material que figura en UND por confirmar
 *      (migración 20270117100000): la orden dice y guarda KG, y recibida, el
 *      kardex suma 110 KG. El insumo en KG que se compra con un material que se
 *      cuenta en UND dice que la cantidad va en UND, y la deja por escribir.
 *   9. Almacén confirma UND con la orden de 110 KG ya abierta: no sale, la línea
 *      pasa a UND con la cantidad y el precio por escribir, y lo demás sigue puesto.
 *      Con dos materiales de una OC directa que cambian a la vez, los dos.
 *
 * Pide discos de corte para la planta (PLANTA), que no se miden contra el
 * metrado de Diseño: la regla 16 (lo que se pasa del metrado) no frena al repetir.
 * Crea sus RQ con las funciones de la base, con la sesión del supervisor de
 * Producción y de Requerimientos, y los lleva diez días atrás (solo en el
 * banco) para que la espera de dos días hábiles ya haya pasado. No guarda la
 * OC directa, ni «Llegó material», ni el ingreso: solo mira lo que avisan.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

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
const DOMINIO = 'local@metalwork.test'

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

// ------------------------------------------------------------ lo que se usa del banco
const reglas = await consulta(
  `select codigo, modo, dias_de_espera from public.reglas_entre_areas
    where codigo in ('PEDIDO_VALIDADO_PARA_ALMACEN', 'STOCK_REVISADO_PARA_COMPRAR', 'UNIDAD_CONFIRMADA_DEL_MATERIAL') order by numero`,
)
const enOrden = reglas.map((r) => `${r.codigo}:${r.modo}:${r.dias_de_espera ?? '-'}`).join(',')
if (enOrden !== 'PEDIDO_VALIDADO_PARA_ALMACEN:ESPERA:2,STOCK_REVISADO_PARA_COMPRAR:ESPERA:2,UNIDAD_CONFIRMADA_DEL_MATERIAL:AVISA:-') {
  throw new Error(`Las reglas 15, 17 y 20 no están como las deja la entrega 4 (${enOrden}): prepara el banco de nuevo.`)
}

const usuario = async (puesto) => (await consulta(`select id::text from public.usuarios where correo = $1`, [`${puesto}.${DOMINIO}`]))[0]?.id

/** Escribe con la sesión del puesto, por la política de su rol (`set local role authenticated`), y confirma. */
async function comoPuesto(puesto, sql, valores = []) {
  const id = await usuario(puesto)
  if (!id) throw new Error(`No hay cuenta ${puesto} en el banco.`)
  await base.query('begin')
  try {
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

/** Lleva el RQ diez días atrás: su espera de dos días hábiles ya pasó. Solo en el banco. */
async function haceDiezDias(id) {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(
    `update public.requerimientos set creado_en = now() - interval '10 days',
            validado_en = case when validado_en is null then null else now() - interval '10 days' end
      where id = $1`,
    [id],
  )
  await base.query('commit')
}

const [material] = await consulta(
  `select id::text, codigo, descripcion from public.materiales where codigo = 'DIS-CORTE' and activo and not unidad_pendiente`,
)
const [porConfirmar] = await consulta(
  `select id::text, codigo, descripcion from public.materiales where unidad_pendiente and activo order by codigo limit 1`,
)
const [otro] = await consulta(
  `select m.id::text, m.codigo from public.materiales m join public.categorias_material c on c.id = m.categoria_id
    where m.activo and not m.unidad_pendiente and c.almacen = 'CONSUMIBLES' and m.codigo <> 'DIS-CORTE' order by m.codigo limit 1`,
)
const [proveedor] = await consulta(`select id::text from public.proveedores where activo order by razon_social limit 1`)
const [area] = await consulta(`select id::text from public.areas where nombre = 'Producción'`)
// Con el código de planta: no es de una unidad y no se mide contra el metrado de Diseño.
const codigo = { codigo_interno: 'PLANTA' }
if (!material || !porConfirmar || !area || !codigo || !otro || !proveedor) {
  throw new Error('El banco no tiene el disco de corte, un material con la unidad por confirmar o el área de Producción: prepara el banco de nuevo.')
}

/** Un RQ del supervisor de Producción: nace como pedido para Requerimientos. */
async function pedido(justificacion, lineas = [{ material_id: material.id, cantidad: 6 }]) {
  const id = randomUUID()
  await comoPuesto(
    'sup.prd',
    `select public.emitir_requerimiento($1::uuid, 'OPERACION', $2::uuid, $3, $4, null, $5::jsonb)`,
    [id, area.id, codigo.codigo_interno, justificacion, JSON.stringify(lineas)],
  )
  const [rq] = await consulta(`select id::text, numero, estado from public.requerimientos where id = $1`, [id])
  return rq
}

const pendiente = async (regla, documento) =>
  (
    await consulta(
      `select estado, motivo from public.pendientes_entre_areas
        where regla_codigo = $1 and documento_id = $2 order by abierto_en desc nulls last limit 1`,
      [regla, documento],
    )
  )[0] ?? null

// Los RQ de cada ancho: uno pedido hace diez días y otro validado hace diez días.
const deHoy = await pedido('Discos para la unidad, pedido de hoy (banco)')
const porAncho = new Map()
for (const ancho of ANCHOS) {
  const tarde = await pedido(`Discos que Requerimientos no valida (banco ${ancho})`)
  await haceDiezDias(tarde.id)
  const atender = await pedido(`Discos que Almacén no revisa (banco ${ancho})`)
  await comoPuesto('requerimientos', `select public.validar_requerimiento($1::uuid, null)`, [atender.id])
  await haceDiezDias(atender.id)
  const parcial = await pedido(`Discos y otro insumo que se compran a medias (banco ${ancho})`, [
    { material_id: material.id, cantidad: 6 },
    { material_id: otro.id, cantidad: 3 },
  ])
  await comoPuesto('requerimientos', `select public.validar_requerimiento($1::uuid, null)`, [parcial.id])
  await haceDiezDias(parcial.id)
  await comoPuesto(
    'logistica',
    `select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', $1::uuid, 'Se compra ya lo que el proveedor tiene hoy')`,
    [parcial.id],
  )
  await comoPuesto(
    'logistica',
    `select public.emitir_compra_de_requerimientos($1::uuid,
       jsonb_build_array(jsonb_build_object('material_id', $2::text, 'cantidad', 6, 'precio', 10,
         'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id = $3::uuid and l.item = 1))),
       $4::uuid, null, null, 'CONTADO', 0, 'PEN', false)`,
    [randomUUID(), material.id, parcial.id, proveedor.id],
  )
  // Comprado entero sin revisión, con su OC por aprobar: Almacén lo dará por listo.
  const listo = await pedido(`Discos que Almacén da por listos (banco ${ancho})`)
  await comoPuesto('requerimientos', `select public.validar_requerimiento($1::uuid, null)`, [listo.id])
  await haceDiezDias(listo.id)
  await comoPuesto(
    'logistica',
    `select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', $1::uuid, 'Se compra ya lo que el proveedor tiene hoy')`,
    [listo.id],
  )
  const ocListo = randomUUID()
  await comoPuesto(
    'logistica',
    `select public.emitir_compra_de_requerimientos($1::uuid,
       jsonb_build_array(jsonb_build_object('material_id', $2::text, 'cantidad', 6, 'precio', 10,
         'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id = $3::uuid))),
       $4::uuid, null, null, 'CONTADO', 0, 'PEN', false)`,
    [ocListo, material.id, listo.id, proveedor.id],
  )
  porAncho.set(ancho, { tarde, atender, parcial, listo, ocListo })
}
const estados = await consulta(`select numero, estado from public.requerimientos where id = any($1::uuid[]) order by numero`, [
  [deHoy.id, ...[...porAncho.values()].flatMap((x) => [x.tarde.id, x.atender.id])],
])
comprobar(
  estados.filter((e) => e.estado === 'PEDIDO').length === 1 + ANCHOS.length && estados.filter((e) => e.estado === 'POR_ATENDER').length === ANCHOS.length,
  `el banco tiene sus RQ: ${estados.map((e) => `${e.numero} ${e.estado}`).join(', ')}`,
)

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
  await pagina.fill('input[type="email"]', `${puesto}.${DOMINIO}`)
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

const ventanaDe = (pagina) => pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
const filaDe = (pagina, numero) => pagina.locator('tbody tr', { hasText: numero }).first()

// ------------------------------------------------------------ 1. Almacén y el pedido sin validar
async function almacenSinValidacion(ancho, rq) {
  console.log(`\n— ${ancho} px · Almacén revisa el ${rq.numero} sin la validación de Requerimientos`)
  const alm = await sesion('almacen', ancho)
  await ir(alm, '/requerimientos/atencion')
  const hoy = filaDe(alm, deHoy.numero)
  const espera = limpio(await hoy.locator('[data-espera-validacion]').innerText().catch(() => ''))
  comprobar(/Espera la validación de Requerimientos/.test(espera) && /desde el \d{2}\/\d{2}\/\d{4} puedes revisarlo sin esperar/.test(espera),
    `el pedido de hoy dice hasta cuándo espera: «${espera}»`)
  comprobar((await hoy.getByRole('button', { name: /Revisar/ }).count()) === 0, 'y no ofrece revisarlo todavía')
  await capturar(alm, `materiales-sin-esperar-${ancho}-01-almacen-espera.png`, hoy)

  const fila = filaDe(alm, rq.numero)
  const boton = fila.getByRole('button', { name: 'Revisar sin validar' })
  comprobar((await boton.count()) === 1, `el ${rq.numero}, de hace diez días, ofrece «Revisar sin validar»`)
  await sinDesborde(alm, 'Atención de requerimientos')
  if ((await boton.count()) === 0) return
  await boton.click()
  const v = ventanaDe(alm)
  await v.waitFor({ timeout: 10000 })
  const texto = limpio(await v.innerText())
  comprobar(/Requerimientos todavía no valida este pedido/.test(texto) && /ya pasó el plazo/.test(texto), 'la ventana dice qué falta y de quién')
  await v.getByRole('button', { name: 'No tengo nada' }).click()
  await v.locator('input[name="motivo_para_seguir"]').fill('El área necesita los discos y Requerimientos no entra')
  await capturar(alm, `materiales-sin-esperar-${ancho}-02-almacen-ventana.png`, v.locator('[data-seguir-sin-esperar]'))
  await v.getByRole('button', { name: 'Guardar la revisión' }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [despues] = await hasta(
    () => consulta(`select estado, revision_stock_en is not null as revisado, validado_en is null as sin_validar from public.requerimientos where id = $1`, [rq.id]),
    (f) => f[0]?.revisado,
  )
  comprobar(despues?.revisado && despues.sin_validar && despues.estado === 'SIN_STOCK', `revisado sin validar, por comprar (${JSON.stringify(despues)})`)
  const p = await pendiente('PEDIDO_VALIDADO_PARA_ALMACEN', rq.id)
  comprobar(p?.estado === 'ABIERTO' && /Requerimientos no entra/.test(p.motivo ?? ''), `Requerimientos tiene el pendiente abierto con el motivo (${p?.estado})`)
  const insignia = filaDe(alm, rq.numero).locator('[data-sin-validar]')
  await insignia.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await insignia.count()) === 1, 'la fila queda con «Sin validar»')
}

// ------------------------------------------------------------ 2. Requerimientos lo valida después
async function validarDespues(ancho, rq) {
  console.log(`— ${ancho} px · Requerimientos valida el ${rq.numero} después`)
  const req = await sesion('requerimientos', ancho)
  await ir(req, '/requerimientos')
  const tarjeta = req.locator(`[data-rq="${rq.numero}"]`).first()
  comprobar((await tarjeta.locator('[data-sin-validar]').count()) === 1, 'la tarjeta dice «Sin validar»')
  const boton = tarjeta.getByRole('button', { name: `Validar el pedido ${rq.numero}` })
  comprobar((await boton.count()) === 1, 'y ofrece «Validar»')
  await capturar(req, `materiales-sin-esperar-${ancho}-03-requerimientos-tarjeta.png`, tarjeta)
  await sinDesborde(req, 'Requerimientos')
  if ((await boton.count()) === 0) return
  await boton.click()
  const v = ventanaDe(req)
  await v.waitFor({ timeout: 10000 })
  const texto = limpio(await v.innerText())
  comprobar(/lo revisó sin esperar tu validación/.test(texto) && /Requerimientos no entra/.test(texto), `la ventana cita el motivo de Almacén: «${texto.slice(0, 220)}»`)
  comprobar((await v.getByLabel('Nota para quien lo pidió').count()) === 1, 'la nota ya es para quien lo pidió: Almacén lo revisó')
  await v.getByRole('button', { name: 'Validar', exact: true }).click()
  const cerrado = await hasta(() => pendiente('PEDIDO_VALIDADO_PARA_ALMACEN', rq.id), (x) => x?.estado === 'CERRADO')
  comprobar(cerrado?.estado === 'CERRADO', 'validarlo cierra el pendiente')
  const [r] = await consulta(`select validado_en is not null as validado, estado from public.requerimientos where id = $1`, [rq.id])
  comprobar(r.validado && r.estado === 'SIN_STOCK', `queda validado y sigue por comprar (${r.estado})`)
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const aviso = limpio(await req.locator('[role="status"]').allInnerTexts().then((x) => x.join(' ')))
  comprobar(/Almacén ya lo había revisado/.test(aviso), `la pantalla lo dice: «${aviso.slice(0, 200)}»`)
}

// ------------------------------------------------------------ 3 y 4. Logística compra sin revisión; Gerencia lo ve
async function comprarSinRevision(ancho, rq) {
  console.log(`\n— ${ancho} px · Logística compra el ${rq.numero} sin la revisión de stock`)
  const log = await sesion('logistica', ancho)
  await ir(log, '/requerimientos/atencion')
  const fila = filaDe(log, rq.numero)
  const nota = limpio(await fila.locator('[data-espera-revision]').innerText().catch(() => ''))
  comprobar(/Almacén no revisó el stock en 2 días hábiles/.test(nota), `la fila dice que puede comprarlo sin esperar: «${nota}»`)
  await capturar(log, `materiales-sin-esperar-${ancho}-04-logistica-fila.png`, fila)
  await sinDesborde(log, 'Atención de requerimientos (Logística)')
  const enlace = fila.getByRole('link', { name: 'Generar OC' })
  comprobar((await enlace.count()) === 1, 'con «Generar OC»')
  if ((await enlace.count()) === 0) return null
  await enlace.click()
  await log.waitForURL(/vista=comprar/, { timeout: 20000 })
  await conReact(log)
  const marca = log.getByRole('checkbox', { name: new RegExp(`del ${rq.numero}$`) })
  comprobar((await marca.count()) === 1 && (await marca.isChecked()), 'llega a «Por comprar» con su insumo marcado')
  await log.getByRole('button', { name: /Generar OC · 1 insumo/ }).click()
  const v = ventanaDe(log)
  await v.waitFor({ timeout: 10000 })
  const texto = limpio(await v.innerText())
  comprobar(new RegExp(`Almacén todavía no revisa el stock del ${rq.numero}`).test(texto), 'la ventana dice qué falta, de quién, y pide el motivo')
  comprobar((await v.locator('[data-sin-revision]').count()) === 1, 'y el RQ que atiende va marcado «Sin revisión de stock»')
  await v.locator('#ocd-proveedor').click()
  await log.locator('[role="option"]').first().click()
  await v.locator('[id^="ocd-precio-"]').first().fill('150')
  await v.locator('input[name="motivo_para_seguir"]').fill('El área lo necesita y Almacén no tiene cómo contarlo hoy')
  await capturar(log, `materiales-sin-esperar-${ancho}-05-logistica-ventana.png`, v.locator('[data-seguir-sin-esperar]'))
  await v.getByRole('button', { name: 'Emitir orden de compra' }).click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  const [oc] = await hasta(
    () =>
      consulta(
        `select distinct o.id::text, o.numero from public.ordenes_compra_materiales o
           join public.orden_compra_material_detalles d on d.orden_compra_id = o.id
           join public.requerimiento_lineas l on l.orden_compra_id = o.id
          where l.requerimiento_id = $1`,
        [rq.id],
      ),
    (f) => f.length > 0,
  )
  comprobar(Boolean(oc), `la OC quedó emitida (${oc?.numero})`)
  const p = await pendiente('STOCK_REVISADO_PARA_COMPRAR', rq.id)
  comprobar(p?.estado === 'ABIERTO' && /no tiene cómo contarlo/.test(p.motivo ?? ''), `Almacén tiene el pendiente abierto con el motivo (${p?.estado})`)
  const [r] = await consulta(`select estado, revision_stock_en is null as sin_revision from public.requerimientos where id = $1`, [rq.id])
  comprobar(r.estado === 'EN_ATENCION' && r.sin_revision, `el RQ queda en compra, sin revisión (${r.estado})`)
  if (!oc) return null

  console.log(`— ${ancho} px · Gerencia ve la ${oc.numero} sin revisión de stock`)
  const ger = await sesion('gerencia', ancho)
  await ir(ger, '/compras/aprobacion')
  // La tarjeta de esa OC (su ancla es «OC-<id>»): «Por decidir», arriba, también la nombra.
  const detalle = ger.locator(`[id="OC-${oc.id}"]`)
  const dice = limpio(await detalle.locator('[data-sin-revision-detalle]').first().innerText().catch(() => ''))
  comprobar(new RegExp(rq.numero).test(dice), `la OC por aprobar dice qué RQ va sin revisión de stock: «${dice.slice(0, 200)}»`)
  comprobar(/Sin revisión de stock/.test(limpio(await detalle.innerText().catch(() => ''))), 'con la insignia «Sin revisión de stock»')
  if (await detalle.count()) await capturar(ger, `materiales-sin-esperar-${ancho}-06-gerencia-aprobacion.png`, detalle.locator('[data-sin-revision-detalle]').first())
  await sinDesborde(ger, 'Aprobación de compras')
  return oc
}

// ------------------------------------------------------------ 5. Almacén revisa tarde
async function revisarTarde(ancho, rq, oc) {
  console.log(`— ${ancho} px · Almacén revisa tarde el ${rq.numero}`)
  const alm = await sesion('almacen', ancho)
  await ir(alm, '/requerimientos/atencion')
  const fila = filaDe(alm, rq.numero)
  comprobar((await fila.locator('[data-sin-revision]').count()) === 1, 'la fila dice «Sin revisión de stock»')
  const boton = fila.getByRole('button', { name: 'Revisar stock' })
  comprobar((await boton.count()) === 1, 'y sigue ofreciendo «Revisar stock»')
  comprobar((await fila.getByRole('button', { name: 'Listo en almacén' }).count()) === 1, 'con «Listo en almacén» al lado')
  // Lo que Almacén debe es la revisión: ese es el primario, y «Listo» va con borde.
  const clases = async (nombre) => (await fila.getByRole('button', { name: nombre }).first().getAttribute('class').catch(() => '')) ?? ''
  comprobar(
    /\bbg-acento\b/.test(await clases('Revisar stock')) && /bg-transparent/.test(await clases('Listo en almacén')),
    '«Revisar stock» es el primario y «Listo en almacén» va con borde',
  )
  if ((await boton.count()) === 0) return
  await boton.click()
  const v = ventanaDe(alm)
  await v.waitFor({ timeout: 10000 })
  comprobar(/ya lo compra sin esta revisión/.test(limpio(await v.innerText())), 'la ventana dice que Logística ya lo compra')
  await v.locator('input[type="number"]').first().fill('2')
  const estado = limpio(await v.locator('p[role="status"]').first().innerText())
  comprobar(/queda separado para este RQ/.test(estado), `y lo que tiene queda separado: «${estado}»`)
  await capturar(alm, `materiales-sin-esperar-${ancho}-07-almacen-tarde.png`, v.locator('p[role="status"]').first())
  await v.getByRole('button', { name: 'Guardar la revisión' }).click()
  const cerrado = await hasta(() => pendiente('STOCK_REVISADO_PARA_COMPRAR', rq.id), (x) => x?.estado === 'CERRADO')
  comprobar(cerrado?.estado === 'CERRADO', 'la revisión tardía cierra el pendiente de Almacén')
  const [r] = await consulta(`select estado, revision_stock_en is not null as revisado from public.requerimientos where id = $1`, [rq.id])
  comprobar(r.revisado && r.estado === 'EN_ATENCION', `revisado, y sigue en compra (${r.estado})`)
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  if (!oc) return

  const ger = await sesion('gerencia', ancho)
  await ir(ger, '/compras/aprobacion')
  const tarjeta = ger.locator(`[id="OC-${oc.id}"]`)
  const dice = limpio(await tarjeta.locator('[data-revisado-tarde]').first().innerText().catch(() => ''))
  comprobar(
    new RegExp(`Almacén revisó tarde el ${rq.numero}`).test(dice) && /tenía 2 /.test(dice),
    `Gerencia ve que Almacén revisó tarde y qué tenía: «${dice.slice(0, 200)}»`,
  )
  comprobar((await tarjeta.locator('[data-sin-revision]').count()) === 0, 'y la insignia «Sin revisión de stock» ya no va')
  if (await tarjeta.count()) await capturar(ger, `materiales-sin-esperar-${ancho}-12-gerencia-revisado-tarde.png`, tarjeta.locator('[data-sin-revision-detalle]').first())
}

// ------------------------------------------------------------ 5b. Lo que quedó de una compra a medias
// ------------------------------------------------------------ 5c. Almacén lo da por listo sin revisar
async function listoSinRevisar(ancho, rq, ocId) {
  // En el teléfono, Almacén revisa tarde («no tengo nada») antes de darlo por listo:
  // Gerencia tiene que leer que la orden puede sobrar, no «no tenía nada».
  const revisaAntes = ancho < 768
  console.log(`— ${ancho} px · Almacén da por listo el ${rq.numero}, comprado sin su revisión${revisaAntes ? ' y revisado tarde' : ''}`)
  if (revisaAntes) {
    await comoPuesto(
      'almacen',
      `select public.rq_revisar_stock($1::uuid,
         (select jsonb_agg(jsonb_build_object('item', l.item, 'en_stock', 0)) from public.requerimiento_lineas l where l.requerimiento_id = $1::uuid),
         'Revisado tarde en el banco: no había')`,
      [rq.id],
    )
  }
  const alm = await sesion('almacen', ancho)
  await ir(alm, '/requerimientos/atencion')
  const fila = filaDe(alm, rq.numero)
  const listo = fila.getByRole('button', { name: 'Listo en almacén' })
  comprobar((await listo.count()) === 1, 'la fila ofrece «Listo en almacén», con borde junto a «Revisar stock»')
  if ((await listo.count()) === 0) return
  await listo.click()
  const v = ventanaDe(alm)
  await v.waitFor({ timeout: 10000 })
  await v.locator('textarea').first().fill('Estaban los seis en el estante B')
  await v.getByRole('button', { name: 'Dejar listo' }).click()
  const r = await hasta(
    async () => (await consulta(`select estado from public.requerimientos where id = $1`, [rq.id]))[0],
    (x) => x?.estado === 'LISTO_EN_ALMACEN',
  )
  comprobar(r?.estado === 'LISTO_EN_ALMACEN', `el RQ queda listo en almacén (${r?.estado})`)
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})

  const [oc] = await consulta(`select aprobacion from public.ordenes_compra_materiales where id = $1`, [ocId])
  if (oc?.aprobacion !== 'POR_APROBAR') {
    comprobar(false, `la OC del ${rq.numero} tenía que esperar a Gerencia (${oc?.aprobacion})`)
    return
  }
  const ger = await sesion('gerencia', ancho)
  await ir(ger, '/compras/aprobacion')
  const tarjeta = ger.locator(`[id="OC-${ocId}"]`)
  const dice = limpio(await tarjeta.locator('[data-ya-listo]').first().innerText().catch(() => ''))
  comprobar(
    new RegExp(`El ${rq.numero} ya está listo en almacén`).test(dice) && /puede sobrar/.test(dice)
      && (revisaAntes ? /revisó tarde y no tenía nada/.test(dice) : /sin anotar qué tenía/.test(dice))
      && !/la orden compra lo que hace falta/.test(limpio(await tarjeta.innerText().catch(() => ''))),
    `Gerencia lee que el RQ ya está listo y la orden puede sobrar, no «no tenía nada»: «${dice.slice(0, 200)}»`,
  )
  comprobar((await tarjeta.locator('[data-puede-sobrar]').count()) === 1, 'con la insignia «Puede sobrar»')
  if (await tarjeta.count()) await capturar(ger, `materiales-sin-esperar-${ancho}-14-gerencia-ya-listo.png`, tarjeta.locator('[data-sin-revision-detalle]').first())
  await sinDesborde(ger, 'Aprobación de compras')
}

async function compraAMedias(ancho, rq) {
  console.log(`— ${ancho} px · Logística vuelve a comprar lo que quedó del ${rq.numero}`)
  const log = await sesion('logistica', ancho)
  await ir(log, '/requerimientos/atencion')
  const fila = filaDe(log, rq.numero)
  const enlace = fila.getByRole('link', { name: 'Generar OC' })
  comprobar((await enlace.count()) === 1, 'la fila en compra ofrece «Generar OC» para lo que quedó')
  if ((await enlace.count()) === 0) return
  await enlace.click()
  await log.waitForURL(/vista=comprar/, { timeout: 20000 })
  await conReact(log)
  const marca = log.getByRole('checkbox', { name: new RegExp(`del ${rq.numero}$`) })
  comprobar((await marca.count()) === 1 && (await marca.isChecked()), `«Por comprar» trae el insumo que quedó (${await marca.count()})`)
  const filaInsumo = log.locator('tr', { has: marca }).first()
  comprobar((await filaInsumo.locator('[data-sin-revision]').count()) >= 1, 'marcado «Sin revisión de stock»')
  await capturar(log, `materiales-sin-esperar-${ancho}-13-por-comprar-a-medias.png`, filaInsumo)
}

// ------------------------------------------------------------ 6. La OC directa

/** El aviso de lo abierto nombra hasta cuatro y cuenta el resto: con corridas anteriores en el banco, los de esta pueden ir en «Y N más». */
async function avisaLoAbierto(aviso, numeros) {
  const dice = limpio(await aviso.innerText().catch(() => ''))
  const cuantos = Number((await aviso.getAttribute('data-abiertos-del-material').catch(() => null)) ?? 0)
  const nombra = numeros.some((n) => dice.includes(n)) || (cuantos > 4 && /Y \d+ más con estos materiales/.test(dice))
  return { ok: nombra && cuantos >= 1 && /esto no frena el registro/.test(dice), dice: `${cuantos} abiertos · ${dice.slice(0, 200)}` }
}
async function elegirMaterial(pagina, ventana, texto) {
  await ventana.locator('[id^="ocd-mat-"]').first().click()
  await pagina.locator('input[type="search"]').last().fill(texto)
  await pagina.locator('[role="option"]', { hasText: texto }).first().click()
}

async function compraDirecta(ancho, numeros) {
  console.log(`\n— ${ancho} px · Logística arma una OC directa`)
  const log = await sesion('logistica', ancho)
  await ir(log, '/compras/ordenes')
  await log.getByRole('button', { name: /Nueva OC directa/ }).first().click()
  const v = ventanaDe(log)
  await v.waitFor({ timeout: 20000 })
  await elegirMaterial(log, v, porConfirmar.codigo)
  const nota = limpio(await v.locator('[data-unidad-por-confirmar]').first().innerText().catch(() => ''))
  comprobar(/Su unidad está por confirmar/.test(nota) && /Almacén la confirma al recibirlo/.test(nota), `el material con la unidad por confirmar se compra y lo dice: «${nota}»`)
  await capturar(log, `materiales-sin-esperar-${ancho}-08-directa-unidad.png`, v.locator('[data-unidad-por-confirmar]').first())
  await elegirMaterial(log, v, material.codigo)
  const aviso = v.locator('[data-abiertos-del-material]')
  await aviso.waitFor({ timeout: 15000 }).catch(() => {})
  const abiertos = await avisaLoAbierto(aviso, numeros)
  comprobar(abiertos.ok, `el disco avisa de lo abierto para unirse: «${abiertos.dice}»`)
  const porRevisar = aviso.locator('li', { hasText: 'espera la revisión de stock de Almacén' })
  comprobar((await porRevisar.getByRole('link', { name: /Comprarlo/ }).count()) === 0, `el RQ que espera la revisión no ofrece comprarlo (${await porRevisar.count()} así)`)
  const enlaces = aviso.getByRole('link')
  comprobar(
    (await enlaces.count()) > 0 && (await enlaces.evaluateAll((a) => a.every((x) => x.getAttribute('target') === '_blank'))),
    'sus enlaces abren otra pestaña: la orden escrita no se pierde',
  )
  comprobar((await v.locator('[data-unidad-por-confirmar]').count()) === 0, 'y la nota de la unidad se va con el otro material')
  await capturar(log, `materiales-sin-esperar-${ancho}-09-directa-abiertos.png`, aviso)
  await log.keyboard.press('Escape')
  await v.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
}

// ------------------------------------------------------------ 8. Lo pedido en KG se compra y entra en KG
async function comprarEnLoPedido(ancho) {
  const clave = `${ancho}-${Date.now().toString(36).slice(-5).toUpperCase()}`
  const [kilos] = await consulta(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente)
     select $1, $2, m.categoria_id, m.unidad_medida_id, true from public.materiales m where m.id = $3
     returning id::text, codigo, descripcion, categoria_id::text`,
    [`PRB-KG-${clave}`, `Plancha pedida en kilos ${clave}`, material.id],
  )
  const [{ id: kg }] = await consulta(`select id::text from public.unidades_medida where codigo = 'KG'`)
  const unidad = async () =>
    (await consulta(
      `select u.codigo || case when m.unidad_pendiente then ' por confirmar' else '' end as u
         from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id where m.id = $1`,
      [kilos.id],
    ))[0].u
  const rq = await pedido(`Plancha en kilos que Almacén no revisa (banco ${clave})`, [
    { material_id: kilos.id, cantidad: 110, unidad_medida_id: kg },
    { descripcion: `Discos por kilo ${clave}`, cantidad: 3, unidad_medida_id: kg, categoria_id: kilos.categoria_id },
  ])
  await comoPuesto('requerimientos', `select public.validar_requerimiento($1::uuid, null)`, [rq.id])
  await haceDiezDias(rq.id)
  console.log(`\n— ${ancho} px · Logística compra el ${rq.numero}: 110 KG de lo que figura en ${await unidad()}`)

  const log = await sesion('logistica', ancho)
  await ir(log, '/requerimientos/atencion')
  await filaDe(log, rq.numero).getByRole('link', { name: 'Generar OC' }).click()
  await log.waitForURL(/vista=comprar/, { timeout: 20000 })
  await conReact(log)
  await log.getByRole('button', { name: /Generar OC · 2 insumos/ }).click()
  const v = ventanaDe(log)
  await v.waitFor({ timeout: 10000 })
  const deKilos = v.locator('fieldset > div', { hasText: kilos.descripcion }).first()
  const deDiscos = v.locator('fieldset > div', { hasText: `Discos por kilo ${clave}` }).first()
  const dice = limpio(await deKilos.innerText())
  comprobar(/Cantidad \(KG\)/.test(dice) && /se compra en KG, como se pidió, y Almacén la confirma al recibirlo/.test(dice), `la línea va en KG y lo dice: «${dice.slice(0, 260)}»`)
  comprobar((await deKilos.locator('[id^="ocd-cant-"]').inputValue()) === '110', 'con los 110 que se pidieron')
  await deDiscos.locator('[id^="ocd-mat-"]').click()
  await log.locator('input[type="search"]').last().fill(material.codigo)
  await log.locator('[role="option"]', { hasText: material.codigo }).first().click()
  const enUnidades = limpio(await deDiscos.locator('[data-unidad-por-confirmar]').innerText().catch(() => ''))
  comprobar(
    enUnidades === 'Se pidió en KG y este material se cuenta en UND: escribe la cantidad en UND.' && /Cantidad \(UND\)/.test(limpio(await deDiscos.innerText())),
    `el disco, que se cuenta en UND, dice que la cantidad va en UND: «${enUnidades}»`,
  )
  const cuantosDiscos = deDiscos.locator('[id^="ocd-cant-"]')
  comprobar((await cuantosDiscos.inputValue()) === '', 'y no trae puestos los 3 KG: quedan por escribir en UND')
  const [campo, nota] = [await cuantosDiscos.boundingBox(), await deDiscos.locator('[data-unidad-por-confirmar]').boundingBox()]
  comprobar(ancho >= 640 || (nota.y - (campo.y + campo.height) >= 0 && nota.y - (campo.y + campo.height) < 24), 'en el teléfono lo dice justo debajo de la cantidad')
  comprobar(
    (await cuantosDiscos.getAttribute('aria-describedby')) === (await deDiscos.locator('[data-unidad-por-confirmar]').getAttribute('id')),
    'y el lector de pantalla lo lee con el campo',
  )
  await cuantosDiscos.fill('40')
  await capturar(log, `materiales-sin-esperar-${ancho}-15-en-kilos.png`, deKilos)
  await sinDesborde(log, 'la orden con la unidad que se pidió')
  await v.locator('#ocd-proveedor').click()
  await log.locator('[role="option"]').first().click()
  await deKilos.locator('[id^="ocd-precio-"]').first().fill('6')
  await deDiscos.locator('[id^="ocd-precio-"]').first().fill('15')
  await v.locator('input[name="motivo_para_seguir"]').fill('El proveedor cierra hoy y el área la necesita')
  await v.getByRole('button', { name: 'Emitir orden de compra' }).click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  const [oc] = await hasta(
    () => consulta(
      `select o.id::text, o.numero, o.aprobacion, d.cantidad::float8 as cantidad from public.ordenes_compra_materiales o
         join public.orden_compra_material_detalles d on d.orden_compra_id = o.id where d.material_id = $1`, [kilos.id]),
    (f) => f.length > 0,
  )
  comprobar(oc?.cantidad === 110 && (await unidad()) === 'KG por confirmar', `la ${oc?.numero} compra ${oc?.cantidad} y el material quedó en ${await unidad()}`)
  if (!oc) return

  if (oc.aprobacion === 'POR_APROBAR') await comoPuesto('gerencia', 'select public.aprobar_compra($1)', [oc.id])
  await comoPuesto('logistica', 'select public.programar_recojo($1, 10)', [oc.id])
  for (const f of ['marcar_compra_en_recojo', 'marcar_compra_recogida', 'marcar_compra_dejada_almacen']) await comoPuesto('conductor', `select public.${f}($1)`, [oc.id])
  const alm = await sesion('almacen', ancho)
  await ir(alm, '/almacen/kardex')
  const bloque = alm.locator('#por-validar form', { hasText: oc.numero })
  comprobar(/110 KG/.test(limpio(await bloque.innerText())), `Almacén lee 110 KG: «${limpio(await bloque.innerText()).slice(0, 220)}»`)
  await capturar(alm, `materiales-sin-esperar-${ancho}-16-llega-en-kilos.png`, bloque)
  await sinDesborde(alm, 'el kardex con la compra por validar')
  await bloque.getByRole('button', { name: /Validar/ }).click()
  await bloque.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  const [k] = await hasta(
    () => consulta(`select unidad_medida, saldo::float8 as saldo from public.v_kardex_almacen where material_id = $1`, [kilos.id]),
    (f) => f.length > 0,
  )
  comprobar(k?.unidad_medida === 'KG' && k.saldo === 110 && (await unidad()) === 'KG', `recibida, el kardex tiene ${k?.saldo} ${k?.unidad_medida} y la unidad queda en ${await unidad()}`)
}

// ------------------------------------------------------------ 9. La unidad cambió con la ventana abierta
async function cambioLaUnidad(ancho) {
  const clave = `${ancho}-${Date.now().toString(36).slice(-5).toUpperCase()}`
  const [m] = await consulta(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente)
     select $1, $2, m.categoria_id, m.unidad_medida_id, true from public.materiales m where m.id = $3
     returning id::text, codigo, descripcion, unidad_medida_id::text as und`,
    [`PRB-CAMBIA-${clave}`, `Perfil que cambia de unidad ${clave}`, material.id],
  )
  const [{ id: kg }] = await consulta(`select id::text from public.unidades_medida where codigo = 'KG'`)
  const rq = await pedido(`Perfil en kilos que Almacén cuenta a media orden (banco ${clave})`, [{ material_id: m.id, cantidad: 110, unidad_medida_id: kg }])
  await comoPuesto('requerimientos', `select public.validar_requerimiento($1::uuid, null)`, [rq.id])
  await haceDiezDias(rq.id)
  console.log(`\n— ${ancho} px · Almacén confirma UND con la orden del ${rq.numero} abierta en KG`)

  const log = await sesion('logistica', ancho)
  await ir(log, '/requerimientos/atencion')
  await filaDe(log, rq.numero).getByRole('link', { name: 'Generar OC' }).click()
  await log.waitForURL(/vista=comprar/, { timeout: 20000 })
  await conReact(log)
  await log.getByRole('button', { name: /Generar OC · 1 insumo/ }).click()
  const v = ventanaDe(log)
  await v.waitFor({ timeout: 10000 })
  const linea = v.locator('fieldset > div', { hasText: m.descripcion }).first()
  const cuantos = linea.locator('[id^="ocd-cant-"]')
  const emitir = v.getByRole('button', { name: 'Emitir orden de compra' })
  comprobar(/Cantidad \(KG\)/.test(limpio(await linea.innerText())) && (await cuantos.inputValue()) === '110', 'la ventana se abre con 110 KG')
  await v.locator('#ocd-proveedor').click()
  await log.locator('[role="option"]').first().click()
  await linea.locator('[id^="ocd-precio-"]').first().fill('6')
  await v.locator('input[name="motivo_para_seguir"]').fill('El proveedor cierra hoy y el área lo necesita')
  await comoPuesto('almacen', `select public.registrar_ingreso_con_unidad(gen_random_uuid(), $1::uuid, $2::uuid, 5, 'SALDO_INICIAL', 'Inventario del banco', null, 'PEN')`, [m.id, m.und])
  await emitir.click()
  const rechazo = v.locator('p:not([data-cambio-la-unidad])', { hasText: /la orden no salió/i })
  await rechazo.first().waitFor({ timeout: 30000 }).catch(() => {})
  await hasta(async () => ((await cuantos.inputValue()) === '' ? [1] : []), (f) => f.length > 0)
  comprobar(
    (await rechazo.count()) === 1 &&
      limpio(await linea.locator('[data-unidad-por-confirmar]').innerText().catch(() => '')) ===
        'La orden no salió. Se pidió en KG y este material se cuenta en UND: escribe la cantidad y el precio en UND.',
    `no sale y dice por qué, una vez y junto a la cantidad: «${limpio(await rechazo.first().innerText().catch(() => ''))}»`,
  )
  comprobar(
    limpio(await v.locator('[role="alert"][data-cambio-la-unidad]').textContent()) === 'La orden no salió: un material cambió de unidad.' && (await v.locator('[role="alert"]', { hasText: /\S/ }).count()) === 1,
    'al lector de pantalla se lo anuncia una sola vez',
  )
  const ordenes = () => consulta(`select o.numero, d.cantidad::float8 as cantidad from public.ordenes_compra_materiales o join public.orden_compra_material_detalles d on d.orden_compra_id = o.id where d.material_id = $1`, [m.id])
  comprobar((await ordenes()).length === 0, 'en la base no quedó ninguna orden de 110')
  const ahora = limpio(await linea.innerText())
  comprobar(/Cantidad \(UND\)/.test(ahora) && (await cuantos.inputValue()) === '', `la línea pasó a UND con la cantidad por escribir: «${ahora.slice(0, 200)}»`)
  comprobar(await emitir.isDisabled(), 'y sin escribirla no se puede volver a emitir')
  comprobar(await cuantos.evaluate((e) => e === document.activeElement), 'el cursor queda en la cantidad')
  const precio = linea.locator('[id^="ocd-precio-"]').first()
  const nota = await linea.locator('[data-unidad-por-confirmar]').getAttribute('id')
  comprobar((await precio.inputValue()) === '' && /Precio unitario por UND/.test(ahora), 'el precio por kilo tampoco vale por unidad: queda por escribir, y su etiqueta dice UND')
  comprobar((await precio.getAttribute('aria-describedby')) === nota && (await precio.getAttribute('aria-invalid')) === 'true', 'y el campo del precio lo dice también al lector de pantalla')
  comprobar(/El proveedor cierra hoy/.test(await v.locator('input[name="motivo_para_seguir"]').inputValue()) && !/Elige/.test(await v.locator('#ocd-proveedor').innerText()), 'el proveedor y el motivo siguen puestos')
  await capturar(log, `materiales-sin-esperar-${ancho}-17-cambio-la-unidad.png`, linea)
  await sinDesborde(log, 'la orden que pasó a otra unidad')
  await cuantos.fill('12')
  comprobar(
    (await rechazo.count()) === 0 && /Se pidió en KG y este material se cuenta en UND: escribe el precio en UND\./.test(limpio(await linea.innerText())),
    'al escribirla se va el rechazo y queda dicho que falta el precio',
  )
  comprobar((await precio.getAttribute('aria-describedby')) === nota && !(await precio.getAttribute('aria-invalid')), 'también en el campo del precio')
  await precio.fill('55')
  comprobar(/Se pidió en KG y este material se cuenta en UND: se compra en UND\./.test(limpio(await linea.innerText())), 'con los dos, dice en qué se compra')
  await emitir.click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  const [oc] = await hasta(ordenes, (f) => f.length > 0)
  comprobar(oc?.cantidad === 12, `escrita en UND, sale: la ${oc?.numero} compra ${oc?.cantidad} UND`)
}

// ------------------------------------------------------------ 9b. Y con dos materiales de una directa
async function cambianDosEnLaDirecta(ancho) {
  const clave = `${ancho}-${Date.now().toString(36).slice(-5).toUpperCase()}`
  const dos = await consulta(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente)
     select x.c, x.d, m.categoria_id, m.unidad_medida_id, true
       from public.materiales m, (values ($1, $2), ($3, $4)) x(c, d) where m.id = $5
     returning id::text, codigo, descripcion`,
    [`PRB-DOS-A-${clave}`, `Ángulo de la directa ${clave}`, `PRB-DOS-B-${clave}`, `Barra de la directa ${clave}`, material.id],
  )
  const [{ id: kg }] = await consulta(`select id::text from public.unidades_medida where codigo = 'KG'`)
  const rq = await pedido(`Ángulo en kilos (banco ${clave})`, [{ material_id: dos[0].id, cantidad: 110, unidad_medida_id: kg }])
  await comoPuesto('requerimientos', `select public.validar_requerimiento($1::uuid, null)`, [rq.id])
  console.log(`\n— ${ancho} px · Almacén pasa a KG los dos materiales de una OC directa abierta en UND`)
  const log = await sesion('logistica', ancho)
  await ir(log, '/compras/ordenes')
  await log.getByRole('button', { name: /Nueva OC directa/ }).first().click()
  const v = ventanaDe(log)
  await v.waitFor({ timeout: 20000 })
  await v.locator('#ocd-motivo').fill('Reposición que cambia de unidad (banco)')
  await v.locator('#ocd-proveedor').click()
  await log.locator('[role="option"]').first().click()
  await v.getByRole('button', { name: 'Agregar material' }).click()
  const linea = (i) => v.locator('fieldset > div', { has: log.locator('[id^="ocd-mat-"]') }).nth(i)
  const campo = (i, cual) => linea(i).locator(`[id^="ocd-${cual}-"]`).first()
  for (const i of [0, 1]) {
    await campo(i, 'cant').fill(String(10 + i * 15)) // antes de elegir el material: vale en la unidad del que se elige
    await linea(i).locator('[id^="ocd-mat-"]').first().click()
    await log.locator('input[type="search"]').last().fill(dos[i].codigo)
    await log.locator('[role="option"]', { hasText: dos[i].codigo }).first().click()
    await campo(i, 'precio').fill('6')
  }
  comprobar((await campo(0, 'cant').inputValue()) === '10' && (await campo(1, 'cant').inputValue()) === '25', 'lo escrito antes de elegir el material sigue puesto')
  const caja = v.locator('[data-abiertos-del-material]')
  await caja.waitFor({ timeout: 15000 }).catch(() => {})
  const dice = limpio(await caja.innerText().catch(() => ''))
  comprobar(dice.includes(rq.numero) && /lo pide \(110 KG\)/.test(dice), `lo ya pedido va en la unidad del RQ y no en la del catálogo: «${dice.slice(0, 190)}»`)
  for (const m of dos) await comoPuesto('almacen', `select public.registrar_ingreso_con_unidad(gen_random_uuid(), $1::uuid, $2::uuid, 5, 'SALDO_INICIAL', 'Inventario del banco', null, 'PEN')`, [m.id, kg])
  const emitir = v.getByRole('button', { name: 'Emitir orden de compra' })
  await emitir.click()
  const rechazos = v.locator('[data-unidad-por-confirmar]', { hasText: 'La orden no salió' })
  await rechazos.first().waitFor({ timeout: 30000 }).catch(() => {})
  const avisos = (await rechazos.allInnerTexts()).map(limpio)
  comprobar(
    avisos.length === 2 && avisos.every((a) => a === 'La orden no salió. Este material se cuenta en KG y estaba escrito en UND: escribe la cantidad y el precio en KG.'),
    `los dos lo dicen junto a su cantidad: «${avisos.join(' | ')}»`,
  )
  comprobar(
    limpio(await v.locator('[role="alert"][data-cambio-la-unidad]').textContent()) === 'La orden no salió: 2 materiales cambiaron de unidad.' && (await v.locator('[role="alert"]', { hasText: /\S/ }).count()) === 1,
    'y al lector de pantalla se lo anuncia una sola vez, con cuántos son',
  )
  const vacios = await Promise.all([campo(0, 'cant'), campo(1, 'cant'), campo(0, 'precio'), campo(1, 'precio')].map((c) => c.inputValue()))
  comprobar(vacios.every((x) => x === ''), 'con sus cantidades y precios por escribir')
  comprobar(await campo(0, 'cant').evaluate((e) => e === document.activeElement), 'el cursor queda en la primera')
  await capturar(log, `materiales-sin-esperar-${ancho}-18-cambian-dos.png`, linea(0))
  await sinDesborde(log, 'la directa con dos materiales que cambiaron')
  await campo(0, 'cant').fill('80')
  const quedan = limpio(await linea(1).innerText())
  comprobar(/Este material se cuenta en KG y estaba escrito en UND: escribe la cantidad y el precio en KG\./.test(quedan) && !/no salió/.test(quedan), 'al escribir una, la otra sigue diciendo qué le falta')
  await campo(0, 'precio').fill('7')
  // La X del material no borra lo escrito: vuelve a valer si se elige otro que va en KG.
  await linea(0).getByRole('button', { name: 'Quitar la selección' }).click()
  const puestos = async () => `${await campo(0, 'cant').inputValue()} · ${await campo(0, 'precio').inputValue()}`
  const sinMaterial = await puestos()
  await linea(0).locator('[id^="ocd-mat-"]').first().click()
  await log.locator('input[type="search"]').last().fill(dos[0].codigo)
  const opcion = log.locator('[role="option"]', { hasText: dos[0].codigo }).first()
  const detalle = limpio(await opcion.innerText())
  await opcion.click()
  comprobar(sinMaterial === '80 · 7' && (await puestos()) === '80 · 7', `quitar el material y volver a elegirlo no borra lo escrito (${sinMaterial}; ${await puestos()})`)
  comprobar(/ · KG/.test(detalle) && !/UND/.test(detalle), `y la lista ya lo dice en KG: «${detalle}»`)
  await campo(1, 'cant').fill('90')
  await campo(1, 'precio').fill('8')
  await emitir.click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  const lineas = await hasta(
    () => consulta(`select d.cantidad::float8 as c, d.precio_unitario::float8 as p from public.orden_compra_material_detalles d where d.material_id = any($1::uuid[]) order by d.cantidad`, [dos.map((m) => m.id)]),
    (f) => f.length > 0,
  )
  comprobar(JSON.stringify(lineas) === JSON.stringify([{ c: 80, p: 7 }, { c: 90, p: 8 }]), `sale una sola orden con lo escrito en KG: ${JSON.stringify(lineas)}`)
}

// ------------------------------------------------------------ 7. «Llegó material» y el ingreso general
async function llegoMaterial(ancho, numeros) {
  console.log(`— ${ancho} px · Almacén: «Llegó material» y el ingreso general`)
  const alm = await sesion('almacen', ancho)
  await ir(alm, `/almacen/inventario?q=${encodeURIComponent(material.codigo)}`)
  let fila = alm.locator(`tr[data-material="${material.codigo}"]`).first()
  comprobar((await fila.count()) === 1, `el inventario muestra el ${material.codigo}`)
  // En la búsqueda de todas las familias se consulta; se ajusta en la suya.
  const irFamilia = fila.locator('[data-ir-familia]')
  if (await irFamilia.count()) {
    await irFamilia.first().click()
    await alm.waitForURL(/familia=/, { timeout: 20000 })
    await conReact(alm)
    fila = alm.locator(`tr[data-material="${material.codigo}"]`).first()
    await fila.waitFor({ timeout: 15000 }).catch(() => {})
  }
  if (await fila.count()) {
    await fila.getByRole('button', { name: /^Subir 1 de / }).click()
    await alm.locator('[data-barra-de-cambios]').getByRole('button', { name: 'Guardar', exact: true }).click()
    const v = ventanaDe(alm)
    await v.waitFor({ timeout: 10000 })
    await v.getByLabel(/^Llegó material/).check()
    const aviso = v.locator('[data-abiertos-del-material]')
    await aviso.waitFor({ timeout: 15000 }).catch(() => {})
    const abiertos = await avisaLoAbierto(aviso, numeros)
    comprobar(abiertos.ok && /en Atención/.test(abiertos.dice), `«Llegó material» avisa del RQ abierto: «${abiertos.dice}»`)
    await capturar(alm, `materiales-sin-esperar-${ancho}-10-llego-material.png`, aviso)
    await alm.keyboard.press('Escape')
    await v.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
  }

  await ir(alm, '/almacen/kardex')
  await alm.getByRole('button', { name: 'Registrar ingreso' }).first().click()
  const v = ventanaDe(alm)
  await v.waitFor({ timeout: 10000 })
  await v.locator('#ing-material').fill(material.codigo)
  const aviso = v.locator('[data-abiertos-del-material]')
  await aviso.waitFor({ timeout: 15000 }).catch(() => {})
  const abiertos = await avisaLoAbierto(aviso, numeros)
  comprobar(abiertos.ok, `el ingreso general avisa del RQ abierto: «${abiertos.dice}»`)
  await capturar(alm, `materiales-sin-esperar-${ancho}-11-ingreso-general.png`, aviso)
  await sinDesborde(alm, 'Kardex con el ingreso abierto')
  await alm.keyboard.press('Escape')
  await v.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
}

try {
  for (const ancho of ANCHOS) {
    const { tarde, atender } = porAncho.get(ancho)
    await almacenSinValidacion(ancho, tarde)
    await validarDespues(ancho, tarde)
    const oc = await comprarSinRevision(ancho, atender)
    await revisarTarde(ancho, atender, oc)
    await compraAMedias(ancho, porAncho.get(ancho).parcial)
    await listoSinRevisar(ancho, porAncho.get(ancho).listo, porAncho.get(ancho).ocListo)
    const abiertos = [deHoy.numero, ...[...porAncho.values()].flatMap((x) => [x.tarde.numero, x.atender.numero])]
    await compraDirecta(ancho, abiertos)
    await llegoMaterial(ancho, abiertos)
    await comprarEnLoPedido(ancho)
    await cambioLaUnidad(ancho)
    await cambianDosEnLaDirecta(ancho)
  }
} finally {
  for (const { contexto } of abiertas.values()) await contexto.close()
  await navegador.close()
  await base.end()
}

comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 5).join(' | ')}` : ''}`)
console.log(fallas.length === 0 ? '\nTODO EN VERDE' : `\n${fallas.length} FALLAS:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
