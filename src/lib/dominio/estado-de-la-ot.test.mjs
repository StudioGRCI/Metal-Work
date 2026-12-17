import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PREFIJO_POR_LO_REGISTRADO,
  REGLAS_DE_LA_OT,
  cambiosPorLoRegistrado,
  comoVaElEstado,
  conLasQueYaSalieron,
  elEstadoSaleDeLoRegistrado,
  loQueHaceTerminarElTrabajo,
  loQueSigueAlAprobar,
  quienRegistraElActa,
  reglasDeLaOtDesde,
} from './estado-de-la-ot.ts'

const QUITADAS = { estado: 'SE_QUITA', inicio: 'SE_QUITA', acta: 'SE_QUITA' }
const FRENAN = { estado: 'FRENA', inicio: 'FRENA', acta: 'FRENA' }

const ot = (cambios = {}) => ({
  estado: 'EN_PROCESO',
  estado_segun: 'PRIMER_REGISTRO',
  estado_segun_detalle: 'Empezó una etapa del código VPP_CM_N3_10_26/41 el 27/10/2026.',
  tipo_trabajo: 'FABRICACION',
  plan_etapas_manual: true,
  porCodigo: true,
  ...cambios,
})

test('las reglas se arman con las filas de la base, y la que falta o trae otro modo queda sin saberse', () => {
  assert.deepEqual(
    reglasDeLaOtDesde([
      { codigo: REGLAS_DE_LA_OT.estado, modo: 'SE_QUITA' },
      { codigo: REGLAS_DE_LA_OT.inicio, modo: 'FRENA' },
      { codigo: 'OTRA_REGLA', modo: 'AVISA' },
    ]),
    { estado: 'SE_QUITA', inicio: 'FRENA', acta: null },
  )
  assert.deepEqual(reglasDeLaOtDesde([{ codigo: REGLAS_DE_LA_OT.acta, modo: 'CUALQUIERA' }]), { estado: null, inicio: null, acta: null })
})

test('el estado sale de lo registrado solo con la regla quitada', () => {
  assert.equal(elEstadoSaleDeLoRegistrado(QUITADAS), true)
  assert.equal(elEstadoSaleDeLoRegistrado(FRENAN), false)
  assert.equal(elEstadoSaleDeLoRegistrado({ ...QUITADAS, estado: 'AVISA' }), false)
  assert.equal(elEstadoSaleDeLoRegistrado({ ...QUITADAS, estado: null }), false)
  assert.equal(elEstadoSaleDeLoRegistrado(null), false)
})

test('en proceso: dice con qué empezó, tal como lo escribió la base, y con qué se termina', () => {
  assert.deepEqual(comoVaElEstado(ot(), QUITADAS), {
    motivo: 'Empezó una etapa del código VPP_CM_N3_10_26/41 el 27/10/2026.',
    sigue: 'Se termina sola cuando el avance llega al 100 %.',
  })
  // La que no va por un código termina con su avance y sus etapas.
  assert.equal(
    comoVaElEstado(ot({ porCodigo: false }), QUITADAS).sigue,
    'Se termina sola cuando el avance llega al 100 % y sus etapas quedan terminadas.',
  )
})

test('la garantía y el mantenimiento no repiten lo que ya dice su aviso', () => {
  assert.equal(comoVaElEstado(ot({ tipo_trabajo: 'GARANTIA', porCodigo: false }), QUITADAS).sigue, null)
  assert.equal(comoVaElEstado(ot({ tipo_trabajo: 'MANTENIMIENTO', porCodigo: false }), QUITADAS).sigue, null)
  // Antes de empezar sí se dice con qué se inician.
  assert.equal(
    comoVaElEstado(ot({ estado: 'APROBADA', estado_segun: null, estado_segun_detalle: null, tipo_trabajo: 'GARANTIA' }), QUITADAS).sigue,
    'Se inicia sola con el primer registro del taller.',
  )
})

