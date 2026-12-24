import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  CODIGOS_DE_TRIBUTO,
  compensableDesde,
  EN_QUE_VA_LA_ORDEN,
  enQueVaLaOrden,
  laDelMismoComprobante,
  laDelMismoMes,
  mesAnterior,
  mesSiguiente,
  porQueNoSeCompensaAun,
  primeroLoQueEspera,
  seCompensaConRetenciones,
  sigueSinPagarse,
  siYaLaPagoOtro,
  sinDeclaracion,
  textosDeLaOrden,
  tributoEnTexto,
  VISTA_DE_LA_ORDEN,
  VISTAS_TRIBUTOS,
} from './tributos.ts'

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
  // La compensada con retenciones no espera pago: nace cerrada (20270116100000).
  assert.equal(va('COMPENSADA'), 'COMPENSADA')
  assert.equal(va('COMPENSADA', false, '2026-12-22T10:00:00Z'), 'ANULADA')
})

test('cada estado tiene su pestaña y ninguna se repite', () => {
  const vistas = Object.keys(EN_QUE_VA_LA_ORDEN).map((e) => VISTA_DE_LA_ORDEN[e])
  assert.equal(new Set(vistas).size, vistas.length)
  for (const v of vistas) assert.ok(VISTAS_TRIBUTOS.includes(v), v)
  assert.ok(CODIGOS_DE_TRIBUTO.length === 10)
})

const VIGENTES = [
  { id: '1', tributo: 'IGV', detalle: null, periodo: '2026-12-01', numero: 'OPT-0001-2027', monto: 100 },
  { id: '2', tributo: 'RENTA_ANUAL', detalle: null, periodo: '2026-12-01', numero: 'OPT-0002-2027', monto: 200 },
  { id: '3', tributo: 'OTRO', detalle: 'SENATI', periodo: '2026-12-01', numero: 'OPT-0003-2027', monto: 300 },
]

test('la segunda del mismo tributo y mes se reconoce; la de otro mes o tributo, no', () => {
  assert.equal(laDelMismoMes({ tributo: 'IGV', detalle: '', mes: '2026-12' }, VIGENTES)?.numero, 'OPT-0001-2027')
  assert.equal(laDelMismoMes({ tributo: 'IGV', detalle: '', mes: '2026-11' }, VIGENTES), null)
  assert.equal(laDelMismoMes({ tributo: 'RENTA_MENSUAL', detalle: '', mes: '2026-12' }, VIGENTES), null)
  assert.equal(laDelMismoMes({ tributo: '', detalle: '', mes: '2026-12' }, VIGENTES), null)
  // Un mes a medio escribir (el navegador sin calendario de meses) no avisa de nada.
  assert.equal(laDelMismoMes({ tributo: 'IGV', detalle: '', mes: '2026-' }, VIGENTES), null)
})

