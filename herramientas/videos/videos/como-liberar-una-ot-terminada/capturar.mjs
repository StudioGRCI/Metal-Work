/**
 * Las capturas de «Cómo liberar una OT terminada», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local. El permiso para
 * liberar la salida (`tesoreria.liberar`) lo tienen Tesorería, Administración y Gerencia, pero la
 * lista de órdenes y el aviso «1 orden terminada espera la liberación» solo están en el menú
 * de Administración: por eso el video es de su puesto.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-liberar-una-ot-terminada/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado y con `herramientas/videos/preparar/salida-de-la-unidad.sql`
 * corrido encima: la OT 0004-2026 de la demostración (código PLA_CM_N3_10_26/44) queda
 * terminada, con su factura cobrada, y sin la liberación de Tesorería. Si ya está
 * liberada, se detiene y lo dice.
 *
 * En cámara, Administración abre la OT terminada desde la lista de órdenes, va a su pestaña
 * Entrega, escribe cómo comprobó que el cliente está al día y la libera.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = '0004-2026' // de los datos de demostración del banco
const CONSTANCIA = 'Cobrada al contado; el cliente está al día.'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'administracion' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Órdenes de trabajo: la que terminó y espera la liberación.
await ir('/ordenes')
const entrada = menu.getByRole('link', { name: /^Órdenes de trabajo/ })
await entrada.waitFor()
const fila = pagina.locator('tr', { hasText: NUMERO })
await fila.waitFor()
await tomar('01-lista', { entrada, terminada: cenido(fila.getByText('Terminada', { exact: true })) }, { arriba: fila })
await fila.getByRole('link', { name: NUMERO }).click()
await pagina.waitForURL(/ordenes\/[0-9a-f-]{36}/)

// 2. La pestaña Entrega: el primer paso es la liberación de Tesorería.
const pestana = pagina.getByRole('link', { name: 'Entrega', exact: true })
await pestana.click()
await pagina.waitForURL(/vista=entrega/)
const titulo = pagina.getByText(/^Liberación de tesorería/)
await titulo.waitFor()
const tarjeta = pagina.getByText('Salida de la unidad', { exact: true }).first()
if (!(await pagina.getByRole('button', { name: 'Liberar salida' }).count())) {
  console.error(`La OT ${NUMERO} ya está liberada: corre esta captura sobre un banco recién preparado con salida-de-la-unidad.sql.`)
  process.exit(1)
}
await tomar('02-entrega', { pestana, paso: cenido(titulo) }, { arriba: tarjeta })

// 3. La constancia: cómo se comprobó que el cliente está al día.
const constancia = pagina.locator('#observacion-liberacion')
await constancia.fill(CONSTANCIA)
const liberar = pagina.getByRole('button', { name: 'Liberar salida' })
await pagina.locator('h1').first().click()
await tomar('03-constancia', { constancia: campo(constancia), liberar }, { arriba: tarjeta })

// 4. Liberar: el paso queda cumplido, con quién y cuándo.
await liberar.click()
await pagina.getByText('1 de 4 pasos registrados').waitFor({ timeout: 30000 })
await pagina.waitForTimeout(600)
await tomar('04-liberada', { paso: cenido(pagina.getByText(/^Liberación de tesorería/)), pasos: cenido(pagina.getByText('1 de 4 pasos registrados')) }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. La OT ${NUMERO} quedó liberada por Tesorería.`)
