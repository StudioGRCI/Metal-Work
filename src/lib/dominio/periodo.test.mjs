import test from 'node:test'
import assert from 'node:assert/strict'

import { periodoDeLaUrl, rangoDelPeriodo } from './periodo.ts'

const HOY = '2026-12-12'

test('el periodo del filtro de una lista: sin periodo no filtra', () => {
  assert.equal(periodoDeLaUrl(null, '2026-12-07', HOY), null)
  assert.equal(periodoDeLaUrl('quincena', '2026-12-07', HOY), null)
})

test('la semana va de lunes a domingo, con el día que se eligió', () => {
  const r = periodoDeLaUrl('semana', '2026-12-05', HOY)
  assert.equal(r.primerDia, '2026-11-30')
  assert.equal(r.ultimoDia, '2026-12-06')
  assert.equal(r.desde, '2026-11-30T00:00:00-05:00')
  assert.equal(r.hasta, '2026-12-07T00:00:00-05:00')
})

test('un día que no existe cae en hoy, no en un error', () => {
  assert.deepEqual(periodoDeLaUrl('mes', '2026-02-31', HOY), rangoDelPeriodo('mes', HOY, HOY))
})
