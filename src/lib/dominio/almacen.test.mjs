import test from 'node:test'
import assert from 'node:assert/strict'

import { tieneHastaTresDecimales, topeDeCantidad, unidadConSuDuda } from './almacen.ts'

test('una cantidad de hasta tres decimales pasa aunque el navegador la multiplique mal', () => {
  // 2.01 × 1000 da 2009.9999999999998: comparada exacta, la planilla la rechazaba.
  for (const n of [0, 0.001, 2.01, 4.02, 8.04, 16.1, 1.005, 0.29, 1234.567, 99999.999]) {
    assert.equal(tieneHastaTresDecimales(n), true, `${n}`)
  }
})

test('con cuatro decimales no pasa', () => {
  for (const n of [0.0001, 0.0005, 2.0101, 16.1001, 99999.9995]) assert.equal(tieneHastaTresDecimales(n), false, `${n}`)
})

test('todas las cantidades de tres decimales hasta 100 pasan', () => {
  for (let i = 0; i <= 100000; i++) assert.equal(tieneHastaTresDecimales(i / 1000), true, `${i / 1000}`)
})

test('la unidad dice si está por confirmar', () => {
  assert.equal(unidadConSuDuda({ unidad: 'UND', unidad_pendiente: true }), 'UND por confirmar')
  assert.equal(unidadConSuDuda({ unidad: 'KG' }), 'KG')
  assert.equal(unidadConSuDuda({ unidad: null, unidad_pendiente: true }), 'unidad por confirmar')
  assert.equal(unidadConSuDuda({ unidad: null }), null)
})

test('el tope de una salida no pasa de lo que hay', () => {
  assert.equal(topeDeCantidad(1.0005), 1)
  assert.equal(topeDeCantidad(5.3 - 2.1), 3.2)
})
