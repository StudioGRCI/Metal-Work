/**
 * Las etapas de una OT que no se borran solas y el material comprado con otro
 * (migración 20270111200000), con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Diseño tiene la misma OT abierta en dos pestañas. En una agrega «Corte» y
 *      en la otra, abierta desde antes, «Armado»: la segunda no entra, dice qué se
 *      agregó y ofrece solo «Ver cómo están ahora». Desde ahí se ven las dos, el
 *      cursor vuelve al botón y «Armado» entra sin quitar «Corte». En 1440 y en 390.
 *   2. La pestaña que se pone al día sola con el formulario abierto sigue sabiendo
 *      qué etapas tenía a la vista: no quita la que llegó mientras se escribía.
 *   3. Administración programa una etapa mientras Diseño la quita: no se quita.
 *   4. Logística compra otra marca. Diseño y Gerencia ven lo pedido «Con
 *      reemplazo», con lo comprado justo debajo; no «Sin pedir». En 1440 y en 390.
 *
 * Arma sus propios datos ficticios (QA_EDP_…), que se quedan: la OT, el RQ y la
 * OC llevan número y no se borran. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), BANCO_BASE (mw_demo), CAPTURAS, BANCO_CHROMIUM.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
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
const nuevoId = async () => (await uno('select gen_random_uuid() as id')).id

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

/** Corre `sql` con la sesión del puesto `quien` y el rol authenticated. */
async function como(quien, sql, valores = []) {
  const { id } = await uno('select id from public.usuarios where correo = $1', [`${quien}.local@metalwork.test`])
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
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

// ------------------------------------------------------------------ armazón
const sello = Date.now().toString().slice(-6)
const area = async (codigo) => (await uno('select id from public.areas where codigo = $1', [codigo])).id
const [dis, mtz, prd] = [await area('DIS'), await area('MTZ'), await area('PRD')]

const cliente = (
  await uno(
    `insert into public.clientes (tipo_documento, numero_documento, razon_social)
     select 'RUC', n::text, 'CLIENTE DE PRUEBA QA ETAPAS S.A.C.' from generate_series(20999711000::bigint, 20999711099::bigint) n where public.ruc_es_valido(n::text) limit 1
     on conflict (tipo_documento, numero_documento) do update set razon_social = excluded.razon_social returning id`,
  )
).id
/** Una OT con etapas propias, todavía sin ninguna. */
const ordenSinEtapas = (prefijo) =>
  uno(
    `insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
     values (gen_random_uuid(), $1, $2, (select id from public.sedes where activo order by creado_en limit 1), 'FABRICACION', 'NORMAL',
             'Prueba del banco: la misma OT en dos pestañas', 'APROBADA') returning id, numero`,
    [`${prefijo}${sello.slice(-4)}-2099`, cliente],
  )
/** La misma, con «Planos de fabricación», de Diseño, al 40 %. */
async function ordenConPlanos(prefijo) {
  const ot = await ordenSinEtapas(prefijo)
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [
    ot.id, JSON.stringify([{ id: await nuevoId(), nombre: 'Planos de fabricación', area_id: dis, peso_pct: 40 }]), '[]',
  ])
  return ot
}
const etapasDe = async (ot) =>
  (await consulta('select nombre, peso_pct::float as peso from public.ot_etapas where orden_id = $1 order by orden_secuencia', [ot.id]))
    .map((e) => `${e.nombre} ${e.peso}`).join(', ')

// ------------------------------------------------------------------ navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(quien, ancho = 1440) {
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2, hasTouch: ancho < 768, timezoneId: 'America/Lima',
  })
  const errores = []
  const abrir = async () => {
    const pagina = await contexto.newPage()
    pagina.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
    })
    pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
    return pagina
  }
  const pagina = await abrir()
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', `${quien}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${quien}`)
  return { pagina, abrir, contexto, errores }
}
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
}
const capturar = (pagina, nombre) => pagina.screenshot({ path: `${CAPTURAS}/${nombre}.png`, fullPage: true, caret: 'initial' })
const desborda = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const formularioDe = (pagina) => pagina.locator('form').filter({ hasText: /Editar o agregar etapas|Definir etapas de esta OT/ })
const lapizDe = (pagina) => pagina.getByRole('button', { name: 'Editar o agregar etapa' })
const conElCursor = (pagina) => pagina.evaluate(() => (document.activeElement?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200))

