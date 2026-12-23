/**
 * El inventario con foto, los repetidos y el proveedor (migración
 * 20261230500000, pedido de StudioGRCI del 2026-12-22), con clic real y la
 * cuenta de cada puesto (nunca ADMIN):
 *
 *   1. El índice separa las familias con alguna foto de «Falta la foto». La
 *      familia abre con los que tienen foto, los mismos que dice la base;
 *      «Falta la foto» lista los demás, y su PDF trae solo lo que se ve. Cada
 *      subfamilia cuenta lo que abre, y la lista dice a cuántos les falta. Lo
 *      buscado en todas las familias aparece tenga foto o no.
 *   2. Cada material dice su proveedor, el mismo que da la base, y se puede
 *      buscar por él.
 *   3. «Repetidos»: Almacén une un par. Si el saldo cambió mientras lo miraba,
 *      se rechaza con su motivo, no entra nada y la cantidad se vuelve a pedir:
 *      otro toque sin escribirla tampoco entra. Después, tres toques en «Unir
 *      los dos» dejan una unión. El repetido sale del catálogo, el otro queda
 *      con el total escrito y el kardex tiene una corrección por código. El
 *      siguiente par del mismo material, abierto sin recargar, no propone la
 *      cantidad de antes. El que va en otra unidad lo dice.
 *   4. «Son distintos» lo saca de la lista sin tocar los materiales, y «Volver a
 *      revisar» lo devuelve.
 *   5. Gerencia ve los pares sin botones, con las dos columnas parejas. Logística no entra al inventario, pero
 *      ve el proveedor en Reposición y lo elige desde la línea de la OC directa.
 *      La Supervisión no recibe los proveedores.
 *   6. En 390 nada se sale de costado, y los botones miden 44 px.
 *
 * Cada corrida une un par y deja otro por ver; siembra fotos de muestra y el
 * saldo del par que une. Solo en la base del banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_ARCHIVOS (la carpeta del servicio, /tmp/banco-archivos).
 */
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ARCHIVOS = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
const FAMILIA = 'CONSUMIBLES E INSUMOS'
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
const limpio = (t) => t.replace(/\s+/g, ' ').trim()

// ------------------------------------------------------------ la siembra
const [almacen] = await consulta(`select id from public.usuarios where correo = 'almacen.local@metalwork.test'`)

/** Un dibujo por clase de material: las capturas no llevan fotos reales de la empresa. */
const DIBUJOS = {
  broca: '<g transform="rotate(-38 300 225)"><rect x="90" y="205" width="150" height="40" rx="6" fill="#59626e"/><path d="M240 207h230l50 18-50 18H240z" fill="#a9b2bd"/><path d="M260 207l40 36m10-36l40 36m10-36l40 36m10-36l40 36" stroke="#59626e" stroke-width="9"/></g>',
  aro: '<circle cx="300" cy="225" r="165" fill="#8d97a3"/><circle cx="300" cy="225" r="130" fill="#d6dbe1"/><circle cx="300" cy="225" r="52" fill="#59626e"/><g fill="#59626e"><circle cx="300" cy="138" r="13"/><circle cx="375" cy="182" r="13"/><circle cx="375" cy="268" r="13"/><circle cx="300" cy="312" r="13"/><circle cx="225" cy="268" r="13"/><circle cx="225" cy="182" r="13"/></g>',
  cable: '<g fill="none" stroke-width="22"><circle cx="300" cy="225" r="150" stroke="#b3541e"/><circle cx="300" cy="225" r="124" stroke="#c9682e"/><circle cx="300" cy="225" r="98" stroke="#b3541e"/></g><path d="M440 280q60 40 90 10" stroke="#b3541e" stroke-width="22" fill="none"/>',
  balde: '<path d="M185 130h230l-22 240H207z" fill="#dfe3e8" stroke="#59626e" stroke-width="8"/><ellipse cx="300" cy="130" rx="115" ry="28" fill="#aab3bd" stroke="#59626e" stroke-width="8"/><rect x="215" y="200" width="170" height="95" fill="#2f6f8f"/>',
  perno: '<g transform="rotate(-30 300 225)"><path d="M120 175l45-28h40v156h-40l-45-28z" fill="#59626e"/><rect x="205" y="190" width="275" height="70" fill="#a9b2bd"/><path d="M290 190v70m30-70v70m30-70v70m30-70v70m30-70v70m30-70v70" stroke="#59626e" stroke-width="8"/></g>',
}
const dibujoDe = (nombre) =>
  /BROCA/.test(nombre) ? 'broca' : /\bAROS?\b|LLANTA/.test(nombre) ? 'aro' : /CABLE|MANGUERA|CINTA/.test(nombre) ? 'cable' : /PINTURA|THINNER|BASE|ESMALTE|GLOSS|KIT/.test(nombre) ? 'balde' : 'perno'
