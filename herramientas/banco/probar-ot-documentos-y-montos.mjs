/**
 * La OT de Administración (observaciones de Administración, entrega 2,
 * 2026-12-10), con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Administración, en el monitor: la cabecera dice el monto de la venta y
 *      ofrece «Subir OC»; sube la OC del cliente en su tarjeta, la base la
 *      guarda con su cuenta y la cabecera pasa a «Abrir OC». Baja la OT en PDF,
 *      Word y Excel, cada una con su nombre, el logo, sus datos y lo comercial.
 *      En «Documentos» ve la OT del sistema, su PDF, la OC y la cotización, y la
 *      vista previa dibuja el PDF. Baja el reporte de OT del año: las mismas OT
 *      que la base, con la venta de su cotización.
 *   2. Contabilidad ve el monto y la OC; Gerencia también, y la OC en el visor.
 *   3. La planta (Supervisión de Producción, en el teléfono) no ve el monto, ni
 *      la OC, ni lo comercial en la OT que descarga ni en el reporte. Diseño
 *      tampoco, ni en «Documentos».
 *   4. En 390 nada se sale de costado; capturas en 390 y 1440.
 *
 * Deja la base del banco como estaba (quita la OC que subió).
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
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

/** Un PDF de una página con un texto: lo que sube Administración como OC del cliente. */
function pdfConTexto(texto) {
  const contenido = `BT /F1 18 Tf 72 720 Td (${texto}) Tj ET`
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const posiciones = []
  objetos.forEach((o, i) => {
    posiciones.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

// La OT de una cotización aprobada, sin OC del cliente todavía.
const [ot] = await consulta(
  `select o.id, o.numero, c.numero as cotizacion, c.monto_venta, (select razon_social from public.clientes where id = o.cliente_id) as cliente from public.ordenes_trabajo o
     join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
    where o.estado not in ('ANULADA', 'ENTREGADA', 'FACTURADA') and c.estado = 'APROBADA' and c.monto_venta is not null
      and not exists (select 1 from public.ot_adjuntos a where a.orden_id = o.id and a.tipo = 'OC_CLIENTE')
    order by o.numero limit 1`,
)
if (!ot) throw new Error('El banco no tiene una OT de cotización aprobada sin OC del cliente: rehazlo con preparar.sh.')
const montoEnPantalla = `S/ ${Number(ot.monto_venta).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date()).slice(0, 4)
const ocArchivo = join(CAPTURAS, 'OC-CLIENTE-PRUEBA.pdf')
writeFileSync(ocArchivo, pdfConTexto('ORDEN DE COMPRA DEL CLIENTE - PRUEBA DEL BANCO'))
console.log(`OT ${ot.numero}, cotización ${ot.cotizacion}, venta ${montoEnPantalla}`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }
const errores = []

async function entrar(correo, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima', acceptDownloads: true })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${correo}: ${m.text().slice(0, 300)}`)
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto }
}
const anchoDeMas = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Baja la OT con un clic real en «Descargar la OT». */
async function bajarOt(pagina, formato) {
  const [descarga] = await Promise.all([pagina.waitForEvent('download', { timeout: 90000 }), pagina.locator(`[data-bajar-ot="${formato}"]`).click()])
  const ruta = join(CAPTURAS, `ot-${Date.now()}-${descarga.suggestedFilename()}`)
  await descarga.saveAs(ruta)
  return { nombre: descarga.suggestedFilename(), ruta }
}
const textoDelPdf = (ruta) => execFileSync('pdftotext', ['-layout', ruta, '-']).toString()
// El título va en la cabecera de la hoja (header1.xml), lo demás en el cuerpo.
const textoDelWord = (ruta) => execFileSync('unzip', ['-p', ruta, 'word/header1.xml', 'word/document.xml']).toString().replace(/<[^>]+>/g, ' ')
const imagenesDelWord = (ruta) => execFileSync('unzip', ['-l', ruta]).toString().split('\n').filter((l) => /word\/media\//.test(l)).length
async function textoDelExcel(ruta) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.readFile(ruta)
  const hoja = libro.worksheets[0]
  const textos = []
  hoja.eachRow((fila) => fila.eachCell((c) => textos.push(String(c.value ?? ''))))
  return { texto: textos.join(' | '), imagenes: hoja.getImages().length }
}

