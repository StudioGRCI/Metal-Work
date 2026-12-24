/**
 * Las capturas de «Cómo revisar la salida de una unidad», con la cuenta de prueba de
 * Tesorería (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-revisar-la-salida-de-una-unidad/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado y con `herramientas/videos/preparar/salida-de-la-unidad.sql`
 * corrido encima (y, si se quiere seguir la cadena, después de «como-liberar-una-ot-terminada»):
 * el vehículo G9K284 de la OT 0004-2026 (código PLA_CM_N3_10_26/44) sigue en la planta, con el
 * código en 100 % y su factura cobrada. Si ya tiene su revisión respondida, se detiene y lo dice.
 *
 * Fuera de cámara, Requerimientos pide la revisión de la salida desde la ficha del vehículo. En
 * cámara, Tesorería la ve en Cuentas por cobrar, comprueba lo cobrado y responde «Revisada: puede
 * salir» (el aviso de que la respuesta salió dura menos de un cuadro: no se captura). El único monto que se ve es el cobrado de esa cotización, que la demostración inventa;
 * el resto de la pantalla (las demás facturas y cotizaciones) sale borroso.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PLACA = 'G9K-284' // de los datos de demostración del banco, como la escribe la pantalla
const PEDIDO = 'Sale la plataforma entregada: revisar que la factura esté cobrada.'
const RESPUESTA = 'Cobrada por completo; puede salir.'
const COTIZADO = 38940 // lo que cuesta la cotización de ese código en la demostración, y lo que ya se cobró

// 0. Fuera de cámara: Requerimientos pide la revisión de la salida.
{
  const fuera = await entrar('requerimientos')
  await fuera.ir('/vehiculos')
  await fuera.pagina.getByRole('link', { name: PLACA }).click()
  await fuera.pagina.waitForURL(/vehiculos\/[0-9a-f-]{36}/)
  const concepto = fuera.pagina.locator('textarea[name=concepto]')
  if (!(await concepto.count())) {
    console.error('Ese vehículo ya tiene su revisión pedida: corre esta captura sobre un banco recién preparado con salida-de-la-unidad.sql.')
    process.exit(1)
  }
  await concepto.fill(PEDIDO)
  await fuera.pagina.getByRole('button', { name: 'Pedir revisión a Tesorería' }).click()
  await fuera.pagina.getByText('Pedido enviado').first().waitFor({ timeout: 30000 })
  await cerrar()
}

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: COTIZADO }],
  // Lo demás de Cuentas por cobrar trae montos y operaciones que esta tarea no necesita.
  tapar: (p) =>
    p
      .locator('main > div > div, main > div > details')
      .filter({ hasNotText: 'Salidas de vehículos por revisar' })
      .filter({ hasNotText: /^Cuentas por cobrar/ })
      .or(p.getByText(/^Por cobrar: S\//)),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Cuentas por cobrar: arriba, las salidas que esperan su revisión.
await ir('/tesoreria/por-cobrar')
const titulo = pagina.getByText('Salidas de vehículos por revisar', { exact: true })
await titulo.waitFor()
await tomar('01-lista', { entrada: menu.getByRole('link', { name: /^Cuentas por cobrar/ }), tarjeta: cenido(titulo) }, { arriba: titulo })

// 2. El pedido: qué hay que revisar, y lo cobrado del código.
const cobrado = pagina.getByText(/^Cobrado S\//)
await cobrado.waitFor()
await tomar('02-pedido', { pedido: cenido(pagina.getByText(PEDIDO)), cobrado: cenido(cobrado) }, { arriba: titulo })

// 3. La respuesta: el resultado y lo que se comprobó.
const resultado = pagina.locator('select[id^="salida-estado-"]')
await resultado.selectOption({ label: 'Revisada: puede salir' })
const respuesta = pagina.locator('textarea').first()
await respuesta.fill(RESPUESTA)
const responder = pagina.getByRole('button', { name: 'Responder' }).first()
await pagina.locator('h1').first().click()
await tomar('03-respuesta', { resultado: campo(resultado), respuesta: campo(respuesta), responder }, { arriba: titulo })

// 4. Responder: la tarjeta se va de la lista y Requerimientos recibe el aviso (el mensaje de la tarjeta
// dura menos de un cuadro, y no se toma). Se espera a que de verdad salga de la pantalla.
await responder.click()
await pagina.locator('article[data-revision]').waitFor({ state: 'detached', timeout: 30000 })


await cerrar()
console.log(`Capturas de ${formato} listas. Tesorería revisó la salida de ${PLACA}: puede salir.`)
