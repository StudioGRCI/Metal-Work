/**
 * Las capturas de «Cómo anular un cobro mal registrado», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-anular-un-cobro-mal-registrado/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: usa la factura E001-9419 de la demostración, que ya trae un cobro a
 * cuenta (S/ 15,000.00). Fuera de cámara, Tesorería le registra el saldo (S/ 14,500.00) y la deja
 * cobrada. El cuento del video: el primer cobro era de otra factura. En cámara, el sistema explica que
 * primero se anula el que la dejó cobrada; se anulan los dos en ese orden y se vuelve a registrar el que
 * sí entró, a cuenta. Los tres importes son de la demostración y se declaran (`montosInventados`); los
 * demás, los números de operación y los códigos internos salen borrosos. No va detrás de
 * `como-registrar-un-cobro`, que cobra esa misma factura.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const FACTURA = 'E001-9419' // de los datos de demostración del banco
const PRIMERO = 15000 // el cobro a cuenta que trae la demostración
const SEGUNDO = 14500 // el saldo
const TOTAL = PRIMERO + SEGUNDO
const OPERACION = '582417' // inventado: seis cifras, para que no parezca un teléfono ni un documento
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'

const comoEsta = enLaBaseDelBanco(
  `select string_agg(c.monto::int || case when c.cancela then 'c' else '' end, ',' order by c.creado_en)
     from cobros_factura_venta c join facturas_venta f on f.id = c.factura_id where f.numero = '${FACTURA}'`,
)
if (comoEsta !== String(PRIMERO)) throw new Error(`La factura ${FACTURA} no está como la trae la demostración (${comoEsta}): rehacer el banco antes de capturar.`)

const enFactura = (pagina) => pagina.locator(`main article[data-factura="${FACTURA}"]`)
const voucher = () => ({
  name: 'voucher-deposito.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['CONSTANCIA DE DEPOSITO (documento de prueba)', `Cobro de la factura ${FACTURA}`, 'Banco local de Metal Work: no es un voucher real.']),
})
/** Llena «Registrar cobro» de la factura, sin enviarlo. */
async function llenarElCobro(pagina, cancela) {
  await enFactura(pagina).getByRole('button', { name: 'Registrar cobro' }).click()
  const v = pagina.locator(VENTANA)
  await v.waitFor()
  // Como lo escribe la persona, sin decimales: en movimiento, la revisión se come un cero de «14500.00».
  await v.locator('[name="monto"]').fill(String(SEGUNDO))
  await v.locator('[name="cancela"]').selectOption({ label: cancela })
  await v.locator('[name="operacion"]').fill(OPERACION)
  await v.locator('[name="caja_id"]').selectOption({ label: 'BCP soles · soles' })
  await v.locator('[name="archivo"]').setInputFiles(voucher())
  await v.getByText('voucher-deposito.pdf').first().waitFor()
  await pagina.evaluate(() => document.activeElement?.blur())
  return v
}

// Fuera de cámara: Tesorería cobra el saldo y la factura queda cobrada, contando el primer cobro.
{
  const { pagina, ir, contexto } = await entrar('tesoreria', formato)
  await ir('/tesoreria/por-cobrar')
  const v = await llenarElCobro(pagina, 'Sí, queda cobrada')
  await v.getByRole('button', { name: 'Registrar el cobro' }).click()
  await v.waitFor({ state: 'detached', timeout: 30000 })
  await contexto.close()
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [PRIMERO, SEGUNDO, TOTAL].map((valor) => ({ moneda: 'PEN', valor })),
  // El importe tachado de un cobro anulado: la raya cruza sus cifras y la revisión lee otro («14,509»).
  tapar: (p) => p.locator('[data-tapar], article .line-through .font-medium'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [PRIMERO, SEGUNDO, TOTAL] })
