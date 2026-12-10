/**
 * Archivar cotizaciones y su reporte por periodo (observaciones de
 * Administración, entrega 1, 2026-12-10), con clic real y la cuenta de cada
 * puesto (nunca ADMIN):
 *
 *   1. Administración, en el monitor: la tarjeta dice producción y cobro; la
 *      que tiene OT no ofrece «Archivar» y la que espera a Gerencia sí. La
 *      archiva con su motivo, la pantalla va a «Archivadas» y la tarjeta dice
 *      quién, cuándo y por qué; la base lo guardó con su cuenta, y sale de
 *      «Vigentes» y de «Por revisar».
 *   2. Su reporte del año en Excel y en PDF: el logo, el periodo, las mismas
 *      cotizaciones que la lista y los montos de cobro.
 *   3. Ventas, en el teléfono: no tiene «Archivar» en las que no subió, ve la
 *      producción y no el cobro (tampoco en su Excel), y no
 *      desarchiva la que archivó Administración.
 *   4. Gerencia no tiene «Archivar» (D3); la desarchiva desde «Archivadas» y
 *      vuelve a «Por revisar».
 *   5. En 390 nada se sale de costado; capturas en 390 y 1440.
 *
 * Deja la base del banco como estaba (la archivada se desarchiva).
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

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

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

// Las cotizaciones del banco: una por revisar sin OT (la que se archiva), una con OT y factura.
const [porArchivar] = await consulta(
  `select c.id, c.numero from public.cotizaciones_pdf c
    where c.estado = 'POR_REVISAR' and c.archivada_en is null
      and not exists (select 1 from public.ordenes_trabajo o where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA')
    order by c.creado_en limit 1`,
)
const [conOt] = await consulta(
  `select c.id, c.numero from public.cotizaciones_pdf c
    where exists (select 1 from public.ordenes_trabajo o where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA')
      and exists (select 1 from public.facturas_venta f where f.cotizacion_pdf_id = c.id and f.anulada_en is null)
    order by c.creado_en limit 1`,
)
if (!porArchivar || !conOt) throw new Error('El banco no tiene una cotización por revisar sin OT y otra con OT y factura: rehazlo con preparar.sh.')
const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date()).slice(0, 4)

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

const tarjeta = (pagina, id) => pagina.locator(`li[id="${id}"]`)
const cuentaDe = async (pagina, texto) => {
  const t = await pagina.locator('nav[aria-label="Filtrar por estado"], [aria-label="Filtrar por estado"]').first().innerText()
  return Number(new RegExp(`${texto} \\((\\d+)\\)`).exec(t)?.[1] ?? -1)
}

/** Elige el periodo y baja el reporte con un clic real. */
async function bajarReporte(pagina, formato, periodo = 'anio') {
  const reporte = pagina.locator('[data-reporte-por-periodo]')
  if (!(await reporte.evaluate((d) => d.open))) await reporte.locator('summary').click()
  await reporte.locator('select').selectOption(periodo)
  const [descarga] = await Promise.all([
    pagina.waitForEvent('download', { timeout: 60000 }),
    reporte.locator(formato === 'excel' ? '[data-bajar-excel]' : '[data-bajar-pdf]').click(),
  ])
  const ruta = join(CAPTURAS, `bajado-${Date.now()}-${descarga.suggestedFilename()}`)
  await descarga.saveAs(ruta)
  return { nombre: descarga.suggestedFilename(), ruta }
}
async function hojaDelExcel(ruta) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.readFile(ruta)
  const hoja = libro.getWorksheet('Cotizaciones')
  const cabecera = hoja.getRow(7).values.slice(1)
  // Las filas de la tabla, hasta el renglón vacío que la separa de los totales.
  const filas = []
  for (let n = 8; n <= hoja.rowCount; n++) {
    const r = hoja.getRow(n)
    if (!r.getCell(2).value) break
    filas.push(r.values.slice(1))
  }
  return { hoja, cabecera, filas, imagenes: hoja.getImages().length }
}
const numerosEnLista = (pagina) => pagina.locator('ul > li[id] span.text-base.font-semibold').allInnerTexts()
const anchoDeMas = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

