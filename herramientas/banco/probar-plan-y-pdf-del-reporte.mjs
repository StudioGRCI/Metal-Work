/**
 * Lo del siguiente día y el PDF del reporte diario (migración 20261204410000),
 * con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. El supervisor de Producción, en el teléfono, arma su reporte con dos
 *      códigos. Sin lo del siguiente día no sube (lo pide el navegador y no
 *      llega a la base); con él, sube, y la base lo anota en los dos códigos.
 *   2. El detalle lo muestra al final, en «Para el siguiente día», y tiene
 *      «Descargar PDF»: el PDF trae el formato de la empresa, los dos códigos,
 *      la gente con sus horas, lo del siguiente día y nada de costos.
 *   3. Gerencia de Producción, en el monitor, lo ve y descarga el mismo PDF.
 *   4. La pestaña abierta antes del despliegue (sin el campo) sube como
 *      siempre, sin plan, y el detalle lo dice.
 *   5. El supervisor de Acabados no descarga el de Producción ni por su
 *      dirección, y la portería no entra.
 *
 * Necesita en la base del banco las cuentas `*.local@metalwork.test` de cada
 * puesto. El personal lo crea el script, distinto en cada corrida.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { codigoSinUsar } from './campo-codigo.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  prd: 'sup.prd.local@metalwork.test',
  acb: 'sup.acb.local@metalwork.test',
  gop: 'gerencia.produccion.local@metalwork.test',
  rrhh: 'rrhh.local@metalwork.test',
  porteria: 'porteria.local@metalwork.test',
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
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, timezoneId: 'America/Lima', acceptDownloads: true, deviceScaleFactor: 2 })
  const pagina = await contexto.newPage()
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

async function elegir(pagina, etiqueta, texto) {
  await pagina.getByRole('combobox', { name: etiqueta }).click()
  await pagina.locator('input[type="search"]:focus').waitFor({ timeout: 10000 })
  await pagina.keyboard.type(texto)
  await pagina.getByRole('option', { name: new RegExp(texto, 'i') }).first().click()
}
async function esperarOpciones(pagina, n) {
  const caja = pagina.locator(`fieldset[data-codigo-reporte="${n}"] [data-opciones]`)
  await pagina.waitForFunction(
    (el) => /para reportar en tu área|no tiene planos|no lleva avance|Nada para reportar|Tarea nueva/.test(el?.textContent ?? ''),
    await caja.elementHandle(),
    { timeout: 30000 },
  ).catch(() => {})
}

/** Descarga el PDF con el botón y devuelve su texto (pdftotext) y la ruta. */
async function descargarPdf(pagina, nombre) {
  const [descarga] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.locator('[data-descargar-pdf]').click()])
  const ruta = join(CAPTURAS, nombre)
  await descarga.saveAs(ruta)
  const bytes = (await import('node:fs')).readFileSync(ruta)
  const texto = execFileSync('pdftotext', ['-layout', ruta, '-'], { encoding: 'utf8' })
  return { ruta, bytes, texto, sugerido: descarga.suggestedFilename() }
}

const sello = Date.now().toString().slice(-5)
const codigo1 = await codigoSinUsar(consulta, 'PDF_SR_O4_1_26/', sello)
const codigo2 = `PDF${sello}_SR_O4_1_26/77`
const asunto = `Armado de chasis ${sello}`
const PLAN = `Terminar el soldeo del chasis ${sello} y empezar el pintado de la tolva.`
const [rosa, tomas] = [`Rosa ${sello}`, `Tomás ${sello}`]

// La gente de Producción, como la dejaría RR. HH., con su costo mensual.
await consulta(
  `with nuevos as (
     insert into trabajadores (nombres, apellidos, dni, cargo, area_id, creado_por)
     select t.nombres, t.apellidos, t.dni, t.cargo, (select id from areas where codigo = 'PRD'),
            (select id from usuarios where correo = $3)
       from (values ($1, 'Prueba Soldadura', '8' || $4 || '01', 'Soldadora'),
                    ($2, 'Prueba Armado',    '8' || $4 || '02', 'Armador')) as t(nombres, apellidos, dni, cargo)
     returning id)
   insert into trabajador_costos (trabajador_id, costo_mensual) select id, 2400 from nuevos`,
  [rosa, tomas, CUENTAS.rrhh, sello],
)

