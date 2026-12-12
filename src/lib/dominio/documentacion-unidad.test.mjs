import test from 'node:test'
import assert from 'node:assert/strict'
import { avisoDelVin, documentosQueFaltan, subeLaClase, trimestreDeFecha, trimestreDeLaUrl, vinLimpio } from './documentacion-unidad.ts'

// El VIN se revisa en la pantalla con las mismas palabras que la base
// (`guardar_documentacion_unidad`): 17 caracteres exactos, sin I, O ni Q.
test('el VIN lleva 17 caracteres exactos, sin I, O ni Q', () => {
  assert.equal(avisoDelVin(''), null)
  assert.equal(avisoDelVin('9a8b-c123 4567 89012'), null)
  assert.equal(vinLimpio('9a8b-c123 4567 89012'), '9A8BC123456789012')
  assert.equal(avisoDelVin('9A8BC12345678901'), 'El VIN lleva 17 caracteres exactos: el que escribiste tiene 16.')
  assert.equal(avisoDelVin('9A8BC1234567890123'), 'El VIN lleva 17 caracteres exactos: el que escribiste tiene 18.')
  for (const letra of ['I', 'O', 'Q']) {
    assert.equal(avisoDelVin(`9A8BC12345678901${letra}`), 'El VIN lleva solo letras y números, sin I, O ni Q.')
  }
})

test('los trimestres de PRODUCE van de enero a marzo, abril a junio, julio a septiembre y octubre a diciembre', () => {
  assert.deepEqual(trimestreDeFecha('2026-03-31'), { anio: 2026, numero: 1, desde: '2026-01-01', hasta: '2026-03-31', etiqueta: 'Enero a marzo de 2026' })
  assert.equal(trimestreDeFecha('2026-04-01').numero, 2)
  assert.equal(trimestreDeFecha('2026-09-30').numero, 3)
  assert.equal(trimestreDeFecha('2026-12-31').hasta, '2026-12-31')
  assert.equal(trimestreDeLaUrl('2025', '2', '2026-12-12').etiqueta, 'Abril a junio de 2025')
  // Lo que no se entiende vuelve al trimestre de hoy.
  assert.equal(trimestreDeLaUrl('1990', '5', '2026-12-12').etiqueta, 'Octubre a diciembre de 2026')
  assert.equal(trimestreDeLaUrl('2030', '1', '2026-12-12').anio, 2026)
})

test('cada actividad pide sus documentos, y quién sube cada uno', () => {
  assert.deepEqual(documentosQueFaltan('FABRICACION', ['TARJETA_PROPIEDAD']), ['FACTURA_MWP'])
  assert.deepEqual(documentosQueFaltan('MONTAJE', ['DUA', 'FACTURA_MWP']), ['FACTURA_CHASIS', 'CERTIFICADO_MONTAJE', 'TARJETA_PROPIEDAD'])
  assert.deepEqual(documentosQueFaltan(null, []), [])
  // La factura que Contabilidad ya registró en Facturación cuenta sin subir el PDF otra vez.
  assert.deepEqual(documentosQueFaltan('FABRICACION', ['TARJETA_PROPIEDAD'], 'E001-9405'), [])
  const tramitador = { tramites: true, contabilidad: false }
  const contabilidad = { tramites: false, contabilidad: true }
  assert.equal(subeLaClase('DUA', tramitador), true)
  assert.equal(subeLaClase('FACTURA_MWP', tramitador), false)
  assert.equal(subeLaClase('FACTURA_MWP', contabilidad), true)
  assert.equal(subeLaClase('DUA', contabilidad), false)
  assert.equal(subeLaClase('TARJETA_PROPIEDAD', contabilidad), true)
  assert.equal(subeLaClase('TARJETA_PROPIEDAD', tramitador), true)
})
