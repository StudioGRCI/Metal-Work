import test from 'node:test'
import assert from 'node:assert/strict'
import { nombreDeLaUnidadDelReclamo, SITUACION_RECLAMO, SITUACIONES_ABIERTAS } from './garantias.ts'

const sin = { placa: null, codigo_interno: null, carroceria: null, unidad_por_confirmar: null }

test('la unidad del reclamo se nombra por su placa, o «por confirmar» con lo que escribió Ventas', () => {
  assert.equal(nombreDeLaUnidadDelReclamo({ ...sin, unidad_id: 'u', placa: 'ABC-123', codigo_interno: 'M-0045', carroceria: 'Furgón' }), 'ABC-123 · M-0045 · Furgón')
  assert.equal(nombreDeLaUnidadDelReclamo({ ...sin, unidad_id: 'u' }), 'Sin placa')
  assert.equal(nombreDeLaUnidadDelReclamo({ ...sin, unidad_id: null, unidad_por_confirmar: 'Volquete blanco' }), 'Por confirmar: «Volquete blanco»')
  // Ya confirmada, el nombre es el de la unidad, no lo que escribió Ventas.
  assert.equal(nombreDeLaUnidadDelReclamo({ ...sin, unidad_id: 'u', placa: 'ABC-123', unidad_por_confirmar: 'Volquete blanco' }), 'ABC-123')
})

test('toda situación abierta tiene su etiqueta y a quién espera (reglas 4 y 5)', () => {
  for (const s of SITUACIONES_ABIERTAS) {
    assert.ok(SITUACION_RECLAMO[s]?.etiqueta, s)
    assert.ok(SITUACION_RECLAMO[s]?.quien, s)
  }
  assert.equal(SITUACION_RECLAMO.UNIDAD_POR_CONFIRMAR.quien, 'Diseño')
  assert.equal(SITUACION_RECLAMO.CAUSA_ANOTADA.quien, 'Administración')
})
