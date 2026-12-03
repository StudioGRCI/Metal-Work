/**
 * Las capturas de «Cómo reportar un incidente de seguridad». Lo reporta cualquier puesto; aquí, la
 * cuenta de prueba del supervisor de Producción (`sup.prd.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-reportar-un-incidente-de-seguridad/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. En cámara se reporta de verdad una condición insegura (un cable
 * pelado), con su área, su lugar y una foto, que es una ilustración que se dibuja aquí
 * (`fotoDePrueba`): nunca una foto real. El texto no lleva nombres, como pide la pantalla. El reloj
 * del banco se pone a media mañana y vuelve a la hora real al terminar. Deja un reporte nuevo en
 * SSOMA: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const AREA = 'Producción'
const LUGAR = 'Nave 1, junto a la mesa de armado'
const QUE_VISTE = 'La extensión de la amoladora tiene el cable pelado cerca del enchufe. Se desenchufó y se puso a un lado.'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.prd' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

try {
  await relojDelBanco('11:15')

  // 1. «Reportar incidente» está en el menú de todos los puestos.
  await ir('/ssoma')
  if (await principal.locator('tr[data-reporte-ssoma]').filter({ hasText: LUGAR }).count()) {
    console.error('Este reporte ya se envió: corre esta captura sobre un banco recién preparado.')
    process.exit(1)
  }
  const reportar = principal.locator('[data-reportar-incidente]').locator('visible=true').first()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Reportar incidente/ }), reportar }, { arriba: principal.locator('h1') })

  // 2. Qué se reporta: accidente, incidente o condición insegura.
  await reportar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.locator('input[name="tipo"][value="CONDICION_INSEGURA"]').check()
  await pagina.evaluate(() => document.activeElement?.blur())
  const que = ventana.locator('fieldset fieldset').filter({ hasText: '¿Qué reportas?' }).first()
  await tomar('02-que', { que })

  // 3. Dónde pasó: el área y el lugar exacto.
  const area = ventana.locator('#ssoma-area')
  const lugar = ventana.locator('#ssoma-lugar')
  await area.selectOption({ label: AREA })
  await lugar.fill(LUGAR)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-donde', { area: campo(area), lugar: campo(lugar) })

  // 4. Qué viste, sin nombres.
  const descripcion = ventana.locator('#ssoma-descripcion')
  await descripcion.fill(QUE_VISTE)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('04-viste', { descripcion: campo(descripcion) })

  // 5. Una foto del lugar, y enviar.
  await ventana.locator('input[type=file]').first().setInputFiles({ name: 'cable.png', mimeType: 'image/png', buffer: fotoDePrueba() })
  const foto = ventana.locator('section[aria-label="Fotos"] img').first()
  await foto.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  const enviar = ventana.getByRole('button', { name: 'Enviar el reporte' })
  await enviar.scrollIntoViewIfNeeded()
  await tomar('05-foto', { enviar, foto })
  await enviar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 6. Registrado: SSOMA ya lo sabe.
  const registrado = principal.getByText(/Reporte RI-\d+-\d+ registrado/)
  await registrado.waitFor({ timeout: 20000 })
  const fila = principal.locator('tr[data-reporte-ssoma]').filter({ hasText: LUGAR })
  await tomar('06-enviado', { registrado: cenido(registrado), fila }, { arriba: principal.locator('h1') })

  // 7. Cómo va: qué se corrige y quién.
  await fila.getByRole('link').first().click()
  await pagina.waitForURL(/ssoma\/[0-9a-f-]{36}/)
  const acciones = principal.getByText('Acciones correctivas', { exact: true }).locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')
  await acciones.waitFor()
  await tomar('07-detalle', { estado: cenido(principal.getByText('En SSOMA', { exact: true }).first()), acciones }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Condición insegura reportada en ${AREA}.`)