/** El mismo archivo, pedido a la ruta con la sesión de la página (lo que haría alguien que copia la dirección). */
async function pedir(pagina, ruta) {
  return pagina.evaluate(async (r) => {
    const resp = await fetch(r, { credentials: 'same-origin' })
    return { estado: resp.status, tipo: resp.headers.get('content-type') ?? '', redirigida: resp.redirected }
  }, ruta)
}

/** Un archivo pedido con la sesión de la página, guardado en el disco. */
async function pedirArchivo(pagina, ruta, nombre) {
  const r = await pagina.evaluate(async (r) => {
    const resp = await fetch(r, { credentials: 'same-origin' })
    const bytes = new Uint8Array(await resp.arrayBuffer())
    let binario = ''
    for (const b of bytes) binario += String.fromCharCode(b)
    return { estado: resp.status, disposicion: resp.headers.get('content-disposition') ?? '', base64: btoa(binario) }
  }, ruta)
  const destino = join(CAPTURAS, nombre)
  writeFileSync(destino, Buffer.from(r.base64, 'base64'))
  return { ...r, ruta: destino }
}

/** Cliente, unidad y código de la OT en el reporte del año que baja esa cuenta. Tesorería no lee clientes ni unidades: «Reservado». */
async function columnasDelReporte(pagina, correo) {
  const f = await pedirArchivo(pagina, `/ordenes/reporte?formato=excel&periodo=anio&fecha=${anio}-06-01`, `reporte-${correo.split('.')[0]}.xlsx`)
  const l = new ExcelJS.Workbook()
  await l.xlsx.readFile(f.ruta)
  const h = l.worksheets[0]
  const cab = h.getRow(7).values.slice(1)
  let fila = null
  for (let n = 8; n <= h.rowCount; n++) if (String(h.getRow(n).getCell(1).value) === ot.numero) fila = h.getRow(n).values.slice(1)
  return ['Cliente', 'Unidad', 'Código interno'].map((t) => String(fila?.[cab.indexOf(t)] ?? ''))
}

async function bajarReporte(pagina, formato) {
  const reporte = pagina.locator('[data-reporte-por-periodo]')
  if (!(await reporte.evaluate((d) => d.open))) await reporte.locator('summary').click()
  await reporte.locator('select').selectOption('anio')
  const [descarga] = await Promise.all([
    pagina.waitForEvent('download', { timeout: 90000 }),
    reporte.locator(formato === 'excel' ? '[data-bajar-excel]' : '[data-bajar-pdf]').click(),
  ])
  const ruta = join(CAPTURAS, `reporte-ot-${Date.now()}-${descarga.suggestedFilename()}`)
  await descarga.saveAs(ruta)
  return { nombre: descarga.suggestedFilename(), ruta }
}

