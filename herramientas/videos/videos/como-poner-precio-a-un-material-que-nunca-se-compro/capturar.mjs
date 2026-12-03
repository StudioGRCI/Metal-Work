/**
 * Las capturas de «Cómo poner precio a un material que nunca se compró», con la cuenta de prueba de
 * Logística (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-poner-precio-a-un-material-que-nunca-se-compro/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae en almacén equipos de protección con saldo
 * y sin precio, porque nunca pasaron por una orden de compra. Logística le fija el precio al casco.
 * El precio es inventado y se declara (`montosInventados`); los importes de los demás materiales
 * salen borrosos. Deja el casco con precio en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const MATERIAL = 'CASCO AMARILLO OPERARIO' // de los datos de demostración del banco
const PRECIO = '18.50' // inventado: 56 UND → S/ 1,036.00
const ORIGEN = 'Proforma de FERRETERÍA INDUSTRIAL SAN JORGE, de esta semana.'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  // El valor del almacén, antes y después, también lo inventa la demostración: sube justo lo que vale el casco.
  montosInventados: [{ moneda: 'PEN', valor: 18.5 }, { moneda: 'PEN', valor: 1036 }, { moneda: 'PEN', valor: 4886.1 }, { moneda: 'PEN', valor: 5922.1 }],
  // De la tabla solo se ven los importes del material al que se le pone precio.
  tapar: (p) =>
    p
      .locator('main :not(:has(*)):not([data-objetivo] *):not([role="dialog"] *)')
      .filter({ hasText: /S\/\s*-?\d|US\$\s*-?\d|\d\.\d\d x|\d\/\d"/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const filaDe = (material) => pagina.locator('main tr', { hasText: material }).first()

// 1. Dónde se ve cuánto vale el almacén y qué le falta.
await ir('/compras/valorizacion')
const sinPrecio = pagina.getByText('Con saldo y sin precio', { exact: true }).locator('xpath=..')
await sinPrecio.waitFor()
const valorAlmacen = pagina.getByText('Valor en almacén (soles)', { exact: true }).locator('xpath=..')
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Valorización del almacén/ }), sinPrecio, valorAlmacen })

// 2. Los que no tienen precio.
await pagina.locator('main a[href$="ver=sin-precio"]').click()
await pagina.waitForURL(/ver=sin-precio/)
let fila = filaDe(MATERIAL)
await fila.waitFor()
const fijar = fila.getByRole('button', { name: 'Fijar precio' })
await tomar('02-sin-precio', {
  pestana: pagina.locator('main a[href$="ver=sin-precio"]'),
  material: cenido(fila.getByText(MATERIAL, { exact: true })),
  saldo: fila.locator('td').nth(1),
})
await tomar('03-fijar', { fijar })

// 3. El precio por unidad y su moneda.
await fijar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const precio = ventana.locator('#val-precio')
await precio.fill(PRECIO)
await precio.blur()
await tomar('04-precio', { precio, moneda: ventana.locator('#val-moneda'), nunca: cenido(ventana.getByText(/nunca se compró por el sistema/)) })

// 4. De dónde sale.
const origen = ventana.locator('#val-observacion')
await origen.fill(ORIGEN)
await origen.blur()
const guardar = ventana.getByRole('button', { name: 'Fijar precio' })
await tomar('05-origen', { origen, guardar })

// 5. Fijado: el material ya vale, y dice que el precio lo puso Logística.
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
await pagina.locator('main a[href$="ver=logistica"]').click()
await pagina.waitForURL(/ver=logistica/)
fila = filaDe(MATERIAL)
await fila.waitFor({ timeout: 20000 })
await fila.evaluate((el) => el.setAttribute('data-objetivo', ''))
await tomar('06-fijado', {
  pestana: pagina.locator('main a[href$="ver=logistica"]'),
  precio: fila.locator('td').nth(3),
  origen: fila.locator('td').nth(4).locator('span').first(),
  valor: fila.locator('td').nth(5),
  valorAlmacen,
})

await cerrar()
console.log(`Capturas de ${formato} listas. Logística fijó el precio de ${MATERIAL}.`)
