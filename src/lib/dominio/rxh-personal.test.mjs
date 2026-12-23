/**
 * Lo que el recibo por honorarios suma además del monto fijo:
 * node --test src/lib/dominio/rxh-personal.test.mjs
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { loQueSuma } from './rxh-personal.ts'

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
