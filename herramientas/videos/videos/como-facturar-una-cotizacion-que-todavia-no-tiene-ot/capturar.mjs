/**
 * Las capturas de «Cómo facturar una cotización que todavía no tiene OT», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 * Regla 2 del plan de áreas conectadas (entrega 6A): Contabilidad ya no espera a que Administración
 * cargue la OT para facturar contra la cotización aprobada. La factura entra sin código interno y lo
 * toma sola cuando Administración carga la OT; a Administración le queda el pendiente en «Entre áreas».
 *
 * Fuera de cámara, Ventas sube una cotización INVENTADA de una cama baja para un cliente de los datos de
 * demostración y Gerencia la aprueba. Nadie carga su OT. En cámara, Contabilidad registra su factura, con
 * un PDF también inventado. Deja la factura sin código: de ahí parte «Cómo cargar la OT de una cotización
 * ya facturada», de Administración, que se captura después.
 *
 * El RUC del cliente de demostración, que la tarjeta de Facturación muestra, sale borroso. Los montos son
 * inventados y se declaran abajo con las mismas constantes con que se escriben.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = '9061-2026' // inventado: una cotización que la demostración no usa
const CLIENTE = 'TRANSPORTES ANDINOS S.A.C.' // de los datos de demostración del banco
const MONEDA = 'PEN'
// Inventado, sin IGV. Con IGV da S/ 52,864.00: sin dos cifras iguales seguidas en la parte entera, que el OCR de la revisión junta en una.
const TOTAL = 44800
const TOTAL_CON_IGV = Math.round(TOTAL * 118) / 100
const dinero = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const FACTURA = 'E001-9061'

const pdf = (name, lineas) => ({ name, mimeType: 'application/pdf', buffer: pdfConTexto(lineas) })
const archivoCotizacion = pdf(`Cotización ${NUMERO}.pdf`, [
  `COTIZACION N° ${NUMERO.replace('-', '- ')}`,
  'Fecha : 22/12/2026',
  `Señores : ${CLIENTE}`,
  'SEMIRREMOLQUE CAMA BAJA 3 EJES - SUSPENSION MECANICA',
  'CANTIDAD : 01 UNIDAD',
  `TOTAL S/ ${dinero(TOTAL)}`,
  'PRECIO NO INCLUYE IGV',
  'Documento de prueba del banco local de Metal Work.',
])
const archivoFactura = pdf(`Factura ${FACTURA}.pdf`, [
  `FACTURA ELECTRONICA ${FACTURA}`,
  `CLIENTE: ${CLIENTE}`,
  'SEMIRREMOLQUE CAMA BAJA 3 EJES - ADELANTO',
  `IMPORTE TOTAL S/ ${dinero(TOTAL_CON_IGV)}`,
  'Documento de prueba del banco local de Metal Work.',
])

// Fuera de cámara: Ventas la sube…
{
  const ventas = await entrar('ventas')
  await ventas.ir('/cotizaciones/pdf')
  if (await ventas.pagina.locator('li[id]', { hasText: NUMERO }).count()) {
    console.error(`La cotización ${NUMERO} ya está en el banco: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  await ventas.pagina.getByRole('button', { name: 'Subir cotización' }).click()
  const ventana = ventas.pagina.getByRole('dialog')
  await ventana.waitFor()
  const campo = (id) => ventana.locator(`#cot-${id}`)
  await campo('archivo').setInputFiles(archivoCotizacion)
  await ventana.locator('[role="status"]').filter({ hasText: 'Leído del archivo' }).waitFor({ timeout: 30000 })
  if ((await campo('unidades').inputValue()) !== '1') await campo('unidades').fill('1')
  if (!(await campo('moneda').inputValue())) await campo('moneda').selectOption(MONEDA)
  if (!(await campo('igv').inputValue())) await campo('igv').selectOption('no')
  if (!(await campo('forma-pago').inputValue())) await campo('forma-pago').fill('50 % de adelanto y 50 % contra entrega')
  if (!(await campo('monto').inputValue())) await campo('monto').fill(TOTAL.toFixed(2))
  if (!(await campo('cliente').inputValue())) await campo('cliente').selectOption({ label: CLIENTE })
  if (!(await campo('carroceria').inputValue())) await campo('carroceria').selectOption({ label: 'Cama baja' })
  await ventana.getByRole('button', { name: 'Subir y mandar a Gerencia' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  await ventas.contexto.close()
}
// … y Gerencia la aprueba con un toque. Administración todavía no carga su OT.
{
  const gerencia = await entrar('gerencia')
  await gerencia.ir('/cotizaciones/pdf?estado=POR_REVISAR')
  const suya = gerencia.pagina.locator('li[id]', { hasText: NUMERO }).first()
  await suya.getByRole('button', { name: 'Aprobar', exact: true }).click()
  await suya.getByText(/Falta que Administración/).waitFor({ timeout: 30000 })
  await gerencia.contexto.close()
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  // La tarjeta muestra el total con IGV de la cotización inventada, y la factura es por ese total.
  montosInventados: [{ moneda: MONEDA, valor: TOTAL_CON_IGV }],
  // La tarjeta trae el RUC y la dirección del cliente de demostración: en un video no sale ningún RUC.
  tapar: (p) => p.locator('li[data-cotizacion] p', { hasText: /^RUC\s*\d/ }).or(p.locator('[data-tapar]')),
})
// Las otras tarjetas traen los montos de la demostración y los números de operación de sus cobros:
// salen borrosos, y solo se leen los de la cotización inventada.
const tomar = tapando(pagina, tomarEntera, { dejar: [TOTAL_CON_IGV] })
const tarjeta = pagina.locator(`li[data-cotizacion="${NUMERO}"]`)
const ventana = pagina.getByRole('dialog')
const campo = (nombre) => ventana.locator(`[name="${nombre}"]`)
const registrar = tarjeta.locator('[data-registrar-factura]').first()
const junto = tarjeta.locator('[data-factura-antes-de-la-ot]')
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. La tarjeta: falta la OT, pero junto al botón dice que se factura igual.
await ir('/contabilidad/facturacion')
await tarjeta.waitFor({ timeout: 30000 })
const falta = tarjeta.getByText(/Falta que Administración cargue la OT/).first()
await tomar('01-tarjeta', { falta: cenido(falta), boton: registrar, junto: cenido(junto) }, { arriba: tarjeta })

// 2. La ventana lo dice arriba: todavía no tiene su OT, y la factura entra igual.
await registrar.click()
await ventana.waitFor()
const idDescripcion = ((await ventana.getAttribute('aria-describedby')) ?? '').split(' ')[0]
const descripcion = pagina.locator(`#${idDescripcion}`)
await tomar('02-ventana', { titulo: cenido(ventana.locator('h2').first()), nota: cenido(descripcion) })

// 3. El número, el total con IGV y el PDF, como siempre.
await campo('numero').fill(FACTURA)
if ((await campo('moneda').inputValue()) !== MONEDA) await campo('moneda').selectOption(MONEDA)
await campo('total').fill(TOTAL_CON_IGV.toFixed(2))
await campo('archivo').setInputFiles(archivoFactura)
await quieto()
const boton = ventana.getByRole('button', { name: 'Registrar la factura' })
await tomar('03-datos', { numero: campo('numero'), total: campo('total'), registrar: boton })
await boton.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })

// 4. Entró: la tarjeta dice «Facturada antes de su OT».
await ir('/contabilidad/facturacion')
await tarjeta.waitFor({ timeout: 30000 })
const insignia = tarjeta.getByText('Facturada antes de su OT').first()
await insignia.waitFor({ timeout: 30000 })
const laFactura = tarjeta.getByText(FACTURA).first()
await tomar('04-facturada', { insignia: cenido(insignia), factura: cenido(laFactura) }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. Contabilidad facturó ${NUMERO} antes de su OT con ${FACTURA}.`)
