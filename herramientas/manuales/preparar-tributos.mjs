// preparar-tributos.mjs : deja en el banco tres órdenes de pago de tributos, para que los manuales de
// Contabilidad, Gerencia y Tesorería muestren sus botones y no una lista vacía.
//
//   BANCO_CLAVE='…' node herramientas/manuales/preparar-tributos.mjs
//
// Una espera a Gerencia, una espera el pago de Tesorería y una quedó rechazada con su motivo. Los montos y
// las declaraciones son inventados. Usa los mismos pasos de los videos de tributos, con la cuenta de cada
// puesto. Se corre antes de los videos de tributos; correrlo otra vez no repite nada.
import { cerrar } from '../videos/scripts/captura.mjs'
import { decidirFueraDeCamara, emitirFueraDeCamara, ordenDeTributo } from '../videos/scripts/tributos-de-prueba.mjs'

const ORDENES = [
  { datos: { tributo: 'IGV', monto: 3450, dias: 5 }, nombre: 'IGV', queda: 'POR_PAGAR' },
  { datos: { tributo: 'ESSALUD', monto: 1280, dias: 8 }, nombre: 'EsSalud', queda: 'POR_APROBAR' },
  { datos: { tributo: 'RENTA_MENSUAL', monto: 940, dias: 9 }, nombre: 'Renta mensual', queda: 'RECHAZADA', motivo: 'El monto no es el de la declaración.' },
]

try {
  for (const { datos, nombre, queda, motivo } of ORDENES) {
    if (ordenDeTributo(datos.tributo, queda)) continue
    const numero = ordenDeTributo(datos.tributo, 'POR_APROBAR') || (await emitirFueraDeCamara('horizontal', datos, nombre))
    if (queda !== 'POR_APROBAR') await decidirFueraDeCamara('horizontal', numero, { motivo: motivo ?? null })
    console.log(`   ${nombre}: ${numero}, ${{ POR_PAGAR: 'en Tesorería', POR_APROBAR: 'espera a Gerencia', RECHAZADA: 'rechazada' }[queda]}`)
  }
  console.log('Listo: hay una orden de tributos en cada paso.')
} finally {
  await cerrar()
}
