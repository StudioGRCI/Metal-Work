/**
 * Clic real sobre la entrega 4 del inventario por familia (migración
 * 20261212150000): el préstamo entre códigos y su RQ de reposición. Con la
 * cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Almacén saca para un código B más de lo que le toca: la salida ofrece
 *      «Prestar de otro código» con lo separado para A, propone cuánto tomar,
 *      pide el motivo y no deja enviar si no suma lo que falta. Al confirmar,
 *      la base tiene la salida de 5 para B y el préstamo de 3 de A, y a
 *      Requerimientos le llega el aviso. Lo de A baja de 8 a 5.
 *   2. Requerimientos ve el préstamo en «Préstamos entre códigos» (en su menú y
 *      en «Te toca») y registra el RQ de reposición de A: el RQ pide 3 del
 *      material, va con el código A, y el préstamo pasa a «Reposición pedida».
 *   3. Gerencia consulta la pantalla sin botones. Almacén la ve con «Anular»
 *      solo en lo pendiente.
 *   4. Llega lo comprado y Almacén deja el RQ listo: el préstamo queda
 *      repuesto, el RQ entregado sin salida, y A vuelve a tener 8.
 *   5. En el teléfono (390) y en el monitor (1440), sin salirse de costado.
 *
 * Siembra por SQL un consumible propio de la corrida con un ingreso de 10 y un
 * RQ de A por 8, revisado por Almacén con su sesión. Se puede correr cuantas
 * veces haga falta.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { escribirCodigo } from './campo-codigo.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  requerimientos: 'requerimientos.local@metalwork.test',
  almacen: 'almacen.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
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

/** Corre `sql` con la sesión de `correo`, con su rol y no como dueño de las tablas. */
async function como(correo, sql, valores = [], diferidos = false) {
  await base.query('begin')
  try {
    const [u] = await consulta('select id::text from public.usuarios where correo = $1', [correo])
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [u.id],
    )
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    if (diferidos) await base.query('set constraints all immediate')
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

// ============================================ 0. Lo que se siembra
const sufijo = Date.now().toString(36).slice(-4).toUpperCase()
const CODIGO_A = `PRESTA-A${sufijo}`
const CODIGO_B = `PRESTA-B${sufijo}`
const [material] = await consulta(`
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  select $1, $2,
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND')
  returning id::text, codigo, descripcion`, [`PRB-PR-${sufijo}`, `Disco de prueba del préstamo ${sufijo}`])
await consulta(`
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por)
  select gen_random_uuid(), 'INGRESO', $1::uuid, 10, 'INGRESO_GENERAL', $2, u.id from public.usuarios u where u.correo = $3`,
  [material.id, `GR PRESTAMO ${sufijo}`, CUENTAS.almacen])
const [{ id: areaMtz }] = await consulta(`select id::text from public.areas where codigo = 'MTZ'`)
const rqA = crypto.randomUUID()
await como(CUENTAS.requerimientos, `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Discos para la prueba del préstamo', null, $4::jsonb)`,
  [rqA, areaMtz, CODIGO_A, JSON.stringify([{ material_id: material.id, cantidad: 8 }])])
await como(CUENTAS.almacen, `select public.rq_revisar_stock($1, '[{"item": 1, "en_stock": 8}]', null)`, [rqA])
const deA = async () => {
  const [s] = await como(CUENTAS.almacen, 'select libre, por_codigo from public.stock_libre_en_almacen(array[$1::uuid])', [material.id])
  return { libre: Number(s.libre), a: Number((s.por_codigo ?? []).find((c) => c.codigo === CODIGO_A)?.cantidad ?? 0) }
}
const antes = await deA()
console.log(`    material ${material.codigo}: libre ${antes.libre}, de ${CODIGO_A} ${antes.a}`)
comprobar(antes.libre === 2 && antes.a === 8, `antes: 2 libres y 8 de ${CODIGO_A}`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

// Una foto chica basta: aquí no se prueba el achicado.
const foto = join(CAPTURAS, `prestamo-${sufijo}.jpg`)
{
  const p = await (await navegador.newContext()).newPage()
  const datos = await p.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 480
    const g = c.getContext('2d')
    g.fillStyle = '#8a7'
    g.fillRect(0, 0, 640, 480)
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))
    const b = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
    return btoa(s)
  })
  writeFileSync(foto, Buffer.from(datos, 'base64'))
  await p.context().close()
}

