/**
 * Compartir una familia del inventario (entrega 3 del plan del 2026-12-09),
 * con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Almacén, en la familia: «PDF» y «Excel» bajan lo que se ve, con el mismo
 *      filtro y en el mismo orden que la lista (toda la familia, un filtro de
 *      «Mostrar», una subfamilia y una búsqueda). El PDF dice «INVENTARIO DE
 *      ALMACÉN», la familia en mayúsculas, quién lo generó, cuántos materiales
 *      y el pie «Sin precios…»; ni el PDF ni el Excel llevan montos.
 *   2. «Compartir» (con un navegador que comparte archivos, imitado) abre el
 *      menú con el PDF adjunto, con su nombre; si el navegador pide un toque
 *      nuevo (NotAllowedError), el botón se resalta, lo dice abajo y el toque
 *      siguiente lo abre. Sin compartir archivos, el botón no aparece.
 *   3. Con un cambio escrito y sin guardar, escribir no hace aparecer nada
 *      arriba de la lista (la correría bajo el dedo); al bajar, dice que salió
 *      lo guardado. Con «+» y «−» de vuelta al saldo, no. Un filtro vacío no
 *      se comparte.
 *   Además: el PDF preparado antes de guardar un ajuste no se comparte después
 *   (sale el saldo nuevo), y si la sesión se cayó lo dice en vez de bajar la
 *   página de ingreso.
 *   4. Gerencia lo baja igual (consulta); Diseño, sin `almacen.ver`, y sin
 *      sesión, no reciben el archivo.
 *   5. En 390 la cabecera no se sale de costado; capturas en 390 y 1440, y la
 *      primera hoja del PDF en PNG.
 *
 * Deja en la base del banco un ajuste «Llegó material» de +1 por corrida, con
 * la nota «PRUEBA-COMPARTIR» (un ajuste no se borra). Solo en la base del banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE, FAMILIA.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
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
const [conSub] = await consulta(
  `select s.id, s.nombre from public.subfamilias_material s
    where s.categoria_id = $1 and exists (select 1 from public.materiales m where m.subfamilia_id = s.id and m.activo)
    order by s.nombre limit 1`,
  [familia.id],
)
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

/**
 * `comparte`: imita un navegador que comparte archivos. Anota lo que recibe
 * `navigator.share`; con `pideToque`, el primer intento falla como en Safari
 * cuando pasó mucho desde el toque.
 */
async function entrar(correo, viewport = MONITOR, { comparte = false, pideToque = false } = {}) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima', acceptDownloads: true })
  if (comparte) {
    await contexto.addInitScript((pideToque) => {
      let intentos = 0
      window.__compartido = []
      window.__archivos = []
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => Boolean(d?.files?.length) })
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (d) => {
          intentos++
          if (pideToque && intentos === 1) throw new DOMException('Hace falta un toque', 'NotAllowedError')
          const f = d.files[0]
          const cabeza = new TextDecoder().decode(new Uint8Array(await f.slice(0, 5).arrayBuffer()))
          window.__compartido.push({ nombre: f.name, tipo: f.type, tamano: f.size, cabeza, titulo: d.title })
          window.__archivos.push(f)
        },
      })
    }, pideToque)
  }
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

const codigosEnLista = (pagina) => pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((t) => t.dataset.material))
const existencias = (pagina) =>
  pagina.locator('tr[data-material] [data-existencia]').evaluateAll((ps) => ps.map((p) => Number(p.dataset.existencia)))

/** Baja con un clic real y devuelve el nombre sugerido y la ruta en el disco. */
async function bajar(pagina, selector) {
  const [descarga] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.locator(selector).click()])
  const ruta = join(CAPTURAS, `bajado-${Date.now()}-${descarga.suggestedFilename()}`)
  await descarga.saveAs(ruta)
  return { nombre: descarga.suggestedFilename(), ruta }
}
const textoDelPdf = (ruta) => execFileSync('pdftotext', ['-layout', ruta, '-']).toString()
async function filasDelExcel(ruta) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.readFile(ruta)
  const hoja = libro.getWorksheet('Inventario')
  const filas = []
  hoja.eachRow((r, n) => {
    if (n >= 5) filas.push(r.values.slice(1))
  })
  return { hoja, filas }
}

