import test from 'node:test'
import assert from 'node:assert/strict'

import { loQueQuedoDelArchivo, tieneHastaTresDecimales, topeDeCantidad, unidadConSuDuda } from './almacen.ts'

test('una cantidad de hasta tres decimales pasa aunque el navegador la multiplique mal', () => {
  // 2.01 × 1000 da 2009.9999999999998: comparada exacta, la planilla la rechazaba.
  for (const n of [0, 0.001, 2.01, 4.02, 8.04, 16.1, 1.005, 0.29, 1234.567, 99999.999]) {
    assert.equal(tieneHastaTresDecimales(n), true, `${n}`)
  }
})

test('con cuatro decimales no pasa', () => {
  for (const n of [0.0001, 0.0005, 2.0101, 16.1001, 99999.9995]) assert.equal(tieneHastaTresDecimales(n), false, `${n}`)
})

test('todas las cantidades de tres decimales hasta 100 pasan', () => {
  for (let i = 0; i <= 100000; i++) assert.equal(tieneHastaTresDecimales(i / 1000), true, `${i / 1000}`)
})

test('la unidad dice si está por confirmar', () => {
  assert.equal(unidadConSuDuda({ unidad: 'UND', unidad_pendiente: true }), 'UND por confirmar')
  assert.equal(unidadConSuDuda({ unidad: 'KG' }), 'KG')
  assert.equal(unidadConSuDuda({ unidad: null, unidad_pendiente: true }), 'unidad por confirmar')
  assert.equal(unidadConSuDuda({ unidad: null }), null)
})

test('el tope de una salida no pasa de lo que hay', () => {
  assert.equal(topeDeCantidad(1.0005), 1)
  assert.equal(topeDeCantidad(5.3 - 2.1), 3.2)
})

test('lo que quedó de un archivo que se registra por partes se dice sin dar por perdido lo que pudo entrar', () => {
  const conteo = { el: 'el conteo inicial', del: 'Del conteo inicial', cosa: 'ningún material', cosas: 'materiales', total: 5, sinSaber: false, otraVez: 'Vuelve a cargar el archivo.' }
  assert.equal(
    loQueQuedoDelArchivo({ ...conteo, entraron: 0, motivos: Array(5).fill('No tienes permiso para registrar el conteo.') }),
    'Del conteo inicial no se registró ningún material. No tienes permiso para registrar el conteo. Vuelve a cargar el archivo.',
  )
  assert.equal(
    loQueQuedoDelArchivo({ ...conteo, entraron: 1, motivos: ['El saldo cambió.', 'El saldo cambió.', 'Otra cosa.', 'Otra cosa.'] }),
    'Del conteo inicial se registró 1 de 5 materiales. Vuelve a cargar el archivo.',
  )
  assert.equal(
    loQueQuedoDelArchivo({ ...conteo, entraron: 3, motivos: Array(2).fill('No se envió: en otra pestaña entró otra cuenta. Cuando vuelva la tuya, vuelve a registrarlo.') }),
    'Del conteo inicial se registraron 3 de 5 materiales. No se envió: en otra pestaña entró otra cuenta. Vuelve a cargar el archivo.',
  )
  const sinRespuesta = Array(5).fill('No se confirmó: vuelve a cargar el archivo; lo registrado no se duplica.')
  assert.equal(loQueQuedoDelArchivo({ ...conteo, entraron: 0, motivos: sinRespuesta, sinSaber: true }), 'No se sabe si el conteo inicial se registró. Vuelve a cargar el archivo.')
  assert.equal(
    loQueQuedoDelArchivo({ ...conteo, entraron: 2, motivos: sinRespuesta.slice(2), sinSaber: true }),
    'Del conteo inicial se registraron 2 de 5 materiales, y del resto no se sabe. Vuelve a cargar el archivo.',
  )
})

test('el punto de una abreviatura citada no corta el motivo', () => {
  const planilla = { el: 'la planilla', del: 'De la planilla', cosa: 'ningún movimiento', cosas: 'movimientos', total: 10, sinSaber: false, otraVez: 'Vuelve a cargarla.' }
  assert.equal(
    loQueQuedoDelArchivo({ ...planilla, entraron: 9, motivos: ['«TUBO REDONDO GALV. 1.8 mm. Negro» no puede pasar de UND a KG: está pedido en OC-0012. Corrige la planilla.'] }),
    'De la planilla se registraron 9 de 10 movimientos. «TUBO REDONDO GALV. 1.8 mm. Negro» no puede pasar de UND a KG: está pedido en OC-0012. Vuelve a cargarla.',
  )
})
