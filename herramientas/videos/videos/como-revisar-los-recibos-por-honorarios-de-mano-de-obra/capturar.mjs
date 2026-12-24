/**
 * Las capturas de «Cómo revisar los recibos por honorarios de mano de obra», con la cuenta de
 * prueba de Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-revisar-los-recibos-por-honorarios-de-mano-de-obra/capturar.mjs horizontal
 *
 * Es el último de los cinco videos del subcontrato de mano de obra. Va solo, sobre un banco recién
 * preparado, o después de `como-pagar-el-recibo-de-un-subcontrato-de-mano-de-obra`: si el recibo
 * E001-25 del soldador no está pagado, cada puesto hace su paso fuera de cámara
 * (`scripts/mano-de-obra-de-prueba.mjs`).
 *
 * En este video Contabilidad no registra nada: consulta (el recibo que falta lo carga en
 * `como-cargar-el-recibo-por-honorarios-que-falta`). Encuentra el recibo entre los pagados, con su marca
 * «Mano de obra», su bruto, su retención y su neto, su PDF y su voucher, y abre el subcontrato
 * para ver cuánto se recibió, se retuvo y se pagó. Los tres importes del recibo son los
 * inventados de los videos anteriores y se declaran (`montosInventados`); el RUC, la cuenta y
 * los demás importes salen borrosos. No deja nada nuevo en el banco.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'
import { reciboDeManoDeObraPagado, RECIBO as DEL_SOLDADOR } from '../../scripts/mano-de-obra-de-prueba.mjs'

const formato = formatoPedido()
const RECIBO = DEL_SOLDADOR.numero // el del soldador: lo subió Recursos Humanos y lo pagó Tesorería
const { neto: NETO, bruto: BRUTO, retencion: RETENCION } = DEL_SOLDADOR
await reciboDeManoDeObraPagado(formato)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: [NETO, BRUTO, RETENCION].map((valor) => ({ moneda: 'PEN', valor })),
  // El número del subcontrato, en la letra de su título, la revisión lo lee como un DNI: ahí sale borroso.
  tapar: (p) => p.locator('[data-tapar], main h1 .font-mono'),
})
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b`, dejar: [NETO, BRUTO, RETENCION] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const recibo = pagina.locator(`main li[data-recibo="${RECIBO}"]`)

// 1. El menú: «Consultas» nace plegado. Se abre y ahí está Recibos por honorarios.
await ir('/')
const consultas = menu.locator('[data-grupo="Consultas"]')
const cabecera = consultas.getByRole('button', { name: 'Consultas' })
if ((await cabecera.getAttribute('aria-expanded')) === 'true') throw new Error('«Consultas» ya no nace plegado en el menú de Contabilidad: revisar el guion.')
await tomar('00-menu', { consultas: cabecera })
await cabecera.click()
await consultas.getByRole('link', { name: /Recibos por honorarios/ }).click()
await pagina.waitForURL(/recibos-por-honorarios/)
await pagina.waitForLoadState('networkidle')
await pagina.mouse.move(0, 0)

// 2. Recibos por honorarios: los que esperan y los pagados.
const pagados = pagina.locator('main').getByRole('link', { name: /^Pagados \(\d+\)/ })
await pagados.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Recibos por honorarios/ }), porPagar: pagina.locator('main').getByRole('link', { name: /^Por pagar \(\d+\)/ }), pagados }, { arriba: pagina.locator('main h1') })

// 3. Los pagados: el del soldador, con su marca «Mano de obra».
await pagados.click()
await pagina.waitForURL(/ver=pagados/)
await recibo.waitFor({ timeout: 20000 })
const manoDeObra = recibo.getByText('Mano de obra', { exact: true }).first()
if (!(await manoDeObra.count()) || !(await recibo.getByText(/^Pagado el/).count())) {
  console.error(`El recibo ${RECIBO} no está pagado o no trae «Mano de obra»: corre antes las cuatro capturas anteriores.`)
  process.exit(1)
}
await tomar('02-pagado', { recibo, manoDeObra: cenido(manoDeObra) }, { arriba: pagina.locator('main h1') })

// 4. Sus importes: el bruto, la retención y el neto que pagó Tesorería.
await tomar('03-importes', { importes: cenido(recibo.locator('p.tabular.font-semibold').first().locator('xpath=..')), recibo }, { arriba: pagina.locator('main h1') })

// 5. Sus papeles: el PDF del recibo y el voucher del pago.
const verRecibo = recibo.getByRole('link', { name: 'Recibo', exact: true }).or(recibo.getByRole('button', { name: 'Recibo', exact: true })).first()
const verVoucher = recibo.getByRole('link', { name: 'Voucher', exact: true }).or(recibo.getByRole('button', { name: 'Voucher', exact: true })).first()
await tomar('04-papeles', { verRecibo, verVoucher, estado: cenido(recibo.getByText(/^Pagado el/)) }, { arriba: pagina.locator('main h1') })

// 6. El subcontrato: cuánto se recibió, cuánto se retuvo y cuánto se pagó.
const enlace = recibo.getByRole('link', { name: /^SC-/ }).first()
await tomar('05-subcontrato', { enlace }, { arriba: pagina.locator('main h1') })
await enlace.click()
await pagina.waitForURL(/\/subcontratos\/[0-9a-f-]{36}$/)
await pagina.waitForLoadState('networkidle')
const cuentas = pagina.locator('dl[data-cuentas]')
await cuentas.waitFor()
const dato = (rotulo) => cuentas.getByText(rotulo, { exact: false }).first().locator('xpath=ancestor::div[1]')
await tomar('06-como-va', { cuentas, retenido: dato('Retenido'), pagado: dato('Pagado por Tesorería') })

await cerrar()
console.log(`Capturas de ${formato} listas. Contabilidad revisó el recibo ${RECIBO}.`)
