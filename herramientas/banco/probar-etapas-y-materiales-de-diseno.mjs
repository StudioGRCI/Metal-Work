/**
 * Las tres cuentas de Diseño de la migración 20270111100000, con clic real y la
 * cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Diseño abre una OT con etapas propias y guarda su plan por partes: una
 *      etapa de 40 % con tres toques (un envío), la pantalla dice lo que falta
 *      contemplar, y después suma otra hasta el 100 %. Pasarse no se puede. Una
 *      segunda OT se guarda desde el teléfono.
 *   2. Logística compra en una sola OC las planchas de dos códigos. Diseño abre
 *      el primero y ve su lista comprada, con su parte y no la del otro; Gerencia
 *      ve lo mismo en la ficha del código.
 *   3. Un código con una etapa vencida y cuatro actividades vencidas dentro dice
 *      «1 vencida» en Diseño (su lista y su ficha, arriba y en la tarjeta), en la
 *      ficha que ve Gerencia, en Seguimiento (Almacén) y en Tiempos de entrega
 *      (Recursos Humanos), en 1440 y en 390.
 *
 * Arma sus propios datos ficticios (QA_EYM_…), que se quedan: la OT, los RQ y la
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

// Dos OT con etapas propias: sin unidad ni cotización, Diseño arma su plan en la orden.
const cliente = (
  await uno(
    `insert into public.clientes (tipo_documento, numero_documento, razon_social)
     select 'RUC', n::text, 'CLIENTE DE PRUEBA QA ETAPAS S.A.C.' from generate_series(20999711000::bigint, 20999711099::bigint) n where public.ruc_es_valido(n::text) limit 1
     on conflict (tipo_documento, numero_documento) do update set razon_social = excluded.razon_social returning id`,
  )
).id
const ots = {}
for (const [clave, prefijo] of [['monitor', '7'], ['telefono', '8']]) {
  ots[clave] = (
    await uno(
      `insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
       values (gen_random_uuid(), $1, $2, (select id from public.sedes where activo order by creado_en limit 1), 'FABRICACION', 'NORMAL',
               'Prueba del banco: etapas por partes', 'APROBADA') returning id, numero`,
      [`${prefijo}${sello.slice(-4)}-2099`, cliente],
    )
  )
}

// Dos códigos, un RQ de cada uno, y una sola OC de Logística para los dos.
const [codigoA, codigoB, codigoV] = [`QA_EYM_A_${sello}`, `QA_EYM_B_${sello}`, `QA_EYM_V_${sello}`]
const und = (await uno(`select id from public.unidades_medida where codigo = 'UND'`)).id
const cat = (await uno(`select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)).id
const material = {}
for (const [clave, nombre] of [['plancha', `Plancha LAF 2 mm QA ${sello}`], ['disco', `Disco de corte QA ${sello}`]]) {
  material[clave] = await uno(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo)
     values ($1, $2, $3, $4, false, true) returning id, codigo`,
    [`QA-EYM-${sello}-${clave.slice(0, 1).toUpperCase()}`, nombre, cat, und],
  )
}
const rq = {}
for (const [clave, areaId, codigo, lineas] of [
  ['a', mtz, codigoA, [{ material_id: material.plancha.id, cantidad: 4 }]],
  ['b', prd, codigoB, [{ material_id: material.plancha.id, cantidad: 3 }, { material_id: material.disco.id, cantidad: 2 }]],
]) {
  rq[clave] = (await uno('select gen_random_uuid() as id')).id
  await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Trabajo de prueba del banco', null, $4::jsonb)`, [
    rq[clave], areaId, codigo, JSON.stringify(lineas),
  ])
  await como('almacen', 'select public.rq_revisar_stock($1, $2::jsonb, null)', [
    rq[clave], JSON.stringify(lineas.map((_, i) => ({ item: i + 1, en_stock: 0 }))),
  ])
}
const proveedor = (
  await uno(
    `insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
     select n::text, 'PROVEEDOR DE PRUEBA QA ETAPAS', 'Av. Argentina 457, Lima', '999 333 447'
       from generate_series(20999712000::bigint, 20999712099::bigint) n where public.ruc_es_valido(n::text) limit 1
     on conflict (tipo_documento, numero_documento) do update set activo = true returning id`,
  )
).id
const insumo = async (clave, item) =>
  (await uno('select id from public.requerimiento_lineas where requerimiento_id = $1 and item = $2', [rq[clave], item])).id
const oc = (await uno('select gen_random_uuid() as id')).id
await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, null, null, 'CONTADO', 0, 'PEN', true)`, [
  oc,
  JSON.stringify([
    { material_id: material.plancha.id, cantidad: 7, precio: 10, insumos: [await insumo('a', 1), await insumo('b', 1)] },
    { material_id: material.disco.id, cantidad: 2, precio: 6, insumos: [await insumo('b', 2)] },
  ]),
  proveedor,
])
comprobar(
  (await uno('select codigo_interno is null as si from public.ordenes_compra_materiales where id = $1', [oc])).si,
  'la OC junta dos códigos: no lleva uno propio',
)
await como('diseno', 'select public.guardar_material_codigo(null, $1, $2, 4, null, null)', [codigoA, material.plancha.id])

// Una etapa vencida con cuatro actividades vencidas dentro. Las fechas pasadas no
// se pueden cargar desde la pantalla: se ponen a mano.
const { id: diseno } = await uno(`select id from public.usuarios where correo = 'diseno.local@metalwork.test'`)
const etapaV = (
  await uno(
    `insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por)
     values ($1, 1, 'Habilitado', $2, current_date - 30, current_date - 6, $3) returning id`,
    [codigoV, mtz, diseno],
  )
).id
await consulta(
  `insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, padre_id, de_area, creado_por)
   select $1, 1 + n, 'Actividad ' || n, $2, current_date - 30, current_date - 6 - n, $3, true, $4 from generate_series(1, 4) n`,
  [codigoV, mtz, etapaV, diseno],
)

// ------------------------------------------------------------------ navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(quien, ancho = 1440) {
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2, hasTouch: ancho < 768, timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', `${quien}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${quien}`)
  return { pagina, contexto, errores }
}
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
}
const capturar = (pagina, nombre) => pagina.screenshot({ path: `${CAPTURAS}/${nombre}.png`, fullPage: true, caret: 'initial' })
const desborda = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const conCodigo = (ruta, codigo, vista) => `${ruta}?${new URLSearchParams({ codigo, ...(vista ? { vista } : {}) })}`

/** Llena la etapa `n` (desde 0) del formulario. */
async function llenar(formulario, n, nombre, areaId, peso) {
  await formulario.locator('input[id^="nombre-"]').nth(n).fill(nombre)
  await formulario.locator('select[id^="area-"]').nth(n).selectOption(areaId)
  await formulario.locator('input[id^="peso-"]').nth(n).fill(String(peso))
}
const etapasDe = (ot) => consulta('select nombre, peso_pct::float as peso from public.ot_etapas where orden_id = $1 order by orden_secuencia', [ot.id])