async function abrirFormulario(pagina, ot) {
  await ir(pagina, `/ordenes/${ot.id}?vista=etapas`)
  await lapizDe(pagina).click()
  await formularioDe(pagina).waitFor({ timeout: 15000 })
}
/** Suma una etapa al final del formulario abierto. */
async function sumar(pagina, nombre, areaId, peso) {
  const formulario = formularioDe(pagina)
  const n = await formulario.locator('input[id^="nombre-"]').count()
  await formulario.getByRole('button', { name: '+ Agregar etapa' }).click()
  await formulario.locator('input[id^="nombre-"]').nth(n).fill(nombre)
  await formulario.locator('select[id^="area-"]').nth(n).selectOption(areaId)
  await formulario.locator('input[id^="peso-"]').nth(n).fill(String(peso))
}
const guardar = (pagina) => formularioDe(pagina).getByRole('button', { name: 'Guardar etapas' }).click()
/** Espera a que el formulario se cierre (guardó) o diga por qué no. */
async function desenlace(pagina) {
  await Promise.race([
    formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {}),
    formularioDe(pagina).locator('[role="alert"]').waitFor({ timeout: 20000 }).catch(() => {}),
  ])
  return limpio(await formularioDe(pagina).locator('[role="alert"]').innerText({ timeout: 500 }).catch(() => ''))
}

// ------------------------------------------------ 1. La misma OT en dos pestañas
for (const [ancho, prefijo] of [[1440, '5'], [390, '6']]) {
  const ot = await ordenConPlanos(prefijo)
  const { pagina: vieja, abrir, contexto, errores } = await entrar('diseno', ancho)
  await abrirFormulario(vieja, ot)
  const otra = await abrir()
  await abrirFormulario(otra, ot)
  await sumar(otra, 'Corte', mtz, 35)
  await guardar(otra)
  await desenlace(otra)
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 35', `a ${ancho}: la otra pestaña guarda «Corte»`)
  comprobar((await conElCursor(otra)) === 'Editar o agregar etapa', `a ${ancho}: guardado, el cursor vuelve a «Editar o agregar etapa» (${await conElCursor(otra)})`)
  comprobar(
    (await otra.locator('[role="status"]').allInnerTexts()).some((t) => /etapa/i.test(t) && !/necesita/i.test(t)),
    `a ${ancho}: y una región dice que quedó (${(await otra.locator('[role="status"]').allInnerTexts()).map(limpio).filter(Boolean).join(' / ')})`,
  )

  await sumar(vieja, 'Armado', prd, 20)
  await guardar(vieja)
  const rechazo = await desenlace(vieja)
  comprobar(
    rechazo.includes(`Las etapas de la OT ${ot.numero} cambiaron mientras las editabas: se agregó «Corte» (35 %). Lo tuyo no se guardó.`),
    `a ${ancho}: la pestaña vieja no guarda y dice qué se agregó («${rechazo}»)`,
  )
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 35', `a ${ancho}: «Corte» sigue en la base (${await etapasDe(ot)})`)
  comprobar((await conElCursor(vieja)).startsWith('Las etapas de la OT'), `a ${ancho}: el cursor va al aviso`)
  const formulario = formularioDe(vieja)
  comprobar(
    (await formulario.getByRole('button', { name: 'Guardar etapas' }).count()) === 0 && (await formulario.getByRole('button', { name: 'Cancelar' }).count()) === 0,
    `a ${ancho}: ya no ofrece guardar encima`,
  )
  comprobar((await formulario.locator('input[id^="nombre-"]').nth(1).inputValue()) === 'Armado', `a ${ancho}: lo escrito sigue a la vista para anotarlo`)
  comprobar((await desborda(vieja)) <= 0, `a ${ancho}: con el aviso la pantalla no se desliza de costado`)
  await capturar(vieja, `1-cambiaron-${ancho}`)
  await formulario.screenshot({ path: `${CAPTURAS}/1-cambiaron-${ancho}-formulario.png` })

  await formulario.getByRole('button', { name: 'Ver cómo están ahora' }).click()
  await formulario.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const main = limpio(await vieja.locator('main').innerText())
  comprobar(main.includes('Corte') && main.includes('Planos de fabricación') && !main.includes('Armado'), `a ${ancho}: «Ver cómo están ahora» muestra las dos etapas de la OT`)
  comprobar((await conElCursor(vieja)) === 'Editar o agregar etapa', `a ${ancho}: y deja el cursor en «Editar o agregar etapa»`)
  await capturar(vieja, `1-como-estan-ahora-${ancho}`)
  await lapizDe(vieja).click()
  await sumar(vieja, 'Armado', prd, 20)
  await guardar(vieja)
  comprobar((await desenlace(vieja)) === '', `a ${ancho}: con la pantalla al día, entra`)
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 35, Armado 20', `a ${ancho}: quedan las tres (${await etapasDe(ot)})`)
  comprobar(errores.length === 0, `a ${ancho}: sin errores de consola ${errores.join(' | ')}`)
  await contexto.close()
}

