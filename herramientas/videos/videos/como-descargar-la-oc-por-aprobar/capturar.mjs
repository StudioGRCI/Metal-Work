/**
 * Las capturas de «Cómo descargar la OC por aprobar», con la cuenta de prueba
 * de Logística (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-descargar-la-oc-por-aprobar/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración trae la OC-5599-MW (guantes
 * de soldador, compra directa para PLANTA) esperando a Gerencia. Desde el PR 358
 * esa OC ya se descarga, con la marca POR APROBAR; desde el 364 la aprobada
 * firma «APROBADO POR: GERENCIA».
 *
 * Logística ve la OC en «Órdenes de compra» y baja su PDF. Fuera de cámara,
 * Gerencia la aprueba con su sesión (`aprobar_compra`) y Logística vuelve a
 * bajarla: sale limpia. Deja la OC aprobada en el banco: rehacerlo antes de
 * otra corrida (y antes de «Cómo aprobar una compra», que aprueba la misma).
 *
 * El PDF es el que arma el sistema, tal cual: Chromium sin ventana no muestra
 * un PDF, así que la página se pasa a imagen con `pdftoppm` (poppler) y se pone
 * en un visor sencillo. Los recuadros salen de dónde está cada renglón en el
 * PDF (`pdftotext -bbox-layout`), no se miden a ojo. El RUC, la dirección, los
 * teléfonos, los correos, la cuenta y los importes del papel salen borrosos:
 * son datos de la empresa y de la plantilla, no parte de la tarea.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OC = 'OC-5599-MW'

const { pagina, contexto, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  // En la lista, los importes y los números largos de las órdenes salen borrosos. Se buscan en cada
  // captura (no se envuelven antes): la lista recién abierta se vuelve a pintar y soltaba lo envuelto.
  tapar: (p) => p.locator('main :not(:has(*))').filter({ hasText: /S\/\s*-?\d|\b\d{7,}\b/ }),
})
const tomar = tomarEntera
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. La lista de órdenes de compra, con la que espera a Gerencia.
await ir('/compras/ordenes')
const titulo = pagina.locator('main h1')
const fila = pagina.locator('main tr', { hasText: OC }).first()
await fila.waitFor()
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Órdenes de compra' }), titulo }, { arriba: titulo })

const pdf = fila.getByRole('link', { name: `Descargar el PDF de la ${OC}` })
await tomar('02-espera', { orden: cenido(fila.getByText(OC).first()), estado: fila.getByText('Espera a Gerencia', { exact: true }).locator('visible=true').first(), pdf }, { arriba: fila })

/** Baja el PDF con la sesión de Logística y lo pone en el visor. Devuelve los lugares de cada renglón. */
async function mostrarElPdf() {
  const respuesta = await contexto.request.get(new URL(await pdf.getAttribute('href'), pagina.url()).toString())
  if (!respuesta.ok()) throw new Error(`El PDF de la ${OC} respondió ${respuesta.status()}: ${await respuesta.text()}`)
  const archivo = /filename="([^"]+)"/.exec(respuesta.headers()['content-disposition'] ?? '')?.[1] ?? `${OC}.pdf`
  const carpeta = mkdtempSync(join(tmpdir(), 'oc-pdf-'))
  try {
    writeFileSync(join(carpeta, 'oc.pdf'), await respuesta.body())
    // 1000 px de ancho en la página y el doble de puntos, como cada captura.
    execFileSync('pdftoppm', ['-png', '-singlefile', '-f', '1', '-l', '1', '-scale-to-x', '2000', '-scale-to-y', '-1', join(carpeta, 'oc.pdf'), join(carpeta, 'hoja')])
    const imagen = execFileSync('base64', ['-w0', join(carpeta, 'hoja.png')]).toString()
    const cajas = execFileSync('pdftotext', ['-bbox-layout', '-f', '1', '-l', '1', join(carpeta, 'oc.pdf'), '-']).toString()
    await pagina.setContent(visor(archivo, imagen, cajas), { waitUntil: 'load' })
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
}

const ANCHO = 1000
const ARRIBA = 72
/** Lo que no es de la tarea: RUC y cuentas (seis cifras o más), correos, importes. */
const PALABRA_TAPADA = /\d{6,}|@|^\d[\d,]*\.\d{2}$|^S\/$/
/** El renglón entero: la dirección de la empresa y los teléfonos. */
const RENGLON_TAPADO = /Carretera|La Libertad|\(\d+\)|\d{3} \d{3} \d{3}/

