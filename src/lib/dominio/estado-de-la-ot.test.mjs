import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PREFIJO_POR_LO_REGISTRADO,
  REGLAS_DE_LA_OT,
  TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO,
  cambiosPorLoRegistrado,
  comoSeDiceQueFaltaElActa,
  comoVaElEstado,
  conLasQueYaSalieron,
  cuandoSalioDePlanta,
  elDiaQueDiceLaFrase,
  elEstadoSaleDeLoRegistrado,
  lineaDeQueFaltaElActa,
  soloCambiaDeEstadoHoy,
  loQueFaltaParaElActa,
  loQueHaceTerminarElTrabajo,
  loQueSigueAlAprobar,
  mesesDeGarantiaQueProponeElActa,
  porQueElActaNoProponeGarantia,
  quienRegistraElActa,
  reglasDeLaOtDesde,
  sinRepetirElDia,
  seDaPorTerminadaAMano,
  loQueEsperaSuTermino,
  seDeshaceSuTermino,
  soloCambiaDeEstado,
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

/** Cómo termina la OT que va por el código de su unidad, como la lee la pantalla. */
const termino = (cambios = {}) => ({
  codigo: 'VPP_CM_N3_10_26/41',
  conEtapas: true,
  avance: 40,
  falta: null,
  porAdministracion: null,
  ...cambios,
})
const MARCA = { en: '2026-12-23T15:00:00+00:00', puesto: 'Administración', avance: 40, nota: 'La unidad se terminó en el local del cliente.' }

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
  assert.deepEqual(comoVaElEstado(ot({ termino: termino({ falta: 'falta que Acabados dé por terminada su etapa «Pintura»' }) }), QUITADAS), {
    motivo: 'Empezó una etapa del código VPP_CM_N3_10_26/41 el 27/10/2026.',
    sigue: 'No termina todavía: falta que Acabados dé por terminada su etapa «Pintura».',
  })
  // La que no va por un código termina con su avance y sus etapas.
  assert.equal(
    comoVaElEstado(ot({ porCodigo: false }), QUITADAS).sigue,
    'Se termina sola cuando el avance llega al 100 % y sus etapas quedan terminadas.',
  )
})

test('la que va por su código dice quién cierra lo que falta, y sin etapas, que la termina Administración', () => {
  const sigue = (cambios) => comoVaElEstado(ot({ termino: termino(cambios) }), QUITADAS).sigue
  assert.equal(
    sigue({ falta: 'falta que Acabados dé por terminada su etapa «Arenado y pintura»' }),
    'No termina todavía: falta que Acabados dé por terminada su etapa «Arenado y pintura».',
  )
  // Las tres cerraron y el avance no llega (un plano con peso sin hacer): lo que falta es eso.
  assert.equal(sigue({ avance: 99 }), 'Sus áreas ya cerraron sus etapas: se termina sola cuando el avance llega al 100 %.')
  // Sin etapas no se promete que termina sola, tenga el avance que tenga.
  for (const avance of [0, 100]) {
    assert.equal(
      sigue({ conEtapas: false, avance }),
      'No termina sola, porque su código no tiene etapas: la da por terminada Administración.',
      String(avance),
    )
  }
  // La base todavía sin la migración: rige la regla de antes, y se dice esa.
  assert.equal(comoVaElEstado(ot({ termino: null }), QUITADAS).sigue, 'Se termina sola cuando el avance llega al 100 %.')
  // Con la regla frenando no avanza sola: no se dice nada de esto.
  // Si no se pudo leer, se dice: callado, el código sin etapas parecería terminar solo.
  assert.equal(
    comoVaElEstado(ot({ termino: null, terminoSinLeer: true }), QUITADAS).sigue,
    'Se termina sola cuando Maestranza, Producción y Acabados cierran su etapa, o la da por terminada Administración si su código no tiene etapas. No se pudo leer qué le falta: vuelve a cargar la pantalla.',
  )
  assert.equal(comoVaElEstado(ot({ termino: termino({ conEtapas: false }) }), FRENAN).sigue, null)
})

