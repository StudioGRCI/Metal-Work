/**
 * Un insumo comprado a medias se completa con otra orden (migración 20270122120000), con
 * clic real y la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Logística marca en «Por comprar» el mismo material de dos RQ (6 y 4) y compra 7,
 *      porque el proveedor no tiene más. La ventana dice a quién le alcanza y a quién no, y
 *      pregunta qué pasa con los 3 que faltan. Viene elegido «Se compra después».
 *   2. Al emitirla, los 7 van en la orden y los 3 siguen en «Por comprar» con su RQ, que
 *      dice que se compran aparte. Con otra orden se completan. Antes contestaba «Ya va en
 *      otra compra» y no había cómo pedirlos.
 *   3. «Con esto alcanza» deja el insumo entero en la orden: no queda nada por comprar.
 *   4. Al corregir la cantidad de una orden ya emitida, la misma pregunta.
 *   5. Si esa orden vuelve a subir, toma lo que había quedado aparte y lo dice: no se compra
 *      dos veces.
 *   6. Desde Órdenes de compra se cambia después lo elegido: la que compró menos vuelve a
 *      poner lo que falta «Por comprar», y al revés.
 *   7. Con dos materiales a medias en la misma orden, cada uno viene como está y cambiar uno
 *      no toca el otro.
 *   8. Almacén no deja listo un RQ con eso por comprar sin decir por qué, y a quien lo pidió
 *      se le dice que eso no se compró, no que pase a recogerlo.
 *
 * Emite sus propios RQ y OC (siete y cinco por ancho) y los deja: un documento numerado no
 * se borra. Pedir y revisar el stock se hace con las funciones de la base y la sesión de
 * quien lo hace.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'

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

const usuario = async (puesto) => (await consulta('select id::text from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`]))[0]?.id

/** Un paso con la función de la base y la sesión de quien lo da, confirmado. */
async function como(puesto, sql, valores = []) {
  const id = await usuario(puesto)
  if (!id) throw new Error(`No hay cuenta de ${puesto}: prepara el banco de nuevo.`)
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true),
                             set_config('request.jwt.claim.role', 'authenticated', true)`, [JSON.stringify({ sub: id, role: 'authenticated' }), id])
    await base.query('set local role authenticated')
    const { rows } = await base.query(sql, valores)
    await base.query('commit')
    return rows
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------------------ los datos de la prueba
const SUFIJO = String(100000 + (Date.now() % 900000))
const [{ id: und }] = await consulta(`select id::text from public.unidades_medida where codigo = 'UND'`)
const [{ id: categoria }] = await consulta(`select id::text from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)
const [maestranza] = await consulta(`select id::text from public.areas where codigo = 'MTZ'`)
const [proveedor] = await consulta(
  `select id::text, razon_social, numero_documento as ruc from public.proveedores where activo and tipo_documento = 'RUC' and direccion is not null order by razon_social limit 1`,
)
if (!proveedor || !maestranza || !und) throw new Error('Al banco le faltan proveedor, área o unidad: prepáralo de nuevo.')

async function materialNuevo(n, nombre) {
  const descripcion = `${nombre} ${SUFIJO}-${n}`
  const [{ id }] = await consulta(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values ($1, $2, $3, $4) returning id::text`,
    [`MEDIAS-${SUFIJO}-${n}`, descripcion, categoria, und],
  )
  return { id, descripcion }
}

/** Un RQ de Maestranza con ese material, que Almacén ya revisó: no hay, o tiene una parte. */
async function pedir(material, cantidad, enStock = 0) {
  const id = randomUUID()
  await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, 'PLANTA', 'Consumibles para el armado de la tolva', null, $3::jsonb)`, [
    id, maestranza.id, JSON.stringify([{ material_id: material.id, cantidad }]),
  ])
  await como('almacen', 'select public.rq_revisar_stock($1, $2::jsonb, null)', [id, JSON.stringify([{ item: 1, en_stock: enStock }])])
  const [{ numero }] = await consulta('select numero from public.requerimientos where id = $1', [id])
  return { id, numero }
}

