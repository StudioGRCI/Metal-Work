import test from 'node:test'
import assert from 'node:assert/strict'
import { claveDelPar, paresPorVer, ponerPrimeroLaFoto, porQueNoQueda, totalPropuesto } from './repetidos.ts'

const material = (id, cambios = {}) => ({
  id,
  codigo: `C-${id}`,
  descripcion: `Material ${id}`,
  unidad: 'UND',
  existencia: 0,
  foto: null,
  deOficina: false,
  porRevisar: false,
  ...cambios,
})

test('un par anotado sale una vez, con el que la base propone que quede', () => {
  const pares = paresPorVer([material('a'), material('b')], [{ repetido: 'a', queda: 'b', distintos: false, nota: 'Mira la medida.' }])
  assert.equal(pares.length, 1)
  assert.equal(pares[0].queda.id, 'b')
  assert.equal(pares[0].repetido.id, 'a')
  assert.equal(pares[0].nota, 'Mira la medida.')
})

test('si la foto la tiene el otro, se propone que quede ese', () => {
  const [par] = paresPorVer([material('a', { foto: 'a.jpg' }), material('b')], [{ repetido: 'a', queda: 'b', distintos: false, nota: null }])
  assert.equal(par.queda.id, 'a')
})

test('el par con uno fuera del catálogo ya no se muestra', () => {
  assert.deepEqual(paresPorVer([material('a')], [{ repetido: 'a', queda: 'b', distintos: false, nota: null }]), [])
})

test('dos con el mismo nombre salen aunque nadie los haya anotado, sin mirar tildes ni espacios', () => {
  const pares = paresPorVer(
    [material('a', { descripcion: 'BROCA  1/8 Cobáltada' }), material('b', { descripcion: 'broca 1/8 cobaltada', existencia: 3 })],
    [],
  )
  assert.equal(pares.length, 1)
  assert.equal(pares[0].queda.id, 'b')
  assert.equal(pares[0].clave, claveDelPar('b', 'a'))
})

test('con el mismo nombre y otra unidad no son un par: la caja y la unidad se cuentan aparte', () => {
  assert.deepEqual(paresPorVer([material('a', { descripcion: 'Perno', unidad: 'CJA' }), material('b', { descripcion: 'Perno' })], []), [])
})

test('lo que Almacén dijo que es distinto no vuelve a salir, tampoco por el nombre', () => {
  const iguales = [material('a', { descripcion: 'Perno' }), material('b', { descripcion: 'Perno' })]
  assert.deepEqual(paresPorVer(iguales, [{ repetido: 'b', queda: 'a', distintos: true, nota: null }]), [])
})

test('tres iguales son dos pares, los dos contra el que queda', () => {
  const pares = paresPorVer(
    [material('a', { descripcion: 'Perno' }), material('b', { descripcion: 'Perno', foto: 'b.jpg' }), material('c', { descripcion: 'Perno' })],
    [],
  )
  assert.deepEqual(pares.map((p) => [p.queda.id, p.repetido.id]).sort(), [['b', 'a'], ['b', 'c']])
})

test('los de oficina no se ofrecen para quitarlos, y lo que está por revisar espera', () => {
  assert.deepEqual(paresPorVer([material('a', { descripcion: 'Lapicero', deOficina: true }), material('b', { descripcion: 'Lapicero', deOficina: true })], []), [])
  assert.deepEqual(paresPorVer([material('a', { descripcion: 'Perno', porRevisar: true }), material('b', { descripcion: 'Perno' })], []), [])
  const [par] = paresPorVer([material('a', { descripcion: 'Cinta', existencia: 5 }), material('b', { descripcion: 'Cinta', deOficina: true })], [])
  assert.equal(par.queda.id, 'b')
})

test('el total se propone solo cuando no hay duda', () => {
  const hay = (n, unidad = 'UND') => material('x', { existencia: n, unidad })
  assert.equal(totalPropuesto(hay(10), hay(10)), 10, 'la misma cuenta hecha dos veces')
  assert.equal(totalPropuesto(hay(0), hay(4)), 4)
  assert.equal(totalPropuesto(hay(4), hay(0)), 4)
  assert.equal(totalPropuesto(hay(0), hay(0)), 0)
  assert.equal(totalPropuesto(hay(3), hay(8)), null, 'difieren: lo cuenta Almacén')
  assert.equal(totalPropuesto(hay(2), hay(2, 'CJA')), null, 'otra unidad')
  assert.equal(totalPropuesto(hay(2), hay(0, 'CJA')), 2, 'el que se va no tiene nada')
  assert.equal(totalPropuesto(hay(-2), hay(0)), 0, 'un saldo negativo no se propone')
})

test('el que no tiene la foto no puede quedar si el otro la tiene', () => {
  assert.match(porQueNoQueda(material('a'), material('b', { foto: 'b.jpg' })), /foto/)
  assert.equal(porQueNoQueda(material('b', { foto: 'b.jpg' }), material('a')), null)
  assert.equal(porQueNoQueda(material('a', { foto: 'a.jpg' }), material('b', { foto: 'b.jpg' })), null)
  assert.match(porQueNoQueda(material('a'), material('b', { deOficina: true })), /oficina/)
})

test('si ninguno puede quedar, dice a cuál ponerle la foto', () => {
  const oficina = material('a', { descripcion: 'Archivador', deOficina: true })
  const conFoto = material('b', { descripcion: 'Archivador lomo ancho', foto: 'b.jpg' })
  assert.match(ponerPrimeroLaFoto(oficina, conFoto), /foto a «Archivador»/)
  assert.equal(ponerPrimeroLaFoto(oficina, conFoto), ponerPrimeroLaFoto(conFoto, oficina), 'se mire por donde se mire')
  assert.equal(ponerPrimeroLaFoto({ ...oficina, foto: 'a.jpg' }, conFoto), null, 'con la foto puesta, queda el de oficina')
  assert.equal(ponerPrimeroLaFoto(material('a'), conFoto), null)
  assert.match(ponerPrimeroLaFoto(oficina, material('c', { deOficina: true })), /Administración/)
})
