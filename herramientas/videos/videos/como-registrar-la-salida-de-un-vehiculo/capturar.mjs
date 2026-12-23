/**
 * Las capturas de «Cómo registrar la salida de un vehículo», con la cuenta de prueba de
 * Requerimientos (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-la-salida-de-un-vehiculo/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado, con `herramientas/videos/preparar/salida-de-la-unidad.sql`
 * corrido encima y después «como-liberar-una-ot-terminada» y «como-revisar-la-salida-de-una-unidad»:
 * el vehículo G9K284 (código PLA_CM_N3_10_26/44, en 100 %) ya tiene la salida revisada por
 * Tesorería. Si ya salió, se detiene y lo dice.
 *
 * En cámara, Requerimientos ve que la salida está habilitada, la marca con una observación y las
 * fotos de cómo sale (una ilustración dibujada aquí con `fotoDePrueba`, nunca una foto real), y el
 * vehículo pasa al historial.
 */
import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PLACA = 'G9K-284' // de los datos de demostración del banco, como la escribe la pantalla
const OBSERVACION = 'Sale entregado a su conductor. Se toman las fotos en la puerta.'

// El número de chasis de la demostración parece un RUC o un teléfono para la revisión: sale borroso.
const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'requerimientos',
  tapar: (p) => p.getByText(/^Chasis\s+\S+/),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Vehículos: el que ya tiene el visto de Tesorería.
await ir('/vehiculos')
const fila = pagina.locator('tr', { hasText: PLACA })
await fila.waitFor()
const marcar = fila.getByRole('button', { name: 'Marcar salida' }).locator('visible=true')
if (await marcar.isDisabled()) {
  console.error('La salida no está habilitada: corre antes liberar-una-ot-terminada y revisar-la-salida-de-una-unidad sobre un banco recién preparado.')
  process.exit(1)
}
const estado = fila.getByText('Puede salir', { exact: true }).locator('visible=true')
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Vehículos' }), estado: cenido(estado), marcar }, { arriba: fila })

// 2. La salida: la hora, lo que se ve y las fotos.
await marcar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await ventana.locator('textarea').fill(OBSERVACION)
await ventana.locator('input[type=file]').first().setInputFiles({ name: 'salida-1.png', mimeType: 'image/png', buffer: fotoDePrueba() })
await pagina.waitForTimeout(1200)
await ventana.locator('h2').first().click()
await tomar('02-salida', { observacion: campo(ventana.locator('textarea')), fotos: cenido(ventana.getByText('Fotos al salir')) })

// 3. Registrar: el vehículo sale de la planta y pasa al historial (el aviso «Salida registrada» dura
// menos de un cuadro: no se captura, se muestra el resultado).
await ventana.getByRole('button', { name: 'Registrar salida' }).click()
await ventana.waitFor({ state: 'hidden', timeout: 60000 })
await fila.waitFor({ state: 'detached', timeout: 30000 })
const planta = pagina.getByRole('button', { name: /^En planta/ }).or(pagina.getByRole('link', { name: /^En planta/ })).first()
await tomar('03-planta', { planta })

await pagina.getByRole('button', { name: 'Historial' }).or(pagina.getByRole('link', { name: 'Historial' })).first().click()
const historial = pagina.locator('tr', { hasText: PLACA })
await historial.waitFor({ timeout: 30000 })
await pagina.waitForTimeout(600)
await tomar('04-historial', { fila: cenido(historial.getByText(PLACA, { exact: true }).first()) }, { arriba: historial })

await cerrar()
console.log(`Capturas de ${formato} listas. El vehículo ${PLACA} salió de la planta.`)
