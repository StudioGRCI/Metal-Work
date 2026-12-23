import test from 'node:test'
import assert from 'node:assert/strict'
import { compradoParaSi, enlazarReemplazos, nadaParaSi, pasaLoDisenado, pedidoSinComprar, soloVaPorOtro } from './reemplazos-de-material.ts'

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

test('la milésima del redondeo no cuenta como comprado para el material mismo', () => {
  // Tres tercios de 10 dan 9.999; dos de 3.333 contra 6.667 dan 6.666.
  assert.equal(compradoParaSi({ comprado: 10, cantidad_en_lugar_de: 9.999, en_lugar_de: ['A', 'B', 'C'] }), 0)
  assert.equal(compradoParaSi({ comprado: 6.667, cantidad_en_lugar_de: 6.666, en_lugar_de: ['A', 'B'] }), 0)
  assert.equal(compradoParaSi({ comprado: 3, cantidad_en_lugar_de: 3, en_lugar_de: ['A'] }), 0)
  assert.equal(compradoParaSi({ comprado: 5.3, cantidad_en_lugar_de: 2.1, en_lugar_de: ['A'] }), 3.2)
  assert.equal(compradoParaSi({ comprado: 0.001, cantidad_en_lugar_de: 0, en_lugar_de: [] }), 0.001)
})

test('lo suyo falta entero solo si Diseño lo puso, todo va por otro y nada salió', () => {
  const x = { disenado: 2, comprado: 3, salido: 0, reemplazado_por: [], en_lugar_de: ['A'], cantidad_en_lugar_de: 3 }
  assert.equal(soloVaPorOtro(x), true)
  assert.equal(soloVaPorOtro({ ...x, salido: 2 }), false)
  assert.equal(soloVaPorOtro({ ...x, comprado: 4 }), false)
  assert.equal(soloVaPorOtro({ ...x, disenado: null }), false)
  assert.equal(soloVaPorOtro({ ...x, en_lugar_de: [], cantidad_en_lugar_de: 0, comprado: 0 }), false)
})

test('en cadena o cruzados, lo suyo sí se compró: en otro material', () => {
  const fila = (id, disenado, comprado) => ({ ...m(id, disenado, comprado), salido: 0 })
  // R lo cubre S y S lo cubre T.
  const [r, s] = enlazarReemplazos([fila('r', 3, 0), fila('s', 3, 3), fila('t', null, 3)], [par('r', 's', 3), par('s', 't', 3)])
  // P por Q y Q por P.
  const [p, q] = enlazarReemplazos([fila('p', 2, 2), fila('q', 2, 2)], [par('p', 'q', 2), par('q', 'p', 2)])
  for (const x of [r, s, p, q]) {
    assert.equal(nadaParaSi(x), true)
    assert.equal(x.reemplazado_por.length, 1)
    assert.equal(soloVaPorOtro(x), false)
  }
})

test('pasa lo diseñado sin contar lo del otro ni las milésimas del redondeo', () => {
  const x = { disenado: 10, comprado: 12.667, salido: 0, pedido: 0, unidad: 'UND', reemplazado_por: [], en_lugar_de: ['A', 'B'], cantidad_en_lugar_de: 2.666 }
  assert.equal(pasaLoDisenado(x), false)
  assert.equal(pasaLoDisenado({ ...x, comprado: 12.669 }), true)
  assert.equal(pasaLoDisenado({ ...x, salido: 13 }), true)
  assert.equal(pasaLoDisenado({ ...x, en_lugar_de: [], cantidad_en_lugar_de: 0, comprado: 10.001 }), true)
  assert.equal(pasaLoDisenado({ ...x, en_lugar_de: [], cantidad_en_lugar_de: 0, comprado: 10 }), false)
  assert.equal(pasaLoDisenado({ ...x, disenado: null }), false)
  // Lo que sigue en requerimiento se suma: pedido dos veces pasa lo diseñado aunque nadie lo compre.
  const y = { ...x, comprado: 0, en_lugar_de: [], cantidad_en_lugar_de: 0 }
  assert.equal(pasaLoDisenado({ ...y, pedido: 10 }), false)
  assert.equal(pasaLoDisenado({ ...y, pedido: 20 }), true)
  assert.equal(pasaLoDisenado({ ...y, comprado: 7, salido: 2, pedido: 3 }), false)
  assert.equal(pasaLoDisenado({ ...y, comprado: 7, pedido: 4 }), true)
  assert.equal(pasaLoDisenado({ ...y, disenado: null, pedido: 4 }), false)
})

test('pedir otra vez lo que ya se compró en otra marca pasa lo diseñado', () => {
  const enOtraMarca = (cantidad, unidad = 'UND') => [{ material: 'X', unidad, cantidad }]
  const x = { disenado: 4, comprado: 0, salido: 0, pedido: 4, unidad: 'UND', reemplazado_por: enOtraMarca(4), en_lugar_de: [], cantidad_en_lugar_de: 0 }
  assert.equal(pasaLoDisenado(x), true)
  assert.equal(pasaLoDisenado({ ...x, pedido: 1 }), true)
  // Una parte se compró en otra marca y el resto sigue pedido: es justo lo diseñado, también con el tercio redondeado.
  assert.equal(pasaLoDisenado({ ...x, pedido: 1, reemplazado_por: enOtraMarca(3) }), false)
  assert.equal(pasaLoDisenado({ ...x, disenado: 10, pedido: 6.666, reemplazado_por: enOtraMarca(3.335) }), false)
  // Sin nada pendiente, comprar de más en otra marca no se juzga aquí: lo dice la fila del reemplazo.
  assert.equal(pasaLoDisenado({ ...x, pedido: 0, reemplazado_por: enOtraMarca(6) }), false)
  // En otra unidad las cantidades no se suman.
  assert.equal(pasaLoDisenado({ ...x, pedido: 1, reemplazado_por: enOtraMarca(4, 'KG') }), false)
})

test('lo que sigue pedido se dice, también con una parte ya comprada o salida', () => {
  const uno = (mas) => ({ disenado: 4, comprado: 0, salido: 0, pedido: 4, reemplazado_por: [], en_lugar_de: [], cantidad_en_lugar_de: 0, ...mas })
  assert.equal(pedidoSinComprar(uno({})), 4)
  assert.equal(pedidoSinComprar(uno({ pedido: 3 })), 3)
  assert.equal(pedidoSinComprar(uno({ pedido: 0 })), 0)
  assert.equal(pedidoSinComprar(uno({ comprado: 1, pedido: 3 })), 3)
  assert.equal(pedidoSinComprar(uno({ salido: 1, pedido: 3 })), 3)
  // Lo comprado va en lugar de otro: lo suyo sigue pedido y sin comprar.
  assert.equal(pedidoSinComprar(uno({ comprado: 2, en_lugar_de: ['A'], cantidad_en_lugar_de: 2 })), 4)
  // Con reemplazo para una parte, el resto pedido también se dice.
  assert.equal(pedidoSinComprar(uno({ pedido: 1, reemplazado_por: [{ material: 'X', unidad: 'UND', cantidad: 3 }] })), 1)
  // Fuera de la lista de Diseño no hay nada que pedir.
  assert.equal(pedidoSinComprar(uno({ disenado: null })), 0)
})
