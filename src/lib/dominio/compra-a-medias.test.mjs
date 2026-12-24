import test from 'node:test'
import assert from 'node:assert/strict'
import { cuentaDelMaterial, enLaMismaUnidad, loQueNoSeCompra, loQueVuelve, losRequerimientos, porRequerimiento, repartoDeLaCompra, repartoPorRequerimiento, restoDeAhora } from './compra-a-medias.ts'

const insumos = [{ falta: 5 }, { falta: 5 }, { falta: 4 }]

test('lo que no se compra es lo que falta menos la cantidad, nunca menos de cero', () => {
  assert.equal(loQueNoSeCompra('7', insumos), 7)
  assert.equal(loQueNoSeCompra('14', insumos), 0)
  assert.equal(loQueNoSeCompra(20, insumos), 0)
  assert.equal(loQueNoSeCompra('0.7', [{ falta: 0.1 }, { falta: 0.7 }]), 0.1)
})

test('sin una cantidad escrita todavía no se pregunta nada', () => {
  for (const c of ['', '0', '-1', 'abc']) assert.equal(loQueNoSeCompra(c, insumos), 0)
})

test('lo comprado va a los primeros, como lo reparte la base', () => {
  assert.deepEqual(repartoDeLaCompra('7', insumos).map((r) => [r.compra, r.queda]), [[5, 0], [2, 3], [0, 4]])
  assert.deepEqual(repartoDeLaCompra('14', insumos).map((r) => r.queda), [0, 0, 0])
  assert.deepEqual(repartoDeLaCompra(null, insumos).map((r) => [r.compra, r.queda]), [[5, 0], [5, 0], [4, 0]])
})

test('en otra unidad no se sabe cuánto falta', () => {
  assert.equal(enLaMismaUnidad('UND', [{ unidad: 'UND' }, { unidad: 'UND' }]), true)
  assert.equal(enLaMismaUnidad('CAJA', [{ unidad: 'UND' }]), false)
  assert.equal(enLaMismaUnidad('UND', [{ unidad: 'UND' }, { unidad: 'PAR' }]), false)
  assert.equal(enLaMismaUnidad(null, [{ unidad: 'UND' }]), false)
  assert.equal(enLaMismaUnidad('UND', []), false)
})

const i = (requerimiento, falta, aparte = false, turno = 1) => ({ requerimiento, item: 1, area: 'Maestranza', deOficina: false, falta, aparte, turno })

test('los insumos de una línea van juntos por requerimiento, el que pidió antes primero', () => {
  const juntos = porRequerimiento([i('RQ-0002-2027', 1), i('RQ-0010-2026', 7), i('RQ-0010-2026', 0.3, true), i('RQ-0009-2026', 2)])
  assert.deepEqual(juntos.map((r) => [r.requerimiento, r.falta]), [['RQ-0009-2026', 2], ['RQ-0010-2026', 7.3], ['RQ-0002-2027', 1]])
  assert.equal(losRequerimientos([i('RQ-0001-2026', 1), i('RQ-0001-2026', 2, true)]), 'RQ-0001-2026')
  assert.equal(losRequerimientos([i('RQ-0002-2026', 1), i('RQ-0001-2026', 2)]), 'RQ-0001-2026 y RQ-0002-2026')
  assert.equal(losRequerimientos([1, 2, 3, 4].map((n) => i(`RQ-000${n}-2026`, 1))), 'RQ-0001-2026, RQ-0002-2026 y 2 más')
})

test('la línea a medias dice lo pedido, lo que quedó aparte y lo que nadie compra', () => {
  assert.deepEqual(cuentaDelMaterial({ detalle: 'd', material: 'X', unidad: 'UND', compra: 7, corto: 0, insumos: [i('RQ-0001-2026', 7), i('RQ-0001-2026', 3, true)] }), { pedido: 10, aparte: 3, corto: 0, sobra: 0 })
  assert.deepEqual(cuentaDelMaterial({ detalle: 'd', material: 'X', unidad: 'UND', compra: 1, corto: null, insumos: [i('RQ-0001-2026', 7)] }), { pedido: 7, aparte: 0, corto: 0, sobra: 0 })
})

test('lo que se dijo de lo que falta: por comprar, alcanza, o las dos cosas y no se sabe', () => {
  const m = (corto, insumos) => ({ detalle: 'd', material: 'X', unidad: 'UND', corto, insumos })
  assert.equal(restoDeAhora(m(0, [i('RQ-0001-2026', 7), i('RQ-0001-2026', 3, true)])), 'DESPUES')
  assert.equal(restoDeAhora(m(2, [i('RQ-0001-2026', 10)])), 'ALCANZA')
  assert.equal(restoDeAhora(m(2, [i('RQ-0001-2026', 7), i('RQ-0001-2026', 3, true)])), null)
})

test('la línea que compra de más para lo que quedó aparte', () => {
  const m = { detalle: 'd', material: 'X', unidad: 'UND', compra: 10, corto: 0, insumos: [i('RQ-0001-2026', 7), i('RQ-0001-2026', 3, true)] }
  assert.deepEqual(cuentaDelMaterial(m), { pedido: 10, aparte: 3, corto: 0, sobra: 3 })
})

test('lo que quedó aparte no se le quita a otro por haber pedido antes', () => {
  // Al 1 le faltan 3 de 6, aunque pidió antes: Almacén revisó primero el 2, y la orden lo compró primero.
  const insumos = [i('RQ-0001-2026', 3, false, 1), i('RQ-0001-2026', 3, true, 3), i('RQ-0002-2026', 4, false, 2)]
  const breve = (c) => repartoPorRequerimiento(c, insumos).map((r) => `${r.requerimiento.slice(3, 7)}: ${r.compra} de ${r.falta}, quedan ${r.queda}`)
  assert.deepEqual(breve(7), ['0001: 3 de 6, quedan 3', '0002: 4 de 4, quedan 0'])
  assert.deepEqual(breve(8), ['0001: 4 de 6, quedan 2', '0002: 4 de 4, quedan 0'])
  assert.deepEqual(breve(null), ['0001: 6 de 6, quedan 0', '0002: 4 de 4, quedan 0'])
})

test('al subir la cantidad vuelve lo que había quedado aparte, hasta donde alcance', () => {
  const van = [i('RQ-0001-2026', 7), i('RQ-0001-2026', 3, true)]
  assert.equal(loQueVuelve('7', van), 0)
  assert.equal(loQueVuelve('8', van), 1)
  assert.equal(loQueVuelve('20', van), 3)
  assert.equal(loQueVuelve('', van), 0)
  assert.equal(loQueVuelve('5', van), 0)
})
