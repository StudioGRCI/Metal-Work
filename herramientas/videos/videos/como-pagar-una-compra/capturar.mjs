/**
 * Las capturas de «Cómo pagar una compra», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-una-compra/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la factura F001-11390 registrada por
 * Contabilidad, vencida y sin pagar. Tesorería la paga entera con su voucher (un PDF inventado
 * aquí) y la ve salir de la caja diaria. El importe de la factura es de la demostración y se declara
 * (`montosInventados`); los demás importes, las cuentas de banco y los números de operación salen
 * borrosos. Deja la factura pagada y un egreso en «BCP soles»: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const FACTURA = 'F001-11390' // de los datos de demostración del banco
const OC = 'OC-5596-MW'
const IMPORTE = 418.9
const OPERACION = '731546' // inventado: seis cifras, para que no parezca un teléfono ni un documento

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: IMPORTE }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [IMPORTE] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjetaDe = (numero) => pagina.locator('main article[id^="factura-"]', { hasText: numero })

// 1. Dónde están las facturas que esperan su pago.
await ir('/tesoreria/por-pagar')
let tarjeta = tarjetaDe(FACTURA)
await tarjeta.waitFor()
const vencido = pagina.locator('main h3, main h2, main p, main div').filter({ hasText: /^Vencido · \d+ facturas?/ }).last()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Cuentas por pagar/ }), vencido: cenido(vencido) }, { arriba: pagina.locator('main h1') })

// 2. La factura: de quién es, cuánto falta y que calza con su OC.
await tomar(
  '02-factura',
  {
    factura: cenido(tarjeta.getByText(new RegExp(FACTURA)).first()),
    calza: tarjeta.getByText('Calza con sus OC', { exact: true }),
    saldo: cenido(tarjeta.getByText(/^Saldo/).first()),
    teToca: tarjeta.getByText('Te toca', { exact: true }),
  },
  { arriba: tarjeta },
)

// 3. Lo que se revisa antes de pagar: la factura, la OC y la cuenta del proveedor.
const documentos = tarjeta.getByRole('link', { name: `Factura ${FACTURA}` }).locator('xpath=ancestor::div[1]')
await tomar('03-documentos', { documentos, registrar: tarjeta.getByRole('button', { name: 'Registrar pago' }) }, { arriba: tarjeta })

// 4. El pago: el día y el importe ya vienen puestos.
await tarjeta.getByRole('button', { name: 'Registrar pago' }).click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const campo = (nombre) => ventana.locator(`[name="${nombre}"]`)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-importe', { dia: campo('fecha'), importe: campo('monto') })

// 5. El número de operación y la cuenta de la que salió.
await campo('referencia').fill(OPERACION)
await campo('caja_id').selectOption({ label: 'BCP soles · soles' })
await campo('caja_id').blur()
await tomar('05-cuenta', { operacion: campo('referencia'), cuenta: campo('caja_id') })

// 6. El voucher, y registrar.
await campo('archivo').setInputFiles({
  name: 'voucher-pago.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['CONSTANCIA DE TRANSFERENCIA (documento de prueba)', `Pago de la factura ${FACTURA} · ${OC}`, 'Banco local de Metal Work: no es un voucher real.']),
})
const registrar = ventana.getByRole('button', { name: 'Registrar el pago' })
const voucher = ventana.getByText('voucher-pago.pdf').first()
await voucher.waitFor()
await registrar.scrollIntoViewIfNeeded()
await tomar('06-voucher', { voucher: cenido(voucher), registrar })
await registrar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 7. Pagada: sale de «por pagar» y queda entre las pagadas, con su voucher.
await tarjetaDe(FACTURA).first().waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
const pagadas = pagina.locator('main').getByText(/^Facturas pagadas \(\d+\)/).first()
await pagadas.scrollIntoViewIfNeeded()
await pagadas.click()
tarjeta = tarjetaDe(FACTURA).locator('visible=true').first()
await tarjeta.waitFor()
await tomar(
  '07-pagada',
  { pagadas: cenido(pagadas), factura: cenido(tarjeta.getByText(new RegExp(FACTURA)).first()), pago: cenido(tarjeta.getByText(/^Pago del/).first()) },
  { arriba: pagadas },
)

// 8. Y el egreso salió solo en la caja diaria.
await ir('/tesoreria/caja-diaria')
const egreso = pagina.locator('main tr', { hasText: FACTURA }).first()
await egreso.waitFor()
await tomar('08-caja', { entrada: menu.getByRole('link', { name: /Caja diaria/ }), egreso }, { arriba: egreso.locator('xpath=ancestor::*[starts-with(@id,"cuenta-")][1]') })

await cerrar()
console.log(`Capturas de ${formato} listas. Factura pagada: ${FACTURA}.`)
