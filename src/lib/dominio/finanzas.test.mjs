import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `finanzas.ts` importa con `@/`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const {
  cambioDesdeQueAbrio,
  cambioLoQueFalta,
  cobraLoQueNoLlego,
  detalleDelControl,
  elControlAvisa,
  elQueCerroContandoEste,
  faltaMasQueAlAbrir,
  hayQueRevisarLoQueNoLlego,
  laQueDejaDeCompletar,
  loFacturadoPasaDeLoQueLlego,
  rechazoConConsejo,
  VUELVE_A_CARGAR,
} = await import('./finanzas.ts')
const { SIN_RESPUESTA_DE_LA_BASE } = await import('../acciones.ts')

const p = (id, cancela, anulado_en = null) => ({ id, cancela, anulado_en })

test('se anula primero el que dejó cerrado el documento contando los de antes', () => {
  const primero = p('a', false)
  const cerro = p('b', true)
  assert.equal(elQueCerroContandoEste([primero, cerro], primero)?.id, 'b')
  assert.equal(elQueCerroContandoEste([primero, cerro], cerro), null)
  // Anulado el que lo cerró, el de antes ya se puede.
  assert.equal(elQueCerroContandoEste([primero, p('b', true, '2026-12-10T10:00:00Z')], primero), null)
  assert.equal(elQueCerroContandoEste([primero], primero), null)
})

test('una ventana abierta de antes no cierra el documento si ahora falta más', () => {
  assert.equal(faltaMasQueAlAbrir(1180, '680'), true)
  assert.equal(faltaMasQueAlAbrir(680, '680'), false)
  // Falta menos: el tope de la base ya lo dice, o el pago cierra igual.
  assert.equal(faltaMasQueAlAbrir(180, '680'), false)
  assert.equal(faltaMasQueAlAbrir(680, '680.0000001'), false)
  // Una pestaña de antes del despliegue no lo manda: se registra como hasta hoy.
  assert.equal(faltaMasQueAlAbrir(1180, ''), false)
  assert.equal(
    cambioLoQueFalta('faltan S/ 1,180.00 para el proveedor', 'pagada'),
    'Lo que falta cambió mientras tenías esta ventana abierta: ahora faltan S/\u00a01,180.00 para el proveedor. Revisa el importe y si queda pagada, y vuelve a registrarlo.',
  )
  // Desde una pestaña de otro despliegue la ventana sigue con lo de antes: volver a registrarlo ahí daría lo mismo.
  assert.equal(
    cambioLoQueFalta('faltan US$ 500.00 de la prima', 'pagada', VUELVE_A_CARGAR),
    'Lo que falta cambió mientras tenías esta ventana abierta: ahora faltan US$\u00a0500.00 de la prima. Copia lo escrito, vuelve a cargar la pantalla y regístralo otra vez.',
  )
})

test('el rechazo en una ventana que no se pone al día dice qué hacer, si lo que muestra ya cambió', () => {
  // Más o menos: con S/ 880 por pagar, la ventana de los S/ 1,180 proponía «a cuenta» y la orden quedaba sin cerrar.
  assert.equal(cambioDesdeQueAbrio(880, '1180'), true)
  assert.equal(cambioDesdeQueAbrio(1180, '880'), true)
  assert.equal(cambioDesdeQueAbrio(880, '880.0000001'), false)
  assert.equal(cambioDesdeQueAbrio(880, ''), false)
  const deLaBase = (message, code = '23514') => ({ message, code })
  assert.equal(rechazoConConsejo(deLaBase('Le quedan S/ 880.00 por pagar.'), VUELVE_A_CARGAR), 'Le quedan S/ 880.00 por pagar. Copia lo escrito, vuelve a cargar la pantalla y regístralo otra vez.')
  assert.equal(rechazoConConsejo(deLaBase('Le quedan S/ 880.00 por pagar.'), null), 'Le quedan S/ 880.00 por pagar.')
  // Lo que entró, o pudo entrar, nunca manda a registrarlo otra vez: el mismo pago quedaba dos veces.
  const yaQuedo = 'Este pago ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
  assert.equal(rechazoConConsejo(deLaBase(yaQuedo), VUELVE_A_CARGAR), yaQuedo)
  for (const sinRespuesta of [
    { message: 'TypeError: fetch failed', code: '' },
    { message: 'TypeError: terminated', code: '' },
    { message: 'connection lost', code: '08006' },
    { message: '<html><head><title>504 Gateway Time-out</title></head></html>' },
    { message: 'The upstream server is timing out' },
    { message: '' },
  ]) for (const consejo of [VUELVE_A_CARGAR, null]) assert.equal(rechazoConConsejo(sinRespuesta, consejo), SIN_RESPUESTA_DE_LA_BASE)
})

