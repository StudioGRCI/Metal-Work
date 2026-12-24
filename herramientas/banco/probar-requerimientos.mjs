/**
 * Recorre con clic real lo del área de Requerimientos, con la cuenta de cada
 * puesto (nunca ADMIN):
 *
 *   1. Requerimientos registra un RQ con dos insumos, uno elegido del catálogo de
 *      Almacén y otro pedido como material nuevo (migración 20261016600000), con
 *      tres toques: queda uno solo, y lo ve en su lista «Por revisar».
 *   2. Le llega primero a Almacén (migración 20261015162000), que lo revisa y no
 *      tiene nada. A Logística todavía no le avisa nadie.
 *   3. Logística ve el RQ por comprar, con su aviso, sin el botón de registrar ni
 *      el de anular.
 *
 * Los vehículos, que desde el 2026-10-15 entran y salen con fotos, los recorre
 * `probar-gasto-y-fotos.mjs`.
 *
 * Variables: BANCO_CLAVE (la clave local de las cuentas), BASE
 * (http://localhost:3111), CAPTURAS, BANCO_BASE (mw_demo), PGHOST, PGPORT,
 * PGUSER, y los correos REQUERIMIENTOS, ALMACEN y LOGISTICA si no son los de
 * `*.local@metalwork.test`.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { escribirCodigo } from './campo-codigo.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  requerimientos: process.env.REQUERIMIENTOS ?? 'requerimientos.local@metalwork.test',
  almacen: process.env.ALMACEN ?? 'almacen.local@metalwork.test',
  logistica: process.env.LOGISTICA ?? 'logistica.local@metalwork.test',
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

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

/**
 * La red quieta, sin colgarse: Chromium deja a veces una precarga del menú abierta
 * para siempre y `networkidle` no llega nunca (ver probar-oc-de-varios-rq.mjs). Se
 * espera la carga completa y, a lo sumo diez segundos, la red quieta.
 */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, url) {
  const respuesta = await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina)
  return respuesta
}

async function entrar(correo) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

const sello = Date.now().toString().slice(-6)
const codigo = `PLA_SR_O4_1_26/${sello.slice(-2)}`
// El primer insumo es del catálogo de Almacén (de planta, con su unidad confirmada); el segundo no está en él.
const [delCatalogo] = await consulta(
  `select m.codigo, m.descripcion from public.materiales m join public.categorias_material c on c.id = m.categoria_id
    where m.activo and not m.unidad_pendiente and not m.de_oficina and not starts_with(c.codigo, 'ADM_')
    order by m.codigo limit 1`,
)
if (!delCatalogo) throw new Error('El catálogo de Almacén no tiene un material de planta con su unidad confirmada.')
const NUEVO = `Soldadura MIG 0.9 mm (${sello})`
const avisosDe = (correo, rq) =>
  consulta(
    `select n.titulo from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
       join public.requerimientos r on r.id = n.origen_id where u.correo = $1 and r.numero = $2 order by n.creado_en`,
    [correo, rq],
  ).then((filas) => filas.map((f) => f.titulo))
let numero = ''

