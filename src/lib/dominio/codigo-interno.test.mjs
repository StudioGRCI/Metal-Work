import test from 'node:test'
import assert from 'node:assert/strict'
import { codigoConRegistros, codigoPorConfirmar, esDelCodigoInterno } from './codigo-interno.ts'

test('el código que ya tiene algo se pregunta con un texto que la ventana reconoce', () => {
  for (const codigo of ['CHK_SR_O4_1_26/28', 'CM 12', 'A.B (2)']) {
    const rechazo = codigoConRegistros(codigo, '1 requerimiento y 3 etapas')
    assert.equal(codigoPorConfirmar(rechazo), codigo)
    assert.equal(esDelCodigoInterno(rechazo), true)
  }
  assert.equal(codigoPorConfirmar(null), null)
  assert.equal(codigoPorConfirmar('El código CHK_1 ya no se cambia porque tiene trabajo registrado: 1 plano.'), null)
})

test('lo que la base rechaza del código va en su campo; lo demás, no', () => {
  for (const rechazo of [
    'El código CHK_1 ya no se cambia porque tiene trabajo registrado: 1 plano. Con otro código, ese trabajo quedaría en el anterior y la unidad saldría vacía.',
    'Ese código interno ya identifica otra unidad.',
    'El costo del código CHK_1 ya está cerrado: la unidad no cambia de código mientras siga cerrado.',
    'La OT 1-2026 de esta unidad ya tiene el costo cerrado en la OT: la unidad no puede tomar el código CHK_2.',
    'La unidad tiene otras OT. No se pueden cambiar sus datos compartidos desde esta orden.',
    'OT-9 no es el código de una unidad: tiene la forma del número de una OT. Escribe el código interno de la unidad.',
    '2921-2026 parece el número de una OT: elige la OT de la lista, que la escribe con «OT» delante («OT 2921-2026»).',
  ]) assert.equal(esDelCodigoInterno(rechazo), true, rechazo)
  for (const rechazo of [null, 'No hay cambios para guardar.', 'La OT cambió mientras la editabas. Recarga y revisa antes de guardar.',
    'Revisa descripción, prioridad, fecha y datos del chasis.']) assert.equal(esDelCodigoInterno(rechazo), false, String(rechazo))
})