test('el número de comprobante que ya está en otra orden se reconoce, escrito como sea; vacío, no', () => {
  const lista = [...VIGENTES, { id: '4', tributo: 'IGV', detalle: null, periodo: '2026-11-01', numero: 'OPT-0004-2026', monto: 50, compensacion_numero: 'COMP-1' }]
  assert.equal(laDelMismoComprobante(' comp-1 ', lista)?.numero, 'OPT-0004-2026')
  // Si está en varias, la última, como el aviso a Gerencia.
  assert.equal(laDelMismoComprobante('COMP-1', [...lista, { ...lista[3], numero: 'OPT-0005-2026' }])?.numero, 'OPT-0005-2026')
  assert.equal(laDelMismoComprobante('COMP-2', lista), null)
  // Las que paga Tesorería no llevan número: el campo vacío no se parece a ellas.
  assert.equal(laDelMismoComprobante('  ', lista), null)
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

test('el mes siguiente cruza el año', () => {
  assert.equal(mesSiguiente('2026-12-22'), '2027-01')
  assert.equal(mesSiguiente('2027-01-05'), '2027-02')
})

test('primero lo que espera un paso, por su vencimiento; la rechazada ya emitida de nuevo no espera', () => {
  const o = (numero, enQueVa, vence, reemplazadaPor = null) => ({ numero, enQueVa, vence, reemplazadaPor })
  const lista = [
    o('6', 'PAGADA', '2026-11-20'),
    o('5', 'POR_APROBAR', '2027-01-20'),
    o('4', 'RECHAZADA', '2026-12-20', { id: 'x' }),
    o('3', 'RECHAZADA', '2027-01-10'),
    o('2', 'ANULADA', '2026-12-01'),
    o('0', 'COMPENSADA', '2026-11-20'),
    o('1', 'POR_PAGAR', '2026-12-30'),
  ]
  assert.deepEqual(primeroLoQueEspera(lista).map((x) => x.numero), ['1', '3', '5', '6', '4', '2', '0'])
})

test('lo que no se declara no habla de declaración ni de SUNAT', () => {
  for (const t of CODIGOS_DE_TRIBUTO) assert.equal(/declara|SUNAT/i.test(Object.values(textosDeLaOrden(t)).join(' ')), !sinDeclaracion(t), t)
})

test('EsSalud y la ONP no se compensan con retenciones: van a otra entidad', () => {
  assert.deepEqual(CODIGOS_DE_TRIBUTO.filter((t) => !seCompensaConRetenciones(t)), ['ESSALUD', 'ONP'])
  // Sin tributo elegido no se ofrece.
  assert.equal(seCompensaConRetenciones(''), false)
})

test('lo que todavía no se pudo compensar dice qué mes revisar', () => {
  assert.equal(porQueNoSeCompensaAun('IGV', '2026-11-01', '2026-12-23'), null)
  assert.equal(
    porQueNoSeCompensaAun('IGV', '2026-12-01', '2026-12-23'),
    'Diciembre 2026 todavía no termina: se compensa desde el 01/01/2027. Revisa el mes que se declara.',
  )
  assert.equal(porQueNoSeCompensaAun('ITAN', '2027-01-01', '2026-12-23'), 'Enero 2027 todavía no empieza: se compensa desde el 01/01/2027. Revisa el mes de la cuota.')
  assert.equal(porQueNoSeCompensaAun('ITAN', '2026-12-01', '2026-12-23'), null)
  assert.equal(porQueNoSeCompensaAun('RENTA_ANUAL', '2026-12-01', '2026-12-23'), 'El año 2026 todavía no termina: se compensa desde el 01/01/2027. Revisa el año que se declara.')
})

test('sigue sin pagarse la que espera a Gerencia o a Tesorería', () => {
  assert.deepEqual(Object.keys(EN_QUE_VA_LA_ORDEN).filter((enQueVa) => sigueSinPagarse({ enQueVa })), ['POR_APROBAR', 'POR_PAGAR'])
})

test('se compensa después de que termina el mes que se declara; la cuota, desde su mes', () => {
  assert.equal(compensableDesde('IGV', '2026-11-01'), '2026-12-01')
  assert.equal(compensableDesde('RENTA_ANUAL', '2026-12-01'), '2027-01-01')
  assert.equal(compensableDesde('FRACCIONAMIENTO', '2026-12-01'), '2026-12-01')
})

test('el pago de la que otro ya pagó no manda a anular el suyo', () => {
  assert.equal(
    siYaLaPagoOtro('La orden OPT-0012-2026 ya está pagada. Si el pago salió mal, anúlalo y regístralo de nuevo.'),
    'La orden OPT-0012-2026 ya está pagada. Si ese pago no es tuyo y tú también la pagaste en el banco, avísale a Contabilidad.',
  )
  assert.equal(siYaLaPagoOtro('Contabilidad anuló la orden OPT-0012-2026: no se paga.'), 'Contabilidad anuló la orden OPT-0012-2026: no se paga.')
})
