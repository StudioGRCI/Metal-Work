import test from 'node:test'
import assert from 'node:assert/strict'
import { comoTermino, cuandoSeFactura, describirRecorridoDeLaAveria, describirRecorridoDeLaCotizacion, describirRecorridoDeLaOrdenDeCompra, describirRecorridoDeLaOrdenDeServicio, describirRecorridoDelReporte, describirRecorridoDelRequerimiento, enQueTermino, enumerar, haceDias, insumos, porCadaVistoDelReporte, quienLoTiene, quienRegistraLaFactura, quienTieneLaCorreccion, recorridoDeLaUnidad, tardo, tramosDelRecorrido } from './recorrido.ts'

const paso = (orden, paso, situacion, mas = {}) => ({
  orden, paso, situacion, puesto: null, en: null, dias: null, espera: null, detalle: null, ...mas,
})

test('los días se dicen como se habla', () => {
  assert.equal(haceDias(0), 'desde hoy')
  assert.equal(haceDias(-1), 'desde hoy')
  assert.equal(haceDias(1), 'hace 1 día')
  assert.equal(haceDias(3), 'hace 3 días')
})

test('lo que tardó un paso hecho se dice como se habla', () => {
  assert.equal(tardo(0), 'el mismo día')
  assert.equal(tardo(1), 'al día siguiente')
  assert.equal(tardo(4), 'a los 4 días')
})

test('el recorrido del RQ dice lo hecho, quién lo tiene y lo que falta', () => {
  const pasos = describirRecorridoDelRequerimiento([
    // Llega desordenado: manda el orden de la base.
    paso(3, 'LISTO', 'PENDIENTE'),
    paso(1, 'REGISTRO', 'HECHO', { puesto: 'Requerimientos', en: '2026-11-20T15:00:00Z', detalle: 'Maestranza' }),
    paso(2, 'COMPRA', 'AHORA', { puesto: 'Gerencia', dias: 3, espera: 'OC_POR_APROBAR', detalle: 'OC-0001-MW' }),
    paso(4, 'ENTREGA', 'PENDIENTE'),
  ])
  assert.deepEqual(pasos.map((p) => p.paso), ['REGISTRO', 'COMPRA', 'LISTO', 'ENTREGA'])
  assert.equal(pasos[0].titulo, 'Registrado')
  assert.equal(pasos[0].nota, 'Para Maestranza')
  assert.equal(pasos[1].titulo, 'Compra de lo que falta')
  assert.equal(pasos[1].nota, 'Aprueba la OC-0001-MW.')
  assert.equal(pasos[2].titulo, 'Listo para recoger')
  assert.equal(pasos[2].nota, null)
})

test('lo que el RQ espera sin orden de compra todavía no la nombra', () => {
  const [p] = describirRecorridoDelRequerimiento([paso(1, 'COMPRA', 'AHORA', { puesto: 'Logística', dias: 0, espera: 'POR_COMPRAR' })])
  assert.equal(p.nota, 'Falta ponerlo en una orden de compra.')
  const [g] = describirRecorridoDelRequerimiento([paso(1, 'COMPRA', 'AHORA', { puesto: 'Gerencia', dias: 0, espera: 'OC_POR_APROBAR' })])
  assert.equal(g.nota, 'Aprueba la orden de compra.')
})

test('el visto del metrado y la entrega cambian de frase según cómo terminaron', () => {
  const pasos = describirRecorridoDelRequerimiento([
    paso(1, 'VISTO_DISENO', 'HECHO', { detalle: 'RECHAZADO:2' }),
    paso(2, 'VISTO_DISENO', 'HECHO', { detalle: 'AUTORIZADO:1,3' }),
    paso(3, 'ENTREGA', 'HECHO', { detalle: 'CON_FALTANTE' }),
    paso(4, 'ENTREGA', 'HECHO'),
  ])
  assert.deepEqual(pasos.map((p) => p.titulo), ['No autorizó lo que se pasa del metrado', 'Autorizó lo que se pasa del metrado', 'Entregado al área, con faltante', 'Entregado al área'])
  assert.deepEqual(pasos.map((p) => p.nota), ['Insumo 2', 'Insumos 1 y 3', null, null])
})

test('el sustento dice qué insumos sustentó, en orden', () => {
  assert.equal(insumos('3,1,10'), 'Insumos 1, 3 y 10')
  assert.equal(insumos(''), null)
  const [s] = describirRecorridoDelRequerimiento([paso(1, 'SUSTENTO', 'HECHO', { detalle: '2' })])
  assert.equal(s.nota, 'Insumo 2')
})

