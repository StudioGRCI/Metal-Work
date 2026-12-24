/**
 * Clic real sobre el visor de archivos (DKS, 2026-12-23: «mejora la visualización
 * de archivos»), en teléfono y en monitor, con la cuenta de quien los abre (nunca ADMIN):
 *
 *   1. Diseño: los DXF de un código salen dibujados en la lista, se abren en
 *      grande con su medida, se acercan, se giran y se pasa al siguiente, también
 *      a los que están plegados; lo que se descarga es el archivo entero; Ctrl y
 *      clic sigue abriendo otra pestaña; Escape cierra y deja el cursor en el
 *      archivo que se estaba viendo.
 *   2. Maestranza, en el teléfono, abre un plano en PDF: su nombre, sus hojas, y
 *      con dos dedos se acerca sin mover la página de detrás.
 *   3. Administración: «Documentos» de la OT muestra la vista previa al lado en el
 *      monitor y «Ampliar» la pone entera; en el teléfono se abre de frente, y
 *      los botones entran también en uno de 320 px.
 *   4. Requerimientos: las fotos de un vehículo, de una a otra.
 *   5. Un enlace de Storage vencido se renueva solo y el archivo se abre.
 *   6. Tesorería: con la ventana del pago abierta, el documento va encima y
 *      Escape cierra solo el visor.
 *   7. Los escaneos: CCITT, JBIG2 y JPEG 2000 (`escaneos/`, hechos a mano) se
 *      dibujan de verdad —se cuentan los píxeles oscuros: salían en blanco con la
 *      hoja dada por lista—, también en la vista previa de la OT; si una hoja
 *      trae una imagen dañada se avisa en esa, y si falta su descifrador, una
 *      vez arriba; un archivo vacío dice que está vacío.
 *   8. Producción no ve un DXF que no le toca, ni una ficha técnica que ya se
 *      quitó: el visor le dice por qué.
 *
 * Usa la base del banco (`preparar.sh`, `mw_demo`): el código con más DXF, un
 * código con planos, una OT con documentos y un vehículo con fotos. Sin alguno
 * de ellos, lo dice y falla.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE, BANCO_CHROMIUM, CAPTURAS.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas/visor-de-archivos'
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
const uno = async (sql, valores = []) => (await base.query(sql, valores)).rows[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const conOt = await uno(`select orden_id id from ot_adjuntos where tipo = 'ORDEN' group by 1 order by count(*) desc limit 1`)
const conFotos = await uno(`select registro_id registro, count(*)::int n from registro_vehiculo_fotos group by 1 order by 2 desc limit 1`)
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const TELEFONO = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const MONITOR = { viewport: { width: 1440, height: 900 } }

async function entrar(puesto, ancho) {
  const contexto = await navegador.newContext({ ...(ancho === 390 ? TELEFONO : MONITOR), reducedMotion: 'reduce' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 300)))
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !/_next\/hmr|WebSocket|Failed to load resource/.test(m.text())) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  return { pagina, contexto, errores }
}
const ir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle', timeout: 90000 })

// Un envío con más piezas de las que se ven sin abrir el pliegue: la demostración trae de a tres. Lo carga Diseño, como siempre.
const PIEZAS = 8
const mayorEnvio = () => uno(`select codigo_interno codigo, envio, count(*)::int n from codigo_dxf where nombre_archivo ilike '%.dxf' and quitado_en is null group by 1, 2 order by 3 desc limit 1`)
const deAntes = await mayorEnvio()
if (deAntes && deAntes.n < PIEZAS) {
  const { pagina, contexto } = await entrar('diseno', 1440)
  await ir(pagina, `/diseno/codigo?${new URLSearchParams({ codigo: deAntes.codigo, vista: 'dxf' })}`)
  const form = pagina.locator('form').filter({ has: pagina.locator('#dxf-archivos') })
  const pieza = (ancho) => ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LWPOLYLINE', '8', 'CORTE', '90', '4', '70', '1', '10', '0', '20', '0', '10', `${ancho}`, '20', '0', '10', `${ancho}`, '20', '200', '10', '0', '20', '200',
    '0', 'CIRCLE', '8', 'CORTE', '10', '80', '20', '100', '40', '15', '0', 'ENDSEC', '0', 'EOF', ''].join('\n')
  await form.locator('#dxf-descripcion').fill('Piezas de la prueba del visor')
  await form.locator('#dxf-archivos').setInputFiles(Array.from({ length: PIEZAS }, (_, i) => ({ name: `pieza-${i + 1}.dxf`, mimeType: 'application/dxf', buffer: Buffer.from(pieza(300 + i * 40)) })))
  await form.getByRole('button', { name: 'Cargar DXF' }).click()
  await pagina.getByText(`${PIEZAS} archivos cargados`).waitFor({ timeout: 60000 }).catch(() => {})
  await contexto.close()
}
const conDxf = await uno(`select codigo_interno codigo, count(*)::int n from codigo_dxf where codigo_interno = $1 and quitado_en is null group by 1`, [(await mayorEnvio())?.codigo])
const envioGrande = await mayorEnvio()
comprobar(conDxf && conOt && conFotos, `el banco trae con qué probar (${conDxf?.n} DXF en ${conDxf?.codigo}, una OT con PDF, un vehículo con ${conFotos?.n} fotos)`)
const visor = (pagina) => pagina.locator('[data-visor-de-archivos]')
const titulo = async (pagina) => limpio(await visor(pagina).locator('h2').innerText().catch(() => '(sin visor)'))
const detalle = async (pagina) => limpio(await visor(pagina).locator('header p').first().innerText().catch(() => ''))
const cerrado = (pagina) => visor(pagina).waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false)
const hojaLista = (pagina) => visor(pagina).locator('[data-hoja][data-estado="lista"]').first().waitFor({ timeout: 30000 }).then(() => true, () => false)
const enDxf = `/diseno/codigo?${new URLSearchParams({ codigo: conDxf.codigo, vista: 'dxf' })}`

async function diseno(ancho) {
  const { pagina, contexto, errores } = await entrar('diseno', ancho)
  const donde = `[Diseño ${ancho}]`
  await ir(pagina, enDxf)
  const envio = pagina.locator(`[data-envio="${envioGrande.envio}"]`)
  await envio.scrollIntoViewIfNeeded()
  // El envío de muchas piezas sale plegado: dice cuántas trae y se abre al tocarlo.
  const pliegue = envio.locator('details').first()
  comprobar(!(await envio.locator('a[data-visor]').first().isVisible()) && limpio(await pliegue.locator('summary').innerText()).startsWith(`Ver los ${envioGrande.n} archivos`),
    `${donde} el envío de ${envioGrande.n} piezas sale plegado y dice cuántas trae`)
  await pliegue.locator('summary').click()
  const dibujada = await envio.locator('[data-miniatura-dxf="lista"] svg').first().waitFor({ timeout: 30000 }).then(() => true, () => false)
  comprobar(dibujada, `${donde} las piezas salen dibujadas en la lista`)
  await pagina.screenshot({ path: `${CAPTURAS}/${ancho}-1-lista-dxf.png` })

  const primero = envio.locator('a[data-visor]').first()
  const nombre = await primero.getAttribute('data-visor-nombre')
  const enlaces = await envio.locator('a[data-visor]').count()
  await primero.click()
  await visor(pagina).locator('svg[role="img"]').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await titulo(pagina)) === nombre, `${donde} al tocarla se abre en grande con su nombre (${await titulo(pagina)})`)
  comprobar((await detalle(pagina)).startsWith(`1 de ${enlaces}`), `${donde} y cuenta las del envío entero (${await detalle(pagina)})`)
  const medida = limpio(await visor(pagina).locator('[data-visor-medida]').innerText().catch(() => ''))
  comprobar(/\d+(\.\d+)? × [\d,.]+ (mm|pulg)? ?de punta a punta/.test(medida) && medida.includes('descargado'), `${donde} dice lo que mide: «${medida}»`)
  await pagina.screenshot({ path: `${CAPTURAS}/${ancho}-2-dxf.png` })

  const antes = await visor(pagina).locator('svg[role="img"]').evaluate((e) => e.getBoundingClientRect().width)
  await visor(pagina).locator('[data-visor-acercar]').click()
  await visor(pagina).locator('[data-visor-acercar]').click()
  await pagina.waitForTimeout(150)
  const despues = await visor(pagina).locator('svg[role="img"]').evaluate((e) => e.getBoundingClientRect().width)
  comprobar(Math.abs(despues / antes - 1.5625) < 0.02 && limpio(await visor(pagina).locator('[data-visor-aumento]').innerText()) === '156 %', `${donde} «+» lo acerca (${Math.round(antes)} → ${Math.round(despues)} px)`)
  await visor(pagina).locator('[data-visor-girar]').click()
  comprobar(/rotate\(90deg\)/.test((await visor(pagina).locator('svg[role="img"]').getAttribute('style')) ?? ''), `${donde} «Girar» lo pone de costado`)

  if (ancho === 1440) {
    const [descarga] = await Promise.all([pagina.waitForEvent('download', { timeout: 15000 }), visor(pagina).locator('[data-visor-descargar]').click()])
    const guardado = await uno(`select tamano_bytes::int n from codigo_dxf where envio = $1 and nombre_archivo = $2 and quitado_en is null limit 1`, [envioGrande.envio, nombre])
    const bajado = readFileSync(await descarga.path())
    comprobar(descarga.suggestedFilename() === nombre && bajado.length === guardado.n, `${donde} «Descargar» baja el archivo entero con su nombre (${descarga.suggestedFilename()}, ${bajado.length} de ${guardado.n} bytes)`)
  }

  await visor(pagina).locator('[data-visor-siguiente]').click()
  await visor(pagina).locator('svg[role="img"]').waitFor({ timeout: 15000 }).catch(() => {})
  const segundo = await envio.locator('a[data-visor]').nth(1).getAttribute('data-visor-nombre')
  comprobar((await titulo(pagina)) === segundo && limpio(await visor(pagina).locator('[data-visor-aumento]').innerText()) === '100 %', `${donde} «Siguiente» pasa a la otra pieza, entera y derecha`)
  comprobar(await visor(pagina).locator('[data-visor-anterior]').isEnabled(), `${donde} y se puede volver`)
  await pagina.keyboard.press('Escape')
  comprobar(await cerrado(pagina), `${donde} Escape lo cierra`)
  comprobar((await pagina.evaluate(() => document.activeElement?.getAttribute('data-visor-nombre'))) === segundo, `${donde} y el cursor queda en la que se estaba viendo`)

  if (ancho === 1440) {
    // Con el teclado: Enter lo abre con el cursor en el archivo, no en «Abrir aparte».
    await primero.focus()
    await pagina.keyboard.press('Enter')
    await visor(pagina).locator('svg[role="img"]').waitFor({ timeout: 15000 }).catch(() => {})
    comprobar(await pagina.evaluate(() => document.activeElement?.hasAttribute('data-lienzo')), `${donde} abierto con el teclado, el cursor queda en el dibujo`)
    // Un archivo que tarda: «Siguiente» no se corre bajo el puntero mientras llega.
    // Desde la penúltima, con la página recién abierta: la última tarda también para su miniatura.
    const ultima = await envio.locator('a[data-visor]').last().getAttribute('href')
    await pagina.route(`**${ultima}*`, async (r) => {
      await new Promise((listo) => setTimeout(listo, 3000))
      await r.continue()
    })
    await ir(pagina, enDxf)
    await pliegue.locator('summary').click()
    await envio.locator('a[data-visor]').nth(-2).click()
    await visor(pagina).locator('svg[role="img"]').waitFor({ timeout: 15000 }).catch(() => {})
    const boton = visor(pagina).locator('[data-visor-siguiente]')
    const x = async () => Math.round((await boton.boundingBox()).x)
    const quieto = await x()
    await boton.click()
    const cargando = await x()
    const apagado = await visor(pagina).locator('[data-visor-acercar]').getAttribute('aria-disabled')
    await visor(pagina).locator('svg[role="img"]').waitFor({ timeout: 15000 }).catch(() => {})
    comprobar(quieto === cargando && cargando === (await x()) && apagado === 'true', `${donde} mientras el otro llega, «Siguiente» no se mueve de su sitio (${quieto}, ${cargando}, ${await x()} px)`)
    await pagina.unroute(`**${ultima}*`)
    await pagina.keyboard.press('Escape')
    await cerrado(pagina)
    const [otra] = await Promise.all([contexto.waitForEvent('page', { timeout: 10000 }).catch(() => null), primero.click({ modifiers: ['Control'] })])
    comprobar((await visor(pagina).count()) === 0, `${donde} Ctrl y clic no abre el visor: es del navegador${otra ? ' (otra pestaña)' : ''}`)
    await otra?.close().catch(() => {})
  }
  comprobar(errores.length === 0, `${donde} sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

async function maestranza() {
  const { pagina, contexto, errores } = await entrar('sup.mtz', 390)
  await ir(pagina, '/planos')
  // El botón de abrir y el de recibir bajan: al nombre no le queda una palabra por renglón.
  const angostos = await pagina.locator('[data-plano] > div:first-child:visible').evaluateAll((c) => c.map((d) => Math.round(d.getBoundingClientRect().width)).filter((w) => w < 240))
  comprobar(angostos.length === 0, `[Maestranza 390] el nombre de cada plano tiene su ancho${angostos.length ? ` (hay de ${angostos.join(', ')} px)` : ''}`)
  const plano = pagina.locator('a[href*="/planos/archivo/"]').first()
  await plano.scrollIntoViewIfNeeded()
  await plano.click()
  comprobar(await hojaLista(pagina), '[Maestranza 390] el plano en PDF se dibuja en el visor')
  comprobar(/^Plano \S+ · .+/.test(await titulo(pagina)), `[Maestranza 390] con el nombre del plano, no «Abrir PDF» (${await titulo(pagina)})`)
  await pagina.screenshot({ path: `${CAPTURAS}/390-3-plano.png` })
  await pagina.waitForTimeout(300)
  const hoja = limpio(await visor(pagina).locator('[data-visor-hoja]').innerText().catch(() => ''))
  comprobar(hoja === '' || hoja.startsWith('Pág. 1 de '), `[Maestranza 390] abre en la primera hoja y lo dice (${hoja || 'una sola hoja'})`)
  // Dos dedos que se separan, como en el teléfono.
  const abajo = await pagina.evaluate(() => window.scrollY)
  const cdp = await contexto.newCDPSession(pagina)
  const dedos = (d) => [{ x: 195 - d, y: 420, id: 1 }, { x: 195 + d, y: 420, id: 2 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedos(40) })
  for (const d of [60, 80, 100, 120]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: dedos(d) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await pagina.waitForTimeout(700)
  const aumento = parseInt(await visor(pagina).locator('[data-visor-aumento]').innerText(), 10)
  comprobar(aumento > 250 && aumento < 330, `[Maestranza 390] con dos dedos se acerca (${aumento} %)`)
  comprobar((await pagina.evaluate(() => [window.scrollY, window.visualViewport.scale]).then(([y, s]) => y === abajo && s === 1)), '[Maestranza 390] y la página de detrás no se movió ni se acercó')
  const orilla = await visor(pagina).locator('[data-lienzo]').evaluate((e) => [e.scrollWidth > e.clientWidth, e.scrollLeft > 0])
  comprobar(orilla.every(Boolean), '[Maestranza 390] y se recorre con el dedo')
  await pagina.screenshot({ path: `${CAPTURAS}/390-4-plano-cerca.png` })
  // Con la letra grande o en uno angosto, la revisión es lo que no se puede cortar: se corta la pieza equivocada.
  await pagina.setViewportSize({ width: 320, height: 640 })
  const enAngosto = await visor(pagina).locator('header p').evaluate((p) => ({ dice: p.innerText.replace(/\s+/g, ' '), entero: p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1 }))
  comprobar(/Revisión \S+ · /.test(enAngosto.dice) && enAngosto.entero, `[Maestranza 320] la revisión del plano se lee entera: «${enAngosto.dice}»`)
  await pagina.setViewportSize({ width: 390, height: 844 })
  await visor(pagina).locator('[data-visor-cerrar]').click()
  comprobar((await cerrado(pagina)) && (await pagina.evaluate(() => document.body.style.overflow)) === '', '[Maestranza 390] «Cerrar» vuelve a Planos y etapas, que se desliza como antes')
  // Atrás con el visor abierto: se va con su pantalla y no vuelve solo al regresar.
  await pagina.goBack({ waitUntil: 'networkidle' }).catch(() => {})
  await pagina.locator('a[href="/planos"]:visible').first().click()
  await pagina.waitForURL((u) => u.pathname === '/planos', { timeout: 30000 })
  await plano.waitFor({ timeout: 30000 })
  await plano.click()
  const abrio = await visor(pagina).waitFor({ timeout: 10000 }).then(() => true, () => false)
  await pagina.evaluate(() => history.back())
  const seFue = await cerrado(pagina)
  await pagina.locator('a[href="/planos"]:visible').first().click()
  await pagina.waitForURL((u) => u.pathname === '/planos', { timeout: 30000 })
  await plano.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(400)
  comprobar(abrio && seFue && (await visor(pagina).count()) === 0, '[Maestranza 390] «Atrás» se lleva el visor, y al volver a Planos no se abre solo')
  comprobar(errores.length === 0, `[Maestranza 390] sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

async function administracion(ancho) {
  const { pagina, contexto, errores } = await entrar('administracion', ancho)
  const donde = `[Administración ${ancho}]`
  await ir(pagina, `/ordenes/${conOt.id}?vista=documentos`)
  const enlaces = pagina.locator('a[data-documento-del-visor]')
  const cuantos = await enlaces.count()
  comprobar(cuantos > 1, `${donde} la OT lista sus documentos (${cuantos})`)
  if (ancho === 1440) {
    await pagina.locator('[data-vista-previa] canvas').waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
    await enlaces.nth(1).click()
    comprobar((await enlaces.nth(1).getAttribute('aria-current')) === 'true' && (await visor(pagina).count()) === 0, `${donde} elegir uno lo muestra al lado, sin tapar la pantalla`)
    await pagina.locator('[data-vista-previa] canvas').waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
    await pagina.screenshot({ path: `${CAPTURAS}/${ancho}-5-documentos.png` })
    const elegido = await enlaces.nth(1).getAttribute('data-visor-nombre')
    await pagina.locator('[data-ampliar]').click()
    comprobar((await hojaLista(pagina)) && (await titulo(pagina)) === elegido && (await detalle(pagina)).startsWith(`2 de ${cuantos}`), `${donde} «Ampliar» lo pone entero (${await titulo(pagina)}, ${await detalle(pagina)})`)
  } else {
    comprobar((await pagina.locator('[data-vista-previa]').count()) === 0, `${donde} sin la vista previa chica debajo de la lista`)
    await pagina.screenshot({ path: `${CAPTURAS}/${ancho}-5-documentos.png` })
    await enlaces.first().click()
    comprobar((await hojaLista(pagina)) && (await detalle(pagina)).startsWith(`1 de ${cuantos}`), `${donde} tocar uno lo abre de frente (${await titulo(pagina)}, ${await detalle(pagina)})`)
  }
  await pagina.screenshot({ path: `${CAPTURAS}/${ancho}-6-ot.png` })
  if (ancho === 390) {
    // El teléfono más angosto que se usa: los botones de abajo entran todos.
    for (const w of [360, 320]) {
      await pagina.setViewportSize({ width: w, height: 740 })
      await pagina.waitForTimeout(200)
      const fin = await visor(pagina).locator('[data-visor-siguiente]').evaluate((b) => Math.round(b.getBoundingClientRect().right))
      comprobar(fin <= w, `${donde} a ${w} px «Siguiente» entra en la pantalla (llega a ${fin})`)
    }
    await pagina.setViewportSize(TELEFONO.viewport)
  }
  await pagina.keyboard.press('Escape')
  comprobar(await cerrado(pagina), `${donde} y se cierra`)
  comprobar(errores.length === 0, `${donde} sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

async function requerimientos() {
  const { pagina, contexto, errores } = await entrar('requerimientos', 390)
  await ir(pagina, `/vehiculos/${conFotos.registro}`)
  const firmada = pagina.getByRole('link', { name: 'Ver escaneo firmado' })
  if (await firmada.count()) {
    await firmada.click()
    comprobar((await hojaLista(pagina)) && /^Ficha firmada de /.test(await titulo(pagina)), `[Requerimientos 390] «Ver escaneo firmado» lo muestra, no lo baja (${await titulo(pagina)})`)
    await pagina.keyboard.press('Escape')
    await cerrado(pagina)
  } else comprobar(false, '[Requerimientos 390] el vehículo no tiene su ficha firmada en el banco')
  const fotos = pagina.locator('[data-visor-grupo] a:has(img)')
  const n = await fotos.count()
  await fotos.first().scrollIntoViewIfNeeded()
  await fotos.first().click()
  const img = visor(pagina).locator('img')
  await img.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
  comprobar((await img.evaluate((i) => i.naturalWidth).catch(() => 0)) > 0, `[Requerimientos 390] la foto se ve entera (${await titulo(pagina)}, ${await detalle(pagina)})`)
  await pagina.screenshot({ path: `${CAPTURAS}/390-7-foto.png` })
  if (n > 1) {
    await visor(pagina).locator('[data-visor-siguiente]').click()
    await img.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
    comprobar(/^2 de \d+/.test(await detalle(pagina)), `[Requerimientos 390] y se pasa a la siguiente (${await detalle(pagina)})`)
  }
  comprobar(errores.length === 0, `[Requerimientos 390] sin errores en la consola ${errores.join(' | ')}`)

  // 5. El enlace vencido: Storage contesta 400 al que tenía la pantalla y bien al nuevo.
  await pagina.keyboard.press('Escape')
  const vencido = await fotos.first().getAttribute('href')
  await pagina.route(vencido, (r) => r.fulfill({ status: 400, contentType: 'application/json', body: '{"statusCode":"400","error":"InvalidJWT","message":"\\"exp\\" claim timestamp check failed"}' }))
  // Otra firma al volver a pedir la pantalla: el banco firma por segundo.
  await pagina.waitForTimeout(1100)
  await fotos.first().click()
  await img.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
  const aparte = await visor(pagina).locator('[data-abrir-aparte]').getAttribute('href').catch(() => vencido)
  comprobar((await img.evaluate((i) => i.naturalWidth).catch(() => 0)) > 0 && aparte !== vencido, '[Requerimientos 390] con el enlace vencido, se firma otra vez y la foto se abre, también aparte')
  await contexto.close()
}

async function tesoreria() {
  const { pagina, contexto, errores } = await entrar('tesoreria', 1440)
  await ir(pagina, '/tesoreria/por-pagar')
  const boton = pagina.locator('article:has([data-para-pagar] a)').first().getByRole('button', { name: /pag/i }).first()
  if (!(await boton.count())) {
    comprobar(false, '[Tesorería 1440] no hay en el banco una factura por pagar con su documento')
    return contexto.close()
  }
  await boton.click()
  const ventana = pagina.getByRole('dialog').filter({ has: pagina.locator('[data-para-pagar]') }).first()
  await ventana.locator('[data-para-pagar] a').first().click({ timeout: 15000 })
  comprobar(await hojaLista(pagina), `[Tesorería 1440] el documento se ve encima de la ventana del pago (${await titulo(pagina)}, ${await detalle(pagina)})`)
  await pagina.screenshot({ path: `${CAPTURAS}/1440-8-sobre-la-ventana.png` })
  // El PDF que arma la aplicación baja solo: aparte se pide para verlo, o deja una pestaña en blanco.
  const oc = await ventana.locator('[data-para-pagar] a[href*="/compras/"]').first().getAttribute('href').catch(() => null)
  if (oc) {
    const deQuien = () => visor(pagina).locator('[data-abrir-aparte]').getAttribute('href')
    for (let n = 0; n < 4 && !(await deQuien()).includes(oc); n++) await visor(pagina).locator('[data-visor-siguiente]').click({ timeout: 5000 })
    const aparte = await pagina.request.get(await deQuien())
    comprobar(aparte.status() === 200 && /^inline/.test(aparte.headers()['content-disposition'] ?? ''), `[Tesorería 1440] «Abrir aparte» muestra la OC en vez de bajarla (${aparte.headers()['content-disposition']})`)
  }
  await pagina.keyboard.press('Escape')
  comprobar((await cerrado(pagina)) && (await ventana.isVisible()), '[Tesorería 1440] Escape cierra el visor y la ventana del pago sigue abierta')
  // Un enlace vencido con el servidor caído: se dice, y lo escrito en la ventana sigue ahí.
  const escrito = ventana.locator('input[type="text"]:visible, input:not([type]):visible, textarea:visible').first()
  await escrito.fill('SIN PERDER')
  const deStorage = ventana.locator('[data-para-pagar] a[href*="/object/sign/"]').first()
  if (await deStorage.count()) {
    await pagina.route('**/object/sign/**', (r) => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"InvalidJWT"}' }))
    await pagina.route('**/tesoreria/por-pagar**', (r) => r.fulfill({ status: 502, contentType: 'text/html', body: 'caído' }))
    await deStorage.click()
    const dicho = limpio(await visor(pagina).getByRole('alert').innerText({ timeout: 20000 }).catch(() => ''))
    await pagina.keyboard.press('Escape')
    await cerrado(pagina)
    comprobar(/venció/.test(dicho) && (await ventana.isVisible()) && (await escrito.inputValue()) === 'SIN PERDER', `[Tesorería 1440] con el enlace vencido y el servidor caído lo dice («${dicho}»), y la ventana sigue con lo escrito`)
    await pagina.unroute('**/object/sign/**')
    await pagina.unroute('**/tesoreria/por-pagar**')
  } else comprobar(false, '[Tesorería 1440] no hay un documento de Storage en la ventana del pago')
  comprobar(errores.length === 0, `[Tesorería 1440] sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

const escaneo = (nombre) => readFileSync(new URL(`./escaneos/${nombre}.pdf`, import.meta.url))
/** Qué parte de la hoja dibujada tiene tinta. Una hoja «lista» puede estar en blanco. */
const tinta = (lienzo) =>
  lienzo.evaluate((c) => {
    const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let oscuros = 0
    for (let i = 0; i < x.length; i += 4) if (x[i + 3] > 128 && x[i] + x[i + 1] + x[i + 2] < 200) oscuros++
    return Math.round((oscuros / (c.width * c.height)) * 1000) / 10
  }).catch(() => 0)

async function escaneados() {
  const { pagina, contexto } = await entrar('sup.mtz', 390)
  await ir(pagina, '/planos')
  const plano = pagina.locator('a[href*="/planos/archivo/"]').first()
  let cuerpo = Buffer.alloc(0)
  await pagina.route('**/planos/archivo/**', (r) => r.fulfill({ status: 200, contentType: 'application/pdf', body: cuerpo }))
  for (const nombre of ['ccitt', 'jbig2', 'jpx']) {
    cuerpo = escaneo(nombre)
    await plano.click()
    const lista = await hojaLista(pagina)
    const cuanta = await tinta(visor(pagina).locator('[data-hoja] canvas').first())
    comprobar(lista && cuanta > 2 && cuanta < 15, `[Maestranza 390] el PDF escaneado en ${nombre.toUpperCase()} se ve (${cuanta} % de tinta)`)
    if (nombre === 'ccitt') await pagina.screenshot({ path: `${CAPTURAS}/390-10-escaneado.png` })
    await pagina.keyboard.press('Escape')
    await cerrado(pagina)
  }
  cuerpo = Buffer.alloc(0)
  await plano.click()
  const vacio = limpio(await visor(pagina).getByRole('alert').innerText({ timeout: 20000 }).catch(() => ''))
  comprobar(/está vacío/.test(vacio), `[Maestranza 390] un archivo sin contenido lo dice: «${vacio}»`)
  await pagina.keyboard.press('Escape')
  await cerrado(pagina)
  // Tres hojas: la 1 escaneada, la 2 solo texto y la 3 con una imagen dañada. El aviso va en la que le toca, encima
  // de la hoja y no sobre ella, y al fondo la cuenta llega a la última.
  const avisosPorHoja = () => visor(pagina).locator('[data-hoja]').evaluateAll((hojas) => hojas.map((h) => h.querySelector('[role="alert"]')?.innerText.replace(/\s+/g, ' ') ?? ''))
  const alFondo = () => visor(pagina).locator('[data-lienzo]').evaluate((l) => l.scrollTo(0, l.scrollHeight))
  cuerpo = escaneo('tres-hojas')
  await plano.click()
  await hojaLista(pagina)
  await alFondo()
  await visor(pagina).locator('[data-hoja="3"][data-estado="incompleta"]').waitFor({ timeout: 20000 }).catch(() => {})
  await alFondo()
  await pagina.waitForTimeout(300)
  const deCada = await avisosPorHoja()
  comprobar(!deCada[0] && !deCada[1] && /página 3 le falta una imagen/.test(deCada[2] ?? ''), `[Maestranza 390] el aviso va solo en la hoja a la que le falta algo: ${JSON.stringify(deCada)}`)
  const encima = await visor(pagina).locator('[data-hoja="3"]').evaluate((h) => h.querySelector('[role="alert"]').getBoundingClientRect().bottom <= h.querySelector('canvas').getBoundingClientRect().top).catch(() => false)
  comprobar(encima, '[Maestranza 390] y no tapa el encabezado del documento')
  const alFinal = await detalle(pagina)
  comprobar(/Pág\. 3 de 3/.test(alFinal), `[Maestranza 390] al fondo dice la última hoja: «${alFinal}»`)
  await pagina.screenshot({ path: `${CAPTURAS}/390-11-imagen-danada.png` })
  await pagina.keyboard.press('Escape')
  await cerrado(pagina)
  cuerpo = escaneo('con-clave')
  await plano.click()
  const conClave = visor(pagina).getByText(/pide una clave/)
  await conClave.waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await conClave.count()) === 1, `[Maestranza 390] el que tiene clave lo dice, en vez de «No se pudo mostrar»: «${limpio(await conClave.innerText().catch(() => ''))}»`)
  await pagina.keyboard.press('Escape')
  await cerrado(pagina)
  cuerpo = escaneo('tres-hojas')
  const elLector = /pdf\.worker/
  await pagina.route(elLector, (r) => r.abort())
  await plano.click()
  const sinLector = limpio(await visor(pagina).getByRole('alert').innerText({ timeout: 20000 }).catch(() => ''))
  await pagina.unroute(elLector)
  await visor(pagina).getByRole('button', { name: 'Volver a intentar' }).click({ timeout: 5000 }).catch(() => {})
  comprobar(/Revisa la conexión/.test(sinLector) && (await hojaLista(pagina)), `[Maestranza 390] sin red para bajar el lector lo dice («${sinLector}») y «Volver a intentar» lo abre`)
  await pagina.keyboard.press('Escape')
  await cerrado(pagina)
  await pagina.route(/\.wasm(\?|$)/, (r) => r.abort())
  await plano.click()
  const falta = limpio(await visor(pagina).locator('[data-visor-falta-algo]').innerText({ timeout: 20000 }).catch(() => ''))
  // La 3 está dañada con descifrador o sin él: lo suyo lo puede decir ella.
  const [primera, segunda] = await avisosPorHoja()
  comprobar(/puede faltar algo/.test(falta) && !primera && !segunda, `[Maestranza 390] sin su descifrador no queda una hoja en blanco callada, y se dice una vez: «${falta}»`)
  await pagina.screenshot({ path: `${CAPTURAS}/390-12-falta-una-pieza.png` })
  await contexto.close()

  const oficina = await entrar('administracion', 1440)
  await oficina.pagina.route('**/object/sign/**', (r) => r.fulfill({ status: 200, contentType: 'application/pdf', headers: { 'access-control-allow-origin': '*' }, body: cuerpo }))
  await ir(oficina.pagina, `/ordenes/${conOt.id}?vista=documentos`)
  await oficina.pagina.locator('a[data-documento-del-visor][href*="/object/sign/"]').first().click()
  const chica = oficina.pagina.locator('[data-vista-previa] canvas')
  await oficina.pagina.waitForTimeout(300)
  await chica.waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
  const suya = await tinta(chica)
  comprobar(suya > 2 && suya < 15, `[Administración 1440] y en la vista previa de los documentos de la OT (${suya} % de tinta)`)
  await oficina.contexto.close()
}

// Leer una cotización trae a la página otro lector de PDF (`unpdf`), que no sabe de escaneos y deja su huella en
// `globalThis`: el visor lo tomaba y desde ahí toda hoja escaneada de esa pestaña salía en blanco.
async function trasLeerUnaCotizacion() {
  const { pagina, contexto } = await entrar('ventas', 1440)
  await ir(pagina, '/cotizaciones/pdf')
  await pagina.getByRole('button', { name: 'Subir cotización' }).first().click()
  await pagina.locator('#cot-archivo').setInputFiles(fileURLToPath(new URL('./escaneos/ccitt.pdf', import.meta.url)))
  const previa = pagina.locator('aside canvas')
  await previa.waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
  const suya = await tinta(previa)
  comprobar(suya > 2 && suya < 15, `[Ventas 1440] la cotización escaneada que se elige se ve antes de subirla (${suya} % de tinta)`)
  const leida = await pagina.waitForFunction(() => Boolean(globalThis.pdfjsWorker), null, { timeout: 60000 }).then(() => true, () => false)
  comprobar(leida, '[Ventas 1440] y el otro lector ya dejó su huella en la pestaña')
  await pagina.route('**/object/sign/**', (r) => r.fulfill({ status: 200, contentType: 'application/pdf', headers: { 'access-control-allow-origin': '*' }, body: escaneo('ccitt') }))
  await pagina.keyboard.press('Escape')
  await pagina.locator('#cot-archivo').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
  await pagina.locator('main a[href*="/object/sign/"][target="_blank"]:visible').first().click()
  const lista = await hojaLista(pagina)
  const cuanta = await tinta(visor(pagina).locator('[data-hoja] canvas').first())
  comprobar(lista && cuanta > 2 && cuanta < 15, `[Ventas 1440] después de leerla, un PDF escaneado se sigue viendo (${cuanta} % de tinta)`)
  await contexto.close()
}

async function produccion() {
  const { pagina, contexto } = await entrar('sup.prd', 390)
  await ir(pagina, '/planos')
  const { id } = await uno(`select id from codigo_dxf where codigo_interno = $1 limit 1`, [conDxf.codigo])
  // La dirección del archivo, copiada de otra persona: el visor no la salta.
  await pagina.evaluate((href) => {
    const a = Object.assign(document.createElement('a'), { href, textContent: 'Copiado' })
    a.dataset.visor = ''
    document.querySelector('main').append(a)
    a.click()
  }, `/planos/dxf/${id}`)
  const motivo = limpio(await visor(pagina).getByRole('alert').innerText({ timeout: 20000 }).catch(() => ''))
  comprobar(motivo.length > 0 && (await visor(pagina).locator('svg[role="img"]').count()) === 0, `[Producción 390] un DXF que no le toca no se abre, y se dice: «${motivo}»`)
  await pagina.screenshot({ path: `${CAPTURAS}/390-9-sin-permiso.png` })
  await visor(pagina).locator('[data-visor-cerrar]').click()
  await cerrado(pagina)
  await pagina.evaluate(() => {
    const a = document.querySelector('main > a[data-visor]:last-of-type')
    a.href = '/ficha-tecnica/00000000-0000-4000-8000-000000000000'
    a.click()
  })
  const quitada = limpio(await visor(pagina).getByRole('alert').innerText({ timeout: 20000 }).catch(() => ''))
  comprobar(/ya no está en la ficha técnica/.test(quitada) && !/Cierra esta pestaña/.test(quitada), `[Producción 390] ni una ficha técnica quitada, con su motivo: «${quitada}»`)
  comprobar((await visor(pagina).locator('[data-abrir-aparte]').count()) === 0, '[Producción 390] y sin «Abrir aparte», que daría el mismo error en otra pestaña')
  await contexto.close()
}

// De a dos: con más, el equipo no da y los tiempos de espera fallan por eso.
const cola = [() => diseno(1440), () => diseno(390), maestranza, () => administracion(1440), () => administracion(390), requerimientos, tesoreria, produccion, escaneados, trasLeerUnaCotizacion]
const solo = process.env.SOLO ? process.env.SOLO.split(',').map(Number) : null
const pendientes = solo ? cola.filter((_, i) => solo.includes(i)) : cola
await Promise.all(
  [0, 1].map(async () => {
    for (let f = pendientes.shift(); f; f = pendientes.shift())
      await f().catch((e) => comprobar(false, `se cortó: ${e.message.split('\n')[0]}`))
  }),
)
await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo bien')
process.exit(fallas.length ? 1 : 0)
