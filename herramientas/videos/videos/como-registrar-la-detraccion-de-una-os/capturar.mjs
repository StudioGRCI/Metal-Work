/**
 * Las capturas de «Cómo registrar la detracción de una OS», con la cuenta de prueba de Contabilidad
 * (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-la-detraccion-de-una-os/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la OS-415-MW, que Logística emitió como
 * «no sujeta a detracción» porque sin IGV no llega al mínimo. Contabilidad la revisa: con IGV sí
 * pasa, así que le pone su tipo de servicio y el sistema calcula el depósito. El mínimo, el total
 * con IGV, la detracción y lo que va al proveedor son de la demostración y se declaran
 * (`montosInventados`); los demás importes y los códigos internos salen borrosos. Deja la orden con
 * su detracción en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OS = 'OS-415-MW' // de los datos de demostración del banco
const TIPO = '025' // Fabricación de bienes por encargo, 10 %
const MINIMO = 700
const TOTAL = 755.2
const DETRACCION = 76
const AL_PROVEEDOR = 679.2

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: [MINIMO, TOTAL, DETRACCION, AL_PROVEEDOR].map((valor) => ({ moneda: 'PEN', valor })),
  // El dibujo de «Recorrido» se lee como un signo de dólar, y con una cifra al lado, como un importe.
  tapar: (p) => p.locator('[data-tapar], main [data-recorrido] summary svg'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [MINIMO, TOTAL, DETRACCION, AL_PROVEEDOR] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const fila = pagina.locator(`main tr[data-servicio="${OS}"]`)

// 1. Por dónde se entra.
await ir('/compras/servicios')
await fila.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Órdenes de servicio/ }), titulo: pagina.locator('main h1') }, { arriba: pagina.locator('main h1') })

// 2. La orden: Logística la emitió como no sujeta, y por qué.
const boton = fila.getByRole('button', { name: /Detracción/ })
await tomar(
  '02-orden',
  {
    orden: cenido(fila.getByText(OS, { exact: true }).first()),
    noSujeta: fila.getByText(/^No sujeta a detracción/).locator('visible=true').first(),
    motivo: cenido(fila.getByText(/no llega a/).locator('visible=true').first()),
    boton,
  },
  { arriba: fila },
)

// 3. La ventana: lo que dijo Logística, con su motivo.
await boton.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
const tipo = ventana.locator('[name="detraccion"]')
const motivo = ventana.locator('[name="motivo_detraccion"]')
await tomar('03-ventana', { tipo, motivo })

// 4. El tipo de servicio decide el porcentaje, y el sistema calcula el depósito.
await tipo.selectOption(TIPO)
await tipo.blur()
const calculo = ventana.locator('p[data-detraccion]')
await calculo.waitFor()
const guardar = ventana.getByRole('button', { name: 'Guardar' })
await tomar('04-tipo', { tipo, calculo, guardar })

// 5. Guardada: la orden ya dice cuánto se deposita y cuánto va al proveedor.
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const insignia = fila.getByText(/^Detracción \d+ %:/).locator('visible=true').first()
await insignia.waitFor({ timeout: 20000 })
await tomar(
  '05-guardada',
  {
    orden: cenido(fila.getByText(OS, { exact: true }).first()),
    insignia,
    desglose: cenido(fila.getByText(/al proveedor/).locator('visible=true').first()),
  },
  { arriba: fila },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Orden de servicio con su detracción: ${OS}.`)
