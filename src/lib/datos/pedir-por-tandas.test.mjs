import assert from 'node:assert/strict'
import test from 'node:test'

import { pedirPorTandas } from './pedir-por-tandas.ts'

const MAS_TARDE = () => Date.now() + 60_000
/** Una base que contesta como `cuentas_de_mi_puesto`, y que anota qué le pidieron cada vez. */
function base(contestar) {
  const pedidos = []
  return {
    pedidos,
    pedir: async (cuentas) => {
      pedidos.push(cuentas)
      return contestar(cuentas, pedidos.length)
    },
  }
}
const da = (cuenta) => ({ cuenta, dato: 1, fallo: null })
const no = (cuenta, fallo) => ({ cuenta, dato: null, fallo })
/** Con `trabada` pasándose siempre del corte: la que la sigue ya no se empieza. */
const conUnaTrabada = (trabada) => (cuentas) => {
  const i = cuentas.indexOf(trabada)
  return cuentas.map((c, j) => (i === -1 || j < i ? da(c) : no(c, j === i ? 'CORTADA' : 'SIN_TIEMPO')))
}

test('todas van en una sola llamada, sin repetir', async () => {
  const { pedidos, pedir } = base((cuentas) => cuentas.map(da))
  const { leidas, fallas } = await pedirPorTandas(['a', 'b', 'a'], pedir, MAS_TARDE())
  assert.deepEqual(pedidos, [['a', 'b']])
  assert.deepEqual([...leidas.keys()], ['a', 'b'])
  assert.equal(fallas.size, 0)
})

test('la trabada no arrastra a las que van detrás: se pide otra vez al final y sola', async () => {
  const { pedidos, pedir } = base(conUnaTrabada('b'))
  const { leidas, fallas } = await pedirPorTandas(['a', 'b', 'c', 'd'], pedir, MAS_TARDE())
  assert.deepEqual(pedidos, [['a', 'b', 'c', 'd'], ['c', 'd'], ['b']])
  assert.deepEqual([...leidas.keys()], ['a', 'c', 'd'])
  assert.deepEqual([...fallas], [['b', 'CORTADA']])
})

test('la cortada por el tiempo que gastó otra se cuenta en su turno', async () => {
  const { leidas, fallas } = await pedirPorTandas(['lenta', 'b'], base((cuentas, vez) => cuentas.map((c) => (vez === 1 && c === 'b' ? no(c, 'CORTADA') : da(c)))).pedir, MAS_TARDE())
  assert.deepEqual([...leidas.keys()], ['lenta', 'b'])
  assert.equal(fallas.size, 0)
})

test('la que tuvo todo el tiempo para ella no se pide otra vez', async () => {
  const { pedidos, pedir } = base(conUnaTrabada('a'))
  const { leidas, fallas } = await pedirPorTandas(['a', 'b'], pedir, MAS_TARDE())
  assert.deepEqual(pedidos, [['a', 'b'], ['b']])
  assert.deepEqual([...leidas.keys()], ['b'])
  assert.equal(fallas.get('a'), 'CORTADA')
})

test('sin permiso, sin dato o desconocida: se dice y no se insiste', async () => {
  const { pedidos, pedir } = base(() => [no('a', '42501 sin permiso'), { cuenta: 'b', dato: null, fallo: null }, { cuenta: 'c', dato: 0, fallo: null }])
  const { leidas, fallas } = await pedirPorTandas(['a', 'b', 'c'], pedir, MAS_TARDE())
  assert.equal(pedidos.length, 1)
  assert.deepEqual([...leidas], [['c', 0]])
  assert.deepEqual([...fallas.keys()], ['a', 'b'])
})

test('si la base no contesta, o no avanza, o ya pasó la hora, no se queda pidiendo', async () => {
  const caida = base(() => {
    throw new Error('sin red')
  })
  assert.deepEqual([...(await pedirPorTandas(['a', 'b'], caida.pedir, MAS_TARDE())).fallas], [['a', 'sin red'], ['b', 'sin red']])
  assert.equal(caida.pedidos.length, 1)
  const parada = base((cuentas) => cuentas.map((c) => no(c, 'SIN_TIEMPO')))
  await pedirPorTandas(['a', 'b'], parada.pedir, MAS_TARDE())
  assert.equal(parada.pedidos.length, 1)
  const tarde = base((cuentas) => cuentas.map(da))
  assert.equal((await pedirPorTandas(['a'], tarde.pedir, Date.now() - 1)).leidas.size, 0)
  assert.equal(tarde.pedidos.length, 0)
})