async function entrar(correo, ancho = 1440) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2 })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}
const ir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle', timeout: 120000 })
const texto = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()
const menu = (pagina) =>
  pagina.locator('nav[aria-label="Menú principal"] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
const seSale = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function elegir(pagina, disparador, valor) {
  await disparador.click()
  const buscador = pagina.getByRole('searchbox')
  if (await buscador.isVisible().catch(() => false)) await buscador.fill(valor)
  await pagina.locator('[role="option"]', { hasText: valor }).first().click()
}

/** La ventana de salida, llena para B con `cantidad`. */
async function llenarSalida(pagina, cantidad) {
  await ir(pagina, '/almacen/kardex')
  await pagina.getByRole('button', { name: 'Registrar salida', exact: true }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  await elegir(pagina, v.locator('#sal-material'), material.descripcion)
  if (await v.locator('#sal-destino-codigo').isVisible().catch(() => false)) await v.locator('#sal-destino-codigo').click()
  await escribirCodigo(v.locator('#sal-codigo'), CODIGO_B)
  await v.locator('#sal-cantidad').fill(cantidad)
  await v.locator('#sal-motivo').fill(`Vale del préstamo ${sufijo}`)
  await v.locator('#sal-recibe').fill('Soldador de la prueba')
  await v.locator('#sal-foto').setInputFiles(foto)
  return v
}

// ============================================ 1. Almacén presta de A para B
let salidaId = null
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen)
  const suyo = await menu(pagina)
  comprobar(suyo.includes('/almacen/prestamos'), 'Almacén tiene «Préstamos entre códigos» en su menú')

  // Sin pasar de lo libre, no se ofrece el préstamo.
  let v = await llenarSalida(pagina, '2')
  comprobar((await v.locator('[data-prestamo]').count()) === 0, 'con 2 (lo libre), la salida no ofrece prestar')
  v = v.page().locator('[role="dialog"]')
  await v.locator('#sal-cantidad').fill('5')
  const paso = v.locator('[data-prestamo]')
  await paso.waitFor({ timeout: 10000 }).catch(() => {})
  comprobar((await paso.count()) === 1, 'con 5, la salida ofrece «Prestar de otro código»')
  const propuesto = await paso.locator(`[data-prestamo-de="${CODIGO_A}"]`).inputValue().catch(() => '')
  comprobar(propuesto === '3', `propone tomar 3 de ${CODIGO_A} (propone «${propuesto}»)`)
  const dice = await texto(paso).catch(() => '')
  comprobar(dice.includes('Se avisará a Requerimientos') && dice.includes(CODIGO_A), `dice a quién se avisa: «${dice.slice(0, 160)}…»`)
  const confirmar = v.getByRole('button', { name: 'Confirmar salida' })
  // Si lo tomado no suma lo que falta, no se envía.
  await paso.locator(`[data-prestamo-de="${CODIGO_A}"]`).fill('2')
  comprobar(await confirmar.isDisabled(), 'tomando 2 (falta 3), «Confirmar salida» queda apagado')
  comprobar((await texto(paso)).includes('tiene que sumar 3'), 'y dice cuánto tiene que sumar')
  await paso.locator(`[data-prestamo-de="${CODIGO_A}"]`).fill('3')
  await v.locator('#sal-prestamo-motivo').fill(`Se necesitaba hoy para ${CODIGO_B}; ${CODIGO_A} entra la otra semana.`)
  await pagina.screenshot({ path: join(CAPTURAS, 'prestamo-salida-1440.png') })
  comprobar(await confirmar.isEnabled(), 'con 3 y el motivo, «Confirmar salida» se enciende')
  await confirmar.click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  const [p] = await consulta(
    `select p.cantidad::float, p.codigo_dueno, p.codigo_destino, p.estado, m.cantidad::float as salio, m.codigo_interno, m.id::text as mov
       from public.prestamos_entre_codigos p join public.movimientos_materiales m on m.id = p.movimiento_id
      where p.material_id = $1`, [material.id])
  salidaId = p?.mov ?? null
  comprobar(p?.cantidad === 3 && p?.codigo_dueno === CODIGO_A && p?.codigo_destino === CODIGO_B && p?.estado === 'PENDIENTE',
    `en la base, el préstamo: ${JSON.stringify(p && { cantidad: p.cantidad, de: p.codigo_dueno, para: p.codigo_destino, estado: p.estado })}`)
  comprobar(p?.salio === 5 && p?.codigo_interno === CODIGO_B, `la salida: ${p?.salio} para ${p?.codigo_interno}`)
  const ahora = await deA()
  comprobar(ahora.libre === 0 && ahora.a === 5, `después: libre ${ahora.libre} y de ${CODIGO_A} ${ahora.a} (se esperaba 0 y 5)`)
  const [aviso] = await consulta(
    `select count(*)::int as n from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
      where u.correo = $1 and n.origen_id = $2::uuid`, [CUENTAS.requerimientos, salidaId])
  comprobar(aviso?.n === 1, `a Requerimientos le llegó el aviso (${aviso?.n})`)

  await ir(pagina, '/almacen/prestamos')
  const fila = pagina.locator(`tr[data-prestamo]`, { hasText: material.descripcion })
  comprobar((await fila.getByRole('button', { name: /^Anular el préstamo/ }).count()) === 1, 'Almacén ve «Anular» en lo pendiente')
  comprobar((await fila.locator('[data-registrar-reposicion]').count()) === 0, 'Almacén no registra el RQ de reposición')
  comprobar(errores.length === 0, `sin errores de consola como Almacén ${errores.join(' | ')}`)
  await contexto.close()
}