const jpg = new Map()
async function fotoDe(clase) {
  if (!jpg.has(clase)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450"><rect width="600" height="450" fill="#f1f3f5"/>${DIBUJOS[clase]}</svg>`
    jpg.set(clase, await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer())
  }
  return jpg.get(clase)
}
/** Le pone una foto de muestra a cada uno que no la tenga, como si la hubiera subido Almacén. */
async function sembrarFotos(ids) {
  const faltan = await consulta(
    `select m.id, m.descripcion from public.materiales m where m.id = any($1::uuid[]) and m.activo
        and not exists (select 1 from public.material_fotos f where f.material_id = m.id and f.quitada_en is null)`,
    [ids],
  )
  for (const m of faltan) {
    const contenido = await fotoDe(dibujoDe(m.descripcion.toUpperCase()))
    const ruta = `${almacen.id}/${m.id}/${randomUUID()}.jpg`
    const destino = join(ARCHIVOS, 'fotos-materiales', ruta)
    mkdirSync(dirname(destino), { recursive: true })
    writeFileSync(destino, contenido)
    await consulta(
      `insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ('fotos-materiales', $1, $2::uuid, $3, jsonb_build_object('mimetype', 'image/jpeg', 'size', $4::bigint))`,
      [ruta, almacen.id, almacen.id, contenido.length],
    )
    await consulta(`insert into public.material_fotos (material_id, ruta, mime_type, tamano_bytes, subida_por) values ($1, $2, 'image/jpeg', $3, $4)`, [
      m.id,
      ruta,
      contenido.length,
      almacen.id,
    ])
  }
}
// En producción el que queda es el del Excel con fotos: aquí igual, y dos familias más.
await sembrarFotos((await consulta(`select queda_id as id from public.materiales_repetidos where estado = 'POR_VER'`)).map((f) => f.id))
await sembrarFotos(
  (await consulta(`select m.id from public.materiales m join public.categorias_material c on c.id = m.categoria_id where c.nombre = 'PINTURAS Y QUIMICOS' and m.activo order by m.codigo limit 9`)).map((f) => f.id),
)

const saldo = async (id) => Number((await consulta(`select public.saldo_material_interno($1) as s`, [id]))[0].s)
/** Suma al kardex como un saldo inicial, sin pantalla. */
const sumar = (id, n) =>
  consulta(
    `insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock)
     values (gen_random_uuid(), 'INGRESO', $2, $3, $1, 'SALDO_INICIAL', 'PRUEBA-REPETIDOS', 0)`,
    [id, n, almacen.id],
  )

