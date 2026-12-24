/**
 * El diseño de cada código interno (migración 20261231100000), en una imagen o en
 * el PDF del plano, con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. El Tramitador entra a «Diseños por código» desde su menú: una tarjeta por
 *      código que da la base. En uno sin diseño elige un PNG sin fondo y toca
 *      tres veces «Guardar el diseño»: queda uno, a su nombre, en JPEG y con el
 *      fondo blanco (sin él, las líneas negras salían sobre negro).
 *      El cuadro baja una copia achicada, que el navegador guarda; la grande,
 *      la entera.
 *   2. Lo cambia por un plano en PDF: se ve su primera hoja y se guarda completo;
 *      el anterior queda en el registro y en Storage. Otra pestaña abierta de
 *      antes no lo pisa: dice que el diseño cambió. Al tocar «Cambiar», «Quitar»
 *      o «No», el cursor queda dentro de la ventana.
 *   3. Elegir una imagen o un PDF y «Cancelar» no deja nada en Storage; un PDF
 *      dañado y un archivo de otro tipo no entran, y dejan elegir otro. «Quitar el
 *      diseño» deja el código sin él y los dos en el registro; si se pierde la
 *      respuesta, la ventana lo dice. Si por la señal no baja lo que abre el PDF,
 *      lo dice y el mismo archivo entra con «Reintentar».
 *   4. «Sin diseño (N)» y «Con diseño (N)» cuentan lo que dice la base, y busca
 *      por la placa y por el cliente.
 *   5. Desde la documentación de una unidad también se pone.
 *   6. Gerencia (lista y ficha del código), Administración (documentación),
 *      Diseño (Planos y su ficha), Almacén y Supervisión (seguimiento) y
 *      Contabilidad (documentación) lo ven cargado, sin «Cambiar» ni «Quitar». El
 *      PDF completo lo abren todos ellos menos la Supervisión de un área, que no
 *      ve el enlace ni lo consigue por su dirección.
 *   7. Portería y Gerencia no entran a «Diseños por código», y a Portería el
 *      enlace de la imagen no se la da, tampoco en el navegador donde la abrió
 *      Gerencia.
 *   8. Capturas en 390 y 1440; en 390 nada se sale de costado.
 *
 * Deja en el banco dos códigos con su diseño y los anteriores en el registro: un
 * diseño no se borra. Solo en la base del banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * DIBUJOS (carpeta con furgon.png, plataforma.png y volquete.png, PNG sin fondo).
 * El plano en PDF se arma aquí, con esos dibujos.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'
import { ESCANEADO_EN_BLANCO_Y_NEGRO, ESCANEADO_EN_JPEG_2000, HOJA_EN_BLANCO } from './planos-escaneados.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const DIBUJOS = process.env.DIBUJOS ?? '/tmp/banco/dibujos'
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

// Dos unidades con placa y cliente cuyo código todavía no tiene diseño.
const unidades = await consulta(
  `select u.id, public.normalizar_codigo_interno(u.codigo_interno) as codigo, u.placa, c.razon_social as cliente
     from public.unidades u join public.clientes c on c.id = u.cliente_id
    where u.activo and u.codigo_interno is not null and u.placa is not null
      and not exists (select 1 from public.codigo_imagenes i where i.codigo_interno = public.normalizar_codigo_interno(u.codigo_interno) and i.quitada_en is null)
    order by u.creado_en desc, u.codigo_interno limit 2`,
)
if (unidades.length < 2) throw new Error('El banco no tiene dos unidades con código y sin diseño: rehazlo con preparar.sh.')
const [una, otra] = unidades
const [tramitador] = await consulta(`select id from public.usuarios where correo = 'tramitador.local@metalwork.test'`)
const [{ todos }] = await consulta(`select count(*)::int as todos from public.codigos_que_llevan_imagen()`)
console.log(`Códigos: ${una.codigo} y ${otra.codigo}, de ${todos}`)

// Solo las de esta corrida: las de otra siguen en el registro.
const [{ ahora }] = await consulta(`select now() as ahora`)
const imagenesDe = (codigo) =>
  consulta(
    `select ruta, mime_type, pdf_ruta, pdf_bytes, subida_por, quitada_en, quitada_por from public.codigo_imagenes
      where codigo_interno = $1 and subida_en >= $2 order by subida_en, creado_en`,
    [codigo, ahora],
  )
const vigenteDe = async (codigo) => (await imagenesDe(codigo)).filter((i) => i.quitada_en === null)
const enStorage = async (ruta) => (await consulta(`select count(*)::int n from storage.objects where bucket_id = 'imagenes-codigo' and name = $1`, [ruta]))[0].n
const sueltas = async () =>
  (
    await consulta(
      `select count(*)::int n from storage.objects o where o.bucket_id = 'imagenes-codigo'
          and not exists (select 1 from public.codigo_imagenes i where o.name in (i.ruta, i.pdf_ruta))`,
    )
  )[0].n

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(cuenta, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${cuenta}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${cuenta}`)
  return { pagina, contexto, errores }
}
const ir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
const capturar = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, nombre) })
const tarjeta = (pagina, codigo) => pagina.locator(`li[data-codigo="${codigo}"]`)
const cuadro = (pagina, codigo) => tarjeta(pagina, codigo).locator('[data-imagen-codigo]')
const ventana = (pagina, codigo) => pagina.getByRole('dialog', { name: codigo })
const cargada = async (loc) => {
  await loc.scrollIntoViewIfNeeded()
  for (let i = 0; i < 40; i++) {
    if (await loc.evaluate((img) => img.complete && img.naturalWidth > 0)) return true
    await new Promise((r) => setTimeout(r, 100))
  }
  return false
}
const ancho = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth)

/** El plano general que entregaría Diseño: hoja A2, con su marco, su rótulo y una segunda hoja. */
async function plano(dibujo, rotulo) {
  const pagina = await navegador.newPage()
  const img = `data:image/png;base64,${readFileSync(join(DIBUJOS, dibujo)).toString('base64')}`
  await pagina.setContent(`<style>
      @page { size: 594mm 420mm; margin: 0 } body { margin: 0; font: 7mm sans-serif }
      section { position: relative; box-sizing: border-box; width: 594mm; height: 419mm; padding: 12mm; break-after: page }
      div { box-sizing: border-box; height: 100%; border: 1mm solid #000; display: grid; place-items: center }
      img { width: 440mm } p { position: absolute; right: 12mm; bottom: 12mm; margin: 0; padding: 5mm; border: 1mm solid #000 }
    </style>
    <section><div><img src="${img}"></div><p>PLANO GENERAL · ${rotulo} · 1 de 2</p></section>
    <section><div>DETALLES</div><p>${rotulo} · 2 de 2</p></section>`)
  const buffer = await pagina.pdf({ width: '594mm', height: '420mm', printBackground: true })
  await pagina.close()
  return { name: `PL 001 ${rotulo}.pdf`, mimeType: 'application/pdf', buffer }
}

