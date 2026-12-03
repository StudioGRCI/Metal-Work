/**
 * Las capturas de «Cómo cargar el recibo de un subcontrato de mano de obra», con la cuenta de
 * prueba de Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cargar-el-recibo-de-un-subcontrato-de-mano-de-obra/capturar.mjs horizontal
 *
 * Es el tercero de los cinco videos del subcontrato de mano de obra: va después de
 * `como-reportar-el-avance-de-un-subcontrato-de-mano-de-obra`, sobre el mismo banco. El
 * subcontrato del soldador ya tiene el avance que reportó Producción.
 *
 * Recursos Humanos ve ese avance en su lista, abre el subcontrato y sube el recibo por
 * honorarios del soldador (un PDF inventado aquí). El recibo pasa de S/ 1,500 y lleva
 * retención: su bruto, su retención y su neto son inventados y se declaran
 * (`montosInventados`); lo pactado, los demás importes, el RUC y la cuenta salen borrosos.
 * Deja el recibo E001-25 por pagar, que es el que paga Tesorería en el video que sigue.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const SOLDADOR = 'LUIS ROJAS PRUEBA'
const RECIBO = 'E001-25'
const BRUTO = 1800
const RETENCION = 144 // el 8 %
const NETO = 1656
const CONCEPTO = 'Primer avance de la soldadura de la plataforma'

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: [BRUTO, RETENCION, NETO].map((valor) => ({ moneda: 'PEN', valor })),
  // El número del subcontrato, en la letra de su título, la revisión lo lee como un DNI: ahí sale borroso.
  tapar: (p) => p.locator('[data-tapar], main h1 .font-mono'),
})
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b`, dejar: [BRUTO, RETENCION, NETO] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.locator('[role="dialog"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. La lista: el avance que reportó Producción ya está en el subcontrato del soldador.
await ir('/rrhh/subcontratos')
const fila = pagina.locator('main tr').filter({ hasText: SOLDADOR }).first()
await fila.waitFor()
const reportado = fila.getByText(/Lo reportó el área de Producción/)
if (!(await reportado.count())) {
  console.error('El subcontrato del soldador todavía no tiene avance: corre antes la captura del supervisor de Producción.')
  process.exit(1)
}
await tomar('01-avance', { entrada: menu.getByRole('link', { name: /^Subcontratos/ }), fila, avance: cenido(reportado) })

// 2. El subcontrato, con el avance del área y el botón del recibo.
await fila.getByRole('link', { name: /^SC-/ }).first().click()
await pagina.waitForURL(/\/rrhh\/subcontratos\/[0-9a-f-]{36}$/)
await pagina.waitForLoadState('networkidle')
const subir = pagina.locator('[data-subir-recibo]')
const avance = pagina.locator('[data-avance]').first()
await avance.waitFor()
await tomar('02-subcontrato', { avance, subir })

// 3. El recibo: su número, su concepto y su total en bruto.
await subir.click()
await ventana.waitFor()
await ventana.locator('input[name="numero"]').fill(RECIBO)
await ventana.locator('input[name="concepto"]').fill(CONCEPTO)
await ventana.locator('input[name="monto_bruto"]').fill(String(BRUTO))
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-recibo', {
  numero: campo(ventana.locator('input[name="numero"]')),
  concepto: campo(ventana.locator('input[name="concepto"]')),
  bruto: campo(ventana.locator('input[name="monto_bruto"]')),
})

// 4. La retención: pasa de S/ 1,500, la casilla ya viene marcada y dice cuánto paga Tesorería.
const casilla = ventana.getByText(/^Lleva retención del/).locator('xpath=ancestor::label[1]')
const cuentas = ventana.locator('dl').filter({ hasText: 'Tesorería paga' })
await cuentas.scrollIntoViewIfNeeded()
await tomar('04-retencion', { casilla, cuentas })

// 5. El PDF del recibo, y registrar.
await ventana.locator('input[type="file"]').setInputFiles({
  name: 'recibo-por-honorarios.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['RECIBO POR HONORARIOS (documento de prueba)', `Recibo ${RECIBO} · ${CONCEPTO}`, 'Banco local de Metal Work: no es un recibo real.']),
})
const adjunto = ventana.getByText('recibo-por-honorarios.pdf').first()
await adjunto.waitFor()
const registrar = ventana.getByRole('button', { name: 'Registrar recibo' })
await registrar.scrollIntoViewIfNeeded()
await tomar('05-adjunto', { adjunto: cenido(adjunto), registrar })
await registrar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })

// 6. Registrado: queda por pagar, y Tesorería ya lo tiene en su lista.
const recibo = pagina.locator(`[data-recibo="${RECIBO}"]`)
await recibo.waitFor({ timeout: 20000 })
const estado = recibo.getByText('Por pagar').first()
await estado.waitFor()
await tomar('06-por-pagar', { recibo, estado: cenido(estado) }, { arriba: recibo })

await cerrar()
console.log(`Capturas de ${formato} listas. Recursos Humanos subió el recibo ${RECIBO} de ${SOLDADOR}: queda por pagar.`)
