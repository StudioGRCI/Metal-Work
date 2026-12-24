/**
 * Lo que comparten los `capturar.mjs` de cada video: entrar al banco local con
 * la cuenta de prueba del puesto y tomar cada pantalla con el lugar exacto de
 * lo que se va a resaltar.
 *
 * Las capturas salen SIEMPRE del banco de pruebas (`herramientas/banco/`), con
 * las cuentas `*.local@metalwork.test` y los datos de demostración: nunca de
 * metalworkperu.app. Por eso `BASE` solo acepta una dirección local.
 *
 *   import { abrir } from '../../scripts/captura.mjs'
 *   const { pagina, tomar, cerrar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
 *   await tomar('02-unidad', { nuevo: pagina.getByRole('button', { name: 'Nuevo RQ para SR-101' }) })
 *
 * Cada `tomar` guarda `capturas/<formato>/<nombre>.png` y anota en
 * `capturas/<formato>/capturas.json` el tamaño de la pantalla y el recuadro de
 * cada resalte, en píxeles de CSS. La plantilla hace el zoom y dibuja el
 * recuadro con esos números: no se mide nada a ojo.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

import { chromium } from 'playwright-core'

const AQUI = dirname(fileURLToPath(import.meta.url))
export const FORMATOS = JSON.parse(readFileSync(join(AQUI, '..', 'src', 'plantilla', 'formatos.json'), 'utf8'))

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error(`BASE=${BASE} no es el banco local. Los videos se capturan solo en el banco de pruebas, nunca en producción.`)
  process.exit(2)
}
// La misma puerta para la base: los guiones que la preparan leen `PGHOST` y `BANCO_BASE` del entorno.
if (!/^(\/.*|localhost|127\.0\.0\.1)$/.test(process.env.PGHOST ?? '/tmp') || !/^\w+$/.test(process.env.BANCO_BASE ?? 'mw_demo')) {
  console.error('PGHOST o BANCO_BASE no son los del banco local. Aquí no se toca la base de producción.')
  process.exit(2)
}
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE: la clave local con que se preparó el banco (herramientas/banco/preparar.sh).')
  process.exit(2)
}

const ES_LOCAL = (u) => ['localhost', '127.0.0.1'].includes(u.hostname) || ['data:', 'blob:', 'about:'].includes(u.protocol)
const cortados = new Set()

/** El formato que se pidió por la línea de órdenes: `horizontal` o `vertical`. */
export function formatoPedido() {
  const formato = process.argv[2]
  if (!FORMATOS[formato]) {
    console.error(`Di el formato: ${Object.keys(FORMATOS).join(' o ')}.`)
    process.exit(2)
  }
  return formato
}

let navegador
let conBarras = false
/**
 * Sin ventana, Chromium esconde las barras de desplazamiento. El video que enseña a usar una
 * las pide con `barras` en su `abrir`: vale para todo lo que ese `capturar.mjs` abra después.
 * Se piden en lo primero que abre el navegador: después ya no se pueden poner, y se avisa.
 */
async function elNavegador({ barras = false } = {}) {
  if (navegador && barras && !conBarras) {
    throw new Error('`barras` va en lo primero que abre el navegador (el primer `entrar` o `abrir`): ya está abierto sin ellas.')
  }
  conBarras ||= !navegador && barras
  navegador ??= await chromium.launch({
    executablePath: NAVEGADOR,
    args: ['--no-sandbox', '--lang=es-PE'],
    ignoreDefaultArgs: barras ? ['--hide-scrollbars'] : [],
    env: { ...process.env, LANG: 'es_PE.UTF-8', LANGUAGE: 'es_PE:es' },
  })
  return navegador
}

/**
 * La pantalla de un teléfono Android, para la tarea que solo existe en el
 * teléfono (activar los avisos en el celular) dentro de un video horizontal:
 * `abrir({ telefono: true })`. La captura es la del teléfono, puesta en un
 * marco de teléfono al centro de un lienzo del tamaño del formato.
 */
const TELEFONO = { ancho: 390, alto: 844, densidad: 3 }
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

/**
 * Entra con la cuenta de prueba de un puesto, sin tomar nada: para lo que otro puesto hace fuera de cámara.
 *
 * `telefono`: con la pantalla de un teléfono Android aunque el formato sea horizontal.
 * `alPreparar(contexto)`: lo que el video pone en el navegador antes de abrir la página (un permiso, un script).
 */
