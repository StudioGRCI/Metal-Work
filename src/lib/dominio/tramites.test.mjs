import test from 'node:test'
import assert from 'node:assert/strict'
import {
  diasDeAvisoDesdeTexto,
  diasDeAvisoEnTexto,
  diasDesde,
  faltaRenovar,
  fechaLimitePasada,
  nombreDeLaUnidad,
  plazoDelTramite,
  primeraFechaLimite,
  vigenciaDelDocumento,
} from './tramites.ts'

test('los días de aviso: como los escribe la persona, de más a menos y sin repetir', () => {
  assert.deepEqual(diasDeAvisoDesdeTexto('30, 15 y 7'), [30, 15, 7])
  assert.deepEqual(diasDeAvisoDesdeTexto('5 20 5'), [20, 5])
  assert.deepEqual(diasDeAvisoDesdeTexto('0'), [0])
  assert.deepEqual(diasDeAvisoDesdeTexto('7;15'), [15, 7])
})

test('los días de aviso: lo que no es de 0 a 120, o no deja de uno a cinco, no vale', () => {
  assert.equal(diasDeAvisoDesdeTexto(''), null)
  assert.equal(diasDeAvisoDesdeTexto('121'), null)
  assert.equal(diasDeAvisoDesdeTexto('-5'), null)
  assert.equal(diasDeAvisoDesdeTexto('siete'), null)
  assert.equal(diasDeAvisoDesdeTexto('7.5'), null)
  assert.equal(diasDeAvisoDesdeTexto('60, 45, 30, 15, 7, 1'), null)
})

test('los días de aviso: como se leen en el catálogo', () => {
  assert.equal(diasDeAvisoEnTexto([30, 15, 7]), '30, 15 y 7 días antes')
  assert.equal(diasDeAvisoEnTexto([5]), '5 días antes')
  assert.equal(diasDeAvisoEnTexto([1]), '1 día antes')
  assert.equal(diasDeAvisoEnTexto([0]), 'El mismo día')
  assert.equal(diasDeAvisoEnTexto([]), 'Sin avisos')
})

test('el plazo: vencido y hoy en rojo, la semana en ámbar, lo demás neutro', () => {
  assert.equal(plazoDelTramite(null), null)
  assert.deepEqual(plazoDelTramite(-3), { texto: 'Venció hace 3 días', tono: 'peligro' })
  assert.deepEqual(plazoDelTramite(-1), { texto: 'Venció hace 1 día', tono: 'peligro' })
  assert.deepEqual(plazoDelTramite(0), { texto: 'Vence hoy', tono: 'peligro' })
  assert.deepEqual(plazoDelTramite(1), { texto: 'Vence mañana', tono: 'aviso' })
  assert.deepEqual(plazoDelTramite(7), { texto: 'Vence en 7 días', tono: 'aviso' })
  assert.deepEqual(plazoDelTramite(8), { texto: 'Vence en 8 días', tono: 'neutro' })
  // Con lo que dice la base (los días de aviso de su tipo), no el tope de 7.
  assert.deepEqual(plazoDelTramite(20, true), { texto: 'Vence en 20 días', tono: 'aviso' })
  assert.deepEqual(plazoDelTramite(6, false), { texto: 'Vence en 6 días', tono: 'neutro' })
  assert.deepEqual(plazoDelTramite(1, false), { texto: 'Vence mañana', tono: 'neutro' })
  assert.deepEqual(plazoDelTramite(0, false), { texto: 'Vence hoy', tono: 'peligro' })
})

test('la fecha límite que ya pasó: ayer sí, hoy y mañana no, y un año a medio escribir tampoco', () => {
  assert.equal(fechaLimitePasada('2026-12-22', '2026-12-23'), true)
  assert.equal(fechaLimitePasada('2026-12-23', '2026-12-23'), false)
  assert.equal(fechaLimitePasada('2027-01-02', '2026-12-23'), false)
  assert.equal(fechaLimitePasada('0202-12-10', '2026-12-23'), false)
  assert.equal(fechaLimitePasada('', '2026-12-23'), false)
})

test('la fecha límite más vieja que admite la base: diez años justos, y de lo anterior no se dice que entra', () => {
  assert.equal(primeraFechaLimite('2026-12-23'), '2016-12-23')
  assert.equal(primeraFechaLimite('2028-02-29'), '2018-02-28')
  assert.equal(fechaLimitePasada('2016-12-23', '2026-12-23'), true)
  assert.equal(fechaLimitePasada('2016-12-22', '2026-12-23'), false)
  assert.equal(fechaLimitePasada('0026-12-12', '2026-12-23'), false)
})

test('falta renovar: el concluido vencido del que nadie decidió nada', () => {
  const t = { situacion: 'CONCLUIDO', vigente_hasta: '2026-12-01', renovado_con: null, renovado_estado: null }
  assert.equal(faltaRenovar(t, '2026-12-23'), true)
  assert.equal(faltaRenovar({ ...t, vigente_hasta: '2026-12-23' }, '2026-12-23'), false)
  assert.equal(faltaRenovar({ ...t, vigente_hasta: null }, '2026-12-23'), false)
  assert.equal(faltaRenovar({ ...t, situacion: 'POR_ANULAR' }, '2026-12-23'), false)
  assert.equal(faltaRenovar({ ...t, renovado_con: 'x', renovado_estado: 'EN_TRAMITE' }, '2026-12-23'), false)
  // Gerencia aprobó anular su renovación: ya se decidió.
  assert.equal(faltaRenovar({ ...t, renovado_con: 'x', renovado_estado: 'ANULADO' }, '2026-12-23'), false)
})

test('los días desde una fecha, también al cambiar de mes y de año', () => {
  assert.equal(diasDesde('2026-12-22', '2026-12-23'), 1)
  assert.equal(diasDesde('2026-11-30', '2026-12-01'), 1)
  assert.equal(diasDesde('2025-12-31', '2027-01-01'), 366)
})

test('la vigencia del documento: el último día todavía vale, y el renovado no reclama', () => {
  const sin = { renovado_con: null, renovado_estado: null }
  assert.equal(vigenciaDelDocumento({ vigente_hasta: null, ...sin }, '2026-12-23'), null)
  assert.equal(vigenciaDelDocumento({ vigente_hasta: '2026-12-23', ...sin }, '2026-12-23'), 'vigente')
  assert.equal(vigenciaDelDocumento({ vigente_hasta: '2026-12-22', ...sin }, '2026-12-23'), 'vencido')
  assert.equal(vigenciaDelDocumento({ vigente_hasta: '2026-12-22', renovado_con: 'x', renovado_estado: 'POR_INICIAR' }, '2026-12-23'), 'renovado')
  // La renovación anulada no renueva nada.
  assert.equal(vigenciaDelDocumento({ vigente_hasta: '2026-12-22', renovado_con: 'x', renovado_estado: 'ANULADO' }, '2026-12-23'), 'vencido')
})

test('la unidad se nombra por su placa, su código y su carrocería', () => {
  assert.equal(nombreDeLaUnidad({ placa: 'C4L-118', codigo_interno: 'M-0045', carroceria: 'Furgón' }), 'C4L-118 · M-0045 · Furgón')
  assert.equal(nombreDeLaUnidad({ placa: null, codigo_interno: null, carroceria: 'Furgón' }), 'Sin placa · Furgón')
})