test('aprobada o programada: se inicia sola, y con la regla de las etapas frenando, cuando tengan fechas', () => {
  const aprobada = ot({ estado: 'APROBADA', estado_segun: 'A_MANO', estado_segun_detalle: null })
  assert.deepEqual(comoVaElEstado(aprobada, QUITADAS), { motivo: null, sigue: 'Se inicia sola con el primer registro del taller.' })
  assert.equal(comoVaElEstado({ ...aprobada, estado: 'PROGRAMADA' }, QUITADAS).sigue, 'Se inicia sola con el primer registro del taller.')
  assert.equal(
    comoVaElEstado(aprobada, { ...QUITADAS, inicio: 'FRENA' }).sigue,
    'Se inicia sola con el primer registro del taller, una vez que sus etapas tengan fechas.',
  )
  // La que no lleva plan de etapas no espera fechas aunque la regla frene.
  assert.equal(
    comoVaElEstado({ ...aprobada, plan_etapas_manual: false }, { ...QUITADAS, inicio: 'FRENA' }).sigue,
    'Se inicia sola con el primer registro del taller.',
  )
})

test('con la regla del estado frenando no se promete que avanza sola', () => {
  assert.equal(comoVaElEstado(ot({ estado: 'APROBADA', estado_segun: null, estado_segun_detalle: null }), FRENAN).sigue, null)
  assert.equal(comoVaElEstado(ot(), FRENAN).sigue, null)
  assert.equal(comoVaElEstado(ot(), null).sigue, null)
  // El motivo que dejó la base se sigue diciendo: es lo que pasó.
  assert.equal(comoVaElEstado(ot(), FRENAN).motivo, 'Empezó una etapa del código VPP_CM_N3_10_26/41 el 27/10/2026.')
  // Terminada, la entrega es solo con el acta.
  assert.equal(comoVaElEstado(ot({ estado: 'TERMINADA' }), FRENAN).sigue, 'Se entrega con el acta de conformidad.')
})

test('terminada: se entrega con el acta o con la salida del vehículo', () => {
  assert.deepEqual(
    comoVaElEstado(
      ot({ estado: 'TERMINADA', estado_segun: 'AVANCE_COMPLETO', estado_segun_detalle: 'El avance del código PLA_CM_N3_10_26/44 llegó al 100 % el 12/12/2026.' }),
      QUITADAS,
    ),
    {
      motivo: 'El avance del código PLA_CM_N3_10_26/44 llegó al 100 % el 12/12/2026.',
      sigue: 'Se entrega con el acta de conformidad, o sola cuando se registra la salida del vehículo.',
    },
  )
})

test('pausada: no se dice el motivo del «En proceso», que la base guarda para cuando se reanude', () => {
  assert.deepEqual(comoVaElEstado(ot({ estado: 'PAUSADA' }), QUITADAS), { motivo: null, sigue: null })
})

test('reabierta para retrabajo: queda en manos de quien la reabrió', () => {
  assert.deepEqual(comoVaElEstado(ot({ estado_segun: 'REABIERTA', estado_segun_detalle: null }), QUITADAS), {
    motivo: 'Reabierta para retrabajo.',
    sigue: 'Vuelve a «Terminada» cuando la dé por terminada quien la reabrió.',
  })
})

test('puesta a mano o de antes del cambio: sin motivo; entregada, facturada o anulada: sin paso que siga', () => {
  assert.equal(comoVaElEstado(ot({ estado_segun: 'A_MANO', estado_segun_detalle: null }), QUITADAS).motivo, null)
  assert.equal(comoVaElEstado(ot({ estado_segun: null, estado_segun_detalle: null }), QUITADAS).motivo, null)
  // Un detalle suelto sin de dónde sale no se dice.
  assert.equal(comoVaElEstado(ot({ estado_segun: null, estado_segun_detalle: 'Algo' }), QUITADAS).motivo, null)
  for (const estado of ['BORRADOR', 'CONTROL_CALIDAD', 'ENTREGADA', 'FACTURADA', 'ANULADA']) {
    assert.equal(comoVaElEstado(ot({ estado, estado_segun: 'A_MANO', estado_segun_detalle: null }), QUITADAS).sigue, null, estado)
  }
  assert.deepEqual(
    comoVaElEstado(ot({ estado: 'ENTREGADA', estado_segun: 'ACTA', estado_segun_detalle: 'Acta de conformidad ACT-001-00001 del 14/12/2026.' }), QUITADAS),
    { motivo: 'Acta de conformidad ACT-001-00001 del 14/12/2026.', sigue: null },
  )
})

