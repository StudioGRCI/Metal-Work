import test from 'node:test'
import assert from 'node:assert/strict'
import { diaElegido, esDiaDeCambio, loQueLoEspera } from './tipo-de-cambio.ts'

test('el cambio se pide de lunes a viernes', () => {
  assert.equal(esDiaDeCambio('2026-12-21'), true) // lunes
  assert.equal(esDiaDeCambio('2026-12-25'), true) // viernes: que es Navidad lo sabe la base
  assert.equal(esDiaDeCambio('2026-12-26'), false) // sábado
  assert.equal(esDiaDeCambio('2026-12-27'), false) // domingo
})

test('el día de la dirección vale si existe y no es futuro', () => {
  const hoy = '2026-12-23'
  assert.equal(diaElegido('2026-10-29', hoy), '2026-10-29')
  assert.equal(diaElegido(hoy, hoy), hoy)
  assert.equal(diaElegido('2020-01-01', hoy), '2020-01-01')
  for (const malo of ['2026-12-24', '2026-02-30', '2026-2-3', '', 'ayer', undefined, ['2026-10-29'], '0000-00-00', '0000-01-01', '0026-01-14', '2019-12-31']) {
    assert.equal(diaElegido(malo, hoy), null, String(malo))
  }
})

test('dice qué documentos esperan, sin nombrar lo que no hay', () => {
  const nada = { fecha: '2026-10-29', facturas: 0, cotizaciones: 0, ordenes: 0, servicios: 0, gastos: 0 }
  assert.equal(loQueLoEspera({ ...nada, facturas: 1 }), '1 factura de venta')
  assert.equal(loQueLoEspera({ ...nada, facturas: 2, cotizaciones: 1 }), '2 facturas de venta y 1 cotización aprobada')
  assert.equal(loQueLoEspera({ ...nada, facturas: 2, cotizaciones: 3, ordenes: 2, servicios: 1 }), '2 facturas de venta, 3 cotizaciones aprobadas, 2 OT y 1 orden de servicio')
  assert.equal(loQueLoEspera({ ...nada, gastos: 1 }), '1 gasto o salida del almacén')
  assert.equal(loQueLoEspera({ ...nada, facturas: 1, gastos: 3 }), '1 factura de venta y 3 gastos o salidas del almacén')
  assert.equal(loQueLoEspera(nada), '')
})
