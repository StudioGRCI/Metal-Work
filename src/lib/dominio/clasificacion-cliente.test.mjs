import test from 'node:test'
import assert from 'node:assert/strict'

import { esClasificacion, significadoDe, textoDeLaRegla } from './clasificacion-cliente.ts'

test('la regla se dice con la cifra vigente', () => {
  assert.equal(textoDeLaRegla(3, 12), '3 o más unidades (OT) en los últimos 12 meses')
  assert.equal(textoDeLaRegla(2, 1), '2 o más unidades (OT) en el último mes')
  assert.equal(significadoDe('OCASIONAL', 4, 6), 'Compró alguna unidad (OT), pero menos de 4 en los últimos 6 meses.')
  assert.equal(significadoDe('SIN_MOVIMIENTO', 3, 12), 'Ni cotización ni OT aprobada todavía.')
})

test('solo las cuatro clasificaciones de la base', () => {
  assert.ok(esClasificacion('POTENCIAL'))
  assert.ok(!esClasificacion('potencial'))
  assert.ok(!esClasificacion('toString'))
})