test('la compra aprobada sin recojo programado y la observada dicen qué falta', () => {
  const [p, o] = describirRecorridoDelRequerimiento([
    paso(1, 'COMPRA', 'AHORA', { puesto: 'Logística', dias: 1, espera: 'POR_PROGRAMAR', detalle: 'OC-0001-MW' }),
    paso(2, 'COMPRA', 'AHORA', { puesto: 'Logística', dias: 1, espera: 'OBSERVADO', detalle: 'OC-0002-MW' }),
  ])
  assert.equal(p.nota, 'Falta programar el recojo de la OC-0001-MW con el conductor.')
  assert.equal(o.nota, 'Almacén observó el ingreso de la OC-0002-MW: trae lo que falta.')
})

test('lo prestado a otro código dice si falta pedir su reposición o qué RQ la trae', () => {
  const [falta, viene] = describirRecorridoDelRequerimiento([
    paso(1, 'ENTREGA', 'AHORA', { puesto: 'Requerimientos', dias: 0, espera: 'PRESTADO_POR_PEDIR' }),
    paso(2, 'ENTREGA', 'AHORA', { puesto: 'Logística', dias: 2, espera: 'PRESTADO', detalle: 'RQ-0002-2026' }),
  ])
  assert.equal(falta.nota, 'Falta el RQ de reposición de lo que se prestó a otro código.')
  assert.equal(viene.nota, 'Espera el RQ-0002-2026, que repone lo que se prestó a otro código.')
})

test('el recorrido de la cotización nombra la OT solo si la base la manda', () => {
  const pasos = describirRecorridoDeLaCotizacion([
    paso(1, 'SUBIDA', 'HECHO'),
    paso(2, 'REVISION', 'HECHO', { detalle: 'RECHAZADA' }),
    paso(3, 'CORRECCION', 'HECHO', { detalle: 'versión 2' }),
    paso(4, 'REVISION', 'HECHO', { detalle: 'APROBADA' }),
    paso(5, 'CODIGO_Y_OT', 'HECHO', { detalle: 'OT 9357-2026' }),
    paso(6, 'CODIGO_Y_OT', 'HECHO'),
    paso(7, 'FACTURA', 'AHORA', { puesto: 'Contabilidad', dias: 2, espera: 'FACTURA' }),
  ])
  assert.deepEqual(pasos.map((p) => p.titulo), ['Enviada a Gerencia', 'Rechazada', 'Corrección subida', 'Aprobada', 'Con código interno y OT', 'Con código interno y OT', 'Factura'])
  assert.equal(pasos[1].nota, 'Devuelta a Ventas con observación')
  assert.equal(pasos[2].nota, 'Pasó a la versión 2')
  assert.equal(pasos[3].nota, 'Liberada: ya la ven Contabilidad y Tesorería')
  assert.equal(pasos[4].nota, 'OT 9357-2026')
  assert.equal(pasos[5].nota, null)
  assert.equal(pasos[6].nota, 'Registra su factura.')
})

test('la anulada que estuvo aprobada ya no dice que la ven Contabilidad y Tesorería', () => {
  const pasos = describirRecorridoDeLaCotizacion([
    paso(1, 'SUBIDA', 'HECHO'),
    paso(2, 'REVISION', 'HECHO', { detalle: 'APROBADA' }),
    paso(3, 'ANULACION', 'HECHO'),
  ])
  assert.deepEqual(pasos.map((p) => p.titulo), ['Enviada a Gerencia', 'Aprobada', 'Anulada'])
  assert.equal(pasos[1].nota, null)
})

test('la venta cuya OT pasó a otro comprador lo dice y no espera a nadie (20261126988000)', () => {
  const una = describirRecorridoDeLaCotizacion([
    paso(1, 'SUBIDA', 'HECHO'),
    paso(2, 'REVISION', 'HECHO', { detalle: 'APROBADA' }),
    paso(3, 'OTRO_COMPRADOR', 'HECHO', { puesto: 'Administración', detalle: '9357-2026' }),
  ])
  assert.deepEqual(una.map((p) => p.titulo), ['Enviada a Gerencia', 'Aprobada', 'Pasó a otro comprador'])
  assert.equal(una[2].nota, 'La OT 9357-2026 ya no es de esta venta')
  assert.ok(una.every((p) => p.situacion === 'HECHO'))

  const dos = describirRecorridoDeLaCotizacion([paso(1, 'OTRO_COMPRADOR', 'HECHO', { detalle: '9357-2026, 9358-2026' })])
  assert.equal(dos[0].nota, 'Las OT 9357-2026 y 9358-2026 ya no son de esta venta')
  // Sin el número (quien no lee las órdenes), sin nota.
  assert.equal(describirRecorridoDeLaCotizacion([paso(1, 'OTRO_COMPRADOR', 'HECHO')])[0].nota, null)
})