// 1. Administración en el monitor --------------------------------------------
{
  const { pagina, errores } = await entrar('administracion.local@metalwork.test')
  await pagina.goto(`${BASE}/cotizaciones/pdf`, { waitUntil: 'networkidle' })
  const porRevisarAntes = await cuentaDe(pagina, 'Por revisar')
  const t = tarjeta(pagina, conOt.id)
  comprobar((await t.locator('[data-produccion-y-cobro]').count()) === 1, `la ${conOt.numero} dice su producción y su cobro`)
  const situacion = (await t.locator('[data-produccion-y-cobro]').innerText().catch(() => '')).replace(/\s+/g, ' ')
  console.log(`      «${situacion}»`)
  comprobar(/en producción|entregada/.test(situacion) && /(Por cobrar|Cobrada)/.test(situacion), 'con las unidades en producción o entregadas y el cobro')
  comprobar((await t.locator('[data-archivar]').count()) === 0, `la ${conOt.numero}, con OT, no ofrece «Archivar»`)

  const a = tarjeta(pagina, porArchivar.id)
  comprobar((await a.locator('[data-archivar]').count()) === 1, `la ${porArchivar.numero}, por revisar y sin OT, ofrece «Archivar»`)
  await a.locator('[data-archivar]').click()
  const formulario = a.locator('[data-archivar-formulario]')
  await formulario.locator('textarea').fill('Corto')
  await formulario.locator('button[type="submit"]').click()
  await pagina.waitForTimeout(500)
  const [aun] = await consulta('select archivada_en from public.cotizaciones_pdf where id = $1', [porArchivar.id])
  comprobar(aun.archivada_en === null, 'con un motivo de menos de 10 letras no se archiva')
  await pagina.screenshot({ path: join(CAPTURAS, 'cotizacion-archivar-formulario-1440.png'), fullPage: false })
  await formulario.locator('textarea').fill('El cliente compró en otro taller (prueba del banco)')
  await Promise.all([
    pagina.waitForURL((u) => u.searchParams.get('estado') === 'ARCHIVADA', { timeout: 30000 }),
    formulario.locator('button[type="submit"]').click(),
  ])
  await pagina.waitForLoadState('networkidle')
  const [quedo] = await consulta(
    `select c.archivada_en, c.motivo_archivo, u.correo from public.cotizaciones_pdf c left join public.usuarios u on u.id = c.archivada_por where c.id = $1`,
    [porArchivar.id],
  )
  comprobar(quedo.archivada_en !== null && quedo.correo === 'administracion.local@metalwork.test', 'la base la archivó con la cuenta de Administración')
  const nota = await tarjeta(pagina, porArchivar.id).locator('[data-archivada]').innerText().catch(() => '')
  comprobar(nota.includes('Archivada por') && nota.includes('El cliente compró en otro taller'), 'la pantalla va a «Archivadas» y la tarjeta dice quién y por qué')
  await tarjeta(pagina, porArchivar.id).scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'cotizacion-archivada-1440.png'), fullPage: false })
  await pagina.goto(`${BASE}/cotizaciones/pdf`, { waitUntil: 'networkidle' })
  comprobar((await tarjeta(pagina, porArchivar.id).count()) === 0, 'ya no sale en «Vigentes»')
  comprobar((await cuentaDe(pagina, 'Por revisar')) === porRevisarAntes - 1, '«Por revisar» cuenta una menos')
  comprobar((await cuentaDe(pagina, 'Archivadas')) >= 1, '«Archivadas» la cuenta')
  await pagina.screenshot({ path: join(CAPTURAS, 'cotizaciones-administracion-1440.png'), fullPage: false })

  // 2. El reporte del año.
  const vigentes = await numerosEnLista(pagina)
  const excel = await bajarReporte(pagina, 'excel')
  comprobar(excel.nombre === `MW-COTIZACIONES-${anio}.xlsx`, `el Excel se llama ${excel.nombre}`)
  const { hoja, cabecera, filas, imagenes } = await hojaDelExcel(excel.ruta)
  comprobar(imagenes === 1, 'el Excel lleva el logo')
  comprobar(String(hoja.getCell(4, 1).value).includes(`REPORTE DE COTIZACIONES · AÑO ${anio}`), 'el Excel dice qué reporte es y de qué año')
  comprobar(cabecera.includes('Facturado') && cabecera.includes('Por cobrar'), 'a Administración le trae los montos de cobro')
  const delAnio = vigentes.filter((n) => n.endsWith(anio))
  comprobar(
    JSON.stringify(filas.map((f) => f[0]).sort()) === JSON.stringify([...delAnio].sort()),
    `trae las mismas ${delAnio.length} vigentes de la lista (${filas.length})`,
  )
  comprobar(!filas.some((f) => f[0] === porArchivar.numero), 'sin la archivada')
  const pdf = await bajarReporte(pagina, 'pdf')
  comprobar(pdf.nombre === `MW-COTIZACIONES-${anio}.pdf`, `el PDF se llama ${pdf.nombre}`)
  const texto = execFileSync('pdftotext', ['-layout', pdf.ruta, '-']).toString()
  comprobar(texto.includes('REPORTE DE COTIZACIONES') && texto.includes(`AÑO ${anio}`), 'el PDF dice qué reporte es y de qué año')
  comprobar(delAnio.every((n) => texto.includes(n)), 'el PDF trae las mismas cotizaciones')
  comprobar(texto.includes(delAnio.length === 1 ? '1 cotización' : `${delAnio.length} cotizaciones`), 'y las cuenta')
  execFileSync('pdftoppm', ['-r', '110', '-png', '-f', '1', '-l', '1', pdf.ruta, join(CAPTURAS, 'reporte-cotizaciones-pdf-hoja-1')])
  const archivadas = await (async () => {
    await pagina.goto(`${BASE}/cotizaciones/pdf?estado=ARCHIVADA`, { waitUntil: 'networkidle' })
    const e = await bajarReporte(pagina, 'excel')
    return (await hojaDelExcel(e.ruta)).filas
  })()
  comprobar(archivadas.length === 1 && archivadas[0][0] === porArchivar.numero && String(archivadas[0].at(-1)).includes('El cliente compró'), 'con «Archivadas», el Excel trae la archivada con su motivo')
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
}