export async function entrar(cuenta, formato = 'horizontal', { barras = false, telefono = false, alPreparar = null } = {}) {
  const f = telefono ? { ...TELEFONO, telefono: true } : FORMATOS[formato].captura
  const contexto = await (await elNavegador({ barras })).newContext({
    viewport: { width: f.ancho, height: f.alto },
    deviceScaleFactor: f.densidad,
    isMobile: f.telefono,
    hasTouch: f.telefono,
    ...(telefono ? { userAgent: ANDROID } : {}),
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  })
  if (alPreparar) await alPreparar(contexto)
  // La segunda cerradura: aunque `BASE` sea local, nada que el navegador pida sale de esta máquina.
  await contexto.route('**/*', (ruta) => {
    const destino = new URL(ruta.request().url())
    if (ES_LOCAL(destino)) return ruta.continue()
    if (!cortados.has(destino.host)) console.warn(`  cortado: el navegador quiso ir a ${destino.host}; las capturas no salen del banco local.`)
    cortados.add(destino.host)
    return ruta.abort()
  })
  const pagina = await contexto.newPage()
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${cuenta}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }),
    pagina.click('button[type="submit"]'),
  ])
  await pagina.waitForLoadState('networkidle')
  return { pagina, contexto, ir: (ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' }) }
}

/**
 * Un PDF de una página con estas líneas de texto, para la tarea que pide subir
 * un documento. Es un documento inventado: lo que diga se escribe en el
 * `capturar.mjs` del video, nunca se copia de uno real.
 */
export function pdfConTexto(lineas) {
  const texto = lineas.map((l, i) => `BT /F1 11 Tf 50 ${780 - i * 18} Td (${l.replace(/[()\\]/g, '')}) Tj ET`).join('\n')
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(texto, 'latin1')} >>\nstream\n${texto}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]
  let pdf = '%PDF-1.4\n'
  const posiciones = []
  objetos.forEach((o, i) => {
    posiciones.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  pdf += posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

/**
 * Una foto de prueba de un camión, dibujada aquí con rectángulos: para subir en
 * el ingreso y la salida de un vehículo sin tocar una foto real (ni una placa).
 * Devuelve un PNG de 640x400 listo para `setInputFiles`.
 */
export function fotoDePrueba() {
  const ancho = 640
  const alto = 400
  const px = Buffer.alloc(ancho * alto * 3)
  const caja = (x, y, w, h, [r, g, b]) => {
    for (let j = Math.max(0, y); j < Math.min(alto, y + h); j++)
      for (let i = Math.max(0, x); i < Math.min(ancho, x + w); i++) px.set([r, g, b], (j * ancho + i) * 3)
  }
  caja(0, 0, ancho, 250, [196, 220, 238]) // cielo
  caja(0, 250, ancho, 150, [120, 124, 128]) // patio
  caja(60, 120, 330, 150, [214, 218, 222]) // carrocería
  caja(60, 120, 330, 12, [27, 79, 158]) // franja azul
  caja(400, 160, 130, 110, [27, 79, 158]) // cabina
  caja(430, 175, 70, 45, [170, 205, 232]) // ventana
  caja(40, 270, 510, 22, [60, 62, 66]) // chasis
  for (const x of [100, 220, 340, 450]) {
    caja(x, 280, 62, 62, [28, 28, 30])
    caja(x + 20, 300, 22, 22, [150, 150, 154])
  }
  const filas = Buffer.alloc((ancho * 3 + 1) * alto)
  for (let j = 0; j < alto; j++) px.copy(filas, j * (ancho * 3 + 1) + 1, j * ancho * 3, (j + 1) * ancho * 3)
  const trozo = (tipo, datos) => {
    const cabeza = Buffer.alloc(8)
    cabeza.writeUInt32BE(datos.length, 0)
    cabeza.write(tipo, 4, 'latin1')
    const cola = Buffer.alloc(4)
    cola.writeUInt32BE(crc32(Buffer.concat([cabeza.subarray(4), datos])), 0)
    return Buffer.concat([cabeza, datos, cola])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(ancho, 0)
  ihdr.writeUInt32BE(alto, 4)
  ihdr.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', ihdr),
    trozo('IDAT', deflateSync(filas)),
    trozo('IEND', Buffer.alloc(0)),
  ])
}

/**
 * Entra con la cuenta del puesto del video y devuelve `tomar` para sus capturas.
 *
 * `montosInventados`: los montos que este video inventó y escribió él mismo en
 * el banco (una cotización de prueba no se entiende sin su total), cada uno
 * con su moneda: `[{ moneda: 'USD', valor: 135000 }]`. La revisión automática
 * deja pasar esos y ninguno más, admite pocos y falla si alguno no sale en el
 * video. El `capturar.mjs` escribe sus textos con las mismas constantes que
 * declara. Un RUC, un DNI, un teléfono o una clave no se pueden declarar: no
 * salen en pantalla.
 *
 * `tapar`: `(pagina) => locator` de lo que la pantalla trae y el video no puede
 * mostrar —el RUC del cliente de demostración en la tarjeta de Facturación—.
 * Sale borroso en todas las capturas, sin mover nada de su lugar.
 *
 * `barras`: las capturas salen con las barras de desplazamiento a la vista, para
 * el video que enseña a usar una (la de la lista de materiales).
 *
 * `cambiarA(cuenta)`: en un recorrido que muestra a otro puesto (Administración
 * abre la OT del reclamo que registró Ventas), entra con la cuenta de prueba de
 * ese puesto y desde ahí `tomar` captura su pantalla. Devuelve `{ pagina, ir }`
 * de la sesión nueva; `origen.json` anota todas las cuentas con que se tomó.
 */
export async function abrir({ video, formato, cuenta, montosInventados = [], tapar = null, barras = false, telefono = false, alPreparar = null }) {
  const carpeta = join(dirname(fileURLToPath(video)), 'capturas', formato)
  mkdirSync(carpeta, { recursive: true })
  // Las capturas de una corrida anterior no se quedan: una con otro nombre saldría en la revisión sin su huella.
  for (const vieja of readdirSync(carpeta)) if (vieja.endsWith('.png')) rmSync(join(carpeta, vieja))
  // `f` es la pantalla donde se toma; `lienzo`, lo que recibe la plantilla. Son la misma salvo con `telefono`.
  const lienzo = FORMATOS[formato].captura
  const f = telefono ? TELEFONO : lienzo
  const enMarco = telefono ? await marcoDeTelefono(lienzo) : null
  const sesion = await entrar(cuenta, formato, { barras, telefono, alPreparar })
  // De dónde salieron: la revisión automática no deja pasar capturas que no sean del banco local.
  const cuentas = [`${cuenta}.local@metalwork.test`]
  const anotarOrigen = () =>
    writeFileSync(join(carpeta, 'origen.json'), `${JSON.stringify({ base: BASE, cuenta: cuentas[0], cuentas, tomadas: new Date().toISOString(), montosInventados }, null, 2)}\n`)
  anotarOrigen()
  let { pagina } = sesion
  const tomadas = {}

  async function cambiarA(otra) {
    const nueva = await entrar(otra, formato, { barras, telefono, alPreparar })
    pagina = nueva.pagina
    if (!cuentas.includes(`${otra}.local@metalwork.test`)) cuentas.push(`${otra}.local@metalwork.test`)
    anotarOrigen()
    return nueva
  }

  /**
   * Toma la pantalla como está. `resaltes` es `{ nombre: locator }`: lo que la
   * plantilla puede encuadrar y enmarcar. El primero se trae a la vista antes
   * de tomar —o `arriba`, si se da, se sube hasta debajo de la barra—; un
   * resalte que no se ve entero en la captura es un error, no un recuadro vacío.
   */
  async function tomar(nombre, resaltes = {}, { arriba } = {}) {
    const primero = Object.values(resaltes).map((lugar) => lugar.cenido ?? lugar)[0]
    if (arriba) {
      // Debajo de la barra (76 px); al pie de la página, hasta donde llega: restar
      // la barra después de tocar fondo dejaba fuera lo de abajo.
      await arriba.evaluate((el) => {
        const tope = document.documentElement.scrollHeight - window.innerHeight
        window.scrollTo(0, Math.max(0, Math.min(tope, el.getBoundingClientRect().top + window.scrollY - 76)))
      })
    } else if (primero) await primero.scrollIntoViewIfNeeded()
    // Lo que la pantalla trae y un video no muestra (el RUC del cliente de demostración) sale borroso, como se tapa en cualquier video.
    if (tapar) {
      await tapar(pagina).evaluateAll((lugares) => {
        for (const el of lugares) el.style.filter = 'blur(7px)'
      })
    }
    // El cursor de texto parpadea: sin él, dos corridas dan la misma imagen.
    await pagina.addStyleTag({ content: '*{caret-color:transparent!important}nextjs-portal{display:none!important}' }).catch(() => {})
    await pagina.waitForTimeout(350)
    const cajas = {}
    for (const [clave, lugar] of Object.entries(resaltes)) {
      const caja = lugar.cenido ? await cajaDelTexto(lugar.cenido.first(), lugar.margenVertical) : await lugar.first().boundingBox()
      if (!caja || caja.y < 0 || caja.y + caja.height > f.alto || caja.x < 0 || caja.x + caja.width > f.ancho) {
        throw new Error(`«${nombre}»: el resalte «${clave}» no se ve entero en la pantalla.`)
      }
      cajas[clave] = { x: Math.round(caja.x), y: Math.round(caja.y), ancho: Math.round(caja.width), alto: Math.round(caja.height) }
    }
    if (!ES_LOCAL(new URL(pagina.url()))) throw new Error(`«${nombre}»: la página está en ${pagina.url()}, fuera del banco local. No se toma.`)
    let imagen = await pagina.screenshot(enMarco ? {} : { path: join(carpeta, `${nombre}.png`) })
    if (enMarco) {
      imagen = await enMarco.poner(imagen, join(carpeta, `${nombre}.png`))
      for (const caja of Object.values(cajas)) Object.assign(caja, enMarco.llevar(caja))
    }
    // La huella de la imagen: la revisión automática comprueba que el video se armó con esta y no con otra.
    tomadas[nombre] = { archivo: `${nombre}.png`, ancho: lienzo.ancho, alto: lienzo.alto, resaltes: cajas, sha256: createHash('sha256').update(imagen).digest('hex') }
    writeFileSync(join(carpeta, 'capturas.json'), `${JSON.stringify(tomadas, null, 2)}\n`)
    console.log(`  ${formato} · ${nombre}${Object.keys(cajas).length ? ` (${Object.keys(cajas).join(', ')})` : ''}`)
  }

  return { ...sesion, tomar, cambiarA }
}

/**
 * El marco de teléfono para `abrir({ telefono: true })`: pone la pantalla del
 * teléfono, tal cual, al centro de un lienzo del tamaño del formato, y lleva
 * cada recuadro a su lugar en el lienzo. Se arma en una página sin red, con la
 * imagen recién tomada: no se dibuja nada encima de lo que muestra el sistema.
 */
async function marcoDeTelefono(lienzo) {
  const borde = 12
  const aire = 24
  const escala = (lienzo.alto - aire * 2 - borde * 2) / TELEFONO.alto
  const ancho = Math.round(TELEFONO.ancho * escala)
  const alto = Math.round(TELEFONO.alto * escala)
  const x0 = Math.round((lienzo.ancho - ancho) / 2)
  const y0 = aire + borde
  const contexto = await (await elNavegador()).newContext({
    viewport: { width: lienzo.ancho, height: lienzo.alto },
    deviceScaleFactor: TELEFONO.densidad,
  })
  await contexto.route('**/*', (ruta) => (ES_LOCAL(new URL(ruta.request().url())) ? ruta.continue() : ruta.abort()))
  const pagina = await contexto.newPage()
  return {
    async poner(png, archivo) {
      await pagina.setContent(`<!doctype html><html><body style="margin:0;width:${lienzo.ancho}px;height:${lienzo.alto}px;background:#e9eef5;overflow:hidden">
        <div style="position:absolute;left:${x0 - borde}px;top:${y0 - borde}px;width:${ancho + borde * 2}px;height:${alto + borde * 2}px;border-radius:44px;background:#14181d;box-shadow:0 24px 60px -24px rgba(19,70,127,.45)"></div>
        <img src="data:image/png;base64,${png.toString('base64')}" style="position:absolute;left:${x0}px;top:${y0}px;width:${ancho}px;height:${alto}px;border-radius:32px" />
        </body></html>`)
      await pagina.locator('img').evaluate((img) => img.decode())
      return pagina.screenshot({ path: archivo })
    },
    llevar: (caja) => ({
      x: Math.round(x0 + caja.x * escala),
      y: Math.round(y0 + caja.y * escala),
      ancho: Math.round(caja.ancho * escala),
      alto: Math.round(caja.alto * escala),
    }),
  }
}

/**
 * Para resaltar solo lo escrito de un renglón que ocupa todo el ancho: con el
 * renglón entero, la cámara no se acerca y la letra queda chica.
 *
 *   await tomar('08-tarjeta', { unidades: cenido(tarjeta.getByText('3 unidades').locator('xpath=..')) })
 *
 * En una lista de renglones apretados, el margen de 6 px de arriba y abajo
 * hace que el recuadro cruce el renglón vecino y lo parezca tachado: ahí va
 * `cenido(lugar, { margenVertical: 2 })`.
 */
export const cenido = (lugar, { margenVertical } = {}) => ({ cenido: lugar, margenVertical })

async function cajaDelTexto(lugar, margenVertical = 6) {
  return lugar.evaluate((el, margenVertical) => {
    const cajas = []
    const camina = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let nodo = camina.nextNode(); nodo; nodo = camina.nextNode()) {
      if (!nodo.textContent.trim()) continue
      const rango = document.createRange()
      rango.selectNodeContents(nodo)
      cajas.push(...rango.getClientRects())
    }
    for (const dibujo of el.querySelectorAll('svg, img')) cajas.push(dibujo.getBoundingClientRect())
    const visibles = cajas.filter((c) => c.width > 0 && c.height > 0)
    if (!visibles.length) return null
    const margen = 6
    const x = Math.min(...visibles.map((c) => c.left)) - margen
    const y = Math.min(...visibles.map((c) => c.top)) - margenVertical
    return { x, y, width: Math.max(...visibles.map((c) => c.right)) + margen - x, height: Math.max(...visibles.map((c) => c.bottom)) + margenVertical - y }
  }, margenVertical)
}

