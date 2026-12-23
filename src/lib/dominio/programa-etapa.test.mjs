import test from 'node:test'
import assert from 'node:assert/strict'
import { lasEtapasCambiaron, loQueHabiasPuesto } from './programa-etapa.ts'

test('el rechazo se parte en lo que pasó y los cambios, uno por renglón', () => {
  assert.deepEqual(lasEtapasCambiaron('Las etapas de la OT 1-2099 cambiaron mientras las editabas. Lo tuyo no se guardó.\nSe agregó «Corte, plegado; y más» (10 %).\nCambió el orden.'), {
    que: 'Las etapas de la OT 1-2099 cambiaron mientras las editabas. Lo tuyo no se guardó.',
    cambios: ['Se agregó «Corte, plegado; y más» (10 %).', 'Cambió el orden.'],
  })
  assert.deepEqual(lasEtapasCambiaron('La etapa Corte ya tiene avance o trabajo vinculado; reasígnalo antes de quitarla.')?.cambios, [])
  assert.equal(lasEtapasCambiaron('No repitas nombres ni identificadores de etapa.'), null)
  assert.equal(lasEtapasCambiaron(null), null)
})

test('lo que habías puesto dice solo lo distinto de como estaban al abrir', () => {
  const area = (id) => ({ mtz: 'Maestranza', prd: 'Producción' })[id] ?? ''
  const antes = [
    { id: 'a', nombre: 'Corte', area: 'mtz', peso: 40 },
    { id: 'b', nombre: 'Armado', area: 'prd', peso: 20 },
    { id: 'c', nombre: 'Pintura', area: 'prd', peso: 10 },
  ]
  assert.deepEqual(loQueHabiasPuesto(antes, antes, area), [])
  assert.deepEqual(
    loQueHabiasPuesto(antes, [{ ...antes[1], nombre: 'Armado final ', area: 'mtz', peso: 25 }, { ...antes[0] }, { id: 'n', nombre: 'Soldadura', area: 'prd', peso: 5 }, { id: 'z', nombre: '', area: '', peso: 0 }], area),
    [
      'En «Armado» ponías nombre «Armado final», área Maestranza, peso 25 %.',
      'Agregabas «Soldadura», Producción, 5 %.',
      'Agregabas una etapa sin nombre.',
      'Quitabas «Pintura».',
      'Cambiabas el orden.',
    ],
  )
})
