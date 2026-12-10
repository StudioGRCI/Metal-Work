/**
 * El inventario por familia con ajuste a mano (migración 20261210200000,
 * entrega 2), con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Almacén ve las familias por almacén y entra a PINTURAS Y QUIMICOS.
 *   2. Cambia tres materiales (+ dos veces, cantidad escrita con coma y
 *      cantidad escrita entera): la barra dice «3 cambios sin guardar» y cada
 *      fila «antes → ahora».
 *   3. Con cambios, un enlace de la aplicación no sale: la barra pregunta.
 *   4. Guarda como «Conteo» con una nota: la base tiene tres ajustes del mismo
 *      lote con su saldo de antes, el kardex los muestra como AJUSTE, la lista
 *      muestra lo nuevo y «Cambios» los lista.
 *   5. Un saldo que cambió mientras editaba (otro movimiento) se rechaza con su
 *      motivo; tres toques a «Guardar en el kardex» dan un solo envío, nada
 *      entra y la ventana conserva lo elegido.
 *   6. En 390 la lista no se sale de costado, y «−» baja.
 *   7. Gerencia ve la misma lista sin mandos ni barra, en 1440 y en 390.
 *   Además, «Clasificar» pone la subfamilia desde el filtro «Sin subfamilia».
 *
 * Deja en la base del banco los ajustes que guarda (un ajuste no se borra) y un
 * ingreso «PRUEBA-INVENTARIO» de 1 en un material. Solo en la base del banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const FAMILIA = process.env.FAMILIA ?? 'PINTURAS Y QUIMICOS'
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

const [familia] = await consulta(`select id, nombre from public.categorias_material where nombre = $1`, [FAMILIA])
if (!familia) throw new Error(`El banco no tiene la familia ${FAMILIA}.`)
const saldo = async (codigo) =>
  Number(
    (
      await consulta(
        `select coalesce(v.existencia, 0)::numeric as s from public.materiales m left join public.v_existencias_materiales v on v.material_id = m.id where m.codigo = $1`,
        [codigo],
      )
    )[0].s,
  )

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

const fila = (pagina, codigo) => pagina.locator(`tr[data-material="${codigo}"]`)
const codigosEnLista = (pagina) => pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((t) => t.dataset.material))
const existencia = async (pagina, codigo) => Number(await fila(pagina, codigo).locator('[data-existencia]').getAttribute('data-existencia'))
const barra = (pagina) => pagina.locator('[data-barra-de-cambios]')

// 1 a 5: Almacén en el monitor.
const almacen = await entrar('almacen.local@metalwork.test')
{
  const { pagina, errores } = almacen
  await pagina.goto(`${BASE}/almacen/inventario`, { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator(`a[data-familia="${FAMILIA}"]`)
  comprobar((await tarjeta.count()) === 1, `Almacén ve la tarjeta de ${FAMILIA}`)
  const [{ n }] = await consulta(`select count(*)::int as n from public.materiales where activo and categoria_id = $1`, [familia.id])
  comprobar((await tarjeta.innerText()).includes(`${n} materiales`), `la tarjeta cuenta ${n} materiales, como la base`)
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-entrada-1440.png') })

  await Promise.all([pagina.waitForURL((u) => u.searchParams.get('familia') === familia.id, { timeout: 15000 }), tarjeta.click()])
  await pagina.waitForLoadState('networkidle')
  const codigos = await codigosEnLista(pagina)
  comprobar(codigos.length === n, `la familia lista sus ${n} materiales activos, también los que no tienen saldo (${codigos.length})`)
  const [a, b, c, d] = codigos
  const antes = { a: await existencia(pagina, a), b: await existencia(pagina, b), c: await existencia(pagina, c) }

  await fila(pagina, a).getByRole('button', { name: /^Subir 1 de / }).click()
  await fila(pagina, a).getByRole('button', { name: /^Subir 1 de / }).click()
  // Con coma, como se escribe en el taller; medio más que lo de ahora, para que la prueba se pueda repetir.
  const conComa = antes.b + 0.5
  await fila(pagina, b).locator('input[data-cantidad]').fill(String(conComa).replace('.', ','))
  await fila(pagina, c).locator('input[data-cantidad]').fill(String(antes.c + 12))
  comprobar((await barra(pagina).innerText()).includes('3 cambios sin guardar'), 'la barra dice «3 cambios sin guardar»')
  comprobar(
    (await fila(pagina, a).locator('[data-antes-ahora]').innerText()).includes(`antes ${antes.a} → ahora ${antes.a + 2}`),
    'la fila dice «antes → ahora» con el +2',
  )
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-cambios-sin-guardar-1440.png') })

  // 3. Un enlace con cambios sin guardar no sale.
  const desde = pagina.url()
  await pagina.getByRole('link', { name: 'Abrir el kardex' }).click()
  await pagina.waitForTimeout(800)
  comprobar(pagina.url() === desde, 'con cambios sin guardar, «Abrir el kardex» no sale')
  comprobar(await barra(pagina).getByText('Tienes cambios sin guardar').isVisible(), 'la barra pregunta antes de salir')
  await barra(pagina).getByRole('button', { name: 'Quedarme' }).click()
  comprobar((await barra(pagina).innerText()).includes('3 cambios sin guardar'), '«Quedarme» conserva los tres cambios')

  // 4. Guardar.
  await barra(pagina).getByRole('button', { name: 'Guardar', exact: true }).click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  comprobar((await ventana.locator('[data-resumen-cambios] li').count()) === 3, 'la ventana resume los tres cambios')
  await ventana.getByLabel(/^Conteo/).check()
  await ventana.locator('textarea[name="nota"]').fill('Conteo de prueba del banco')
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-ventana-guardar-1440.png') })
  const [{ previos }] = await consulta(`select count(*)::int as previos from public.conteos_inventario`)
  await ventana.getByRole('button', { name: 'Guardar en el kardex' }).click()
  await barra(pagina).waitFor({ state: 'detached', timeout: 20000 })
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  const guardados = await consulta(
    `select m.codigo, c.lote_id, c.clase, c.saldo_antes::numeric as antes, c.cantidad_fisica::numeric as ahora, c.motivo, u.correo
       from public.conteos_inventario c join public.materiales m on m.id = c.material_id join public.usuarios u on u.id = c.registrado_por
      order by c.registrado_en desc limit 3`,
  )
  const [{ total }] = await consulta(`select count(*)::int as total from public.conteos_inventario`)
  comprobar(total === previos + 3, `entraron 3 ajustes (${total - previos})`)
  comprobar(new Set(guardados.map((g) => g.lote_id)).size === 1 && guardados.every((g) => g.lote_id), 'los tres del mismo guardado')
  comprobar(
    guardados.every((g) => g.clase === 'CONTEO' && g.motivo === 'Conteo de la familia · Conteo de prueba del banco' && g.correo === 'almacen.local@metalwork.test'),
    'con su clase, su motivo y la cuenta de Almacén',
  )
  const porCodigo = Object.fromEntries(guardados.map((g) => [g.codigo, g]))
  comprobar(
    Number(porCodigo[a]?.antes) === antes.a && Number(porCodigo[a]?.ahora) === antes.a + 2 &&
      Number(porCodigo[b]?.ahora) === conComa && Number(porCodigo[c]?.ahora) === antes.c + 12,
    'cada uno con su saldo de antes y lo escrito (la coma entra como punto)',
  )
  const [{ enKardex }] = await consulta(
    `select count(*)::int as "enKardex" from public.v_kardex_almacen k join public.conteos_inventario c on c.id = k.id where c.lote_id = $1 and k.movimiento = 'AJUSTE'`,
    [guardados[0].lote_id],
  )
  comprobar(enKardex === 3, 'el kardex los muestra como AJUSTE')
  comprobar((await saldo(a)) === antes.a + 2 && (await existencia(pagina, a)) === antes.a + 2, 'la base y la lista dicen el saldo nuevo')
  comprobar((await pagina.locator('p[role="status"]').filter({ hasText: 'Se guardaron 3 cambios' }).count()) === 1, 'la pantalla dice «Se guardaron 3 cambios en el kardex.»')

  await pagina.goto(`${BASE}/almacen/inventario?vista=cambios&familia=${familia.id}`, { waitUntil: 'networkidle' })
  const enCambios = await pagina.locator('tr[data-cambio]').evaluateAll((trs) => trs.map((t) => t.dataset.cambio))
  comprobar([a, b, c].every((x) => enCambios.includes(x)), '«Cambios» lista los tres')
  comprobar(await pagina.getByText(/Guardado de 3 cambios · Conteo/).first().isVisible(), '«Cambios» los agrupa en un guardado')
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-cambios-1440.png') })

  await pagina.goto(`${BASE}/almacen/stock?q=${encodeURIComponent(a)}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`tr[data-material="${a}"]`).count()) === 1, '«Stock en almacén» ya tiene el material que estaba en 0')

  // 5. Saldo que cambió mientras editaba, con tres toques.
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  const antesD = await existencia(pagina, d)
  await fila(pagina, d).locator('input[data-cantidad]').fill(String(antesD + 4))
  await base.query(
    `insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock)
     select gen_random_uuid(), 'INGRESO', 1, u.id, m.id, 'SALDO_INICIAL', 'PRUEBA-INVENTARIO', 0
       from public.materiales m cross join (select id from public.usuarios where correo = 'almacen.local@metalwork.test') u where m.codigo = $1`,
    [d],
  )
  await barra(pagina).getByRole('button', { name: 'Guardar', exact: true }).click()
  await ventana.waitFor()
  await ventana.getByLabel(/^Llegó material/).check()
  const [{ antesTres }] = await consulta(`select count(*)::int as "antesTres" from public.conteos_inventario`)
  let envios = 0
  pagina.on('request', (r) => {
    if (r.method() === 'POST' && r.headers()['next-action']) envios++
  })
  const boton = ventana.getByRole('button', { name: 'Guardar en el kardex' })
  await boton.click()
  await boton.click({ force: true, timeout: 2000 }).catch(() => {})
  await boton.click({ force: true, timeout: 2000 }).catch(() => {})
  const aviso = ventana.locator('[role="alert"]')
  await aviso.waitFor({ timeout: 15000 })
  comprobar((await aviso.innerText()).includes('cambió mientras editabas'), `el rechazo dice por qué: «${(await aviso.innerText()).slice(0, 90)}…»`)
  comprobar(envios === 1, `tres toques, un envío (${envios})`)
  const [{ despuesTres }] = await consulta(`select count(*)::int as "despuesTres" from public.conteos_inventario`)
  comprobar(despuesTres === antesTres, 'nada entró')
  comprobar(await ventana.getByLabel(/^Llegó material/).isChecked(), 'la ventana conserva lo elegido')
  await ventana.getByRole('button', { name: 'Cancelar' }).click()
  await barra(pagina).getByRole('button', { name: 'Descartar' }).click()
  comprobar((await barra(pagina).count()) === 0, '«Descartar» quita los cambios y la barra')

  // Clasificar lo que entró sin subfamilia, desde su filtro.
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=sin-subfamilia`, { waitUntil: 'networkidle' })
  const [sinSub] = await codigosEnLista(pagina)
  if (sinSub) {
    const formulario = fila(pagina, sinSub).locator('[data-clasificar]')
    const opcion = await formulario.locator('select option:not([disabled])').first()
    const [valor, nombre] = [await opcion.getAttribute('value'), await opcion.innerText()]
    await formulario.locator('select').selectOption(valor)
    await formulario.getByRole('button', { name: 'Clasificar' }).click()
    await fila(pagina, sinSub).waitFor({ state: 'detached', timeout: 15000 })
    const [{ sub }] = await consulta(`select s.nombre as sub from public.materiales m join public.subfamilias_material s on s.id = m.subfamilia_id where m.codigo = $1`, [sinSub])
    comprobar(sub === nombre, `«Clasificar» le pone ${nombre} y sale del filtro`)
  } else comprobar(false, `${FAMILIA} tiene algún material sin subfamilia para clasificar`)
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-clasificar]').count()) === 0, 'fuera del filtro «Sin subfamilia» no se ofrece clasificar en cada fila')
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
}

// 6. Almacén en el teléfono.
{
  const { pagina, errores, contexto } = await entrar('almacen.local@metalwork.test', CELULAR)
  await pagina.goto(`${BASE}/almacen/inventario`, { waitUntil: 'networkidle' })
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-entrada-390.png') })
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  const [primero] = await codigosEnLista(pagina)
  const antes = await existencia(pagina, primero)
  await fila(pagina, primero).getByRole('button', { name: /^Bajar 1 de / }).click()
  comprobar(
    (await fila(pagina, primero).locator('input[data-cantidad]').inputValue()) === String(Math.max(antes - 1, 0)),
    `«−» baja de ${antes} a ${Math.max(antes - 1, 0)}`,
  )
  await fila(pagina, primero).locator('input[data-cantidad]').fill(String(antes + 3))
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `en 390 nada se sale de costado (${ancho})`)
  await pagina.evaluate(() => window.scrollTo(0, 0))
  const caja = await barra(pagina).boundingBox()
  const pestanas = await pagina.locator('[data-barra-inferior]').boundingBox()
  comprobar(
    caja !== null && pestanas !== null && caja.y >= 0 && caja.y + caja.height <= pestanas.y,
    `arriba de la lista, la barra se ve pegada sobre las pestañas (${caja && Math.round(caja.y + caja.height)} ≤ ${pestanas && Math.round(pestanas.y)})`,
  )
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-cambios-sin-guardar-390.png') })
  await barra(pagina).getByRole('button', { name: 'Guardar', exact: true }).click()
  await pagina.getByRole('dialog').waitFor()
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-ventana-guardar-390.png') })
  await pagina.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  await barra(pagina).getByRole('button', { name: 'Descartar' }).click()
  await pagina.goto(`${BASE}/almacen/inventario?vista=cambios`, { waitUntil: 'networkidle' })
  const anchoCambios = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(anchoCambios <= 390, `«Cambios» en 390 no se sale (${anchoCambios})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-cambios-390.png') })
  comprobar(errores.length === 0, `sin errores de consola en el teléfono (${errores.join(' | ')})`)
  await contexto.close()
}

// 7. Gerencia consulta.
for (const viewport of [MONITOR, CELULAR]) {
  const { pagina, errores, contexto } = await entrar('gerencia.local@metalwork.test', viewport)
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  const filas = await codigosEnLista(pagina)
  comprobar(filas.length > 0, `Gerencia ve la lista (${filas.length}) en ${viewport.width}`)
  comprobar((await pagina.getByRole('button', { name: /^(Subir|Bajar) 1 de / }).count()) === 0, `Gerencia no tiene + ni − en ${viewport.width}`)
  comprobar((await pagina.locator('input[data-cantidad]').count()) === 0, 'ni cantidades que escribir')
  await pagina.screenshot({ path: join(CAPTURAS, `inventario-gerencia-${viewport.width}.png`) })
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.error(`\n${fallas.length} fallas.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
