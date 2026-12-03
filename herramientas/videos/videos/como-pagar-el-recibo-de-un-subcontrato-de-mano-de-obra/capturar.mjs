/**
 * Las capturas de «Cómo pagar el recibo de un subcontrato de mano de obra», con la cuenta de
 * prueba de Tesorería (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-el-recibo-de-un-subcontrato-de-mano-de-obra/capturar.mjs horizontal
 *
 * Es el cuarto de los cinco videos del subcontrato de mano de obra: va después de
 * `como-cargar-el-recibo-de-un-subcontrato-de-mano-de-obra`, sobre el mismo banco. El recibo
 * E001-25 del soldador, que subió Recursos Humanos, espera su pago con la insignia «Mano de obra».
 *
 * Tesorería lo paga de verdad por su neto, con su voucher (un PDF inventado aquí), lo ve entre
 * los pagados y encuentra el egreso en la caja diaria. El neto, el bruto y la retención del
 * recibo son los inventados del video anterior y se declaran (`montosInventados`); el RUC y la
 * cuenta del soldador y los demás importes salen borrosos. Deja el recibo pagado y un egreso en
 * «BCP soles»; el video de Contabilidad va después.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const RECIBO = 'E001-25' // el que subió Recursos Humanos en el video anterior
const NETO = 1656
const BRUTO = 1800
const RETENCION = 144
const OPERACION = '527318' // inventado: seis cifras, para que no parezca un teléfono ni un documento
const CUENTA = 'BCP soles · soles'

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [NETO, BRUTO, RETENCION].map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b`, dejar: [NETO, BRUTO, RETENCION] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const recibo = pagina.locator(`main li[data-recibo="${RECIBO}"]`)

// 1. Los recibos que esperan su pago: el del soldador llegó con su aviso.
await ir('/tesoreria/recibos-por-honorarios')
await recibo.waitFor()
const manoDeObra = recibo.getByText('Mano de obra', { exact: true }).first()
if (!(await manoDeObra.count())) {
  console.error(`El recibo ${RECIBO} no trae «Mano de obra»: corre antes las capturas de Recursos Humanos y de Producción.`)
  process.exit(1)
}
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Recibos por honorarios/ }), recibo }, { arriba: pagina.locator('main h1') })

// 2. El recibo: de quién es, que es de mano de obra, de qué subcontrato y su neto.
const registrar = recibo.getByRole('button', { name: 'Registrar pago' })
await tomar(
  '02-recibo',
  {
    manoDeObra: cenido(manoDeObra),
    subcontrato: recibo.getByRole('link', { name: /^SC-/ }).first(),
    // El neto con su renglón del bruto y la retención.
    neto: cenido(recibo.locator('p.tabular.font-semibold').first().locator('xpath=..')),
    registrar,
  },
  { arriba: recibo },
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
