/**
 * Las capturas de «Cómo prestar material de otro código», con la cuenta de prueba de Almacén
 * (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-prestar-material-de-otro-codigo/capturar.mjs horizontal
 *
 * Préstamo entre códigos (PR 379, inventario por familia, entrega 4). Un disco de corte INVENTADO
 * tiene 10 en almacén, 8 separados para PRB_CM_N3_12_26/90. Almacén saca 5 para
 * PRB_CM_N3_12_26/91: la salida ofrece tomar 3 prestados, no deja enviar si no suma lo que falta
 * y pide el motivo. Después, la lista de préstamos y el stock que dice «Le deben». Se para si el
 * material ya está en el banco.
 */
import { abrir, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { DESTINO, DUENO, llenarSalida, MOTIVO_PRESTAMO, prestamoDelMaterial, sembrarMaterial } from '../../scripts/prestamo-de-prueba.mjs'

const formato = formatoPedido()
const MATERIAL = { codigo: 'PRB-DC-00701', descripcion: 'Disco de corte 7" x 1/8" (prueba)' }
MATERIAL.id = sembrarMaterial(MATERIAL)

const sesion = await abrir({ video: import.meta.url, formato, cuenta: 'almacen', tapar: (p) => p.locator('[data-tapar]') })
const { pagina, ir } = sesion
// Ningún monto ni número largo a la vista; los códigos de prueba se ven, son el tema del video.
const tomar = tapando(pagina, sesion.tomar, { patron: String.raw`(?:S\/|US\$)\s?-?\d[\d,]*(?:\.\d+)?|\b\d{7,}\b` })
const campo = (ventana, id) => ventana.locator(`#${id}`).locator('xpath=ancestor::*[.//label][1]')

// 1. Kardex, con «Registrar salida».
await ir('/almacen/kardex')
const registrar = pagina.getByRole('button', { name: 'Registrar salida', exact: true })
await registrar.waitFor()
await tomar('01-kardex', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /^Kardex/ }).first(),
  registrar,
})

// 2. La salida para el otro código: 5, y lo libre son 2.
const v = await llenarSalida(sesion, MATERIAL, 5)
const paso = v.locator('[data-prestamo]')
await paso.waitFor({ timeout: 15000 })
await pagina.evaluate(() => document.activeElement?.blur())
await v.locator('#sal-material').scrollIntoViewIfNeeded()
await tomar('02-salida', {
  material: campo(v, 'sal-material'),
  codigo: campo(v, 'sal-codigo'),
  cantidad: campo(v, 'sal-cantidad'),
})

// 3. Ofrece prestar: propone 3 de lo separado para el dueño.
const de = paso.locator('[data-prestamo-de]').first()
const propuesto = await de.inputValue()
if (propuesto !== '3') throw new Error(`La salida propone «${propuesto}», no 3.`)
await paso.scrollIntoViewIfNeeded()
await tomar('03-prestar', {
  paso,
  explica: paso.locator('p').first(),
  de: de.locator('xpath=ancestor::*[.//label][1]'),
})

// 4. Si no suma lo que falta, no se envía.
await de.fill('2')
await pagina.evaluate(() => document.activeElement?.blur())
const confirmar = v.getByRole('button', { name: 'Confirmar salida' })
const suma = paso.locator('[data-prestamo-suma]')
await suma.filter({ hasText: 'tiene que sumar' }).waitFor({ timeout: 10000 })
if (!(await confirmar.isDisabled())) throw new Error('Con 2, «Confirmar salida» debería estar apagado.')
await tomar('04-no-suma', { de: de.locator('xpath=ancestor::*[.//label][1]'), suma })

// 5. Con 3 y el motivo, se enciende.
await de.fill('3')
await v.locator('#sal-prestamo-motivo').fill(MOTIVO_PRESTAMO)
await pagina.evaluate(() => document.activeElement?.blur())
await confirmar.scrollIntoViewIfNeeded()
if (!(await confirmar.isEnabled())) throw new Error('Con 3 y el motivo, «Confirmar salida» debería encenderse.')
await tomar('05-motivo', { motivo: campo(v, 'sal-prestamo-motivo'), confirmar })

await confirmar.click()
await v.waitFor({ state: 'detached', timeout: 60000 })
const p = prestamoDelMaterial(MATERIAL.id)
if (!(p && p.estado === 'PENDIENTE' && p.cantidad === 3 && p.dueno === DUENO && p.destino === DESTINO)) {
  throw new Error(`En la base, el préstamo no quedó: ${JSON.stringify(p)}`)
}

// 6. «Préstamos entre códigos»: por reponer, con «Anular» solo para Almacén.
await ir('/almacen/prestamos')
const fila = pagina.locator('tr[data-prestamo]', { hasText: MATERIAL.descripcion })
await fila.waitFor()
await tomar('06-prestamos', {
  titulo: pagina.locator('main h1'),
  fila,
  anular: fila.getByRole('button', { name: /^Anular el préstamo/ }),
})

// 7. En el stock, al dueño le dicen lo que le deben.
await ir(`/almacen/stock?q=${encodeURIComponent(MATERIAL.codigo)}`)
const deben = pagina.locator(`tr[data-material="${MATERIAL.codigo}"] [data-le-deben="${DUENO}"]:visible`).first()
await deben.waitFor({ timeout: 30000 })
await tomar('07-le-deben', { fila: pagina.locator(`tr[data-material="${MATERIAL.codigo}"]`).first(), deben })

await cerrar()
console.log(`Capturas de ${formato} listas. Almacén prestó 3 de ${DUENO} a ${DESTINO}.`)
