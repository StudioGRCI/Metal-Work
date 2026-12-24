/**
 * Las capturas de «Cómo llevar el control documental de una OS», con la cuenta de prueba de
 * Logística (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-llevar-el-control-documental-de-una-os/capturar.mjs horizontal
 *
 * Entrega 4 de Administración (PR 377): cada OS dice la cuenta del proveedor y en qué va cada
 * documento (OS aprobada, conformidad del ingeniero supervisor, factura, guía, informe y voucher
 * de la detracción). Logística abre la OS-412-MW de la demostración, marca que la guía no aplica y
 * adjunta el acta de conformidad (un PDF de prueba). Montos, códigos y número de cuenta salen
 * borrosos. Deja la marca y el acta en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OS = 'OS-412-MW' // de los datos de demostración del banco: aprobada, en ejecución, afecta a detracción

const hecho = enLaBaseDelBanco(
  `select count(*) from documentos_orden_servicio d join ordenes_servicio o on o.id = d.orden_servicio_id where o.numero = '${OS}' and d.tipo = 'CONFORMIDAD'`,
)
if (hecho !== '0') throw new Error(`La ${OS} ya tiene su conformidad: rehacer el banco antes de capturar.`)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera)
const fila = pagina.locator(`[data-servicio="${OS}"]`).first()
const control = fila.locator(`[data-control-documental="${OS}"]`)
const punto = (clave) => fila.locator(`[data-punto-documental="${clave}"]`)

// 1. Logística › Órdenes de servicio.
await ir('/compras/servicios')
await fila.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Órdenes de servicio' }),
})

// 2. La fila: la cuenta del proveedor y el resumen de documentos.
await pagina.mouse.move(0, 0)
await tomar('02-fila', {
  numero: cenido(fila.getByText(OS, { exact: true }).first(), { margenVertical: -4 }),
  cuenta: cenido(fila.getByText(/SCOTIABANK/).first(), { margenVertical: -4 }),
  resumen: control.locator('summary'),
}, { arriba: fila })

// 3. El control: lo que está y lo que falta.
await control.locator('summary').click()
await punto('guia').waitFor()
await pagina.mouse.move(0, 0)
await tomar('03-control', {
  aprobada: punto('aprobada'),
  conformidad: punto('conformidad'),
  guia: punto('guia'),
  detraccion: punto('detraccion'),
}, { arriba: fila })

// 4. La guía no aplica a este servicio: se marca.
await punto('guia').locator('[data-marcar-no-aplica="GUIA"]').click()
await fila.locator('[data-punto-documental="guia"][data-estado="NO_APLICA"]').waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('04-no-aplica', { guia: punto('guia'), resumen: control.locator('summary') }, { arriba: fila })

// 5. El acta de conformidad, con «Adjuntar documento».
const adjuntar = fila.locator(`[data-adjuntar-documento-servicio="${OS}"]`)
await adjuntar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await ventana.locator('select[name="tipo"]').selectOption('CONFORMIDAD')
await ventana.locator('input[type="file"][name="archivo"]').setInputFiles({
  name: `Acta de conformidad ${OS}.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([`ACTA DE CONFORMIDAD DEL SERVICIO ${OS}`, 'Pintado al horno de los guardafangos del furgón', 'Conforme: ingeniero supervisor', 'Documento de prueba del banco local de Metal Work.']),
})
await ventana.locator('select[name="tipo"]').blur()
await tomar('05-adjuntar', {
  tipo: ventana.locator('select[name="tipo"]').locator('xpath=ancestor::*[.//label][1]'),
  archivo: ventana.locator('input[type="file"][name="archivo"]').locator('xpath=ancestor::*[.//label][1]'),
  boton: ventana.getByRole('button', { name: 'Adjuntar', exact: true }),
})

// 6. La conformidad ya está.
await ventana.getByRole('button', { name: 'Adjuntar', exact: true }).click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
await fila.locator('[data-punto-documental="conformidad"][data-estado="TIENE"]').waitFor({ timeout: 30000 })
if (!(await control.evaluate((d) => d.open))) await control.locator('summary').click()
await pagina.mouse.move(0, 0)
await tomar('06-conformidad', { conformidad: punto('conformidad'), resumen: control.locator('summary') }, { arriba: fila })

await cerrar()
console.log(`Capturas de ${formato} listas. Logística marcó la guía que no aplica y adjuntó la conformidad de la ${OS}.`)
