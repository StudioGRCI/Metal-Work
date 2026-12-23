import test from 'node:test'
import assert from 'node:assert/strict'
import { porElDescanso, porQueSinTaller } from './planilla-diaria.ts'

test('un domingo o un feriado son 8 horas y se dice cuál', () => {
  assert.equal(porElDescanso('2026-11-08', 8, 'domingo'), 'por domingo')
  assert.equal(porElDescanso('2026-12-08', 8, 'feriado'), 'por feriado')
  assert.equal(porElDescanso('2026-01-31', 8, 'feriado'), 'por feriado') // fin de mes que no es febrero
  assert.equal(porElDescanso('2026-11-14', 8, 'día sin taller'), 'por día sin taller')
  assert.equal(porElDescanso('2026-12-08', 8, null), 'por descanso') // el feriado se quitó después de pagarlo
})

test('un sábado que la empresa no abre no se llama feriado', () => {
  assert.equal(porQueSinTaller('2026-11-14', false), 'día sin taller')
  assert.equal(porQueSinTaller('2026-11-08', false), 'domingo')
  assert.equal(porQueSinTaller('2026-11-08', true), 'domingo')
  assert.equal(porQueSinTaller('2026-12-08', true), 'feriado')
})

test('el último día de febrero dice que completa el mes', () => {
  assert.equal(porElDescanso('2023-02-28', 16, null), 'para completar los 30 días de febrero') // martes de taller
  assert.equal(porElDescanso('2027-02-28', 24, 'domingo'), 'por domingo y para completar los 30 días de febrero')
  assert.equal(porElDescanso('2027-02-28', 16, 'domingo'), 'para completar los 30 días de febrero') // el domingo ya se pagó
  assert.equal(porElDescanso('2027-02-28', 8, 'domingo'), 'por domingo') // no estuvo todo el mes
  assert.equal(porElDescanso('2027-02-21', 8, 'domingo'), 'por domingo')
})

test('en un bisiesto lo que falta son 8 horas, el día 29', () => {
  assert.equal(porElDescanso('2028-02-29', 8, null), 'para completar los 30 días de febrero') // martes de taller
  assert.equal(porElDescanso('2032-02-29', 8, 'domingo'), 'por domingo')
  assert.equal(porElDescanso('2032-02-29', 16, 'domingo'), 'por domingo y para completar los 30 días de febrero')
  assert.equal(porElDescanso('2028-02-28', 8, 'feriado'), 'por feriado')
})
