// Corre con `node --test src/lib/dominio/pagos-oficina.test.mjs`.
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'

registerHooks({
  resolve: (nombre, contexto, seguir) =>
    seguir(nombre === '@/lib/format' ? new URL('../format.ts', import.meta.url).href : nombre, contexto),
})
const { diasDe, diasSinPago, hastaLoYaCubierto, loQueCruza, tramosSin, tramoSugerido } = await import('./pagos-oficina.ts')

const tramo = (desde, hasta = desde) => ({ desde: `2026-11-${desde}`, hasta: `2026-11-${hasta}` })

test('un tramo sin sus huecos queda en partes', () => {
  assert.deepEqual(tramosSin([tramo('02', '18')], ['2026-11-03']), [tramo('02'), tramo('04', '18')])
  assert.deepEqual(tramosSin([tramo('02', '18')], ['2026-11-09', '2026-11-10', '2026-11-11']), [tramo('02', '08'), tramo('12', '18')])
  // El hueco en la orilla, el que es de otro tramo y el tramo que era todo hueco.
  assert.deepEqual(tramosSin([tramo('02', '05'), tramo('20', '20')], ['2026-11-02', '2026-11-05', '2026-11-20']), [tramo('03', '04')])
  assert.deepEqual(tramosSin([tramo('02', '05')], []), [tramo('02', '05')])
})

test('el pago de un día suelto en la oficina termina ese día, no en los de taller que siguen', () => {
  const enElTaller = tramosSin([tramo('02', '18')], ['2026-11-03'])
  assert.equal(hastaLoYaCubierto('2026-11-03', tramoSugerido('QUINCENA', '2026-11-03'), enElTaller), '2026-11-03')
  // Sin partir el tramo se llenaba hasta el 15, con días que paga la planilla diaria.
  assert.equal(hastaLoYaCubierto('2026-11-03', tramoSugerido('QUINCENA', '2026-11-03'), [tramo('02', '18')]), '2026-11-15')
  assert.equal(hastaLoYaCubierto('2026-11-19', tramoSugerido('QUINCENA', '2026-11-19'), enElTaller), '2026-11-30')
})

test('lo que ya pagó la oficina no lo paga la planilla diaria', () => {
  // Un pago que cubre todo el tramo, el que cubre su mitad y el del día suelto de en medio.
  assert.deepEqual(tramosSin([tramo('02', '15')], diasDe([tramo('01', '20')])), [])
  assert.deepEqual(tramosSin([tramo('02', '15')], diasDe([tramo('10', '30')])), [tramo('02', '09')])
  assert.deepEqual(tramosSin([tramo('02', '15')], diasDe([tramo('20', '30'), tramo('03')])), [tramo('02'), tramo('04', '15')])
  assert.deepEqual(diasDe([{ desde: '2026-10-31', hasta: '2026-11-01' }]), ['2026-10-31', '2026-11-01'])
})

test('lo que un pago cruza de cada tramo', () => {
  const tramos = [tramo('02'), tramo('04', '18')]
  assert.deepEqual(loQueCruza('2026-11-03', '2026-11-15', tramos), [tramo('04', '15')])
  assert.deepEqual(loQueCruza('2026-11-01', '2026-11-30', tramos), tramos)
  assert.deepEqual(loQueCruza('2026-11-19', '2026-11-30', tramos), [])
})

test('los días de taller y los pagados no le faltan a la oficina', () => {
  const persona = { fecha_ingreso: '2026-11-02', fecha_baja: null }
  assert.deepEqual(diasSinPago(persona, [tramo('19', '21')], '2026-11', '2026-12-10', '2026-11-01', [], [tramo('02', '18')]), { dias: 9, desde: '2026-11-22' })
})
