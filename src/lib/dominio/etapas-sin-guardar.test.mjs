import test from 'node:test'
import assert from 'node:assert/strict'
import { cuantoCambiaron, lasEtapasCambiaron, leerSinGuardar, loQueFalta, loQueHabiasPuesto, sumarALaNota, textoDelPedido, trasGuardar } from './etapas-sin-guardar.ts'

const area = (id) => ({ mtz: 'Maestranza', prd: 'Producción' })[id] ?? ''
const textos = (pedidos) => pedidos.map((p) => textoDelPedido(p, area))
const antes = [
  { id: 'a', nombre: 'Corte', area: 'mtz', peso: 40 },
  { id: 'b', nombre: 'Armado', area: 'prd', peso: 20 },
  { id: 'c', nombre: 'Pintura', area: 'prd', peso: 10 },
]
const soldadura = { id: 'n', nombre: 'Soldadura', area: 'prd', peso: 5 }

test('el rechazo se parte en lo que pasó y los cambios, uno por renglón', () => {
  assert.deepEqual(lasEtapasCambiaron('Las etapas de la OT 1-2099 cambiaron mientras las editabas. Lo tuyo no se guardó.\nSe agregó «Corte, plegado; y más» (10 %).\nCambió el orden.'), {
    que: 'Las etapas de la OT 1-2099 cambiaron mientras las editabas. Lo tuyo no se guardó.',
    cambios: ['Se agregó «Corte, plegado; y más» (10 %).', 'Cambió el orden.'],
  })
  assert.deepEqual(lasEtapasCambiaron('La etapa Corte ya tiene avance o trabajo vinculado; reasígnalo antes de quitarla.')?.cambios, [])
  assert.equal(lasEtapasCambiaron('No repitas nombres ni identificadores de etapa.'), null)
  assert.equal(lasEtapasCambiaron(null), null)
})

test('la etapa programada o ya empezada no cuenta como diferencia: las etapas están igual', () => {
  const que = 'Las etapas de la OT 1-2099 cambiaron mientras las editabas. Lo tuyo no se guardó.'
  assert.equal(cuantoCambiaron(`${que}\nSe agregó «Corte» (10 %).\n«Armado» pasó de 30 a 35 %.`), 2)
  assert.equal(cuantoCambiaron(`${que}\nAdministración programó las fechas de «Corte», que ibas a quitar.`), 0)
  assert.equal(cuantoCambiaron('La etapa Corte ya tiene avance o trabajo vinculado; reasígnalo antes de quitarla.'), 0)
  assert.equal(cuantoCambiaron('No repitas nombres ni identificadores de etapa.'), undefined)
  assert.equal(cuantoCambiaron(undefined), undefined)
})

test('lo que habías puesto dice solo lo distinto de como estaban al abrir', () => {
  assert.deepEqual(loQueHabiasPuesto(antes, antes), [])
  assert.deepEqual(textos(loQueHabiasPuesto(antes, [{ ...antes[1], nombre: 'Armado final ', area: 'mtz', peso: 25 }, antes[0], soldadura])), [
    'En «Armado» ponías nombre «Armado final», área Maestranza, peso 25 %.',
    'Agregabas «Soldadura», Producción, 5 %.',
    'Quitabas «Pintura».',
    'Cambiabas el orden.',
  ])
})

test('al guardar por partes queda anotado lo que todavía falta, y nada si ya está todo', () => {
  const nota = { que: 'Cambiaron.', cambios: ['Se agregó «Lijado» (5 %).'], pedidos: loQueHabiasPuesto(antes, [{ ...antes[1], nombre: 'Armado final', peso: 25 }, antes[0], soldadura]) }
  const guardadas = [antes[0], { ...antes[1], peso: 25 }, antes[2], { id: 'otra', nombre: ' soldadura ', area: 'prd', peso: 3 }]
  const queda = trasGuardar(nota, guardadas)
  assert.deepEqual([queda.que, queda.cambios], [null, []])
  assert.deepEqual(textos(queda.pedidos), ['En «Armado» ponías nombre «Armado final».', 'Quitabas «Pintura».'])
  assert.equal(trasGuardar(queda, [{ ...antes[1], nombre: 'Armado final' }]), null)
  assert.equal(trasGuardar(null, antes), null)
  // El cambio de una etapa que ya no está no se puede repetir.
  assert.deepEqual(loQueFalta([{ tipo: 'cambiar', id: 'z', era: 'Lijado', peso: 5 }], antes), [])
})

test('otro rechazo suma lo nuevo a lo que seguía por repetir', () => {
  const primera = { que: 'Cambiaron.', cambios: [], pedidos: loQueHabiasPuesto(antes, [antes[0], { ...antes[1], area: 'mtz', peso: 25 }, antes[2], soldadura]) }
  const escrito = [antes[0], { ...antes[1], peso: 30 }, antes[2], { ...soldadura, id: 'm', nombre: 'Granallado' }]
  const segunda = sumarALaNota(primera, { que: 'Otra vez.', cambios: ['Cambió el orden.'] }, loQueHabiasPuesto(antes, escrito), escrito)
  assert.deepEqual([segunda.que, segunda.cambios], ['Otra vez.', ['Cambió el orden.']])
  assert.deepEqual(textos(segunda.pedidos), [
    'En «Armado» ponías área Maestranza.',
    'Agregabas «Soldadura», Producción, 5 %.',
    'En «Armado» ponías peso 30 %.',
    'Agregabas «Granallado», Producción, 5 %.',
  ])
})

test('la nota guardada en la pestaña vuelve igual, y la que no se entiende no sale', () => {
  const nota = { que: null, cambios: [], pedidos: loQueHabiasPuesto(antes, [{ ...antes[0], peso: 1 }, soldadura]) }
  assert.deepEqual(leerSinGuardar(JSON.stringify(nota)), nota)
  for (const mala of [null, '', 'no es json', 'null', '{}', '[]', '{"que":1,"cambios":[],"pedidos":[]}', '{"que":null,"cambios":[],"pedidos":[{"tipo":"otro"}]}']) assert.equal(leerSinGuardar(mala), null)
})
