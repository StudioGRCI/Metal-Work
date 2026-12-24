import test from 'node:test'
import assert from 'node:assert/strict'
import { comoVaLaOtDelVehiculo, loQueDetieneLaSalida, loQueSigueAlAvance } from './salida-del-vehiculo.ts'

test('garantía y mantenimiento dicen lo de siempre', () => {
  assert.deepEqual(comoVaLaOtDelVehiculo('GARANTIA', 'TERMINADA'), { corto: 'Garantía OT', titulo: 'OT de garantía', situacion: 'terminada' })
  assert.deepEqual(comoVaLaOtDelVehiculo('MANTENIMIENTO', 'TERMINADA'), { corto: 'Mantenimiento OT', titulo: 'OT de mantenimiento', situacion: 'terminado' })
  for (const motivo of ['GARANTIA', 'MANTENIMIENTO']) {
    assert.equal(comoVaLaOtDelVehiculo(motivo, 'ANULADA').situacion, 'OT anulada', motivo)
    assert.equal(comoVaLaOtDelVehiculo(motivo, 'EN_PROCESO').situacion, 'por terminar', motivo)
  }
})

test('la fabricación que sale por su OT no se llama garantía', () => {
  assert.deepEqual(comoVaLaOtDelVehiculo('FABRICACION', 'ANULADA'), { corto: 'OT', titulo: 'OT', situacion: 'anulada' })
  assert.deepEqual(comoVaLaOtDelVehiculo('REPARACION', 'TERMINADA'), { corto: 'OT', titulo: 'OT', situacion: 'terminada por Administración' })
})

test('con el 100 % dice si falta cerrar etapas o Tesorería', () => {
  const con = (cambios) => loQueSigueAlAvance({ avance: 100, falta_para_pedir: null, falta_para_salir: null, ...cambios })
  assert.equal(con({}), '')
  assert.equal(con({ falta_para_salir: 'Falta la aprobación de Tesorería' }), 'falta Tesorería')
  assert.equal(con({ falta_para_pedir: 'falta que Acabados…', falta_para_salir: 'falta que Acabados…' }), 'faltan etapas por cerrar')
  assert.equal(con({ avance: 60, falta_para_pedir: 'va en 60 %', falta_para_salir: 'va en 60 %' }), '')
})

test('el aviso ámbar es solo para el trabajo hecho que todavía no puede salir', () => {
  const con = (cambios) => loQueDetieneLaSalida({ avance: 100, falta_para_pedir: null, falta_para_salir: null, garantia_ot: null, ...cambios })
  assert.equal(con({}), '', 'puede salir')
  assert.equal(con({ avance: 47, falta_para_pedir: 'va en 47 %', falta_para_salir: 'va en 47 %' }), '', 'a medio trabajo')
  assert.equal(con({ falta_para_salir: 'Falta Tesorería' }), 'falta Tesorería')
  assert.equal(con({ falta_para_pedir: 'falta que Acabados…', falta_para_salir: 'falta que Acabados…' }), 'faltan etapas por cerrar')
  // La que sale por su OT: por terminar no avisa; terminada y sin Tesorería, sí.
  assert.equal(con({ avance: null, garantia_ot: '380-2026', falta_para_pedir: 'por terminar', falta_para_salir: 'por terminar' }), '')
  assert.equal(con({ avance: null, garantia_ot: '380-2026', falta_para_salir: 'Falta Tesorería' }), 'falta Tesorería')
})
