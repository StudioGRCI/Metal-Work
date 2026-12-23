/**
 * Las capturas de «Cómo emitir una orden de pago de tributos», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-emitir-una-orden-de-pago-de-tributos/capturar.mjs horizontal
 *
 * Primero de los tres de la orden de pago de tributos (PR 413), sobre un banco recién preparado. En
 * cámara, Contabilidad emite la del IGV por un monto INVENTADO de S/ 3,450.00 con su declaración (un
 * PDF inventado, sin RUC). Para mostrar «Volver a emitir», fuera de cámara emite otra por la renta
 * mensual (S/ 1,280.00, inventado) y Gerencia la rechaza; al terminar se anula con su motivo, y queda
 * solo la del IGV, que aprueba el video de Gerencia.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { DECLARACION, decidirFueraDeCamara, emitirFueraDeCamara, IGV, llenarLaOrden, loQueDice, ordenDeTributo, VENTANA } from '../../scripts/tributos-de-prueba.mjs'

const formato = formatoPedido()
const RENTA = { tributo: 'RENTA_MENSUAL', monto: 1280, dias: 5 }

if (['POR_APROBAR', 'POR_PAGAR', 'PAGADA'].some((paso) => ordenDeTributo('IGV', paso)) || ordenDeTributo('RENTA_MENSUAL', 'RECHAZADA')) {
  throw new Error('Ya hay órdenes de tributos en el banco: rehacer el banco antes de capturar.')
}

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: [{ moneda: 'PEN', valor: IGV.monto }, { moneda: 'PEN', valor: RENTA.monto }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [IGV.monto, RENTA.monto] })
const v = pagina.locator(VENTANA)
const campo = (nombre) => v.locator(`[name="${nombre}"]`).locator('xpath=ancestor::*[.//label][1]')

// 1. Contabilidad › Pago de tributos.
await ir('/tributos')
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Pago de tributos' }),
  emitir: pagina.locator('[data-emitir-orden=""]'),
})

// 2. La ventana: qué tributo es y de qué mes. El mes viene propuesto: el que ya terminó.
await pagina.locator('[data-emitir-orden=""]').click()
await v.waitFor()
await v.locator('select[name="tributo"]').selectOption(IGV.tributo)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('02-tributo', { tributo: campo('tributo'), mes: campo('mes') })

// 3. El monto, el vencimiento y la declaración.
await llenarLaOrden(v, IGV, DECLARACION('IGV de noviembre'))
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-datos', {
  monto: campo('monto'),
  vence: campo('vence'),
  declaracion: campo('archivo'),
  emitir: v.locator('button[type="submit"]'),
})

// 4. Emitida: con su número, espera a Gerencia.
await v.locator('button[type="submit"]').click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
const numero = ordenDeTributo('IGV', 'POR_APROBAR')
const fila = pagina.locator(`[data-orden-tributo="${numero}"]`)
await fila.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('04-emitida', { ...loQueDice(fila), aviso: cenido(pagina.locator('[data-aviso-tributos]')) })

// 5. Lo que ve Contabilidad cuando Gerencia rechaza una: el motivo y «Volver a emitir».
const rechazada = await emitirFueraDeCamara(formato, RENTA, 'renta de noviembre')
await decidirFueraDeCamara(formato, rechazada, { motivo: 'El monto no es el de la declaración' })
console.log(`  fuera de cámara: Contabilidad emitió la ${rechazada} y Gerencia la rechazó`)
await ir('/tributos?ver=rechazadas')
const laRechazada = pagina.locator(`[data-orden-tributo="${rechazada}"]`)
await laRechazada.waitFor()
await tomar('05-rechazada', {
  // Con su nombre: el recuadro solo sobre el motivo cruza el renglón del número.
  ...loQueDice(laRechazada),
  motivo: cenido(laRechazada.locator('[data-motivo-rechazo]')),
  volver: laRechazada.locator(`[data-emitir-orden="${rechazada}"]`),
  anular: laRechazada.locator(`[data-anular-orden="${rechazada}"]`),
})

// Fuera de cámara: la rechazada se anula con su motivo, para que el video de Gerencia trate de una sola orden.
await laRechazada.locator(`[data-anular-orden="${rechazada}"]`).click()
await v.waitFor()
await v.locator('textarea[name="motivo"]').fill('Orden de prueba del video, ya mostrada')
await v.locator('button[type="submit"]').click()
await v.waitFor({ state: 'hidden', timeout: 30000 })

await cerrar()
console.log(`Capturas de ${formato} listas. Contabilidad emitió la orden ${numero}.`)
