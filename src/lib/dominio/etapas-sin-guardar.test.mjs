import test from 'node:test'
import assert from 'node:assert/strict'
import { cuantoCambiaron, lasEtapasCambiaron, leerSinGuardar, loQueFalta, loQueHabiasPuesto, notaDeAhora, sumarALaNota, textoDelPedido, trasGuardar } from './etapas-sin-guardar.ts'

const area = (id) => ({ mtz: 'Maestranza', prd: 'Producción' })[id] ?? ''
const textos = (pedidos) => pedidos.map((p) => textoDelPedido(p, area).replaceAll('\u00a0', ' '))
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
    'Cambiabas el orden: «Armado final», «Corte».',
  ])
})

test('la cifra y su signo no se parten en dos renglones', () => {
  assert.equal(textoDelPedido({ tipo: 'agregar', ...soldadura }, area), 'Agregabas «Soldadura», Producción, 5\u00a0%.')
  assert.equal(textoDelPedido({ tipo: 'cambiar', id: 'a', era: 'Corte', peso: 30 }, area), 'En «Corte» ponías peso 30\u00a0%.')
})

test('la etapa nueva puesta entre otras dice su lugar, y falta hasta que quede ahí', () => {
  const pedidos = loQueHabiasPuesto(antes, [antes[0], soldadura, antes[1], antes[2]])
  const lugar = 'Ponías «Soldadura» antes de «Armado».'
  assert.deepEqual(textos(pedidos), ['Agregabas «Soldadura», Producción, 5 %.', lugar])
  assert.deepEqual(textos(loQueHabiasPuesto(antes, [soldadura, antes[2]])), ['Agregabas «Soldadura», Producción, 5 %.', 'Quitabas «Corte».', 'Quitabas «Armado».', 'Ponías «Soldadura» antes de «Pintura».'])
  // Sin ella en la lista, su lugar sigue anotado aunque las demás estén en orden.
  assert.deepEqual(textos(loQueFalta(pedidos, [...antes, { id: 'l', nombre: 'Lijado', area: 'prd', peso: 5 }])), textos(pedidos))
  // Repetida al final (otro identificador), falta el lugar; puesta en su sitio, nada.
  const nota = { que: 'Cambiaron.', cambios: [], pedidos }
  const repetida = { ...soldadura, id: 'm' }
  assert.deepEqual(textos(trasGuardar(nota, antes, [...antes, repetida]).pedidos), [lugar])
  assert.equal(trasGuardar(nota, antes, [antes[0], repetida, antes[1], antes[2]]), null)
  assert.equal(notaDeAhora(nota, [antes[0], soldadura, antes[1], antes[2]]), null)
  // Guardada al final, la lista de la pantalla tarda un instante en traerla: la nota no se va por eso.
  const queda = trasGuardar(nota, antes, [...antes, repetida])
  assert.deepEqual(notaDeAhora(queda, antes), queda)
})

test('de lo pedido falta solo lo que las etapas de ahora no tienen', () => {
  const pedidos = loQueHabiasPuesto(antes, [{ ...antes[1], peso: 25 }, antes[0], soldadura])
  assert.deepEqual(textos(loQueFalta(pedidos, antes)), textos(pedidos))
  // Entró sin que llegara la respuesta y otra persona bajó una: falta su diferencia.
  assert.deepEqual(textos(loQueFalta(pedidos, [{ ...antes[1], peso: 25 }, antes[0], { ...soldadura, peso: 3 }])), ['En «Soldadura» ponías peso 5 %.'])
  // Otra persona puso una con el mismo nombre, y sigue la que se quitaba.
  assert.deepEqual(textos(loQueFalta(pedidos, [...antes, { id: 'otra', nombre: ' soldadura', area: 'mtz', peso: 5 }])), [
    'En «Armado» ponías peso 25 %.', 'En «soldadura» ponías área Producción.', 'Quitabas «Pintura».', 'Cambiabas el orden: «Armado», «Corte».',
  ])
  // El orden se mira entre las que siguen; el cambio de la que ya no está se queda.
  assert.deepEqual(textos(loQueFalta(pedidos, [antes[0]])), ['En «Armado» ponías peso 25 %.', 'Agregabas «Soldadura», Producción, 5 %.'])
})

test('la nota se pinta contra las etapas de ahora, y sin nada que repetir no sale', () => {
  const nota = { que: 'Cambiaron.', cambios: ['Se agregó «Lijado» (5 %).'], pedidos: loQueHabiasPuesto(antes, [...antes, soldadura, { ...soldadura, id: 'p', nombre: 'Pulido' }]) }
  assert.deepEqual(notaDeAhora(nota, antes), nota)
  const una = notaDeAhora(nota, [...antes, soldadura])
  assert.deepEqual([una.que, textos(una.pedidos)], ['Cambiaron.', ['Agregabas «Pulido», Producción, 5 %.']])
  assert.equal(notaDeAhora(nota, [...antes, soldadura, { ...soldadura, id: 'z', nombre: 'Pulido' }]), null)
  assert.equal(notaDeAhora(null, antes), null)
})