// 3. Ventas en el teléfono ----------------------------------------------------
{
  const { pagina, errores } = await entrar('ventas.local@metalwork.test', CELULAR)
  await pagina.goto(`${BASE}/cotizaciones/pdf`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-archivar]').count()) === 0, 'Ventas no tiene «Archivar» en las que no subió')
  const situacion = await tarjeta(pagina, conOt.id).locator('[data-produccion-y-cobro]').innerText().catch(() => '')
  comprobar(situacion.includes('en producción') && !/S\/|US\$|cobr/i.test(situacion), `Ventas ve la producción, no el cobro («${situacion.replace(/\s+/g, ' ')}»)`)
  comprobar((await pagina.locator('a, option', { hasText: /^Por cobrar/ }).count()) === 0, 'Ventas no tiene el filtro «Por cobrar»')
  comprobar((await anchoDeMas(pagina)) <= 0, 'en 390 nada se sale de costado')
  await pagina.screenshot({ path: join(CAPTURAS, 'cotizaciones-ventas-390.png'), fullPage: false })
  const reporte = pagina.locator('[data-reporte-por-periodo]')
  await reporte.scrollIntoViewIfNeeded()
  await reporte.locator('summary').click()
  await pagina.screenshot({ path: join(CAPTURAS, 'reporte-por-periodo-390.png'), fullPage: false })
  const excel = await bajarReporte(pagina, 'excel')
  const { cabecera } = await hojaDelExcel(excel.ruta)
  comprobar(!cabecera.includes('Facturado') && !cabecera.includes('Cobro') && cabecera.includes('En producción'), 'el Excel de Ventas trae la producción y no el cobro')
  await pagina.goto(`${BASE}/cotizaciones/pdf?estado=ARCHIVADA`, { waitUntil: 'networkidle' })
  comprobar((await tarjeta(pagina, porArchivar.id).count()) === 1 && (await pagina.locator('[data-desarchivar]').count()) === 0,
    'Ventas ve la archivada, sin «Desarchivar»: la desarchiva Gerencia o Administración')
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
}

// 4. Gerencia la desarchiva ---------------------------------------------------
for (const viewport of [CELULAR, MONITOR]) {
  if (viewport === MONITOR) {
    await consulta(`select set_config('request.jwt.claim.sub', (select id::text from public.usuarios where correo = 'administracion.local@metalwork.test'), false)`)
    // Se vuelve a archivar para mirar en el monitor, como lo haría Administración.
    await consulta('select public.archivar_cotizacion($1, $2)', [porArchivar.id, 'El cliente compró en otro taller (prueba del banco)'])
  }
  const { pagina, errores } = await entrar('gerencia.local@metalwork.test', viewport)
  if (viewport === CELULAR) {
    await pagina.goto(`${BASE}/cotizaciones/pdf`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-archivar]').count()) === 0, 'Gerencia no tiene «Archivar»: consulta y desarchiva')
  }
  await pagina.goto(`${BASE}/cotizaciones/pdf?estado=ARCHIVADA`, { waitUntil: 'networkidle' })
  const t = tarjeta(pagina, porArchivar.id)
  comprobar((await t.locator('[data-desarchivar] button').count()) === 1, `Gerencia ve «Desarchivar» (${viewport.width})`)
  comprobar((await t.locator('button', { hasText: 'Aprobar' }).count()) === 0, 'y no «Aprobar» en la archivada')
  if (viewport === CELULAR) {
    comprobar((await anchoDeMas(pagina)) <= 0, 'en 390 nada se sale de costado')
    await t.scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, 'cotizacion-archivada-gerencia-390.png'), fullPage: false })
  }
  await Promise.all([
    pagina.waitForURL((u) => !u.searchParams.has('estado'), { timeout: 30000 }),
    t.locator('[data-desarchivar] button').click(),
  ])
  await pagina.waitForLoadState('networkidle')
  const [quedo] = await consulta('select archivada_en from public.cotizaciones_pdf where id = $1', [porArchivar.id])
  comprobar(quedo.archivada_en === null, 'la base la desarchivó')
  comprobar((await tarjeta(pagina, porArchivar.id).locator('button', { hasText: 'Aprobar' }).count()) === 1, 'vuelve a la lista y Gerencia puede revisarla')
  if (viewport === MONITOR) await pagina.screenshot({ path: join(CAPTURAS, 'cotizaciones-gerencia-1440.png'), fullPage: false })
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