/** Un importe escrito («S/ 1,180.00», «US$ 500.00») o un decimal suelto («3.738»), como los lee la revisión. */
export const IMPORTES = String.raw`(?:S\/|US\$)\s?-?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\.\d{2,3}\b`
/** Lo que nunca sale: números de 8 cifras o más (RUC, cuenta, operación), el número de una guía y un código interno, que la revisión lee como importe. */
export const NUMEROS_LARGOS = String.raw`\b\d{7,}\b|\bT\d{3}-\d{4,}|\b[A-Z]{3}_[A-Z]{2}_[A-Z0-9]{2}_\d+_\d+\/\d+`

/**
 * Para las pantallas llenas de importes (Tesorería, Adquisiciones): un `tomar`
 * que tapa solo el trozo de texto que calza con `patron`, no el renglón entero.
 * `dejar` son los importes que el video sí muestra —los mismos que declara en
 * `montosInventados`—. El `abrir` del video tiene que tapar `[data-tapar]`.
 *
 *   const { pagina, tomar: tomarEntera } = await abrir({ …, tapar: (p) => p.locator('[data-tapar]') })
 *   const tomar = tapando(pagina, tomarEntera, { dejar: [418.9] })
 *
 * Envuelve cada trozo antes de la captura y lo desenvuelve después: React
 * sigue encontrando sus nodos de texto donde los dejó cuando la pantalla cambia.
 */