const oc = (mas = {}) => ({
  numero: 'OC-9001-MW', moneda: 'PEN', con_factura: true, total: 100, se_paga: 40, no_llego_todo: true, cobra_de_mas: true,
  parcial: false, facturado_otras: 0, otras_facturas: [], ...mas,
})
const entera = { se_paga: 100, no_llego_todo: false, cobra_de_mas: false }
const control = (mas = {}) => ({ control: 'COBRA_NO_LLEGO', total_oc: 40, diferencia: 60, ordenes: [oc()], ...mas })
const soles = (n, m = 'PEN') => `${m === 'USD' ? 'US$' : 'S/'} ${n.toFixed(2)}`

test('lo que la factura cobra y no llegó es lo que dice la base, y solo cuando lo sabe', () => {
  assert.equal(cobraLoQueNoLlego(control()), 60)
  for (const c of ['CALZA', 'NO_CALZA', 'PARCIAL', 'REVISA_NO_LLEGO', 'OTRA_MONEDA']) assert.equal(cobraLoQueNoLlego(control({ control: c })), 0)
  assert.equal(cobraLoQueNoLlego(control({ diferencia: null })), 0)
  assert.equal(cobraLoQueNoLlego(null), 0)
})

test('si no se sabe, pide revisar la factura y dice lo que sí llegó', () => {
  const revisa = control({ control: 'REVISA_NO_LLEGO', ordenes: [oc({ otras_facturas: [{ numero_documento: 'F001-9' }], facturado_otras: 30 }), oc({ numero: 'OC-9002-MW', ...entera })] })
  assert.equal(hayQueRevisarLoQueNoLlego(revisa), true)
  assert.equal(
    detalleDelControl(revisa, soles),
    'De la OC-9001-MW no llegó todo: lo que sí llegó vale S/ 40.00 y también va en F001-9. Revisa que esta factura no cobre lo que no llegó: si lo cobra, falta la nota de crédito del proveedor.',
  )
  // La que va con boleta vale sin IGV; la de otra moneda, en la suya; la que no tiene precio no dice monto.
  assert.match(detalleDelControl(control({ control: 'REVISA_NO_LLEGO', ordenes: [oc({ con_factura: false })] }), soles), /vale S\/ 40\.00 sin IGV\./)
  const otraMoneda = control({ control: 'OTRA_MONEDA', total_oc: null, diferencia: null, ordenes: [oc({ moneda: 'USD', cobra_de_mas: false })] })
  assert.match(detalleDelControl(otraMoneda, soles), /^De la OC-9001-MW no llegó todo: lo que sí llegó vale US\$ 40\.00\. Revisa/)
  assert.match(detalleDelControl(control({ control: 'SIN_PRECIO', total_oc: null, diferencia: null, ordenes: [oc({ sin_precio: true })] }), soles), /^De la OC-9001-MW no llegó todo\. Revisa/)
})

test('en otra moneda se pide revisar hasta que tiene su nota de crédito', () => {
  const con = (mas) => control({ control: 'OTRA_MONEDA', total_oc: null, diferencia: null, ordenes: [oc({ moneda: 'USD', cobra_de_mas: false, ...mas })] })
  assert.equal(hayQueRevisarLoQueNoLlego(con({ con_su_nota: false })), true)
  assert.equal(hayQueRevisarLoQueNoLlego(con({ con_su_nota: true })), false)
})

test('con otra nota de crédito o algo devuelto, dice qué mirar', () => {
  const revisa = (mas) => detalleDelControl(control({ control: 'REVISA_NO_LLEGO', ordenes: [oc(mas)] }), soles)
  assert.match(revisa({ con_otra_nota: true }), /del proveedor\. Ya tiene otra nota de crédito: si es por eso, Contabilidad la anula y la registra como «Lo que se compró y no llegó»\.$/)
  assert.match(revisa({ con_devuelto: true }), /del proveedor\. Lo que se devolvió al proveedor lo baja su propia nota\.$/)
  assert.doesNotMatch(revisa({ con_devuelto: false, con_otra_nota: false }), /otra nota|se devolvió/)
})

