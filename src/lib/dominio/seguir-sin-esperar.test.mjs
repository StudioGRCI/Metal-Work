import test from 'node:test'
import assert from 'node:assert/strict'
import { LARGO_DEL_MOTIVO, REGLAS_DE_COMPRAS, limpiarMotivo, problemaDelMotivo } from './seguir-sin-esperar.ts'

test('las tres reglas de la entrega 3 son las de la base', () => {
  assert.deepEqual(Object.values(REGLAS_DE_COMPRAS), [
    'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA',
    'FACTURA_REGISTRADA_PARA_PAGAR',
    'CUENTA_BANCARIA_PARA_APROBAR',
  ])
})

test('el motivo va en una línea, sin espacios de más', () => {
  assert.equal(limpiarMotivo('  El proveedor\n trajo   las planchas  '), 'El proveedor trajo las planchas')
  assert.equal(limpiarMotivo('   '), null)
  assert.equal(limpiarMotivo(null), null)
  assert.equal(limpiarMotivo(12), null)
})

test('el motivo dice algo y cabe en una línea', () => {
  assert.equal(problemaDelMotivo(null, 'Logística'), 'Escribe en pocas palabras por qué sigues sin esperar a Logística.')
  assert.equal(problemaDelMotivo('ya', 'Logística'), 'Escribe en pocas palabras por qué sigues sin esperar a Logística.')
  assert.equal(problemaDelMotivo('Llegó el camión', 'Logística'), null)
  assert.equal(problemaDelMotivo('x'.repeat(LARGO_DEL_MOTIVO.maximo), 'Logística'), null)
  assert.equal(problemaDelMotivo('x'.repeat(LARGO_DEL_MOTIVO.maximo + 1), 'Logística'), 'El motivo va en una línea: hasta 300 letras.')
})