const [familia] = await consulta(`select id from public.categorias_material where nombre = $1`, [FAMILIA])
// Dos pares de la familia, en la misma unidad: uno se une y el otro se deja como distinto.
const pares = await consulta(
  `select x.id, r.id as r_id, r.codigo as r_codigo, r.descripcion as r_nombre, q.id as q_id, q.codigo as q_codigo, q.descripcion as q_nombre
     from public.materiales_repetidos x join public.materiales r on r.id = x.repetido_id join public.materiales q on q.id = x.queda_id
    where x.estado = 'POR_VER' and r.activo and q.activo and q.categoria_id = $1 and r.unidad_medida_id = q.unidad_medida_id
      and x.nota is null and not r.de_oficina
      -- Una corrida anterior deja saldos en los suyos: se toma otro par.
      and public.saldo_material_interno(r.id) <= 10 and public.saldo_material_interno(q.id) <= 10
      and not exists (select 1 from public.requerimiento_lineas l where l.material_id = r.id)
    order by q.descripcion limit 2`,
  [familia.id],
)
if (pares.length < 2) throw new Error('El banco ya no tiene dos pares por ver en la familia: vuelve a correr preparar.sh.')
const [unir, distinto] = pares
// Contado con los dos códigos: las mismas diez, dos veces.
for (const id of [unir.r_id, unir.q_id]) {
  const s = await saldo(id)
  if (s < 10) await sumar(id, 10 - s)
}
// Un tercero que también se parece al que queda: tras la primera unión, su ventana mira otro saldo.
const [tercero] = await consulta(
  `select m.id, m.codigo from public.materiales m
    where m.activo and not m.de_oficina and not m.revision_almacen_pendiente and m.categoria_id = $1
      and m.unidad_medida_id = (select unidad_medida_id from public.materiales where id = $2)
      and not exists (select 1 from public.materiales_repetidos x where m.id in (x.repetido_id, x.queda_id))
      and not exists (select 1 from public.material_fotos f where f.material_id = m.id and f.quitada_en is null)
    order by m.codigo limit 1`,
  [familia.id, unir.q_id],
)
if ((await saldo(tercero.id)) < 10) await sumar(tercero.id, 10 - (await saldo(tercero.id)))
const [{ id: parDelTercero }] = await consulta(`insert into public.materiales_repetidos (repetido_id, queda_id) values ($1, $2) returning id`, [tercero.id, unir.q_id])
const saldoDelTercero = await saldo(tercero.id)
console.log(`Se unen: ${unir.r_codigo} → ${unir.q_codigo} (${unir.q_nombre}). Distintos: ${distinto.r_codigo} y ${distinto.q_codigo}.`)

const proveedores = new Map((await consulta(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, false)`, [almacen.id]).then(() => consulta(`select * from public.proveedores_de_materiales()`))).map((p) => [p.material_id, p]))
await consulta(`select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)`)

/** El de su última orden y, si nunca se compró por el sistema, el que Almacén anotó. */
const nombreDe = (p) => p?.proveedor ?? p?.del_catalogo ?? null

// ------------------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }
async function entrar(correo, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima', acceptDownloads: true })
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
const ir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
const capturar = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`) })
const codigosEnLista = (pagina) => pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((t) => t.dataset.material))
const mismos = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
const par = (pagina, p) => pagina.locator(`li[data-par="${p.q_codigo}|${p.r_codigo}"]`)
const ancho = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth)

const conFotoDeLaBase = async (con) =>
  (
    await consulta(
      `select m.codigo from public.materiales m where m.activo and m.categoria_id = $1
          and $2 = exists (select 1 from public.material_fotos f where f.material_id = m.id and f.quitada_en is null)`,
      [familia.id, con],
    )
  ).map((f) => f.codigo)

