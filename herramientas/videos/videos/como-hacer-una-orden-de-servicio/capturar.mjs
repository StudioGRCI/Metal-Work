/**
 * Las capturas de «Cómo hacer una orden de servicio», con la cuenta de prueba de Logística
 * (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-hacer-una-orden-de-servicio/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae el padrón de proveedores y la unidad
 * FUL_CM_N3_10_26/43. Logística emite la orden de un trabajo que hace un tercero (el rolado de unas
 * planchas), con su código interno, su monto y su detracción. El monto es inventado y se declara
 * (`montosInventados`); los de las otras órdenes y el RUC de los proveedores salen borrosos. Deja
 * una orden de servicio nueva en el banco, esperando a Gerencia: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PROVEEDOR = 'MAESTRANZA Y TORNO SANTA ROSA S.A.C.'
const CODIGO = 'FUL_CM_N3_10_26/43' // de los datos de demostración del banco
const TRABAJO = 'Rolado de 6 planchas para los guardafangos del furgón, con el material que entrega Metal Work.'
const MONTO = '1000' // inventado: con IGV S/ 1,180.00 y detracción del 10 %, S/ 118.00

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  montosInventados: [{ moneda: 'PEN', valor: 1000 }, { moneda: 'PEN', valor: 1180 }, { moneda: 'PEN', valor: 118 }],
  tapar: (p) =>
    p
      // El RUC de los proveedores, esté donde esté.
      .locator(':is(main, [role="dialog"], [role="listbox"]) :not(:has(*))')
      .filter({ hasText: /RUC\s*\d|\d{11}/ })
      // Los importes de las otras órdenes, y el desglose de la detracción de la nueva (son cuatro cifras más).
      .or(p.locator('main :not(:has(*)):not([data-objetivo] *):not([role="dialog"] *)').filter({ hasText: /S\/\s*-?\d/ }))
      .or(p.locator('main [data-objetivo] [data-detraccion] p')),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Por dónde se entra.
await ir('/compras/servicios')
const nueva = pagina.getByRole('button', { name: /Nueva orden de servicio/ })
await nueva.waitFor()
const antes = await pagina.locator('main tr[data-servicio]').evaluateAll((filas) => filas.map((f) => f.getAttribute('data-servicio')))
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Órdenes de servicio/ }), nueva })

// 2. El proveedor y qué se hace.
await nueva.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
await ventana.locator('#os-proveedor').click()
await pagina.getByRole('option', { name: PROVEEDOR }).first().click()
const descripcion = ventana.locator('#os-descripcion')
await descripcion.fill(TRABAJO)
await descripcion.blur()
await tomar('02-proveedor', { proveedor: ventana.locator('#os-proveedor'), descripcion })

// 3. El código interno: a qué unidad se le carga.
const codigo = ventana.locator('#os-codigo')
await codigo.click()
await pagina.keyboard.type('FUL', { delay: 15 })
const opcion = pagina.getByRole('option', { name: new RegExp(`^${CODIGO.replace(/[/]/g, '\\/')}`) }).first()
await opcion.waitFor()
await opcion.click()
await ventana.locator('#os-area').selectOption({ label: 'Maestranza' })
await tomar('03-codigo', { codigo, area: ventana.locator('#os-area') })

// 4. Cuánto cuesta, cuándo lo entregan y cómo se paga.
await ventana.locator('#os-referencia').fill('COT-TSR-352')
const monto = ventana.locator('#os-monto')
await monto.fill(MONTO)
// Desde hoy, para que la orden recién hecha no salga atrasada.
const enDias = (n) => new Date(Date.now() + (n * 24 - 5) * 3600e3).toISOString().slice(0, 10)
await ventana.locator('#os-inicio').fill(enDias(2))
await ventana.locator('#os-fin').fill(enDias(6))
await ventana.locator('#os-fin').blur()
await tomar('04-monto', { monto, entrega: ventana.locator('#os-fin'), pago: ventana.locator('#os-pago') })

// 4b. «Lleva IGV»: sale marcado; se quita si el recibo o la boleta del proveedor no lo lleva.
const igv = ventana.locator('label', { has: pagina.locator('#os-lleva-igv') })
await igv.scrollIntoViewIfNeeded()
await tomar('04-igv', { igv })

// 5. La detracción: el tipo de servicio decide el porcentaje.
const detraccion = ventana.locator('#os-detraccion')
await detraccion.selectOption('025')
const calculo = ventana.locator('p[data-detraccion]')
await calculo.waitFor()
await calculo.scrollIntoViewIfNeeded()
await tomar('05-detraccion', { detraccion, calculo })

// 6. Emitir.
const emitir = ventana.getByRole('button', { name: 'Emitir orden de servicio' })
await emitir.scrollIntoViewIfNeeded()
await tomar('06-emitir', { emitir })
await emitir.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 7. Emitida: con su número y esperando a Gerencia.
await pagina.waitForFunction(
  (ya) => [...document.querySelectorAll('main tr[data-servicio]')].some((f) => !ya.includes(f.getAttribute('data-servicio'))),
  antes,
  { timeout: 20000 },
)
const numero = await pagina
  .locator('main tr[data-servicio]')
  .evaluateAll((filas, ya) => filas.map((f) => f.getAttribute('data-servicio')).find((n) => !ya.includes(n)), antes)
const fila = pagina.locator(`main tr[data-servicio="${numero}"]`)
await fila.evaluate((el) => el.setAttribute('data-objetivo', ''))
await tomar(
  '07-emitida',
  {
    orden: fila.locator('td').first(),
    numero: cenido(fila.getByText(numero, { exact: true }).first()),
    estado: fila.getByText('Por aprobar', { exact: true }).locator('visible=true').first(),
    tiene: fila.locator('[data-recorrido-ahora]').locator('visible=true').first(),
  },
  { arriba: fila },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Orden de servicio de prueba: ${numero}.`)
