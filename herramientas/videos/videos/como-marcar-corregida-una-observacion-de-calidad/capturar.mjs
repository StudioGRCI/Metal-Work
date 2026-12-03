/**
 * Las capturas de «Cómo marcar corregida una observación de calidad», con la cuenta de prueba del
 * supervisor de Producción (`sup.prd.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-marcar-corregida-una-observacion-de-calidad/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración trae una inspección de Calidad no conforme en el
 * código VPP_CM_N3_10_26/41, etapa de Ensamblaje, que espera a Producción. En cámara, el supervisor
 * la marca corregida de verdad, con una nota y una foto (una ilustración que se dibuja aquí,
 * `fotoDePrueba`: nunca una foto real). El reloj del banco se pone a media mañana para que la hora
 * de la corrección sea de un día de trabajo, y vuelve a la hora real al terminar. Deja la
 * observación «Por revisar»: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VPP_CM_N3_10_26/41' // de los datos de demostración del banco
const NOTA = 'Se esmeriló el cordón del travesaño 3 y se volvió a soldar. Quedó sin porosidad.'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.prd' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

try {
  await relojDelBanco('10:20')

  // 1. Lo que Calidad observó en el trabajo del área.
  await ir('/calidad')
  const fila = pagina.locator('main tr[data-inspeccion-calidad][data-estado="OBSERVADA"]').filter({ hasText: CODIGO })
  if (!(await fila.count())) {
    console.error(`La observación de ${CODIGO} ya no está por corregir: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  const espera = pagina.locator('main').getByText(/espera que tu área la corrija/)
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Observaciones de calidad/ }), espera: cenido(espera), fila }, { arriba: pagina.locator('main h1') })

  // 2. La observación: qué encontró Calidad y en qué etapa.
  await fila.getByRole('link', { name: CODIGO }).click()
  await pagina.waitForURL(/calidad\/[0-9a-f-]{36}/)
  const titulo = pagina.locator('main').getByText('Qué está no conforme', { exact: true })
  await titulo.waitFor()
  const hallazgo = titulo.locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')
  const marcar = pagina.locator('[data-paso-calidad="CORREGIDA"]')
  await tomar('02-observacion', { hallazgo, etapa: cenido(pagina.locator('main').getByText('Ensamblaje · Producción')), marcar }, { arriba: pagina.locator('main h1') })

  // 3. Marcar corregido: qué se corrigió.
  await marcar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const nota = ventana.locator('#calidad-nota')
  await nota.fill(NOTA)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-nota', { nota })

  // 4. La foto de cómo quedó, y marcar.
  await ventana.locator('input[type=file]').first().setInputFiles({ name: 'corregido.png', mimeType: 'image/png', buffer: fotoDePrueba() })
  const foto = ventana.locator('img').first()
  await foto.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  const enviar = ventana.locator('button[type=submit]')
  await enviar.scrollIntoViewIfNeeded()
  await tomar('04-foto', { enviar, foto })
  await enviar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 5. Queda por revisar: le llegó a Calidad.
  const llego = pagina.locator('main').getByText(/Corrección registrada/)
  await llego.waitFor({ timeout: 20000 })
  const estado = pagina.locator('main').getByText('Por revisar', { exact: true }).first()
  await tomar('05-corregida', { llego: cenido(llego), estado: cenido(estado) }, { arriba: pagina.locator('main h1') })

  // 6. El recorrido: quién observó, quién corrigió y quién la tiene ahora.
  const recorrido = pagina.locator('[data-recorrido]')
  await tomar('06-recorrido', { recorrido }, { arriba: recorrido })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. La observación de ${CODIGO} quedó por revisar.`)