test('anulada la parte, la que completaba queda como parcial solo si no alcanza', () => {
  const f = (mas) => ({ numero_documento: 'F001-9', parcial: false, total: 60, parte: 60, ...mas })
  const orden = (mas) => ({ parcial: true, total: 100, se_paga: 100, facturado_otras: 60, otras_facturas: [f()], ...mas })
  assert.deepEqual(laQueDejaDeCompletar(orden()), { factura: 'F001-9', segura: true })
  // De la OC solo llegó por 60, y la que queda los cobra: no espera nada.
  assert.equal(laQueDejaDeCompletar(orden({ se_paga: 60 })), null)
  // La base de antes no manda lo que se paga: vale el total de la OC.
  assert.deepEqual(laQueDejaDeCompletar(orden({ se_paga: undefined })), { factura: 'F001-9', segura: true })
  // Cubre varias OC: su parte de esta es un reparto, y no se sabe si alcanza.
  assert.deepEqual(laQueDejaDeCompletar(orden({ facturado_otras: 99.2, otras_facturas: [f({ total: 4798, parte: 99.2 })] })), { factura: 'F001-9', segura: false })
  // Sin otra que la complete, en otra moneda o si este comprobante la cubría entera, nada cambia de nombre.
  assert.equal(laQueDejaDeCompletar(orden({ otras_facturas: [f({ parcial: true })] })), null)
  assert.equal(laQueDejaDeCompletar(orden({ otras_facturas: [f({ parte: null })] })), null)
  assert.equal(laQueDejaDeCompletar(orden({ parcial: false })), null)
})

test('la que calza, la que cobra de menos y la de una OC que llegó entera no se revisan', () => {
  for (const c of ['CALZA', 'NO_CALZA', 'PARCIAL', 'COBRA_NO_LLEGO']) assert.equal(hayQueRevisarLoQueNoLlego(control({ control: c })), false)
  assert.equal(hayQueRevisarLoQueNoLlego(control({ control: 'OTRA_MONEDA', ordenes: [oc(entera)] })), false)
  // La base de antes de la migración no manda lo que no llegó: todo sigue como estaba.
  assert.equal(hayQueRevisarLoQueNoLlego(control({ control: 'OTRA_MONEDA', ordenes: [oc({ no_llego_todo: undefined })] })), false)
  assert.equal(hayQueRevisarLoQueNoLlego(undefined), false)
})

test('el control dice qué cobra de más, o lo que siempre dijo', () => {
  assert.equal(detalleDelControl(control(), soles), 'Cobra S/ 60.00 de lo que no llegó: espera la nota de crédito del proveedor.')
  assert.match(detalleDelControl(control({ control: 'NO_CALZA', ordenes: [oc(entera)], total_oc: 100, diferencia: 60 }), soles), /^Sus OC suman S\/ 100\.00: sobran S\/ 60\.00/)
  assert.match(detalleDelControl(control({ control: 'NO_CALZA', total_oc: 40, diferencia: -10 }), soles), /^Lo que sí llegó de sus OC suma S\/ 40\.00: faltan S\/ 10\.00/)
  assert.equal(detalleDelControl(control({ control: 'CALZA', diferencia: 0 }), soles), null)
})

test('va en ámbar lo que pide mirar algo', () => {
  for (const c of ['NO_CALZA', 'COBRA_NO_LLEGO', 'REVISA_NO_LLEGO', 'OTRA_MONEDA']) assert.equal(elControlAvisa(control({ control: c })), true)
  for (const c of ['CALZA', 'PARCIAL', 'SIN_OC']) assert.equal(elControlAvisa(control({ control: c })), false)
  assert.equal(elControlAvisa(control({ control: 'OTRA_MONEDA', ordenes: [oc(entera)] })), false)
})

test('lo facturado en partes pasa de lo que sí llegó: falta la nota de crédito, no otra factura', () => {
  assert.equal(loFacturadoPasaDeLoQueLlego({ total: 40, facturado: 60 }), true)
  assert.equal(loFacturadoPasaDeLoQueLlego({ total: 40, facturado: 40.6 }), false)
  assert.equal(loFacturadoPasaDeLoQueLlego({ total: 40, facturado: 30 }), false)
})
