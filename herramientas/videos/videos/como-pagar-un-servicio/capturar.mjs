/**
 * Las capturas de «Cómo pagar un servicio», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-un-servicio/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la OS-409-MW conforme, con su factura y
 * con la detracción depositada. Tesorería le paga el resto al proveedor con su voucher (un PDF
 * inventado aquí) y la orden queda pagada. El total, la detracción y lo que va al proveedor son de
 * la demostración y se declaran (`montosInventados`); los demás importes, el RUC, las cuentas de
 * banco y los números de operación salen borrosos. Deja la orden pagada y un egreso en «BCP
 * soles»: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OS = 'OS-409-MW' // de los datos de demostración del banco
const TOTAL = 1557.6
const DETRACCION = 156
const AL_PROVEEDOR = 1401.6
const OPERACION = '660913' // inventado: seis cifras, para que no parezca un teléfono ni un documento

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: TOTAL }, { moneda: 'PEN', valor: DETRACCION }, { moneda: 'PEN', valor: AL_PROVEEDOR }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [TOTAL, DETRACCION, AL_PROVEEDOR] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjetaDe = (numero) => pagina.locator(`main article[data-servicio="${numero}"]`).locator('visible=true').first()

// 1. Dónde están las órdenes de servicio que esperan su pago.
await ir('/tesoreria/pagos-de-servicio')
let tarjeta = tarjetaDe(OS)
await tarjeta.waitFor()
const titulo = pagina.locator('main').getByText('Por pagar', { exact: true }).first()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Pagos de servicio/ }), lista: cenido(titulo) }, { arriba: pagina.locator('main h1') })

// 2. La orden: conforme, con su factura y su detracción.
await tomar(
  '02-orden',
  {
    orden: cenido(tarjeta.getByText(OS, { exact: true }).first()),
    conforme: tarjeta.getByText('Conforme', { exact: true }).first(),
    detraccion: tarjeta.getByText(/^Detracción \d+ %:/).first(),
    factura: tarjeta.getByRole('link', { name: /^Factura / }).first(),
  },
  { arriba: tarjeta },
)

// 3. Cuánto falta: la detracción ya está depositada, falta lo del proveedor.
await tomar(
  '03-falta',
  {
    falta: cenido(tarjeta.getByText(/^Falta S\//).first()),
    total: cenido(tarjeta.getByText(/^Total S\//).first()),
    depositada: cenido(tarjeta.getByText(/^Detracción depositada/).first()),
    teToca: tarjeta.getByText('Te toca', { exact: true }),
  },
  { arriba: tarjeta },
)

// 4. Qué se paga: al proveedor o la detracción.
await tarjeta.getByRole('button', { name: 'Registrar pago' }).click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const campo = (nombre) => ventana.locator(`[name="${nombre}"]`)
// La lista dice «(falta S/ 1,401.60)» y la revisión, al leerla, se comía el «1,» y veía otro importe: con un
// píxel más entre palabras la lee entera. No cambia lo que dice ni se nota a la vista.
await campo('destino').evaluate((el) => {
  el.style.wordSpacing = '1px'
})
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-que-pagas', { destino: campo('destino'), resumen: cenido(ventana.getByText(/Falta pagar/).first()) })

// 5. El importe, y si con este pago la orden queda pagada.
await tomar('05-importe', { importe: campo('monto'), cancela: campo('cancela') })

// 6. El número de operación y la cuenta de la que salió.
await campo('operacion').fill(OPERACION)
await campo('caja_id').selectOption({ label: 'BCP soles · soles' })
await campo('caja_id').blur()
await campo('caja_id').scrollIntoViewIfNeeded()
await tomar('06-cuenta', { operacion: campo('operacion'), cuenta: campo('caja_id') })

// 7. El voucher, y registrar.
await campo('archivo').setInputFiles({
  name: 'voucher-pago.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['CONSTANCIA DE TRANSFERENCIA (documento de prueba)', `Pago al proveedor de la ${OS}`, 'Banco local de Metal Work: no es un voucher real.']),
})
const registrar = ventana.getByRole('button', { name: 'Registrar el pago' })
const voucher = ventana.getByText('voucher-pago.pdf').first()
await voucher.waitFor()
await registrar.scrollIntoViewIfNeeded()
await tomar('07-voucher', { voucher: cenido(voucher), registrar })
await registrar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 8. Pagada: sale de «por pagar» y queda entre las pagadas.
await pagina.waitForTimeout(1500)
const pagados = pagina.locator('main').getByText(/^Pagad[oa]s \(\d+\)/).first()
await pagados.scrollIntoViewIfNeeded()
await pagados.click()
tarjeta = tarjetaDe(OS)
await tarjeta.waitFor()
await tomar(
  '08-pagada',
  {
    pagados: cenido(pagados),
    orden: cenido(tarjeta.getByText(OS, { exact: true }).first()),
    pago: cenido(tarjeta.getByText(new RegExp(`op\\. ${OPERACION}`)).first()),
  },
  { arriba: pagados },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Orden de servicio pagada: ${OS}.`)