test('un paso que este mapa no conoce se pinta en llano, no se esconde', () => {
  const [hecho, ahora] = describirRecorridoDelRequerimiento([
    paso(1, 'PASO_NUEVO', 'HECHO', { detalle: 'algo' }),
    paso(2, 'OTRO_PASO', 'AHORA', { espera: 'ESPERA_NUEVA' }),
  ])
  assert.equal(hecho.titulo, 'paso nuevo')
  assert.equal(hecho.nota, null)
  assert.equal(ahora.titulo, 'otro paso')
  assert.equal(ahora.nota, null)
})

test('el recorrido de la avería dice las horas parado del cierre y que no quedó bien', () => {
  const pasos = describirRecorridoDeLaAveria([
    { orden: 1, paso: 'REPORTE', situacion: 'HECHO', puesto: 'Ventas', en: '2026-11-25T10:00:00Z', dias: null, espera: null, detalle: 'PARADO' },
    { orden: 2, paso: 'ATENCION', situacion: 'HECHO', puesto: 'Mantenimiento', en: '2026-11-25T11:00:00Z', dias: null, espera: null, detalle: null },
    { orden: 3, paso: 'CIERRE', situacion: 'HECHO', puesto: 'Mantenimiento', en: '2026-11-26T10:00:00Z', dias: null, espera: null, detalle: '26.5|Se cambiaron los carbones.' },
    { orden: 4, paso: 'REAPERTURA', situacion: 'HECHO', puesto: 'Ventas', en: '2026-11-26T12:00:00Z', dias: null, espera: null, detalle: 'Se volvió a apagar.' },
    { orden: 5, paso: 'CIERRE', situacion: 'AHORA', puesto: 'Mantenimiento', en: '2026-11-26T12:00:00Z', dias: 0, espera: 'CIERRE', detalle: null },
    { orden: 6, paso: 'CONFIRMACION', situacion: 'PENDIENTE', puesto: null, en: null, dias: null, espera: null, detalle: null },
  ])
  assert.deepEqual(
    pasos.map((p) => [p.titulo, p.nota]),
    [
      ['Reportada: el equipo quedó parado', null],
      ['Mantenimiento anotó su diagnóstico', null],
      ['Mantenimiento la cerró', 'Parado: 26.5 horas. Se cambiaron los carbones.'],
      ['No quedó bien: volvió a Mantenimiento', '«Se volvió a apagar.»'],
      ['Cierre: el equipo vuelve a operativo', 'La arregla y la cierra con el trabajo hecho y las horas parado.'],
      ['Confirmar que quedó bien', null],
    ],
  )
})

test('la espera de la OT ya no lee «lleva/de»; la OT sin código dice qué le falta', () => {
  // Desde la 20261127010000 la base no manda el detalle «1/3»: cada unidad trae su paso.
  const [espera, sinCodigo, todas] = describirRecorridoDeLaCotizacion([
    paso(1, 'CODIGO_Y_OT', 'AHORA', { puesto: 'Administración', espera: 'CODIGO_Y_OT' }),
    paso(2, 'CODIGO_Y_OT', 'AHORA', { puesto: 'Administración', espera: 'SIN_CODIGO', detalle: 'OT 9357-2026' }),
    paso(3, 'CODIGO_Y_OT', 'HECHO', { detalle: '3 OT' }),
  ])
  assert.equal(espera.nota, 'Le da el código interno de la unidad y sube la OT.')
  assert.equal(sinCodigo.nota, 'La unidad de la OT 9357-2026 se quedó sin código interno: se lo vuelve a dar con «Editar OT».')
  assert.equal(todas.nota, '3 OT')
})

