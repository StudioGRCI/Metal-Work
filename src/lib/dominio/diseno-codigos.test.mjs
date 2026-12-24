import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// El alias `@/` es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { otYaTermino } = await import('./diseno-codigos.ts')

test('sale de «En curso» solo el código cuya OT terminó en el taller', () => {
  for (const estado of ['TERMINADA', 'ENTREGADA', 'FACTURADA']) assert.equal(otYaTermino({ estado }), true, estado)
  for (const estado of ['BORRADOR', 'APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'PAUSADA', 'CONTROL_CALIDAD']) assert.equal(otYaTermino({ estado }), false, estado)
})

test('el código sin OT sigue en curso: Diseño ya puede estar trabajándolo', () => {
  assert.equal(otYaTermino(null), false)
})
