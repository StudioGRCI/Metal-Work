/**
 * La foto de cada material del inventario (migración 20261210400000, entrega
 * aparte del inventario por familia), con clic real y la cuenta de cada puesto
 * (nunca ADMIN):
 *
 *   1. Almacén, en un material sin foto: toca el cuadro con la cámara, elige una
 *      foto, «Guardar la foto». La fila la muestra; la base la tiene vigente, a
 *      su nombre, con el archivo en Storage. Tres toques seguidos en «Guardar»
 *      dejan una sola.
 *   2. La abre en grande, «Cambiar la foto», elige otra: la anterior queda en el
 *      registro, quitada, y su archivo sigue en Storage.
 *   3. «Quitar la foto» › «Sí, quitarla»: la fila vuelve a la cámara; las dos
 *      quedan en el registro.
 *   4. Elegir una foto y «Cancelar» la quita de Storage: no queda suelta.
 *   5. La familia abre con los que tienen foto, y el filtro «Falta la foto»
 *      cuenta los demás y no lista la que tiene.
 *   6. Gerencia ve la foto (cargada de verdad) y no tiene cámara, «Cambiar» ni
 *      «Quitar». Un supervisor, sin `almacen.ver`, no entra al inventario.
 *   7. Capturas en 390 y 1440, con la ventana abierta en el teléfono; en 390 la
 *      lista no se sale de costado.
 *
 * Deja en la base del banco el material con su foto puesta (la última) y las
 * anteriores en el registro: una foto no se borra. Solo en la base del banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * FAMILIA, FOTOS (carpeta con foto-1.jpg y foto-2.jpg; sin ella, las hace el recorrido).
 */
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const FAMILIA = process.env.FAMILIA ?? 'PINTURAS Y QUIMICOS'
const FOTOS = process.env.FOTOS ?? mkdtempSync(join(tmpdir(), 'fotos-de-material-'))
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
// Un material activo de la familia, sin foto vigente y que no sea de otra corrida.
const [material] = await consulta(
  `select m.id, m.codigo, m.descripcion from public.materiales m
    where m.categoria_id = $1 and m.activo
      and not exists (select 1 from public.material_fotos f where f.material_id = m.id)
    order by m.codigo limit 1`,
  [familia.id],
)
if (!material) throw new Error(`No queda un material sin foto en ${FAMILIA}.`)
const [almacen] = await consulta(`select id from public.usuarios where correo = 'almacen.local@metalwork.test'`)
console.log(`Material: ${material.codigo} · ${material.descripcion}`)

const fotosDe = () =>
  consulta(`select ruta, subida_por, quitada_en, quitada_por from public.material_fotos where material_id = $1 order by subida_en, creado_en`, [material.id])
const enStorage = async (ruta) =>
  (await consulta(`select count(*)::int n from storage.objects where bucket_id = 'fotos-materiales' and name = $1`, [ruta]))[0].n
const sueltasDe = async () =>
  (
    await consulta(
      `select count(*)::int n from storage.objects o where o.bucket_id = 'fotos-materiales' and o.name like $1
          and not exists (select 1 from public.material_fotos f where f.ruta = o.name)`,
      [`%/${material.id}/%`],
    )
  )[0].n

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
if (!process.env.FOTOS) {
  // Dos fotos distintas, hechas aquí: nada del banco las deja en el disco.
  const hoja = await navegador.newPage({ viewport: { width: 1200, height: 900 } })
  for (const [archivo, color] of [['foto-1.jpg', '#b45309'], ['foto-2.jpg', '#1d4ed8']]) {
    await hoja.setContent(`<body style="margin:0;height:100vh;background:${color};color:white;font:64px sans-serif;display:grid;place-items:center">Foto de muestra</body>`)
    await hoja.screenshot({ path: join(FOTOS, archivo), type: 'jpeg', quality: 80 })
  }
  await hoja.close()
}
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

// Con «Todo»: sin foto no sale en la lista de siempre, y aquí se le pone y se le quita.
const dirDelMaterial = `/almacen/inventario?familia=${familia.id}&ver=todo&q=${encodeURIComponent(material.codigo)}`
const fila = (pagina) => pagina.locator(`tr[data-material="${material.codigo}"]`)
const cuadro = (pagina) => fila(pagina).locator('[data-foto-material]')
const ventana = (pagina) => pagina.getByRole('dialog', { name: material.descripcion })