test('la cotización sigue hasta el cobro: la factura de lo que falta y el cobro en parte (Plan 10.1)', () => {
  const pasos = describirRecorridoDeLaCotizacion([
    paso(1, 'FACTURA', 'HECHO', { puesto: 'Contabilidad', en: '2026-11-24T15:00:00Z' }),
    paso(2, 'FACTURA_RESTO', 'AHORA', { puesto: 'Contabilidad', dias: 4, espera: 'FACTURA_RESTO' }),
    paso(3, 'COBRO', 'AHORA', { puesto: 'Tesorería', dias: 2, espera: 'COBRO', detalle: 'EN_PARTE' }),
  ])
  assert.equal(pasos[1].titulo, 'Factura de lo que falta')
  assert.equal(pasos[1].nota, 'Registra la factura de lo que falta del total.')
  assert.equal(pasos[2].nota, 'Cobra lo que falta: ya cobró una parte.')
  const cobrada = describirRecorridoDeLaCotizacion([paso(1, 'COBRO', 'HECHO', { puesto: 'Tesorería' })])
  assert.equal(cobrada[0].titulo, 'Cobrada')
  const porCobrar = describirRecorridoDeLaCotizacion([paso(1, 'COBRO', 'AHORA', { espera: 'COBRO' })])
  assert.equal(porCobrar[0].nota, 'Cobra sus facturas.')
  // La factura hecha por una parte no se da por facturada entera.
  const enParte = describirRecorridoDeLaCotizacion([paso(1, 'FACTURA', 'HECHO', { puesto: 'Contabilidad', detalle: 'EN_PARTE' })])
  assert.equal(enParte[0].titulo, 'Facturada en parte')
  assert.equal(describirRecorridoDeLaCotizacion([paso(1, 'FACTURA', 'HECHO', { puesto: 'Contabilidad' })])[0].titulo, 'Facturada')
})

test('sin la cuenta de quien reportó, el recorrido dice que confirma otra persona y quién lo hizo', () => {
  const [espera] = describirRecorridoDeLaAveria([
    paso(1, 'CONFIRMACION', 'AHORA', { puesto: 'Responsable del área o Mantenimiento', espera: 'CONFIRMACION', detalle: 'SIN_CUENTA' }),
  ])
  assert.equal(espera.titulo, 'Confirmación: si quedó bien')
  assert.equal(espera.nota, 'Quien la reportó ya no tiene cuenta activa: prueba el equipo y dice si quedó bien.')
  const [hecha] = describirRecorridoDeLaAveria([paso(1, 'CONFIRMACION', 'HECHO', { puesto: 'Producción', detalle: 'EN_LUGAR' })])
  assert.equal(hecha.titulo, 'Confirmó que quedó bien, en lugar de quien la reportó')
  assert.equal(hecha.nota, 'Quien la reportó ya no tenía cuenta activa.')
  const [suya] = describirRecorridoDeLaAveria([paso(1, 'CONFIRMACION', 'HECHO', { puesto: 'Ventas' })])
  assert.equal(suya.titulo, 'Quien la reportó confirmó que quedó bien')
})

test('la OC cerrada dice en qué terminó, no la anotación del atraso (DKS, 2026-11-26)', () => {
  const pasos = describirRecorridoDeLaOrdenDeCompra([
    paso(1, 'EMISION', 'HECHO', { puesto: 'Logística' }),
    paso(2, 'COMPLETA', 'HECHO', { puesto: 'Almacén' }),
    paso(3, 'MOTIVO_ATRASO', 'HECHO', { puesto: 'Logística', detalle: 'PROVEEDOR|' }),
  ])
  assert.equal(pasos[2].alMargen, true)
  assert.equal(pasos[1].alMargen, undefined)
  assert.equal(enQueTermino(pasos)?.titulo, 'Completa: llegó todo lo pedido')
  // La que Logística cerró porque el resto no llega no dice que llegó todo.
  const cerrada = describirRecorridoDeLaOrdenDeCompra([paso(1, 'EMISION', 'HECHO'), paso(2, 'COMPLETA', 'HECHO', { puesto: 'Logística', detalle: 'NO_LLEGO' })])
  assert.equal(enQueTermino(cerrada)?.titulo, 'Cerrada: lo que faltaba ya no llega')
})

test('sin paso que cierre, el resumen salta la anotación al margen', () => {
  const pasos = describirRecorridoDeLaOrdenDeCompra([
    paso(1, 'EMISION', 'HECHO'),
    paso(2, 'DEJADA', 'HECHO'),
    paso(3, 'MOTIVO_ATRASO', 'HECHO', { detalle: 'PROVEEDOR|' }),
  ])
  assert.equal(enQueTermino(pasos)?.paso, 'DEJADA')
})