/** «6 en OC, 1 en OC, 3 por comprar»: cómo están los insumos del RQ, en orden. */
const estan = async (rq) =>
  (await consulta(
    `select string_agg(l.cantidad::float8 || case when l.orden_compra_id is null then ' por comprar' else ' en OC' end, ', ' order by l.item) as como
       from public.requerimiento_lineas l where l.requerimiento_id = $1`, [rq.id]))[0].como
const ocDe = async (rq) =>
  consulta(
    `select distinct c.id::text, c.numero, d.cantidad::float8 from public.requerimiento_lineas l
       join public.ordenes_compra_materiales c on c.id = l.orden_compra_id join public.orden_compra_material_detalles d on d.id = l.orden_compra_detalle_id
      where l.requerimiento_id = $1 order by c.numero`, [rq.id])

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
  escuchar(pagina, `${puesto} (${ancho})`)
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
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

function escuchar(pagina, quien) {
  const anotar = (texto) => errores.push(`${quien}: ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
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


const porComprar = '/requerimientos/atencion?vista=comprar'
const ventanaDe = (pagina) => pagina.locator('[role="dialog"]')
const pregunta = (pagina) => ventanaDe(pagina).locator('[data-lo-que-no-se-compra]')

/** Marca lo que falta de ese material y abre «Generar OC», con el proveedor y el precio puestos. */
async function abrirCompra(pagina, material, rqs, otros = []) {
  await ir(pagina, porComprar)
  for (const [m, rq] of otros) await pagina.getByRole('checkbox', { name: `Marcar ${m.descripcion} del ${rq.numero}` }).first().check()
  for (const rq of rqs) await pagina.getByRole('checkbox', { name: `Marcar ${material.descripcion} del ${rq.numero}` }).first().check()
  await pagina.getByRole('button', { name: /Generar OC · / }).first().click()
  const v = ventanaDe(pagina)
  await v.waitFor()
  await v.locator('#ocd-proveedor').click()
  await pagina.keyboard.type(proveedor.ruc)
  await pagina.getByRole('option', { name: new RegExp(proveedor.ruc) }).first().click()
  await v.locator('[id^="ocd-precio-"]').first().fill('12')
  return v
}

async function emitir(pagina) {
  const v = ventanaDe(pagina)
  await v.getByRole('button', { name: 'Emitir orden de compra' }).click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  comprobar((await v.count()) === 0, `la orden se emitió ${(await v.count()) ? limpio(await v.locator('[role="alert"]').innerText().catch(() => '')) : ''}`)
  const aviso = pagina.locator('main [role="status"]').filter({ hasText: /OC-/ }).first()
  await aviso.waitFor({ timeout: 20000 }).catch(() => {})
  return limpio(await aviso.innerText().catch(() => ''))
}

for (const ancho of ANCHOS) {
  console.log(`\n== ${ancho} px`)
  const disco = await materialNuevo(`${ancho}A`, 'Disco de corte 7 pulgadas')
  const lija = await materialNuevo(`${ancho}B`, 'Lija al agua grano 220')
  const a = await pedir(disco, 6)
  const b = await pedir(disco, 4)
  const c = await pedir(lija, 10)
  const logistica = await sesion('logistica', ancho)

  // ---------------------------------------------------------------- 1. compra 7 de 10
  let v = await abrirCompra(logistica, disco, [a, b])
  comprobar((await pregunta(logistica).count()) === 0, 'con lo que falta de los dos, 10, no pregunta nada')
  await v.locator('[id^="ocd-cant-"]').first().fill('7')
  await pregunta(logistica).waitFor()
  let texto = limpio(await pregunta(logistica).innerText())
  comprobar(texto.includes('Esta orden compra 7 de 10 UND que faltan. Lo demás, 3 UND'), `al bajarla a 7 dice cuánto queda: «${texto}»`)
  comprobar(await v.getByRole('radio', { name: /Se compra después/ }).isChecked(), 'viene elegido «Se compra después»')
  let insumos = limpio(await v.locator('ul', { hasText: b.numero }).last().innerText())
  comprobar(insumos.includes(`6 UND ${disco.descripcion} · ${a.numero}`) && insumos.includes(`1 de 4 UND ${disco.descripcion} · ${b.numero}`) && insumos.includes('quedan 3 UND por comprar'),
    `al ${a.numero} le alcanza y al ${b.numero} le quedan 3: «${insumos}»`)
  await sinDesborde(logistica, 'la ventana de la orden')
  await capturar(logistica, `a-medias-${ancho}-01-la-pregunta.png`, pregunta(logistica))
  await v.locator('[id^="ocd-cant-"]').first().fill('5')
  insumos = limpio(await v.locator('ul', { hasText: b.numero }).last().innerText())
  comprobar(insumos.includes('no va en esta orden: sigue por comprar'), 'con 5, al segundo no le toca nada y lo dice')
  await v.locator('[id^="ocd-cant-"]').first().fill('7')
  let aviso = await emitir(logistica)
  comprobar(/OC-\d+-MW emitida con 2 insumos\. Lo que no compra sigue en «Por comprar»\./.test(aviso), `lo confirma: «${aviso}»`)

  // ---------------------------------------------------------------- 2. los 3 se completan con otra
  comprobar((await estan(a)) === '6 en OC' && (await estan(b)) === '1 en OC, 3 por comprar', `en la base: ${await estan(a)} · ${await estan(b)}`)
  const [primera] = await ocDe(b)
  comprobar(primera?.cantidad === 7, `la ${primera?.numero} compra 7`)
  await ir(logistica, porComprar)
  const fila = limpio(await logistica.locator('main').innerText())
  comprobar(fila.includes(b.numero) && fila.includes(disco.descripcion) && !fila.includes(a.numero), `«Por comprar» sigue con lo del ${b.numero} y ya no con lo del ${a.numero}`)
  comprobar(fila.includes(`No alcanzó en la ${primera?.numero}`), 'y dice en qué orden no alcanzó')
  await capturar(logistica, `a-medias-${ancho}-02-por-comprar.png`, logistica.getByText(disco.descripcion).first())

  const requerimientos = await sesion('requerimientos', ancho)
  await ir(requerimientos, `/requerimientos?q=${encodeURIComponent(b.numero)}`)
  await requerimientos.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true }))
  const suyo = limpio(await requerimientos.locator('main').innerText())
  comprobar(suyo.includes(`Se compra aparte: no alcanzó en la ${primera?.numero}`), `quien lo pidió lee por qué va aparte${suyo.includes(b.numero) ? '' : ' (su RQ no salió)'}`)
  comprobar(!suyo.includes('Se compra otra vez'), 'y no que se compra otra vez')
  await sinDesborde(requerimientos, 'su requerimiento')
  await capturar(requerimientos, `a-medias-${ancho}-03-el-requerimiento.png`, requerimientos.getByText('Se compra aparte').first())

  v = await abrirCompra(logistica, disco, [b])
  comprobar((await v.locator('[id^="ocd-cant-"]').first().inputValue()) === '3', 'la segunda orden trae los 3 que faltan')
  aviso = await emitir(logistica)
  comprobar(/emitida con 1 insumo\. Espera/.test(aviso), `la segunda orden sale entera: «${aviso}»`)
  comprobar((await estan(b)) === '1 en OC, 3 en OC' && (await ocDe(b)).length === 2, `el ${b.numero} va en dos órdenes: ${await estan(b)}`)

  // ---------------------------------------------------------------- 3. con esto alcanza
  v = await abrirCompra(logistica, lija, [c])
  await v.locator('[id^="ocd-cant-"]').first().fill('8')
  await v.getByRole('radio', { name: /Con esto alcanza/ }).check()
  insumos = limpio(await v.locator('ul', { hasText: c.numero }).last().innerText())
  comprobar(insumos.includes('10 UND') && !insumos.includes('por comprar'), `el insumo va entero: «${insumos}»`)
  await capturar(logistica, `a-medias-${ancho}-04-con-esto-alcanza.png`, pregunta(logistica))
  aviso = await emitir(logistica)
  comprobar(/emitida con 1 insumo\. Espera/.test(aviso), `la orden sale: «${aviso}»`)
  comprobar((await estan(c)) === '10 en OC', `no queda nada por comprar: ${await estan(c)}`)

  // ---------------------------------------------------------------- 4. al corregir la cantidad
  const [segunda] = (await ocDe(b)).filter((o) => o.id !== primera.id)
  await ir(logistica, `/compras/ordenes?q=${segunda.numero}`)
  await logistica.getByRole('button', { name: `Corregir la compra ${segunda.numero}` }).first().click()
  v = ventanaDe(logistica)
  const cantidad = v.locator('input[type="number"]').first()
  await cantidad.waitFor()
  comprobar((await pregunta(logistica).count()) === 0, 'al abrir «Corregir» no pregunta nada')
  await cantidad.fill('2')
  await pregunta(logistica).waitFor()
  texto = limpio(await pregunta(logistica).innerText())
  comprobar(texto.includes('Esta orden compra 2 de 3 UND que faltan. Lo demás, 1 UND'), `al bajarla a 2: «${texto}»`)
  await capturar(logistica, `a-medias-${ancho}-05-corregir.png`, pregunta(logistica))
  await v.locator('textarea').first().fill('El proveedor solo tiene 2 en su almacén')
  await v.getByRole('button', { name: /Guardar|Corregir/ }).last().click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  comprobar((await v.count()) === 0, `la corrección se guardó ${(await v.count()) ? limpio(await v.locator('[role="alert"]').innerText().catch(() => '')) : ''}`)
  comprobar((await estan(b)) === '1 en OC, 2 en OC, 1 por comprar', `queda 1 por comprar: ${await estan(b)}`)

  // ---------------------------------------------------------------- 5. si la orden sube, lo que quedó aparte vuelve a ella
  await ir(logistica, `/compras/ordenes?q=${segunda.numero}`)
  let linea = logistica.locator(`[data-a-medias="${segunda.numero}"]`)
  texto = limpio(await linea.innerText().catch(() => ''))
  comprobar(texto.includes(`No alcanzó: queda 1 UND de ${disco.descripcion} por comprar en otra orden (${b.numero})`), `la ${segunda.numero} lo dice en su fila: «${texto}»`)
  await logistica.getByRole('button', { name: `Corregir la compra ${segunda.numero}` }).first().click()
  v = ventanaDe(logistica)
  await v.locator('input[type="number"]').first().waitFor()
  await v.locator('input[type="number"]').first().fill('3')
  texto = limpio(await v.locator('fieldset').first().innerText())
  comprobar(texto.includes(`Con esto la orden toma también 1 UND que había quedado por comprar en otra (${b.numero})`), `al volver a 3 dice que toma lo que había quedado: «${texto}»`)
  await capturar(logistica, `a-medias-${ancho}-06-vuelve-a-la-orden.png`, v.getByText('Con esto la orden toma').first())
  await v.locator('textarea').first().fill('El proveedor consiguió el que faltaba')
  await v.getByRole('button', { name: 'Corregir', exact: true }).last().click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  comprobar((await estan(b)) === '1 en OC, 2 en OC, 1 en OC', `ya no se compra dos veces: ${await estan(b)}`)

  await ir(requerimientos, `/requerimientos?q=${encodeURIComponent(b.numero)}`)
  await requerimientos.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true }))
  texto = limpio(await requerimientos.locator(`[data-rq="${b.numero}"]`).first().innerText())
  comprobar(texto.includes(`Va aparte: no alcanzó en la ${primera.numero}`) && !texto.includes('Se compra'), `quien lo pidió ya no lee que falta comprarlo: «${texto.slice(0, 500)}»`)

  // ---------------------------------------------------------------- 6. lo elegido se cambia después
  const [deLija] = await ocDe(c)
  const cambiar = async (opcion) => {
    await ir(logistica, `/compras/ordenes?q=${deLija.numero}`)
    linea = logistica.locator(`[data-a-medias="${deLija.numero}"]`)
    const dice = limpio(await linea.locator('ul').innerText())
    await linea.locator('[data-cambiar-lo-que-falta]').click()
    v = ventanaDe(logistica)
    await v.waitFor()
    await v.getByRole('radio', { name: opcion }).check()
    return dice
  }
  const guardar = async () => {
    await v.getByRole('button', { name: 'Guardar' }).click()
    await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
    const dicho = logistica.locator('main').getByText(/^Listo: /).first()
    await dicho.waitFor({ timeout: 20000 }).catch(() => {})
    return limpio(await dicho.innerText().catch(() => ''))
  }
  texto = await cambiar(/Se compra después/)
  comprobar(texto === `Compró menos: faltan 2 UND de ${lija.descripcion} para ${c.numero}, y ninguna orden los compra.`, `la ${deLija.numero} dice que compró menos: «${texto}»`)
  await sinDesborde(logistica, 'Órdenes de compra con la ventana')
  await capturar(logistica, `a-medias-${ancho}-07-comprar-lo-que-falta.png`)
  aviso = await guardar()
  comprobar(aviso.includes('lo que falta quedó en «Por comprar»') && (await estan(c)) === '8 en OC, 2 por comprar', `quedan 2 por comprar: «${aviso}» · ${await estan(c)}`)
  await capturar(logistica, `a-medias-${ancho}-08-en-su-fila.png`, linea)
  await cambiar(/Con esto alcanza/)
  aviso = await guardar()
  comprobar(aviso.includes('con esta orden alcanza') && (await estan(c)) === '8 en OC, 2 en OC', `y vuelven a la orden: «${aviso}» · ${await estan(c)}`)
  await cambiar(/Se compra después/)
  await guardar()
  comprobar((await estan(c)) === '8 en OC, 2 por comprar', `y otra vez por comprar, en el mismo renglón: ${await estan(c)}`)

  // ---------------------------------------------------------------- 7. con dos materiales, cambiar uno no toca el otro
  const cinta = await materialNuevo(`${ancho}C`, 'Cinta de enmascarar 1 pulgada')
  const trapo = await materialNuevo(`${ancho}D`, 'Trapo industrial blanco')
  const [d, e] = [await pedir(cinta, 10), await pedir(trapo, 10)]
  v = await abrirCompra(logistica, cinta, [d], [[trapo, e]])
  for (const n of [0, 1]) {
    await v.locator('[id^="ocd-precio-"]').nth(n).fill('12')
    await v.locator('[id^="ocd-cant-"]').nth(n).fill('8')
  }
  await v.getByRole('radio', { name: /Con esto alcanza/ }).first().check()
  await emitir(logistica)
  const antes = [await estan(d), await estan(e)]
  comprobar(antes.toSorted().join(' · ') === '10 en OC · 8 en OC, 2 por comprar', `un material alcanza y el otro se compra después: ${antes.join(' · ')}`)
  const [alcanza, falta] = antes[0] === '10 en OC' ? [d, e] : [e, d]
  const [deDos] = await ocDe(d)
  await ir(logistica, `/compras/ordenes?q=${deDos.numero}`)
  await logistica.locator(`[data-a-medias="${deDos.numero}"] [data-cambiar-lo-que-falta]`).click()
  v = ventanaDe(logistica)
  await v.waitFor()
  comprobar(await v.getByRole('button', { name: 'Guardar' }).isDisabled(), 'al abrir viene cada material como está, y no hay nada que guardar')
  texto = (await v.locator('[data-ahora]').allInnerTexts()).map(limpio).toSorted().join(' ')
  comprobar(texto === 'Ahora: 2 UND por comprar en otra orden. Ahora: 2 UND que ninguna orden compra.', `y dice cómo está cada uno: «${texto}»`)
  await capturar(logistica, `a-medias-${ancho}-10-dos-materiales.png`)
  const grupo = pregunta(logistica).filter({ has: logistica.locator('input:checked') })
  for (const n of [0, 1]) if (await grupo.nth(n).getByRole('radio', { name: /Se compra después/ }).isChecked()) await grupo.nth(n).getByRole('radio', { name: /Con esto alcanza/ }).check()
  await guardar()
  comprobar((await estan(falta)) === '8 en OC, 2 en OC' && (await estan(alcanza)) === '10 en OC', `solo cambió el que se tocó: ${await estan(falta)} · ${await estan(alcanza)}`)

  // ---------------------------------------------------------------- 8. Almacén no lo cierra sin decir por qué
  const almacen = await sesion('almacen', ancho)
  await ir(almacen, '/requerimientos/atencion')
  await almacen.locator(`#rq-${c.id}`).getByRole('button', { name: 'Listo en almacén' }).first().click()
  v = ventanaDe(almacen)
  await v.waitFor()
  texto = limpio(await v.innerText())
  comprobar(v && texto.includes(`2 UND de ${lija.descripcion}`) && texto.includes('Si lo dejas listo así, ya no se compra.'), `«Listo en almacén» dice qué falta comprar: «${texto}»`)
  await capturar(almacen, `a-medias-${ancho}-09-listo-en-almacen.png`)
  await v.locator('textarea').fill('ya está')
  await v.getByRole('button', { name: 'Dejar listo' }).click()
  await almacen.waitForTimeout(800)
  comprobar((await v.count()) === 1, 'con una nota de 7 letras no se envía')
  await v.locator('textarea').fill('El área dijo que con 8 le alcanza')
  await v.getByRole('button', { name: 'Dejar listo' }).click()
  await v.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  const [{ estado }] = await consulta('select estado from public.requerimientos where id = $1', [c.id])
  comprobar(estado === 'LISTO_EN_ALMACEN', `con el porqué, queda listo (${estado}) ${(await v.count()) ? limpio(await v.locator('[role="alert"]').innerText().catch(() => '')) : ''}`)
  await ir(requerimientos, `/requerimientos?q=${encodeURIComponent(c.numero)}`)
  await requerimientos.evaluate(() => document.querySelectorAll('main details').forEach((x) => { x.open = true }))
  texto = limpio(await requerimientos.locator(`[data-rq="${c.numero}"] li[data-insumo="2"]`).first().innerText())
  comprobar(texto.includes('No se compraron 2 UND: Almacén lo dejó listo sin eso') && !texto.includes('para recoger'), `a quien lo pidió no se le manda a recoger lo que no hay: «${texto}»`)
  await capturar(requerimientos, `a-medias-${ancho}-11-listo-sin-eso.png`, requerimientos.getByText('No se compraron').first())

  // Del que se quedó entero fuera, lo que Almacén sí tenía se recoge igual.
  const broca = await materialNuevo(`${ancho}E`, 'Broca de cobalto 10 mm')
  const [g, f] = [await pedir(broca, 6), await pedir(broca, 10, 4)]
  v = await abrirCompra(logistica, broca, [g, f])
  await v.locator('[id^="ocd-cant-"]').first().fill('6')
  await emitir(logistica)
  comprobar((await estan(g)) === '6 en OC' && (await estan(f)) === '10 por comprar', `la orden alcanza solo para ${g.numero}: ${await estan(g)} · ${await estan(f)}`)
  await como('almacen', 'select public.rq_marcar_listo_en_almacen($1, $2)', [f.id, 'El área se arregla con las 4 que hay'])
  await ir(requerimientos, `/requerimientos?q=${encodeURIComponent(f.numero)}`)
  await requerimientos.evaluate(() => document.querySelectorAll('main details').forEach((x) => { x.open = true }))
  texto = limpio(await requerimientos.locator(`[data-rq="${f.numero}"] li[data-insumo="1"]`).first().innerText())
  comprobar(texto.includes('No se compraron 6 UND') && texto.includes('4 UND para recoger en Almacén'), `y se le dice que recoja las 4 que sí hay: «${texto}»`)
}

comprobar(errores.length === 0, `sin errores de consola ${errores.slice(0, 5).join(' | ')}`)
for (const { contexto } of abiertas.values()) await contexto.close()
await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo bien')
process.exit(fallas.length ? 1 : 0)