test('«Dar por terminada» se ofrece solo donde la base la acepta', () => {
  const sinEtapas = termino({ conEtapas: false, avance: 40 })
  const seOfrece = (cambios, reglas = QUITADAS) =>
    seDaPorTerminadaAMano({ estado: 'EN_PROCESO', estado_segun: 'REGISTRO_DEL_TALLER', termino: sinEtapas, ...cambios }, reglas)
  for (const estado of ['APROBADA', 'PROGRAMADA', 'EN_PROCESO']) assert.equal(seOfrece({ estado }), true, estado)
  for (const estado of ['BORRADOR', 'PAUSADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA', 'ANULADA']) assert.equal(seOfrece({ estado }), false, estado)
  // Con etapas la terminan las áreas; la que no va por un código, sus etapas o su garantía.
  assert.equal(seOfrece({ termino: termino() }), false)
  assert.equal(seOfrece({ termino: null }), false)
  // Reabierta para retrabajo: es de quien la reabrió.
  assert.equal(seOfrece({ estado_segun: 'REABIERTA' }), false)
  // Ya dada por terminada (la base la está moviendo): no se ofrece dos veces.
  assert.equal(seOfrece({ termino: { ...sinEtapas, porAdministracion: MARCA } }), false)
  // Con la regla frenando se termina con el botón de siempre; sin la regla a la vista, no se ofrece.
  assert.equal(seOfrece({}, { ...QUITADAS, estado: 'FRENA' }), false)
  assert.equal(seOfrece({}, { ...QUITADAS, estado: null }), false)
  assert.equal(seOfrece({}, null), false)
  assert.equal(seOfrece({}, { ...QUITADAS, estado: 'AVISA' }), true)
})

test('«Deshacer el término» se ofrece mientras la OT siga «Terminada» por Administración', () => {
  const marcada = termino({ conEtapas: false, avance: 40, porAdministracion: MARCA })
  assert.equal(seDeshaceSuTermino({ estado: 'TERMINADA', estado_segun: 'TRABAJO_TERMINADO', termino: marcada }), true)
  for (const estado of ['PAUSADA', 'ENTREGADA', 'FACTURADA', 'ANULADA']) {
    assert.equal(seDeshaceSuTermino({ estado, estado_segun: null, termino: marcada }), false, estado)
  }
  // Marcada y todavía sin cambiar de estado: también se deshace. La reabierta es de quien la reabrió.
  for (const estado of ['APROBADA', 'PROGRAMADA', 'EN_PROCESO']) {
    assert.equal(seDeshaceSuTermino({ estado, estado_segun: 'REGISTRO_DEL_TALLER', termino: marcada }), true, estado)
  }
  assert.equal(seDeshaceSuTermino({ estado: 'EN_PROCESO', estado_segun: 'REABIERTA', termino: marcada }), false)
  // Reabierta y vuelta a terminar a mano: deshacer este término no la movería.
  assert.equal(seDeshaceSuTermino({ estado: 'TERMINADA', estado_segun: 'A_MANO', termino: marcada }), false)
  // La que terminaron sus áreas, y la que después recibió etapas: mandan ellas.
  const terminada = { estado: 'TERMINADA', estado_segun: null }
  assert.equal(seDeshaceSuTermino({ ...terminada, termino: termino() }), false)
  assert.equal(seDeshaceSuTermino({ ...terminada, termino: { ...marcada, conEtapas: true } }), false)
  assert.equal(seDeshaceSuTermino({ ...terminada, termino: null }), false)
})