// ------------------------------------------------ 1. Diseño guarda el plan por partes
{
  const { pagina, contexto, errores } = await entrar('diseno')
  let envios = 0
  pagina.on('request', (r) => { if (r.method() === 'POST' && r.headers()['next-action'] && (r.postData() ?? '').includes('Planos de fabricaci')) envios += 1 })
  await ir(pagina, `/ordenes/${ots.monitor.id}?vista=etapas`)
  const formulario = pagina.locator('form').filter({ hasText: 'Definir etapas de esta OT' })
  await formulario.waitFor({ timeout: 15000 })
  comprobar(limpio(await formulario.innerText()).includes('Puedes guardar por partes'), 'la pantalla promete guardar por partes')
  await formulario.getByRole('button', { name: '+ Agregar etapa' }).click()
  await llenar(formulario, 0, 'Planos de fabricación', dis, 40)
  comprobar(limpio(await formulario.innerText()).includes('falta contemplar 60 %'), 'con 40 % dice que falta contemplar 60 %')
  const guardar = formulario.getByRole('button', { name: 'Guardar etapas' })
  comprobar(await guardar.isEnabled(), '«Guardar etapas» está encendido con menos de 100 %')
  await capturar(pagina, '1-etapas-por-partes-formulario-1440')
  // Tres toques en el mismo instante: sale un solo envío.
  await guardar.evaluate((b) => { b.click(); b.click(); b.click() })
  const lista = pagina.getByText('Falta contemplar:')
  await Promise.race([
    lista.waitFor({ timeout: 20000 }).catch(() => {}),
    formulario.locator('[role="alert"]').waitFor({ timeout: 20000 }).catch(() => {}),
  ])
  const rechazo = limpio(await formulario.locator('[role="alert"]').innerText({ timeout: 500 }).catch(() => ''))
  await capturar(pagina, '1-etapas-por-partes-guardado-1440')
  let en = await etapasDe(ots.monitor)
  comprobar(en.length === 1 && en[0].peso === 40, `la base guardó la etapa de 40 %${rechazo && ` (la pantalla dijo: «${rechazo}»)`}`)
  comprobar(envios === 1, `tres toques, un solo envío (${envios})`)
  if (en.length === 1) {
    comprobar(limpio(await pagina.locator('main').innerText()).includes('Falta contemplar: 60 %'), 'la lista dice «Falta contemplar: 60 %»')
    await pagina.getByRole('button', { name: 'Editar o agregar etapa' }).click()
    const editar = pagina.locator('form').filter({ hasText: 'Editar o agregar etapas' })
    await editar.getByRole('button', { name: '+ Agregar etapa' }).click()
    await llenar(editar, 1, 'Armado de estructura', prd, 70)
    comprobar(
      limpio(await editar.innerText()).includes('Las etapas suman 110 %') && (await editar.getByRole('button', { name: 'Guardar etapas' }).isDisabled()),
      'con 110 % lo dice y no deja guardar',
    )
    await editar.locator('input[id^="peso-"]').nth(1).fill('60')
    await editar.getByRole('button', { name: 'Guardar etapas' }).click()
    // La lista vuelve con la página puesta al día: el formulario dice casi lo mismo.
    await pagina.getByRole('button', { name: 'Editar o agregar etapa' }).waitFor({ timeout: 20000 }).catch(() => {})
    await capturar(pagina, '1-etapas-por-partes-completas-1440')
    en = await etapasDe(ots.monitor)
    comprobar(en.map((e) => `${e.nombre}:${e.peso}`).join(',') === 'Planos de fabricación:40,Armado de estructura:60', 'la segunda etapa completa el 100 %')
    comprobar(limpio(await pagina.locator('main').innerText()).includes('El 100 % está contemplado'), 'y la pantalla lo dice: «El 100 % está contemplado»')
  }
  comprobar(errores.length === 0, `sin errores de consola como Diseño ${errores.join(' | ')}`)
  await contexto.close()
}
{
  const { pagina, contexto, errores } = await entrar('diseno', 390)
  await ir(pagina, `/ordenes/${ots.telefono.id}?vista=etapas`)
  const formulario = pagina.locator('form').filter({ hasText: 'Definir etapas de esta OT' })
  await formulario.getByRole('button', { name: '+ Agregar etapa' }).click()
  await llenar(formulario, 0, 'Planos de fabricación', dis, 25)
  await formulario.getByRole('button', { name: 'Guardar etapas' }).click()
  await Promise.race([
    pagina.getByText('Falta contemplar:').waitFor({ timeout: 20000 }).catch(() => {}),
    formulario.locator('[role="alert"]').waitFor({ timeout: 20000 }).catch(() => {}),
  ])
  await capturar(pagina, '1-etapas-por-partes-guardado-390')
  const en = await etapasDe(ots.telefono)
  comprobar(en.length === 1 && en[0].peso === 25, 'desde el teléfono también guarda una parte (25 %)')
  comprobar((await desborda(pagina)) <= 0, 'en 390 la pantalla no se desliza de costado')
  comprobar(errores.length === 0, `sin errores de consola en el teléfono ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. Lo comprado de la OC que junta dos códigos
/** Las celdas del material en la comparación: su nombre, Diseño, Comprado y Salió. */
const celdas = async (pagina, codigo) => {
  const fila = pagina.locator(`tr[data-material="${codigo}"]`).first()
  if ((await fila.count()) === 0) return null
  return (await fila.locator('td').allInnerTexts()).map(limpio)
}
await Promise.all([
  ['diseno', '/diseno/codigo', 1440], ['diseno', '/diseno/codigo', 390],
  ['gerencia', '/codigos-internos/detalle', 1440], ['gerencia', '/codigos-internos/detalle', 390],
].map(async ([quien, ruta, ancho]) => {
  const { pagina, contexto, errores } = await entrar(quien, ancho)
  await ir(pagina, conCodigo(ruta, codigoA, 'materiales'))
  const a = await celdas(pagina, material.plancha.codigo)
  comprobar(a?.[1] === '4' && a?.[2]?.startsWith('4 ') && a[2].includes('100'), `${quien} a ${ancho}: el código A lleva 4 planchas y 4 compradas (${a?.slice(1, 3).join(' / ')})`)
  comprobar((await celdas(pagina, material.disco.codigo)) === null, `${quien} a ${ancho}: los discos del otro código no salen en el A`)
  comprobar((await desborda(pagina)) <= 0, `${quien} a ${ancho}: la pantalla no se desliza de costado`)
  // La «i» de la tarjeta dice qué cuenta «Comprado».
  const tarjeta = pagina.locator('div').filter({ has: pagina.locator('table') }).filter({ hasText: 'contra lo comprado y lo salido' }).last()
  await tarjeta.locator('button[aria-expanded]').first().click()
  await pagina.getByText('de una OC que junta varios códigos va solo la parte de este').waitFor({ timeout: 5000 }).catch(() => {})
  comprobar(limpio(await tarjeta.innerText()).includes('va solo la parte de este, en proporción a lo que le faltaba'), `${quien} a ${ancho}: la «i» dice que va solo la parte de este código`)
  comprobar((await desborda(pagina)) <= 0, `${quien} a ${ancho}: con la «i» abierta tampoco se desliza de costado`)
  await capturar(pagina, `2-comprado-${quien}-${ancho}`)
  await tarjeta.screenshot({ path: `${CAPTURAS}/2-comprado-${quien}-${ancho}-tarjeta.png` })
  if (ancho === 1440) {
    await ir(pagina, conCodigo(ruta, codigoB, 'materiales'))
    const [p, d] = [await celdas(pagina, material.plancha.codigo), await celdas(pagina, material.disco.codigo)]
    comprobar(p?.[2] === '3' && d?.[2] === '2', `${quien}: el código B, 3 planchas y 2 discos (${p?.[2]} y ${d?.[2]})`)
  }
  comprobar(errores.length === 0, `sin errores de consola como ${quien} a ${ancho} ${errores.join(' | ')}`)
  await contexto.close()
}))

// ------------------------------------------------ 3. La etapa vencida se cuenta una vez
// Todas las cuentas de la pantalla, no solo la primera: la cifra de arriba decía 1
// y la tarjeta de abajo, 5.
const VENCIDAS = /(\d+) (?:etapas? )?vencidas?/g
for (const ancho of [1440, 390]) {
  await Promise.all([
    ['diseno', conCodigo('/diseno/codigo', codigoV, 'etapas'), 'main', 'ficha'],
    ['diseno', `/diseno/etapas?${new URLSearchParams({ q: codigoV })}`, `[data-codigo="${codigoV}"]`, 'lista'],
    ['gerencia', conCodigo('/codigos-internos/detalle', codigoV, 'etapas'), 'main', 'gerencia'],
    ['almacen', conCodigo('/seguimiento/codigo', codigoV), 'main', 'seguimiento'],
    ['rrhh', `/rrhh/tiempos-de-entrega?${new URLSearchParams({ q: codigoV })}`, `[data-codigo="${codigoV}"]`, 'tiempos'],
  ].map(async ([quien, ruta, donde, nombre]) => {
    const { pagina, contexto, errores } = await entrar(quien, ancho)
    await ir(pagina, ruta)
    const texto = limpio(await pagina.locator(donde).first().innerText({ timeout: 15000 }).catch(() => ''))
    const cuentas = [...texto.matchAll(VENCIDAS)].map((m) => m[1])
    comprobar(cuentas.length > 0 && cuentas.every((n) => n === '1'), `${quien} a ${ancho}, ${nombre}: 1 vencida (dice ${cuentas.join(' y ') || 'nada'})`)
    comprobar((await desborda(pagina)) <= 0, `${quien} a ${ancho}, ${nombre}: la pantalla no se desliza de costado`)
    comprobar(errores.length === 0, `sin errores de consola como ${quien} a ${ancho}, ${nombre} ${errores.join(' | ')}`)
    await capturar(pagina, `3-vencidas-${nombre}-${ancho}`)
    await contexto.close()
  }))
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} falla(s):\n - ${fallas.join('\n - ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