async function elegirFoto(pagina, archivo) {
  // La entrada de la galería: la de la cámara solo se ve en el teléfono.
  await ventana(pagina).locator('input[type="file"]:not([capture])').setInputFiles(join(FOTOS, archivo))
  const guardar = ventana(pagina).getByRole('button', { name: 'Guardar la foto' })
  await guardar.waitFor({ state: 'visible', timeout: 30000 })
  await pagina.waitForFunction(
    (sel) => {
      const b = [...document.querySelectorAll(sel)].find((x) => x.textContent?.includes('Guardar la foto'))
      return b && !b.disabled
    },
    '[role="dialog"] button',
    { timeout: 30000 },
  )
  return guardar
}

const imagenCargada = (loc) => loc.evaluate((img) => img.complete && img.naturalWidth > 0)

// ============================================ 1. Almacén pone la foto
{
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test')
  await pagina.goto(`${BASE}${dirDelMaterial}`, { waitUntil: 'networkidle' })
  comprobar((await cuadro(pagina).getAttribute('data-foto-material')) === 'sin', 'sin foto, la fila ofrece la cámara')
  comprobar((await cuadro(pagina).getAttribute('aria-label')) === `Poner la foto de ${material.descripcion}`, 'el cuadro dice qué hace')
  await cuadro(pagina).click()
  await ventana(pagina).waitFor()
  const guardar = await elegirFoto(pagina, 'foto-1.jpg')
  // Tres toques seguidos: una sola foto.
  await guardar.evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  await ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
  await fila(pagina).locator('[data-foto-material="con"] img').waitFor({ timeout: 15000 })
  let fotos = await fotosDe()
  comprobar(fotos.length === 1 && fotos[0].quitada_en === null && fotos[0].subida_por === almacen.id,
    `la base la tiene vigente y a nombre de Almacén, una sola tras tres toques (${fotos.length})`)
  comprobar(fotos.length === 1 && fotos[0].ruta.startsWith(`${almacen.id}/${material.id}/`) && (await enStorage(fotos[0].ruta)) === 1,
    'el archivo está en Storage, en la carpeta de la cuenta y del material')
  comprobar(await imagenCargada(fila(pagina).locator('[data-foto-material="con"] img')), 'la miniatura carga en la fila')
  comprobar((await pagina.locator('[role="status"].sr-only', { hasText: 'Foto guardada.' }).count()) === 1, 'el lector oye «Foto guardada.»')
  const primera = fotos[0].ruta

  // ============================================ 2. La cambia
  await cuadro(pagina).click()
  await ventana(pagina).waitFor()
  comprobar(await imagenCargada(ventana(pagina).locator('[data-foto-grande]')), 'la abre en grande')
  await capturar(pagina, 'foto-material-ventana-1440.png')
  await ventana(pagina).locator('[data-cambiar-foto]').click()
  await (await elegirFoto(pagina, 'foto-2.jpg')).click()
  await ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
  await pagina.waitForFunction(() => document.querySelector('[role="status"].sr-only')?.textContent?.includes('Foto cambiada.'), null, { timeout: 15000 }).catch(() => {})
  fotos = await fotosDe()
  comprobar(fotos.length === 2 && fotos[0].ruta === primera && fotos[0].quitada_en !== null && fotos[0].quitada_por === almacen.id && fotos[1].quitada_en === null,
    'la nueva queda vigente y la anterior en el registro, quitada por Almacén')
  comprobar((await enStorage(primera)) === 1, 'el archivo de la anterior sigue en Storage')
  const src = await fila(pagina).locator('[data-foto-material="con"] img').getAttribute('src')
  comprobar(Boolean(src && src.includes(encodeURIComponent(fotos[1].ruta).replace(/%2F/g, '/')) || src?.includes(fotos[1].ruta.split('/').at(-1))),
    'la fila muestra la foto nueva')

  // ============================================ 3. La quita
  await cuadro(pagina).click()
  await ventana(pagina).waitFor()
  await ventana(pagina).locator('[data-quitar-foto]').click()
  await ventana(pagina).locator('[data-confirmar-quitar-foto]').click()
  await ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
  await fila(pagina).locator('[data-foto-material="sin"]').waitFor({ timeout: 15000 })
  fotos = await fotosDe()
  comprobar(fotos.length === 2 && fotos.every((f) => f.quitada_en !== null), 'sin foto vigente, y las dos quedan en el registro')

  // ============================================ 4. Elegir y cancelar no deja nada suelto
  const sueltasAntes = await sueltasDe()
  await cuadro(pagina).click()
  await ventana(pagina).waitFor()
  await elegirFoto(pagina, 'foto-1.jpg')
  comprobar((await sueltasDe()) === sueltasAntes + 1, 'la foto elegida sube al elegirla')
  await ventana(pagina).getByRole('button', { name: 'Cancelar' }).click()
  await ventana(pagina).waitFor({ state: 'detached' })
  let sueltas = sueltasAntes + 1
  for (let i = 0; i < 20 && sueltas > sueltasAntes; i++) {
    await pagina.waitForTimeout(250)
    sueltas = await sueltasDe()
  }
  comprobar(sueltas === sueltasAntes, 'al cancelar se quita de Storage: no queda suelta')
  comprobar((await fotosDe()).every((f) => f.quitada_en !== null), 'y el material sigue sin foto')

  // La deja puesta para lo que sigue y las capturas.
  await cuadro(pagina).click()
  await ventana(pagina).waitFor()
  await (await elegirFoto(pagina, 'foto-1.jpg')).click()
  await ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
  await fila(pagina).locator('[data-foto-material="con"] img').waitFor({ timeout: 15000 })

  // ============================================ 5. Con foto y «Falta la foto»
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  const [cuentas] = await consulta(
    `select count(*)::int total, count(*) filter (where not exists (select 1 from public.material_fotos f where f.material_id = m.id and f.quitada_en is null))::int sin
       from public.materiales m where m.categoria_id = $1 and m.activo`,
    [familia.id],
  )
  const conFoto = await pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((t) => t.dataset.material))
  comprobar(conFoto.length === cuentas.total - cuentas.sin && conFoto.includes(material.codigo), `la familia abre con los que tienen foto (${conFoto.length} de ${cuentas.total})`)
  const opcion = pagina.getByText(new RegExp(`^Falta la foto \\(${cuentas.sin}\\)$`)).first()
  comprobar((await opcion.count()) === 1, `el filtro dice cuántos faltan: Falta la foto (${cuentas.sin}) de ${cuentas.total}`)
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=sin-foto`, { waitUntil: 'networkidle' })
  const codigos = await pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((t) => t.dataset.material))
  comprobar(codigos.length === cuentas.sin && !codigos.includes(material.codigo), 'y lista solo esos, sin el que ya tiene')

  // Se pierde la respuesta al quitarla con «Con foto»: la fila se va con su ventana, y la lista lo dice a la vista.
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  const perder = async (r) => {
    if (r.request().method() !== 'POST') return r.continue()
    await r.fetch()
    await r.abort()
  }
  await pagina.route('**/almacen/inventario**', perder)
  await cuadro(pagina).click()
  await ventana(pagina).locator('[data-quitar-foto]').click()
  await ventana(pagina).locator('[data-confirmar-quitar-foto]').click()
  await fila(pagina).waitFor({ state: 'detached', timeout: 20000 })
  await pagina.unroute('**/almacen/inventario**', perder)
  const enDuda = pagina.locator('[data-sin-respuesta]')
  await enDuda.waitFor({ timeout: 5000 })
  await pagina.waitForTimeout(300)
  comprobar((await enDuda.innerText()).startsWith('No se sabe si la foto de') && (await enDuda.evaluate((e) => e.contains(document.activeElement))), 'si se pierde la respuesta y la fila sale del filtro, la lista lo dice a la vista y con el cursor')
  await enDuda.getByRole('link', { name: 'Ver cómo quedó' }).click()
  await fila(pagina).locator('[data-foto-material="sin"]').waitFor({ timeout: 15000 })
  comprobar((await enDuda.count()) === 0, 'y «Ver cómo quedó» lleva a su fila')
  await fila(pagina).locator('[data-foto-material="sin"]').click()
  await (await elegirFoto(pagina, 'foto-1.jpg')).click()
  await ventana(pagina).waitFor({ state: 'detached', timeout: 20000 })
  // El corte lo puso la prueba.
  errores.splice(0, errores.length, ...errores.filter((e) => !/ERR_FAILED|Failed to fetch/.test(e)))
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  await capturar(pagina, 'foto-material-lista-1440.png')
  comprobar(errores.length === 0, `sin errores en la consola de Almacén${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================ 7. En el teléfono
{
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test', CELULAR)
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `en 390 la lista no se sale de costado (${ancho} px)`)
  const lado = await cuadro(pagina).first().evaluate((b) => b.getBoundingClientRect().width)
  comprobar(lado >= 44, `el cuadro mide ${lado} px: se toca con el dedo`)
  await capturar(pagina, 'foto-material-lista-390.png')
  await pagina.goto(`${BASE}${dirDelMaterial}`, { waitUntil: 'networkidle' })
  await cuadro(pagina).click()
  await ventana(pagina).waitFor()
  await ventana(pagina).locator('[data-cambiar-foto]').click()
  comprobar(await ventana(pagina).getByText('Tomar foto').isVisible(), 'en el teléfono ofrece tomar la foto con la cámara')
  await capturar(pagina, 'foto-material-cambiar-390.png')
  await ventana(pagina).getByRole('button', { name: 'Cancelar' }).click()
  comprobar(errores.length === 0, `sin errores en la consola del teléfono${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================ 6. Gerencia mira; el supervisor no entra
{
  const { pagina, contexto, errores } = await entrar('gerencia.local@metalwork.test')
  await pagina.goto(`${BASE}${dirDelMaterial}`, { waitUntil: 'networkidle' })
  const img = fila(pagina).locator('[data-foto-material="con"] img')
  comprobar((await img.count()) === 1 && (await imagenCargada(img)), 'Gerencia ve la foto, cargada')
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-foto-material="sin"]').count()) === 0, 'y no tiene la cámara en ningún material')
  await pagina.goto(`${BASE}${dirDelMaterial}`, { waitUntil: 'networkidle' })
  await cuadro(pagina).click()
  await ventana(pagina).waitFor()
  comprobar((await ventana(pagina).locator('[data-cambiar-foto], [data-quitar-foto], input[type="file"]').count()) === 0,
    'al abrirla, ni «Cambiar» ni «Quitar» ni dónde elegir')
  await capturar(pagina, 'foto-material-gerencia-1440.png')
  comprobar(errores.length === 0, `sin errores en la consola de Gerencia${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}
// Si las fotos no se pueden leer, la pantalla lo dice: no da a todo por sin
// foto ni ofrece la cámara sobre fotos que sí existen. Se simula quitándole la
// lectura de la tabla a la sesión, y se devuelve pase lo que pase.
{
  await consulta('revoke select on public.material_fotos from authenticated')
  try {
    const { pagina, contexto } = await entrar('almacen.local@metalwork.test')
    await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=sin-foto`, { waitUntil: 'networkidle' })
    const aviso = pagina.locator('[data-sin-fotos]')
    comprobar((await aviso.count()) === 1 && (await aviso.innerText()).includes('No se pudieron leer las fotos'),
      'sin poder leer las fotos, Almacén ve el aviso')
    comprobar((await pagina.locator('[data-foto-material]').count()) === 0, 'y ningún cuadro de foto, ni la cámara')
    comprobar((await pagina.locator('tbody tr').count()) > 1, `y la lista entera, sin filtrar por la foto (${await pagina.locator('tbody tr').count()} filas)`)
    comprobar(!(await pagina.getByText(/(Con|Falta la) foto \(/).count()), 'las opciones de la foto no se ofrecen')
    await contexto.close()
  } finally {
    await consulta('grant select on public.material_fotos to authenticated')
  }
  const [{ ve }] = await consulta(`select has_table_privilege('authenticated', 'public.material_fotos', 'select') ve`)
  comprobar(ve, 'la lectura de las fotos quedó devuelta')
}
{
  const { pagina, contexto } = await entrar('sup.prd.local@metalwork.test')
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}`, { waitUntil: 'networkidle' })
  comprobar(pagina.url().includes('/sin-permiso'), `el supervisor no entra al inventario (${new URL(pagina.url()).pathname})`)
  await contexto.close()
}

async function capturar(pagina, nombre) {
  await pagina.screenshot({ path: join(CAPTURAS, nombre), fullPage: false })
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.log(`\n${fallas.length} cosa(s) fallan.`)
  process.exit(1)
}
console.log('\nTodo en orden.')
