import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `caja.ts` importa `@/lib/format`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { avisoDeYaAnotado, yaAnotadoAMano } = await import('./caja.ts')

const a = (tipo, monto, fecha, descripcion = 'Depósito de un cliente') => ({ tipo, monto, fecha, descripcion })
const cuenta = (a_mano, cerrada_hasta = null) => ({ a_mano, cerrada_hasta })

test('reconoce lo anotado a mano por el mismo importe y para el mismo lado, y nada más', () => {
  const c = cuenta([a('INGRESO', 1500.5, '2026-12-10'), a('EGRESO', 80, '2026-12-11')])
  assert.equal(yaAnotadoAMano(c, 'cobro', 1500.5, '2026-12-12').anotado.fecha, '2026-12-10')
  // La devolución del proveedor también entra.
  assert.equal(yaAnotadoAMano(c, 'devolucion', '1500.50', '2026-12-12').cuantos, 1)
  assert.equal(yaAnotadoAMano(c, 'pago', '80', '2026-12-12').anotado.fecha, '2026-12-11')
  // El mismo importe del otro lado no es lo mismo, ni un céntimo de diferencia.
  assert.equal(yaAnotadoAMano(c, 'pago', 1500.5, '2026-12-12'), null)
  assert.equal(yaAnotadoAMano(c, 'cobro', 1500.51, '2026-12-12'), null)
})

test('a medio escribir no avisa', () => {
  const c = cuenta([a('INGRESO', 0, '2026-12-10'), a('INGRESO', 5, '2026-12-10')])
  for (const monto of ['', null, undefined, '0', 'abc', '-5']) assert.equal(yaAnotadoAMano(c, 'cobro', monto, '2026-12-12'), null, String(monto))
})

test('entre varios iguales toma el del día más cercano y dice cuántos hay', () => {
  const c = cuenta([a('INGRESO', 100, '2026-11-02'), a('INGRESO', 100, '2026-12-09'), a('INGRESO', 100, '2026-12-20')])
  const ya = yaAnotadoAMano(c, 'cobro', 100, '2026-12-10')
  assert.equal(ya.anotado.fecha, '2026-12-09')
  assert.equal(ya.cuantos, 3)
  assert.match(avisoDeYaAnotado(ya, 'cobro', { moneda: 'PEN', cerrada_hasta: null }, false).que, /Hay otros 2 iguales\.$/)
})

test('con la lectura caída no reconoce nada: lo dice la ventana', () => {
  assert.equal(yaAnotadoAMano(cuenta(null), 'cobro', 100, '2026-12-10'), null)
})

test('el consejo dice cómo dejarlo una sola vez, también con el mismo día, y cómo seguir si es otro', () => {
  const hechos = [a('INGRESO', 100, '2026-12-09')]
  const decir = (tipo, moneda, cerrada_hasta, diaCerrado) =>
    avisoDeYaAnotado(yaAnotadoAMano(cuenta(hechos, cerrada_hasta), tipo, 100, '2026-12-10'), tipo, { moneda, cerrada_hasta }, diaCerrado)

  // Los cierres se reabren desde el último hacia atrás: el enlace va al último, que es donde está el botón.
  const cerrado = decir('cobro', 'USD', '2026-12-15', true)
  assert.equal(cerrado.que, 'Ya anotaste a mano un ingreso igual en esta cuenta el 09/12/2026: US$\u00a0100.00, «Depósito de un cliente».')
  assert.equal(
    cerrado.consejo,
    'Si es este cobro, la caja lo contaría dos veces: en Caja diaria, reabre los cierres desde el último, el del 15/12/2026, hasta ese día, anula el de a mano y regístralo aquí con su fecha. Si es otro, elige un día posterior al 15/12/2026.',
  )
  assert.deepEqual([cerrado.dia, cerrado.enlace], ['2026-12-15', 'Ver el último cierre en Caja diaria'])

  const elUltimo = decir('cobro', 'PEN', '2026-12-09', false)
  assert.equal(elUltimo.consejo, 'Si es este cobro, la caja lo contaría dos veces: reabre ese cierre en Caja diaria, anula el de a mano y regístralo aquí con su fecha.')
  assert.deepEqual([elUltimo.dia, elUltimo.enlace], ['2026-12-09', 'Ver ese día en Caja diaria'])

  const abierto = decir('devolucion', 'PEN', '2026-12-08', false)
  assert.equal(abierto.consejo, 'Si es esta devolución, la caja la contaría dos veces: anula el de a mano en Caja diaria y regístrala aquí con su fecha.')
  assert.equal(abierto.dia, '2026-12-09')
})
