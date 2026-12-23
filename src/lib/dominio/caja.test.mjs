import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `caja.ts` importa `@/lib/format`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { anotadosQuePuedenSer, avisoDeLoAnotadoEntretanto, detalleDeLoAnotado, laCajaAlAnular, preguntaDeLoAnotado } = await import('./caja.ts')

let n = 0
const a = (tipo, monto, fecha, { queda = monto, descripcion = 'Depósito de un cliente', operacion = null, codigo_interno = null } = {}) =>
  ({ id: `m${++n}`, tipo, monto, queda, fecha, descripcion, operacion, codigo_interno })
const cuenta = (a_mano) => ({ a_mano })
const NADA = { iguales: [], parte: [] }

test('ofrece lo anotado a mano por el mismo importe y para el mismo lado, y nada más', () => {
  const [entra, sale] = [a('INGRESO', 1500.5, '2026-12-10'), a('EGRESO', 80, '2026-12-11')]
  const c = cuenta([entra, sale])
  assert.deepEqual(anotadosQuePuedenSer(c, 'cobro', 1500.5, '2026-12-12').iguales, [entra])
  // La devolución del proveedor también entra.
  assert.deepEqual(anotadosQuePuedenSer(c, 'devolucion', '1500.50', '2026-12-12').iguales, [entra])
  assert.deepEqual(anotadosQuePuedenSer(c, 'pago', '80', '2026-12-12').iguales, [sale])
  // El mismo importe del otro lado no es lo mismo, ni un céntimo de diferencia.
  assert.deepEqual(anotadosQuePuedenSer(c, 'pago', 1500.5, '2026-12-12'), NADA)
  assert.deepEqual(anotadosQuePuedenSer(c, 'cobro', 1500.51, '2026-12-12'), NADA)
})

test('a medio escribir no pregunta', () => {
  const c = cuenta([a('INGRESO', 0, '2026-12-10'), a('INGRESO', 5, '2026-12-10')])
  for (const monto of ['', null, undefined, '0', 'abc', '-5']) assert.deepEqual(anotadosQuePuedenSer(c, 'cobro', monto, '2026-12-12'), NADA, String(monto))
})

test('entre varios iguales, primero el del día más cercano', () => {
  const c = cuenta([a('INGRESO', 100, '2026-11-02'), a('INGRESO', 100, '2026-12-20'), a('INGRESO', 100, '2026-12-09')])
  assert.deepEqual(anotadosQuePuedenSer(c, 'cobro', 100, '2026-12-10').iguales.map((m) => m.fecha), ['2026-12-09', '2026-12-20', '2026-11-02'])
})

test('un depósito más grande de ese mismo día puede ser de varios documentos; el de otro día, no', () => {
  const [delDia, deOtroDia, chico] = [a('INGRESO', 500, '2026-12-10'), a('INGRESO', 500, '2026-12-09'), a('INGRESO', 50, '2026-12-10')]
  const c = cuenta([delDia, deOtroDia, chico])
  assert.deepEqual(anotadosQuePuedenSer(c, 'cobro', 200, '2026-12-10'), { iguales: [], parte: [delDia] })
})

test('cuenta lo que queda, no lo que se anotó', () => {
  // De 500 ya se tomaron 300: calza justo con 200 y ya no con 500.
  const m = a('INGRESO', 500, '2026-12-10', { queda: 200 })
  assert.deepEqual(anotadosQuePuedenSer(cuenta([m]), 'cobro', 200, '2026-12-10'), { iguales: [m], parte: [] })
  assert.deepEqual(anotadosQuePuedenSer(cuenta([m]), 'cobro', 500, '2026-12-10'), NADA)
  assert.equal(detalleDeLoAnotado(m, { moneda: 'PEN' }), '10/12/2026 · quedan S/\u00a0200.00 de S/\u00a0500.00 · «Depósito de un cliente»')
})

test('con la lectura caída no ofrece nada: lo dice la ventana', () => {
  assert.deepEqual(anotadosQuePuedenSer(cuenta(null), 'cobro', 100, '2026-12-10'), NADA)
})

test('la pregunta y la línea dicen qué es, en la moneda de la cuenta', () => {
  assert.equal(preguntaDeLoAnotado('pago', 1), 'Ya anotaste a mano un egreso igual en esta cuenta. ¿Es este pago?')
  assert.equal(preguntaDeLoAnotado('cobro', 3), 'Ya anotaste a mano 3 ingresos iguales en esta cuenta. ¿Alguno es este cobro?')
  assert.equal(preguntaDeLoAnotado('devolucion', 1), 'Ya anotaste a mano un ingreso igual en esta cuenta. ¿Es esta devolución?')
  assert.equal(
    detalleDeLoAnotado(a('EGRESO', 1234.5, '2026-12-09', { descripcion: ' Alquiler ', operacion: '00123' }), { moneda: 'USD' }),
    '09/12/2026 · US$\u00a01,234.50 · «Alquiler» · Op. 00123',
  )
  // El que sumaba a una unidad lo dice: al tomarlo, deja de sumarle desde la caja.
  assert.equal(
    detalleDeLoAnotado(a('EGRESO', 80, '2026-12-09', { descripcion: 'Flete', codigo_interno: 'QA-01' }), { moneda: 'PEN' }),
    '09/12/2026 · S/\u00a080.00 · «Flete» · Código QA-01',
  )
})

test('lo que se anotó con la ventana abierta se pregunta antes de sumarlo', () => {
  const luz = a('EGRESO', 80, '2026-12-09', { descripcion: 'Luz' })
  assert.equal(
    avisoDeLoAnotadoEntretanto(luz, { moneda: 'PEN' }, 'pago', true),
    'Falta una respuesta: en esa cuenta hay un egreso igual anotado a mano que esta pantalla no mostraba (09/12/2026 · S/\u00a080.00 · «Luz»). Di debajo de la cuenta si es este pago y vuelve a registrar.',
  )
  // En la pestaña de otro despliegue la lista no se pone al día sola.
  assert.match(avisoDeLoAnotadoEntretanto(luz, { moneda: 'PEN' }, 'devolucion', false), /un ingreso igual .* vuelve a cargar la pantalla y di si es esta devolución\.$/)
})

test('antes de anular dice qué hace la caja con lo suyo', () => {
  assert.equal(laCajaAlAnular({ cuenta: 'BCP soles', anotado: null }), 'Su egreso en la caja diaria (BCP soles) se anula con él; si su día ya está cerrado, el extorno entra hoy.')
  assert.equal(laCajaAlAnular({ cuenta: 'BCP soles', anotado: null }, 'cobro'), 'Su ingreso en la caja diaria (BCP soles) se anula con él; si su día ya está cerrado, el extorno entra hoy.')
  // El anotado a mano es dinero que sí pasó por la cuenta: se queda.
  assert.equal(
    laCajaAlAnular({ cuenta: 'BCP soles', anotado: '2026-12-09' }),
    'Lo que anotaste a mano en BCP soles el 09/12/2026 se queda en la caja; si también sobra, anúlalo allí.',
  )
  assert.equal(laCajaAlAnular(undefined), 'La caja diaria no cambia: este no la movió.')
})
