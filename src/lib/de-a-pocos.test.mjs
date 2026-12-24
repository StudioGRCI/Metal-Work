import assert from 'node:assert/strict'
import { test } from 'node:test'

import { deAPocos } from './de-a-pocos.ts'

const pausa = (ms) => new Promise((r) => setTimeout(r, ms))

test('nunca van más de los pedidos a la vez, y los resultados salen en su orden', async () => {
  let ahora = 0
  let tope = 0
  const r = await deAPocos([30, 5, 20, 1, 10, 2, 8], 3, async (ms, i) => {
    tope = Math.max(tope, ++ahora)
    await pausa(ms)
    ahora--
    return `${i}:${ms}`
  })
  assert.equal(tope, 3)
  assert.deepEqual(r, ['0:30', '1:5', '2:20', '3:1', '4:10', '5:2', '6:8'])
})

test('en cuanto uno termina entra el siguiente: el lento no detiene a los demás', async () => {
  const orden = []
  await deAPocos([60, 1, 1, 1], 2, async (ms, i) => {
    await pausa(ms)
    orden.push(i)
  })
  assert.deepEqual(orden, [1, 2, 3, 0])
})

test('sin nada que hacer, o con más sitio que elementos, también termina', async () => {
  assert.deepEqual(await deAPocos([], 5, async () => 1), [])
  assert.deepEqual(await deAPocos([1, 2], 5, async (n) => n * 2), [2, 4])
  assert.deepEqual(await deAPocos([1, 2], 0, async (n) => n * 2), [2, 4])
})

test('si uno falla, falla todo, como en Promise.all', async () => {
  await assert.rejects(deAPocos([1, 2, 3], 2, async (n) => {
    if (n === 2) throw new Error('no')
    return n
  }), /no/)
})