// ============================================ 1 a 4: Almacén en el monitor
{
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test')
  await ir(pagina, '/almacen/inventario')
  const conFoto = await conFotoDeLaBase(true)
  const sinFoto = await conFotoDeLaBase(false)
  const tarjeta = pagina.locator(`a[data-familia="${FAMILIA}"]`)
  comprobar(limpio(await tarjeta.locator('[data-con-foto]').innerText()) === `${conFoto.length} con foto · ${sinFoto.length} sin foto`, `la tarjeta dice ${conFoto.length} con foto · ${sinFoto.length} sin foto`)
  const plegadas = pagina.locator('#falta-la-foto')
  const [{ n: sinNinguna }] = await consulta(
    `select count(*)::int as n from (select m.categoria_id from public.materiales m left join public.material_fotos f on f.material_id = m.id and f.quitada_en is null
       where m.activo group by 1 having count(f.id) = 0) x`,
  )
  comprobar(
    !(await plegadas.locator('ul').isVisible()) && (await plegadas.locator('a[data-familia]').count()) === sinNinguna,
    `«Falta la foto» va plegada con las ${sinNinguna} familias sin ninguna`,
  )
  await capturar(pagina, 'repetidos-01-indice-1440')

  await Promise.all([pagina.waitForURL((u) => u.searchParams.get('familia') === familia.id, { timeout: 15000 }), tarjeta.click()])
  await pagina.locator('tr[data-material]').first().waitFor({ timeout: 15000 })
  comprobar(mismos(await codigosEnLista(pagina), conFoto), `la familia abre con los ${conFoto.length} que tienen foto`)
  comprobar((await pagina.locator('[data-foto-material="con"] img').count()) === conFoto.length, 'cada uno con su miniatura')

  // 2. El proveedor de cada uno, el de la base.
  const dichos = await pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((t) => [t.dataset.material, t.querySelector('[data-proveedor]')?.textContent?.trim() ?? null]))
  const idDe = new Map((await consulta(`select codigo, id from public.materiales where categoria_id = $1`, [familia.id])).map((m) => [m.codigo, m.id]))
  const malos = dichos.filter(([codigo, dice]) => {
    const nombre = nombreDe(proveedores.get(idDe.get(codigo)))
    return nombre ? !dice?.startsWith(`Proveedor: ${nombre}`) : dice !== null
  })
  const conProveedor = dichos.filter(([, dice]) => dice)
  comprobar(malos.length === 0 && conProveedor.length > 0, `el proveedor de cada material es el de la base (${conProveedor.length} lo tienen)${malos.length ? `: ${JSON.stringify(malos.slice(0, 3))}` : ''}`)
  await capturar(pagina, 'repetidos-02-familia-con-foto-1440')
  // Lo que cuenta cada subfamilia es lo que abre.
  const porSub = await consulta(
    `select s.nombre, count(f.id)::int as n from public.materiales m join public.subfamilias_material s on s.id = m.subfamilia_id
       left join public.material_fotos f on f.material_id = m.id and f.quitada_en is null where m.activo and m.categoria_id = $1 group by 1`,
    [familia.id],
  )
  const subs = (await pagina.getByRole('group', { name: 'Qué subfamilia mostrar' }).getByRole('link').allTextContents()).map(limpio)
  comprobar(
    subs.includes(`Toda la familia (${conFoto.length})`) && porSub.every((x) => subs.includes(`${x.nombre} (${x.n})`)),
    `cada subfamilia cuenta los suyos con foto (${subs.slice(0, 4).join(', ')}…)`,
  )
  const lesFalta = pagina.locator('[data-les-falta-la-foto]')
  comprobar(limpio(await lesFalta.innerText()) === `a ${sinFoto.length} les falta la foto`, `y la lista dice que a ${sinFoto.length} les falta la foto`)
  await Promise.all([pagina.waitForURL((u) => u.searchParams.get('ver') === 'sin-foto', { timeout: 15000 }), lesFalta.click()])
  await pagina.locator(`tr[data-material="${sinFoto[0]}"]`).waitFor({ timeout: 15000 })
  comprobar(mismos(await codigosEnLista(pagina), sinFoto), 'y lleva a ellos')
  await ir(pagina, `/almacen/inventario?familia=${familia.id}`)

  const [codigoConProveedor] = conProveedor[0]
  const nombreDelProveedor = nombreDe(proveedores.get(idDe.get(codigoConProveedor)))
  await ir(pagina, `/almacen/inventario?familia=${familia.id}&q=${encodeURIComponent(nombreDelProveedor.toLowerCase())}`)
  const porProveedor = await codigosEnLista(pagina)
  comprobar(porProveedor.includes(codigoConProveedor) && porProveedor.length < conFoto.length, `buscar «${nombreDelProveedor.toLowerCase()}» da los ${porProveedor.length} suyos`)

  // Lo que falta, y su PDF.
  await ir(pagina, `/almacen/inventario?familia=${familia.id}`)
  const falta = pagina.getByRole('group', { name: 'Qué materiales mostrar' }).getByRole('link', { name: `Falta la foto (${sinFoto.length})` })
  await Promise.all([pagina.waitForURL((u) => u.searchParams.get('ver') === 'sin-foto', { timeout: 15000 }), falta.click()])
  await pagina.locator(`tr[data-material="${sinFoto[0]}"]`).waitFor({ timeout: 15000 })
  comprobar(mismos(await codigosEnLista(pagina), sinFoto), `«Falta la foto» lista los otros ${sinFoto.length}`)
  await capturar(pagina, 'repetidos-03-falta-la-foto-1440')
  await ir(pagina, `/almacen/inventario?familia=${familia.id}`)
  const [descarga] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.locator('[data-bajar-pdf]').click()])
  const pdf = join(CAPTURAS, 'repetidos-con-foto.pdf')
  await descarga.saveAs(pdf)
  const texto = execFileSync('pdftotext', ['-layout', pdf, '-']).toString()
  comprobar(
    conFoto.every((c) => texto.includes(c)) && !sinFoto.some((c) => new RegExp(`${c}(?![\\w-])`).test(texto)) && texto.includes('Solo los que tienen foto'),
    'el PDF trae solo los que tienen foto, y lo dice',
  )

  // Lo buscado en todas las familias, tenga foto o no; y lleva a donde se ve.
  await ir(pagina, `/almacen/inventario?q=${encodeURIComponent(unir.r_codigo)}`)
  const buscado = pagina.locator(`tr[data-material="${unir.r_codigo}"]`)
  comprobar((await buscado.count()) === 1, 'buscar en todas las familias encuentra también uno sin foto')
  await Promise.all([pagina.waitForURL((u) => u.searchParams.get('familia') === familia.id, { timeout: 15000 }), buscado.locator('[data-ir-familia]').first().click()])
  await pagina.locator(`tr[data-material="${unir.r_codigo}"] input[data-cantidad]`).waitFor({ timeout: 15000 })
  comprobar(true, 'y su enlace lo abre en su familia, donde se ajusta')

  // 3. Unir.
  const esperados = await consulta(`select count(*)::int as n from public.materiales_repetidos x join public.materiales r on r.id = x.repetido_id join public.materiales q on q.id = x.queda_id where x.estado = 'POR_VER' and r.activo and q.activo`)
  await ir(pagina, '/almacen/inventario?vista=repetidos')
  const enPantalla = await pagina.locator('li[data-par]').count()
  const cuenta = pagina.getByRole('group', { name: 'Qué mostrar' }).getByRole('link', { name: /^Repetidos/ })
  comprobar(enPantalla >= esperados[0].n && limpio(await cuenta.innerText()) === `Repetidos (${enPantalla})`, `«Repetidos» lista ${enPantalla} pares (${esperados[0].n} de la base) y la pestaña los cuenta`)
  const [{ n: enOtra }] = await consulta(
    `select count(*)::int as n from public.materiales_repetidos x join public.materiales r on r.id = x.repetido_id join public.materiales q on q.id = x.queda_id
      where x.estado = 'POR_VER' and r.activo and q.activo and r.unidad_medida_id <> q.unidad_medida_id`,
  )
  comprobar((await pagina.locator('li[data-par] [data-otra-unidad]').count()) === enOtra, `los ${enOtra} pares que van en otra unidad lo dicen`)
  await capturar(pagina, 'repetidos-04-pares-1440')
  await par(pagina, unir).scrollIntoViewIfNeeded()
  await par(pagina, unir).locator('[data-son-el-mismo]').click()
  const ventana = pagina.getByRole('dialog', { name: 'Unir en un solo código' })
  await ventana.waitFor()
  const total = ventana.getByLabel(/^¿Cuánto hay en total/)
  comprobar((await total.inputValue()) === '10', 'con 10 y 10, propone 10: las mismas, contadas dos veces')
  comprobar(limpio(await ventana.innerText()).includes('si se contaron aparte, 20'), 'y dice que serían 20 si se contaron aparte')
  await capturar(pagina, 'repetidos-05-ventana-unir-1440')

  // El saldo se mueve con la ventana abierta: no entra nada.
  await sumar(unir.r_id, 2)
  const conteos = async () => (await consulta(`select count(*)::int as n from public.conteos_inventario`))[0].n
  const antes = await conteos()
  await ventana.getByRole('button', { name: 'Unir los dos' }).click()
  const rechazo = ventana.locator('[role="alert"]')
  await rechazo.waitFor({ timeout: 15000 })
  comprobar((await rechazo.innerText()).includes('cambió mientras lo mirabas'), `si el saldo se movió, lo dice: «${limpio(await rechazo.innerText())}»`)
  comprobar((await conteos()) === antes && (await consulta(`select activo from public.materiales where id = $1`, [unir.r_id]))[0].activo, 'y no entró nada')

  // Sin recargar: el saldo nuevo está a la vista, la cantidad se vuelve a pedir y otro toque no entra.
  await ventana.getByText('Uno dice 10 UND y el otro 12 UND: cuenta lo que hay.').waitFor({ timeout: 15000 })
  comprobar((await total.inputValue()) === '', 'con 10 y 12 ya no propone nada: pide contar')
  await ventana.getByRole('button', { name: 'Unir los dos' }).click()
  await pagina.waitForTimeout(1500)
  comprobar((await conteos()) === antes && (await ventana.isVisible()), 'y otro toque sin escribirla no une nada')
  await total.fill('11,5')
  // Solo los del formulario: la pregunta por los avisos sale sola cada minuto.
  let envios = 0
  const contarEnvios = (r) => {
    if (r.method() === 'POST' && r.headers()['next-action'] && r.headers()['content-type']?.startsWith('multipart/form-data')) envios++
  }
  pagina.on('request', contarEnvios)
  await ventana.getByRole('button', { name: 'Unir los dos' }).evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  await pagina.locator(`li[data-par="${unir.q_codigo}|${unir.r_codigo}"][data-hecho]`).waitFor({ timeout: 15000 })
  pagina.off('request', contarEnvios)
  comprobar(envios === 1, `tres toques, un envío (${envios})`)
  const [hecho] = await consulta(
    `select x.estado, x.saldo_final::numeric as total, x.resuelto_por, r.activo as r_activo, q.activo as q_activo from public.materiales_repetidos x
       join public.materiales r on r.id = x.repetido_id join public.materiales q on q.id = x.queda_id where x.id = $1`,
    [unir.id],
  )
  comprobar(hecho.estado === 'UNIDO' && Number(hecho.total) === 11.5 && hecho.resuelto_por === almacen.id && !hecho.r_activo && hecho.q_activo, 'la base lo tiene unido por Almacén: el repetido fuera del catálogo, el otro adentro')
  comprobar((await saldo(unir.r_id)) === 0 && (await saldo(unir.q_id)) === 11.5, 'el saldo quedó todo en uno: 0 y 11.5')
  const correcciones = await consulta(`select material_id, saldo_antes::numeric as antes, cantidad_fisica::numeric as ahora, clase, registrado_por from public.conteos_inventario where lote_id = $1`, [unir.id])
  comprobar(
    correcciones.length === 2 && correcciones.every((c) => c.clase === 'CORRECCION' && c.registrado_por === almacen.id) && Number(correcciones.find((c) => c.material_id === unir.r_id)?.antes) === 12,
    'el kardex tiene una corrección por código, a nombre de Almacén',
  )
  const dice = limpio(await par(pagina, unir).innerText())
  comprobar(dice.includes(unir.q_codigo) && dice.includes('11.5'), `en su sitio queda lo que pasó: «${dice}»`)
  comprobar(limpio(await cuenta.innerText()) === `Repetidos (${enPantalla - 1})`, `y la pestaña baja a ${enPantalla - 1}`)
  await capturar(pagina, 'repetidos-06-unido-1440')

  // El siguiente par del mismo material, sin recargar: el saldo que queda ya es otro.
  await par(pagina, { q_codigo: unir.q_codigo, r_codigo: tercero.codigo }).locator('[data-son-el-mismo]').click()
  await ventana.waitFor()
  const pista = limpio(await ventana.innerText())
  comprobar(
    (await total.inputValue()) === '' && pista.includes(`Uno dice 11.5 UND y el otro ${saldoDelTercero} UND`),
    `el otro par de ${unir.q_codigo} mira el saldo nuevo y no propone el de antes («${await total.inputValue()}»)`,
  )
  await total.fill('30')
  await sumar(unir.q_id, 1)
  await ventana.getByRole('button', { name: 'Unir los dos' }).click()
  await ventana.getByText('El saldo cambió: habías escrito 30. Cuenta otra vez y escríbelo.').waitFor({ timeout: 15000 })
  comprobar((await total.inputValue()) === '' && (await saldo(unir.q_id)) === 12.5, 'lo que se escribió mirando otro saldo se vuelve a pedir, y no entró')
  await capturar(pagina, 'repetidos-05b-saldo-cambio-1440')
  // Con los dos saldos iguales hay una cantidad que proponer: tampoco se cambia por la escrita.
  await total.fill('30')
  const iguales = Math.max(12.5, saldoDelTercero) + 1
  await sumar(unir.q_id, iguales - 12.5)
  await sumar(tercero.id, iguales - saldoDelTercero)
  await ventana.getByRole('button', { name: 'Unir los dos' }).click()
  await ventana.getByText('Los dos dicen').waitFor({ timeout: 15000 })
  const avisa = limpio(await ventana.locator('[data-saldo-cambio]').innerText())
  comprobar((await total.inputValue()) === '' && avisa.includes('habías escrito 30'), `con los saldos iguales tampoco se llena sola: «${avisa}»`)
  await ventana.getByRole('button', { name: 'Unir los dos' }).click()
  await pagina.waitForTimeout(1000)
  comprobar((await ventana.isVisible()) && (await saldo(tercero.id)) === iguales, 'y otro toque sin contar no une nada')
  await ventana.getByRole('button', { name: 'Cancelar' }).click()
  await consulta(`delete from public.materiales_repetidos where id = $1 and estado = 'POR_VER'`, [parDelTercero])

  // 4. Son distintos, y volver a revisar.
  await par(pagina, distinto).locator('[data-son-distintos]').click()
  await pagina.locator(`li[data-par="${distinto.q_codigo}|${distinto.r_codigo}"][data-hecho]`).waitFor({ timeout: 15000 })
  const estadoDe = async () =>
    (await consulta(`select x.estado, r.activo and q.activo as activos from public.materiales_repetidos x join public.materiales r on r.id = x.repetido_id join public.materiales q on q.id = x.queda_id where x.id = $1`, [distinto.id]))[0]
  let queda = await estadoDe()
  comprobar(queda.estado === 'DISTINTOS' && queda.activos, '«Son distintos» lo anota y los dos siguen en el catálogo')
  await ir(pagina, '/almacen/inventario?vista=repetidos')
  comprobar((await par(pagina, distinto).count()) === 0 && (await par(pagina, unir).count()) === 0, 'al volver a entrar, ninguno de los dos está por revisar')
  const revisados = pagina.locator('details', { has: pagina.locator('[data-ya-revisados]') })
  await revisados.locator('summary').click()
  const suLinea = revisados.locator('[data-revisado="distintos"]', { hasText: distinto.r_codigo })
  comprobar((await suLinea.count()) === 1 && (await revisados.locator('[data-revisado="unido"]', { hasText: unir.r_codigo }).count()) === 1, '«Ya revisados» tiene los dos, con lo que se decidió')
  await suLinea.scrollIntoViewIfNeeded()
  await capturar(pagina, 'repetidos-07-ya-revisados-1440')
  await suLinea.getByRole('button', { name: /^Volver a revisar/ }).click()
  await par(pagina, distinto).waitFor({ timeout: 15000 })
  queda = await estadoDe()
  comprobar(queda.estado === 'POR_VER', '«Volver a revisar» lo devuelve a la lista')

  // El que se unió ya no sale en ningún filtro del inventario.
  await ir(pagina, `/almacen/inventario?familia=${familia.id}&ver=todo`)
  const todos = await codigosEnLista(pagina)
  comprobar(!todos.includes(unir.r_codigo) && todos.includes(unir.q_codigo), 'el repetido ya no sale en el inventario, y el que queda sí')
  comprobar(errores.length === 0, `sin errores de consola de Almacén (${errores.join(' | ')})`)
  await contexto.close()
}