test('lo que confirma «Aprobar orden» sigue a las reglas de hoy', () => {
  assert.equal(loQueSigueAlAprobar(QUITADAS), 'Tras aprobarla no hace falta iniciarla: pasa a «En proceso» sola con el primer registro del taller.')
  assert.equal(
    loQueSigueAlAprobar(FRENAN),
    'Tras aprobarla, Diseño define las etapas y Administración programa sus fechas antes de iniciar el trabajo.',
  )
  assert.equal(loQueSigueAlAprobar({ ...QUITADAS, estado: 'FRENA' }), 'Tras aprobarla, la orden queda lista para que el taller empiece.')
  assert.equal(loQueSigueAlAprobar(null), 'Tras aprobarla, la orden queda lista para que el taller empiece.')
})

test('el acta la registra Administración con la regla quitada', () => {
  assert.equal(quienRegistraElActa(QUITADAS), 'Administración')
  assert.equal(quienRegistraElActa(FRENAN), 'el responsable de la entrega')
  assert.equal(quienRegistraElActa(null), 'el responsable de la entrega')
})

test('dar por terminada la garantía o el mantenimiento: la ventana dice qué le pasa al estado según la regla de hoy', () => {
  // Con la regla quitada la base pasa la OT a «Terminada»; en pausa, cuando se reanude.
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', QUITADAS), 'La OT pasa a «Terminada».')
  assert.equal(loQueHaceTerminarElTrabajo('EN_PROCESO', QUITADAS), 'La OT pasa a «Terminada».')
  assert.equal(loQueHaceTerminarElTrabajo('PAUSADA', QUITADAS), 'La OT está en pausa: pasa a «Terminada» cuando se reanude.')
  // Con la regla frenando, o en cualquier otro modo, el estado no se mueve solo.
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', FRENAN), 'La OT no cambia de estado.')
  assert.equal(loQueHaceTerminarElTrabajo('PAUSADA', { ...QUITADAS, estado: 'AVISA' }), 'La OT no cambia de estado.')
  // Sin las reglas a la vista, o sin la del estado, no se promete nada.
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', null), null)
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', { ...QUITADAS, estado: null }), null)
})

const HORA = '2026-12-12T22:30:00+00:00'
const paso = (anterior, nuevo, cambios = {}) => ({
  categoria: 'BITACORA',
  ocurrido_en: HORA,
  detalle: `Estado de la OT: ${anterior} → ${nuevo}`,
  datos: { avance: 100, motivo: null, estado_anterior: anterior, estado_nuevo: nuevo },
  ...cambios,
})
const automatico = (anterior, nuevo, frase, cambios = {}) => ({
  categoria: 'BITACORA',
  ocurrido_en: HORA,
  detalle: `${PREFIJO_POR_LO_REGISTRADO} ${frase}`,
  datos: { automatico: true, segun: 'AVANCE_COMPLETO', estado_anterior: anterior, estado_nuevo: nuevo },
  ...cambios,
})

test('el pendiente dice cuántas de sus órdenes ya salieron de la planta, y si no salió ninguna queda como estaba', () => {
  assert.equal(conLasQueYaSalieron('2 órdenes esperan el acta', 2, 0), '2 órdenes esperan el acta')
  assert.equal(conLasQueYaSalieron('1 orden espera el acta', 1, 1), '1 orden espera el acta: su unidad ya salió de la planta')
  assert.equal(conLasQueYaSalieron('2 órdenes esperan el acta', 2, 2), '2 órdenes esperan el acta: sus unidades ya salieron de la planta')
  assert.equal(conLasQueYaSalieron('3 órdenes esperan el acta', 3, 1), '3 órdenes esperan el acta: 1 ya salió de la planta')
  assert.equal(conLasQueYaSalieron('3 órdenes esperan el acta', 3, 2), '3 órdenes esperan el acta: 2 ya salieron de la planta')
})

