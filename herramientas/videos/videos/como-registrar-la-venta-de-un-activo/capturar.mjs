/**
 * Las capturas de «Cómo registrar la venta de un activo», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-la-venta-de-un-activo/capturar.mjs horizontal
 *
 * Entrega 5 de Administración (PR 378), Control de activos. Fuera de cámara, Administración
 * registra una camioneta INVENTADA (placa PRU-419). En cámara la vende a un comprador inventado
 * (sin RUC ni DNI) en S/ 72,000.00, adjunta el acta notarial (un PDF de prueba) y la ve en
 * «Vendidos o traspasados». Se para si la placa ya está.
 */
import { abrir, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { activoDeLaPlaca, PDF_DE_PRUEBA, registrarVehiculo, vehiculo } from '../../scripts/activos-de-prueba.mjs'

const formato = formatoPedido()
const V = vehiculo('PRU-419', '8AJPRUEBAKXD00419')
const PRECIO = 72000 // inventado
const COMPRADOR = 'COMERCIAL PRUEBA NORTE S.A.C.' // inventado

if (activoDeLaPlaca(V.placa)) throw new Error(`La placa ${V.placa} ya está en el banco: rehacer el banco antes de capturar.`)

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  montosInventados: [{ moneda: 'PEN', valor: PRECIO }, { moneda: 'PEN', valor: V.valor }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [PRECIO, V.valor] })
const campo = (ventana, id) => ventana.locator(`#${id}`).locator('xpath=ancestor::*[.//label][1]')
const grilla = (ventana, id) => ventana.locator(`#${id}`).locator('xpath=ancestor::div[contains(@class,"grid")][1]')

// Fuera de cámara: la camioneta, ya registrada.
const id = await registrarVehiculo(sesion, V)
console.log(`  fuera de cámara: Administración registró ${V.placa}`)

// 1. La ficha del vehículo, con «Vender o traspasar».
await ir(`/activos/${id}`)
const vender = pagina.locator('[data-nueva-transferencia]')
await vender.waitFor()
await tomar('01-ficha', { titulo: pagina.locator('main h1'), vender })

// 2. La venta: comprador, precio y notaría.
await vender.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await ventana.locator('#tr-tipo').selectOption('VENTA')
await ventana.locator('#tr-adquirente').fill(COMPRADOR)
await ventana.locator('#tr-monto').fill(String(PRECIO))
await ventana.locator('#tr-notaria').fill('Notaría de prueba')
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('02-venta', {
  tipo: grilla(ventana, 'tr-tipo'),
  comprador: grilla(ventana, 'tr-adquirente'),
  precio: grilla(ventana, 'tr-monto'),
  notaria: campo(ventana, 'tr-notaria'),
  registrar: ventana.getByRole('button', { name: 'Registrar venta' }),
})

// 3. Registrada: la ficha dice la venta y pide sus documentos notariales.
await ventana.getByRole('button', { name: 'Registrar venta' }).click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
const venta = pagina.locator('[data-transferencia]')
await venta.waitFor({ timeout: 30000 })
const adjuntar = venta.locator('[data-adjuntar-documento="notarial"]')
await adjuntar.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('03-registrada', { titulo: pagina.locator('main h1'), venta, adjuntar }, { arriba: pagina.locator('main h1') })

// 4. El acta notarial.
await adjuntar.click()
const doc = pagina.getByRole('dialog')
await doc.waitFor()
await doc.locator('#dn-titulo').fill('Acta de transferencia vehicular')
await doc.locator('#dn-archivo').setInputFiles({ name: 'Acta notarial PRU-419.pdf', mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA('ACTA DE TRANSFERENCIA VEHICULAR') })
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-acta', {
  titulo: campo(doc, 'dn-titulo'),
  archivo: campo(doc, 'dn-archivo'),
  boton: doc.getByRole('button', { name: 'Adjuntar', exact: true }),
})
await doc.getByRole('button', { name: 'Adjuntar', exact: true }).click()
await doc.waitFor({ state: 'hidden', timeout: 30000 })
const acta = venta.locator('[data-archivo-activo]').first()
await acta.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('05-con-acta', { venta, acta }, { arriba: venta })

// 6. En la lista, en «Vendidos o traspasados».
await ir('/activos?estado=vendidos')
await pagina.waitForLoadState('networkidle')
let pestana = pagina.locator('main').getByRole('link', { name: /^Vendidos o traspasados/ })
if (!(await pagina.locator(`[data-activo="${id}"]`).count())) {
  await pestana.click()
  await pagina.waitForLoadState('networkidle')
  pestana = pagina.locator('main').getByRole('link', { name: /^Vendidos o traspasados/ })
}
await pagina.locator(`[data-activo="${id}"]`).waitFor({ timeout: 30000 })
await tomar('06-vendidos', { pestana, fila: pagina.locator(`[data-activo="${id}"]`) })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración vendió ${V.placa} y adjuntó el acta.`)
