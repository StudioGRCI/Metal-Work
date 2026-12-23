import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `finanzas.ts` importa `@/lib/format`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { cambioDesdeQueAbrio, cambioLoQueFalta, elQueCerroContandoEste, faltaMasQueAlAbrir, rechazoConConsejo, VUELVE_A_CARGAR } = await import('./finanzas.ts')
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
