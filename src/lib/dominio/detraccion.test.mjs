import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `detraccion.ts` importa `@/lib/format`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { diaDelCambio, porQueNoLlevaIgv, resumenDetraccion, trasElPagoDelServicio } = await import('./detraccion.ts')

const os = (mas = {}) => ({
  lleva_igv: true, afecta: true, codigo: '025', descripcion: 'Fabricación por encargo', porcentaje: 10, minimo: 700, motivo: null,
  total_con_igv_pen: 4484, monto: 448, dia_del_cambio: '2026-11-23', ...mas,
})

test('la OS en otra moneda dice con el tipo de cambio de qué día va su detracción, y por qué', () => {
  assert.match(resumenDetraccion(os({ origen_del_cambio: 'FACTURA' })).detalle, / · con el tipo de cambio del 23\/11\/2026, la fecha de su factura$/)
  // La factura de hoy llegó antes que el cambio de hoy: se dice con cuál va de verdad.
  assert.match(
    resumenDetraccion(os({ origen_del_cambio: 'FACTURA', cambio_registrado_el: '2026-11-22' })).detalle,
    / · con el tipo de cambio del 22\/11\/2026, el último registrado hasta el 23\/11\/2026, la fecha de su factura$/,
  )
  assert.match(resumenDetraccion(os({ origen_del_cambio: 'FACTURA', cambio_registrado_el: '2026-11-23' })).detalle, /del 23\/11\/2026, la fecha de su factura$/)
  assert.match(
    resumenDetraccion(os({ origen_del_cambio: 'DEPOSITADA_CON_OTRO_CAMBIO' })).detalle,
    /con el tipo de cambio que había cuando se depositó su detracción, no el que hoy tiene el 23\/11\/2026, la fecha de su factura$/,
  )
  // Sin factura la cifra es provisional: quien paga lo tiene que leer.
  const elDia = { cambio_registrado_el: '2026-11-23' }
  assert.match(resumenDetraccion(os({ origen_del_cambio: 'SIN_FACTURA', ...elDia })).detalle, / · con el tipo de cambio del 23\/11\/2026, el día en que se emitió: falta su factura$/)
  // Se emitió antes de que se registrara el cambio de su día: lleva el de la víspera, y se nombra ese.
  assert.match(
    resumenDetraccion(os({ origen_del_cambio: 'SIN_FACTURA', cambio_registrado_el: '2026-11-22' })).detalle,
    / · con el tipo de cambio del 22\/11\/2026, el último registrado cuando se emitió: falta su factura$/,
  )
  // Si no se sabe de qué día es, no se nombra ninguno.
  assert.match(resumenDetraccion(os({ origen_del_cambio: 'SIN_FACTURA' })).detalle, / · con el tipo de cambio con que se emitió: falta su factura$/)
  assert.match(resumenDetraccion(os({ origen_del_cambio: 'DEPOSITADA_ANTES', ...elDia })).detalle, /el día en que se emitió: su detracción ya estaba depositada cuando llegó su factura$/)
  // La que no pasa del mínimo no deposita nada: solo pudo quedar fija por estar pagada.
  assert.match(resumenDetraccion(os({ monto: null, origen_del_cambio: 'DEPOSITADA_ANTES', ...elDia })).detalle, /la orden ya estaba pagada cuando llegó su factura$/)
  assert.match(resumenDetraccion(os({ origen_del_cambio: 'FACTURA_SIN_FECHA', ...elDia })).detalle, /el día en que se emitió: su factura se adjuntó sin fecha de emisión$/)
  // Depositada antes de que llegara la factura: ya no la espera, y no se dice que falta.
  const fija = resumenDetraccion(os({ origen_del_cambio: 'FIJA_SIN_FACTURA', ...elDia })).detalle
  assert.match(fija, /el día en que se emitió: su detracción ya está depositada, y su factura ya no lo cambia$/)
  assert.doesNotMatch(fija, /falta su factura/)
  assert.match(resumenDetraccion(os({ monto: null, origen_del_cambio: 'FIJA_SIN_FACTURA', ...elDia })).detalle, /la orden ya está pagada, y su factura ya no lo cambia$/)
  // La factura de ese día ya no es la vigente: no se la nombra como «su factura».
  const conOtra = resumenDetraccion(os({ origen_del_cambio: 'DEPOSITADA_CON_OTRA' })).detalle
  assert.match(conOtra, /del 23\/11\/2026: su detracción ya estaba depositada cuando se anuló o se cambió su factura$/)
  assert.doesNotMatch(conOtra, /la fecha de su factura/)
  // La que no pasa del mínimo también lo dice: con otro cambio puede pasar.
  assert.match(resumenDetraccion(os({ monto: null, origen_del_cambio: 'SIN_FACTURA', ...elDia })).detalle, /falta su factura$/)
})

