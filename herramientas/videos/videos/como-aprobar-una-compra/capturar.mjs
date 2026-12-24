/**
 * Las capturas de «Cómo aprobar una compra», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-aprobar-una-compra/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae compras y órdenes de servicio por aprobar.
 * Gerencia abre «Aprobación de compras y servicios», lee la OC-5599-MW (guantes de soldador, compra
 * directa) y la aprueba. Los importes de esa compra los inventa la demostración y se declaran
 * (`montosInventados`); los de las demás tarjetas salen borrosos. Deja la compra aprobada en el
 * banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OC = 'OC-5599-MW'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  montosInventados: [{ moneda: 'PEN', valor: 453.6 }, { moneda: 'PEN', valor: 81.65 }, { moneda: 'PEN', valor: 535.25 }, { moneda: 'PEN', valor: 18.9 }],
  // Solo se ven los importes de la compra que se aprueba; el RUC de los proveedores no es parte de la tarea.
  tapar: (p) =>
    p
      .locator('main :not(:has(*)):not([data-objetivo] *)')
      .filter({ hasText: /S\/\s*-?\d|RUC\s*\d/ })
      .or(p.locator('main [data-objetivo] :not(:has(*))').filter({ hasText: /RUC\s*\d/ }))
      // El icono de «Reporte diario» del menú, cortado por el borde del acercamiento, lo lee la revisión como «$3».
      .or(p.locator('nav[aria-label="Menú principal"] a', { hasText: 'Reporte diario' }).locator('svg').first()),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')

await ir('/compras/aprobacion')
const tarjeta = pagina.locator('main h2', { hasText: OC }).locator('xpath=ancestor::div[contains(@class,"rounded")][1]')
await tarjeta.waitFor()
await tarjeta.evaluate((el) => el.setAttribute('data-objetivo', ''))

// 1. Dónde están las compras que esperan.
const titulo = pagina.locator('main h1')
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Aprobación de compras/ }), titulo }, { arriba: titulo })

// 2. Una compra: quién la pide y para qué.
await tomar('02-compra', { orden: cenido(tarjeta.getByText(OC).first()), motivo: cenido(tarjeta.getByText(/^Por qué sin requerimiento/)) }, { arriba: tarjeta })

// 3. Cuánto cuesta y cómo se paga.
await tomar('03-monto', { monto: cenido(tarjeta.getByText('Monto sin IGV', { exact: true })), pago: cenido(tarjeta.getByText('Pago', { exact: true })) }, { arriba: tarjeta })

// 4. Qué se compra y lo que ya hay en almacén.
await tomar('04-insumo', { insumo: cenido(tarjeta.getByText('GUANTES DE SOLDADOR').first()), almacen: cenido(tarjeta.getByText(/^En almacén: /)) }, { arriba: tarjeta })

// 5. Aprobar o rechazar.
const aprobar = tarjeta.getByRole('button', { name: 'Aprobar', exact: true })
const rechazar = tarjeta.getByRole('button', { name: 'Rechazar', exact: true })
await tomar('05-botones', { aprobar, rechazar }, { arriba: tarjeta })

await aprobar.click()
await tarjeta.locator(`[data-decidida="${OC}"]`).waitFor({ timeout: 20000 })
// 6. Aprobada: la tarjeta lo dice en su sitio, y la orden queda abajo, con su fecha, esperando el recojo.
// Se muestra el resultado.
const fila = pagina.locator('main tr', { hasText: OC }).first()
await fila.waitFor({ timeout: 20000 })
await fila.evaluate((el) => el.setAttribute('data-objetivo', ''))
await tomar(
  '06-aprobada',
  { fila, estado: fila.getByText('Pendiente de recojo', { exact: true }).locator('visible=true').first() },
  { arriba: pagina.getByRole('heading', { name: 'Aprobadas que se pueden anular' }) },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia aprobó ${OC}.`)
