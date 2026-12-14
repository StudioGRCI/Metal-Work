/**
 * Un PDF que el sistema baja (un reporte, la OT descargada), puesto en un visor sencillo para
 * capturarlo: Chromium sin ventana no muestra un PDF. La hoja se pasa a imagen con `pdftoppm` y los
 * recuadros salen de dónde está cada renglón en el PDF (`pdftotext -bbox-layout`), no se miden a ojo.
 * Es lo mismo que hace a mano `videos/como-descargar-la-oc-por-aprobar/capturar.mjs`, en una pieza
 * que comparten los videos de las entregas de Administración.
 *
 *   const descarga = await bajar(pagina, boton)              // clic real en el botón de descarga
 *   const { linea, zona, nombre } = await mostrarPdf(pagina, descarga, { dejar: [46800] })
 *   await tomar('07-pdf', { titulo: linea('REPORTE DE COTIZACIONES') }, { arriba: pagina.locator('main img') })
 *
 * Lo que no es de la tarea sale borroso: cada palabra con seis cifras seguidas o más (RUC, DNI,
 * cuentas), un correo, un importe con dos decimales que no esté en `dejar`, y los
 * renglones enteros que calcen con `renglonTapado` (una dirección, un teléfono). `tapar` agrega otra
 * expresión por palabra. Necesita `pdftoppm` y `pdftotext` (poppler-utils).
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ARRIBA = 72
const DIRECCION = /Carretera|La Libertad|Trujillo|\(\d+\)|\d{3} \d{3} \d{3}|Telf|Tel[eé]fono|www\.|@/

/** Toca `boton` y espera la descarga: devuelve `{ nombre, datos }`. */
export async function bajar(pagina, boton) {
  const [descarga] = await Promise.all([pagina.waitForEvent('download', { timeout: 90000 }), boton.click()])
  const ruta = await descarga.path()
  return { nombre: descarga.suggestedFilename(), datos: readFileSync(ruta) }
}

