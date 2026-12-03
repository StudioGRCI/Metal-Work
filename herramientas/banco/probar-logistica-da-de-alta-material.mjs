/**
 * Logística da de alta el material que no está en el catálogo (migración
 * 20261203100000), con clic real y la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Logística, en «Órdenes de compra», da de alta un material con «Nuevo
 *      material»: queda en la base con su código PROV-…, su categoría y su
 *      unidad, a su nombre, y a Almacén le llega el aviso.
 *   2. En «Nueva OC directa», con «¿No está en el catálogo? Darlo de alta» en la
 *      línea, el material nuevo queda elegido en esa línea, con su unidad en la
 *      cantidad, y la orden no se emite por haber dado de alta el material.
 *   3. El mismo nombre en la misma unidad no se duplica: se elige el que estaba.
 *   4. Administración, que tiene `compras.crear` solo para la OC de su RQA, no
 *      ve ni «Nuevo material» ni «Darlo de alta» (la base lo rechaza: check 540).
 *   5. Almacén no ve el botón (no compra).
 *   6. En el teléfono (390) la ventana cabe y se puede usar.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_CHROMIUM.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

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

const sello = Date.now().toString(36).slice(-5).toUpperCase()
const nombre1 = `Disco de desbaste banco ${sello}`
const nombre2 = `Pintura epóxica banco ${sello}`

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'], ignoreDefaultArgs: ['--hide-scrollbars'] })

async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await pagina.click('button[type="submit"]')
  await pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 })
  return { pagina, contexto, errores }
}

async function darDeAlta(ventana, nombre) {
  await ventana.getByLabel('Nombre').fill(nombre)
  await ventana.getByLabel('Categoría').selectOption({ index: 1 })
  await ventana.getByLabel('Unidad').selectOption({ index: 1 })
  await ventana.getByRole('button', { name: 'Dar de alta el material' }).click()
}

// --- 1. El botón «Nuevo material» de la lista -----------------------------------
const log = await entrar('logistica.local@metalwork.test')
await log.pagina.goto(`${BASE}/compras/ordenes`)
const boton = log.pagina.getByRole('button', { name: 'Nuevo material' })
await boton.waitFor()
const sitioAntes = await boton.boundingBox()
await boton.click()
const v1 = log.pagina.getByRole('dialog', { name: 'Material nuevo' })
await v1.waitFor()
await log.pagina.screenshot({ path: join(CAPTURAS, 'logistica-material-nuevo-1440.png') })
await darDeAlta(v1, nombre1)
await v1.waitFor({ state: 'detached', timeout: 15000 })
await log.pagina.getByText('quedó en el catálogo').first().waitFor({ timeout: 15000 })
await log.pagina.screenshot({ path: join(CAPTURAS, 'logistica-material-nuevo-listo-1440.png') })
const sitioDespues = await boton.boundingBox()
comprobar(Math.abs(sitioAntes.x - sitioDespues.x) < 2 && Math.abs(sitioAntes.y - sitioDespues.y) < 2,
  'el aviso no corre el botón «Nuevo material» de sitio')
const { rows: [m1] } = await base.query(
  `select m.id, m.codigo, m.activo, m.unidad_pendiente, m.categoria_id is not null as con_categoria, u.correo
     from public.materiales m left join public.usuarios u on u.id = m.creado_por where m.descripcion = $1`, [nombre1])
comprobar(Boolean(m1) && m1.codigo.startsWith('PROV-') && m1.activo && !m1.unidad_pendiente && m1.con_categoria,
  'el material quedó en el catálogo con su código provisional, su categoría y su unidad')
comprobar(m1?.correo === 'logistica.local@metalwork.test', 'quedó a nombre de Logística')
const { rows: avisos } = await base.query(
  `select u.correo from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
    where n.origen_tabla = 'materiales' and n.origen_id = $1`, [m1?.id])
comprobar(avisos.some((a) => a.correo === 'almacen.local@metalwork.test') && !avisos.some((a) => a.correo === 'logistica.local@metalwork.test'),
  'a Almacén le llegó el aviso y Logística no se avisó a sí misma')

// --- 2. Dentro de la OC directa, queda elegido en la línea ----------------------
await log.pagina.reload()
await log.pagina.getByRole('button', { name: /Nueva OC directa/ }).click()
const orden = log.pagina.getByRole('dialog', { name: /orden de compra directa/i })
await orden.waitFor()
await orden.getByRole('button', { name: /No está en el catálogo/ }).click()
const v2 = log.pagina.getByRole('dialog', { name: 'Material nuevo' })
await v2.waitFor()
await darDeAlta(v2, nombre2)
await v2.waitFor({ state: 'detached', timeout: 15000 })
const campo = orden.locator('[id^="ocd-mat-"]').first()
comprobar((await campo.innerText()).includes(nombre2), 'el material nuevo quedó elegido en la línea de la orden')
comprobar(await orden.getByRole('dialog').count() === 0 && await orden.isVisible(), 'la orden sigue abierta y sin emitir')
await log.pagina.screenshot({ path: join(CAPTURAS, 'logistica-oc-material-elegido-1440.png') })

// --- 3. Buscar sin encontrar ofrece darlo de alta, con lo escrito; sin duplicar --
await orden.getByRole('button', { name: 'Agregar material' }).click()
const segunda = orden.locator('[id^="ocd-mat-"]').nth(1)
comprobar((await orden.getByRole('button', { name: /No está en el catálogo/ }).count()) === 1,
  'el enlace solo sale en la línea que todavía no tiene material')
await segunda.click()
await orden.getByRole('searchbox').fill(`zzqq ${sello} tubo`)
await orden.getByRole('button', { name: new RegExp(`Darlo de alta «zzqq ${sello} tubo»`) }).click()
const v3 = log.pagina.getByRole('dialog', { name: 'Material nuevo' })
await v3.waitFor()
comprobar((await v3.getByLabel('Nombre').inputValue()) === `zzqq ${sello} tubo`, 'lo que se buscó ya viene escrito en «Nombre»')
await darDeAlta(v3, nombre2.toUpperCase())
await v3.waitFor({ state: 'detached', timeout: 15000 })
const { rows: [{ cuantos }] } = await base.query(
  `select count(*)::int as cuantos from public.materiales where public.nombre_de_material(descripcion) = public.nombre_de_material($1)`, [nombre2])
comprobar(cuantos === 1, 'el mismo nombre en la misma unidad no se duplicó')
await orden.getByText('ya va en otra línea').waitFor({ timeout: 5000 }).then(
  () => comprobar(true, 'dice que ya estaba y que ya va en otra línea de la orden'),
  () => comprobar(false, 'dice que ya estaba y que ya va en otra línea de la orden'),
)
comprobar(log.errores.length === 0, `sin errores de consola (${log.errores.join(' | ').slice(0, 200)})`)
await log.contexto.close()

// --- 4. Administración y Almacén no lo ven, ----------------
for (const [correo, texto] of [['administracion.local@metalwork.test', 'Administración'], ['almacen.local@metalwork.test', 'Almacén']]) {
  const otro = await entrar(correo)
  await otro.pagina.goto(`${BASE}/compras/ordenes`).catch(() => {})
  comprobar((await otro.pagina.getByRole('button', { name: 'Nuevo material' }).count()) === 0, `${texto} no ve «Nuevo material»`)
  comprobar((await otro.pagina.getByRole('button', { name: /Nueva OC directa/ }).count()) === 0, `${texto} no emite la OC directa`)
  await otro.contexto.close()
}
// --- 6. En el teléfono -----------------------------------------------------------
const tel = await entrar('logistica.local@metalwork.test', { width: 390, height: 844 })
await tel.pagina.goto(`${BASE}/compras/ordenes`)
await tel.pagina.getByRole('button', { name: 'Nuevo material' }).click()
const v4 = tel.pagina.getByRole('dialog', { name: 'Material nuevo' })
await v4.waitFor()
await tel.pagina.screenshot({ path: join(CAPTURAS, 'logistica-material-nuevo-390.png') })
const caja = await v4.boundingBox()
comprobar(caja.width <= 390 && caja.x >= 0, `la ventana cabe en 390 px (${Math.round(caja.width)} px)`)
const ancho = await tel.pagina.evaluate(() => document.documentElement.scrollWidth)
comprobar(ancho <= 390, `la pantalla no se sale de costado (${ancho} px)`)
await tel.contexto.close()

await base.end()
await navegador.close()
if (fallas.length) {
  console.error(`\n${fallas.length} comprobación(es) fallaron.`)
  process.exit(1)
}
console.log('\nTodo bien.')