test('la que Administración ya dio por terminada y no cambió de estado dice qué espera', () => {
  const marcada = termino({ conEtapas: false, avance: 40, porAdministracion: MARCA })
  const espera = (cambios, reglas = QUITADAS) =>
    loQueEsperaSuTermino({ estado: 'EN_PROCESO', estado_segun: 'REGISTRO_DEL_TALLER', plan_etapas_manual: false, termino: marcada, ...cambios }, reglas)
  assert.equal(espera(), 'El sistema lo vuelve a intentar cada hora; si mañana sigue igual, avísale al administrador del sistema.')
  // La regla de las etapas y fechas la detiene solo si todavía no empezó.
  const conPlan = { plan_etapas_manual: true }
  const inicioFrena = { ...QUITADAS, inicio: 'FRENA' }
  assert.equal(espera({ ...conPlan, estado: 'APROBADA' }, inicioFrena), 'Pasa a «Terminada» en cuanto las etapas de la OT tengan fechas.')
  assert.match(espera(conPlan, inicioFrena), /cada hora/)
  assert.match(espera({ ...conPlan, estado: 'APROBADA' }), /cada hora/)
  // Con la regla del estado puesta, la cambia una persona.
  assert.equal(espera({}, FRENAN), 'Hoy el estado de la OT lo cambia una persona, así lo dice la regla en «Entre áreas».')
  // Las demás no esperan nada de esto.
  for (const estado of ['PAUSADA', 'TERMINADA', 'ENTREGADA', 'ANULADA']) assert.equal(espera({ estado }), null, estado)
  assert.equal(espera({ estado_segun: 'REABIERTA' }), null)
  assert.equal(espera({ termino: termino({ conEtapas: false }) }), null)
  assert.equal(espera({ termino: { ...marcada, conEtapas: true } }), null)
  // Y la línea del estado no dice a la vez que falta darla por terminada, ni que se inicia sola.
  assert.equal(comoVaElEstado(ot({ termino: marcada }), QUITADAS).sigue, null)
  assert.equal(comoVaElEstado(ot({ estado: 'APROBADA', termino: marcada }), QUITADAS).sigue, null)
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
      ot({ estado: 'TERMINADA', estado_segun: 'AVANCE_COMPLETO', estado_segun_detalle: 'El código PLA_CM_N3_10_26/44 completó su avance y sus áreas cerraron sus etapas el 12/12/2026.' }),
      QUITADAS,
    ),
    {
      motivo: 'El código PLA_CM_N3_10_26/44 completó su avance y sus áreas cerraron sus etapas el 12/12/2026.',
      sigue: 'Se entrega con el acta de conformidad, o sola cuando se registra la salida del vehículo.',
    },
  )
})

test('terminada sin la liberación de Tesorería: se dice que el acta la espera, y sin el dato no se afirma', () => {
  const terminada = ot({ estado: 'TERMINADA', estado_segun: 'AVANCE_COMPLETO', estado_segun_detalle: 'El código PLA_CM_N3_10_26/44 completó su avance y sus áreas cerraron sus etapas el 12/12/2026.' })
  assert.equal(
    comoVaElEstado({ ...terminada, liberada: false }, QUITADAS).sigue,
    'Se entrega con el acta de conformidad, que espera la liberación de Tesorería, o sola cuando se registra la salida del vehículo.',
  )
  // Con el candado del estado puesto, la entrega es solo con el acta, y espera lo mismo.
  assert.equal(comoVaElEstado({ ...terminada, liberada: false }, FRENAN).sigue, 'Se entrega con el acta de conformidad, que espera la liberación de Tesorería.')
  // Liberada, o sin haberlo podido leer: no se dice que falta.
  for (const liberada of [true, null, undefined]) {
    assert.equal(
      comoVaElEstado({ ...terminada, liberada }, QUITADAS).sigue,
      'Se entrega con el acta de conformidad, o sola cuando se registra la salida del vehículo.',
      String(liberada),
    )
  }
  // La liberación solo cuenta para la terminada: en proceso no se nombra.
  assert.equal(
    comoVaElEstado(ot({ liberada: false, termino: termino({ avance: 99 }) }), QUITADAS).sigue,
    'Sus áreas ya cerraron sus etapas: se termina sola cuando el avance llega al 100 %.',
  )
})

