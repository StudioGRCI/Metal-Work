import test from 'node:test'
import assert from 'node:assert/strict'
import { enlazarReemplazos, textoDelReemplazo } from './reemplazos-de-material.ts'

const m = (id, disenado, comprado = 0) => ({ material_id: id, material: id.toUpperCase(), disenado, comprado })
const par = (pedido_id, puesto_id) => ({ pedido_id, puesto_id })
const ids = (lista) => lista.map((x) => x.material_id)

test('el reemplazo se enlaza con lo diseñado y sube debajo de él, sin mover cantidades', () => {
  const lista = enlazarReemplazos([m('angulo', 2), m('plancha', 4), m('tubo', 1), m('otro', null, 5), m('importada', null, 3)], [par('plancha', 'importada')])
  assert.deepEqual(ids(lista), ['angulo', 'plancha', 'importada', 'tubo', 'otro'])
  assert.deepEqual(lista[1].reemplazado_por, ['IMPORTADA'])
  assert.deepEqual(lista[2].en_lugar_de, ['PLANCHA'])
  assert.equal(lista[1].comprado, 0)
  assert.equal(lista[2].comprado, 3)
  assert.deepEqual(lista[4].en_lugar_de, [])
})

test('solo cuenta el par que la tabla muestra', () => {
  // Lo pedido no está en la lista de Diseño, el reemplazo no está o no tiene nada.
  const lista = enlazarReemplazos([m('plancha', 4), m('suelto', null, 1), m('importada', null, 0)], [par('suelto', 'importada'), par('plancha', 'importada'), par('plancha', 'falta')])
  assert.ok(lista.every((x) => x.reemplazado_por.length === 0 && x.en_lugar_de.length === 0))
  assert.deepEqual(ids(lista), ['plancha', 'suelto', 'importada'])
})

test('un reemplazo de dos materiales sale una vez, y el que está en la lista no se mueve', () => {
  const lista = enlazarReemplazos([m('a', 1), m('b', 1), m('c', 2, 3), m('x', null, 2)], [par('a', 'x'), par('b', 'x'), par('a', 'c')])
  assert.deepEqual(ids(lista), ['a', 'x', 'b', 'c'])
  assert.deepEqual(lista[1].en_lugar_de, ['A', 'B'])
  assert.deepEqual(lista[3].en_lugar_de, ['A'])
  assert.equal(textoDelReemplazo(lista[0].reemplazado_por), 'Se compró C y X en su lugar.')
  assert.equal(textoDelReemplazo([]), null)
})
