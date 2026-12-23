/**
 * El colaborador de Diseño pide solo los insumos, y Requerimientos completa el
 * área y la justificación al validarlo (observaciones de los colaboradores de
 * Diseño, 2026-12-07, lámina 4; migración 20261209100000):
 *
 *   1. En la OT, «Añadir requerimiento» abre una ventana con la OT y su código
 *      puestos y solo los insumos: ni el área, ni «Es para», ni la fecha, ni la
 *      justificación, ni «Pedirlo como material nuevo». El RQ queda en la base como pedido, a su nombre, con el
 *      área Diseño y «Material para la OT …».
 *   2. Requerimientos abre «Validar» en ese pedido: la tarjeta dice que le
 *      falta el área; pide un área de planta (sin elegirla no se envía; Diseño
 *      no se ofrece), trae la justificación para completarla (sin completarla
 *      la base la rechaza) y la fecha. Validado, la base tiene el área, la
 *      justificación y la fecha que puso, la nota y quién lo validó.
 *   3. El pedido que ya dice su área (Maestranza) se valida como siempre, sin
 *      esos campos.
 *   4. En el teléfono (390) las dos ventanas caben.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS. Deja en el banco los RQ que registra: un documento
 * numerado no se borra.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'
import { REGISTRAR_RQ } from './pedido-de-area.mjs'
import { abrir, quieta } from './red-quieta.mjs'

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
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }),
    pagina.click('button[type="submit"]'),
  ])
  await quieta(pagina)
  return { pagina, contexto }
}

async function ir(pagina, ruta) {
  await abrir(pagina, `${BASE}${ruta}`)
  await conReact(pagina)
}

/** Lo que se sale de lado dentro de la ventana. */
const seSaleLaVentana = (pagina) =>
  pagina.locator('[role="dialog"]').evaluate((v) => Math.max(v.scrollWidth - v.clientWidth, v.getBoundingClientRect().right - window.innerWidth))

// Una OT viva con código y metrado: el colaborador pide para ella.
const ot = await uno(`select o.id, o.numero, u.codigo_interno as codigo
                        from ordenes_trabajo o join unidades u on u.id = o.unidad_id
                       where o.estado <> 'ANULADA' and u.codigo_interno is not null and not codigo_sin_metrado(u.codigo_interno)
                       order by o.fecha_registro desc, o.creado_en desc limit 1`)
if (!ot) throw new Error('El banco necesita una OT con código: corre preparar.sh.')
const colaborador = (await uno(`select id from usuarios where correo = $1`, [correoDe('colaborador')])).id
const requerimientos = (await uno(`select id from usuarios where correo = $1`, [correoDe('requerimientos')])).id
const areas = Object.fromEntries((await consulta(`select codigo, id, nombre from areas where codigo in ('DIS', 'MTZ', 'PRD')`)).map((a) => [a.codigo, a]))
// Dos materiales del catálogo, uno por pedido, que ningún RQ abierto del código
// trae. No de los que nacieron en la oficina (categoría ADM_…): esos se piden solo
// en el requerimiento de Administración (migración 20261212110000).
const materiales = await consulta(`select m.id, m.codigo from materiales m join categorias_material cat on cat.id = m.categoria_id
                                    where m.activo and not m.unidad_pendiente and cat.codigo not like 'ADM\\_%'
                                    order by m.codigo offset 3 limit 2`)

/** Registra el RQ desde la ventana de la OT y devuelve el que quedó. */
async function pedir(pagina, material, cantidad, ancho) {
  await ir(pagina, `/requerimientos?ot=${ot.id}`)
  await pagina.getByRole('button', { name: 'Añadir requerimiento' }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('[data-solo-insumos]').waitFor({ timeout: 15000 })
  const texto = limpio(await v.innerText())
  comprobar(texto.includes(`OT ${ot.numero}`) && texto.includes(ot.codigo), `(${ancho}) la ventana trae la OT ${ot.numero} y su código, sin elegirlos`)
  comprobar(
    (await v.locator('#rq-area, #rq-justificacion, #rq-fecha, #rq-codigo, input[name="rq-destino"]').count()) === 0,
    `(${ancho}) sin área, «Es para», código, fecha ni justificación: solo los insumos`,
  )
  comprobar((await v.getByRole('button', { name: 'Pedirlo como material nuevo' }).count()) === 0 && !texto.includes('material nuevo'),
    `(${ancho}) sin «Pedirlo como material nuevo»: solo el catálogo de Almacén`)
  await v.locator('[id^="rq-mat-"]').first().click()
  await pagina.keyboard.type(material.codigo)
  await pagina.getByRole('option').filter({ hasText: material.codigo }).first().click()
  await v.locator('[id^="rq-cant-"]').first().fill(String(cantidad))
  if (ancho <= 480) comprobar((await seSaleLaVentana(pagina)) <= 0, '(390) la ventana del colaborador cabe en el teléfono')
  await v.screenshot({ path: `${CAPTURAS}/colaborador-rq-ventana-${ancho}.png` })
  await v.getByRole('button', { name: REGISTRAR_RQ }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 })
  await pagina.waitForTimeout(800)
  return uno(`select r.id, r.numero, r.estado, r.area_id, r.justificacion, r.fecha_requerida, r.codigo_interno
                from requerimientos r where r.creado_por = $1 order by r.creado_en desc limit 1`, [colaborador])
}