export function tapando(pagina, tomar, { patron = `${IMPORTES}|${NUMEROS_LARGOS}`, dejar = [], raiz = 'main, [role="dialog"]' } = {}) {
  return async (...argumentos) => {
    await pagina.evaluate(
      ({ patron, dejar, raiz }) => {
        const expresion = new RegExp(patron, 'g')
        const valor = (texto) => Number(texto.replace(/[^\d.-]/g, ''))
        const seQueda = (texto) => /^(S\/|US\$)|^[\d,]+\.\d{2,3}$/.test(texto) && dejar.includes(valor(texto))
        const puestos = []
        for (const lugar of document.querySelectorAll(raiz)) {
          const camina = document.createTreeWalker(lugar, NodeFilter.SHOW_TEXT)
          const nodos = []
          while (camina.nextNode()) {
            const n = camina.currentNode
            if (!n.parentElement.closest('[data-tapar], script, style, option') && n.nodeValue.search(expresion) >= 0) nodos.push(n)
          }
          for (const n of nodos) {
            // Para devolverlo como estaba: el nodo que React conoce, su texto y hasta dónde llegaba.
            const puesto = { nodo: n, texto: n.nodeValue, siguiente: n.nextSibling }
            // De atrás hacia adelante, para que los lugares de los primeros no se muevan.
            for (const m of [...n.nodeValue.matchAll(expresion)].reverse()) {
              if (seQueda(m[0])) continue
              const trozo = document.createRange()
              trozo.setStart(n, m.index)
              trozo.setEnd(n, m.index + m[0].length)
              const envoltura = document.createElement('span')
              envoltura.setAttribute('data-tapar', 'trozo')
              trozo.surroundContents(envoltura)
              if (!puestos.includes(puesto)) puestos.push(puesto)
            }
          }
        }
        window.__tapados = puestos
      },
      { patron, dejar, raiz },
    )
    try {
      return await tomar(...argumentos)
    } finally {
      await pagina.evaluate(() => {
        // Cada nodo vuelve a tener su texto entero, y lo que se le puso al lado se va.
        for (const { nodo, texto, siguiente } of window.__tapados ?? []) {
          if (!nodo.isConnected) continue
          while (nodo.nextSibling && nodo.nextSibling !== siguiente) nodo.nextSibling.remove()
          nodo.nodeValue = texto
        }
        window.__tapados = []
      })
    }
  }
}

