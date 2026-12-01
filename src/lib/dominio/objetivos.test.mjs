import test from 'node:test'
import assert from 'node:assert/strict'

import { menuDe } from '../navegacion.ts'
import { areaTieneObjetivos, momentoDelRenglon } from './objetivos.ts'

test('Gerencia General y TI no llevan objetivos; las demás sí (gemelo de area_tiene_objetivos)', () => {
  assert.equal(areaTieneObjetivos('GGE'), false)
  assert.equal(areaTieneObjetivos('tic'), false)
  assert.equal(areaTieneObjetivos('ALM'), true)
  assert.equal(areaTieneObjetivos('GCO'), true)
})

test('cada renglón está en su mes: rige, por empezar o retirado', () => {
  const mes = '2026-12'
  assert.equal(momentoDelRenglon({ vigente_desde: '2026-12-01', retirado_desde: null }, mes), 'rige')
  assert.equal(momentoDelRenglon({ vigente_desde: '2027-01-01', retirado_desde: null }, mes), 'por_empezar')
  // Se retira desde enero: este mes todavía rige.
  assert.equal(momentoDelRenglon({ vigente_desde: '2026-12-01', retirado_desde: '2027-01-01' }, mes), 'rige')
  // Retirado desde su mismo mes: nunca rigió.
  assert.equal(momentoDelRenglon({ vigente_desde: '2026-12-01', retirado_desde: '2026-12-01' }, mes), 'retirado')
})

test('«Funciones y objetivos» está en el menú de RR. HH. y en la consulta de Gerencia, no en el de un jefe', () => {
  const rutas = (permisos, rol) => menuDe(permisos, false, rol).flatMap((g) => g.items.map((i) => i.ruta))
  assert.ok(rutas(['rrhh.objetivos', 'rrhh.personal'], 'RECURSOS_HUMANOS').includes('/rrhh/objetivos'))
  assert.ok(rutas(['rrhh.objetivos_ver', 'asistencia.ver'], 'GERENTE').includes('/rrhh/objetivos'))
  assert.ok(!rutas(['almacen.ver', 'almacen.recibir'], 'ALMACENERO').includes('/rrhh/objetivos'))
})
