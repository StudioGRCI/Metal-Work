/**
 * Lo que el recibo por honorarios suma además del monto fijo:
 * node --test src/lib/dominio/rxh-personal.test.mjs
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { avisoDeLoQueSuma, loQueSuma } from './rxh-personal.ts'

const extras = (fecha, monto) => ({ concepto: 'EXTRAS', fecha, horas: 2, monto, detalle: `2 h extras del ${fecha}`, clave: `EXTRAS|${fecha}` })
const devuelto = { concepto: 'TARDANZAS', fecha: '2026-12-01', horas: null, monto: 90.1, detalle: 'Se devuelve', clave: 'TARDANZAS|2026-12-01' }

test('va todo lo que espera hasta el último día del recibo, también lo de antes', () => {
  const porSumar = [extras('2026-11-28', 31.25), devuelto, extras('2026-12-15', 31.25), extras('2026-12-16', 50)]
  assert.deepEqual(loQueSuma(porSumar, '2026-12-15'), { items: porSumar.slice(0, 3), monto: 152.6 })
  assert.deepEqual(loQueSuma(porSumar, '2026-11-30').items.map((x) => x.fecha), ['2026-11-28'])
})

test('sin la remuneración de alguno no se inventa el total', () => {
  assert.equal(loQueSuma([extras('2026-12-02', null), devuelto], '2026-12-31').monto, null)
})

test('sin fecha hasta, o sin nada por sumar, no hay nada', () => {
  assert.deepEqual(loQueSuma([devuelto], ''), { items: [], monto: 0 })
  assert.deepEqual(loQueSuma([], '2026-12-31'), { items: [], monto: 0 })
})

test('la marca y el monto dicen lo mismo, o se avisa', () => {
  const aviso = (marcada, aparta, suma) => avisoDeLoQueSuma({ marcada, aparta, suma })
  // Marcado: el fijo tal cual no lo lleva, se sepa o no cuánto es (Contabilidad no lo ve).
  assert.match(aviso(true, 0, 152.6), /es solo su fijo/)
  assert.match(aviso(true, 0, null), /es solo su fijo/)
  assert.match(aviso(true, 100, 152.6), /no llega a su fijo más lo que suma/)
  assert.match(aviso(true, -100, null), /no llega/)
  assert.equal(aviso(true, 152.6, 152.6), null)
  assert.equal(aviso(true, 100, null), null)
  // Sin marcar: si el monto ya lo lleva, se le sumaría dos veces.
  assert.match(aviso(false, 152.6, 152.6), /ya pasa su fijo/)
  // Lleva una parte: no se marca (la marca es todo), pero se dice que todo sigue esperando.
  assert.match(aviso(false, 100, 152.6), /todo vuelve a esperar al siguiente/)
  assert.equal(aviso(false, -100, 152.6), null)
  assert.equal(aviso(false, 200, null), null)
  assert.equal(aviso(false, 0, 0), null)
  // Sin monto escrito, todavía nada.
  assert.equal(aviso(true, null, 152.6), null)
})