function visor(archivo, imagen, cajas) {
  const pagina = /<page width="([\d.]+)"/.exec(cajas)
  const k = ANCHO / Number(pagina[1])
  const caja = (a) => {
    const n = (c) => Number(new RegExp(`${c}="([\\d.]+)"`).exec(a)[1]) * k
    return { x: n('xMin'), y: n('yMin') + ARRIBA, ancho: n('xMax') - n('xMin'), alto: n('yMax') - n('yMin') }
  }
  const estilo = (c, holgura = 0) => `left:${c.x - holgura}px;top:${c.y - holgura}px;width:${c.ancho + 2 * holgura}px;height:${c.alto + 2 * holgura}px`
  const atributo = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  const renglones = []
  const lugares = []
  for (const [, abre, dentro] of cajas.matchAll(/<line ([^>]*)>([\s\S]*?)<\/line>/g)) {
    const palabras = [...dentro.matchAll(/<word ([^>]*)>([^<]*)<\/word>/g)].map(([, a, t]) => ({ caja: caja(a), texto: t.replace(/&amp;/g, '&') }))
    const texto = palabras.map((p) => p.texto).join(' ')
    const c = caja(abre)
    renglones.push({ texto, caja: c })
    lugares.push(`<div class="r" data-linea="${atributo(texto)}" style="${estilo(c, 3)}"></div>`)
    if (RENGLON_TAPADO.test(texto)) lugares.push(`<div class="b" style="${estilo(c, 3)}"></div>`)
    else for (const p of palabras) if (PALABRA_TAPADA.test(p.texto)) lugares.push(`<div class="b" style="${estilo(p.caja, 3)}"></div>`)
  }
  /** Una zona que junta varios renglones (la franja «COMPRA PARA», la firma, la marca de agua). */
  const zona = (nombre, cuales) => {
    const cs = renglones.filter((r) => cuales(r.texto)).map((r) => r.caja)
    if (!cs.length) return ''
    const x = Math.min(...cs.map((c) => c.x))
    const y = Math.min(...cs.map((c) => c.y))
    const c = { x, y, ancho: Math.max(...cs.map((c) => c.x + c.ancho)) - x, alto: Math.max(...cs.map((c) => c.y + c.alto)) - y }
    return `<div class="r" data-zona="${nombre}" style="${estilo(c, 6)}"></div>`
  }
  lugares.push(zona('compra-para', (t) => /^COMPRA PARA:$|^PRODUCCIÓN$|^OFICINA|^Compra (para|de) /.test(t)))
  lugares.push(zona('firma', (t) => /^APROBADO POR:$|^PENDIENTE DE GERENCIA$|^GERENCIA\b/.test(t)))
  lugares.push(zona('marca', (t) => /^[PORAB]$/.test(t)))
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${archivo}</title><style>
    *{box-sizing:border-box;margin:0}
    body{background:#525659;font:14px/1.2 system-ui,sans-serif;min-height:100vh}
    .barra{position:fixed;inset:0 0 auto 0;height:56px;background:#323639;color:#f1f1f1;display:flex;align-items:center;padding:0 24px;z-index:3;box-shadow:0 1px 4px rgba(0,0,0,.4)}
    .barra span{font-size:15px;letter-spacing:.01em}
    main{position:relative;width:${ANCHO}px;margin:0 auto;padding:${ARRIBA}px 0 40px}
    main img{display:block;width:${ANCHO}px;box-shadow:0 2px 10px rgba(0,0,0,.45)}
    .r{position:absolute;pointer-events:none}
    .b{position:absolute;backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);background:rgba(255,255,255,.25);border-radius:3px}
  </style></head><body>
    <div class="barra"><span data-archivo>${archivo}</span></div>
    <main><img alt="" src="data:image/png;base64,${imagen}">${lugares.join('')}</main>
  </body></html>`
}

const linea = (inicio) => pagina.locator(`[data-linea^="${inicio}"]`).first()
const zona = (nombre) => pagina.locator(`[data-zona="${nombre}"]`)
const nombre = pagina.locator('[data-archivo]')

// 2. El PDF de la OC por aprobar: la marca arriba, en el nombre y en cada hoja.
await mostrarElPdf()
await tomarEntera('03-marca', { aviso: linea('POR APROBAR: GERENCIA'), nombre }, { arriba: pagina.locator('main img') })
await tomarEntera('04-para', { para: zona('compra-para'), marca: zona('marca') }, { arriba: linea('COMPRA PARA') })
await tomarEntera('05-firma', { firma: zona('firma'), pie: linea(`${OC} · POR APROBAR`) }, { arriba: linea('OBSERVACIONES') })

// 3. Fuera de cámara, Gerencia la aprueba con su sesión, como desde su pantalla.
const base = new pg.Client({ host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 5433), user: process.env.PGUSER ?? 'postgres', database: process.env.BANCO_BASE ?? 'mw_demo' })
await base.connect()
try {
  await base.query('begin')
  const { rows: [g] } = await base.query(`select id::text from public.usuarios where correo = 'gerencia.local@metalwork.test'`)
  const { rows: [oc] } = await base.query('select id::text from public.ordenes_compra_materiales where numero = $1', [OC])
  if (!g || !oc) throw new Error(`Falta la cuenta de Gerencia o la ${OC}: corre antes preparar.sh.`)
  await base.query(
    `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
            set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
    [g.id],
  )
  await base.query('set local role authenticated')
  await base.query('select public.aprobar_compra($1)', [oc.id])
  await base.query('commit')
} catch (e) {
  await base.query('rollback').catch(() => {})
  throw e
} finally {
  await base.end()
}

// 4. Aprobada, la misma OC sale limpia y firmada por Gerencia.
await ir('/compras/ordenes')
await fila.waitFor()
await mostrarElPdf()
if (await linea('POR APROBAR').count()) throw new Error(`La ${OC} aprobada todavía sale con la marca POR APROBAR.`)
await tomarEntera('06-limpia', { nombre, para: zona('compra-para') }, { arriba: pagina.locator('main img') })
await tomarEntera('07-aprobada', { firma: zona('firma') }, { arriba: linea('OBSERVACIONES') })

await cerrar()
console.log(`Capturas de ${formato} listas. ${OC}: por aprobar y aprobada por Gerencia.`)