// ------------------------------------------------------------- 1. El colaborador pide solo los insumos
let pedido
{
  const { pagina, contexto } = await entrar('colaborador')
  pedido = await pedir(pagina, materiales[0], 2, 1440)
  comprobar(
    pedido?.estado === 'PEDIDO' && pedido.area_id === areas.DIS.id && pedido.justificacion === `Material para la OT ${ot.numero}`
      && pedido.fecha_requerida === null && pedido.codigo_interno === ot.codigo,
    `queda ${pedido?.numero} como pedido, con el área Diseño y «${pedido?.justificacion}»`,
  )
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar('colaborador', 390)
  const segundo = await pedir(pagina, materiales[1], 1, 390)
  comprobar(segundo?.estado === 'PEDIDO' && segundo.area_id === areas.DIS.id && segundo.numero !== pedido.numero, `(390) también queda ${segundo?.numero}`)
  await contexto.close()
}

// El pedido que ya dice su área: el colaborador también puede pedir con Maestranza por la API.
const conSuArea = await (async () => {
  const id = (await uno('select gen_random_uuid() id')).id
  await consulta(`begin;
    select set_config('request.jwt.claim.sub', '${colaborador}', true),
           set_config('request.jwt.claim.role', 'authenticated', true),
           set_config('request.jwt.claims', '{"sub":"${colaborador}","role":"authenticated"}', true);
    set local role authenticated;
    select public.emitir_requerimiento('${id}', 'OPERACION', '${areas.MTZ.id}', '${ot.codigo.replace(/'/g, "''")}',
      'Banco: pedido con su área', null, '[{"material_id": "${materiales[1].id}", "cantidad": 1}]'::jsonb);
    commit;`)
  return uno(`select id, numero from requerimientos where id = $1`, [id])
})()