let idA = null
let pdfTexto = ''

// ------------------------------------------- 1. el supervisor sube su reporte con lo del siguiente día
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.prd, CELULAR)
  await pagina.goto(`${BASE}/reportes-diarios/nuevo`, { waitUntil: 'networkidle' })

  await pagina.fill('#rd-codigo', codigo1.toLowerCase())
  await pagina.fill('#rd-asunto', asunto)
  await pagina.fill('#rd-descripcion', 'Se armó el bastidor y se soldó la mitad del chasis.')
  await esperarOpciones(pagina, 1)
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Tarea nueva')
  const t1 = pagina.locator('fieldset[data-codigo-reporte="1"] fieldset[data-trabajo="1"]')
  await t1.locator('textarea').fill(`Soldadura del chasis ${sello}`)
  await t1.locator('input[id^="rd-avance-"]').fill('50')
  await elegir(pagina, 'Personal del trabajo 1: persona 1', rosa)
  await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' }).fill('8')

  await pagina.getByRole('button', { name: 'Agregar otro código interno' }).click()
  const campo2 = pagina.locator('fieldset[data-codigo-reporte="2"] input[role="combobox"]')
  await campo2.click()
  await campo2.fill(codigo2.toLowerCase())
  await campo2.blur()
  await esperarOpciones(pagina, 2)
  const nombre2 = codigo2.toUpperCase()
  await elegir(pagina, `${nombre2}, trabajo 1: sobre qué`, 'Tarea nueva')
  const t2 = pagina.locator('fieldset[data-codigo-reporte="2"]')
  await t2.locator('textarea').fill(`Armado de la tolva ${sello}`)
  await t2.locator('input[id^="rd-avance-"]').fill('20')
  await elegir(pagina, `Personal de ${nombre2}, trabajo 1: persona 1`, tomas)
  await pagina.getByRole('spinbutton', { name: `Personal de ${nombre2}, trabajo 1: horas de la persona 1` }).fill('6.5')

  // Sin lo del siguiente día: el navegador lo pide y nada llega a la base.
  const plan = pagina.locator('#rd-plan-siguiente')
  comprobar((await plan.getAttribute('required')) !== null, 'lo del siguiente día es obligatorio en el formulario')
  const titulo = limpio(await pagina.locator('#rd-siguiente').innerText())
  comprobar(titulo === 'Para el siguiente día', `va al final, con su título (${titulo})`)
  const [ultima] = await pagina.locator('form section h2').evaluateAll((hs) => [hs.at(-1)?.textContent ?? ''])
  comprobar(limpio(ultima) === 'Para el siguiente día', `es la última sección del reporte (${limpio(ultima)})`)
  const boton = pagina.getByRole('button', { name: /Subir reporte/ })
  await boton.click()
  await pagina.waitForTimeout(1500)
  const vacio = await plan.evaluate((el) => el.validity.valueMissing)
  comprobar(vacio && pagina.url().endsWith('/reportes-diarios/nuevo'), 'sin lo del siguiente día no sube: el navegador lo pide')
  const [antes] = await consulta(`select count(*)::int as n from reportes_diarios where asunto = $1`, [asunto])
  comprobar(antes.n === 0, 'y no llegó nada a la base')

  await plan.fill(PLAN)
  await plan.scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'plan-formulario-sup.prd-390.png'), fullPage: true })
  await boton.click()
  await pagina.waitForURL(/\/reportes-diarios\/[0-9a-f-]{36}\?subido=1/, { timeout: 60000 }).catch(() => {})
  await pagina.waitForLoadState('networkidle')
  idA = pagina.url().match(/reportes-diarios\/([0-9a-f-]{36})/)?.[1] ?? null
  comprobar(Boolean(idA), `sube y abre el reporte (${pagina.url()})`)

  const planes = await consulta(
    `select r.codigo_interno, p.plan from reportes_diarios r join reporte_diario_planes p on p.reporte_id = r.id
      where r.asunto = $1 order by r.codigo_interno`,
    [asunto],
  )
  comprobar(planes.length === 2 && planes.every((p) => p.plan === PLAN), `la base anotó lo del siguiente día en los dos códigos (${planes.map((p) => p.codigo_interno).join(', ')})`)

  // ------------------------------------------- 2. el detalle y el PDF
  const tarjeta = pagina.locator('[data-plan-siguiente]')
  const enTarjeta = limpio(await tarjeta.innerText().catch(() => ''))
  comprobar(enTarjeta.includes('Para el siguiente día') && enTarjeta.includes(PLAN), `el detalle lo muestra en «Para el siguiente día» (${enTarjeta.slice(0, 90)})`)
  const boxBoton = await pagina.locator('[data-descargar-pdf]').boundingBox()
  comprobar(Boolean(boxBoton) && boxBoton.height >= 32, `«Descargar PDF» está a la vista en el teléfono (${boxBoton ? Math.round(boxBoton.height) : 0} px de alto)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'plan-detalle-sup.prd-390.png'), fullPage: true })
  await tarjeta.scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'plan-detalle-tarjeta-sup.prd-390.png') })

  const pdf = await descargarPdf(pagina, `reporte-diario-${sello}.pdf`)
  pdfTexto = limpio(pdf.texto)
  comprobar(pdf.bytes.subarray(0, 5).toString() === '%PDF-', `descarga un PDF (${pdf.sugerido}, ${(pdf.bytes.length / 1024).toFixed(0)} KB)`)
  comprobar(/^MW-Reporte-diario-Produccion-\d{4}-\d{2}-\d{2}-PDF-SR-O4-1-26-\d+\.pdf$/.test(pdf.sugerido), `con nombre de la empresa, el área y el día (${pdf.sugerido})`)
  comprobar(pdfTexto.includes('REPORTE DIARIO') && pdfTexto.includes('METAL WORK') && pdfTexto.includes('RUC'), 'con la cabecera de la empresa: razón social, RUC y «REPORTE DIARIO»')
  comprobar(pdfTexto.includes('SUPERVISIÓN DE PRODUCCIÓN'), 'dice de qué supervisión es')
  comprobar(pdfTexto.includes(codigo1.toUpperCase()) && pdfTexto.includes(nombre2), 'trae los dos códigos del envío')
  comprobar(pdfTexto.includes(`Soldadura del chasis ${sello}`) && pdfTexto.includes('50 %'), 'cada trabajo con su avance')
  comprobar(pdfTexto.includes(rosa) && pdfTexto.includes(tomas) && /8 ?h/.test(pdfTexto) && /6\.5 ?h/.test(pdfTexto), 'la gente con sus horas, escritas como en la pantalla')
  comprobar(pdfTexto.includes('PARA EL SIGUIENTE DÍA') && pdfTexto.includes(PLAN), 'y al final, lo del siguiente día')
  comprobar(pdfTexto.indexOf('PARA EL SIGUIENTE DÍA') > pdfTexto.indexOf(`Armado de la tolva ${sello}`), 'lo del siguiente día va después de los códigos')
  comprobar(!/S\/|costo|Costo|En el costeo|Espera su costo/.test(pdfTexto), 'sin costos ni el estado del costeo')
  // Para mirarlo: la primera hoja como imagen.
  execFileSync('pdftoppm', ['-png', '-r', '110', '-f', '1', '-l', '2', pdf.ruta, join(CAPTURAS, `reporte-diario-pdf-${sello}`)])
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ').slice(0, 200)})`)
  await contexto.close()
}