// ------------------------------------------------ 1. Requerimientos: el RQ
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos)
  const menu = await pagina.locator('nav a[href="/requerimientos"], nav a[href="/vehiculos"]').count()
  comprobar(menu >= 2, `el menú de Requerimientos trae RQ y Vehículos (${menu} enlaces)`)

  await ir(pagina, `${BASE}/requerimientos`)
  const cuantos = async () => (await consulta('select count(*)::int as n from public.requerimientos'))[0].n
  const antes = await cuantos()
  await pagina.getByRole('button', { name: 'Nuevo requerimiento' }).click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.locator('#rq-area').selectOption({ label: 'Maestranza' })
  await escribirCodigo(ventana.locator('#rq-codigo'), codigo)
  await ventana.locator('#rq-justificacion').fill('Armado del chasis de la plataforma; no hay planchas en almacén.')
  // Primer insumo: se elige del catálogo de Almacén, no se escribe a mano (migración 20261016600000).
  await ventana.locator('[id^="rq-mat-"]').first().click()
  await pagina.keyboard.type(delCatalogo.codigo)
  await pagina.getByRole('option').filter({ hasText: delCatalogo.codigo }).filter({ hasText: delCatalogo.descripcion }).first().click()
  await ventana.locator('[id^="rq-cant-"]').first().fill('3')
  // Segundo insumo: no está en el catálogo, así que se pide como material nuevo, con su unidad y su categoría.
  await ventana.getByRole('button', { name: 'Agregar insumo' }).click()
  await ventana.getByRole('button', { name: 'Pedirlo como material nuevo' }).last().click()
  await ventana.locator('[id^="rq-desc-"]').fill(NUEVO)
  await ventana.locator('[id^="rq-cant-"]').nth(1).fill('12.5')
  await ventana.locator('select[id^="rq-und-"]').last().selectOption({ label: 'KG' })
  await ventana.locator('[id^="rq-cat-"]').selectOption({ index: 1 })
  // Tres toques: un solo RQ.
  const enviar = ventana.getByRole('button', { name: 'Registrar y mandar a Almacén' })
  await enviar.click()
  await enviar.click({ timeout: 1000 }).catch(() => {})
  await enviar.click({ timeout: 1000 }).catch(() => {})
  const verde = pagina.locator('[role="status"]').filter({ hasText: /Requerimiento RQ-\d{4}-\d{4} registrado/ }).first()
  await verde.waitFor({ timeout: 20000 }).catch(() => {})
  const aviso = limpio(await verde.innerText().catch(() => ''))
  numero = (aviso.match(/RQ-\d{4}-\d{4}/) ?? [''])[0]
  comprobar(Boolean(numero), `aviso: «${aviso}»`)
  if (!numero) throw new Error('No se registró el requerimiento: lo demás no tiene qué mirar.')
  const tarjeta = pagina.locator(`[data-rq="${numero}"]`)
  await tarjeta.waitFor({ timeout: 20000 })
  // Un momento más por si un segundo envío colado tardara en entrar.
  await pagina.waitForTimeout(1500)
  const despues = await cuantos()
  comprobar(despues === antes + 1 && (await tarjeta.count()) === 1, `queda un solo RQ aunque se tocó tres veces (${antes} → ${despues})`)
  const texto = limpio(await tarjeta.innerText())
  comprobar(
    texto.includes(codigo) && texto.includes('Maestranza') && texto.includes(delCatalogo.descripcion) && texto.includes(NUEVO) && texto.includes('Por revisar'),
    `la tarjeta trae código, área, los dos insumos y «Por revisar»: ${texto.slice(0, 260)}`,
  )
  const lineas = await consulta(
    `select l.item, m.codigo as material, l.material_nuevo, l.cantidad::float as cantidad, um.codigo as unidad
       from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
       left join public.materiales m on m.id = l.material_id left join public.unidades_medida um on um.id = l.unidad_medida_id
      where r.numero = $1 order by l.item`,
    [numero],
  )
  comprobar(
    lineas.length === 2 && lineas[0].material === delCatalogo.codigo && lineas[0].cantidad === 3 &&
      lineas[1].material === null && lineas[1].material_nuevo && lineas[1].cantidad === 12.5 && lineas[1].unidad === 'KG',
    `en la base: el primero con su material del catálogo y el segundo como material nuevo en KG (${JSON.stringify(lineas)})`,
  )
  await pagina.screenshot({ path: `${CAPTURAS}/requerimientos.png`, fullPage: true })

  // El ingreso y la salida de vehículos, con sus fotos, los recorre
  // `probar-gasto-y-fotos.mjs` desde el 2026-10-15.
  comprobar(errores.length === 0, `sin errores de consola como Requerimientos ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. Almacén lo revisa primero
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen)
  const aLogistica = await avisosDe(CUENTAS.logistica, numero)
  comprobar(aLogistica.length === 0, `a Logística todavía no le llega nada: primero lo revisa Almacén (${aLogistica.join(' | ')})`)
  await ir(pagina, `${BASE}/avisos`)
  comprobar(limpio(await pagina.locator('body').innerText()).includes(`Requerimiento por revisar: ${numero}`), `a Almacén le llegó «Requerimiento por revisar: ${numero}»`)
  await ir(pagina, `${BASE}/requerimientos/atencion`)
  const fila = pagina.locator('tbody tr', { hasText: numero })
  comprobar((await fila.count()) === 1, `Almacén tiene el ${numero} en su bandeja`)
  await fila.getByRole('button', { name: 'Revisar stock' }).click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.getByRole('button', { name: 'No tengo nada' }).click()
  await ventana.getByRole('button', { name: 'Guardar la revisión' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [rq] = await consulta('select estado from public.requerimientos where numero = $1', [numero])
  comprobar(rq?.estado === 'SIN_STOCK', `lo revisa y no tiene nada: pasa a comprarse (${rq?.estado})`)
  comprobar(errores.length === 0, `sin errores de consola como Almacén ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 3. Logística
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.logistica)
  await ir(pagina, `${BASE}/requerimientos`)
  const tarjeta = pagina.locator(`[data-rq="${numero}"]`)
  await tarjeta.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await tarjeta.count()) === 1, 'Logística ve el RQ recién registrado')
  comprobar((await pagina.getByRole('button', { name: 'Nuevo requerimiento' }).count()) === 0, 'Logística no tiene «Nuevo requerimiento»')
  comprobar((await tarjeta.getByRole('button', { name: 'Anular' }).count()) === 0, 'ni «Anular»')
  await ir(pagina, `${BASE}/avisos`)
  comprobar(limpio(await pagina.locator('body').innerText()).includes(`Requerimiento por comprar: ${numero}`), `a Logística le llegó «Requerimiento por comprar: ${numero}»`)
  comprobar(errores.length === 0, `sin errores de consola como Logística ${errores.join(' | ')}`)
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length > 0) {
  console.error(`\n${fallas.length} comprobación(es) fallaron.`)
  process.exit(1)
}
console.log('\nTodo bien: RQ con clic real.')