// ============================================ 2. Requerimientos registra la reposición
let rqReposicion = null
for (const ancho of [390, 1440]) {
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos, ancho)
  if (ancho === 1440) {
    comprobar((await menu(pagina)).includes('/almacen/prestamos'), 'Requerimientos tiene «Préstamos entre códigos» en su menú')
    await ir(pagina, '/')
    const teToca = await texto(pagina.locator('main'))
    comprobar(/préstamos? entre códigos sin su RQ de reposición/.test(teToca), '«Te toca» le cuenta el préstamo sin RQ')
    // En «Stock en almacén», al dueño le dicen lo que le deben.
    await ir(pagina, `/almacen/stock?q=${encodeURIComponent(material.codigo)}`)
    const deben = await pagina.locator(`tr[data-material="${material.codigo}"] [data-le-deben="${CODIGO_A}"]`).first().innerText().catch(() => '')
    comprobar(deben.replace(/\s+/g, ' ').trim() === `Le deben 3 UND: prestado a ${CODIGO_B}`, `en el stock, ${CODIGO_A}: «${deben}»`)
    await pagina.screenshot({ path: join(CAPTURAS, 'prestamo-stock-le-deben-1440.png') })
  }
  await ir(pagina, '/almacen/prestamos')
  const fila = pagina.locator('tr[data-prestamo]', { hasText: material.descripcion })
  comprobar((await fila.count()) === 1, `(${ancho}) ve el préstamo por reponer`)
  comprobar((await texto(fila)).includes(CODIGO_A) && (await texto(fila)).includes(CODIGO_B), `(${ancho}) con ${CODIGO_A} → ${CODIGO_B}`)
  comprobar((await seSale(pagina)) <= 0, `(${ancho}) la página no se sale de costado (${await seSale(pagina)} px)`)
  comprobar((await fila.getByRole('button', { name: /^Anular el préstamo/ }).count()) === 0, `(${ancho}) Requerimientos no anula`)
  await pagina.screenshot({ path: join(CAPTURAS, `prestamo-lista-requerimientos-${ancho}.png`), fullPage: true })
  if (ancho === 390) {
    await contexto.close()
    continue
  }
  await fila.locator('[data-registrar-reposicion]').click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  await v.locator('select[name="area_id"]').selectOption({ label: 'Maestranza' })
  await pagina.screenshot({ path: join(CAPTURAS, 'prestamo-rq-de-reposicion-1440.png') })
  await v.getByRole('button', { name: 'Registrar el RQ' }).click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  const [p] = await consulta(
    `select p.estado, r.id::text as rq, r.codigo_interno, r.estado as rq_estado, l.cantidad::float, l.material_id::text
       from public.prestamos_entre_codigos p join public.requerimientos r on r.id = p.requerimiento_reposicion_id
       join public.requerimiento_lineas l on l.requerimiento_id = r.id where p.material_id = $1`, [material.id])
  rqReposicion = p?.rq ?? null
  const listo = await pagina.locator('main p[role="status"]').first().innerText().catch(() => '')
  comprobar(/RQ/.test(listo), `el aviso de arriba dice lo que pasó aunque la fila se fue: «${listo.slice(0, 120)}»`)
  comprobar(p?.estado === 'REPOSICION_PEDIDA' && p?.codigo_interno === CODIGO_A && p?.cantidad === 3 && p?.material_id === material.id,
    `en la base, el RQ de reposición: ${JSON.stringify(p && { estado: p.estado, codigo: p.codigo_interno, cantidad: p.cantidad, rq: p.rq_estado })}`)
  await ir(pagina, '/almacen/prestamos?vista=pedida')
  comprobar((await pagina.locator('tr[data-prestamo]', { hasText: material.descripcion }).count()) === 1, 'el préstamo pasa a «Reposición pedida»')
  await pagina.screenshot({ path: join(CAPTURAS, 'prestamo-pedida-1440.png'), fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola como Requerimientos ${errores.join(' | ')}`)
  await contexto.close()
}

// ============================================ 3. Gerencia consulta, sin botones
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia)
  comprobar((await menu(pagina)).includes('/almacen/prestamos'), 'Gerencia tiene la pantalla en su menú (consulta)')
  await ir(pagina, '/almacen/prestamos?vista=pedida')
  const fila = pagina.locator('tr[data-prestamo]', { hasText: material.descripcion })
  comprobar((await fila.count()) === 1, 'Gerencia ve el préstamo')
  await pagina.screenshot({ path: join(CAPTURAS, 'prestamo-gerencia-1440.png'), fullPage: true })
  await ir(pagina, `/almacen/prestamos?vista=pedida&q=${encodeURIComponent(material.codigo)}`)
  comprobar((await pagina.locator('tr[data-prestamo]').count()) === 1, 'el buscador encuentra el préstamo por el código del material')
  await ir(pagina, '/almacen/prestamos?vista=pedida&q=nada-que-coincida-563')
  comprobar((await pagina.locator('tr[data-prestamo]').count()) === 0 && (await texto(pagina.locator('main'))).includes('Ningún préstamo coincide'),
    'y dice cuando nada coincide')
  comprobar((await pagina.locator('main button[data-registrar-reposicion], main button[data-anular-prestamo]').count()) === 0, 'sin botones')
  await ir(pagina, '/almacen/prestamos')
  comprobar((await pagina.locator('main button[data-registrar-reposicion], main button[data-anular-prestamo]').count()) === 0,
    'tampoco en «Por reponer»')
  comprobar(errores.length === 0, `sin errores de consola como Gerencia ${errores.join(' | ')}`)
  await contexto.close()
}

// ============================================ 4. Llega lo comprado: queda repuesto
await consulta(`
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por)
  select gen_random_uuid(), 'INGRESO', $1::uuid, 3, 'INGRESO_GENERAL', $2, u.id from public.usuarios u where u.correo = $3`,
  [material.id, `GR REPOSICION ${sufijo}`, CUENTAS.almacen])
{
  // Almacén lo revisa con clic, en Atención, y tiene todo: la fila se va (el RQ se da
  // por entregado sin salida) y arriba se dice que no hay nada que recoger.
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen)
  await ir(pagina, '/requerimientos/atencion')
  const fila = pagina.locator(`#rq-${rqReposicion}`)
  comprobar((await fila.count()) === 1, 'el RQ de reposición está en «Atención» de Almacén')
  // Todavía por revisar: Almacén revisa el stock y tiene todo.
  await fila.getByRole('button', { name: 'Revisar stock' }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  await v.getByRole('button', { name: 'Tengo todo' }).click()
  await v.getByRole('button', { name: 'Guardar la revisión' }).click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  await pagina.waitForTimeout(1500)
  const dice = (await pagina.locator('body').innerText()).replace(/\s+/g, ' ')
  comprobar(/Repuso lo que Almacén prestó/.test(dice) && /no hay nada que recoger/.test(dice), 'la pantalla dice que repuso y que no hay nada que recoger')
  await pagina.screenshot({ path: join(CAPTURAS, 'prestamo-atencion-repuesto-1440.png') })
  comprobar(errores.length === 0, `sin errores de consola en Atención ${errores.join(' | ')}`)
  await contexto.close()
}
{
  const [p] = await consulta(
    `select p.estado, r.estado as rq from public.prestamos_entre_codigos p join public.requerimientos r on r.id = p.requerimiento_reposicion_id
      where p.material_id = $1`, [material.id])
  comprobar(p?.estado === 'REPUESTO' && p?.rq === 'ENTREGADO', `listo el RQ: préstamo ${p?.estado}, RQ ${p?.rq}`)
  const [recoger] = await consulta(
    `select count(*) filter (where cuerpo ilike '%puede recogerlo%')::int as recoger, count(*) filter (where titulo like 'Nada que recoger%')::int as nada
       from public.notificaciones where origen_tabla = 'requerimientos' and origen_id = $1::uuid`, [rqReposicion])
  comprobar(recoger?.recoger === 0 && recoger?.nada > 0, `ningún aviso dice «puede recogerlo» (${recoger?.recoger}); ${recoger?.nada} dicen «Nada que recoger»`)
  const fin = await deA()
  comprobar(fin.a === 8 && fin.libre === 0, `${CODIGO_A} vuelve a tener 8 (tiene ${fin.a}), libre ${fin.libre}`)
  const { pagina, contexto } = await entrar(CUENTAS.requerimientos)
  await ir(pagina, `/almacen/stock?q=${encodeURIComponent(material.codigo)}`)
  comprobar((await pagina.locator(`tr[data-material="${material.codigo}"] [data-le-deben]`).count()) === 0, 'repuesto, el stock ya no dice «Le deben»')
  await ir(pagina, '/almacen/prestamos?vista=repuestos')
  const fila = pagina.locator('tr[data-prestamo]', { hasText: material.descripcion })
  comprobar((await texto(fila)).includes('repuesto el'), `«Repuestos» lo dice: «${(await texto(fila)).slice(0, 140)}»`)
  await pagina.screenshot({ path: join(CAPTURAS, 'prestamo-repuesto-1440.png'), fullPage: true })
  await contexto.close()
}

// ============================================ 5. La salida en el teléfono
{
  const { pagina, contexto } = await entrar(CUENTAS.almacen, 390)
  // Lo de A otra vez es 8 y libre 0: pedir 2 para B obliga a prestar 2.
  const v = await llenarSalida(pagina, '2')
  const paso = v.locator('[data-prestamo]')
  await paso.waitFor({ timeout: 10000 }).catch(() => {})
  comprobar((await paso.count()) === 1, '(390) en el teléfono también ofrece prestar')
  await paso.scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'prestamo-salida-390.png') })
  comprobar((await seSale(pagina)) <= 0, `(390) la ventana no se sale de costado (${await seSale(pagina)} px)`)
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length > 0) {
  console.error(`\n${fallas.length} comprobación(es) fallaron.`)
  process.exit(1)
}
console.log('\nTodo bien: Almacén presta, Requerimientos repone, Gerencia consulta y el préstamo queda repuesto.')