const v = pagina.locator(VENTANA)
const factura = enFactura(pagina)
const cobro = (n) => factura.locator('ol > li').nth(n)
const quieta = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}
const anular = (n) => cobro(n).getByRole('button', { name: 'Anular' })
/** Escribe el motivo, toma la ventana y anula. */
async function anularCon(n, motivo, captura) {
  await anular(n).click()
  await v.waitFor()
  await v.locator('textarea[name="motivo"]').fill(motivo)
  await quieta()
  await tomar(captura, {
    titulo: cenido(v.locator('h2').first().locator('xpath=..')),
    motivo: v.locator('textarea[name="motivo"]'),
    anular: v.getByRole('button', { name: 'Anular', exact: true }),
  })
  await v.getByRole('button', { name: 'Anular', exact: true }).click()
  await v.waitFor({ state: 'detached', timeout: 30000 })
  await cobro(n).getByText(/^Anulado:/).waitFor({ timeout: 30000 })
  await quieta()
}

// 1. Cuentas por cobrar › «Cobradas (N)»: ahí está la factura, con sus dos cobros.
await ir('/tesoreria/por-cobrar')
const cobradas = pagina.locator('main').getByText(/^(Cobradas \(\d+\)|Las últimas \d+ cobradas)/).first()
await cobradas.waitFor()
await tomar('01-entrada', { cobradas: cenido(cobradas), entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Cuentas por cobrar/ }) })
await cobradas.click()
await factura.waitFor()
await quieta()
await tomar('02-cobrada', {
  factura: cenido(factura.locator('p').first()),
  cobros: cenido(factura.locator('ol')),
  primero: cenido(cobro(0), { margenVertical: 2 }),
  anularPrimero: anular(0),
  segundo: cenido(cobro(1), { margenVertical: 2 }),
  anularSegundo: anular(1),
})

// 2. El primero no se puede anular todavía: la ventana dice cuál va antes.
await anular(0).click()
await v.waitFor()
await quieta()
await tomar('03-primero-no', { dice: cenido(v.locator('h2').first().locator('xpath=..')), cerrar: v.getByRole('button', { name: 'Cerrar' }).last() })
await v.getByRole('button', { name: 'Cerrar' }).last().click()
await v.waitFor({ state: 'detached' })

// 3. Se anula el que la dejó cobrada, y la factura vuelve a «Por cobrar».
await anularCon(1, 'El primer cobro era de otra factura: se corrige.', '04-anular-segundo')
await factura.locator('[data-saldo-de-la-factura]').getByText(/Saldo/).waitFor()
await factura.scrollIntoViewIfNeeded()
await tomar('05-por-cobrar', {
  factura: cenido(factura.locator('p').first()),
  saldo: cenido(factura.locator('[data-saldo-de-la-factura]')),
  primero: cenido(cobro(0), { margenVertical: 2 }),
  anularPrimero: anular(0),
  segundo: cenido(cobro(1), { margenVertical: 2 }),
})

// 4. Ahora sí, el primero.
await anularCon(0, 'El depósito era de otra factura del mismo cliente.', '06-anular-primero')
await tomar('07-sin-cobros', {
  saldo: cenido(factura.locator('[data-saldo-de-la-factura]')),
  registrar: factura.getByRole('button', { name: 'Registrar cobro' }),
  cobros: cenido(factura.locator('ol')),
})

// 5. Se registra otra vez lo que de verdad entró: a cuenta.
await llenarElCobro(pagina, 'No, es a cuenta')
const campo = (nombre) => v.locator(`[name="${nombre}"]`)
await tomar('08-registrar', { importe: campo('monto'), cancela: campo('cancela'), queda: cenido(v.locator('[data-lo-que-queda]')), operacion: campo('operacion'), cuenta: campo('caja_id') })
const registrar = v.getByRole('button', { name: 'Registrar el cobro' })
await registrar.scrollIntoViewIfNeeded()
await tomar('09-voucher', { voucher: cenido(v.getByText('voucher-deposito.pdf').first()), registrar })
await registrar.click()
await v.waitFor({ state: 'detached', timeout: 30000 })
await cobro(2).waitFor({ timeout: 30000 })
await quieta()
await tomar('10-corregida', {
  saldo: cenido(factura.locator('[data-saldo-de-la-factura]')),
  factura: cenido(factura.locator('p').first()),
  cobros: cenido(factura.locator('ol')),
  nuevo: cenido(cobro(2), { margenVertical: 2 }),
  servicios: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Pagos de servicio/ }),
  activos: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Control de activos/ }),
})

await cerrar()
console.log(`Capturas de ${formato} listas. La factura ${FACTURA} quedó con un solo cobro vigente.`)
