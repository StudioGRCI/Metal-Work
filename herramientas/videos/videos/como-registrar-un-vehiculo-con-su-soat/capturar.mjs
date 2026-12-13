/**
 * Las capturas de «Cómo registrar un vehículo con su SOAT», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-vehiculo-con-su-soat/capturar.mjs horizontal
 *
 * Entrega 5 de Administración (PR 378), Control de activos. Administración registra una camioneta
 * INVENTADA (placa PRU-417, valor S/ 98,500.00) y le carga su SOAT (prima S/ 450.00), que vence en
 * diez días y sale en «SOAT y seguro por vencer». Sobre un banco recién preparado, antes que los
 * otros dos videos de activos: el aviso debe traer solo esta camioneta. Se para si la placa ya está.
 */
import { abrir, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { activoDeLaPlaca, cargarSoat, registrarVehiculo, vehiculo } from '../../scripts/activos-de-prueba.mjs'

const formato = formatoPedido()
const V = vehiculo('PRU-417', '8AJPRUEBAKXD00417')
const PRIMA = 450 // inventada

if (activoDeLaPlaca(V.placa)) throw new Error(`La placa ${V.placa} ya está en el banco: rehacer el banco antes de capturar.`)

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  montosInventados: [{ moneda: 'PEN', valor: V.valor }, { moneda: 'PEN', valor: PRIMA }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [V.valor, PRIMA] })
const campo = (ventana, id) => ventana.locator(`#${id}`).locator('xpath=ancestor::*[.//label][1]')
const grilla = (ventana, id) => ventana.locator(`#${id}`).locator('xpath=ancestor::div[contains(@class,"grid")][1]')

// 1. Administración › Control de activos.
await ir('/activos')
await pagina.locator('[data-vencimientos]').waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Control de activos' }),
  vencimientos: pagina.locator('[data-vencimientos]'),
  registrar: pagina.locator('[data-registrar-activo]'),
})

// 2 y 3. «Registrar activo»: qué es, placa y VIN; y su valor y quién lo tiene.
const id = await registrarVehiculo(sesion, V, {
  async antesDeGuardar(ventana) {
    await ventana.locator('#ac-nuevo-tipo').scrollIntoViewIfNeeded()
    await tomar('02-datos', {
      clase: grilla(ventana, 'ac-nuevo-tipo'),
      modelo: grilla(ventana, 'ac-nuevo-marca'),
      placa: grilla(ventana, 'ac-nuevo-placa'),
    })
    await tomar('03-valor', {
      valor: grilla(ventana, 'ac-nuevo-valor'),
      cargo: campo(ventana, 'ac-nuevo-cargo'),
      registrar: ventana.getByRole('button', { name: 'Registrar activo' }),
    })
  },
})

// 4. La ficha del vehículo, con «Cargar póliza».
await ir(`/activos/${id}`)
await pagina.locator('[data-nueva-poliza]').waitFor()
await tomar('04-ficha', {
  titulo: pagina.locator('main h1'),
  poliza: pagina.locator('[data-nueva-poliza]'),
})

// 5. El SOAT: aseguradora, vigencia, prima y la póliza escaneada.
const poliza = await cargarSoat(sesion, id, { prima: PRIMA, venceEn: 10, numero: 'SOAT-PRU-0417' }, {
  async antesDeGuardar(ventana) {
    await tomar('05-soat', {
      tipo: grilla(ventana, 'po-tipo'),
      vigencia: grilla(ventana, 'po-desde'),
      prima: grilla(ventana, 'po-monto'),
      archivo: campo(ventana, 'po-archivo'),
      cargar: ventana.getByRole('button', { name: 'Cargar póliza' }),
    })
  },
})

// 6. En la ficha: vence en diez días y espera el pago de Tesorería.
const filaPoliza = pagina.locator(`[data-poliza="${poliza}"]`)
await filaPoliza.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('06-poliza', { poliza: filaPoliza })

// 7. En la lista, el aviso de lo que vence.
await ir('/activos')
const aviso = pagina.locator('[data-vencimientos]')
await aviso.getByText(V.placa).first().waitFor({ timeout: 30000 })
await tomar('07-vence', { vencimientos: aviso, fila: pagina.locator(`[data-activo="${id}"]`) })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración registró ${V.placa} con su SOAT.`)
