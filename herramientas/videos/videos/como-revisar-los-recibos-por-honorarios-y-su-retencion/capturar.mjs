/**
 * Las capturas de «Cómo revisar los recibos por honorarios y su retención», con la cuenta de
 * prueba de Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-revisar-los-recibos-por-honorarios-y-su-retencion/capturar.mjs horizontal
 *
 * Lo pidió Contabilidad el 2026-12-18 («el registro de recibos por honorarios»). Contabilidad no
 * carga los recibos —los suben Administración y Recursos Humanos, y los paga Tesorería—: los
 * consulta para llevar la retención de cuarta categoría. Sale de la demostración tal como viene,
 * en cualquier momento y sin dejar nada en el banco: por pagar, el E001-31 sin retención; entre
 * los pagados, el E001-27 de la soldadura de la tolva, con su bruto, su retención del 8 % y su
 * neto, su PDF y su voucher; y su subcontrato, con lo recibido, lo retenido y lo pagado.
 * Los tres importes del E001-27 se declaran (`montosInventados`); el RUC de prueba, la cuenta, el
 * número de operación, el código interno y los demás importes salen borrosos.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const SIN_RETENCION = 'E001-31' // por pagar, de la demostración: bruto igual al neto
const RECIBO = 'E001-27' // pagado, de la demostración: el único con retención
const BRUTO = 1800
const RETENCION = 144
const NETO = 1656

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: [BRUTO, RETENCION, NETO].map((valor) => ({ moneda: 'PEN', valor })),
  // El número del subcontrato, en la letra de su título, la revisión lo lee como un DNI: ahí sale borroso.
  tapar: (p) => p.locator('[data-tapar], main h1 .font-mono'),
})
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${NUMEROS_LARGOS}`, dejar: [BRUTO, RETENCION, NETO] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const titulo = pagina.locator('main h1')

// 1. Recibos por honorarios, en las consultas de Contabilidad: los por pagar y los pagados.
await ir('/tesoreria/recibos-por-honorarios')
const porPagar = pagina.locator('main').getByRole('link', { name: /^Por pagar \(\d+\)/ })
const pagados = pagina.locator('main').getByRole('link', { name: /^Pagados \(\d+\)/ })
await pagados.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Recibos por honorarios/ }), pestanas: cenido(pagados.locator('xpath=..')) }, { arriba: titulo })

// 2. Un recibo por pagar: quién lo emitió, su número y fecha, y de qué subcontrato es.
const sinRetencion = pagina.locator(`main li[data-recibo="${SIN_RETENCION}"]`)
await sinRetencion.waitFor({ timeout: 20000 })
if (!(await sinRetencion.getByText(/sin retención/).count())) {
  console.error(`El recibo ${SIN_RETENCION} no está por pagar sin retención: rehaz el banco.`)
  process.exit(1)
}
await tomar(
  '02-por-pagar',
  {
    recibo: sinRetencion,
    numero: cenido(sinRetencion.getByText(new RegExp(`^Recibo ${SIN_RETENCION}`)).first()),
    subcontrato: cenido(sinRetencion.getByText(/^SC-/).first().locator('xpath=ancestor::p[1]')),
    sinRetencion: cenido(sinRetencion.getByText(/sin retención/).first()),
  },
  { arriba: titulo },
)

// 3. Los pagados: el de la soldadura, con su bruto, su retención del 8 % y su neto.
await pagados.click()
await pagina.waitForURL(/ver=pagados/)
const recibo = pagina.locator(`main li[data-recibo="${RECIBO}"]`)
await recibo.waitFor({ timeout: 20000 })
if (!(await recibo.getByText(/^Pagado el/).count()) || !(await recibo.getByText(/retención del/).count())) {
  console.error(`El recibo ${RECIBO} no está pagado con su retención: rehaz el banco.`)
  process.exit(1)
}
await tomar('03-pagados', { pestana: pagados, recibo }, { arriba: titulo })
const importes = recibo.getByText(/retención del/).first()
await tomar('04-retencion', { importes: cenido(importes.locator('xpath=..')), retencion: cenido(importes) }, { arriba: titulo })

// 4. Sus papeles: el PDF del recibo y el voucher del pago.
const verRecibo = recibo.getByRole('link', { name: 'Recibo', exact: true }).or(recibo.getByRole('button', { name: 'Recibo', exact: true })).first()
const verVoucher = recibo.getByRole('link', { name: 'Voucher', exact: true }).or(recibo.getByRole('button', { name: 'Voucher', exact: true })).first()
await tomar('05-papeles', { verRecibo, verVoucher, estado: cenido(recibo.getByText(/^Pagado el/)) }, { arriba: titulo })

// 5. El subcontrato: cuánto se recibió, cuánto se retuvo y cuánto se pagó.
const enlace = recibo.getByRole('link', { name: /^SC-/ }).first()
// Se resalta el recibo entero: un recuadro solo en el enlace pisa el número del recibo de arriba
// («E001-27»), y la revisión lo lee como el importe «001.27».
await tomar('06-subcontrato', { enlace, recibo }, { arriba: titulo })
await enlace.click()
await pagina.waitForURL(/\/subcontratos\/[0-9a-f-]{36}$/)
await pagina.waitForLoadState('networkidle')
const cuentas = pagina.locator('dl[data-cuentas]')
await cuentas.waitFor()
const dato = (rotulo) => cuentas.getByText(rotulo, { exact: false }).first().locator('xpath=ancestor::div[1]')
await tomar('07-como-va', { cuentas, recibido: dato('Recibido'), retenido: dato('Retenido'), pagado: dato('Pagado por Tesorería') })

await cerrar()
console.log(`Capturas de ${formato} listas. Contabilidad revisó los recibos ${SIN_RETENCION} y ${RECIBO}.`)
