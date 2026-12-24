/**
 * Las capturas de «Cómo pagar el SOAT o el seguro de un vehículo», con la cuenta de prueba de
 * Tesorería (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-el-soat-o-el-seguro-de-un-vehiculo/capturar.mjs horizontal
 *
 * Entrega 5 de Administración (PR 378), Control de activos. Fuera de cámara, Administración
 * registra una camioneta INVENTADA (placa PRU-418) y le carga su SOAT (prima S/ 450.00). En cámara,
 * Tesorería lo ve en «SOAT y seguro por pagar», registra el pago con su voucher (la prima entera,
 * así que la póliza queda pagada) y lo ve en la ficha. Se para si la placa ya está.
 */
import { abrir, cerrar, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { activoDeLaPlaca, cargarSoat, PDF_DE_PRUEBA, registrarVehiculo, vehiculo } from '../../scripts/activos-de-prueba.mjs'

const formato = formatoPedido()
const V = vehiculo('PRU-418', '8AJPRUEBAKXD00418')
const PRIMA = 450 // inventada

if (activoDeLaPlaca(V.placa)) throw new Error(`La placa ${V.placa} ya está en el banco: rehacer el banco antes de capturar.`)

// Fuera de cámara: Administración registra la camioneta y su SOAT.
const adm = await entrar('administracion', formato)
const id = await registrarVehiculo(adm, V)
const poliza = await cargarSoat(adm, id, { prima: PRIMA, venceEn: 20, numero: 'SOAT-PRU-0418' })
await adm.contexto.close()
console.log(`  fuera de cámara: Administración registró ${V.placa} y su SOAT`)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: PRIMA }, { moneda: 'PEN', valor: V.valor }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [PRIMA, V.valor] })

// 1. Tesorería › Control de activos: lo que está por pagar.
await ir('/activos')
const porPagar = pagina.locator(`[data-poliza-por-pagar="${poliza}"]`)
await porPagar.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Control de activos' }),
  porPagar: porPagar.locator('xpath=ancestor::*[contains(@class,"rounded")][1]'),
})

// 2. En su fila, «Registrar pago».
const boton = porPagar.locator('[data-registrar-pago-activo]')
await boton.hover()
await tomar('02-fila', { poliza: porPagar, boton })

// 3. El pago: viene con la prima, queda pagada, y lleva su voucher.
await boton.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
// Desde la 20270104300000 pide la cuenta de la que salió: el banco en soles de la demostración.
await ventana.locator('select[name="caja_id"]').selectOption({ label: 'BCP soles · soles' })
await ventana.locator('input[type="file"]').setInputFiles({ name: 'Voucher SOAT PRU-418.pdf', mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA('VOUCHER DEL PAGO DEL SOAT') })
await pagina.evaluate(() => document.activeElement?.blur())
if ((await ventana.locator('input[name="monto"]').inputValue()) !== String(PRIMA)) throw new Error('El pago no vino con la prima.')
await tomar('03-pago', {
  destino: ventana.locator('[data-destino-del-pago]').locator('xpath=..'),
  importe: ventana.locator('input[name="monto"]').locator('xpath=ancestor::div[contains(@class,"grid")][1]'),
  cancela: ventana.locator('input[name="cancela"]').locator('xpath=ancestor::label[1]'),
  cuenta: ventana.locator('select[name="caja_id"]').locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " space-y-1.5 ")][1]'),
  comprobante: ventana.locator('input[type="file"]').locator('xpath=ancestor::*[.//label][1]'),
  registrar: ventana.getByRole('button', { name: 'Registrar pago' }),
})

// 4. Registrado con su comprobante: sale de lo que está por pagar.
await ventana.getByRole('button', { name: 'Registrar pago' }).click()
const aviso = pagina.locator('[data-aviso-del-pago]', { hasText: 'Pago registrado con su comprobante.' })
await aviso.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('04-registrado', { aviso })

// 5. En la ficha del vehículo: la póliza pagada y el pago con su comprobante.
await ir(`/activos/${id}`)
const filaPoliza = pagina.locator(`[data-poliza="${poliza}"]`)
await filaPoliza.waitFor()
const pagos = pagina.getByRole('heading', { name: 'Pagos y cobros' }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]')
await tomar('05-ficha', { poliza: filaPoliza, pagos }, { arriba: filaPoliza })

// 6. El egreso salió solo de la cuenta, en la caja diaria.
await ir('/tesoreria/caja-diaria')
const egreso = pagina.locator('main tr').filter({ hasText: V.placa }).first()
await egreso.waitFor({ timeout: 20000 })
await tomar('06-caja', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Caja diaria/ }),
  egreso,
}, { arriba: egreso.locator('xpath=ancestor::*[starts-with(@id,"cuenta-")][1]') })

await cerrar()
console.log(`Capturas de ${formato} listas. Tesorería pagó el SOAT de ${V.placa}.`)