/** Pasa un .xlsx o .docx a PDF con LibreOffice (calculando sus fórmulas), para mostrarlo en el visor. */
export function aPdf({ nombre, datos }) {
  const carpeta = mkdtempSync(join(tmpdir(), 'a-pdf-'))
  try {
    writeFileSync(join(carpeta, nombre), datos)
    execFileSync('soffice', ['--headless', '--calc', '--convert-to', 'pdf', '--outdir', carpeta, join(carpeta, nombre)], { stdio: 'ignore', timeout: 120000 })
    return { nombre, datos: readFileSync(join(carpeta, nombre.replace(/\.[^.]+$/, '.pdf'))) }
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
}

/**
 * Pone la hoja `hoja` del PDF en la página, con el nombre del archivo arriba como un visor.
 * `ancho`: el ancho de la hoja en la pantalla (1000 para una vertical, 1300 para una apaisada).
 */
export async function mostrarPdf(pagina, { nombre, datos }, { hoja = 1, ancho = 1000, dejar = [], tapar = null, renglonTapado = DIRECCION } = {}) {
  const carpeta = mkdtempSync(join(tmpdir(), 'visor-pdf-'))
  let imagen
  let cajas
  try {
    writeFileSync(join(carpeta, 'doc.pdf'), datos)
    execFileSync('pdftoppm', ['-png', '-singlefile', '-f', String(hoja), '-l', String(hoja), '-scale-to-x', String(ancho * 2), '-scale-to-y', '-1', join(carpeta, 'doc.pdf'), join(carpeta, 'hoja')])
    imagen = readFileSync(join(carpeta, 'hoja.png')).toString('base64')
    cajas = execFileSync('pdftotext', ['-bbox-layout', '-f', String(hoja), '-l', String(hoja), join(carpeta, 'doc.pdf'), '-']).toString()
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
  const importe = (t) => /^-?\d[\d,]*\.\d{2,3}$/.test(t)
  const valor = (t) => Number(t.replace(/,/g, ''))
  const palabraTapada = (t) => {
    if (/@/.test(t)) return true
    if (importe(t)) return !dejar.includes(valor(t))
    // Seis cifras seguidas o más, aunque las corte un punto o una coma (RUC, DNI, cuentas).
    if (/\d{6,}/.test(t.replace(/[.,]/g, ''))) return true
    return tapar ? tapar.test(t) : false
  }

  const k = ancho / Number(/<page width="([\d.]+)"/.exec(cajas)[1])
  const caja = (a) => {
    const n = (c) => Number(new RegExp(`${c}="([\\d.]+)"`).exec(a)[1]) * k
    return { x: n('xMin'), y: n('yMin') + ARRIBA, ancho: n('xMax') - n('xMin'), alto: n('yMax') - n('yMin') }
  }
  const estilo = (c, holgura = 0) => `left:${c.x - holgura}px;top:${c.y - holgura}px;width:${c.ancho + 2 * holgura}px;height:${c.alto + 2 * holgura}px`
  const atributo = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  const lugares = []
  const renglones = []
  for (const [, abre, dentro] of cajas.matchAll(/<line ([^>]*)>([\s\S]*?)<\/line>/g)) {
    const palabras = [...dentro.matchAll(/<word ([^>]*)>([^<]*)<\/word>/g)].map(([, a, t]) => ({ caja: caja(a), texto: t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') }))
    const texto = palabras.map((p) => p.texto).join(' ')
    const c = caja(abre)
    renglones.push({ texto, caja: c })
    lugares.push(`<div class="r" data-linea="${atributo(texto)}" style="${estilo(c, 3)}"></div>`)
    if (renglonTapado && renglonTapado.test(texto)) lugares.push(`<div class="b" style="${estilo(c, 3)}"></div>`)
    else for (const p of palabras) if (palabraTapada(p.texto)) lugares.push(`<div class="b" style="${estilo(p.caja, 3)}"></div>`)
  }
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${atributo(nombre)}</title><style>
    *{box-sizing:border-box;margin:0}
    body{background:#525659;font:14px/1.2 system-ui,sans-serif;min-height:100vh}
    .barra{position:fixed;inset:0 0 auto 0;height:56px;background:#323639;color:#f1f1f1;display:flex;align-items:center;padding:0 24px;z-index:3;box-shadow:0 1px 4px rgba(0,0,0,.4)}
    .barra span{font-size:15px;letter-spacing:.01em}
    main{position:relative;width:${ancho}px;margin:0 auto;padding:${ARRIBA}px 0 40px}
    main img{display:block;width:${ancho}px;box-shadow:0 2px 10px rgba(0,0,0,.45)}
    .r,.z{position:absolute;pointer-events:none}
    .b{position:absolute;background:repeating-linear-gradient(90deg,#d5dce6 0 6px,#cbd3de 6px 12px);border-radius:3px}
  </style></head><body>
    <div class="barra"><span data-archivo>${atributo(nombre)}</span></div>
    <main><img alt="" src="data:image/png;base64,${imagen}">${lugares.join('')}</main>
  </body></html>`
  await pagina.setContent(html, { waitUntil: 'load' })
  /** Una zona que junta los renglones que cumplen `cuales` (un bloque de la hoja). */
  async function zona(nombreZona, cuales) {
    const cs = renglones.filter((r) => cuales(r.texto)).map((r) => r.caja)
    if (!cs.length) throw new Error(`El PDF no tiene renglones para la zona «${nombreZona}».`)
    const x = Math.min(...cs.map((c) => c.x))
    const y = Math.min(...cs.map((c) => c.y))
    const c = { x, y, ancho: Math.max(...cs.map((c) => c.x + c.ancho)) - x, alto: Math.max(...cs.map((c) => c.y + c.alto)) - y }
    await pagina.locator('main').evaluate((m, h) => m.insertAdjacentHTML('beforeend', h), `<div class="z" data-zona="${nombreZona}" style="${estilo(c, 6)}"></div>`)
    return pagina.locator(`[data-zona="${nombreZona}"]`)
  }
  return {
    renglones: renglones.map((r) => r.texto),
    linea: (inicio) => pagina.locator(`[data-linea^="${atributo(inicio)}"]`).first(),
    zona,
    nombre: pagina.locator('[data-archivo]'),
    hoja: pagina.locator('main img'),
  }
}

/**
 * El pliegue «Reporte en Excel o PDF» (`ReportePorPeriodo`), que comparten las listas desde la
 * entrega 1 de Administración: `abrir()` lo despliega y `periodo` elige año, mes, semana o día.
 */
export function reportePorPeriodo(pagina) {
  const caja = pagina.locator('[data-reporte-por-periodo]').first()
  return {
    caja,
    titulo: caja.locator('summary'),
    async abrir() {
      if (!(await caja.evaluate((d) => d.open))) await caja.locator('summary').click()
      await caja.locator('[data-bajar-pdf]').waitFor()
    },
    periodo: caja.locator('select').first(),
    elegido: caja.locator('[data-periodo-elegido]'),
    excel: caja.locator('[data-bajar-excel]'),
    pdf: caja.locator('[data-bajar-pdf]'),
    word: caja.locator('[data-bajar-word]'),
  }
}