/** El PDF y el Excel de lo que la pantalla muestra en `ruta`, comparados con ella. */
async function compararCon(pagina, consulta, rotulo, { nombreEsperado, nombreGenerador }) {
  await pagina.goto(`${BASE}/almacen/inventario?${consulta}`, { waitUntil: 'networkidle' })
  const codigos = await codigosEnLista(pagina)
  const saldos = await existencias(pagina)
  const pdf = await bajar(pagina, '[data-bajar-pdf]')
  comprobar(pdf.nombre === `${nombreEsperado}-${hoy}.pdf`, `${rotulo}: el PDF se llama ${pdf.nombre}`)
  const texto = textoDelPdf(pdf.ruta)
  comprobar(texto.includes('INVENTARIO DE ALMACÉN'), `${rotulo}: el PDF dice «INVENTARIO DE ALMACÉN»`)
  comprobar(texto.includes(FAMILIA.toUpperCase()), `${rotulo}: el PDF nombra la familia en mayúsculas`)
  comprobar(texto.includes(`por ${nombreGenerador}`), `${rotulo}: el PDF dice quién lo generó (${nombreGenerador})`)
  comprobar(texto.includes('Sin precios. Cantidades según el kardex al momento de generar.'), `${rotulo}: el pie dice «Sin precios…» en cada hoja`)
  const paginas = (texto.match(/Página \d+ de \d+/g) ?? []).length
  const hojas = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [pdf.ruta]).toString())?.[1] ?? 0)
  comprobar(paginas === hojas && hojas > 0, `${rotulo}: el pie sale en las ${hojas} hojas (${paginas})`)
  comprobar(!/S\/\s?\d|US\$|\bprecio/i.test(texto.replaceAll('Sin precios.', '')), `${rotulo}: el PDF no lleva montos ni precios (fuera del pie que lo dice)`)
  const posiciones = codigos.map((c) => texto.indexOf(c))
  comprobar(posiciones.every((p) => p >= 0), `${rotulo}: los ${codigos.length} códigos de la pantalla están en el PDF`)
  comprobar(posiciones.every((p, i) => i === 0 || p > posiciones[i - 1]), `${rotulo}: y en el mismo orden`)
  if (codigos.length > 0) comprobar(texto.includes(codigos.length === 1 ? '1 material' : `${codigos.length} materiales`), `${rotulo}: el PDF cuenta ${codigos.length} materiales`)
  else comprobar(texto.includes('Ningún material con este filtro.'), `${rotulo}: el PDF vacío lo dice`)

  const excel = await bajar(pagina, '[data-bajar-excel]')
  comprobar(excel.nombre === `${nombreEsperado}-${hoy}.xlsx`, `${rotulo}: el Excel se llama ${excel.nombre}`)
  const { hoja, filas } = await filasDelExcel(excel.ruta)
  const materiales = codigos.length ? filas.slice(0, codigos.length) : []
  comprobar(
    JSON.stringify(materiales.map((f) => f[0])) === JSON.stringify(codigos),
    `${rotulo}: el Excel trae los mismos ${codigos.length} códigos en el mismo orden`,
  )
  comprobar(
    JSON.stringify(materiales.map((f) => Number(f[4]))) === JSON.stringify(saldos),
    `${rotulo}: «En almacén» del Excel es lo que dice la pantalla`,
  )
  comprobar(String(hoja.getCell(1, 1).value).includes(FAMILIA.toUpperCase()) && String(hoja.getCell(2, 1).value).includes('Sin precios'), `${rotulo}: el Excel dice la familia y «Sin precios»`)
  return { codigos, pdf }
}