// ------------------------------------------------------------- 2. Requerimientos completa y valida
{
  const { pagina, contexto } = await entrar('requerimientos')
  await ir(pagina, `/requerimientos?rq=${pedido.id}`)
  await pagina.getByRole('button', { name: `Validar el pedido ${pedido.numero}` }).click()
  const v = pagina.locator('[role="dialog"]')
  const area = v.locator(`#rq-area-validacion-${pedido.id}`)
  const justificacion = v.locator(`#rq-justificacion-validacion-${pedido.id}`)
  await area.waitFor({ timeout: 15000 })
  const opciones = await area.locator('option').allInnerTexts()
  comprobar(opciones.includes('Maestranza') && opciones.includes('Producción') && !opciones.some((o) => o.startsWith('Diseño')) && !opciones.includes('Logística'),
    `pide el área entre las de planta, sin Diseño ni las de oficina: ${opciones.join(', ')}`)
  comprobar(limpio(await pagina.locator(`[data-rq="${pedido.numero}"]`).innerText()).includes('falta el área que lo necesita'),
    'la tarjeta dice que le falta el área')
  comprobar((await justificacion.inputValue()) === '' && limpio(await v.innerText()).includes(`Material para la OT ${ot.numero}`),
    'la justificación va vacía, con lo que decía al pedirlo a la vista')
  await v.screenshot({ path: `${CAPTURAS}/requerimientos-completa-1440.png` })
  // Sin el área no se envía.
  await v.getByRole('button', { name: 'Validar y pasar a Almacén' }).click()
  await pagina.waitForTimeout(800)
  comprobar((await uno(`select estado from requerimientos where id = $1`, [pedido.id])).estado === 'PEDIDO' && (await v.count()) === 1,
    'sin elegir el área no se envía')
  // Con el área y la justificación tal como decía, la base la rechaza en su campo, con el cursor ahí, sin borrar el área.
  await area.selectOption({ label: 'Maestranza' })
  await justificacion.fill(`Material para la OT ${ot.numero}`)
  await v.getByRole('button', { name: 'Validar y pasar a Almacén' }).click()
  await pagina.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('aria-invalid') === 'true', `#rq-justificacion-validacion-${pedido.id}`, { timeout: 15000 }).catch(() => {})
  await pagina.waitForTimeout(1000)
  const enfocado = await pagina.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id ?? ''}`.replace(/^[A-Z]+#(?=rq-)/, ''))
  const rechazo = limpio(await v.innerText())
  comprobar(rechazo.includes('no basta') && (await justificacion.getAttribute('aria-invalid')) === 'true' && enfocado === `rq-justificacion-validacion-${pedido.id}`
      && (await area.inputValue()) === areas.MTZ.id,
    `la justificación sin completar se rechaza en su campo, con el cursor ahí, sin borrar el área (cursor en «${enfocado}», aria-invalid ${await justificacion.getAttribute('aria-invalid')})`)
  await justificacion.fill(`Planchas del piso del furgón de la OT ${ot.numero}`)
  const fecha = (await uno(`select to_char((now() at time zone 'America/Lima')::date + 5, 'YYYY-MM-DD') f`)).f
  await v.locator(`#rq-fecha-validacion-${pedido.id}`).fill(fecha)
  await v.locator('textarea[name="nota"]').fill('Banco: completado por Requerimientos')
  await v.getByRole('button', { name: 'Validar y pasar a Almacén' }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 })
  const quedo = await uno(`select estado, area_id, justificacion, validado_por, nota_validacion, to_char(fecha_requerida, 'YYYY-MM-DD') fecha
                            from requerimientos where id = $1`, [pedido.id])
  comprobar(
    quedo.estado !== 'PEDIDO' && quedo.area_id === areas.MTZ.id && quedo.justificacion === `Planchas del piso del furgón de la OT ${ot.numero}`
      && quedo.validado_por === requerimientos && quedo.nota_validacion === 'Banco: completado por Requerimientos' && quedo.fecha === fecha,
    `validado (${quedo.estado}): la base tiene Maestranza, la justificación nueva, la fecha, la nota y quién lo validó`,
  )
  const aviso = limpio(await pagina.locator('[data-aviso-del-pedido]').innerText().catch(() => ''))
  comprobar(aviso.includes(pedido.numero), `la pantalla lo dice: «${aviso.slice(0, 100)}»`)

  // ----------------------------------------------------------- 3. El que ya dice su área, como siempre
  await ir(pagina, `/requerimientos?rq=${conSuArea.id}`)
  await pagina.getByRole('button', { name: `Validar el pedido ${conSuArea.numero}` }).click()
  const v2 = pagina.locator('[role="dialog"]')
  await v2.locator('textarea[name="nota"]').waitFor({ timeout: 15000 })
  comprobar((await v2.locator('select[name="area_id"], textarea[name="justificacion"]').count()) === 0, `${conSuArea.numero} (Maestranza) se valida sin pedir el área ni la justificación`)
  await v2.getByRole('button', { name: 'Validar y pasar a Almacén' }).click()
  await v2.waitFor({ state: 'detached', timeout: 20000 })
  comprobar((await uno(`select estado from requerimientos where id = $1`, [conSuArea.id])).estado !== 'PEDIDO', `y queda validado`)
  await contexto.close()
}

// ------------------------------------------------------------- 4. «Validar» en el teléfono
{
  const otro = await uno(`select id, numero from requerimientos where creado_por = $1 and estado = 'PEDIDO' and area_id = $2
                           order by creado_en desc limit 1`, [colaborador, areas.DIS.id])
  const { pagina, contexto } = await entrar('requerimientos', 390)
  await ir(pagina, `/requerimientos?rq=${otro.id}`)
  await pagina.getByRole('button', { name: `Validar el pedido ${otro.numero}` }).click()
  await pagina.locator(`#rq-area-validacion-${otro.id}`).waitFor({ timeout: 15000 })
  comprobar((await seSaleLaVentana(pagina)) <= 0, `(390) «Validar» de ${otro.numero} cabe en el teléfono`)
  await pagina.locator('[role="dialog"]').screenshot({ path: `${CAPTURAS}/requerimientos-completa-390.png` })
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
