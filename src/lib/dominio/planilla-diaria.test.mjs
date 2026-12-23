import test from 'node:test'
import assert from 'node:assert/strict'
import { porElDescanso } from './planilla-diaria.ts'

test('un domingo o un feriado son 8 horas y se dice cuál', () => {
  assert.equal(porElDescanso('2026-11-08', 8), 'por domingo')
  assert.equal(porElDescanso('2026-12-08', 8), 'por feriado')
  assert.equal(porElDescanso('2026-01-31', 8), 'por feriado') // fin de mes que no es febrero
})

test('el último día de febrero dice que completa el mes', () => {
  assert.equal(porElDescanso('2023-02-28', 16), 'para completar los 30 días de febrero') // martes de taller
  assert.equal(porElDescanso('2027-02-28', 24), 'por domingo y para completar los 30 días de febrero')
  assert.equal(porElDescanso('2027-02-28', 16), 'para completar los 30 días de febrero') // el domingo ya se pagó
  assert.equal(porElDescanso('2027-02-28', 8), 'por domingo') // no estuvo todo el mes
  assert.equal(porElDescanso('2027-02-21', 8), 'por domingo')
})

test('en un bisiesto lo que falta son 8 horas, el día 29', () => {
  assert.equal(porElDescanso('2028-02-29', 8), 'para completar los 30 días de febrero') // martes de taller
  assert.equal(porElDescanso('2032-02-29', 8), 'por domingo')
  assert.equal(porElDescanso('2032-02-29', 16), 'por domingo y para completar los 30 días de febrero')
  assert.equal(porElDescanso('2028-02-28', 8), 'por feriado')
})
