/**
 * Las capturas de «Cómo cerrar el costeo de un código interno», con la cuenta de prueba de
 * Gerencia (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cerrar-el-costeo-de-un-codigo-interno/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado (con o sin la cadena de la salida de la unidad): el código
 * PLA_CM_N3_10_26/44 de la demostración tiene su OT terminada, todo costeado y ninguna hora en el
 * mes en curso, así que el costeo se puede cerrar. Si ya está cerrado, se detiene y lo dice.
 *
 * En cámara, Gerencia abre el código, mira lo que lleva gastado, escribe cómo y cuándo se entregó la
 * unidad y cierra el costeo: el costo y el margen de ese día quedan congelados. Lo único que se ve sin
 * borrar es el costo que el sistema dice al cerrar y el que queda congelado (`montosInventados`: los
 * inventa la demostración); el resto de los importes de la pantalla sale borroso.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'PLA_CM_N3_10_26/44' // de los datos de demostración del banco: la OT 0004-2026
const COSTO = 6178.66 // lo que suma ese código en la demostración
const OBSERVACION = 'Entregada al cliente el 02/12, con su acta firmada en papel.'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  montosInventados: [{ moneda: 'PEN', valor: COSTO }],
  // Los importes de la pantalla no son parte de esta tarea, salvo los del cierre mismo.
  tapar: (p) => p.locator('main :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Códigos internos: el código de la unidad que ya salió.
await ir('/codigos-internos')
const fila = pagina.locator('article', { has: pagina.getByText(CODIGO, { exact: true }) }).first()
await fila.waitFor()
await tomar('01-lista', { entrada: menu.getByRole('link', { name: /^Códigos internos/ }), codigo: cenido(pagina.getByText(CODIGO, { exact: true }).first()) }, { arriba: fila })
await ir(`/codigos-internos/detalle?codigo=${encodeURIComponent(CODIGO)}`)

// 2. El cierre: lo que dice el código y el botón.
const bloque = pagina.locator('#cierre-del-costeo')
await bloque.waitFor()
if ((await bloque.getAttribute('data-cierre')) === 'cerrado') {
  console.error(`El costeo de ${CODIGO} ya está cerrado: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}
const boton = pagina.locator(`[data-cerrar-costeo="${CODIGO}"]`)
const sobre = pagina.getByText('Costo hasta hoy', { exact: true }).first()
await tomar('02-codigo', { cierre: bloque, boton }, { arriba: sobre })

// 3. La ventana: cómo y cuándo se entregó la unidad.
await boton.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const observacion = ventana.locator('#cierre-observacion')
await observacion.fill(OBSERVACION)
await ventana.locator('h2').first().click()
await tomar('03-ventana', { observacion: campo(observacion), confirmar: ventana.getByRole('button', { name: 'Cerrar el costeo' }) })

// 4. Cerrar: el costo queda congelado, con quién y cuándo.
await ventana.getByRole('button', { name: 'Cerrar el costeo' }).click()
await ventana.waitFor({ state: 'hidden', timeout: 60000 })
const cerrado = pagina.locator('[data-cierre="cerrado"]')
await cerrado.waitFor({ timeout: 30000 })
await pagina.waitForTimeout(600)
await tomar('04-cerrado', { cerrado: cenido(cerrado.getByText('Costeo cerrado', { exact: true })), reabrir: pagina.locator(`[data-reabrir-costeo="${CODIGO}"]`) }, { arriba: sobre })

await cerrar()
console.log(`Capturas de ${formato} listas. El costeo de ${CODIGO} quedó cerrado.`)