test('la X roja la llevan solo la OC y la OS que terminaron cortadas, no la cotización anulada', () => {
  const oc = describirRecorridoDeLaOrdenDeCompra([paso(1, 'EMISION', 'HECHO'), paso(2, 'RECHAZO', 'HECHO'), paso(3, 'ANULACION', 'HECHO')])
  assert.deepEqual(oc.map((p) => p.corta === true), [false, true, true])
  const cotizacion = describirRecorridoDeLaCotizacion([paso(1, 'SUBIDA', 'HECHO'), paso(2, 'ANULACION', 'HECHO')])
  assert.deepEqual(cotizacion.map((p) => p.corta === true), [false, false])
})

test('la OC completa dice «Completa» aunque Almacén validó después y se anotó el motivo', () => {
  const oc = describirRecorridoDeLaOrdenDeCompra([
    paso(1, 'EMISION', 'HECHO'),
    paso(2, 'DEJADA', 'HECHO'),
    paso(3, 'COMPLETA', 'HECHO'),
    paso(4, 'VALIDACION', 'HECHO'),
    paso(5, 'MOTIVO_ATRASO', 'HECHO', { detalle: 'PAGO|' }),
  ])
  assert.equal(enQueTermino(oc)?.paso, 'COMPLETA')
  const anulada = describirRecorridoDeLaOrdenDeCompra([paso(1, 'EMISION', 'HECHO'), paso(2, 'ANULACION', 'HECHO'), paso(3, 'MOTIVO_ATRASO', 'HECHO', { detalle: 'OTRO|' })])
  assert.equal(enQueTermino(anulada)?.titulo, 'Anulada')
  const os = describirRecorridoDeLaOrdenDeServicio([paso(1, 'EMISION', 'HECHO'), paso(2, 'CONFORMIDAD', 'HECHO'), paso(3, 'FECHA_CORREGIDA', 'HECHO')])
  assert.equal(enQueTermino(os)?.titulo, 'Volvió conforme')
  // Sin paso que cierre, el último que no va al margen, como antes.
  const rq = describirRecorridoDelRequerimiento([paso(1, 'REGISTRO', 'HECHO'), paso(2, 'PASO_NUEVO', 'HECHO')])
  assert.equal(enQueTermino(rq)?.paso, 'PASO_NUEVO')
})

// La cotización de varias unidades: su OT, su factura y su cobro, unidad por unidad (migración 20261126998900).
const deTresUnidades = () => describirRecorridoDeLaCotizacion([
  paso(1, 'SUBIDA', 'HECHO', { puesto: 'Ventas' }),
  paso(2, 'REVISION', 'HECHO', { puesto: 'Gerencia', detalle: 'APROBADA' }),
  paso(3, 'CODIGO_Y_OT', 'HECHO', { puesto: 'Administración', detalle: 'OT 2921-2026', unidad: 1, unidades: 3 }),
  paso(4, 'FACTURA', 'HECHO', { puesto: 'Contabilidad', detalle: 'EN_PARTE', unidad: 1, unidades: 3 }),
  paso(5, 'FACTURA_RESTO', 'AHORA', { puesto: 'Contabilidad', dias: 2, en: '2026-11-24T15:00:00Z', espera: 'FACTURA_RESTO', unidad: 1, unidades: 3 }),
  paso(6, 'COBRO', 'AHORA', { puesto: 'Tesorería', dias: 5, en: '2026-11-21T15:00:00Z', espera: 'COBRO', unidad: 1, unidades: 3 }),
  paso(7, 'CODIGO_Y_OT', 'HECHO', { puesto: 'Administración', unidad: 2, unidades: 3 }),
  paso(8, 'FACTURA', 'AHORA', { puesto: 'Contabilidad', dias: 1, en: '2026-11-25T15:00:00Z', espera: 'FACTURA', unidad: 2, unidades: 3 }),
  paso(9, 'COBRO', 'PENDIENTE', { unidad: 2, unidades: 3 }),
  paso(10, 'CODIGO_Y_OT', 'AHORA', { puesto: 'Administración', dias: 6, en: '2026-11-20T15:00:00Z', espera: 'CODIGO_Y_OT', unidad: 3, unidades: 3 }),
  paso(11, 'FACTURA', 'PENDIENTE', { unidad: 3, unidades: 3 }),
  paso(12, 'COBRO', 'PENDIENTE', { unidad: 3, unidades: 3 }),
])

