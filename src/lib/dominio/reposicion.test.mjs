import test from 'node:test'
import assert from 'node:assert/strict'
import { casoDeReposicion, decirReposicion, porLoQueMasSale, repartirReposicion } from './reposicion.ts'

const material = (datos) => ({ con_kardex: true, existencia: 0, stock_minimo: 10, comprar: 0, ...datos })

test('por reponer es lo que tiene kardex y, con lo que viene, no llega al mínimo', () => {
  assert.equal(casoDeReposicion(material({ existencia: 4, comprar: 6 })), 'reponer')
  // Se acabó de verdad: tiene kardex y su saldo es cero.
  assert.equal(casoDeReposicion(material({ existencia: 0, comprar: 10 })), 'reponer')
})

test('bajo el mínimo pero con una OC que alcanza, ya viene', () => {
  assert.equal(casoDeReposicion(material({ existencia: 4, comprar: 0 })), 'ya-viene')
})

test('lo que nunca pasó por el kardex está sin contar, aunque la base pida comprarlo', () => {
  assert.equal(casoDeReposicion(material({ con_kardex: false, comprar: 10 })), 'sin-contar')
  // También si ya hay una OC que lo trae.
  assert.equal(casoDeReposicion(material({ con_kardex: false, comprar: 0 })), 'sin-contar')
})

test('sin mínimo, con mínimo cero o por encima de él, no falta nada', () => {
  assert.equal(casoDeReposicion(material({ stock_minimo: null })), null)
  assert.equal(casoDeReposicion(material({ stock_minimo: 0 })), null)
  assert.equal(casoDeReposicion(material({ stock_minimo: 0, con_kardex: false })), null)
  assert.equal(casoDeReposicion(material({ existencia: 10 })), null)
  assert.equal(casoDeReposicion(material({ existencia: 25 })), null)
})

test('la lista se reparte sin que un material caiga en dos casos', () => {
  const lista = [
    material({ id: 'a', existencia: 1, comprar: 9 }),
    material({ id: 'b', existencia: 1 }),
    material({ id: 'c', con_kardex: false, comprar: 10 }),
    material({ id: 'd', existencia: 40 }),
  ]
  const { porReponer, yaVienen, sinContar } = repartirReposicion(lista)
  assert.deepEqual([porReponer, yaVienen, sinContar].map((l) => l.map((m) => m.id)), [['a'], ['b'], ['c']])
})

test('las mismas palabras en las tres pantallas', () => {
  assert.equal(decirReposicion('reponer', 3), '3 por reponer')
  assert.equal(decirReposicion('ya-viene', 1), '1 bajo el mínimo que ya viene')
  assert.equal(decirReposicion('ya-viene', 2), '2 bajo el mínimo que ya vienen')
  assert.equal(decirReposicion('sin-contar', 205), '205 sin contar todavía')
})

test('primero lo que más salió, después por nombre sin que la tilde lo mande al final', () => {
  const lista = [
    { descripcion: 'Zuncho', salio_90_dias: 0 },
    { descripcion: 'Ángulo', salio_90_dias: 0 },
    { descripcion: 'Broca', salio_90_dias: 0 },
    { descripcion: 'Perno', salio_90_dias: 12 },
    { descripcion: 'Disco', salio_90_dias: 30 },
  ]
  assert.deepEqual([...lista].sort(porLoQueMasSale).map((m) => m.descripcion), ['Disco', 'Perno', 'Ángulo', 'Broca', 'Zuncho'])
})
