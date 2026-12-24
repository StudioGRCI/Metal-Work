import test from 'node:test'
import assert from 'node:assert/strict'
import { campoDelComprobante, cuantosDistintos, esLoMismo, juntarConLoDeAhora, loQueSeQuita, separarComprobantes, sinCerosDeSerie } from './control-de-compras.ts'

test('un comprobante solo queda como se escribió', () => {
  assert.deepEqual(separarComprobantes(' f001-0123 '), ['f001-0123'])
  assert.deepEqual(separarComprobantes('F001 - 123'), ['F001 - 123'])
  assert.deepEqual(separarComprobantes('F001- 1234'), ['F001- 1234'])
  assert.deepEqual(separarComprobantes('   '), [])
})

test('varios en un campo se separan como venían en el Excel', () => {
  assert.deepEqual(separarComprobantes('F001-1/F001-2'), ['F001-1', 'F001-2'])
  assert.deepEqual(separarComprobantes('F002-1              F001-2          F002-3'), ['F002-1', 'F001-2', 'F002-3'])
  assert.deepEqual(separarComprobantes('E001-01\nE001-02'), ['E001-01', 'E001-02'])
  assert.deepEqual(separarComprobantes('F001-1, 0001-22; B001-3'), ['F001-1', '0001-22', 'B001-3'])
})

test('lo que no es un comprobante se queda entero, para que la base lo nombre', () => {
  assert.deepEqual(separarComprobantes('F001-1(NC) F001-2'), ['F001-1(NC)', 'F001-2'])
  assert.deepEqual(separarComprobantes('factura 12'), ['factura 12'])
})

test('el rechazo se dice en el campo donde se escribió ese comprobante', () => {
  const rechazo = 'Revisa «FACTURA12»: escribe el comprobante como lo trae el proveedor, la serie de 4 y el número.'
  assert.equal(campoDelComprobante(rechazo, ['F001-1', 'factura 12']), 1)
  assert.equal(campoDelComprobante(rechazo, ['F001-1 / factura 12', 'F001-2']), 0)
  assert.equal(campoDelComprobante(rechazo, ['F001-1', '']), 0)
  assert.equal(campoDelComprobante(rechazo, ['']), -1)
})

test('si son demasiados, el campo que los trae; y el que dice caja chica', () => {
  const demas = 'Una orden lleva hasta 10 comprobantes y escribiste 11.'
  assert.equal(campoDelComprobante(demas, ['F001-1 / F001-2 / F001-3', 'F001-4', '']), 0)
  assert.equal(campoDelComprobante(demas, ['F001-1', 'F001-2', '']), 1)
  assert.equal(campoDelComprobante('Si es de caja chica y no trajo comprobante…', ['F001-1', 'CAJA CHICA', 'F001-3']), 1)
})

const nada = { facturas: [], sinComprobante: false, guia: '', llegada: '', observacion: '' }

test('dos personas anotan cada una su factura: quedan las dos, con la guía y cómo llegó', () => {
  const ahora = { ...nada, facturas: ['F001-111'], guia: 'T001-111', llegada: 'ENVIADO' }
  const junto = juntarConLoDeAhora(nada, ahora, { ...nada, facturas: ['f001-0222', ''] })
  assert.deepEqual(junto, { ...ahora, facturas: ['f001-0222', 'F001-111'] })
  assert.deepEqual(loQueSeQuita(ahora, junto), [])
})

test('la misma escrita distinto no se suma dos veces', () => {
  const ahora = { ...nada, facturas: ['F001-111'] }
  assert.deepEqual(juntarConLoDeAhora(nada, ahora, { ...nada, facturas: ['f001 - 000111'] }).facturas, ['f001 - 000111'])
})

test('lo que una quitó no vuelve, y lo que quitó la otra se va', () => {
  const base = { ...nada, facturas: ['F001-1', 'F001-2', 'F001-3'], observacion: 'Falta guía' }
  // La otra quitó la 1 y cambió la nota; yo quité la 2 y sumé la 4.
  const ahora = { ...base, facturas: ['F001-2', 'F001-3'], observacion: 'Ya llegó' }
  const junto = juntarConLoDeAhora(base, ahora, { ...base, facturas: ['F001-1', 'F001-3', 'F001-4'] })
  assert.deepEqual(junto.facturas, ['F001-3', 'F001-4'])
  assert.equal(junto.observacion, 'Ya llegó')
  assert.deepEqual(loQueSeQuita(ahora, junto), ['la factura F001-2'])
})

test('donde las dos tocaron lo mismo manda lo escrito, y se dice qué se quita', () => {
  const ahora = { ...nada, facturas: ['F001-1'], guia: 'T001-1', llegada: 'LOCAL', observacion: 'Suya' }
  const mio = { facturas: ['F001-9'], sinComprobante: true, guia: 'T001-2', llegada: 'ENVIADO', observacion: 'Mía' }
  const junto = juntarConLoDeAhora(nada, ahora, mio)
  assert.equal(junto.sinComprobante, true)
  assert.equal(junto.guia, 'T001-2')
  assert.deepEqual(loQueSeQuita(ahora, junto), ['la factura F001-1', 'la guía T001-1', '«Producto local»', 'la nota «Suya»'])
})

test('la otra la marcó de caja chica: si escribí una factura, manda la factura; si no, la marca', () => {
  const ahora = { ...nada, sinComprobante: true }
  const conFactura = juntarConLoDeAhora(nada, ahora, { ...nada, facturas: ['F001-1'] })
  assert.equal(conFactura.sinComprobante, false)
  assert.deepEqual(loQueSeQuita(ahora, conFactura), ['la marca de caja chica'])
  assert.equal(juntarConLoDeAhora(nada, ahora, { ...nada, facturas: [''], guia: 'T001-9' }).sinComprobante, true)
})

test('el comprobante repetido cuenta una vez, como lo guarda la base', () => {
  assert.equal(cuantosDistintos(['F001-1', 'f001-0001']), 1)
  assert.equal(cuantosDistintos(['F001-1 / F001-2', '']), 2)
  assert.equal(cuantosDistintos(['']), 0)
})

test('el comprobante se busca también con los ceros del papel', () => {
  assert.equal(sinCerosDeSerie('e001-00000321'), 'e001-321')
  assert.equal(sinCerosDeSerie('T001 - 0456 / F001-0012'), 'T001 - 456 / F001-12')
  assert.equal(sinCerosDeSerie('OC-0001-MW'), 'OC-0001-MW')
  assert.equal(sinCerosDeSerie('plancha 0.5'), 'plancha 0.5')
})

test('la fila que dice lo que se mandó es lo propio, escrito como lo guarda la base', () => {
  const enviado = { facturas: ['f001-0012', ''], sinComprobante: false, guia: ' t001-1 ', llegada: 'LOCAL', observacion: 'Llegó  bien' }
  const fila = { facturas: ['F001-12'], sinComprobante: false, guia: 'T001-1', llegada: 'LOCAL', observacion: 'Llegó bien' }
  assert.equal(esLoMismo(fila, enviado), true)
  assert.equal(esLoMismo({ ...fila, facturas: ['F001-12', 'F001-13'] }, enviado), false)
  assert.equal(esLoMismo({ ...fila, llegada: '' }, enviado), false)
  assert.equal(esLoMismo({ ...nada, sinComprobante: true }, { ...nada }), false)
})
