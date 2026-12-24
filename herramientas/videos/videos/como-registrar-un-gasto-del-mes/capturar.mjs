/**
 * Las capturas de «Cómo registrar un gasto del mes», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-gasto-del-mes/capturar.mjs horizontal
 *
 * Entrega 4 de Administración (PR 377): los gastos del mes los registra Tesorería al pagarlos, con
 * su comprobante, el día del pago y el mes del gasto. Tesorería registra hoy el recibo de luz de
 * noviembre (INVENTADO: S/ 640.00), lo ve sumado en «Hoy», lo encuentra en noviembre con su
 * comprobante y baja el reporte del día en PDF. Los demás montos salen borrosos. Deja el gasto en
 * el banco: rehacerlo antes de otra corrida (el script se para si ya está).
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'
import { bajar, mostrarPdf, reportePorPeriodo } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const MONTO = 640 // inventado
const DETALLE = 'Recibo de luz de noviembre del local'
const MES_DEL_GASTO = '2026-11'

if (enLaBaseDelBanco(`select count(*) from gastos_generales_mes where descripcion = '${DETALLE}'`) !== '0') {
  throw new Error('El gasto ya está en el banco: rehacer el banco antes de capturar.')
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: MONTO }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [MONTO] })

// 1. Tesorería › Gastos del mes: cuánto se va gastando.
await ir('/costos/gastos-generales')
const tramos = pagina.locator('[data-lo-gastado]')
await tramos.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Gastos del mes' }),
  tramos,
  registrar: pagina.locator('[data-registrar-gasto-del-mes]'),
})

// 2. El formulario: concepto, día del pago, mes del gasto, detalle, importe y comprobante.
await pagina.locator('[data-registrar-gasto-del-mes]').click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await ventana.locator('#gm-concepto').selectOption({ label: 'Electricidad' })
await ventana.locator('#gm-periodo').fill(MES_DEL_GASTO)
await ventana.locator('#gm-descripcion').fill(DETALLE)
await ventana.locator('#gm-monto').fill(MONTO.toFixed(2))
// Desde la 20270104300000 pide la cuenta de la que salió: el banco en soles de la demostración.
await ventana.locator('select[name="caja_id"]').selectOption({ label: 'BCP soles · soles' })
await ventana.locator('#gm-archivo').setInputFiles({
  name: 'Voucher luz noviembre.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['CONSTANCIA DE PAGO', 'Recibo de luz de noviembre de 2026', `Importe pagado: S/ ${MONTO.toFixed(2)}`, 'Documento de prueba del banco local de Metal Work.']),
})
await ventana.locator('#gm-monto').blur()
const campo = (id) => ventana.locator(`#${id}`).locator('xpath=ancestor::*[.//label][1]')
await tomar('02-formulario', {
  concepto: campo('gm-concepto'),
  fechas: ventana.locator('#gm-periodo').locator('xpath=ancestor::div[contains(@class,"grid")][1]'),
  detalle: campo('gm-descripcion'),
  importe: ventana.locator('#gm-monto').locator('xpath=ancestor::div[contains(@class,"grid")][1]'),
  voucher: ventana.locator('#gm-archivo').locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " space-y-1.5 ")][1]'),
  cuenta: ventana.locator('select[name="caja_id"]').locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " space-y-1.5 ")][1]'),
  registrar: ventana.getByRole('button', { name: 'Registrar gasto' }),
})

// 3. Registrado: se suma a «Hoy» y a «Esta semana», por el día del pago.
await ventana.getByRole('button', { name: 'Registrar gasto' }).click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const hoy = pagina.locator('[data-tramo="dia"], [data-tramo="hoy"]').first()
await hoy.getByText(/640\.00/).waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('03-hoy', { hoy, tramos })

// 4. En noviembre, el mes del gasto, con su comprobante.
await pagina.getByRole('link', { name: 'Mes anterior' }).click()
await pagina.waitForURL((u) => u.searchParams.get('mes') === MES_DEL_GASTO, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const fila = pagina.locator('tr', { hasText: DETALLE }).first()
await fila.waitFor()
await pagina.mouse.move(0, 0)
await tomar('04-noviembre', {
  mes: pagina.locator('nav[aria-label="Mes"]'),
  fila,
  comprobante: fila.locator('[data-comprobante-gasto]').filter({ visible: true }),
}, { arriba: pagina.locator('nav[aria-label="Mes"]') })

// 5. El reporte del día, en PDF.
await ir('/costos/gastos-generales')
const reporte = reportePorPeriodo(pagina)
await reporte.abrir()
await reporte.periodo.selectOption('dia')
await reporte.elegido.waitFor()
await reporte.caja.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('05-reporte', { titulo: reporte.titulo, periodo: reporte.periodo, botones: cenido(reporte.pdf.locator('xpath=..')) })

const pdf = await bajar(pagina, reporte.pdf)
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, pdf, { ancho: 1300, dejar: [MONTO] })
const renglon = hoja.renglones.find((r) => r.includes(DETALLE)) ?? hoja.renglones.find((r) => /Electricidad/.test(r))
await tomarEntera('06-pdf', { nombre: hoja.nombre, gasto: hoja.linea(renglon) }, { arriba: hoja.hoja })

// 7. El egreso salió solo de la cuenta, en la caja diaria.
await ir('/tesoreria/caja-diaria')
const egreso = pagina.locator('main tr').filter({ hasText: DETALLE }).first()
await egreso.waitFor({ timeout: 20000 })
await tomar('07-caja', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Caja diaria/ }),
  egreso,
}, { arriba: egreso.locator('xpath=ancestor::*[starts-with(@id,"cuenta-")][1]') })

await cerrar()
console.log(`Capturas de ${formato} listas. Tesorería registró ${DETALLE} y bajó ${pdf.nombre}.`)
