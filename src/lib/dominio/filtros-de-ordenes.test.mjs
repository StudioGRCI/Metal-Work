import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  cerradasAlFinal,
  compraSoloDeRqa,
  estaCerrada,
  filtroDeOrdenes,
  filtroDeOrdenesEnPalabras,
  opcionesDeOrdenes,
  ordenDeCompraParaFiltrar,
  pasaElFiltro,
  unidadSinSuCodigo,
} from './filtros-de-ordenes.ts'

const orden = (cambios = {}) => ({ aprobacion: 'APROBADA', espera: null, atrasada: false, ...cambios })

test('la tiene Logística cuando el paso que espera es suyo', () => {
  for (const espera of ['MANDAR_A_RECOJO', 'PROGRAMAR', 'OBSERVADO', 'FALTA_LLEGAR', 'INICIAR']) {
    assert.equal(pasaElFiltro(orden({ espera }), 'logistica'), true, espera)
  }
  for (const espera of ['APROBACION', 'GUIA', 'SALIR', 'RECOGER', 'DEJAR', 'VALIDAR', 'REPONER', 'EJECUTAR', 'RECIBIR_EN_EL_AREA', null]) {
    assert.equal(pasaElFiltro(orden({ espera }), 'logistica'), false, String(espera))
  }
})

test('de la OC de un RQA, Logística solo programa el recojo', () => {
  assert.equal(pasaElFiltro(orden({ espera: 'PROGRAMAR', deRqa: true }), 'logistica'), true)
  assert.equal(pasaElFiltro(orden({ espera: 'MANDAR_A_RECOJO', deRqa: true }), 'logistica'), false)
  assert.equal(pasaElFiltro(orden({ espera: 'OBSERVADO', deRqa: true }), 'logistica'), false)
})

test('la compra es de Administración solo si todo es de RQA', () => {
  assert.equal(compraSoloDeRqa(['RQA-0001-2026']), true)
  assert.equal(compraSoloDeRqa(['RQA-0001-2026', 'RQ-0003-2026']), false)
  assert.equal(compraSoloDeRqa([]), false)
})

test('la rechazada y la anulada salen solo en su filtro', () => {
  const rechazada = orden({ aprobacion: 'RECHAZADA', atrasada: true, sinComprobante: true, observada: true, espera: 'PROGRAMAR' })
  const osAnulada = orden({ aprobacion: 'POR_APROBAR', anulada: true })
  assert.equal(estaCerrada(rechazada), true)
  assert.equal(pasaElFiltro(osAnulada, 'gerencia'), false)
  for (const ver of ['logistica', 'observadas', 'atrasadas', 'gerencia', 'sin-comprobante']) assert.equal(pasaElFiltro(rechazada, ver), false, ver)
  assert.equal(pasaElFiltro(rechazada, 'cerradas'), true)
  assert.equal(pasaElFiltro(osAnulada, 'cerradas'), true)
  assert.equal(pasaElFiltro(rechazada, null), true)
})

test('las pastillas: sin ceros, salvo «Atrasadas» y la puesta', () => {
  const lista = [orden({ espera: 'PROGRAMAR', sinComprobante: true }), orden({ aprobacion: 'POR_APROBAR', espera: 'APROBACION' })]
  assert.deepEqual(opcionesDeOrdenes(lista, null), [
    { valor: null, etiqueta: 'Todas (2)' },
    { valor: 'logistica', etiqueta: 'Las tiene Logística (1)' },
    { valor: 'atrasadas', etiqueta: 'Atrasadas (0)' },
    { valor: 'gerencia', etiqueta: 'Esperan a Gerencia (1)' },
    { valor: 'sin-comprobante', etiqueta: 'Sin comprobante (1)' },
  ])
  assert.ok(opcionesDeOrdenes(lista, 'observadas').some((o) => o.etiqueta === 'Observadas por Almacén (0)'))
  assert.deepEqual(opcionesDeOrdenes([], null), [{ valor: null, etiqueta: 'Todas (0)' }])
})