test('la garantía y el mantenimiento solo cambian de estado: terminados, los entrega la salida de su vehículo, sin acta', () => {
  assert.deepEqual([...TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO], ['GARANTIA', 'MANTENIMIENTO'])
  for (const tipo of ['GARANTIA', 'MANTENIMIENTO']) assert.equal(soloCambiaDeEstado(tipo), true, tipo)
  for (const tipo of ['FABRICACION', 'REPARACION', 'REPOTENCIACION', '', null, undefined]) assert.equal(soloCambiaDeEstado(tipo), false, String(tipo))

  const terminado = ot({
    estado: 'TERMINADA',
    estado_segun: 'TRABAJO_TERMINADO',
    estado_segun_detalle: 'Administración dio por terminado el mantenimiento el 16/12/2026.',
    tipo_trabajo: 'MANTENIMIENTO',
    porCodigo: false,
  })
  assert.deepEqual(comoVaElEstado(terminado, QUITADAS), {
    motivo: 'Administración dio por terminado el mantenimiento el 16/12/2026.',
    sigue: 'Pasa a «Entregada» sola cuando se registra la salida de su vehículo; no necesita acta de conformidad, salvo que el cliente la pida.',
  })
  // No se le pide la liberación: que falte no cambia lo que se dice.
  assert.equal(
    comoVaElEstado({ ...terminado, tipo_trabajo: 'GARANTIA', liberada: false }, QUITADAS).sigue,
    'Pasa a «Entregada» sola cuando se registra la salida de su vehículo; no necesita acta de conformidad, salvo que el cliente la pida.',
  )
  // Con el candado del estado puesto no pasa sola: la entrega el acta, como a todas.
  assert.equal(comoVaElEstado(terminado, FRENAN).sigue, 'Se entrega con el acta de conformidad.')
  assert.equal(comoVaElEstado({ ...terminado, liberada: false }, FRENAN).sigue, 'Se entrega con el acta de conformidad, que espera la liberación de Tesorería.')
})

test('entregada sin acta: en ámbar a quien tiene un paso, en la línea a los demás, y a nadie en garantía o mantenimiento', () => {
  const nadie = { registraElActa: false, libera: false, marcaFacturada: false }
  const sinLiberar = { reglas: QUITADAS, liberada: false }
  const liberada = { reglas: QUITADAS, liberada: true }
  // Quien libera, quien registra el acta y quien marca la OT facturada: cada uno tiene su paso.
  assert.equal(comoSeDiceQueFaltaElActa('FABRICACION', { ...nadie, libera: true }, sinLiberar), 'aviso')
  assert.equal(comoSeDiceQueFaltaElActa('FABRICACION', { ...nadie, registraElActa: true }, liberada), 'aviso')
  assert.equal(comoSeDiceQueFaltaElActa('REPARACION', { ...nadie, marcaFacturada: true }, liberada), 'aviso')
  // Quien solo libera, con la salida ya liberada, ya no tiene paso: lo lee en la línea.
  assert.equal(comoSeDiceQueFaltaElActa('FABRICACION', { ...nadie, libera: true }, liberada), 'linea')
  // Sin saber si está liberada, se le dice igual.
  assert.equal(comoSeDiceQueFaltaElActa('FABRICACION', { ...nadie, libera: true }, { reglas: QUITADAS, liberada: null }), 'aviso')
  // El que solo consulta lo lee en la línea del estado, sin color.
  assert.equal(comoSeDiceQueFaltaElActa('FABRICACION', nadie, sinLiberar), 'linea')
  assert.equal(comoSeDiceQueFaltaElActa(null, nadie, liberada), 'linea')
  assert.equal(lineaDeQueFaltaElActa(QUITADAS), 'Le falta su acta de conformidad: la registra Administración.')
  assert.equal(lineaDeQueFaltaElActa(QUITADAS, true), 'Le falta su acta de conformidad: la registra Administración.')
  assert.equal(
    lineaDeQueFaltaElActa(QUITADAS, false),
    'Le falta su acta de conformidad: primero espera la liberación de Tesorería, y después la registra Administración.',
  )
  assert.equal(lineaDeQueFaltaElActa(FRENAN), 'Le falta su acta de conformidad: la registra el responsable de la entrega.')
  assert.equal(lineaDeQueFaltaElActa(null), 'Le falta su acta de conformidad: la registra el responsable de la entrega.')
  // A la garantía y al mantenimiento no se les pide: ni a quien tiene todos los permisos.
  const todos = { registraElActa: true, libera: true, marcaFacturada: true }
  assert.equal(comoSeDiceQueFaltaElActa('GARANTIA', todos, sinLiberar), null)
  assert.equal(comoSeDiceQueFaltaElActa('MANTENIMIENTO', todos, sinLiberar), null)
  assert.equal(comoSeDiceQueFaltaElActa('MANTENIMIENTO', nadie, liberada), null)
  // Con la regla 7 otra vez en «Frena», vuelve lo de antes: se les pide como a todas.
  assert.equal(comoSeDiceQueFaltaElActa('GARANTIA', todos, { reglas: FRENAN, liberada: false }), 'aviso')
  assert.equal(comoSeDiceQueFaltaElActa('MANTENIMIENTO', nadie, { reglas: FRENAN, liberada: false }), 'linea')
  assert.equal(comoSeDiceQueFaltaElActa('GARANTIA', todos, { reglas: null, liberada: false }), 'aviso')
})

