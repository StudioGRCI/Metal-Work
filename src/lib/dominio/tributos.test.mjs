import assert from 'node:assert/strict'
import { test } from 'node:test'

import { CODIGOS_DE_TRIBUTO, EN_QUE_VA_LA_ORDEN, enQueVaLaOrden, laDelMismoMes, mesAnterior, tributoEnTexto, VISTA_DE_LA_ORDEN, VISTAS_TRIBUTOS } from './tributos.ts'

test('cada tributo se dice con su mes, como lo escribe la base', () => {
  assert.equal(tributoEnTexto({ tributo: 'IGV', detalle: null, periodo: '2026-12-01' }), 'IGV de diciembre 2026')
  assert.equal(tributoEnTexto({ tributo: 'RENTA_MENSUAL', detalle: null, periodo: '2027-01-01' }), 'Renta mensual de enero 2027')
  // La empresa escribe «setiembre».
  assert.equal(tributoEnTexto({ tributo: 'ESSALUD', detalle: null, periodo: '2026-09-01' }), 'EsSalud de setiembre 2026')
})

test('la renta anual dice su año y el otro tributo, lo que se escribió', () => {
  assert.equal(tributoEnTexto({ tributo: 'RENTA_ANUAL', detalle: null, periodo: '2026-12-01' }), 'Renta anual 2026')
  assert.equal(tributoEnTexto({ tributo: 'OTRO', detalle: 'SENATI', periodo: '2026-11-01' }), 'SENATI de noviembre 2026')
})

test('dónde va la orden: la anulada manda, y la aprobada depende de su pago', () => {
  const va = (estado, pagada = false, anulada_en = null) => enQueVaLaOrden({ estado, anulada_en, pagada })
  assert.equal(va('POR_APROBAR'), 'POR_APROBAR')
  assert.equal(va('RECHAZADA'), 'RECHAZADA')
  assert.equal(va('APROBADA'), 'POR_PAGAR')
  assert.equal(va('APROBADA', true), 'PAGADA')
  assert.equal(va('APROBADA', false, '2026-12-22T10:00:00Z'), 'ANULADA')
  assert.equal(va('RECHAZADA', false, '2026-12-22T10:00:00Z'), 'ANULADA')
})

test('cada estado tiene su pestaña y ninguna se repite', () => {
  const vistas = Object.keys(EN_QUE_VA_LA_ORDEN).map((e) => VISTA_DE_LA_ORDEN[e])
  assert.equal(new Set(vistas).size, vistas.length)
  for (const v of vistas) assert.ok(VISTAS_TRIBUTOS.includes(v), v)
  assert.ok(CODIGOS_DE_TRIBUTO.length === 10)
})

const VIGENTES = [
  { tributo: 'IGV', detalle: null, periodo: '2026-12-01', numero: 'OPT-0001-2027', monto: 100 },
  { tributo: 'RENTA_ANUAL', detalle: null, periodo: '2026-12-01', numero: 'OPT-0002-2027', monto: 200 },
  { tributo: 'OTRO', detalle: 'SENATI', periodo: '2026-12-01', numero: 'OPT-0003-2027', monto: 300 },
]

test('la segunda del mismo tributo y mes se reconoce; la de otro mes o tributo, no', () => {
  assert.equal(laDelMismoMes({ tributo: 'IGV', detalle: '', mes: '2026-12' }, VIGENTES)?.numero, 'OPT-0001-2027')
  assert.equal(laDelMismoMes({ tributo: 'IGV', detalle: '', mes: '2026-11' }, VIGENTES), null)
  assert.equal(laDelMismoMes({ tributo: 'RENTA_MENSUAL', detalle: '', mes: '2026-12' }, VIGENTES), null)
  assert.equal(laDelMismoMes({ tributo: '', detalle: '', mes: '2026-12' }, VIGENTES), null)
  // Un mes a medio escribir (el navegador sin calendario de meses) no avisa de nada.
  assert.equal(laDelMismoMes({ tributo: 'IGV', detalle: '', mes: '2026-' }, VIGENTES), null)
})

test('la renta anual se mira por su año y el otro tributo, por lo que dice', () => {
  assert.equal(laDelMismoMes({ tributo: 'RENTA_ANUAL', detalle: '', mes: '2026' }, VIGENTES)?.numero, 'OPT-0002-2027')
  assert.equal(laDelMismoMes({ tributo: 'RENTA_ANUAL', detalle: '', mes: '2025' }, VIGENTES), null)
  assert.equal(laDelMismoMes({ tributo: 'OTRO', detalle: '  senati ', mes: '2026-12' }, VIGENTES)?.numero, 'OPT-0003-2027')
  assert.equal(laDelMismoMes({ tributo: 'OTRO', detalle: 'Arbitrios', mes: '2026-12' }, VIGENTES), null)
})

test('el mes que se propone es el anterior, también en enero', () => {
  assert.equal(mesAnterior('2026-12-22'), '2026-11')
  assert.equal(mesAnterior('2027-01-05'), '2026-12')
})
