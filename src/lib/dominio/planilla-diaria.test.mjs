import test from 'node:test'
import assert from 'node:assert/strict'
import { comoQuedaronLasExtras, pedidoDeExtras, porElDescanso, porQueSinTaller } from './planilla-diaria.ts'

test('un domingo o un feriado son 8 horas y se dice cuál', () => {
  assert.equal(porElDescanso('2026-11-08', 8, 'domingo'), 'por domingo')
  assert.equal(porElDescanso('2026-12-08', 8, 'feriado'), 'por feriado')
  assert.equal(porElDescanso('2026-01-31', 8, 'feriado'), 'por feriado') // fin de mes que no es febrero
  assert.equal(porElDescanso('2026-11-14', 8, 'día sin taller'), 'por día sin taller')
  assert.equal(porElDescanso('2026-12-08', 8, null), 'por descanso') // el feriado se quitó después de pagarlo
})

test('un sábado que la empresa no abre no se llama feriado', () => {
  assert.equal(porQueSinTaller('2026-11-14', false), 'día sin taller')
  assert.equal(porQueSinTaller('2026-11-08', false), 'domingo')
  assert.equal(porQueSinTaller('2026-11-08', true), 'domingo')
  assert.equal(porQueSinTaller('2026-12-08', true), 'feriado')
})

test('el último día de febrero dice que completa el mes', () => {
  assert.equal(porElDescanso('2023-02-28', 16, null), 'para completar los 30 días de febrero') // martes de taller
  assert.equal(porElDescanso('2027-02-28', 24, 'domingo'), 'por domingo y para completar los 30 días de febrero')
  assert.equal(porElDescanso('2027-02-28', 16, 'domingo'), 'para completar los 30 días de febrero') // el domingo ya se pagó
  assert.equal(porElDescanso('2027-02-28', 8, 'domingo'), 'por domingo') // no estuvo todo el mes
  assert.equal(porElDescanso('2027-02-21', 8, 'domingo'), 'por domingo')
})

test('en un bisiesto lo que falta son 8 horas, el día 29', () => {
  assert.equal(porElDescanso('2028-02-29', 8, null), 'para completar los 30 días de febrero') // martes de taller
  assert.equal(porElDescanso('2032-02-29', 8, 'domingo'), 'por domingo')
  assert.equal(porElDescanso('2032-02-29', 16, 'domingo'), 'por domingo y para completar los 30 días de febrero')
  assert.equal(porElDescanso('2028-02-28', 8, 'feriado'), 'por feriado')
})

test('cómo quedó cada jornada decidida: la última que vale, y con qué estaba esperando', () => {
  const d = (hora, horas, decision, anulado_en = null, fecha = '2026-12-01') => ({
    trabajador_id: 'a', fecha, horas, horas_tramo1: Math.min(horas, 2), horas_tramo2: Math.max(horas - 2, 0), decision,
    creado_en: `2026-12-02T${hora}:00+00:00`, anulado_en: anulado_en && `2026-12-02T${anulado_en}:00+00:00`,
  })
  const de = (...suyas) => comoQuedaronLasExtras(suyas).get('a-2026-12-01')
  assert.equal(comoQuedaronLasExtras([]).size, 0)
  // Decidida una vez: esperaba sin nada decidido ni anulado.
  assert.deepEqual(de(d('10:00', 2, 'PAGAR')), { anuladas: 0, quedo: { estado: 'PAGAR', pedido: '0:0', muestra: '2|2|0' } })
  // Anulada y sin decidir otra vez: no dice «se pagan».
  assert.deepEqual(de(d('10:00', 2, 'PAGAR', '11:00')), { anuladas: 1, quedo: { estado: '' } })
  // Anulada y decidida otra vez, en cualquier orden de lectura.
  const otraVez = { anuladas: 1, quedo: { estado: 'RESERVAR', pedido: '0:1', muestra: '3|2|1' } }
  assert.deepEqual(de(d('10:00', 2, 'PAGAR', '11:00'), d('12:00', 3, 'RESERVAR')), otraVez)
  assert.deepEqual(de(d('12:00', 3, 'RESERVAR'), d('10:00', 2, 'PAGAR', '11:00')), otraVez)
  // La primera se anula después de decidir las que se sumaron: entonces todavía contaba.
  assert.deepEqual(de(d('10:00', 2.1, 'PAGAR', '13:00'), d('12:00', 1, 'PAGAR')).quedo.pedido, '2.1:0')
  assert.equal(pedidoDeExtras(0.1 + 0.2, 0), '0.3:0')
  // Cada día es otra jornada.
  assert.equal(comoQuedaronLasExtras([d('10:00', 2, 'PAGAR'), d('10:00', 2, 'PAGAR', null, '2026-12-02')]).size, 2)
})