test('el recorrido de varias unidades se parte en lo de toda la cotización y un tramo por unidad', () => {
  const tramos = tramosDelRecorrido(deTresUnidades())
  assert.deepEqual(tramos.map((t) => [t.unidad, t.unidades, t.pasos.length]), [[null, null, 2], [1, 3, 4], [2, 3, 3], [3, 3, 3]])
  // La anulación llega después de las unidades: es otro tramo de toda la cotización.
  const anulada = tramosDelRecorrido([
    paso(1, 'SUBIDA', 'HECHO'),
    paso(2, 'CODIGO_Y_OT', 'HECHO', { unidad: 1, unidades: 2 }),
    paso(3, 'ANULACION', 'HECHO'),
  ])
  assert.deepEqual(anulada.map((t) => t.unidad), [null, 1, null])
  // Sin unidades, un solo tramo: se pinta como siempre.
  assert.equal(tramosDelRecorrido([paso(1, 'SUBIDA', 'HECHO'), paso(2, 'REVISION', 'AHORA')]).length, 1)
  assert.deepEqual(tramosDelRecorrido([]), [])
})

test('cada paso de una unidad habla de esa unidad', () => {
  const pasos = deTresUnidades()
  assert.equal(pasos[2].nota, 'OT 2921-2026')
  assert.equal(pasos[3].titulo, 'Facturada en parte')
  assert.equal(pasos[4].nota, 'Registra la factura de lo que le falta a esta unidad.')
  assert.equal(pasos[7].nota, 'Registra su factura.')
  assert.equal(pasos[9].nota, 'Le da el código interno de la unidad y sube la OT.')
  // La unidad cuya OT pasó a otro comprador lo dice con su OT.
  const [paso1] = describirRecorridoDeLaCotizacion([paso(1, 'OTRO_COMPRADOR', 'HECHO', { detalle: '2921-2026', unidad: 2, unidades: 3 })])
  assert.equal(paso1.titulo, 'Pasó a otro comprador')
  assert.equal(paso1.nota, 'La OT 2921-2026 ya no es de esta venta')
})

test('con varias unidades la tienen varios a la vez: se nombran todos, con la espera más larga', () => {
  assert.deepEqual(quienLoTiene(deTresUnidades()), {
    // En el orden del circuito (la OT, la factura, el cobro), no en el de las unidades.
    quien: 'Administración, Contabilidad y Tesorería', plural: true, dias: 6, desde: '2026-11-20T15:00:00Z',
  })
  // Todas las unidades esperan al mismo puesto: uno solo, en singular.
  const uno = quienLoTiene([
    paso(1, 'FACTURA', 'AHORA', { puesto: 'Contabilidad', dias: 1, en: 'a', unidad: 1, unidades: 2 }),
    paso(2, 'FACTURA', 'AHORA', { puesto: 'Contabilidad', dias: 3, en: 'b', unidad: 2, unidades: 2 }),
  ])
  assert.deepEqual(uno, { quien: 'Contabilidad', plural: false, dias: 3, desde: 'b' })
  // Sin unidades, el primer paso que espera, como siempre: la de una unidad no cambia.
  const deUna = quienLoTiene([
    paso(1, 'FACTURA_RESTO', 'AHORA', { puesto: 'Contabilidad', dias: 4, en: 'a' }),
    paso(2, 'COBRO', 'AHORA', { puesto: 'Tesorería', dias: 9, en: 'b' }),
  ])
  assert.deepEqual(deUna, { quien: 'Contabilidad', plural: false, dias: 4, desde: 'a' })
  assert.equal(quienLoTiene([paso(1, 'SUBIDA', 'HECHO')]), null)
  assert.equal(quienLoTiene([paso(1, 'REVISION', 'AHORA')])?.quien, 'alguien')
  assert.equal(enumerar(['Gerencia']), 'Gerencia')
  assert.equal(enumerar(['Administración', 'Tesorería']), 'Administración y Tesorería')
})

