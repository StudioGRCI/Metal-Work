import assert from 'node:assert/strict'
import { test } from 'node:test'

import { polizaDeLaLista } from './activos.ts'

const HOY = '2026-12-23'
const poliza = (id, vigente_hasta, mas = {}) => ({ id, tipo: 'SOAT', vigente_hasta, anulada_en: null, ...mas })
const deLaLista = (estado, polizas, tipo = 'SOAT') => polizaDeLaLista({ estado, polizas }, tipo, HOY)?.id ?? null

test('la lista de lo por pagar ofrece la póliza que vale de un activo en uso', () => {
  const vieja = poliza('vieja', '2027-01-10')
  const nueva = poliza('nueva', '2028-01-10')
  assert.equal(deLaLista('EN_USO', [vieja]), 'vieja')
  assert.equal(deLaLista('EN_USO', [vieja, nueva]), 'nueva')
  // Anulada la renovada, vuelve a valer la de antes.
  assert.equal(deLaLista('EN_USO', [vieja, { ...nueva, anulada_en: '2026-12-20T10:00:00Z' }]), 'vieja')
  // Vence hoy: todavía vale.
  assert.equal(deLaLista('EN_USO', [poliza('hoy', HOY)]), 'hoy')
  assert.equal(deLaLista('EN_USO', [poliza('vencida', '2026-12-22')]), null)
  assert.equal(deLaLista('EN_USO', [vieja], 'SEGURO'), null)
  for (const estado of ['VENDIDO', 'TRASPASADO', 'DADO_DE_BAJA']) assert.equal(deLaLista(estado, [vieja]), null)
})