const campo = (pagina, codigo) => ventana(pagina, codigo).locator('input[type="file"]:not([capture])')
async function elegir(pagina, codigo, archivo) {
  await campo(pagina, codigo).focus()
  await campo(pagina, codigo).setInputFiles(typeof archivo === 'string' ? join(DIBUJOS, archivo) : archivo)
  const guardar = ventana(pagina, codigo).getByRole('button', { name: 'Guardar el diseño' })
  await guardar.waitFor({ timeout: 30000 })
  for (let i = 0; i < 150 && (await guardar.isDisabled()); i++) await pagina.waitForTimeout(100)
  return guardar
}
const seCierra = (pagina, codigo) => ventana(pagina, codigo).waitFor({ state: 'detached', timeout: 20000 })

/** Los colores de la esquina de la imagen, leídos de sus bytes. */
async function esquina(pagina, src) {
  const r = await fetch(src)
  const datos = `data:${r.headers.get('content-type')};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`
  return pagina.evaluate(async (d) => {
    const img = new Image()
    img.src = d
    await img.decode()
    const lienzo = document.createElement('canvas')
    lienzo.width = img.naturalWidth
    lienzo.height = img.naturalHeight
    const c = lienzo.getContext('2d')
    c.drawImage(img, 0, 0)
    return { color: [...c.getImageData(4, 4, 1, 1).data].slice(0, 3), lado: Math.max(img.naturalWidth, img.naturalHeight) }
  }, datos)
}

/** Qué parte de la imagen a la vista es oscura. */
const tinta = (img) =>
  img.evaluate(async (i) => {
    await i.decode()
    const lienzo = document.createElement('canvas')
    lienzo.width = i.naturalWidth
    lienzo.height = i.naturalHeight
    const c = lienzo.getContext('2d')
    c.drawImage(i, 0, 0)
    const { data } = c.getImageData(0, 0, lienzo.width, lienzo.height)
    let oscuros = 0
    for (let p = 0; p < data.length; p += 4) if (data[p] < 128) oscuros++
    return oscuros / (data.length / 4)
  })

const suelto = await sueltas()
/** El enlace de la copia chica de la imagen, para pedirlo con otra cuenta. */
let enlaceDeUna = ''
/** El enlace de su PDF completo. */
let pdfDeUna = ''

