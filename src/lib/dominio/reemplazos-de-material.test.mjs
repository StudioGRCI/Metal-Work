import test from 'node:test'
import assert from 'node:assert/strict'
import { enlazarReemplazos } from './reemplazos-de-material.ts'

const m = (id, disenado, comprado = 0) => ({ material_id: id, material: id.toUpperCase(), unidad: 'UND', disenado, comprado })
const par = (pedido_id, puesto_id, cantidad = 1) => ({ pedido_id, puesto_id, cantidad })
const ids = (lista) => lista.map((x) => x.material_id)

test('el reemplazo se enlaza con lo diseñado y sube debajo de él, sin mover cantidades', () => {
  const lista = enlazarReemplazos([m('angulo', 2), m('plancha', 4), m('tubo', 1), m('otro', null, 5), m('importada', null, 3)], [par('plancha', 'importada', 3)])
  assert.deepEqual(ids(lista), ['angulo', 'plancha', 'importada', 'tubo', 'otro'])
  assert.deepEqual(lista[1].reemplazado_por, [{ material: 'IMPORTADA', unidad: 'UND', cantidad: 3 }])
  assert.deepEqual([lista[2].en_lugar_de, lista[2].cantidad_en_lugar_de], [['PLANCHA'], 3])
  assert.equal(lista[1].comprado, 0)
  assert.equal(lista[2].comprado, 3)
  assert.deepEqual([lista[4].en_lugar_de, lista[4].cantidad_en_lugar_de], [[], 0])
})

test('solo cuenta el par que la tabla muestra', () => {
  // Lo pedido no está en la lista de Diseño, el reemplazo no está o no lleva nada.
  const lista = enlazarReemplazos([m('plancha', 4), m('suelto', null, 1), m('importada', null, 0)], [par('suelto', 'importada'), par('plancha', 'importada', 0), par('plancha', 'falta')])
  assert.ok(lista.every((x) => x.reemplazado_por.length === 0 && x.en_lugar_de.length === 0))
  assert.deepEqual(ids(lista), ['plancha', 'suelto', 'importada'])
})

test('un reemplazo de dos materiales sale una vez con lo de cada uno, y el que está en la lista no se mueve', () => {
  const lista = enlazarReemplazos([m('a', 1), m('b', 1), m('c', 2, 3), m('x', null, 2)], [par('a', 'x', 0.1), par('b', 'x', 0.2), par('a', 'c', 3)])
  assert.deepEqual(ids(lista), ['a', 'x', 'b', 'c'])
  assert.deepEqual([lista[1].en_lugar_de, lista[1].cantidad_en_lugar_de], [['A', 'B'], 0.3])
  assert.deepEqual([lista[3].en_lugar_de, lista[3].cantidad_en_lugar_de], [['A'], 3])
  assert.deepEqual(lista[0].reemplazado_por.map((r) => [r.material, r.cantidad]), [['C', 3], ['X', 0.1]])
  assert.deepEqual(lista[2].reemplazado_por.map((r) => [r.material, r.cantidad]), [['X', 0.2]])
})