/**
 * Una sentencia en la base del banco, fuera de cámara, para dejarla como la
 * tarea la encuentra un día cualquiera: la demostración carga el tipo de cambio
 * de hoy, y la tarea es registrarlo. No es para sembrar lo que un puesto puede
 * hacer en su pantalla (eso se hace con su sesión, con `entrar`). Usa las
 * mismas variables que `herramientas/banco/preparar.sh`.
 */
export function enLaBaseDelBanco(sentencia) {
  return execFileSync('psql', ['-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', process.env.BANCO_BASE ?? 'mw_demo', '-c', sentencia], {
    env: { ...process.env, PGHOST: process.env.PGHOST ?? '/tmp', PGPORT: process.env.PGPORT ?? '5433', PGUSER: process.env.PGUSER ?? 'postgres' },
    encoding: 'utf8',
  }).trim()
}

/**
 * La hora de la base del banco, para la tarea que depende del reloj: la portería
 * marca el ingreso a las 07:52 y la salida a las 18:03 en una misma corrida,
 * a cualquier hora del día. `hora` es «HH:MM» de hoy en Lima; sin ella, el
 * reloj vuelve a la hora real. Si se pasa la `pagina`, el navegador queda en
 * esa misma hora, para lo que la pantalla calcula con su reloj.
 *
 * Mueve solo el reloj de Postgres del banco, que tiene que haberse levantado
 * con `libfaketime` leyendo el archivo de `BANCO_RELOJ` (el README dice cómo).
 * La aplicación sigue con la hora real, así que la fecha no se cambia: solo la
 * hora de hoy.
 */
export async function relojDelBanco(hora = null, pagina = null) {
  const archivo = process.env.BANCO_RELOJ
  if (!archivo) throw new Error('Falta BANCO_RELOJ: el archivo del que lee la hora el Postgres del banco (README, «El reloj del banco»).')
  if (!hora) {
    writeFileSync(archivo, '+0\n')
    return null
  }
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
  const momento = new Date(`${hoy}T${hora}:00-05:00`)
  if (Number.isNaN(momento.getTime())) throw new Error(`«${hora}» no es una hora: se escribe HH:MM.`)
  const segundos = Math.round((momento.getTime() - Date.now()) / 1000)
  writeFileSync(archivo, `${segundos < 0 ? '' : '+'}${segundos}\n`)
  if (pagina) await pagina.clock.setFixedTime(momento)
  return momento
}

export async function cerrar() {
  await navegador?.close()
  navegador = undefined
  conBarras = false
}