test('un cambio del sistema se cuenta una vez: su fila de paso queda dicha en la del porqué', () => {
  const filas = [
    paso('EN_PROCESO', 'TERMINADA'),
    automatico('EN_PROCESO', 'TERMINADA', 'El avance del código PLA_CM_N3_10_26/44 llegó al 100 % el 12/12/2026.'),
    { categoria: 'BITACORA', ocurrido_en: HORA, detalle: 'Etapa Arenado y pintura: EN_PROCESO → TERMINADA', datos: { etapa: 'x', estado_anterior: 'EN_PROCESO', estado_nuevo: 'TERMINADA' } },
    { categoria: 'AUDITORIA', ocurrido_en: HORA, detalle: 'Modificación de la orden', datos: null },
  ]
  const { automaticos, pasos } = cambiosPorLoRegistrado(filas)
  assert.deepEqual([...pasos], [0])
  assert.deepEqual([...automaticos.entries()], [
    [1, { anterior: 'EN_PROCESO', nuevo: 'TERMINADA', frase: 'El avance del código PLA_CM_N3_10_26/44 llegó al 100 % el 12/12/2026.' }],
  ])
})

test('varios pasos de un mismo cambio se juntan, en el orden que vengan', () => {
  const filas = [
    automatico('APROBADA', 'TERMINADA', 'El avance del código X llegó al 100 % el 12/12/2026.'),
    paso('EN_PROCESO', 'TERMINADA'),
    paso('APROBADA', 'EN_PROCESO'),
  ]
  const { automaticos, pasos } = cambiosPorLoRegistrado(filas)
  assert.deepEqual([...pasos].sort(), [1, 2])
  assert.equal(automaticos.get(0)?.anterior, 'APROBADA')
  assert.equal(automaticos.get(0)?.nuevo, 'TERMINADA')
})

test('el paso que dio una persona en la misma transacción se queda: el acta que entrega lo que el sistema terminó', () => {
  const filas = [
    paso('TERMINADA', 'ENTREGADA'),
    automatico('EN_PROCESO', 'TERMINADA', 'El avance del código X llegó al 100 % el 12/12/2026.'),
    paso('EN_PROCESO', 'TERMINADA'),
  ]
  const { pasos } = cambiosPorLoRegistrado(filas)
  assert.deepEqual([...pasos], [2])
})

test('un paso de otra hora no es de ese cambio, y sin su fila de paso el cambio se cuenta igual', () => {
  const filas = [
    automatico('EN_PROCESO', 'TERMINADA', 'El avance de la OT llegó al 100 % y todas sus etapas están terminadas (12/12/2026).'),
    paso('EN_PROCESO', 'TERMINADA', { ocurrido_en: '2026-12-11T15:00:00+00:00' }),
  ]
  const { automaticos, pasos } = cambiosPorLoRegistrado(filas)
  assert.equal(pasos.size, 0)
  assert.equal(automaticos.size, 1)
})

test('dos cambios del sistema en la misma transacción no se quitan los pasos entre sí', () => {
  const filas = [
    automatico('APROBADA', 'EN_PROCESO', 'Empezó una etapa del código X el 12/12/2026.'),
    automatico('EN_PROCESO', 'APROBADA', 'Ya no hay registros del taller: se anuló el que la había iniciado.', {
      datos: { automatico: true, segun: 'SIN_REGISTROS', estado_anterior: 'EN_PROCESO', estado_nuevo: 'APROBADA' },
    }),
    paso('APROBADA', 'EN_PROCESO'),
    paso('EN_PROCESO', 'APROBADA'),
  ]
  const { automaticos, pasos } = cambiosPorLoRegistrado(filas)
  assert.deepEqual([...pasos].sort(), [2, 3])
  assert.equal(automaticos.size, 2)
})

test('una fila sin el porqué, o que no es de la bitácora, no cuenta como cambio del sistema', () => {
  const filas = [
    automatico('EN_PROCESO', 'TERMINADA', '', { detalle: PREFIJO_POR_LO_REGISTRADO }),
    { categoria: 'AUDITORIA', ocurrido_en: HORA, detalle: 'x', datos: { automatico: true, estado_anterior: 'A', estado_nuevo: 'B' } },
    { categoria: 'BITACORA', ocurrido_en: HORA, detalle: 'x', datos: { automatico: true } },
    { categoria: 'BITACORA', ocurrido_en: HORA, detalle: 'x', datos: ['automatico'] },
  ]
  const { automaticos } = cambiosPorLoRegistrado(filas)
  assert.deepEqual([...automaticos.entries()], [[0, { anterior: 'EN_PROCESO', nuevo: 'TERMINADA', frase: null }]])
})
