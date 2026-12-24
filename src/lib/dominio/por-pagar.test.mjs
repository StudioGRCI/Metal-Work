import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `por-pagar.ts` importa con `@/`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { conLoQueSePaga, loQueSeDebe, saldoDeLaBoleta } = await import('./por-pagar.ts')

const hoy = '2026-12-23'
const factura = (id, saldo, vence = '2027-01-10') => ({ id, moneda: 'PEN', total: 100, saldo, fecha_vencimiento: vence })
const boleta = ({ noLlego, ...datos }) => conLoQueSePaga({
  moneda: 'PEN', total: 50, pagado: 0, devuelto: 0, cancelada: false, vence: '2027-01-10',
  factura: null, comprobante_en_camino: null, de_mas: 0, otra_moneda: false, ...datos,
}, noLlego)
const parte = (saldo, vence = '2027-01-10') => ({ moneda: 'USD', monto: 30, saldo, vence })
const debe = (lo) => loQueSeDebe({ facturas: [], boletas: [], partes: [], noSePagan: new Set(), hoy, ...lo })

test('suma las facturas, las OC con boleta y las boletas de una parte, con sus vencidos', () => {
  const r = debe({
    facturas: [factura('a', 80, '2026-12-20'), factura('b', 100, hoy), factura('c', 0)],
    boletas: [boleta({ pagado: 10, vence: '2026-12-22' })],
    partes: [parte(30, '2026-12-01'), parte(0, '2026-12-01')],
  })
  assert.deepEqual(r.documentos.map((d) => [d.moneda, d.monto]), [['PEN', 80], ['PEN', 100], ['PEN', 40], ['USD', 30]])
  // Lo que vence hoy todavía no está vencido.
  assert.equal(r.vencidos, 3)
})

test('la factura que espera a Contabilidad o a Gerencia no suma ni vence', () => {
  const r = debe({ facturas: [factura('a', 80, '2026-12-20'), factura('b', 100)], noSePagan: new Set(['a']) })
  assert.deepEqual(r.facturas.map((f) => f.id), ['b'])
  assert.equal(r.vencidos, 0)
})

test('la OC con boleta que se paga por otro lado, o que se devolvió entera, no suma', () => {
  const r = debe({
    boletas: [
      boleta({ comprobante_en_camino: 'F001-1' }),
      boleta({ factura: 'F001-2' }),
      boleta({ devuelto: 50, pagado: 0 }),
      boleta({ cancelada: true, pagado: 50 }),
    ],
  })
  assert.equal(r.documentos.length, 0)
})

// Migración 20270122100500: lo que Logística dijo que ya no llega no se paga, aquí ni en el Dashboard.
test('lo que ya no llega no suma: baja la boleta y la factura que lo cobra', () => {
  const noLlego = (cantidad, precio, devuelto = 0) => [{ vale: { cantidad, precio, conIgv: false }, oc: { devuelto } }]
  const cobra = (id, saldo, diferencia, control = 'COBRA_NO_LLEGO') => ({ ...factura(id, saldo, '2026-12-01'), control: { control, diferencia } })
  const r = debe({
    facturas: [cobra('parte', 100, 30), cobra('solo', 30, 30), cobra('revisar', 100, 30, 'REVISA_NO_LLEGO')],
    boletas: [boleta({ total: 50, pagado: 10, noLlego: noLlego(2, 10) })],
  })
  assert.deepEqual(r.documentos.map((d) => [d.monto, d.total]), [[70, 70], [100, 100], [20, 30]])
  assert.deepEqual(r.facturas.map((f) => f.id), ['parte', 'revisar'])
  // La que solo cobra lo que no llegó espera su nota de crédito: tampoco está vencida.
  assert.equal(r.vencidos, 2)
  // Lo devuelto sin reposición tampoco se paga; y nunca menos de cero.
  assert.equal(saldoDeLaBoleta(boleta({ total: 50, noLlego: noLlego(2, 10, 5) })), 25)
  assert.equal(saldoDeLaBoleta(boleta({ total: 50, pagado: 40, noLlego: noLlego(2, 10) })), 0)
})