test('lo que la base no contestó no se ofrece ni se da por puesto', () => {
  const lista = [orden({ espera: 'PROGRAMAR' })]
  assert.equal(opcionesDeOrdenes(lista, null, ['logistica', 'atrasadas']).length, 1)
  assert.equal(filtroDeOrdenes('logistica', ['logistica']), null)
  assert.equal(filtroDeOrdenes('logistica'), 'logistica')
  assert.equal(filtroDeOrdenes('cualquiera'), null)
  assert.equal(filtroDeOrdenes(['atrasadas', 'logistica']), null)
  assert.equal(filtroDeOrdenes(undefined), null)
})

test('rechazadas y anuladas al final, sin mover las demás', () => {
  const lista = [{ n: 1, c: true }, { n: 2 }, { n: 3, c: true }, { n: 4 }]
  assert.deepEqual(cerradasAlFinal(lista, (o) => Boolean(o.c)).map((o) => o.n), [2, 4, 1, 3])
})

test('la unidad no repite el código que va delante', () => {
  assert.equal(unidadSinSuCodigo('F3P-772 · FUL_CM5T_11_2026', 'FUL_CM5T_11_2026'), 'F3P-772')
  assert.equal(unidadSinSuCodigo('F3P-772 · ful_cm5t_11_2026', 'FUL_CM5T_11_2026'), 'F3P-772')
  assert.equal(unidadSinSuCodigo('FUL_CM5T_11_2026', 'FUL_CM5T_11_2026'), null)
  assert.equal(unidadSinSuCodigo('F3P-772 · FUL_CM5T_12_2026', 'FUL_CM5T_11_2026'), 'F3P-772 · FUL_CM5T_12_2026')
  assert.equal(unidadSinSuCodigo('F3P-772', null), 'F3P-772')
  assert.equal(unidadSinSuCodigo(null, 'X'), null)
})

test('la lista y su reporte leen la orden de compra igual', () => {
  const compra = { aprobacion: 'APROBADA', tiene_factura: false, requerimientos: ['RQ-0001-2026'] }
  const recorrido = [
    { situacion: 'HECHO', espera: 'APROBACION' },
    { situacion: 'AHORA', espera: 'PROGRAMAR' },
  ]
  const leida = ordenDeCompraParaFiltrar(compra, { plazo: { atrasada: true }, recorrido, observada: false })
  assert.deepEqual(leida, { aprobacion: 'APROBADA', espera: 'PROGRAMAR', atrasada: true, observada: false, sinComprobante: true, deRqa: false })
  assert.equal(pasaElFiltro(leida, 'logistica'), true)
  assert.equal(pasaElFiltro(leida, 'sin-comprobante'), true)
  // De la que Logística cerró sin que llegara nada no se espera comprobante; de la que llegó una parte, sí.
  const cerrada = (cierre) => ordenDeCompraParaFiltrar(compra, { plazo: undefined, recorrido, observada: false, cierre })
  assert.equal(pasaElFiltro(cerrada('TODO'), 'sin-comprobante'), false)
  assert.equal(pasaElFiltro(cerrada('PARTE'), 'sin-comprobante'), true)
  // Sin plazo ni recorrido (la base no los dio) no se inventa un pendiente.
  const sinLeer = ordenDeCompraParaFiltrar(compra, { plazo: undefined, recorrido: undefined, observada: false })
  assert.equal(pasaElFiltro(sinLeer, 'logistica'), false)
  assert.equal(pasaElFiltro(sinLeer, 'atrasadas'), false)
})

test('el filtro puesto se dice dentro de una frase, en minúscula', () => {
  for (const ver of ['logistica', 'observadas', 'atrasadas', 'gerencia', 'sin-comprobante', 'cerradas']) {
    const dicho = filtroDeOrdenesEnPalabras(ver)
    assert.ok(dicho.length > 0 && dicho[0] === dicho[0].toLowerCase(), dicho)
  }
})
