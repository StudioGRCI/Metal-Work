import test from 'node:test'
import assert from 'node:assert/strict'
import { codigoConRegistros, codigoPorConfirmar, esDelCodigoInterno, faltaConfirmarElCodigo, preguntasDelCodigo, preguntasEnPie } from './codigo-interno.ts'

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
    'El código CHK_1 ya identifica otra unidad: la de la OT 9001-2026, de CLIENTE DE PRUEBA.',
    'El código CHK_1 ya identifica otra unidad: la de placa CHK-631, de CLIENTE DE PRUEBA, que no tiene OT.',
    'El costo del código CHK_1 ya está cerrado: la unidad no cambia de código mientras siga cerrado.',
    'La OT 1-2026 de esta unidad ya tiene el costo cerrado en la OT: la unidad no puede tomar el código CHK_2.',
    'La unidad tiene otras OT. No se pueden cambiar sus datos compartidos desde esta orden.',
    'OT-9 no es el código de una unidad: tiene la forma del número de una OT. Escribe el código interno de la unidad.',
    '2921-2026 parece el número de una OT: elige la OT de la lista, que la escribe con «OT» delante («OT 2921-2026»).',
  ]) assert.equal(esDelCodigoInterno(rechazo), true, rechazo)
  for (const rechazo of [null, 'No hay cambios para guardar.', 'La OT cambió mientras la editabas. Recarga y revisa antes de guardar.',
    'Revisa descripción, prioridad, fecha y datos del chasis.']) assert.equal(esDelCodigoInterno(rechazo), false, String(rechazo))
})

test('lo que hay que confirmar al cargar la OT dice de qué código es, qué lleva y qué pasa', () => {
  const [anulada, deOtra] = preguntasDelCodigo([
    { que: 'ANULADA', codigo: 'CHK_A', ot: '9001-2026', lleva: '1 plano y 1 factura' },
    { que: 'DE_OTRA_OT', codigo: 'CHK_B', ot: '9002-2026', lleva: null },
  ])
  assert.equal(anulada.dice, 'La OT 9001-2026, que se anuló, dejó registrado en CHK_A: 1 plano y 1 factura. Si es el mismo vehículo, usa ese código: con otro, todo eso se queda ahí.')
  assert.equal(anulada.usar, 'CHK_A')
  assert.equal(deOtra.dice, 'El código CHK_B ya es de la unidad de la OT 9002-2026. Esta OT se suma a esa unidad: si es otro vehículo, cambia el código.')
  assert.equal(deOtra.casilla, 'Sí, es el mismo vehículo de la OT 9002-2026.')
  assert.notEqual(anulada.clave, deOtra.clave)
  assert.ok(faltaConfirmarElCodigo([anulada, deOtra]).includes(anulada.dice) && faltaConfirmarElCodigo([anulada, deOtra]).includes(deOtra.dice))

  const dice = (fila) => preguntasDelCodigo([fila])[0].dice
  assert.match(dice({ que: 'DE_OTRA_OT', codigo: 'CHK_B', ot: '9002-2026 (anulada)', lleva: '2 etapas' }),
    /la OT 9002-2026, que se anuló, y tiene registrado: 2 etapas\. Esta OT se suma/)
  assert.match(dice({ que: 'DE_OTRA_OT', codigo: 'CHK_B', ot: null, lleva: '2 etapas' }), /de una unidad que no tiene OT, y tiene registrado: 2 etapas\./)
  assert.equal(dice({ que: 'SIN_UNIDAD', codigo: 'CHK_C', ot: null, lleva: '1 requerimiento' }), `${codigoConRegistros('CHK_C', '1 requerimiento')} Si no es de esta unidad, cambia el código.`)
  // Lo que una base más nueva agregue no se pregunta a medias.
  assert.deepEqual(preguntasDelCodigo([{ que: 'OTRA_COSA', codigo: 'CHK_D', ot: null, lleva: 'algo' }, { que: 'ANULADA', codigo: null, ot: null, lleva: null }]), [])
})

test('cada pregunta sigue en pie mientras el código escrito sea el suyo, y la de la OT anulada, mientras no se ponga su código', () => {
  const preguntas = preguntasDelCodigo([
    { que: 'ANULADA', codigo: 'CHK_A/1', ot: '9001-2026', lleva: '1 plano' },
    { que: 'SIN_UNIDAD', codigo: 'CHK_C', ot: null, lleva: '1 requerimiento' },
  ])
  const enPie = (escrito) => preguntasEnPie(preguntas, escrito).map((p) => p.codigo)
  assert.deepEqual(enPie('chk-c'), ['CHK_A/1', 'CHK_C'])
  assert.deepEqual(enPie('CHK_D'), ['CHK_A/1'])
  assert.deepEqual(enPie('chk a 1'), [])
})