// ============================================ 6. Almacén en el teléfono
{
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test', CELULAR)
  for (const [ruta, nombre] of [
    ['/almacen/inventario', 'repetidos-01-indice-390'],
    [`/almacen/inventario?familia=${familia.id}`, 'repetidos-02-familia-con-foto-390'],
    [`/almacen/inventario?familia=${familia.id}&ver=sin-foto`, 'repetidos-03-falta-la-foto-390'],
    ['/almacen/inventario?vista=repetidos', 'repetidos-04-pares-390'],
  ]) {
    await ir(pagina, ruta)
    const a = await ancho(pagina)
    comprobar(a <= 390, `en 390, ${nombre} no se sale de costado (${a})`)
    await capturar(pagina, nombre)
  }
  const suPar = par(pagina, distinto)
  for (const boton of ['[data-son-el-mismo]', '[data-son-distintos]']) {
    const caja = await suPar.locator(boton).boundingBox()
    comprobar(caja !== null && caja.height >= 44, `${boton} mide ${caja && Math.round(caja.height)} px: se toca con el dedo`)
  }
  await suPar.locator('[data-son-el-mismo]').click()
  await pagina.getByRole('dialog', { name: 'Unir en un solo código' }).waitFor()
  await capturar(pagina, 'repetidos-05-ventana-unir-390')
  await pagina.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  comprobar(errores.length === 0, `sin errores de consola en el teléfono (${errores.join(' | ')})`)
  await contexto.close()
}