// ------------------------------------------- 3. Gerencia de Producción, en el monitor
if (idA) {
  const { pagina, contexto, errores } = await entrar(CUENTAS.gop, MONITOR)
  await pagina.goto(`${BASE}/reportes-diarios/${idA}`, { waitUntil: 'networkidle' })
  const enTarjeta = limpio(await pagina.locator('[data-plan-siguiente]').innerText().catch(() => ''))
  comprobar(enTarjeta.includes(PLAN), 'Gerencia de Producción ve lo del siguiente día')
  await pagina.screenshot({ path: join(CAPTURAS, 'plan-detalle-gerencia-produccion-1440.png'), fullPage: true })
  const pdf = await descargarPdf(pagina, `reporte-diario-gerencia-${sello}.pdf`)
  comprobar(limpio(pdf.texto).includes(PLAN) && limpio(pdf.texto).includes(codigo2.toUpperCase()), 'y descarga el mismo PDF')
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ').slice(0, 200)})`)
  await contexto.close()
}

// ------------------------------------------- 4. la pestaña de antes del despliegue
{
  const { pagina, contexto } = await entrar(CUENTAS.prd, CELULAR)
  await pagina.goto(`${BASE}/reportes-diarios/nuevo`, { waitUntil: 'networkidle' })
  const codigo3 = `PDV${sello}_SR_O4_1_26/12`
  const asunto3 = `Pestaña de antes ${sello}`
  await pagina.fill('#rd-codigo', codigo3.toLowerCase())
  await pagina.fill('#rd-asunto', asunto3)
  await pagina.fill('#rd-descripcion', 'Orden de la planta.')
  await esperarOpciones(pagina, 1)
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Tarea nueva')
  const t1 = pagina.locator('fieldset[data-codigo-reporte="1"] fieldset[data-trabajo="1"]')
  await t1.locator('textarea').fill(`Orden de la planta ${sello}`)
  await t1.locator('input[id^="rd-avance-"]').fill('10')
  await elegir(pagina, 'Personal del trabajo 1: persona 1', rosa)
  await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' }).fill('1')
  // Así llega la pantalla de antes: sin la sección del siguiente día.
  await pagina.locator('section[aria-labelledby="rd-siguiente"]').evaluate((el) => el.remove())
  await pagina.getByRole('button', { name: /Subir reporte/ }).click()
  await pagina.waitForURL(/\/reportes-diarios\/[0-9a-f-]{36}\?subido=1/, { timeout: 60000 }).catch(() => {})
  const [r3] = await consulta(
    `select count(*)::int as n, count(p.id)::int as planes from reportes_diarios r left join reporte_diario_planes p on p.reporte_id = r.id where r.asunto = $1`,
    [asunto3],
  )
  comprobar(r3.n === 1 && r3.planes === 0, `la pestaña de antes sube su reporte como siempre, sin plan (${r3.n} reporte, ${r3.planes} planes)`)
  const tarjeta = limpio(await pagina.locator('[data-plan-siguiente]').innerText().catch(() => ''))
  comprobar(tarjeta.includes('antes de que el sistema pidiera'), `y el detalle dice que se subió antes (${tarjeta.slice(0, 90)})`)
  await contexto.close()
}

// ------------------------------------------- 5. quien no debe
if (idA) {
  const { pagina, contexto } = await entrar(CUENTAS.acb, MONITOR)
  const r = await pagina.request.get(`${BASE}/reportes-diarios/${idA}/pdf`)
  comprobar(r.status() === 404 && !(r.headers()['content-type'] ?? '').includes('pdf'), `Acabados no descarga el de Producción ni por su dirección (${r.status()})`)
  await contexto.close()
}
if (idA) {
  const { pagina, contexto } = await entrar(CUENTAS.porteria, MONITOR)
  const r = await pagina.request.get(`${BASE}/reportes-diarios/${idA}/pdf`, { maxRedirects: 0 })
  comprobar(!(r.headers()['content-type'] ?? '').includes('pdf'), `la portería no lo descarga (${r.status()} ${r.headers()['location'] ?? ''})`)
  await contexto.close()
}

writeFileSync(join(CAPTURAS, 'plan-y-pdf.txt'), pdfTexto)
await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