test('cerrado y sin nadie que la tenga, la de varias unidades dice cómo terminó cada una', () => {
  const base = [
    paso(1, 'SUBIDA', 'HECHO', { puesto: 'Ventas', en: '2026-11-01T15:00:00Z' }),
    paso(2, 'REVISION', 'HECHO', { puesto: 'Gerencia', detalle: 'APROBADA', en: '2026-11-02T15:00:00Z' }),
  ]
  const cobrada = (orden, unidad, en) => [
    paso(orden, 'FACTURA', 'HECHO', { puesto: 'Contabilidad', en: '2026-11-10T15:00:00Z', unidad, unidades: 3 }),
    paso(orden + 1, 'COBRO', 'HECHO', { puesto: 'Tesorería', en, unidad, unidades: 3 }),
  ]
  // Dos cobradas y una que pasó a otro comprador antes: no se lee «Pasó a otro comprador», que es solo la última de la lista.
  const mezcla = describirRecorridoDeLaCotizacion([
    ...base, ...cobrada(3, 1, '2026-11-25T15:00:00Z'), ...cobrada(5, 2, '2026-11-17T15:00:00Z'),
    paso(7, 'OTRO_COMPRADOR', 'HECHO', { puesto: 'Administración', en: '2026-11-05T15:00:00Z', unidad: 3, unidades: 3 }),
  ])
  assert.deepEqual(comoTermino(mezcla), { texto: 'Cobrada: unidades 1 y 2 · Pasó a otro comprador: unidad 3', en: null })
  // Todas terminaron igual: eso, con la fecha de la última aunque no sea la última unidad.
  const todas = describirRecorridoDeLaCotizacion([...base, ...cobrada(3, 1, '2026-11-25T15:00:00Z'), ...cobrada(5, 2, '2026-11-17T15:00:00Z')])
  assert.deepEqual(comoTermino(todas), { texto: 'Cobrada', en: '2026-11-25T15:00:00Z' })
  // La anulación va después de las unidades y manda.
  const anulada = describirRecorridoDeLaCotizacion([
    ...base, ...cobrada(3, 1, '2026-11-25T15:00:00Z'),
    paso(5, 'ANULACION', 'HECHO', { puesto: 'Gerencia', en: '2026-11-26T15:00:00Z' }),
  ])
  assert.deepEqual(comoTermino(anulada), { texto: 'Anulada', en: '2026-11-26T15:00:00Z' })
  assert.deepEqual(tramosDelRecorrido(anulada).map((t) => t.unidad), [null, 1, null])
  // Sin unidades, lo de siempre: el último hecho.
  const deUna = describirRecorridoDeLaCotizacion([...base, paso(3, 'COBRO', 'HECHO', { puesto: 'Tesorería', en: '2026-11-20T15:00:00Z' })])
  assert.deepEqual(comoTermino(deUna), { texto: 'Cobrada', en: '2026-11-20T15:00:00Z' })
  assert.equal(comoTermino([]), null)
})

test('la OT y la ficha del código ven lo de toda la cotización y lo de su unidad, sin las otras', () => {
  const deLaDos = recorridoDeLaUnidad(deTresUnidades(), 2)
  assert.deepEqual(deLaDos.map((p) => p.orden), [1, 2, 7, 8, 9])
  // Sin unidad (la cotización de una sola), entero.
  assert.equal(recorridoDeLaUnidad(deTresUnidades(), null).length, 12)
  const deUna = [paso(1, 'SUBIDA', 'HECHO'), paso(2, 'FACTURA', 'AHORA')]
  assert.equal(recorridoDeLaUnidad(deUna, 1).length, 2)
})

test('el reporte que espera los dos vistos sale una vez por cada área, con lo suyo', () => {
  const [validacion] = describirRecorridoDelReporte([
    paso(20, 'VALIDACION', 'AHORA', { puesto: 'Gerencia y Recursos Humanos', en: '2026-12-10T15:00:00Z', dias: 6, espera: 'VALIDACION' }),
  ])
  // En su pantalla sigue siendo un solo paso, que tienen los dos.
  assert.equal(validacion.plural, true)
  assert.equal(validacion.nota, 'Le dan su visto bueno, en cualquier orden, o lo observan.')
  const vistos = porCadaVistoDelReporte(validacion)
  assert.deepEqual(
    vistos.map((p) => [p.paso, p.puesto, p.espera, p.plural, p.titulo]),
    [
      ['VISTO_GERENCIA', 'Gerencia', 'VISTO_GERENCIA', false, 'Visto bueno de Gerencia'],
      ['VISTO_RRHH', 'Recursos Humanos', 'VISTO_RRHH', false, 'Visto bueno de Recursos Humanos'],
    ],
  )
  // Cada área lee lo que le toca a ella, y que al reporte le falta también la otra.
  assert.equal(vistos[0].nota, 'Le da su visto bueno al trabajo y su avance, o lo observa. Al reporte le falta también el visto bueno de Recursos Humanos.')
  assert.equal(vistos[1].nota, 'Le da su visto bueno a la gente y sus horas, o lo observa. Al reporte le falta también el visto bueno de Gerencia.')
  // Las dos esperan desde lo mismo.
  assert.ok(vistos.every((p) => p.situacion === 'AHORA' && p.en === '2026-12-10T15:00:00Z' && p.dias === 6))
})

