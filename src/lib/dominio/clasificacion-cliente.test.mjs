import test from 'node:test'
import assert from 'node:assert/strict'

import { esClasificacion, significadoDe, textoDeLaRegla } from './clasificacion-cliente.ts'

test('la regla se dice con la cifra vigente', () => {
  assert.equal(textoDeLaRegla(3, 12), '3 o más unidades en los últimos 12 meses')
  assert.equal(textoDeLaRegla(2, 1), '2 o más unidades en el último mes')
  assert.equal(significadoDe('OCASIONAL', 4, 6), 'Compró alguna unidad, pero menos de 4 en los últimos 6 meses.')
})

test('solo las cuatro clasificaciones de la base', () => {
  assert.ok(esClasificacion('POTENCIAL'))
  assert.ok(!esClasificacion('potencial'))
  assert.ok(!esClasificacion('toString'))
})