test('garantía y mantenimiento: fuera del circuito solo con la regla 7 quitada', () => {
  assert.equal(soloCambiaDeEstadoHoy('GARANTIA', QUITADAS), true)
  assert.equal(soloCambiaDeEstadoHoy('MANTENIMIENTO', QUITADAS), true)
  assert.equal(soloCambiaDeEstadoHoy('FABRICACION', QUITADAS), false)
  assert.equal(soloCambiaDeEstadoHoy('GARANTIA', FRENAN), false)
  assert.equal(soloCambiaDeEstadoHoy('MANTENIMIENTO', null), false)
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

test('con la regla de las etapas y fechas puesta, la OT con plan de etapas no promete «Terminada» en el acto', () => {
  const frenaElPlan = { ...QUITADAS, inicio: 'FRENA' }
  const cuandoTengaFechas = 'La OT pasa a «Terminada» en cuanto sus etapas tengan fechas; si ya las tienen, ahora mismo.'
  // Sin iniciar y con su plan: la base no la mueve hasta que las etapas tengan fechas.
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', frenaElPlan, true), cuandoTengaFechas)
  assert.equal(loQueHaceTerminarElTrabajo('PROGRAMADA', frenaElPlan, true), cuandoTengaFechas)
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', { ...QUITADAS, inicio: 'ESPERA' }, true), cuandoTengaFechas)
  // Ya iniciada, o sin plan de etapas, o con esa regla quitada: pasa como siempre.
  assert.equal(loQueHaceTerminarElTrabajo('EN_PROCESO', frenaElPlan, true), 'La OT pasa a «Terminada».')
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', frenaElPlan, false), 'La OT pasa a «Terminada».')
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', frenaElPlan), 'La OT pasa a «Terminada».')
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', QUITADAS, true), 'La OT pasa a «Terminada».')
  // En pausa y con la regla del estado frenando manda lo de antes.
  assert.equal(loQueHaceTerminarElTrabajo('PAUSADA', frenaElPlan, true), 'La OT está en pausa: pasa a «Terminada» cuando se reanude.')
  assert.equal(loQueHaceTerminarElTrabajo('APROBADA', FRENAN, true), 'La OT no cambia de estado.')
  // La de control de calidad no la mueve el sistema.
  assert.equal(loQueHaceTerminarElTrabajo('CONTROL_CALIDAD', QUITADAS), 'La OT no cambia de estado.')
})

test('entregada sin acta: primero la liberación de Tesorería, y el acta se ofrece recién cuando la base la acepta', () => {
  const administracion = { registraElActa: true, libera: true }
  const tesoreria = { registraElActa: false, libera: true }
  const jefeDeTaller = { registraElActa: true, libera: false }
  const supervisor = { registraElActa: false, libera: false }
  const sinLiberar = { liberada: false }

  assert.deepEqual(loQueFaltaParaElActa(sinLiberar, administracion, QUITADAS), {
    falta: 'liberacion',
    texto: 'Primero falta la liberación de Tesorería: libera la salida y después registra el acta con «Registrar acta». Sin acta la OT no se marca facturada.',
    ofreceElActa: false,
    enlace: 'Ir a liberar la salida',
  })
  assert.deepEqual(loQueFaltaParaElActa(sinLiberar, tesoreria, QUITADAS), {
    falta: 'liberacion',
    texto: 'Primero falta la liberación de Tesorería: libera la salida para que Administración registre el acta. Sin acta la OT no se marca facturada.',
    ofreceElActa: false,
    enlace: 'Ir a liberar la salida',
  })
  assert.deepEqual(loQueFaltaParaElActa(sinLiberar, jefeDeTaller, FRENAN), {
    falta: 'liberacion',
    texto: 'Primero falta la liberación de Tesorería: cuando esté, registra el acta con «Registrar acta». Sin acta la OT no se marca facturada.',
    ofreceElActa: false,
    enlace: 'Ver la salida de la unidad',
  })
  assert.deepEqual(loQueFaltaParaElActa(sinLiberar, supervisor, QUITADAS), {
    falta: 'liberacion',
    texto: 'Primero falta la liberación de Tesorería; después la registra Administración. Sin acta la OT no se marca facturada.',
    ofreceElActa: false,
    enlace: 'Ver la salida de la unidad',
  })
  // Con la regla del acta puesta otra vez, quien la registra es el responsable de la entrega.
  assert.equal(
    loQueFaltaParaElActa(sinLiberar, tesoreria, FRENAN).texto,
    'Primero falta la liberación de Tesorería: libera la salida para que el responsable de la entrega registre el acta. Sin acta la OT no se marca facturada.',
  )

  // Liberada: falta solo el acta, y se le ofrece a quien la registra.
  assert.deepEqual(loQueFaltaParaElActa({ liberada: true }, administracion, QUITADAS), {
    falta: 'acta',
    texto: 'Regístrala con «Registrar acta»: sin ella la OT no se marca facturada.',
    ofreceElActa: true,
    enlace: 'Ver la salida de la unidad',
  })
  assert.deepEqual(loQueFaltaParaElActa({ liberada: true }, tesoreria, QUITADAS), {
    falta: 'acta',
    texto: 'La registra Administración: sin ella la OT no se marca facturada.',
    ofreceElActa: false,
    enlace: 'Ver la salida de la unidad',
  })
  // Si no se pudo leer la liberación no se afirma que falta: se dice lo del acta.
  assert.equal(loQueFaltaParaElActa({ liberada: null }, administracion, QUITADAS).falta, 'acta')
  assert.equal(loQueFaltaParaElActa({ liberada: null }, administracion, QUITADAS).ofreceElActa, true)
})

test('el acta propone doce meses de garantía, y cero en una atención de garantía o un mantenimiento', () => {
  assert.equal(mesesDeGarantiaQueProponeElActa('FABRICACION'), 12)
  assert.equal(mesesDeGarantiaQueProponeElActa('REPARACION'), 12)
  assert.equal(mesesDeGarantiaQueProponeElActa(null), 12)
  assert.equal(mesesDeGarantiaQueProponeElActa(undefined), 12)
  assert.equal(mesesDeGarantiaQueProponeElActa('GARANTIA'), 0)
  assert.equal(mesesDeGarantiaQueProponeElActa('MANTENIMIENTO'), 0)
  // El cero se explica bajo el campo; los doce de siempre, no.
  assert.equal(porQueElActaNoProponeGarantia('GARANTIA'), 'Es una atención de garantía: con 0 la unidad sigue con la garantía que ya tenía.')
  assert.equal(porQueElActaNoProponeGarantia('MANTENIMIENTO'), 'Es un mantenimiento: con 0 la unidad sigue con la garantía que ya tenía.')
  assert.equal(porQueElActaNoProponeGarantia('FABRICACION'), null)
  assert.equal(porQueElActaNoProponeGarantia(null), null)
  // Donde propone cero hay un porqué, y solo ahí.
  for (const tipo of ['FABRICACION', 'REPARACION', 'GARANTIA', 'MANTENIMIENTO', null]) {
    assert.equal(porQueElActaNoProponeGarantia(tipo) !== null, mesesDeGarantiaQueProponeElActa(tipo) === 0, String(tipo))
  }
})

test('la línea del estado no dice dos veces el mismo día', () => {
  assert.equal(sinRepetirElDia('El vehículo salió de la planta el 15/12/2026.', '15/12/2026'), 'El vehículo salió de la planta ese día.')
  assert.equal(
    sinRepetirElDia('El taller registró su primer reporte diario del código VPP_CM_N3_10_26/41 el 27/10/2026.', '27/10/2026'),
    'El taller registró su primer reporte diario del código VPP_CM_N3_10_26/41 ese día.',
  )
  // Otro día: la frase queda como la escribió la base.
  assert.equal(sinRepetirElDia('El vehículo salió de la planta el 14/12/2026.', '15/12/2026'), 'El vehículo salió de la planta el 14/12/2026.')
  // El acta lleva la fecha del documento («del …»), y la frase con paréntesis tampoco se toca.
  assert.equal(sinRepetirElDia('Acta de conformidad AC-0001-2026 del 15/12/2026.', '15/12/2026'), 'Acta de conformidad AC-0001-2026 del 15/12/2026.')
  assert.equal(
    sinRepetirElDia('El avance de la OT llegó al 100 % y todas sus etapas están terminadas (15/12/2026).', '15/12/2026'),
    'El avance de la OT llegó al 100 % y todas sus etapas están terminadas (15/12/2026).',
  )
  // Sin frase o sin día no hay qué quitar.
  assert.equal(sinRepetirElDia(null, '15/12/2026'), null)
  assert.equal(sinRepetirElDia('El vehículo salió de la planta el 15/12/2026.', null), 'El vehículo salió de la planta el 15/12/2026.')
})

test('la salida de planta se dice con una sola fecha: la del registro del vehículo si se ve, y si no lo que haya', () => {
  const segunLaOt = { desde: '2026-12-12T14:30:00+00:00', detalle: 'El vehículo salió de la planta el 12/12/2026.' }
  const todo = { vehiculo: '2026-12-12T14:29:00+00:00', constancia: '2026-12-15T16:00:00+00:00', aviso: '2026-12-14T10:00:00+00:00', segunLaOt }
  // El hecho es la salida que consta en el registro del vehículo, aunque la constancia se deje días después.
  assert.deepEqual(cuandoSalioDePlanta(todo), { segun: 'VEHICULO', cuando: '2026-12-12T14:29:00+00:00', detalle: null })
  // Quien no ve los vehículos: la constancia, después el aviso a portería, después lo que dice la OT.
  assert.deepEqual(cuandoSalioDePlanta({ ...todo, vehiculo: null }), { segun: 'CONSTANCIA', cuando: '2026-12-15T16:00:00+00:00', detalle: null })
  assert.deepEqual(cuandoSalioDePlanta({ ...todo, vehiculo: null, constancia: null }), { segun: 'AVISO', cuando: '2026-12-14T10:00:00+00:00', detalle: null })
  // Lo que dice la OT lleva el día de su frase, el mismo del registro del vehículo.
  assert.deepEqual(cuandoSalioDePlanta({ vehiculo: null, constancia: null, aviso: null, segunLaOt }), {
    segun: 'LA_OT',
    cuando: '2026-12-12',
    detalle: 'El vehículo salió de la planta el 12/12/2026.',
  })
  // La salida registrada con fecha de ayer: la OT quedó entregada hoy, y el día de la salida es el de ayer.
  assert.equal(
    cuandoSalioDePlanta({ vehiculo: null, constancia: null, aviso: null, segunLaOt: { desde: '2026-12-13T15:00:00+00:00', detalle: 'El vehículo salió de la planta el 12/12/2026.' } })?.cuando,
    '2026-12-12',
  )
  // Sin el día en la frase, desde cuándo quedó entregada.
  assert.equal(cuandoSalioDePlanta({ vehiculo: null, constancia: null, aviso: null, segunLaOt: { desde: '2026-12-12T14:30:00+00:00', detalle: null } })?.cuando, '2026-12-12T14:30:00+00:00')
  // Sin nada de eso, todavía no salió o no consta.
  assert.equal(cuandoSalioDePlanta({ vehiculo: null, constancia: null, aviso: null, segunLaOt: null }), null)
})

test('el día de la frase de la base se lee solo si la frase termina con él', () => {
  assert.equal(elDiaQueDiceLaFrase('El vehículo salió de la planta el 05/01/2027.'), '2027-01-05')
  assert.equal(elDiaQueDiceLaFrase('El taller registró su primer reporte diario del código VPP_CM_N3_10_26/41 el 27/10/2026.'), '2026-10-27')
  // El acta dice «del», y otras frases llevan el día entre paréntesis: no se adivina.
  assert.equal(elDiaQueDiceLaFrase('Acta de conformidad AC-0001-2026 del 15/12/2026.'), null)
  assert.equal(elDiaQueDiceLaFrase('El avance de la OT llegó al 100 % y todas sus etapas están terminadas (15/12/2026).'), null)
  assert.equal(elDiaQueDiceLaFrase('El vehículo ya salió de la planta.'), null)
  assert.equal(elDiaQueDiceLaFrase(null), null)
  assert.equal(elDiaQueDiceLaFrase(undefined), null)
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
    automatico('EN_PROCESO', 'TERMINADA', 'El código PLA_CM_N3_10_26/44 completó su avance y sus áreas cerraron sus etapas el 12/12/2026.'),
    { categoria: 'BITACORA', ocurrido_en: HORA, detalle: 'Etapa Arenado y pintura: EN_PROCESO → TERMINADA', datos: { etapa: 'x', estado_anterior: 'EN_PROCESO', estado_nuevo: 'TERMINADA' } },
    { categoria: 'AUDITORIA', ocurrido_en: HORA, detalle: 'Modificación de la orden', datos: null },
  ]
  const { automaticos, pasos } = cambiosPorLoRegistrado(filas)
  assert.deepEqual([...pasos], [0])
  assert.deepEqual([...automaticos.entries()], [
    [1, { anterior: 'EN_PROCESO', nuevo: 'TERMINADA', frase: 'El código PLA_CM_N3_10_26/44 completó su avance y sus áreas cerraron sus etapas el 12/12/2026.' }],
  ])
})

test('varios pasos de un mismo cambio se juntan, en el orden que vengan', () => {
  const filas = [
    automatico('APROBADA', 'TERMINADA', 'El código X completó su avance y sus áreas cerraron sus etapas el 12/12/2026.'),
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
    automatico('EN_PROCESO', 'TERMINADA', 'El código X completó su avance y sus áreas cerraron sus etapas el 12/12/2026.'),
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