// ============================================ 5. Los demás puestos
{
  const { pagina, contexto, errores } = await entrar('gerencia.local@metalwork.test')
  await ir(pagina, '/almacen/inventario?vista=repetidos')
  comprobar((await pagina.locator('li[data-par]').count()) > 0, 'Gerencia ve los pares')
  comprobar((await pagina.locator('[data-son-el-mismo], [data-son-distintos]').count()) === 0, 'sin «Son el mismo» ni «Son distintos»')
  const columnas = await pagina.locator('li[data-par]').evaluateAll((ls) => ls.map((l) => Math.round(l.querySelectorAll('[data-lado]')[1].getBoundingClientRect().x)))
  comprobar(new Set(columnas).size === 1, `con «Se le uniría» en el mismo sitio en las ${columnas.length} filas (${[...new Set(columnas)].join(', ')})`)
  await capturar(pagina, 'repetidos-08-gerencia-1440')
  comprobar(errores.length === 0, `sin errores de consola de Gerencia (${errores.join(' | ')})`)
  await contexto.close()
}
for (const viewport of [MONITOR, CELULAR]) {
  const px = viewport.width
  const { pagina, contexto, errores } = await entrar('logistica.local@metalwork.test', viewport)
  await ir(pagina, '/almacen/inventario')
  comprobar(pagina.url().includes('/sin-permiso'), `Logística no entra al inventario (${px})`)
  // En «Todos»: «Por reponer» puede salir vacía si nada con kardex falta.
  await ir(pagina, '/almacen/reposicion?vista=todos')
  const lineas = await pagina.locator('[data-proveedor]').allInnerTexts()
  comprobar(lineas.length > 0 && lineas.every((l) => l.startsWith('Proveedor: ')), `y en Reposición ve el proveedor de ${lineas.length} materiales (${px})`)
  comprobar((await ancho(pagina)) <= px, `Reposición no se sale de costado (${px})`)
  await capturar(pagina, `repetidos-09-reposicion-${px}`)

  // La OC directa: uno que tenga su proveedor en el padrón activo.
  const [comprable] = await consulta(
    `select m.codigo, p.id as proveedor, p.razon_social as nombre from public.materiales m join unnest($1::uuid[], $2::uuid[]) x(material, proveedor) on x.material = m.id
       join public.proveedores p on p.id = x.proveedor where m.activo and p.activo order by m.codigo limit 1`,
    [[...proveedores.keys()], [...proveedores.values()].map((p) => p.proveedor_id)],
  )
  if (!comprable) comprobar(false, 'el banco tiene un material cuyo proveedor está en el padrón')
  else {
    await ir(pagina, '/compras/ordenes')
    await pagina.getByRole('button', { name: /Nueva OC directa/ }).first().click()
    const v = pagina.getByRole('dialog').last()
    await v.waitFor({ timeout: 20000 })
    await v.locator('[id^="ocd-mat-"]').first().click()
    await pagina.locator('input[type="search"]').last().fill(comprable.codigo)
    await pagina.locator('[role="option"]', { hasText: comprable.codigo }).first().click()
    const linea = v.locator('[data-proveedor-de-la-linea]').first()
    await linea.waitFor({ timeout: 10000 })
    comprobar(limpio(await linea.innerText()).startsWith('Proveedor: '), `la línea de la OC dice su proveedor (${px}): «${limpio(await linea.innerText())}»`)
    await linea.getByRole('button', { name: /^Elegir a/ }).click()
    comprobar(limpio(await linea.innerText()).endsWith('es el de esta orden'), '«Elegirlo para esta orden» lo pone en la orden')
    comprobar(limpio(await v.innerText()).includes(comprable.nombre), `y el campo del proveedor dice ${comprable.nombre}`)
    await linea.scrollIntoViewIfNeeded()
    comprobar((await ancho(pagina)) <= px, `la OC directa no se sale de costado (${px})`)
    await capturar(pagina, `repetidos-10-oc-directa-${px}`)
  }
  comprobar(errores.length === 0, `sin errores de consola de Logística (${errores.join(' | ')})`)
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar('sup.prd.local@metalwork.test')
  await ir(pagina, '/almacen/inventario?vista=repetidos')
  comprobar(pagina.url().includes('/sin-permiso'), 'la Supervisión no entra a «Repetidos»')
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