// 1. Almacén en el monitor, sin compartir archivos.
const almacen = await entrar('almacen.local@metalwork.test')
const [yo] = await consulta(`select trim(nombres || ' ' || apellidos) as n from public.usuarios where correo = 'almacen.local@metalwork.test'`)
const nombreFamilia = `MW-Inventario-${FAMILIA.toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`
let pdfEntero
{
  const { pagina } = almacen
  const entera = await compararCon(pagina, `familia=${familia.id}&ver=todo`, 'toda la familia', { nombreEsperado: nombreFamilia, nombreGenerador: yo.n })
  pdfEntero = entera.pdf
  comprobar((await pagina.locator('[data-compartir]').count()) === 0, 'sin compartir archivos, «Compartir» no aparece y quedan «PDF» y «Excel»')
  await compararCon(pagina, `familia=${familia.id}&ver=sin-saldo`, 'solo sin saldo', { nombreEsperado: nombreFamilia, nombreGenerador: yo.n })
  if (conSub) {
    const sub = conSub.nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    await compararCon(pagina, `familia=${familia.id}&ver=todo&sub=${conSub.id}`, `subfamilia ${conSub.nombre}`, { nombreEsperado: `${nombreFamilia}-${sub}`, nombreGenerador: yo.n })
  } else console.log('  (la familia no tiene subfamilias con materiales: se salta ese caso)')
  const [palabra] = (await codigosEnLista(pagina)).length ? [((await pagina.locator('tr[data-material] p.font-medium').first().innerText()) || 'a').split(/\s+/)[0]] : ['a']
  await compararCon(pagina, `familia=${familia.id}&ver=todo&q=${encodeURIComponent(palabra.toLowerCase())}`, `búsqueda «${palabra.toLowerCase()}»`, { nombreEsperado: nombreFamilia, nombreGenerador: yo.n })

  // 3. Un cambio escrito y sin guardar.
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=todo`, { waitUntil: 'networkidle' })
  const aviso = pagina.locator('[data-estado-compartir]')
  comprobar((await aviso.innerText()).trim() === '', 'sin cambios escritos, no dice nada')
  const primera = pagina.locator('tr[data-material]').first()
  const mas = primera.getByRole('button', { name: /^Subir 1 de / })
  const arriba = (await mas.boundingBox()).y
  await mas.click()
  await pagina.locator('[data-barra-de-cambios]').waitFor()
  comprobar((await aviso.innerText()).trim() === '' && (await mas.boundingBox()).y === arriba, 'escribir un cambio no hace aparecer nada arriba de la lista: el «+» no se corre')
  await bajar(pagina, '[data-bajar-pdf]')
  await aviso.filter({ hasText: 'Salió lo guardado' }).waitFor({ timeout: 10000 })
  comprobar((await aviso.innerText()).includes('el cambio que no guardaste no fue'), `al bajar con un cambio sin guardar, lo dice: «${(await aviso.innerText()).trim()}»`)
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-compartir-sin-guardar-1440.png') })
  await primera.getByRole('button', { name: /^Deshacer el cambio/ }).click()
  await mas.click()
  await primera.getByRole('button', { name: /^Bajar 1 de / }).click()
  await bajar(pagina, '[data-bajar-pdf]')
  await pagina.waitForTimeout(300)
  comprobar((await aviso.innerText()).trim() === '', 'con «+» y «−» de vuelta al saldo, al bajar no dice que hay un cambio')

  // Un filtro que no deja nada: no hay nada que compartir.
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=todo&q=zzzzqqq`, { waitUntil: 'networkidle' })
  comprobar(
    (await pagina.locator('[data-bajar-pdf]').isDisabled()) && (await pagina.locator('[data-bajar-excel]').isDisabled()),
    'con un filtro vacío, «PDF» y «Excel» se apagan',
  )
  comprobar((await aviso.innerText()).trim() === '', 'y el renglón calla: lo dice la lista vacía debajo')

  // La sesión se cayó: no baja la página de ingreso como si fuera el PDF.
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=todo`, { waitUntil: 'networkidle' })
  await pagina.route('**/almacen/inventario/pdf?**', (r) => r.fulfill({ status: 307, headers: { location: '/ingresar' } }))
  let bajo = false
  pagina.once('download', () => (bajo = true))
  await pagina.locator('[data-bajar-pdf]').click()
  await aviso.filter({ hasText: 'No se pudo preparar el PDF' }).waitFor({ timeout: 15000 })
  comprobar(!bajo && (await aviso.innerText()).includes('la sesión venció o cambió'), `sin sesión no baja nada y lo dice: «${(await aviso.innerText()).trim()}»`)
  await pagina.unroute('**/almacen/inventario/pdf?**')
  comprobar(almacen.errores.length === 0, `sin errores de consola (${almacen.errores.join(' | ')})`)
  await almacen.contexto.close()
}

// 2. Un navegador que comparte archivos, en el teléfono.
{
  const tel = await entrar('almacen.local@metalwork.test', CELULAR, { comparte: true })
  const { pagina } = tel
  await pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=todo`, { waitUntil: 'networkidle' })
  const boton = pagina.locator('[data-compartir]')
  comprobar(await boton.isVisible(), 'con un navegador que comparte archivos, aparece «Compartir»')
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `en 390 la pantalla no se sale de costado (${ancho})`)
  // La tarjeta con su título a la vista, bajo la barra de arriba.
  await pagina.evaluate(() => window.scrollTo(0, document.querySelector('[data-lista-familia]').getBoundingClientRect().top + window.scrollY - 70))
  await pagina.screenshot({ path: join(CAPTURAS, 'inventario-compartir-390.png') })
  await boton.click()
  await pagina.waitForFunction(() => window.__compartido.length === 1, null, { timeout: 60000 })
  const [compartido] = await pagina.evaluate(() => window.__compartido)
  comprobar(compartido.nombre === `${nombreFamilia}-${hoy}.pdf`, `el menú recibe el PDF con su nombre (${compartido.nombre})`)
  comprobar(compartido.tipo === 'application/pdf' && compartido.cabeza === '%PDF-' && compartido.tamano > 2000, `es un PDF de verdad (${compartido.tamano} bytes)`)
  comprobar(compartido.titulo === `Inventario · ${FAMILIA}`, `con el título «${compartido.titulo}»`)
  comprobar((await boton.innerText()).trim() === 'Compartir', 'tras compartir, el botón vuelve a «Compartir»')
  comprobar(tel.errores.length === 0, `sin errores de consola en el teléfono (${tel.errores.join(' | ')})`)
  await tel.contexto.close()

  const safari = await entrar('almacen.local@metalwork.test', CELULAR, { comparte: true, pideToque: true })
  await safari.pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=todo`, { waitUntil: 'networkidle' })
  const otro = safari.pagina.locator('[data-compartir]')
  await otro.click()
  const estadoSafari = safari.pagina.locator('[data-estado-compartir]')
  await estadoSafari.filter({ hasText: 'El PDF está listo' }).waitFor({ timeout: 60000 })
  const dice = await safari.pagina.locator('[data-estado-compartir]').innerText()
  comprobar(dice.includes('El PDF está listo'), `si el navegador pide otro toque, lo dice: «${dice.trim()}»`)
  await safari.pagina.screenshot({ path: join(CAPTURAS, 'inventario-compartir-otro-toque-390.png') })
  await otro.click()
  await safari.pagina.waitForFunction(() => window.__compartido.length === 1, null, { timeout: 15000 })
  comprobar(true, 'y el toque siguiente abre el menú con el PDF ya preparado')

  // Preparado y sin compartir, se guarda un ajuste: lo preparado ya no vale.
  await safari.pagina.reload({ waitUntil: 'networkidle' })
  await otro.click()
  await estadoSafari.filter({ hasText: 'El PDF está listo' }).waitFor({ timeout: 60000 })
  const primera = safari.pagina.locator('tr[data-material]').first()
  const codigo = await primera.getAttribute('data-material')
  const antes = Number(await primera.locator('[data-existencia]').getAttribute('data-existencia'))
  await primera.getByRole('button', { name: /^Subir 1 de / }).click()
  const barra = safari.pagina.locator('[data-barra-de-cambios]')
  await barra.getByRole('button', { name: 'Guardar', exact: true }).click()
  const ventana = safari.pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.getByLabel(/^Llegó material/).check()
  await ventana.locator('textarea[name="nota"]').fill('PRUEBA-COMPARTIR')
  await ventana.getByRole('button', { name: 'Guardar en el kardex' }).click()
  await barra.waitFor({ state: 'detached', timeout: 20000 })
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  await safari.pagina.locator(`tr[data-material="${codigo}"] [data-existencia="${antes + 1}"]`).waitFor({ state: 'attached', timeout: 20000 })
  comprobar((await estadoSafari.innerText()).trim() === '', 'tras guardar, ya no dice «El PDF está listo»: lo preparado antes no vale')
  await otro.click()
  // Recargada, la imitación empieza de cero: el primer intento pidió otro toque y este es el primero que entra.
  await safari.pagina.waitForFunction(() => window.__compartido.length === 1, null, { timeout: 60000 })
  const base64 = await safari.pagina.evaluate(async () => {
    const f = window.__archivos[0]
    let bin = ''
    for (const b of new Uint8Array(await f.arrayBuffer())) bin += String.fromCharCode(b)
    return btoa(bin)
  })
  const ruta = join(CAPTURAS, 'compartido-tras-guardar.pdf')
  writeFileSync(ruta, Buffer.from(base64, 'base64'))
  const linea = textoDelPdf(ruta).split('\n').find((l) => l.includes(codigo)) ?? ''
  const numeros = linea.replace(codigo, '').match(/\d+(?:[.,]\d+)?/g) ?? []
  comprobar(numeros.map(Number).includes(antes + 1), `el PDF compartido después dice el saldo nuevo de ${codigo}: ${antes + 1} («${linea.trim().replace(/\s+/g, ' ')}»)`)
  await safari.contexto.close()
}

// 4. Gerencia lo baja; Diseño y sin sesión, no.
{
  const gerencia = await entrar('gerencia.local@metalwork.test', MONITOR, { comparte: true })
  await gerencia.pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=todo`, { waitUntil: 'networkidle' })
  comprobar((await gerencia.pagina.locator('[data-modo-clasificar]').count()) === 0, 'Gerencia no ve «Clasificar»')
  comprobar(
    !(await gerencia.pagina.locator('[data-compartir]').isVisible()) &&
      (await gerencia.pagina.locator('[data-bajar-pdf]').isVisible()) &&
      (await gerencia.pagina.locator('[data-bajar-excel]').isVisible()),
    'Gerencia en el monitor ve «PDF» y «Excel» («Compartir» va solo en el teléfono)',
  )
  await gerencia.pagina.screenshot({ path: join(CAPTURAS, 'inventario-compartir-gerencia-1440.png') })
  const deGerencia = await bajar(gerencia.pagina, '[data-bajar-pdf]')
  const codigosGerencia = await codigosEnLista(gerencia.pagina)
  const textoGerencia = textoDelPdf(deGerencia.ruta)
  comprobar(
    deGerencia.nombre.endsWith('.pdf') && codigosGerencia.every((c) => textoGerencia.includes(c)),
    `Gerencia baja el PDF con los ${codigosGerencia.length} materiales que ve`,
  )
  await gerencia.contexto.close()

  const diseno = await entrar('diseno.local@metalwork.test')
  for (const tipo of ['pdf', 'excel']) {
    const r = await diseno.pagina.request.get(`${BASE}/almacen/inventario/${tipo}?familia=${familia.id}`, { maxRedirects: 0 })
    const destino = r.headers()['location'] ?? ''
    comprobar(r.status() >= 300 && r.status() < 400 && destino.includes('/sin-permiso'), `Diseño, sin almacen.ver, no recibe el ${tipo} (${r.status()} → ${destino})`)
  }
  await diseno.contexto.close()

  const suelto = await navegador.newContext()
  for (const tipo of ['pdf', 'excel']) {
    const r = await suelto.request.get(`${BASE}/almacen/inventario/${tipo}?familia=${familia.id}`, { maxRedirects: 0 })
    const destino = r.headers()['location'] ?? ''
    comprobar(r.status() >= 300 && r.status() < 400 && destino.includes('/ingresar'), `sin sesión no se recibe el ${tipo} (${r.status()} → ${destino})`)
  }
  await suelto.close()
}

// 1440 de Almacén, y la primera hoja del PDF en PNG.
{
  const monitor = await entrar('almacen.local@metalwork.test', MONITOR, { comparte: true })
  await monitor.pagina.goto(`${BASE}/almacen/inventario?familia=${familia.id}&ver=todo`, { waitUntil: 'networkidle' })
  await monitor.pagina.screenshot({ path: join(CAPTURAS, 'inventario-compartir-1440.png') })
  await monitor.contexto.close()
  execFileSync('pdftoppm', ['-r', '110', '-png', '-f', '1', '-l', '1', pdfEntero.ruta, join(CAPTURAS, 'inventario-pdf-hoja-1')])
  comprobar(readFileSync(join(CAPTURAS, 'inventario-pdf-hoja-1-1.png')).length > 10000, 'la primera hoja del PDF se dibuja')
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
