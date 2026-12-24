import assert from 'node:assert/strict'
import test from 'node:test'

import { comoSumanLasCompras, comprasDeOtrasAreas, dondeVanLasCompras } from './compras-del-codigo.ts'

const nada = { compras: 0, monto: 'S/ 0.00' }

test('solo de Logística: se cuenta cuando sale del almacén', () => {
  assert.equal(
    comoSumanLasCompras({ compras: 2, area: nada, porAprobar: nada }),
    'No se suman al costo: lo comprado entra al almacén y se cuenta cuando sale para este código.',
  )
  assert.equal(
    comoSumanLasCompras({ compras: 2, area: nada, porAprobar: nada, seReparte: true }),
    'No se suman a nadie: lo comprado entra al almacén y se reparte cuando sale.',
  )
})

test('la de un área ya está en el costo; la que espera a Gerencia, no', () => {
  assert.equal(
    comoSumanLasCompras({ compras: 1, area: { compras: 1, monto: 'S/ 100.00' }, porAprobar: nada }),
    'La que compró un área (S/ 100.00) ya está en el costo, en «Gastos y caja».',
  )
  // Una aprobada y otra esperando: antes decía de las dos que ya estaban en el costo.
  assert.equal(
    comoSumanLasCompras({ compras: 2, area: { compras: 1, monto: 'S/ 100.00' }, porAprobar: { compras: 1, monto: 'S/ 50.00' } }),
    'La que compró un área (S/ 100.00) ya está en el costo, en «Gastos y caja». 1 de un área (S/ 50.00) espera a Gerencia: suma cuando la apruebe.',
  )
  // Todas esperando: nada entra al almacén, y no se dice que sí.
  assert.equal(
    comoSumanLasCompras({ compras: 2, area: nada, porAprobar: { compras: 2, monto: 'S/ 50.00 + US$ 30.00' } }),
    '2 de las áreas (S/ 50.00 + US$ 30.00) esperan a Gerencia: suman cuando las apruebe.',
  )
})

test('con las tres a la vez, cada una dice lo suyo', () => {
  assert.equal(
    comoSumanLasCompras({ compras: 6, area: { compras: 3, monto: 'S/ 150.00' }, porAprobar: { compras: 1, monto: 'S/ 50.00' } }),
    'Las 3 que compraron las áreas (S/ 150.00) ya están en el costo, en «Gastos y caja». ' +
      '1 de un área (S/ 50.00) espera a Gerencia: suma cuando la apruebe. ' +
      'Lo de Logística entra al almacén y se cuenta cuando sale para este código.',
  )
  assert.equal(
    comoSumanLasCompras({ compras: 4, area: { compras: 2, monto: 'S/ 150.00' }, porAprobar: { compras: 1, monto: 'S/ 50.00' }, seReparte: true }),
    'Las 2 que compraron las áreas (S/ 150.00) no se reparten: se restan en Resultados. ' +
      '1 de un área (S/ 50.00) espera a Gerencia: se resta cuando la apruebe. ' +
      'Lo de Logística entra al almacén y se reparte cuando sale.',
  )
})

test('la que el proveedor devolvió entera no se da por sumada', () => {
  assert.equal(
    comoSumanLasCompras({ compras: 1, area: { compras: 1, monto: 'S/ 0.00', enCero: true }, porAprobar: nada }),
    'La que compró un área se devolvió entera: no suma.',
  )
  assert.equal(
    comoSumanLasCompras({ compras: 3, area: { compras: 2, monto: 'S/ 0.00', enCero: true }, porAprobar: nada }),
    'Las 2 que compraron las áreas se devolvieron enteras: no suman. Lo de Logística entra al almacén y se cuenta cuando sale para este código.',
  )
})

test('en la lista, lo que ya está en el costo y por qué no es lo mismo que dicen las OC', () => {
  const lista = (compras, importe, area, seReparte, ajustes = area[1] === importe ? 0 : 1) =>
    dondeVanLasCompras({
      compras,
      importe: { pen: importe, usd: 0 },
      area: { compras: area[0], pen: area[1], usd: 0, ajustes, en_dolares: 0, monto: `S/ ${area[1].toFixed(2)}` },
      seReparte,
    })
  assert.equal(lista(2, 70, [0, 0]), 'aparte')
  assert.equal(lista(1, 100, [1, 100]), 'ya en el costo')
  // Falta por entrar lo de Logística: solo se dice cuánto ya está.
  assert.equal(lista(2, 800, [1, 300]), 'S/ 300.00 ya en el costo')
  // No falta nada: el proveedor devolvió o descontó, o la boleta trae un IGV que no se recupera.
  assert.equal(lista(1, 1000, [1, 900]), 'ya en el costo: S/ 900.00 con lo devuelto o descontado')
  assert.equal(lista(1, 200, [1, 218]), 'ya en el costo: S/ 218.00 con el IGV que no se recupera')
  // Un céntimo de redondeo entre las dos cuentas no es una devolución ni un IGV.
  assert.equal(lista(1, 25.42, [1, 25.41], false, 0), 'ya en el costo')
  assert.equal(lista(1, 14.99, [1, 15], false, 0), 'ya en el costo')
  assert.equal(lista(1, 400, [1, 0]), 'devuelta al proveedor: no suma')
  assert.equal(lista(2, 400, [2, 0]), 'devueltas al proveedor: no suman')
  assert.equal(lista(2, 400, [1, 0]), 'aparte; la que compró un área se devolvió entera')
  assert.equal(lista(1, 150, [1, 150], true), 'se restan en Resultados, no se reparten')
  assert.equal(lista(2, 205, [1, 150], true), 'S/ 150.00 se restan en Resultados, no se reparten')
})

test('devuelta entera en dólares, queda la diferencia de cambio', () => {
  assert.equal(
    dondeVanLasCompras({ compras: 1, importe: { pen: 0, usd: 100 }, area: { compras: 1, pen: 0, usd: 0, ajustes: 1, en_dolares: 1, monto: 'S/ 0.00' } }),
    'devuelta al proveedor: solo queda la diferencia de cambio',
  )
  assert.equal(
    comoSumanLasCompras({ compras: 1, area: { compras: 1, monto: 'S/ 0.00', enCero: true, enDolares: true }, porAprobar: nada }),
    'La que compró un área se devolvió entera: solo queda la diferencia de cambio.',
  )
})

test('las compras que la cuenta no ve se cuentan sin decir proveedor ni número', () => {
  assert.equal(comprasDeOtrasAreas(0, []), null)
  assert.equal(comprasDeOtrasAreas(1, ['Recursos Humanos']), '1 compra la hizo Recursos Humanos')
  assert.equal(comprasDeOtrasAreas(2, ['Recursos Humanos', 'Recursos Humanos']), '2 compras las hizo Recursos Humanos')
  assert.equal(comprasDeOtrasAreas(3, ['Recursos Humanos', 'Contabilidad', 'Contabilidad']), '3 compras las hicieron Contabilidad y Recursos Humanos')
})
