/**
 * Las capturas de «Cómo cambiar de cliente la unidad de una OT» (PR 401), con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cambiar-de-cliente-la-unidad-de-una-ot/capturar.mjs horizontal
 *
 * Detrás de «Cómo crear la OT en el sistema» y «Cómo corregir la ficha de una OT», sobre la misma
 * OT; si no corrieron, Administración la crea fuera de cámara. También fuera de cámara, Ventas sube
 * la cotización INVENTADA 9705-2026 de otro cliente, de la misma carrocería, y Gerencia la aprueba.
 * En cámara, Administración pasa la unidad a esa venta y ve quién se alineó. Se detiene si la OT ya
 * cambió de cliente.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import {
  alBorde, asegurarLaOtDeLaTolva, asegurarLaOtraVenta, cambioDeCliente, llenarElCambioDeCliente, LO_QUE_NO_SE_MUESTRA, VENTANA,
} from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const ot = await asegurarLaOtDeLaTolva(formato)
if (cambioDeCliente(ot.id)) {
  throw new Error(`La OT ${ot.numero} ya cambió de cliente: rehaz el banco con preparar.sh antes de otra corrida.`)
}
await asegurarLaOtraVenta(formato)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { patron: LO_QUE_NO_SE_MUESTRA })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const quieto = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. Órdenes de trabajo: la OT.
await ir('/ordenes')
const fila = pagina.locator('main tr', { hasText: ot.numero }).first()
await fila.waitFor()
await tomar('01-lista', {
  entrada: menu.getByRole('link', { name: /^Órdenes de trabajo/ }),
  fila: cenido(fila.locator('td').first().locator('a').first(), { margenVertical: 2 }),
}, { arriba: pagina.locator('main table').first() })

// 2. En el Resumen, «Cliente y unidad» y su botón.
await fila.getByRole('link', { name: ot.numero }).click()
await pagina.waitForURL(/ordenes\/[0-9a-f-]{36}/)
const cambiar = pagina.locator('[data-cambiar-cliente]')
await cambiar.waitFor({ timeout: 30000 })
const tarjeta = cambiar.locator('xpath=ancestor::details[1]')
await quieto()
await alBorde(tarjeta)
await tomar('02-cliente', {
  titulo: cenido(tarjeta.locator('> summary')),
  cambiar,
})

// 3. La ventana: a qué venta pasa.
await cambiar.click()
const v = pagina.locator(VENTANA)
await v.waitFor()
await llenarElCambioDeCliente(v)
await quieto()
await v.locator('[data-camino-del-cambio]').evaluate((el) => el.scrollIntoView({ block: 'center' }))
const campoDe = (sel) => v.locator(sel).locator('xpath=ancestor::div[contains(@class,"space-y")][1]')
await tomar('03-venta', {
  camino: v.locator('[data-camino="venta"]').locator('xpath=ancestor::label[1]'),
  venta: campoDe('#cambio-venta'),
})

// 4. La fecha, el motivo y la confirmación.
const enviar = v.getByRole('button', { name: 'Cambiar de cliente y avisar' })
await enviar.scrollIntoViewIfNeeded()
await tomar('04-motivo', {
  motivo: campoDe('#cambio-motivo'),
  fecha: campoDe('#cambio-fecha'),
  confirmo: v.locator('label', { has: pagina.locator('input[name="confirmar"]') }),
  enviar,
})

// 5. La OT ya es del cliente nuevo, con su franja.
await enviar.click()
const franja = pagina.locator('[data-franja-cambio-de-cliente="pendiente"]')
await franja.waitFor({ timeout: 60000 })
await v.waitFor({ state: 'detached', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await quieto()
const quien = franja.getByRole('link', { name: 'Ver quién se alineó' })
await tomar('05-cambiada', {
  // Con el margen de siempre, el recuadro corta el número que va arriba, en la ruta de la página.
  numero: cenido(pagina.locator('main h1').first(), { margenVertical: -6 }),
  franja: cenido(franja),
  quien,
}, { arriba: pagina.locator('main').first() })

// 6. Quién se alineó y quién falta.
await quien.click()
await pagina.waitForURL(/avisos\/cambio-de-cliente/)
const frentes = pagina.locator('[data-frentes]')
await frentes.waitFor({ timeout: 30000 })
const quienes = frentes.locator('xpath=ancestor::*[.//h2 or .//h3][1]')
await pagina.waitForLoadState('networkidle')
await quieto()
// La lista entera no cabe: se resalta lo que falta y las primeras áreas.
await tomar('06-quien', {
  aviso: cenido(pagina.locator('[data-aviso-del-cambio]')),
  falta: cenido(quienes.getByText(/^Falta: \d+$/)),
  primera: frentes.locator('[data-frente]').nth(0),
  quinta: frentes.locator('[data-frente]').nth(4),
}, { arriba: pagina.locator('main').first() })

await cerrar()
console.log(`Capturas de ${formato} listas. La unidad de la OT ${ot.numero} pasó de cliente.`)