// ============================================ 1 a 5. El Tramitador
{
  const { pagina, contexto, errores } = await entrar('tramitador')
  await ir(pagina, '/tramites')
  await pagina.getByRole('link', { name: 'Diseños por código' }).first().click()
  await pagina.getByRole('heading', { level: 1, name: 'Diseños por código' }).waitFor({ timeout: 20000 })
  await pagina.locator('li[data-codigo]').first().waitFor()
  comprobar((await pagina.locator('li[data-codigo]').count()) === Math.min(todos, 24), `entra desde su menú y ve una tarjeta por código (${todos})`)
  comprobar((await cuadro(pagina, una.codigo).getAttribute('aria-label')) === `Poner el diseño de ${una.codigo}`, 'el cuadro sin diseño dice qué hace')

  // Otra pestaña, abierta de antes: más abajo se comprueba que no pisa nada.
  const vieja = esperarReactAlNavegar(await contexto.newPage())
  await ir(vieja, '/tramites/disenos')

  await cuadro(pagina, una.codigo).click()
  await ventana(pagina, una.codigo).waitFor()
  const guardar = await elegir(pagina, una.codigo, 'furgon.png')
  comprobar(await ventana(pagina, una.codigo).getByText('o un PDF de hasta 20 MB').isVisible(), 'la ventana dice que entra una imagen o un PDF, y hasta cuánto')
  await capturar(pagina, 'poner-1440.png')
  await guardar.evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  await seCierra(pagina, una.codigo)
  const img = tarjeta(pagina, una.codigo).locator('[data-imagen-codigo="con"] img')
  await img.waitFor({ timeout: 15000 })
  let filas = await imagenesDe(una.codigo)
  comprobar(filas.length === 1 && filas[0].quitada_en === null && filas[0].subida_por === tramitador.id && filas[0].ruta.startsWith(`${tramitador.id}/`),
    `tres toques dejan una sola, vigente y a nombre del Tramitador (${filas.length})`)
  comprobar((await enStorage(filas[0].ruta)) === 1 && filas[0].mime_type === 'image/jpeg' && filas[0].pdf_ruta === null, 'el archivo está en Storage, en JPEG')
  comprobar(await cargada(img), 'la tarjeta la muestra')
  enlaceDeUna = await img.getAttribute('src')
  const chica = await pagina.request.get(`${BASE}${enlaceDeUna}`)
  const medidas = await img.evaluate((i) => Math.max(i.naturalWidth, i.naturalHeight))
  comprobar(
    chica.headers()['content-type'] === 'image/webp' && chica.headers()['cache-control'] === 'private, max-age=2592000, immutable' && medidas === 800,
    `el cuadro baja una copia de ${medidas} px y ${Math.round((await chica.body()).length / 1024)} KB, que el navegador guarda`,
  )
  comprobar((await pagina.locator('[data-dicho-de-imagen]').innerText()).includes(`Diseño guardado. ${una.codigo}`), 'el lector oye «Diseño guardado.»')

  // La pestaña vieja cree que no tiene diseño.
  await cuadro(vieja, una.codigo).click()
  await ventana(vieja, una.codigo).waitFor()
  await (await elegir(vieja, una.codigo, 'volquete.png')).click()
  const alerta = ventana(vieja, una.codigo).getByRole('alert').filter({ hasText: 'cambió' })
  await alerta.waitFor({ timeout: 15000 })
  comprobar((await alerta.innerText()).includes(`Mientras tanto el diseño de «${una.codigo}» cambió`), 'una pestaña de antes no lo pisa: dice que cambió')
  comprobar((await vigenteDe(una.codigo))[0]?.ruta === filas[0].ruta, 'y la vigente sigue siendo la misma')
  await ventana(vieja, una.codigo).getByRole('button', { name: 'Cancelar' }).click()
  await seCierra(vieja, una.codigo)
  await vieja.close()

  // Lo cambia por el plano en PDF.
  await cuadro(pagina, una.codigo).click()
  await ventana(pagina, una.codigo).waitFor()
  comprobar(await cargada(ventana(pagina, una.codigo).locator('[data-foto-grande]')), 'la abre en grande')
  comprobar((await ventana(pagina, una.codigo).getByRole('link', { name: 'Abrir en su tamaño' }).count()) === 1, 'con su enlace para verla en su tamaño')
  const grande = ventana(pagina, una.codigo).locator('[data-foto-grande]')
  const { color, lado } = await esquina(pagina, await grande.getAttribute('src'))
  comprobar(color.every((c) => c > 245), `el PNG sin fondo quedó con fondo blanco (${color.join(', ')})`)
  comprobar(lado === 2000, `y se guarda a 2000 px para leer sus cotas (${lado})`)
  await capturar(pagina, 'ver-1440.png')
  // El cursor no cae a la página al tocar un botón que desaparece.
  const cursor = () => ventana(pagina, una.codigo).evaluate((d) => (d.contains(document.activeElement) ? document.activeElement.textContent.trim().slice(0, 60) : 'fuera'))
  await ventana(pagina, una.codigo).locator('[data-quitar-foto]').click()
  comprobar((await cursor()).startsWith('¿Quitar el diseño?'), `al tocar «Quitar», el cursor va a la pregunta («${await cursor()}»)`)
  await ventana(pagina, una.codigo).getByRole('button', { name: 'No', exact: true }).click()
  comprobar((await cursor()) === 'Cambiar el diseño', `con «No», vuelve a «Cambiar el diseño» («${await cursor()}»)`)
  await ventana(pagina, una.codigo).locator('[data-cambiar-foto]').click()
  comprobar((await cursor()).startsWith('El diseño nuevo'), `al tocar «Cambiar», va a donde se elige («${await cursor()}»)`)
  const volquete = await plano('volquete.png', 'VOLQUETE DE PRUEBA')
  const guardarPdf = await elegir(pagina, una.codigo, volquete)
  comprobar(await cargada(ventana(pagina, una.codigo).getByAltText(volquete.name)), 'del PDF se ve la primera hoja antes de guardarlo')
  comprobar(/^PL 001 VOLQUETE DE PRUEBA\.pdf · \d+ KB$/.test(await ventana(pagina, una.codigo).locator('[data-archivo-elegido]').innerText()), 'y debajo, qué archivo es y cuánto pesa')
  comprobar((await ventana(pagina, una.codigo).locator('[data-estado-de-la-subida]').innerText()) === 'Diseño listo para guardar.', 'el lector oye que ya se puede guardar')
  comprobar((await cursor()).startsWith('El diseño nuevo'), `al elegir, el cursor sigue en la ventana («${await cursor()}»)`)
  await capturar(pagina, 'pdf-1440.png')
  await guardarPdf.evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  await seCierra(pagina, una.codigo)
  filas = await imagenesDe(una.codigo)
  comprobar(filas.length === 2 && filas[1].mime_type === 'image/jpeg' && filas[1].pdf_ruta?.startsWith(`${tramitador.id}/`) && filas[1].pdf_bytes === volquete.buffer.length
    && (await enStorage(filas[1].ruta)) === 1 && (await enStorage(filas[1].pdf_ruta)) === 1, 'el plano queda con la imagen de su primera hoja y el PDF completo')
  comprobar((await tarjeta(pagina, una.codigo).innerText()).includes('Plano en PDF, puesto el'), 'y la tarjeta dice que es un plano en PDF')
  comprobar(filas.length === 2 && filas[0].quitada_en !== null && filas[0].quitada_por === tramitador.id && filas[1].quitada_en === null && (await enStorage(filas[0].ruta)) === 1,
    'al cambiarla, la nueva queda vigente y la anterior en el registro y en Storage')

  // El PDF completo se abre desde la ventana, y es el mismo archivo.
  await cuadro(pagina, una.codigo).click()
  const abrirPdf = ventana(pagina, una.codigo).getByRole('link', { name: 'Abrir el PDF completo' })
  await abrirPdf.waitFor({ timeout: 15000 })
  const hoja = await esquina(pagina, await ventana(pagina, una.codigo).locator('[data-foto-grande]').getAttribute('src'))
  comprobar(hoja.lado === 2000 && hoja.color.every((c) => c > 245), `la primera hoja se dibuja a 2000 px y sobre blanco (${hoja.lado}, ${hoja.color.join(', ')})`)
  const elPdf = await pagina.request.get(`${BASE}${await abrirPdf.getAttribute('href')}`)
  comprobar(elPdf.status() === 200 && Buffer.compare(await elPdf.body(), volquete.buffer) === 0, `«Abrir el PDF completo» da el mismo archivo (${elPdf.status()})`)
  await capturar(pagina, 'ver-pdf-1440.png')
  await pagina.keyboard.press('Escape')
  await seCierra(pagina, una.codigo)

  // Lo que no entra: lo dice y deja elegir otro en su lugar. Elegir y cancelar, con imagen y con PDF.
  await cuadro(pagina, otra.codigo).click()
  await ventana(pagina, otra.codigo).waitFor()
  await campo(pagina, otra.codigo).setInputFiles({ name: 'medidas.txt', mimeType: 'text/plain', buffer: Buffer.from('largo 12 m') })
  comprobar(await ventana(pagina, otra.codigo).getByText('ni un PDF: elige otro archivo').isVisible(), 'un archivo que no es imagen ni PDF no entra, y lo dice')
  await campo(pagina, otra.codigo).setInputFiles({ name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('esto no es un PDF') })
  await ventana(pagina, otra.codigo).getByText('no es un PDF de verdad').waitFor({ timeout: 15000 })
  await campo(pagina, otra.codigo).setInputFiles({ name: 'plano.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 cortado') })
  await ventana(pagina, otra.codigo).getByText('No se pudo abrir este PDF').waitFor({ timeout: 15000 })
  comprobar((await ventana(pagina, otra.codigo).locator('ul li').count()) === 1, 'ni uno que no es un PDF por dentro, ni uno dañado, y cada uno deja su lugar al siguiente')
  await campo(pagina, otra.codigo).setInputFiles(HOJA_EN_BLANCO)
  await ventana(pagina, otra.codigo).getByText('sale en blanco').waitFor({ timeout: 15000 })
  comprobar((await sueltas()) === suelto, 'un PDF con la primera hoja en blanco tampoco entra, y lo dice')
  comprobar(await ventana(pagina, otra.codigo).getByRole('button', { name: 'Guardar el diseño' }).isDisabled(), 'y con uno que no entró no se guarda')
  for (const [escaneado, comoEs] of [[ESCANEADO_EN_BLANCO_Y_NEGRO, 'en blanco y negro'], [ESCANEADO_EN_JPEG_2000, 'en JPEG 2000']]) {
    await elegir(pagina, otra.codigo, escaneado)
    const oscuro = await tinta(ventana(pagina, otra.codigo).getByAltText(escaneado.name))
    comprobar(oscuro > 0.02 && oscuro < 0.2, `el plano escaneado ${comoEs} se ve con su dibujo (${(oscuro * 100).toFixed(1)} % de tinta)`)
    await ventana(pagina, otra.codigo).getByRole('button', { name: `Quitar ${escaneado.name}` }).click()
    await ventana(pagina, otra.codigo).getByAltText(escaneado.name).waitFor({ state: 'detached', timeout: 15000 })
  }
  // Lo que abre el PDF se baja al elegirlo. Si no llega, es la señal y no el archivo: antes se quedaba en «abriendo el
  // PDF…», o decía que la hoja sale en blanco. El mismo archivo entra con «Reintentar».
  for (const [falta, queEs] of [['**/turbopack-worker-*', 'el programa que lo lee'], ['**/jbig2*.wasm', 'el lector del escaneo']]) {
    const sinSenal = (r) => r.abort()
    await pagina.route(falta, sinSenal)
    await campo(pagina, otra.codigo).setInputFiles(ESCANEADO_EN_BLANCO_Y_NEGRO)
    const deNuevo = ventana(pagina, otra.codigo).getByRole('button', { name: `Volver a abrir ${ESCANEADO_EN_BLANCO_Y_NEGRO.name}` })
    await deNuevo.waitFor({ timeout: 20000 })
    comprobar(
      (await ventana(pagina, otra.codigo).getByText('No se pudo abrir el PDF ahora: revisa la señal').isVisible()) &&
        (await ventana(pagina, otra.codigo).getByRole('button', { name: 'Guardar el diseño' }).isDisabled()) &&
        (await sueltas()) === suelto,
      `si no baja ${queEs}, dice que es la señal, y no sube ni se guarda nada`,
    )
    if (queEs === 'el lector del escaneo') await capturar(pagina, 'sin-senal-1440.png')
    await pagina.unroute(falta, sinSenal)
    await deNuevo.focus()
    await pagina.keyboard.press('Enter')
    await ventana(pagina, otra.codigo).getByAltText(ESCANEADO_EN_BLANCO_Y_NEGRO.name).waitFor({ timeout: 20000 })
    const conDibujo = await tinta(ventana(pagina, otra.codigo).getByAltText(ESCANEADO_EN_BLANCO_Y_NEGRO.name))
    comprobar(conDibujo > 0.02 && (await ventana(pagina, otra.codigo).evaluate((d) => d.contains(document.activeElement))), 'con «Reintentar» el mismo PDF se abre con su dibujo, sin que el cursor salga de la ventana')
    await ventana(pagina, otra.codigo).getByRole('button', { name: `Quitar ${ESCANEADO_EN_BLANCO_Y_NEGRO.name}` }).click()
    await ventana(pagina, otra.codigo).getByAltText(ESCANEADO_EN_BLANCO_Y_NEGRO.name).waitFor({ state: 'detached', timeout: 15000 })
  }
  errores.splice(0, errores.length, ...errores.filter((e) => !/ERR_FAILED|Failed to fetch/.test(e)))
  await elegir(pagina, otra.codigo, volquete)
  comprobar((await sueltas()) === suelto + 2, 'el PDF elegido sube con la imagen de su primera hoja')
  await ventana(pagina, otra.codigo).getByRole('button', { name: `Quitar ${volquete.name}` }).click()
  await ventana(pagina, otra.codigo).getByAltText(volquete.name).waitFor({ state: 'detached', timeout: 15000 })
  comprobar(await ventana(pagina, otra.codigo).evaluate((d) => d.contains(document.activeElement)), 'con la ✕, el cursor tampoco sale de la ventana')
  comprobar((await sueltas()) === suelto, 'y la ✕ quita los dos')
  await elegir(pagina, otra.codigo, volquete)
  await ventana(pagina, otra.codigo).getByRole('button', { name: 'Cancelar' }).click()
  await seCierra(pagina, otra.codigo)
  await cuadro(pagina, otra.codigo).click()
  await ventana(pagina, otra.codigo).waitFor()
  // La subida se corta: «Reintentar» no saca el cursor de la ventana, y se nombra el archivo elegido, no el achicado.
  const cortarSubida = (r) => (r.request().method() === 'POST' ? r.abort() : r.continue())
  await pagina.route('**/storage/v1/object/imagenes-codigo/**', cortarSubida)
  await campo(pagina, otra.codigo).setInputFiles(join(DIBUJOS, 'plataforma.png'))
  const reintentar = ventana(pagina, otra.codigo).getByRole('button', { name: 'Volver a subir plataforma.png' })
  await reintentar.waitFor({ timeout: 20000 })
  await pagina.unroute('**/storage/v1/object/imagenes-codigo/**', cortarSubida)
  errores.splice(0, errores.length, ...errores.filter((e) => !/ERR_FAILED|Failed to fetch/.test(e)))
  await reintentar.focus()
  await pagina.keyboard.press('Enter')
  await reintentar.waitFor({ state: 'detached', timeout: 15000 })
  comprobar(await ventana(pagina, otra.codigo).evaluate((d) => d.contains(document.activeElement)), 'con «Reintentar», el cursor tampoco sale de la ventana')
  const puede = ventana(pagina, otra.codigo).getByRole('button', { name: 'Guardar el diseño' })
  await puede.waitFor({ timeout: 20000 })
  for (let i = 0; i < 100 && (await puede.isDisabled()); i++) await pagina.waitForTimeout(100)
  comprobar((await ventana(pagina, otra.codigo).locator('[data-archivo-elegido]').innerText()) === 'plataforma.png', 'y de la imagen se dice el nombre del archivo que se eligió')
  await ventana(pagina, otra.codigo).getByRole('button', { name: 'Cancelar' }).click()
  await seCierra(pagina, otra.codigo)
  let quedan = -1
  for (let i = 0; i < 30 && quedan !== suelto; i++) {
    await pagina.waitForTimeout(200)
    quedan = await sueltas()
  }
  comprobar(quedan === suelto && (await imagenesDe(otra.codigo)).every((f) => f.quitada_en), 'elegir y cancelar no deja nada suelto ni puesto')

  // La quita.
  await cuadro(pagina, una.codigo).click()
  await ventana(pagina, una.codigo).locator('[data-quitar-foto]').click()
  await ventana(pagina, una.codigo).locator('[data-confirmar-quitar-foto]').click()
  await seCierra(pagina, una.codigo)
  await tarjeta(pagina, una.codigo).locator('[data-imagen-codigo="sin"]').waitFor({ timeout: 15000 })
  filas = await imagenesDe(una.codigo)
  comprobar(filas.length === 2 && filas.every((f) => f.quitada_en !== null), 'al quitarlo el código queda sin diseño, y los dos en el registro')

  // Con «Sin diseño», la que recibe el suyo sale del filtro, y se anuncia igual.
  await ir(pagina, '/tramites/disenos?ver=sin')
  const sinAntes = await pagina.locator('li[data-codigo]').count()
  await cuadro(pagina, una.codigo).click()
  await (await elegir(pagina, una.codigo, await plano('furgon.png', 'FURGÓN DE PRUEBA'))).click()
  await seCierra(pagina, una.codigo)
  await tarjeta(pagina, una.codigo).waitFor({ state: 'detached', timeout: 15000 })
  comprobar((await pagina.locator('li[data-codigo]').count()) === sinAntes - 1, 'con «Sin diseño», la que recibe el suyo sale de la lista')
  comprobar((await pagina.locator('[data-dicho-de-imagen]').innerText()).includes(una.codigo), 'y el lector lo oye igual')
  const [conPdf] = await consulta(`select id from public.codigo_imagenes where codigo_interno = $1 and quitada_en is null`, [una.codigo])
  enlaceDeUna = `/codigos-internos/imagen/${conPdf.id}?tamano=mediana`
  pdfDeUna = `/codigos-internos/imagen/${conPdf.id}/pdf`

  // Desde la documentación de la unidad.
  await ir(pagina, `/tramites/documentacion/${otra.id}`)
  await pagina.locator('[data-imagen-codigo="sin"]').click()
  await (await elegir(pagina, otra.codigo, 'plataforma.png')).click()
  await seCierra(pagina, otra.codigo)
  await pagina.locator('[data-imagen-codigo="con"] img').waitFor({ timeout: 15000 })
  comprobar((await vigenteDe(otra.codigo)).length === 1, 'desde la documentación de la unidad también se pone')
  await capturar(pagina, 'documentacion-1440.png')

  // La quita y se pierde la respuesta: la ventana no queda en blanco.
  const perder = async (r) => {
    if (r.request().method() !== 'POST') return r.continue()
    await r.fetch()
    await r.abort()
  }
  await pagina.route('**/tramites/documentacion/**', perder)
  await pagina.locator('[data-imagen-codigo="con"]').click()
  await ventana(pagina, otra.codigo).locator('[data-quitar-foto]').click()
  await ventana(pagina, otra.codigo).locator('[data-confirmar-quitar-foto]').click()
  const yaNoEsta = ventana(pagina, otra.codigo).getByText('Este diseño ya no está puesto')
  await yaNoEsta.waitFor({ timeout: 20000 })
  comprobar((await vigenteDe(otra.codigo)).length === 0, 'si se pierde la respuesta al quitarla, la ventana dice que ya no está')
  await pagina.unroute('**/tramites/documentacion/**', perder)
  await ventana(pagina, otra.codigo).getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await seCierra(pagina, otra.codigo)
  await pagina.locator('[data-imagen-codigo="sin"]').click()
  await (await elegir(pagina, otra.codigo, 'plataforma.png')).click()
  await seCierra(pagina, otra.codigo)
  comprobar((await vigenteDe(otra.codigo)).length === 1, 'y se vuelve a poner')

  // Se pierde la respuesta con un filtro puesto: la tarjeta sale de la lista con su ventana, y la lista lo dice a la
  // vista y con el cursor. En una pantalla baja, para que la lista esté rodada cuando pasa.
  const enDuda = pagina.locator('[data-sin-respuesta]')
  await pagina.setViewportSize({ width: 390, height: 480 })
  for (const [ver, que, quedan, tocar] of [
    ['con', 'se quitó', 0, async () => {
      await ventana(pagina, otra.codigo).locator('[data-quitar-foto]').click()
      return ventana(pagina, otra.codigo).locator('[data-confirmar-quitar-foto]')
    }],
    ['sin', 'se guardó', 1, () => elegir(pagina, otra.codigo, 'plataforma.png')],
  ]) {
    await ir(pagina, `/tramites/disenos?ver=${ver}`)
    await pagina.route('**/tramites/disenos**', perder)
    await cuadro(pagina, otra.codigo).click()
    await (await tocar()).click()
    await tarjeta(pagina, otra.codigo).waitFor({ state: 'detached', timeout: 20000 })
    await pagina.unroute('**/tramites/disenos**', perder)
    await enDuda.waitFor({ timeout: 5000 })
    await pagina.waitForTimeout(300)
    const { arriba, abajo, cursor } = await enDuda.evaluate((e) => {
      const caja = e.getBoundingClientRect()
      const barra = document.querySelector('[data-barra-superior]')?.getBoundingClientRect().bottom ?? 0
      return { arriba: caja.top - barra, abajo: innerHeight - caja.bottom, cursor: e.contains(document.activeElement) }
    })
    const conFiltro = `sin respuesta y con «${ver === 'con' ? 'Con' : 'Sin'} diseño»`
    comprobar((await enDuda.innerText()).startsWith(`No se sabe si el diseño de ${otra.codigo} ${que}`), `${conFiltro}, la lista dice que no se sabe si ${que}`)
    comprobar(arriba >= 0 && abajo >= 0 && cursor, `y queda a la vista y con el cursor (a ${Math.round(arriba)} px de la barra y ${Math.round(abajo)} del borde)`)
    comprobar((await vigenteDe(otra.codigo)).length === quedan, `y en la base ${que}`)
    if (ver === 'sin') {
      await pagina.setViewportSize(MONITOR)
      await capturar(pagina, 'en-duda-1440.png')
      // Quien pone diseños en fila sigue con el siguiente: el aviso no se va al abrirlo.
      await pagina.locator('[data-imagen-codigo]').first().click()
      await pagina.getByRole('dialog').waitFor()
      await pagina.keyboard.press('Escape')
      await pagina.getByRole('dialog').waitFor({ state: 'detached' })
      comprobar(await enDuda.isVisible(), 'abrir y cerrar la ventana de otro código no se lleva el aviso')
      await enDuda.getByRole('link', { name: 'Ver cómo quedó' }).click()
      await tarjeta(pagina, otra.codigo).locator('[data-imagen-codigo="con"]').waitFor({ timeout: 15000 })
      comprobar((await pagina.locator('li[data-codigo]').count()) === 1 && (await enDuda.count()) === 0, 'y «Ver cómo quedó» lleva a su tarjeta')
    }
  }
  // Los cortes los puso la prueba.
  errores.splice(0, errores.length, ...errores.filter((e) => !/ERR_FAILED|Failed to fetch/.test(e)))

  // Los filtros y la búsqueda.
  const [cuentas] = await consulta(
    `select count(*)::int as todos, count(i.id)::int as con
       from public.codigos_que_llevan_imagen() as k(codigo) left join public.codigo_imagenes i on i.codigo_interno = k.codigo and i.quitada_en is null`,
  )
  await ir(pagina, '/tramites/disenos?ver=con')
  comprobar((await pagina.locator('li[data-codigo]').count()) === cuentas.con, `«Con diseño» lista ${cuentas.con}`)
  comprobar((await pagina.getByText(`Con diseño (${cuentas.con})`).count()) > 0 && (await pagina.getByText(`Sin diseño (${cuentas.todos - cuentas.con})`).count()) > 0, 'y los filtros llevan su cuenta')
  await ir(pagina, `/tramites/disenos?q=${encodeURIComponent(una.placa.replace('-', '').toLowerCase())}`)
  comprobar((await pagina.locator('li[data-codigo]').count()) === 1 && (await tarjeta(pagina, una.codigo).count()) === 1, 'busca por la placa, sin guion y en minúsculas')
  await ir(pagina, `/tramites/disenos?q=${encodeURIComponent(una.cliente.slice(0, 12))}`)
  comprobar((await tarjeta(pagina, una.codigo).count()) === 1, 'y por el cliente')
  await ir(pagina, '/tramites/disenos?q=zzzz')
  comprobar(await pagina.getByText('Ningún código con esta búsqueda o filtro').isVisible(), 'sin resultados, lo dice')
  await ir(pagina, '/tramites/disenos')
  await capturar(pagina, 'disenos-1440.png')
  // El rechazo de la pestaña vieja es de otra página: aquí no se cuenta.
  comprobar(errores.length === 0, `sin errores en la consola del Tramitador${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================ 8. En el teléfono
const telefono = async () => {
  const { pagina, contexto, errores } = await entrar('tramitador', CELULAR)
  await ir(pagina, '/tramites/disenos')
  comprobar((await ancho(pagina)) <= 390, `en 390 la galería no se sale de costado (${await ancho(pagina)} px)`)
  await capturar(pagina, 'disenos-390.png')
  await cuadro(pagina, una.codigo).click()
  await ventana(pagina, una.codigo).waitFor()
  await cargada(ventana(pagina, una.codigo).locator('[data-foto-grande]'))
  await capturar(pagina, 'ver-390.png')
  await ventana(pagina, una.codigo).locator('[data-cambiar-foto]').click()
  await capturar(pagina, 'cambiar-390.png')
  await ir(pagina, `/tramites/documentacion/${otra.id}`)
  comprobar((await ancho(pagina)) <= 390, `ni la ficha de la unidad (${await ancho(pagina)} px)`)
  const alto = await pagina.locator('[data-imagen-codigo]').evaluate((b) => b.getBoundingClientRect().height)
  comprobar(alto >= 44, `el cuadro de la ficha mide ${alto} px de alto: se toca con el dedo`)
  await capturar(pagina, 'documentacion-390.png')
  comprobar(errores.length === 0, `sin errores en la consola del teléfono${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================ 6. Los demás la ven, sin tocarla
const mira = async (cuenta, quien, lista, ficha, { viewport = MONITOR, abreElPdf = true } = {}) => {
  const { pagina, contexto, errores } = await entrar(cuenta, viewport)
  const lado = viewport.width
  if (lista) {
    await ir(pagina, lista)
    const mini = pagina.locator(`[data-codigo="${una.codigo}"] [data-miniatura-codigo] img`)
    comprobar((await mini.count()) === 1 && (await cargada(mini)), `${quien}: la ve en la fila de ${lista}`)
    comprobar((await ancho(pagina)) <= lado, `${quien}: la lista no se sale de costado (${await ancho(pagina)} px)`)
    await capturar(pagina, `${cuenta}-lista-${lado}.png`)
  }
  await ir(pagina, ficha)
  const cuadroDe = pagina.locator('[data-imagen-codigo="con"]')
  comprobar((await cuadroDe.count()) === 1 && (await cargada(cuadroDe.locator('img'))), `${quien}: la ve en ${ficha.split('?')[0]}`)
  comprobar((await ancho(pagina)) <= lado, `${quien}: la ficha no se sale de costado (${await ancho(pagina)} px)`)
  await capturar(pagina, `${cuenta}-ficha-${lado}.png`)
  await cuadroDe.click()
  const abierta = pagina.getByRole('dialog')
  comprobar(await cargada(abierta.locator('[data-foto-grande]')), `${quien}: la abre en grande`)
  comprobar((await abierta.locator('[data-cambiar-foto], [data-quitar-foto], input[type="file"]').count()) === 0, `${quien}: sin «Cambiar», «Quitar» ni dónde elegir`)
  const enlaces = await abierta.getByRole('link', { name: abreElPdf ? 'Abrir el PDF completo' : 'Abrir en su tamaño' }).count()
  const { status, tipo } = await pagina.request.get(`${BASE}${pdfDeUna}`).then((x) => ({ status: x.status(), tipo: x.headers()['content-type'] }))
  comprobar(
    enlaces === 1 && (await abierta.getByRole('link').count()) === 1 && (abreElPdf ? status === 200 && tipo === 'application/pdf' : status === 404),
    `${quien}: ${abreElPdf ? 'abre el PDF completo' : 've la imagen y no el PDF completo, tampoco por su dirección'} (${status})`,
  )
  const nota = await abierta.locator('[data-nota-del-diseno]').allInnerTexts()
  comprobar(
    abreElPdf ? nota.length === 0 : nota.join() === 'Es solo la primera hoja del plano. Si necesitas el PDF completo, pídelo a Diseño.',
    `${quien}: ${abreElPdf ? 'sin nota de más' : 'la ventana le dice que es solo la primera hoja'}`,
  )
  comprobar(errores.length === 0, `${quien}: sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}
/** «Planos y etapas», la lista de todos los días de la supervisión: el código está en «Por hacer» o en «Terminados». */
const miraEnPlanos = async (viewport) => {
  const { pagina, contexto, errores } = await entrar('sup.mtz', viewport)
  const lado = viewport.width
  const enSuTarjeta = pagina.locator(`li[data-codigo="${una.codigo}"] [data-imagen-codigo="con"]`)
  for (const ver of ['', '&ver=terminados']) {
    await ir(pagina, `/planos?q=${encodeURIComponent(una.codigo)}${ver}`)
    if (await enSuTarjeta.count()) break
  }
  comprobar((await enSuTarjeta.count()) === 1 && (await cargada(enSuTarjeta.locator('img'))), `Supervisión, ${lado}: la ve en la tarjeta de «Planos y etapas»`)
  comprobar((await ancho(pagina)) <= lado, `Supervisión, ${lado}: «Planos y etapas» no se sale de costado (${await ancho(pagina)} px)`)
  await capturar(pagina, `sup.mtz-planos-${lado}.png`)
  await enSuTarjeta.click()
  comprobar(await cargada(pagina.getByRole('dialog').locator('[data-foto-grande]')), `Supervisión, ${lado}: y desde ahí la abre en grande`)
  comprobar(errores.length === 0, `Supervisión, ${lado}: sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}
const noEntra = async (cuenta, quien, veLaImagen) => {
  const { pagina, contexto } = await entrar(cuenta)
  await ir(pagina, '/tramites/disenos')
  comprobar(pagina.url().includes('/sin-permiso'), `${quien} no entra a «Diseños por código» (${new URL(pagina.url()).pathname})`)
  const { status, tipo } = await pagina.evaluate(
    (r) => fetch(r, { cache: 'no-store' }).then((x) => ({ status: x.status, tipo: x.headers.get('content-type') })),
    enlaceDeUna,
  )
  comprobar(veLaImagen ? status === 200 && tipo === 'image/webp' : status === 404, `${quien}: el enlace de la imagen ${veLaImagen ? 'la abre' : 'no se la da'} (${status})`)
  if (!veLaImagen) comprobar((await pagina.request.get(`${BASE}${pdfDeUna}`)).status() === 404, `${quien}: ni el del PDF`)
  await contexto.close()
}
const de = (ruta, codigo = una.codigo) => `${ruta}?codigo=${encodeURIComponent(codigo)}`
// Las listas de Diseño y de Seguimiento salen de a 50: con la búsqueda, la fila está seguro en la primera página.
const laBusca = (ruta) => `${ruta}?${new URLSearchParams({ q: una.codigo })}`
// De a dos: juntos cargaban el banco y las fotos tardaban más de lo que se espera.
for (const tanda of [
  [telefono, () => mira('gerencia', 'Gerencia', '/codigos-internos', de('/codigos-internos/detalle'))],
  [() => mira('diseno', 'Diseño', laBusca('/diseno/planos'), de('/diseno/codigo')), () => mira('almacen', 'Almacén', laBusca('/seguimiento'), de('/seguimiento/codigo'))],
  [() => mira('administracion', 'Administración', null, `/tramites/documentacion/${una.id}`), () => mira('sup.mtz', 'Supervisión', null, de('/seguimiento/codigo'), { abreElPdf: false })],
  [() => mira('gerencia', 'Gerencia en el teléfono', '/codigos-internos', de('/codigos-internos/detalle'), { viewport: CELULAR }), () => noEntra('gerencia', 'Gerencia', true)],
  [() => mira('diseno', 'Diseño en el teléfono', laBusca('/diseno/planos'), de('/diseno/codigo'), { viewport: CELULAR }), () => noEntra('porteria', 'Portería', false)],
  [() => mira('contabilidad', 'Contabilidad', null, `/tramites/documentacion/${una.id}`), () => miraEnPlanos(MONITOR)],
  [() => miraEnPlanos(CELULAR)],
]) {
  await Promise.all(tanda.map((f) => f()))
}

// La descarga de lo que abre el PDF se queda muda: ni llega ni falla. Se corta a los 45 s, que aquí se adelantan.
{
  const { pagina, contexto } = await entrar('tramitador')
  await pagina.clock.install()
  await ir(pagina, '/tramites/disenos')
  await cuadro(pagina, otra.codigo).click()
  await ventana(pagina, otra.codigo).waitFor()
  const cambiar = ventana(pagina, otra.codigo).locator('[data-cambiar-foto]')
  if (await cambiar.count()) await cambiar.click()
  const suelto = await sueltas()
  const mudos = []
  await pagina.route('**/_next/static/chunks/**', (r) => void mudos.push(r))
  await campo(pagina, otra.codigo).setInputFiles(ESCANEADO_EN_BLANCO_Y_NEGRO)
  await ventana(pagina, otra.codigo).getByText('abriendo el PDF…').waitFor()
  while (mudos.length === 0) await new Promise((r) => setTimeout(r, 50))
  await pagina.clock.fastForward(46_000)
  const deNuevo = ventana(pagina, otra.codigo).getByRole('button', { name: `Volver a abrir ${ESCANEADO_EN_BLANCO_Y_NEGRO.name}` })
  await deNuevo.waitFor({ timeout: 10000 })
  comprobar((await ventana(pagina, otra.codigo).getByText('vuelve a cargar la pantalla').isVisible()) && (await sueltas()) === suelto, 'si la descarga se queda muda, también corta y lo dice')
  for (const r of mudos) await r.continue()
  await pagina.unroute('**/_next/static/chunks/**')
  await deNuevo.click()
  await ventana(pagina, otra.codigo).getByAltText(ESCANEADO_EN_BLANCO_Y_NEGRO.name).waitFor({ timeout: 20000 })
  comprobar(true, 'y cuando por fin llega, el mismo PDF entra con «Reintentar»')
  await ventana(pagina, otra.codigo).getByRole('button', { name: `Quitar ${ESCANEADO_EN_BLANCO_Y_NEGRO.name}` }).click()
  await ventana(pagina, otra.codigo).getByAltText(ESCANEADO_EN_BLANCO_Y_NEGRO.name).waitFor({ state: 'detached', timeout: 15000 })
  await contexto.close()
}

// Lo que el navegador guardó con una cuenta no se le da a la que entra después en la misma computadora.
{
  const { pagina, contexto } = await entrar('gerencia')
  const pedir = () =>
    pagina.evaluate(async (r) => {
      const respuesta = await fetch(r)
      // La medida sale recién cuando se leyó la respuesta entera.
      await respuesta.arrayBuffer()
      await new Promise((listo) => setTimeout(listo, 100))
      const medida = performance.getEntriesByName(new URL(r, location.href).href).at(-1)
      return { status: respuesta.status, bajado: medida?.transferSize }
    }, enlaceDeUna)
  await pedir()
  const otraVez = await pedir()
  comprobar(otraVez.status === 200 && otraVez.bajado === 0, `con la misma cuenta, la segunda vez no se vuelve a bajar (${otraVez.bajado} bytes)`)
  await contexto.clearCookies()
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', 'porteria.local@metalwork.test')
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }), pagina.click('button[type="submit"]')])
  const { status } = await pedir()
  comprobar(status === 404, `si después entra Portería en el mismo navegador, no se la da (${status})`)
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.log(`\n${fallas.length} cosa(s) fallan.`)
  process.exit(1)
}
console.log('\nTodo en orden.')
