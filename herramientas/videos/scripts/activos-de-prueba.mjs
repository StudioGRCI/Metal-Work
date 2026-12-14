/**
 * Los vehículos INVENTADOS de los videos de Control de activos (entrega 5 de Administración,
 * PR 378): el registro y el SOAT con la cuenta de Administración, en el banco local. Cada video
 * usa su propia placa, para que se puedan capturar en cualquier orden sobre el mismo banco. Ni la
 * placa ni el VIN ni los montos son de un vehículo real.
 */
import { enLaBaseDelBanco, pdfConTexto } from './captura.mjs'

/** Un PDF de prueba con su título: la póliza, el voucher o el acta. */
export const PDF_DE_PRUEBA = (titulo) => pdfConTexto([titulo, 'Documento de prueba del banco local de Metal Work.'])

/** Un vehículo de la casa. `placa` y `vin` cambian por video. */
export function vehiculo(placa, vin) {
  return { descripcion: 'Camioneta pick up de reparto', marca: 'Toyota', modelo: 'Hilux 4x4', anio: '2021', placa, vin, valor: 98500, cargo: 'Logística' }
}

/** El id del activo con esa placa, o null. */
export function activoDeLaPlaca(placa) {
  return enLaBaseDelBanco(`select id from activos where upper(replace(placa, '-', '')) = upper(replace('${placa}', '-', '')) limit 1`) || null
}

/** Una fecha `aaaa-mm-dd` corrida `dias` días. */
export function corrida(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/**
 * Llena «Registrar activo» con el vehículo. `antesDeGuardar(ventana)` se llama con el formulario
 * lleno (para las capturas); después se guarda y se devuelve el id del activo.
 */
export async function registrarVehiculo({ pagina, ir }, v, { antesDeGuardar } = {}) {
  await ir('/activos')
  await pagina.locator('[data-registrar-activo]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.locator('#ac-nuevo-tipo').selectOption('VEHICULO')
  await ventana.locator('#ac-nuevo-descripcion').fill(v.descripcion)
  await ventana.locator('#ac-nuevo-marca').fill(v.marca)
  await ventana.locator('#ac-nuevo-modelo').fill(v.modelo)
  await ventana.locator('#ac-nuevo-anio').fill(v.anio)
  await ventana.locator('#ac-nuevo-placa').fill(v.placa)
  await ventana.locator('#ac-nuevo-vin').fill(v.vin)
  await ventana.locator('#ac-nuevo-color').fill('Blanco')
  await ventana.locator('#ac-nuevo-valor').fill(String(v.valor))
  await ventana.locator('#ac-nuevo-cargo').fill(v.cargo)
  await ventana.locator('#ac-nuevo-cargo').blur()
  if (antesDeGuardar) await antesDeGuardar(ventana)
  await ventana.getByRole('button', { name: 'Registrar activo' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  const id = activoDeLaPlaca(v.placa)
  if (!id) throw new Error(`El vehículo ${v.placa} no quedó en la base.`)
  return id
}

/**
 * Carga el SOAT del activo desde su ficha: vale desde hace 355 días y vence en `venceEn` días.
 * `antesDeGuardar(ventana)` se llama con el formulario lleno. Devuelve el id de la póliza.
 */
export async function cargarSoat({ pagina, ir }, id, { prima, venceEn = 10, numero }, { antesDeGuardar } = {}) {
  await ir(`/activos/${id}`)
  await pagina.locator('[data-nueva-poliza]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const hoy = await ventana.locator('#po-desde').inputValue()
  await ventana.locator('#po-tipo').selectOption('SOAT')
  await ventana.locator('#po-aseguradora').fill('Aseguradora de prueba')
  await ventana.locator('#po-numero').fill(numero)
  await ventana.locator('#po-desde').fill(corrida(hoy, -355))
  await ventana.locator('#po-hasta').fill(corrida(hoy, venceEn))
  await ventana.locator('#po-monto').fill(String(prima))
  await ventana.locator('#po-archivo').setInputFiles({ name: `SOAT ${numero}.pdf`, mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA('SOAT') })
  await ventana.locator('#po-monto').blur()
  if (antesDeGuardar) await antesDeGuardar(ventana)
  await ventana.getByRole('button', { name: 'Cargar póliza' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  const poliza = enLaBaseDelBanco(`select id from activo_polizas where activo_id = '${id}' and numero = '${numero}' limit 1`)
  if (!poliza) throw new Error(`El SOAT ${numero} no quedó en la base.`)
  return poliza
}