try {
  // 1. Administración en el monitor ----------------------------------------------
  {
    const { pagina } = await entrar('administracion.local@metalwork.test')
    await pagina.goto(`${BASE}/ordenes/${ot.id}`, { waitUntil: 'networkidle' })
    const monto = await pagina.locator('[data-monto-de-la-ot]').innerText().catch(() => '')
    comprobar(monto.includes(montoEnPantalla), `la cabecera dice la venta: «${monto}»`)
    comprobar((await pagina.locator('[data-oc-en-la-cabecera="falta"]').count()) === 1, 'sin OC, la cabecera ofrece «Subir OC»')
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-administracion-cabecera-1440.png'), fullPage: false })

    // Sube la OC en su tarjeta.
    const tarjeta = pagina.locator('[data-oc-del-cliente]')
    await tarjeta.scrollIntoViewIfNeeded()
    await tarjeta.locator('input[type="file"]').setInputFiles(ocArchivo)
    await pagina.waitForFunction(() => document.querySelector('[data-oc-del-cliente]')?.getAttribute('data-oc-del-cliente') === '1', null, { timeout: 30000 }).catch(() => {})
    const [fila] = await consulta(
      `select a.ruta_storage, a.nombre_archivo, u.correo, (select count(*) from storage.objects s where s.bucket_id = 'adjuntos-ot' and s.name = a.ruta_storage) as en_storage
         from public.ot_adjuntos a join public.usuarios u on u.id = a.subido_por
        where a.orden_id = $1 and a.tipo = 'OC_CLIENTE'`,
      [ot.id],
    )
    comprobar(fila?.correo === 'administracion.local@metalwork.test', 'la base guardó la OC con la cuenta de Administración')
    comprobar(Number(fila?.en_storage) === 1 && /^ot\/[0-9a-f-]+\/oc-cliente-[0-9a-f-]+\.pdf$/.test(fila?.ruta_storage ?? ''), `y su archivo está en Storage (${fila?.ruta_storage})`)
    await tarjeta.screenshot({ path: join(CAPTURAS, 'ot-oc-del-cliente-1440.png') })
    await pagina.reload({ waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-oc-en-la-cabecera="si"]').count()) === 1, 'la cabecera pasa a «Abrir OC»')

    // La OT en PDF, Word y Excel.
    const pdf = await bajarOt(pagina, 'pdf')
    comprobar(pdf.nombre === `MW-OT-${ot.numero}.pdf`, `el PDF se llama ${pdf.nombre}`)
    const tPdf = textoDelPdf(pdf.ruta)
    comprobar(tPdf.includes('ORDEN DE TRABAJO') && tPdf.includes(`N.º ${ot.numero}`), 'el PDF dice ORDEN DE TRABAJO y su número')
    comprobar(tPdf.includes('COMERCIAL') && tPdf.includes(montoEnPantalla.replace('S/ ', '')) && tPdf.includes('OC-CLIENTE-PRUEBA.pdf'), 'a Administración le trae lo comercial: la venta y la OC')
    execFileSync('pdftoppm', ['-r', '90', '-png', '-f', '1', '-l', '1', pdf.ruta, join(CAPTURAS, 'ot-pdf-hoja-1')])
    const word = await bajarOt(pagina, 'word')
    comprobar(word.nombre === `MW-OT-${ot.numero}.docx`, `el Word se llama ${word.nombre}`)
    const tWord = textoDelWord(word.ruta)
    comprobar(tWord.includes('ORDEN DE TRABAJO') && tWord.includes('Monto de la venta') && imagenesDelWord(word.ruta) >= 1, 'el Word lleva el logo, el título y la venta')
    const excel = await bajarOt(pagina, 'excel')
    comprobar(excel.nombre === `MW-OT-${ot.numero}.xlsx`, `el Excel se llama ${excel.nombre}`)
    const tExcel = await textoDelExcel(excel.ruta)
    comprobar(tExcel.texto.includes(`ORDEN DE TRABAJO N.º ${ot.numero}`) && tExcel.texto.includes('Monto de la venta') && tExcel.imagenes === 1, 'el Excel lleva el logo, el título y la venta')
    const aviso = await pagina.locator('[data-descargar-ot] [role="status"]').innerText()
    comprobar(aviso.includes('quedó en tus descargas'), `y lo dice: «${aviso}»`)

    // El visor.
    await pagina.goto(`${BASE}/ordenes/${ot.id}?vista=documentos`, { waitUntil: 'networkidle' })
    const tipos = await pagina.locator('[data-documento-del-visor]').evaluateAll((b) => b.map((x) => x.getAttribute('data-documento-del-visor')))
    comprobar(tipos[0] === 'ot' && tipos.includes('oc') && tipos.includes('cotizacion'), `«Documentos» trae la OT, la OC y la cotización (${tipos.join(', ')})`)
    await pagina.locator('[data-visor-de-documentos] canvas').waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
    comprobar(await pagina.locator('[data-visor-de-documentos] canvas').isVisible(), 'la vista previa dibuja la OT del sistema')
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-documentos-1440.png'), fullPage: false })
    const aparte = await pagina.locator('[data-abrir-aparte]').getAttribute('href')
    const abierta = await pedirArchivo(pagina, aparte ?? '', 'ot-abierta-aparte.pdf')
    comprobar(abierta.estado === 200 && abierta.disposicion.startsWith('inline') && textoDelPdf(abierta.ruta).includes(`N.º ${ot.numero}`), `«Abrir aparte» abre la OT en el navegador (${abierta.disposicion})`)
    const bajada = await pedirArchivo(pagina, `/ordenes/${ot.id}/documento?formato=excel&ver=1`, 'ot-excel-con-ver.xlsx')
    comprobar(bajada.disposicion.startsWith('attachment'), 'el Excel sigue bajando aunque pidan verlo')
    const grupos = await pagina.locator('[data-visor-de-documentos]').locator('..').innerText()
    comprobar(grupos.includes('OC del cliente'), 'la OC va en su grupo «OC del cliente»')
    await pagina.locator('[data-documento-del-visor="oc"]').click()
    comprobar((await pagina.locator('[data-documento-del-visor="oc"]').getAttribute('aria-pressed')) === 'true', 'tocar la OC la elige')
    await pagina.locator('[data-visor-de-documentos] canvas').waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
    const avisoVisor = await pagina.locator('[data-visor-de-documentos] [role="alert"]').count()
    comprobar((await pagina.locator('[data-visor-de-documentos] canvas').isVisible()) && avisoVisor === 0, 'y la vista previa dibuja la OC')
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-documentos-oc-1440.png'), fullPage: false })

    // El reporte del año.
    await pagina.goto(`${BASE}/ordenes`, { waitUntil: 'networkidle' })
    const esperadas = (
      await consulta(`select numero from public.ordenes_trabajo where estado <> 'ANULADA' and extract(year from fecha_registro) = $1 order by numero`, [Number(anio)])
    ).map((r) => r.numero)
    const rep = await bajarReporte(pagina, 'excel')
    comprobar(rep.nombre === `MW-OT-${anio}.xlsx`, `el reporte se llama ${rep.nombre}`)
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.readFile(rep.ruta)
    const hoja = libro.worksheets[0]
    const cabecera = hoja.getRow(7).values.slice(1)
    const filas = []
    for (let n = 8; n <= hoja.rowCount; n++) {
      const v = hoja.getRow(n).getCell(1).value
      if (!v) break
      filas.push(hoja.getRow(n).values.slice(1))
    }
    comprobar(hoja.getImages().length === 1 && String(hoja.getCell(4, 1).value).includes('REPORTE DE ÓRDENES DE TRABAJO'), 'el reporte lleva el logo y su título')
    comprobar(JSON.stringify(filas.map((f) => f[0]).sort()) === JSON.stringify(esperadas), `trae las ${esperadas.length} OT del año de la base (${filas.length})`)
    const iVenta = cabecera.indexOf('Venta de la cotización')
    comprobar(iVenta >= 0 && filas.some((f) => f[0] === ot.numero && Number(f[iVenta]) === Number(ot.monto_venta)), 'con la venta de la cotización de cada OT')
    // Con la prioridad y «Con atraso» de la lista.
    for (const [filtro, donde] of [
      ['prioridad=ALTA', "prioridad = 'ALTA'"],
      ['atrasadas=1', 'id in (select id from public.ot_resumen where dias_atraso > 0)'],
    ]) {
      const deLaBase = (
        await consulta(`select numero from public.ordenes_trabajo where estado <> 'ANULADA' and extract(year from fecha_registro) = $1 and ${donde} order by numero`, [Number(anio)])
      ).map((r) => r.numero)
      const f = await pedirArchivo(pagina, `/ordenes/reporte?formato=excel&periodo=anio&fecha=${anio}-06-01&${filtro}`, `reporte-${filtro.replace('=', '-')}.xlsx`)
      const l = new ExcelJS.Workbook()
      await l.xlsx.readFile(f.ruta)
      const h = l.worksheets[0]
      const nums = []
      for (let n = 8; n <= h.rowCount; n++) {
        const v = h.getRow(n).getCell(1).value
        if (!v || !/^\d/.test(String(v))) break
        nums.push(String(v))
      }
      comprobar(JSON.stringify(nums.sort()) === JSON.stringify(deLaBase), `con ${filtro} trae las ${deLaBase.length} de la base (${nums.length})`)
    }
    const repPdf = await bajarReporte(pagina, 'pdf')
    const tRep = textoDelPdf(repPdf.ruta)
    comprobar(tRep.includes('REPORTE DE ÓRDENES DE TRABAJO') && esperadas.every((n) => tRep.includes(n)), 'el reporte en PDF trae las mismas OT')
    comprobar(tRep.toUpperCase().includes('CÓDIGO INTERNO'), 'y el código interno va en su columna')
    execFileSync('pdftoppm', ['-r', '90', '-png', '-f', '1', '-l', '1', repPdf.ruta, join(CAPTURAS, 'reporte-ot-pdf-hoja-1')])
    await pagina.locator('[data-reporte-por-periodo]').scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, 'ordenes-reporte-1440.png'), fullPage: false })
    await pagina.context().close()
  }

  // 1b. Administración en el teléfono: nada se sale de costado.
  {
    const { pagina } = await entrar('administracion.local@metalwork.test', CELULAR)
    await pagina.goto(`${BASE}/ordenes/${ot.id}`, { waitUntil: 'networkidle' })
    comprobar((await anchoDeMas(pagina)) <= 0, 'en 390 la OT no se sale de costado')
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-administracion-390.png'), fullPage: false })
    await pagina.locator('[data-descargar-ot]').scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-descargar-390.png'), fullPage: false })
    await pagina.locator('[data-oc-del-cliente]').scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-oc-del-cliente-390.png'), fullPage: false })
    await pagina.goto(`${BASE}/ordenes/${ot.id}?vista=documentos`, { waitUntil: 'networkidle' })
    comprobar((await anchoDeMas(pagina)) <= 0, 'en 390 «Documentos» no se sale de costado')
    await pagina.locator('[data-visor-de-documentos] canvas').waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-documentos-390.png'), fullPage: true })
    await pagina.evaluate(() => window.scrollTo(0, 0))
    await pagina.locator('[data-documento-del-visor="oc"]').click()
    await pagina.waitForTimeout(900)
    // Bajo la barra de arriba y la fila de pestañas (unos 120 px), en la mitad de arriba.
    const arriba = await pagina.locator('[data-vista-previa]').evaluate((s) => s.getBoundingClientRect().top)
    comprobar(arriba >= 110 && arriba < 422, `en el teléfono, elegir la OC trae su vista previa a la vista (arriba en ${Math.round(arriba)} px)`)
    await pagina.goto(`${BASE}/ordenes`, { waitUntil: 'networkidle' })
    comprobar((await anchoDeMas(pagina)) <= 0, 'en 390 la lista de OT no se sale de costado')
    await pagina.locator('[data-reporte-por-periodo] summary').click()
    await pagina.locator('[data-reporte-por-periodo]').scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, 'ordenes-reporte-390.png'), fullPage: false })
    await pagina.context().close()
  }

  // 2. Contabilidad y Gerencia ven lo comercial ----------------------------------
  for (const correo of ['contabilidad.local@metalwork.test', 'gerencia.local@metalwork.test', 'tesoreria.local@metalwork.test']) {
    const { pagina } = await entrar(correo)
    await pagina.goto(`${BASE}/ordenes/${ot.id}`, { waitUntil: 'networkidle' })
    const monto = await pagina.locator('[data-monto-de-la-ot]').innerText().catch(() => '')
    comprobar(monto.includes(montoEnPantalla), `${correo}: ve la venta`)
    comprobar((await pagina.locator('[data-oc-en-la-cabecera="si"]').count()) === 1, `${correo}: ve la OC en la cabecera`)
    comprobar((await pagina.locator('[data-oc-del-cliente] input[type="file"]').count()) === 0, `${correo}: no sube OC (es de Administración)`)
    await pagina.goto(`${BASE}/ordenes/${ot.id}?vista=documentos`, { waitUntil: 'networkidle' })
    const tipos = await pagina.locator('[data-documento-del-visor]').evaluateAll((b) => b.map((x) => x.getAttribute('data-documento-del-visor')))
    comprobar(tipos.includes('oc') && tipos.includes('cotizacion'), `${correo}: «Documentos» trae la OC y la cotización`)
    if (correo.startsWith('contabilidad')) {
      // Contabilidad lee los clientes desde la 20261211100000 (decisión del 2026-12-11).
      await pagina.goto(`${BASE}/ordenes/${ot.id}`, { waitUntil: 'networkidle' })
      const cabecera = await pagina.locator('main').innerText()
      comprobar(cabecera.includes(String(ot.cliente).toUpperCase()), `${correo}: la cabecera de la OT dice el cliente`)
    }
    const [cli, uni, cod] = await columnasDelReporte(pagina, correo)
    comprobar(
      correo.startsWith('tesoreria') ? cli === 'Reservado' && uni === 'Reservado' && /_/.test(cod) : cli === String(ot.cliente).toUpperCase() && uni !== 'Reservado' && uni !== '' && /_/.test(cod),
      `${correo}: el reporte dice cliente «${cli}», unidad «${uni}» y código «${cod}»`,
    )
    await pagina.context().close()
  }

  // 3. La planta no ve lo comercial ----------------------------------------------
  {
    const { pagina } = await entrar('sup.prd.local@metalwork.test', CELULAR)
    await pagina.goto(`${BASE}/ordenes/${ot.id}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('h1').count()) === 1 && pagina.url().includes(ot.id), 'Supervisión de Producción abre la OT')
    const cuerpo = await pagina.locator('main').innerText()
    comprobar((await pagina.locator('[data-monto-de-la-ot]').count()) === 0 && !cuerpo.includes(montoEnPantalla), 'no ve la venta')
    comprobar((await pagina.locator('[data-oc-en-la-cabecera], [data-oc-del-cliente]').count()) === 0, 'ni la OC del cliente')
    comprobar((await anchoDeMas(pagina)) <= 0, 'en 390 su OT no se sale de costado')
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-supervision-390.png'), fullPage: false })
    const pdf = await bajarOt(pagina, 'pdf')
    const t = textoDelPdf(pdf.ruta)
    comprobar(t.includes(`N.º ${ot.numero}`) && !t.includes('COMERCIAL') && !t.includes(montoEnPantalla.replace('S/ ', '')), 'la OT que baja no trae lo comercial')
    const excel = await pedir(pagina, `/ordenes/${ot.id}/documento?formato=excel`)
    comprobar(excel.estado === 200, 'el Excel de la OT sale')
    await pagina.goto(`${BASE}/ordenes/${ot.id}?vista=documentos`, { waitUntil: 'networkidle' })
    comprobar(!pagina.url().includes('vista=documentos'), 'Supervisión no tiene «Documentos» (consulta resumen, expediente y planos)')
    const reporte = await pedir(pagina, `/ordenes/reporte?formato=excel&periodo=anio&fecha=${anio}-06-01`)
    if (reporte.estado === 200 && reporte.tipo.includes('spreadsheet')) {
      const r = await pagina.evaluate(async (u) => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())), `/ordenes/reporte?formato=excel&periodo=anio&fecha=${anio}-06-01`)
      const ruta = join(CAPTURAS, 'reporte-ot-supervision.xlsx')
      writeFileSync(ruta, Buffer.from(r))
      const { texto } = await textoDelExcel(ruta)
      comprobar(!texto.includes('Venta de la cotización'), 'su reporte de OT no trae la venta')
    } else {
      comprobar(true, `su reporte de OT no sale (${reporte.estado})`)
    }
    await pagina.context().close()
  }
  {
    const { pagina } = await entrar('diseno.local@metalwork.test')
    await pagina.goto(`${BASE}/ordenes/${ot.id}?vista=documentos`, { waitUntil: 'networkidle' })
    const tipos = await pagina.locator('[data-documento-del-visor]').evaluateAll((b) => b.map((x) => x.getAttribute('data-documento-del-visor')))
    comprobar(tipos.length > 0 && !tipos.includes('oc') && !tipos.includes('cotizacion'), `Diseño: «Documentos» sin la OC ni la cotización (${tipos.join(', ')})`)
    comprobar((await pagina.locator('[data-monto-de-la-ot]').count()) === 0, 'Diseño no ve la venta')
    await pagina.screenshot({ path: join(CAPTURAS, 'ot-documentos-diseno-1440.png'), fullPage: false })
    await pagina.context().close()
  }
} finally {
  // Deja el banco como estaba: la OC de prueba se va.
  await consulta(`set session_replication_role = replica`)
  await consulta(`delete from storage.objects where bucket_id = 'adjuntos-ot' and name in (select ruta_storage from public.ot_adjuntos where orden_id = $1 and tipo = 'OC_CLIENTE')`, [ot.id])
  await consulta(`delete from public.ot_adjuntos where orden_id = $1 and tipo = 'OC_CLIENTE'`, [ot.id])
  await consulta(`set session_replication_role = origin`)
  await navegador.close()
  await base.end()
}

if (errores.length) {
  console.log('\nErrores de consola:')
  for (const e of errores) console.log(`  ${e}`)
}
comprobar(errores.length === 0, 'sin errores de consola')
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo bien')
process.exit(fallas.length ? 1 : 0)
