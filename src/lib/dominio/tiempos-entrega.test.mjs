import test from 'node:test'
import assert from 'node:assert/strict'
import {
  esDelColor,
  esperaEtapas,
  insigniasDelCodigo,
  loQueEsperaLaOt,
  loQueReabreLaPrimeraEtapa,
  loQueSeReabrio,
  pesoEnElTablero,
  yaNoEsperaEtapas,
} from './tiempos-entrega.ts'

const sinPlanos = (...nombres) => nombres.map((area) => ({ area, peso_de_sus_planos: 0 }))

test('a quien reparte las etapas se le dice qué hacer con el área que falta', () => {
  assert.equal(loQueEsperaLaOt(sinPlanos('Acabados'), true), 'La OT no termina hasta que Acabados tenga su etapa, o marques que esta unidad no la lleva.')
  assert.equal(
    loQueEsperaLaOt(sinPlanos('Producción', 'Acabados'), true),
    'La OT no termina hasta que Producción y Acabados tengan su etapa, o marques que esta unidad no las lleva.',
  )
  assert.equal(
    loQueEsperaLaOt(sinPlanos('Maestranza', 'Producción', 'Acabados'), true),
    'La OT no termina hasta que Maestranza, Producción y Acabados tengan su etapa, o marques que esta unidad no las lleva.',
  )
})

test('a quien consulta se le dice de quién se espera', () => {
  assert.equal(
    loQueEsperaLaOt(sinPlanos('Acabados'), false),
    'La OT no termina hasta que Acabados tenga su etapa, o Recursos Humanos marque que esta unidad no la lleva.',
  )
})

test('el área con planos que llevan porcentaje de la unidad no se marca, y no se ofrece', () => {
  assert.equal(loQueEsperaLaOt([{ area: 'Producción', peso_de_sus_planos: 50 }], true), 'La OT no termina hasta que Producción tenga su etapa.')
  assert.equal(
    loQueEsperaLaOt([{ area: 'Producción', peso_de_sus_planos: 50 }, ...sinPlanos('Acabados')], true),
    'La OT no termina hasta que Producción y Acabados tengan su etapa, o marques que esta unidad no las lleva.',
  )
})

test('a quien da la primera etapa se le dice qué OT vuelve a abrirse', () => {
  assert.equal(loQueReabreLaPrimeraEtapa([]), null)
  assert.equal(
    loQueReabreLaPrimeraEtapa(['0001-2026']),
    'Administración ya dio por terminada la OT 0001-2026: con la primera etapa vuelve a abrirse hasta que Maestranza, Producción y Acabados cierren la suya.',
  )
  assert.equal(
    loQueReabreLaPrimeraEtapa(['0001-2026', '0002-2026']),
    'Administración ya dio por terminadas las OT 0001-2026 y 0002-2026: con la primera etapa vuelven a abrirse hasta que Maestranza, Producción y Acabados cierren la suya.',
  )
  assert.match(loQueReabreLaPrimeraEtapa(null), /^No se pudo leer/)
})

test('después de darla se dicen solo las que de verdad volvieron a abrirse', () => {
  assert.equal(loQueSeReabrio([]), '')
  assert.equal(loQueSeReabrio(['0001-2026']), ' La OT 0001-2026 volvió a abrirse.')
  assert.equal(loQueSeReabrio(['0001-2026', '0002-2026']), ' Las OT 0001-2026 y 0002-2026 volvieron a abrirse.')
})

test('sin etapas y con su única OT terminada, el código ya no espera que se las repartan', () => {
  const codigo = { etapas: 0, ot_estado: 'TERMINADA', ots_abiertas: 1 }
  assert.equal(yaNoEsperaEtapas(codigo), true)
  assert.equal(yaNoEsperaEtapas({ ...codigo, etapas: 2 }), false)
  assert.equal(yaNoEsperaEtapas({ ...codigo, ot_estado: 'EN_PROCESO' }), false)
  assert.equal(yaNoEsperaEtapas({ ...codigo, ot_estado: null, ots_abiertas: 0 }), false)
  // Otra OT del mismo código sigue abierta: esa sí las espera.
  assert.equal(yaNoEsperaEtapas({ ...codigo, ots_abiertas: 2 }), false)
  // «Te toca» y el tablero cuentan con esto: los sin repartir menos los que ya no esperan nada.
  assert.equal(esperaEtapas(codigo), false)
  assert.equal(esperaEtapas({ ...codigo, ot_estado: 'EN_PROCESO' }), true)
  assert.equal(esperaEtapas({ ...codigo, etapas: 2, ot_estado: 'EN_PROCESO' }), false)
})

const enElTablero = (semaforo, etapas = 0, ot_estado = 'EN_PROCESO') => ({ semaforo, etapas, ot_estado, ots_abiertas: 1 })
const dichas = (c) => insigniasDelCodigo(c).map((i) => i.etiqueta)

test('el código sin repartir no va «A tiempo»: ni en su fila ni en la cuenta', () => {
  assert.deepEqual(dichas(enElTablero('VERDE')), ['Sin etapas'])
  assert.equal(esDelColor(enElTablero('VERDE'), 'VERDE'), false)
  assert.deepEqual(dichas(enElTablero('VERDE', 3)), ['A tiempo'])
  assert.equal(esDelColor(enElTablero('VERDE', 3), 'VERDE'), true)
  // Su única OT ya terminó: no espera nada, y queda como estaba.
  assert.deepEqual(dichas(enElTablero('VERDE', 0, 'TERMINADA')), ['A tiempo'])
  assert.equal(esDelColor(enElTablero('VERDE', 0, 'TERMINADA'), 'VERDE'), true)
})

test('lo vencido y lo por vencer se dicen igual, con «Sin etapas» al lado', () => {
  assert.deepEqual(dichas(enElTablero('ROJO')), ['Vencido', 'Sin etapas'])
  assert.deepEqual(dichas(enElTablero('AMBAR')), ['Por vencer', 'Sin etapas'])
  assert.deepEqual(dichas(enElTablero('SIN_FECHA')), ['Sin fechas', 'Sin etapas'])
  assert.equal(esDelColor(enElTablero('ROJO'), 'ROJO'), true)
  assert.equal(esDelColor(enElTablero('ROJO'), 'AMBAR'), false)
})

test('los que esperan sus etapas van detrás de lo vencido y lo por vencer, y antes del resto', () => {
  const lista = [enElTablero('SIN_FECHA', 2), enElTablero('VERDE', 2), enElTablero('SIN_FECHA'), enElTablero('AMBAR', 2), enElTablero('ROJO')]
  assert.deepEqual(
    lista.sort((a, b) => pesoEnElTablero(a) - pesoEnElTablero(b)).map((c) => `${c.semaforo}:${c.etapas}`),
    ['ROJO:0', 'AMBAR:2', 'SIN_FECHA:0', 'VERDE:2', 'SIN_FECHA:2'],
  )
})