test('el reporte que espera un solo visto, o su corrección, sale como está', () => {
  const pasos = describirRecorridoDelReporte([
    paso(10, 'ENVIO', 'HECHO', { puesto: 'Supervisor de producción', en: '2026-12-10T15:00:00Z' }),
    paso(20, 'VISTO_RRHH', 'HECHO', { puesto: 'Recursos Humanos', en: '2026-12-11T15:00:00Z' }),
    paso(30, 'VISTO_GERENCIA', 'AHORA', { puesto: 'Gerencia', en: '2026-12-10T15:00:00Z', dias: 6, espera: 'VISTO_GERENCIA' }),
    paso(60, 'VALIDACION', 'PENDIENTE'),
  ])
  for (const p of pasos) assert.deepEqual(porCadaVistoDelReporte(p), [p])
  const [correccion] = describirRecorridoDelReporte([
    paso(50, 'CORRECCION', 'AHORA', { puesto: 'Supervisor de producción', en: '2026-12-12T15:00:00Z', dias: 4, espera: 'CORRECCION' }),
  ])
  assert.deepEqual(porCadaVistoDelReporte(correccion), [correccion])
})

test('la corrección abierta de una cotización la tiene Ventas o Gerencia, y sin recorrido no se adivina', () => {
  const aprobada = paso(1, 'REGISTRO', 'HECHO')
  assert.equal(quienTieneLaCorreccion([aprobada, paso(2, 'CORRECCION', 'AHORA')]), 'VENTAS')
  assert.equal(quienTieneLaCorreccion([aprobada, paso(2, 'REVISION', 'AHORA')]), 'GERENCIA')
  // Una revisión ya hecha no espera a nadie.
  assert.equal(quienTieneLaCorreccion([paso(2, 'REVISION', 'HECHO'), paso(3, 'FACTURA', 'AHORA')]), null)
  assert.equal(quienTieneLaCorreccion([]), null)
})

test('con una corrección abierta la factura espera a Gerencia o a Ventas; aprobada, no espera', () => {
  assert.equal(cuandoSeFactura('POR_REVISAR', true), 'cuando Gerencia apruebe la corrección')
  assert.equal(cuandoSeFactura('POR_REVISAR', false), 'cuando Gerencia apruebe la cotización')
  assert.equal(cuandoSeFactura('RECHAZADA', true), 'cuando Ventas suba otra versión y Gerencia la apruebe')
  assert.equal(cuandoSeFactura('APROBADA', true), null)
  assert.equal(cuandoSeFactura(null, false), null)
})

test('la factura que falta de un código se dice cotización por cotización', () => {
  const c = (numero, estado = 'POR_REVISAR', fueAprobada = true) => ({ numero, estado, fueAprobada })
  const dice = (esperan, listas, sola = false) => quienRegistraLaFactura({ esperan, listas, sola })
  // Ninguna espera: la registra Contabilidad si queda alguna por facturar.
  assert.equal(dice([], 1, true), 'la registra Contabilidad')
  assert.equal(dice([], 0, true), null)
  // La única del código no hace falta nombrarla.
  assert.equal(dice([c('1-2026')], 0, true), 'Contabilidad la registra cuando Gerencia apruebe la corrección')
  assert.equal(dice([c('1-2026', 'POR_REVISAR', false)], 0, true), 'Contabilidad la registra cuando Gerencia apruebe la cotización')
  // Con varias, cuál espera, sea la que sea; la otra ya se puede facturar solo si está aprobada.
  assert.equal(dice([c('1-2026')], 1), 'la registra Contabilidad; la 1-2026, cuando Gerencia apruebe la corrección')
  assert.equal(dice([c('1-2026')], 0), 'la 1-2026 se factura cuando Gerencia apruebe la corrección')
  // Las que esperan lo mismo van juntas, y las que no, cada una con lo suyo.
  assert.equal(dice([c('1-2026'), c('2-2026')], 0), 'la 1-2026 y la 2-2026 se facturan cuando Gerencia apruebe la corrección de cada una')
  assert.equal(
    dice([c('1-2026'), c('2-2026', 'RECHAZADA')], 0),
    'la 1-2026 se factura cuando Gerencia apruebe la corrección · la 2-2026 se factura cuando Ventas suba otra versión y Gerencia la apruebe',
  )
  assert.equal(
    dice([c('1-2026', 'RECHAZADA'), c('2-2026', 'RECHAZADA')], 1),
    'la registra Contabilidad; la 1-2026 y la 2-2026, cuando Ventas suba otra versión de cada una y Gerencia la apruebe',
  )
})