test('la que no lleva IGV dice que tampoco lleva detracción, sin hablar del 18 % ni del tipo de cambio', () => {
  // Como la deja la base: no afecta, con su motivo automático y el total igual al monto.
  const sin = os({ lleva_igv: false, afecta: false, codigo: null, descripcion: null, porcentaje: null, minimo: null, motivo: 'La orden no lleva IGV.', total_con_igv_pen: 380, monto: null })
  assert.deepEqual(resumenDetraccion(sin), { texto: 'No lleva IGV ni detracción', detalle: null, tono: 'neutro' })
  assert.deepEqual(resumenDetraccion({ ...sin, origen_del_cambio: 'SIN_FACTURA', cambio_registrado_el: '2026-11-22' }).detalle, null)
  // Se le quitó después de aprobada: su total ya no es el que vio Gerencia.
  assert.match(resumenDetraccion({ ...sin, aprobada_con_igv: true }).detalle, /^Gerencia la aprobó con IGV; Logística se lo quitó después\.$/)
  assert.equal(resumenDetraccion({ ...sin, aprobada_con_igv: false }).detalle, null)
  // Con IGV y no sujeta, el porqué sigue siendo el que escribió Logística.
  assert.deepEqual(resumenDetraccion({ ...sin, lleva_igv: true, motivo: 'SUNAT no le pone detracción' }), { texto: 'No sujeta a detracción', detalle: 'SUNAT no le pone detracción', tono: 'neutro' })
})

test('a quien no puede marcar el IGV se le dice una salida que existe', () => {
  const caso = (o) => porQueNoLlevaIgv({ aprobadaSinIgv: false, conforme: false, conPagos: false, fija: false, ...o })
  // La que aprobó con IGV, o que Gerencia todavía no mira: Logística tiene la casilla.
  assert.match(caso({}), /Logística lo marca aquí\.$/)
  assert.match(caso({ conforme: true, conPagos: true, fija: true }), /Tesorería anula primero sus pagos, y después Logística lo marca aquí\.$/)
  // La que aprobó sin IGV nunca dice «lo marca aquí»: la base no la deja.
  assert.match(caso({ aprobadaSinIgv: true }), /Si el proveedor cobra IGV, Logística la anula y emite otra\.$/)
  assert.match(caso({ aprobadaSinIgv: true, conPagos: true, fija: true }), /Tesorería anula primero sus pagos, y después Logística anula la orden y emite otra\.$/)
  // Conforme ya no se anula.
  assert.match(caso({ aprobadaSinIgv: true, conforme: true, conPagos: true }), /ya no cambia\. Si el proveedor cobró el IGV, Logística emite otra orden por la diferencia\.$/)
})

test('la OS en soles, y Aprobación, que no lee los documentos, no hablan de tipo de cambio', () => {
  assert.doesNotMatch(resumenDetraccion(os({ origen_del_cambio: null })).detalle, /tipo de cambio/)
  assert.doesNotMatch(resumenDetraccion(os()).detalle, /tipo de cambio/)
})

test('cuando falta el tipo de cambio dice de qué día, y si es el de su factura', () => {
  const sin = os({ total_con_igv_pen: null, monto: null })
  assert.match(resumenDetraccion({ ...sin, origen_del_cambio: 'FACTURA' }).detalle, /Falta el tipo de cambio del 23\/11\/2026, la fecha de su factura: lo registran Contabilidad o Administración\.$/)
  assert.match(resumenDetraccion({ ...sin, origen_del_cambio: 'SIN_FACTURA' }).detalle, /Falta el tipo de cambio del 23\/11\/2026: lo registran/)
  assert.equal(diaDelCambio({ dia_del_cambio: null }), null)
})

test('un pago de servicio dice lo que queda de cada parte y hasta cuánto se puede pagar', () => {
  const s = { alProveedor: 1038.4, pagadoProveedor: 0, saldoProveedor: 1038.4, saldoDetraccion: 142 }
  assert.deepEqual(trasElPagoDelServicio(s, 'PROVEEDOR', '400'), { proveedor: 638.4, detraccion: 142, tope: 1039.4, pasa: false })
  // Hasta 1.00 de más por el redondeo de la detracción; ni un céntimo después.
  assert.equal(trasElPagoDelServicio(s, 'PROVEEDOR', '1039.40').pasa, false)
  assert.equal(trasElPagoDelServicio(s, 'PROVEEDOR', '1039.41').pasa, true)
  assert.equal(trasElPagoDelServicio(s, 'PROVEEDOR', '1039.40').proveedor, 0)
  // El margen es uno para toda la orden: pagado con ese sol de más, ya no cabe otro.
  assert.equal(trasElPagoDelServicio({ ...s, pagadoProveedor: 1039.4, saldoProveedor: 0 }, 'PROVEEDOR', '0.01').pasa, true)
  assert.equal(trasElPagoDelServicio({ ...s, pagadoProveedor: 1038.4, saldoProveedor: 0 }, 'PROVEEDOR', '1').pasa, false)
  // La detracción es exacta, y no toca lo del proveedor.
  assert.deepEqual(trasElPagoDelServicio(s, 'DETRACCION', 142), { proveedor: 1038.4, detraccion: 0, tope: 142, pasa: false })
  assert.equal(trasElPagoDelServicio(s, 'DETRACCION', 143).pasa, true)
  // A medio escribir cuenta como nada pagado.
  for (const importe of ['', '-', '-20', 'abc']) assert.equal(trasElPagoDelServicio(s, 'PROVEEDOR', importe).proveedor, 1038.4, importe)
})