test('al guardar por partes queda anotado lo que todavía falta, y nada si ya está todo', () => {
  const nota = { que: 'Cambiaron.', cambios: ['Se agregó «Lijado» (5 %).'], pedidos: loQueHabiasPuesto(antes, [{ ...antes[1], nombre: 'Armado final', peso: 25 }, antes[0], soldadura]) }
  const queda = trasGuardar(nota, antes, [antes[0], { ...antes[1], peso: 25 }, antes[2]])
  assert.deepEqual([queda.que, queda.cambios], [null, []])
  assert.deepEqual(textos(queda.pedidos), [
    'En «Armado» ponías nombre «Armado final».', 'Agregabas «Soldadura», Producción, 5 %.', 'Quitabas «Pintura».', 'Cambiabas el orden: «Armado final», «Corte».',
  ])
  // Lo que la persona puso después distinto a propósito ya no falta.
  assert.deepEqual(textos(trasGuardar(nota, antes, [antes[2], { ...antes[1], nombre: 'Armado 2', peso: 22 }, antes[0], { ...soldadura, id: 'm', peso: 3 }]).pedidos), ['Quitabas «Pintura».'])
  // La que ya no está no se puede cambiar.
  assert.equal(trasGuardar({ que: null, cambios: [], pedidos: [{ tipo: 'cambiar', id: 'z', era: 'Lijado', peso: 5 }] }, antes, antes), null)
  assert.equal(trasGuardar(null, antes, antes), null)
})

test('otro rechazo suma lo nuevo a lo que seguía por repetir', () => {
  const rechazo = { que: 'Otra vez.', cambios: ['Cambió el orden.'] }
  const primera = sumarALaNota(null, { que: 'Cambiaron.', cambios: [] }, antes, [{ ...antes[1], area: 'mtz', peso: 25 }, antes[0], antes[2], soldadura])
  const segunda = sumarALaNota(primera, rechazo, antes, [antes[0], { ...antes[1], peso: 30 }, antes[2], { ...soldadura, id: 'm', nombre: 'Granallado' }])
  assert.deepEqual([segunda.que, segunda.cambios], ['Otra vez.', ['Cambió el orden.']])
  assert.deepEqual(textos(segunda.pedidos), [
    'En «Armado» ponías área Maestranza.',
    'Agregabas «Soldadura», Producción, 5 %.',
    'Cambiabas el orden: «Armado», «Corte», «Pintura».',
    'En «Armado» ponías peso 30 %.',
    'Agregabas «Granallado», Producción, 5 %.',
  ])
  // Lo mismo repetido no se anota dos veces.
  const escrito = [{ ...antes[1], area: 'mtz', peso: 25 }, antes[0], antes[2], { ...soldadura, id: 'm' }]
  assert.equal(sumarALaNota(primera, rechazo, antes, escrito).pedidos.length, primera.pedidos.length)
})

test('poner una nueva en medio no borra el orden que faltaba, ni al revés', () => {
  const orden = 'Cambiabas el orden: «Pintura», «Corte», «Armado».'
  const lijado = { id: 'l', nombre: 'Lijado', area: 'prd', peso: 5 }
  const nota = sumarALaNota(null, { que: 'Cambiaron.', cambios: [] }, antes, [antes[2], antes[0], antes[1]])
  assert.deepEqual(textos(nota.pedidos), [orden])
  const conLijado = [antes[0], antes[1], lijado, antes[2]]
  assert.deepEqual(textos(trasGuardar(nota, antes, conLijado).pedidos), [orden])
  // Otro rechazo: el orden pedido antes y, aparte, el lugar de la nueva.
  const otra = sumarALaNota(nota, { que: 'Otra vez.', cambios: [] }, antes, conLijado)
  assert.deepEqual(textos(otra.pedidos), [orden, 'Agregabas «Lijado», Producción, 5 %.', 'Ponías «Lijado» antes de «Pintura».'])
  // El lugar de una no se va al poner otra, y vale el último que se le dio.
  assert.deepEqual(textos(sumarALaNota(otra, { que: 'Y otra.', cambios: [] }, antes, [antes[0], soldadura, antes[1], antes[2]]).pedidos), [
    orden, 'Agregabas «Lijado», Producción, 5 %.', 'Ponías «Lijado» antes de «Pintura».', 'Agregabas «Soldadura», Producción, 5 %.', 'Ponías «Soldadura» antes de «Armado».',
  ])
  assert.deepEqual(textos(sumarALaNota(otra, { que: 'Y otra.', cambios: [] }, antes, [antes[0], { ...lijado, id: 'l2' }, antes[1], antes[2]]).pedidos), [
    orden, 'Agregabas «Lijado», Producción, 5 %.', 'Ponías «Lijado» antes de «Armado».',
  ])
  // Sin la que le seguía, ya no hay dónde ponerla.
  assert.deepEqual(textos(loQueFalta(otra.pedidos, [antes[0], antes[1]])), ['Agregabas «Lijado», Producción, 5 %.'])
})

test('el orden se mira por la etapa, no por el nombre que otra tomó', () => {
  const nota = sumarALaNota(null, { que: 'Cambiaron.', cambios: [] }, antes, [antes[1], antes[2], antes[0]])
  // Quitaron «Armado» y «Pintura» pasó a llamarse así: ya está antes de «Corte».
  assert.equal(notaDeAhora(nota, [{ ...antes[2], nombre: 'Armado' }, antes[0]]), null)
})

test('la nota guardada en la pestaña vuelve igual, y la que no se entiende no sale', () => {
  const nota = { que: null, cambios: [], pedidos: loQueHabiasPuesto(antes, [antes[1], soldadura, { ...antes[0], peso: 1 }]) }
  assert.deepEqual(leerSinGuardar(JSON.stringify(nota)), nota)
  for (const mala of [null, '', 'no es json', 'null', '{}', '[]', '{"que":1,"cambios":[],"pedidos":[]}', '{"que":null,"cambios":[],"pedidos":[{"tipo":"otro"}]}', '{"que":null,"cambios":[],"pedidos":[{"tipo":"orden"}]}', '{"que":null,"cambios":[],"pedidos":[{"tipo":"lugar","id":"a"}]}']) assert.equal(leerSinGuardar(mala), null)
})