// La primera vez es igual: las dos pestañas con la OT todavía sin etapas.
{
  const ot = await ordenSinEtapas('3')
  const { pagina: vieja, abrir, contexto, errores } = await entrar('diseno', 390)
  const otra = await abrir()
  for (const p of [vieja, otra]) {
    await ir(p, `/ordenes/${ot.id}?vista=etapas`)
    await formularioDe(p).waitFor({ timeout: 15000 })
  }
  await sumar(otra, 'Corte', mtz, 35)
  await guardar(otra)
  await lapizDe(otra).waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await etapasDe(ot)) === 'Corte 35', `sin etapas: la primera que guarda, entra (${await etapasDe(ot)})`)
  comprobar((await conElCursor(otra)) === 'Editar o agregar etapa', `sin etapas: y el cursor va a «Editar o agregar etapa» (${await conElCursor(otra)})`)
  await sumar(vieja, 'Armado', prd, 20)
  await guardar(vieja)
  comprobar((await desenlace(vieja)).includes('se agregó «Corte» (35 %)'), 'sin etapas: la segunda no guarda encima y dice qué hay')
  comprobar((await etapasDe(ot)) === 'Corte 35', 'sin etapas: «Corte» sigue')
  await formularioDe(vieja).getByRole('button', { name: 'Ver cómo están ahora' }).click()
  await lapizDe(vieja).waitFor({ timeout: 20000 }).catch(() => {})
  comprobar(limpio(await vieja.locator('main').innerText()).includes('Corte') && (await conElCursor(vieja)) === 'Editar o agregar etapa', 'sin etapas: se ve «Corte» y el cursor va al botón')
  comprobar(errores.length === 0, `sin etapas: sin errores de consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. La página se pone al día con el formulario abierto
{
  const ot = await ordenConPlanos('4')
  const { pagina, contexto, errores } = await entrar('diseno')
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Armado', prd, 20)
  const planos = (await consulta('select id, nombre, area_id, peso_pct from public.ot_etapas where orden_id = $1', [ot.id]))[0]
  const corte = await nuevoId()
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [
    ot.id, JSON.stringify([planos, { id: corte, nombre: 'Corte', area_id: mtz, peso_pct: 10 }]), JSON.stringify([planos]),
  ])
  // Volver a la pestaña tras más de 30 s la pone al día sola (RefrescoAlVolver),
  // salvo con el cursor en un campo: aquí se deja fuera.
  await pagina.evaluate(() => {
    document.activeElement?.blur()
    window.__oculta = true
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__oculta ? 'hidden' : 'visible') })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await pagina.waitForTimeout(31_000)
  const alDia = pagina.waitForResponse((r) => r.request().headers()['rsc'] === '1' && r.url().includes(ot.id), { timeout: 15000 }).then(() => true, () => false)
  await pagina.evaluate(() => { window.__oculta = false; document.dispatchEvent(new Event('visibilitychange')) })
  comprobar(await alDia, 'al volver a la pestaña, la página se pone al día con el formulario abierto')
  await pagina.waitForTimeout(1500)
  comprobar((await formularioDe(pagina).locator('input[id^="nombre-"]').nth(1).inputValue()) === 'Armado', 'y no se lleva lo escrito')
  await guardar(pagina)
  const rechazo = await desenlace(pagina)
  comprobar(rechazo.includes('se agregó «Corte» (10 %)'), `guardar después no quita «Corte»: lo dice («${rechazo.slice(0, 120)}»)`)
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 10', `en la base sigue «Corte» (${await etapasDe(ot)})`)
  comprobar(errores.length === 0, `sin errores de consola al ponerse al día ${errores.join(' | ')}`)

  // ------------------------------------------------ 3. Administración programa la que Diseño quita
  await formularioDe(pagina).getByRole('button', { name: 'Ver cómo están ahora' }).click()
  await formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  await lapizDe(pagina).click()
  await como('administracion', 'select public.programar_etapa_administracion($1, current_date + 2, current_date + 9)', [corte])
  await formularioDe(pagina).getByRole('button', { name: /^Quitar/ }).nth(1).click()
  await guardar(pagina)
  const programada = await desenlace(pagina)
  comprobar(programada.includes('Administración programó las fechas de «Corte», que ibas a quitar'), `la etapa recién programada no se quita (${programada.slice(0, 160)})`)
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 10', 'y sigue en la base con sus fechas')
  await contexto.close()
}

// ------------------------------------------------ 4. Otra marca
const codigo = `QA_EDP_${sello}`
const und = (await uno(`select id from public.unidades_medida where codigo = 'UND'`)).id
const cat = (await uno(`select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)).id
const material = {}
for (const [clave, nombre] of [['plancha', `Plancha LAF 2 mm QA ${sello}`], ['otra', `Plancha LAF 2 mm importada QA ${sello}`], ['disco', `Disco de corte QA ${sello}`]]) {
  material[clave] = await uno(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo)
     values ($1, $2, $3, $4, false, true) returning id, codigo, descripcion`,
    [`QA-EDP-${sello}-${clave.slice(0, 1).toUpperCase()}`, nombre, cat, und],
  )
}
await como('diseno', 'select public.guardar_material_codigo(null, $1, $2, 7, null, null)', [codigo, material.plancha.id])
await como('diseno', 'select public.guardar_material_codigo(null, $1, $2, 2, null, null)', [codigo, material.disco.id])
const rq = await nuevoId()
await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Trabajo de prueba del banco', null, $4::jsonb)`, [
  rq, mtz, codigo, JSON.stringify([{ material_id: material.plancha.id, cantidad: 7 }]),
])
await como('almacen', 'select public.rq_revisar_stock($1, $2::jsonb, null)', [rq, JSON.stringify([{ item: 1, en_stock: 0 }])])
const proveedor = (
  await uno(
    `insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
     select n::text, 'PROVEEDOR DE PRUEBA QA ETAPAS', 'Av. Argentina 457, Lima', '999 333 447'
       from generate_series(20999712000::bigint, 20999712099::bigint) n where public.ruc_es_valido(n::text) limit 1
     on conflict (tipo_documento, numero_documento) do update set activo = true returning id`,
  )
).id
const oc = await nuevoId()
const { id: insumo } = await uno('select id from public.requerimiento_lineas where requerimiento_id = $1', [rq])
await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, null, null, 'CONTADO', 0, 'PEN', true)`, [
  oc, JSON.stringify([{ material_id: material.otra.id, cantidad: 7, precio: 10, insumos: [insumo] }]), proveedor,
])

/** Las filas de la comparación, en su orden: el código del material y su texto. */
const filas = (pagina) =>
  pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((tr) => ({ material: tr.dataset.material, texto: tr.innerText.replace(/\s+/g, ' ').trim() })))
const PANTALLAS = [['diseno', '/diseno/codigo'], ['gerencia', '/codigos-internos/detalle']]
const enMateriales = (ruta) => `${ruta}?${new URLSearchParams({ codigo, vista: 'materiales' })}`
for (const ancho of [1440, 390]) {
  await Promise.all(PANTALLAS.map(async ([quien, ruta]) => {
    const { pagina, contexto, errores } = await entrar(quien, ancho)
    await ir(pagina, enMateriales(ruta))
    const lista = await filas(pagina)
    const i = lista.findIndex((f) => f.material === material.plancha.codigo)
    const pedida = lista[i]?.texto ?? ''
    const puesta = lista[i + 1]
    comprobar(pedida.includes('Con reemplazo') && !pedida.includes('Sin pedir'), `${quien} a ${ancho}: lo pedido dice «Con reemplazo», no «Sin pedir» (${pedida})`)
    comprobar(pedida.includes(`Se compró ${material.otra.descripcion} en su lugar.`), `${quien} a ${ancho}: y dice qué se compró en su lugar`)
    comprobar(
      puesta?.material === material.otra.codigo && puesta.texto.includes(`En lugar de ${material.plancha.descripcion}.`) && puesta.texto.includes('Reemplazo') && !puesta.texto.includes('Fuera de la lista'),
      `${quien} a ${ancho}: justo debajo, la otra marca, «En lugar de…» (${puesta?.texto})`,
    )
    comprobar(/\b7\b/.test(puesta?.texto.replace(material.otra.descripcion, '').replace(material.plancha.descripcion, '') ?? ''), `${quien} a ${ancho}: con sus 7 compradas`)
    comprobar(lista.find((f) => f.material === material.disco.codigo)?.texto.includes('Sin pedir'), `${quien} a ${ancho}: lo que nadie pidió sigue «Sin pedir»`)
    comprobar((await desborda(pagina)) <= 0, `${quien} a ${ancho}: la pantalla no se desliza de costado`)
    comprobar(errores.length === 0, `sin errores de consola como ${quien} a ${ancho} ${errores.join(' | ')}`)
    await capturar(pagina, `4-otra-marca-${quien}-${ancho}`)
    const tarjeta = pagina.locator('div').filter({ has: pagina.locator('tr[data-material]') }).filter({ hasText: 'contra lo comprado y lo salido' }).last()
    await tarjeta.screenshot({ path: `${CAPTURAS}/4-otra-marca-${quien}-${ancho}-tarjeta.png` })
    await contexto.close()
  }))
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} falla(s):\n - ${fallas.join('\n - ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
