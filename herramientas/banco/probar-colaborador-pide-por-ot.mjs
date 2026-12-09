/**
 * El colaborador de Diseño pide el material por OT (observaciones de los
 * colaboradores de Diseño, 2026-12-07, láminas 3 y 4; migración 20261207510000):
 *
 *   1. Requerimientos le abre la lista de OT por ingreso, y busca por cliente.
 *   2. Al abrir una OT ve su número y su código, y lo pedido para ella en una
 *      tabla (N.º, ítem, grupo, unidad, especificación, cantidad), lo más nuevo
 *      primero, sin Anular, Corregir ni el trayecto del material.
 *   3. «Añadir requerimiento» abre la ventana con el código de la OT y el RQ
 *      queda en la base a su nombre, primero en la tabla.
 *   4. Lo que se pasa del metrado sale arriba de la OT con «Escribir el
 *      sustento»; el sustento queda en la base, la pantalla lo dice y el RQ
 *      sigue arriba esperando el visto.
 *   5. Un enlace viejo (`?rq=`, `?ver=sustentar`, `?codigo=`, la atención) lo
 *      deja en su lista de OT: ni corrige, ni anula, ni ve el trayecto.
 *   6. El puesto Requerimientos sigue con su lista.
 *   7. En el teléfono (390) nada se sale.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'
import { REGISTRAR_RQ } from './pedido-de-area.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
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
const correoDe = (puesto) => `${puesto}.local@metalwork.test`

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []

async function entrar(puesto, ancho = 1440) {
  const correo = correoDe(puesto)
  const contexto = await navegador.newContext({
    viewport: ancho <= 480 ? { width: ancho, height: 844 } : { width: ancho, height: 900 },
    deviceScaleFactor: 2,
    hasTouch: ancho <= 480,
    isMobile: ancho <= 480,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${correo}: ${m.text().slice(0, 300)}`)
  })
  pagina.on('pageerror', (e) => errores.push(`${correo}: ${String(e).slice(0, 300)}`))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }),
    pagina.click('button[type="submit"]'),
  ])
  await pagina.waitForLoadState('networkidle')
  return { pagina, contexto }
}

async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}

const seSale = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

// Una OT con código y lo pedido para ella, leído de la base sin RLS: lo que la tabla debe mostrar.
const conPedidos = await uno(`select o.id, o.numero, u.codigo_interno as codigo,
                                     (select count(*) from requerimiento_lineas l join requerimientos r on r.id = l.requerimiento_id
                                       where r.codigo_interno = u.codigo_interno and r.estado <> 'ANULADO')::int as insumos,
                                     (select r.numero from requerimientos r where r.codigo_interno = u.codigo_interno and r.estado <> 'ANULADO'
                                       order by r.creado_en desc limit 1) as ultimo
                                from ordenes_trabajo o join unidades u on u.id = o.unidad_id
                               where o.estado <> 'ANULADA' and exists (select 1 from requerimientos r where r.codigo_interno = u.codigo_interno and r.estado <> 'ANULADO')
                               order by o.fecha_registro desc limit 1`)
if (!conPedidos) throw new Error('El banco necesita una OT con RQ: corre preparar.sh.')
const enOrden = await consulta(`select numero from ordenes_trabajo where estado <> 'ANULADA'
                                 order by fecha_registro desc, creado_en desc, numero desc limit 25`)
const colaborador = (await uno(`select id from usuarios where correo = $1`, [correoDe('colaborador')])).id

// ------------------------------------------------------------- 1. La lista de OT (1440)
{
  const { pagina, contexto } = await entrar('colaborador')
  await ir(pagina, '/requerimientos')
  const filas = await pagina.locator('tr[data-ot]').evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-ot')))
  comprobar(filas.length > 0 && JSON.stringify(filas) === JSON.stringify(enOrden.map((o) => o.numero).slice(0, filas.length)),
    `Requerimientos le abre la lista de OT por ingreso: ${filas.join(', ')}`)
  const texto = limpio(await pagina.locator('main').innerText())
  // Lo único con número de RQ es lo que espera su sustento, arriba.
  comprobar(!texto.includes('Nuevo requerimiento') && (await pagina.locator('[data-rq]').count()) === 0,
    'sin las tarjetas de RQ ni «Nuevo requerimiento» suelto: primero se elige la OT')
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-rq-lista-1440.png`, fullPage: true })

  // Busca por cliente.
  // El buscador de siempre (`BuscadorSimple`): busca al escribir.
  await pagina.getByRole('searchbox', { name: 'Buscar la OT' }).fill('TRANSPORTES ANDINOS')
  await pagina.waitForURL(/q=/)
  await pagina.waitForLoadState('networkidle')
  const halladas = await pagina.locator('tr[data-ot]').evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-ot')))
  comprobar(halladas.length > 0 && halladas.length < filas.length, `buscar por cliente acota la lista: ${halladas.join(', ')}`)

  // ----------------------------------------------------------- 2. Una OT y lo pedido
  await ir(pagina, '/requerimientos')
  await Promise.all([pagina.waitForURL(/ot=/), pagina.locator(`tr[data-ot="${conPedidos.numero}"] a`).click()])
  await pagina.waitForLoadState('networkidle')
  const ot = limpio(await pagina.locator('main').innerText())
  comprobar(ot.includes(`OT ${conPedidos.numero}`) && ot.includes(conPedidos.codigo), `la OT ${conPedidos.numero} dice su número y su código (${conPedidos.codigo})`)
  const insumos = await pagina.locator('tr[data-insumo]').count()
  comprobar(insumos === conPedidos.insumos, `la tabla trae los ${conPedidos.insumos} insumos pedidos para el código (${insumos})`)
  const primero = limpio(await pagina.locator('tr[data-insumo]').first().innerText())
  comprobar(primero.startsWith(conPedidos.ultimo), `lo más nuevo primero: ${conPedidos.ultimo}`)
  comprobar((await pagina.locator('[data-estado-ot]').count()) === 1, `la cabecera dice el estado de la OT: «${limpio(await pagina.locator('[data-estado-ot]').first().innerText())}»`)
  const cabecera = limpio(await pagina.locator('main thead').last().innerText())
  comprobar(['N.º', 'Ítem', 'Grupo', 'Unidad', 'Especificación', 'Cantidad'].every((c) => cabecera.toLowerCase().includes(c.toLowerCase())),
    `columnas N.º, ítem, grupo, unidad, especificación y cantidad: ${cabecera}`)
  comprobar((await pagina.getByRole('button', { name: /^(Anular|Corregir)(?! el sustento)/ }).count()) === 0, 'sin Anular ni Corregir')
  comprobar(!/En Almacén|Listo para recoger|En camino|Entregado/.test(ot), 'sin el trayecto del material')
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-rq-ot-1440.png`, fullPage: true })

  // ----------------------------------------------------------- 3. Añadir requerimiento
  const antes = Number((await uno(`select count(*) n from requerimientos where creado_por = $1 and codigo_interno = $2`, [colaborador, conPedidos.codigo])).n)
  await pagina.getByRole('button', { name: 'Añadir requerimiento' }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('#rq-justificacion').waitFor({ timeout: 15000 })
  comprobar(limpio(await v.innerText()).includes(conPedidos.codigo), 'la ventana trae el código de la OT, sin elegirlo')
  if ((await v.locator('select#rq-area').count()) > 0) await v.locator('select#rq-area').selectOption({ index: 1 })
  await v.locator('#rq-justificacion').fill(`Material para la OT ${conPedidos.numero}, prueba del banco ${Date.now()}`)
  // Un material que el metrado del código no trae: se le pone 1 en el metrado
  // (un día atrás), y pedir 3 se pasa y espera el sustento del colaborador.
  const material = await uno(`select m.id, m.codigo from materiales m
                                where m.activo and not m.unidad_pendiente
                                  and not exists (select 1 from codigo_materiales c where c.material_id = m.id
                                                   and c.codigo_interno = normalizar_codigo_interno($1) and c.quitado_en is null)
                                order by m.codigo limit 1`, [conPedidos.codigo])
  await consulta(`insert into codigo_materiales (codigo_interno, material_id, cantidad, observacion, creado_por, creado_en)
                  values (normalizar_codigo_interno($1), $2, 1, 'Banco: probar-colaborador-pide-por-ot', $3, now() - interval '1 day')`,
                 [conPedidos.codigo, material.id, colaborador])
  await v.locator('[id^="rq-mat-"]').first().click()
  await pagina.keyboard.type(material.codigo)
  await pagina.getByRole('option').filter({ hasText: material.codigo }).first().click()
  await v.locator('[id^="rq-cant-"]').first().fill('3')
  await v.getByRole('button', { name: REGISTRAR_RQ }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 })
  await pagina.waitForTimeout(800)
  const despues = Number((await uno(`select count(*) n from requerimientos where creado_por = $1 and codigo_interno = $2`, [colaborador, conPedidos.codigo])).n)
  comprobar(despues === antes + 1, `«Añadir requerimiento» deja el RQ en la base, a su nombre y para el código (${antes} → ${despues})`)
  const nuevo = await uno(`select numero from requerimientos where creado_por = $1 order by creado_en desc limit 1`, [colaborador])
  await ir(pagina, `/requerimientos?ot=${conPedidos.id}`)
  comprobar(limpio(await pagina.locator('tr[data-insumo]').first().innerText()).startsWith(nuevo.numero), `y sale primero en la tabla (${nuevo.numero})`)

  // ----------------------------------------------------------- 4. Sustenta desde la OT
  // Se pasa del metrado: el aviso sale arriba de la OT, con «Escribir el sustento».
  const aviso = pagina.locator(`[data-rq-sustento="${nuevo.numero}"]`)
  comprobar((await aviso.count()) === 1, `arriba de la OT, ${nuevo.numero} espera su sustento`)
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-rq-sustento-1440.png`, fullPage: true })
  await aviso.getByRole('button', { name: 'Escribir el sustento' }).click()
  const vs = pagina.locator('[role="dialog"]')
  await vs.locator('textarea').first().fill('El plano de piso lleva refuerzos que el metrado no tenía.')
  await vs.getByRole('button', { name: 'Enviar a Requerimientos' }).click()
  // Sustentado, lo dice y sigue a la vista, en ámbar, esperando el visto (segunda auditoría).
  const dicho = await pagina.getByText('Sustento guardado').first().innerText({ timeout: 20000 }).catch(() => '')
  await pagina.waitForTimeout(1500)
  comprobar(dicho !== '' && (await pagina.getByText('Sustento guardado').count()) > 0, `dice que el sustento entró, y lo sigue diciendo: «${limpio(dicho).slice(0, 90)}»`)
  const sustento = await uno(`select s.sustento from requerimiento_sustentos s join requerimiento_lineas l on l.id = s.requerimiento_linea_id
                               join requerimientos r on r.id = l.requerimiento_id where r.numero = $1 order by s.creado_en desc limit 1`, [nuevo.numero])
  comprobar(sustento?.sustento?.startsWith('El plano de piso'), `el sustento queda en la base (${nuevo.numero})`)
  await ir(pagina, `/requerimientos?ot=${conPedidos.id}`)
  // Lo ya sustentado va plegado: se abre para corregirlo.
  await pagina.locator('[data-sustentados] summary').click()
  comprobar((await pagina.locator(`[data-rq-sustento="${nuevo.numero}"][data-espera="visto"]`).count()) === 1
    && (await pagina.locator(`[data-rq-sustento="${nuevo.numero}"]`).getByRole('button', { name: 'Corregir el sustento' }).count()) === 1,
    'al volver, el RQ sigue arriba, plegado, esperando el visto, con «Corregir el sustento»')

  // ----------------------------------------------------------- 5. Ni corrige ni anula, ni ve el trayecto
  // Un enlace viejo a su RQ, a «esperan tu sustento» o a la atención lo deja en su lista de OT.
  const idNuevo = (await uno(`select id from requerimientos where numero = $1`, [nuevo.numero])).id
  for (const ruta of [`/requerimientos?rq=${idNuevo}`, '/requerimientos?ver=sustentar', `/requerimientos?codigo=${encodeURIComponent(conPedidos.codigo)}`, '/requerimientos/atencion']) {
    await ir(pagina, ruta)
    const texto = limpio(await pagina.locator('main').innerText())
    comprobar((await pagina.locator('tr[data-ot]').count()) > 0 && (await pagina.locator('[data-rq]').count()) === 0
      && (await pagina.getByRole('button', { name: /^(Anular|Corregir)(?! el sustento)/ }).count()) === 0 && !/Recorrido|Lo tiene/.test(texto),
      `${ruta} abre su lista de OT, sin tarjetas de RQ ni Anular, Corregir o el trayecto`)
  }
  await contexto.close()
}

// ------------------------------------------------------------- 6. Requerimientos no cambia
{
  const { pagina, contexto } = await entrar('requerimientos')
  await ir(pagina, '/requerimientos')
  comprobar((await pagina.locator('tr[data-ot]').count()) === 0 && /RQ-\d{4}-\d{4}/.test(await pagina.locator('main').innerText()),
    'Requerimientos sigue con su lista de RQ')
  await contexto.close()
}

// ------------------------------------------------------------- 7. Teléfono (390)
{
  const { pagina, contexto } = await entrar('colaborador', 390)
  await ir(pagina, '/requerimientos')
  comprobar((await seSale(pagina)) <= 0, 'la lista de OT no se sale en el teléfono')
  // Con lo que espera el sustento arriba, buscar lleva la vista a la búsqueda y sus filas.
  await pagina.getByRole('searchbox', { name: 'Buscar la OT' }).fill('ANDINOS')
  await pagina.waitForURL(/q=/)
  await pagina.waitForLoadState('networkidle')
  await pagina.waitForTimeout(500)
  const caja = await pagina.getByRole('searchbox', { name: 'Buscar la OT' }).boundingBox()
  comprobar(caja !== null && caja.y >= 0 && caja.y < 844 * 0.5, `al buscar en el teléfono, la búsqueda queda a la vista (y = ${Math.round(caja?.y ?? -1)})`)
  await ir(pagina, '/requerimientos')
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-rq-lista-390.png`, fullPage: true })
  await ir(pagina, `/requerimientos?ot=${conPedidos.id}`)
  comprobar((await seSale(pagina)) <= 0, 'la OT con lo pedido no se sale en el teléfono')
  const fila = limpio(await pagina.locator('tr[data-insumo]').first().innerText())
  comprobar(fila.length > 10, `en el teléfono la fila dice el insumo: «${fila.slice(0, 120)}»`)
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-rq-ot-390.png`, fullPage: true })
  await contexto.close()
}

await navegador.close()
await base.end()

if (errores.length) {
  console.log('\nErrores de consola:')
  for (const e of errores) console.log(`  ${e}`)
}
if (fallas.length || errores.length) {
  console.log(`\n${fallas.length} comprobación(es) fallan, ${errores.length} error(es) de consola.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
