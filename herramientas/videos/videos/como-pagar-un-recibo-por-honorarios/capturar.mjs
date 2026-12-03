/**
 * Las capturas de «Cómo pagar un recibo por honorarios», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-un-recibo-por-honorarios/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae el recibo E001-31, del subcontrato de la
 * instalación eléctrica de un furgón, por pagar. Tesorería lo paga de verdad por su neto, con su
 * voucher (un PDF inventado aquí), lo ve entre los pagados y encuentra el egreso en la caja diaria.
 * El neto del recibo y el total por pagar son de la demostración y se declaran
 * (`montosInventados`); el RUC y la cuenta del subcontratista, el código interno y los demás
 * importes salen borrosos. Deja el recibo pagado y un egreso en «BCP soles»: rehacer el banco antes
 * de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const RECIBO = 'E001-31' // de los datos de demostración del banco
const NETO = 1200
const POR_PAGAR = 1800 // los dos recibos que esperan
const OPERACION = '438276' // inventado: seis cifras, para que no parezca un teléfono ni un documento
const CUENTA = 'BCP soles · soles'

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [NETO, POR_PAGAR].map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [NETO, POR_PAGAR]})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const recibo = pagina.locator(`main li[data-recibo="${RECIBO}"]`)

// 1. Los recibos que esperan su pago.
await ir('/tesoreria/recibos-por-honorarios')
await recibo.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Recibos por honorarios/ }), total: pagina.locator('[data-total-por-pagar]') }, { arriba: pagina.locator('main h1') })

// 2. El recibo: de quién es, de qué subcontrato y su neto.
const registrar = recibo.getByRole('button', { name: 'Registrar pago' })
await tomar(
  '02-recibo',
  {
    recibo,
    // El neto con su renglón del bruto: el recuadro del neto solo pisaba el bruto, y la revisión leía otro importe.
    neto: cenido(recibo.locator('p.tabular.font-semibold').first().locator('xpath=..')),
    ver: recibo.getByText('Recibo', { exact: true }).first(),
    registrar,
  },
  { arriba: pagina.locator('main h1') },
)

// 3. El pago: el día, la operación y la cuenta de la que salió.
await registrar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const campo = (nombre) => ventana.locator(`[name="${nombre}"]`)
await campo('operacion').fill(OPERACION)
await campo('caja_id').selectOption({ label: CUENTA })
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-datos', { dia: campo('fecha_pago'), operacion: campo('operacion'), cuenta: campo('caja_id') })

// 4. El voucher, y registrar.
await campo('archivo').setInputFiles({
  name: 'voucher-recibo.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['CONSTANCIA DE TRANSFERENCIA (documento de prueba)', `Pago del recibo por honorarios ${RECIBO}`, 'Banco local de Metal Work: no es un voucher real.']),
})
const guardar = ventana.getByRole('button', { name: 'Registrar el pago' })
const voucher = ventana.getByText('voucher-recibo.pdf').first()
await voucher.waitFor()
await guardar.scrollIntoViewIfNeeded()
await tomar('04-voucher', { voucher: cenido(voucher), guardar })
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 5. Pagado: pasa a los pagados, con su voucher.
const pagados = pagina.locator('main').getByRole('link', { name: /^Pagados \(\d+\)/ })
await pagados.waitFor({ timeout: 20000 })
await pagados.click()
await pagina.waitForURL(/ver=pagados/)
await recibo.getByText(/^Pagado el/).waitFor({ timeout: 20000 })
await tomar('05-pagado', { pagados, recibo, estado: cenido(recibo.getByText(/^Pagado el/)) }, { arriba: pagina.locator('main h1') })

// 6. El egreso ya está en la caja diaria.
await ir('/tesoreria/caja-diaria')
const egreso = pagina.locator('main tr').filter({ hasText: OPERACION }).first()
await egreso.waitFor({ timeout: 20000 })
await tomar('06-caja', { entrada: menu.getByRole('link', { name: /Caja diaria/ }), egreso }, { arriba: egreso })

await cerrar()
console.log(`Capturas de ${formato} listas. Recibo pagado: ${RECIBO}.`)
