import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `ssoma.ts` importa `@/lib/format`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { salidaQueLaRenueva } = await import('./ssoma.ts')

const entrega = { material_id: 'casco', trabajador_id: 'ana', entregado_el: '2026-11-01' }
const salida = (id, cambios = {}) => ({
  id,
  material_id: 'casco',
  fecha: '2026-12-10',
  por_asignar: 2,
  sin_reparto: false,
  a_quien: [],
  no_estaban: [],
  ...cambios,
})

test('se renueva con la salida del mismo equipo que todavía espera dueño', () => {
  assert.equal(salidaQueLaRenueva(entrega, [salida('guantes', { material_id: 'guantes' }), salida('casco')])?.id, 'casco')
  assert.equal(salidaQueLaRenueva(entrega, []), null)
  // Repartida entera, o marcada «No va por persona»: hay que pedir otro.
  assert.equal(salidaQueLaRenueva(entrega, [salida('a', { por_asignar: 0 }), salida('b', { sin_reparto: true })]), null)
  assert.equal(salidaQueLaRenueva({ ...entrega, material_id: null }, [salida('a', { material_id: null })]), null)
})

test('no ofrece la que la base rechazaría ni la que no renueva', () => {
  assert.equal(salidaQueLaRenueva(entrega, [salida('a', { no_estaban: ['ana'] })]), null)
  assert.equal(salidaQueLaRenueva(entrega, [salida('a', { a_quien: [{ trabajador_id: 'ana' }] })]), null)
  assert.equal(salidaQueLaRenueva(entrega, [salida('a', { a_quien: [{ trabajador_id: 'luis' }] })])?.id, 'a')
  // La de antes de la entrega no la renueva; la del mismo día, sí.
  assert.equal(salidaQueLaRenueva(entrega, [salida('a', { fecha: '2026-10-31' })]), null)
  assert.equal(salidaQueLaRenueva(entrega, [salida('a', { fecha: '2026-11-01' })])?.id, 'a')
})

test('de varias, la que espera hace más', () => {
  const varias = [salida('nueva', { fecha: '2026-12-20' }), salida('vieja', { fecha: '2026-12-02' }), salida('otra')]
  assert.equal(salidaQueLaRenueva(entrega, varias)?.id, 'vieja')
})
