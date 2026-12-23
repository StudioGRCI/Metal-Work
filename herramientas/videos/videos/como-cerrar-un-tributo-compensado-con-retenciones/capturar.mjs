/**
 * Las capturas de «Cómo cerrar un tributo compensado con retenciones», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cerrar-un-tributo-compensado-con-retenciones/capturar.mjs horizontal
 *
 * Va sobre un banco recién preparado y aparte de los otros tres de tributos (PR 413): deja cerrada la
 * orden del IGV. El monto (S/ 3,450.00), el número de la compensación, la declaración y el
 * comprobante son inventados, sin RUC. La última captura, la de la cuenta de detracciones, llena la
 * ventana por la renta mensual y no la envía.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'
import { DECLARACION, dentroDe, IGV, llenarLaOrden, loQueDice, VENTANA } from '../../scripts/tributos-de-prueba.mjs'

const formato = formatoPedido()
if (enLaBaseDelBanco(`select 1 from ordenes_tributo where anulada_en is null limit 1`)) {
  throw new Error('Ya hay órdenes de tributos en el banco: rehacer el banco antes de capturar.')
}

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: [{ moneda: 'PEN', valor: IGV.monto }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [IGV.monto] })
const v = pagina.locator(VENTANA)
const campo = (nombre) => v.locator(`[name="${nombre}"]`).locator('xpath=ancestor::*[.//label][1]')
const forma = (valor) => v.locator(`label:has(input[name="forma"][value="${valor}"])`)
const soltar = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. Contabilidad › Pago de tributos.
await ir('/tributos')
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Pago de tributos' }),
  emitir: pagina.locator('[data-emitir-orden=""]'),
})

// 2. El tributo y cómo se paga: ya se compensó con retenciones.
await pagina.locator('[data-emitir-orden=""]').click()
await v.waitFor()
await v.locator('select[name="tributo"]').selectOption(IGV.tributo)
await v.locator('input[name="forma"][value="retenciones"]').check()
await soltar()
await tomar('02-forma', { tributo: campo('tributo'), mes: campo('mes'), retenciones: forma('retenciones') })

// 3. El monto que cubrieron las retenciones, el vencimiento y la declaración.
await llenarLaOrden(v, IGV, DECLARACION('IGV de noviembre'))
await soltar()
await tomar('03-datos', { monto: campo('monto'), vence: campo('vence'), declaracion: campo('archivo') })

// 4. El comprobante de la compensación.
await v.locator('input[name="compensada_el"]').fill(dentroDe(0))
await v.locator('input[name="compensacion_numero"]').fill('COMP-4130')
await v.locator('input[name="comprobante"]').setInputFiles({
  name: 'Compensación IGV de noviembre.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['COMPENSACIÓN CON RETENCIONES: IGV DE NOVIEMBRE', 'Documento de prueba del banco local de Metal Work.']),
})
await soltar()
await v.locator('button[type="submit"]').scrollIntoViewIfNeeded()
await tomar('04-comprobante', {
  dia: campo('compensada_el'),
  numero: campo('compensacion_numero'),
  comprobante: campo('comprobante'),
  emitir: v.locator('button[type="submit"]'),
})

// 5. Cerrada, con su número, en «Compensadas».
await v.locator('button[type="submit"]').click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
const numero = enLaBaseDelBanco(`select numero from ordenes_tributo where estado = 'COMPENSADA' and anulada_en is null`)
if (!numero) throw new Error('La orden compensada no quedó en el banco.')
await ir('/tributos?ver=compensadas')
const fila = pagina.locator(`[data-orden-tributo="${numero}"]`)
await fila.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('05-cerrada', {
  pestana: pagina.locator('main').getByRole('link', { name: /^Compensadas/ }),
  ...loQueDice(fila),
  comprobante: cenido(fila.locator('[data-compensada]')),
})

// 6. Con la cuenta de detracciones: la paga Tesorería, y la nota dice de dónde. No se envía.
await pagina.locator('[data-emitir-orden=""]').click()
await v.waitFor()
await v.locator('select[name="tributo"]').selectOption('RENTA_MENSUAL')
await v.locator('input[name="nota"]').fill('SE PAGA CON LA CUENTA DE DETRACCIONES')
await soltar()
await tomar('06-detracciones', { tesoreria: forma('tesoreria'), nota: campo('nota') })

await cerrar()
console.log(`Capturas de ${formato} listas. Contabilidad cerró la orden ${numero}.`)
