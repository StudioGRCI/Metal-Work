import test from 'node:test'
import assert from 'node:assert/strict'
import { margenDelCodigo } from './margen-del-cierre.ts'

const margen = (pct, pen) => ({ pct, pen })

test('con el costeo abierto, el margen es el de hoy', () => {
  assert.deepEqual(margenDelCodigo(margen(20.4, 2040), null), { pct: 20.4, pen: 2040, alCierre: false, hoy: null })
  assert.deepEqual(margenDelCodigo(margen(null, null), null), { pct: null, pen: null, alCierre: false, hoy: null })
})

test('con el costeo cerrado manda el congelado, y el de hoy va aparte', () => {
  // El caso de la supervisión: se cerró en 3.5 % y un gasto del mes lo dejó en -23.7 %.
  assert.deepEqual(margenDelCodigo(margen(-23.7, -4740), margen(3.5, 700)), {
    pct: 3.5,
    pen: 700,
    alCierre: true,
    hoy: { pct: -23.7, pen: -4740 },
  })
})

test('lo que no cambia el decimal que se ve no se anuncia', () => {
  assert.equal(margenDelCodigo(margen(20.42, 2042), margen(20.4, 2040)).hoy, null)
  assert.deepEqual(margenDelCodigo(margen(20.3, 2030), margen(20.4, 2040)).hoy, { pct: 20.3, pen: 2030 })
})

test('cerrado sin margen: no se pinta el de hoy como si fuera el del cierre', () => {
  assert.deepEqual(margenDelCodigo(margen(20, 2000), margen(null, null)), {
    pct: null,
    pen: null,
    alCierre: true,
    hoy: { pct: 20, pen: 2000 },
  })
})

test('a quien no ve el precio la base no le da ninguno', () => {
  assert.deepEqual(margenDelCodigo(margen(null, null), margen(null, null)), { pct: null, pen: null, alCierre: true, hoy: null })
})

test('cerrado con margen y hoy sin él (la cotización perdió su precio): queda el congelado', () => {
  assert.deepEqual(margenDelCodigo(margen(null, null), margen(12, 1200)), { pct: 12, pen: 1200, alCierre: true, hoy: null })
})
