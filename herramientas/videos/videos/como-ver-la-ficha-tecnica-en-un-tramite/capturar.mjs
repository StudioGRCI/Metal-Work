/**
 * Las capturas de «Cómo ver la ficha técnica en un trámite», con la cuenta de prueba del
 * Tramitador (`tramitador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-la-ficha-tecnica-en-un-tramite/capturar.mjs horizontal
 *
 * En cualquier momento sobre el banco de la demostración: solo mira. El trámite TR-0002-2026 es de la
 * plataforma de la OT 0004-2026; si esa unidad todavía no tiene ficha, Diseño la adjunta fuera de cámara,
 * con dos PDF inventados y dibujados en `scripts/ficha-tecnica-de-prueba.mjs`.
 *
 * El Tramitador solo consulta: abre su trámite, baja a «Ficha técnica de la unidad», ve las medidas
 * generales y las vistas, y abre el archivo en el visor, encima de la pantalla (PR 427). El número de
 * expediente sale borroso.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { abrirEnElVisor, conFichaTecnica, partesDeLaFicha } from '../../scripts/ficha-tecnica-de-prueba.mjs'

const formato = formatoPedido()
const TRAMITE = 'TR-0002-2026' // de la demostración: la tarjeta de propiedad de la plataforma
const CODIGO = 'PLA_CM_N3_10_26/44'

// Fuera de cámara: Diseño adjunta la ficha de esa unidad, si todavía no la tiene.
await conFichaTecnica(CODIGO, 'plataforma', formato)

const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'tramitador', tapar: (p) => p.locator('[data-tapar]') })
// El número de expediente de la demostración es largo: se lee como un teléfono. Sale borroso.
const tomar = tapando(pagina, tomarEntera, { patron: String.raw`\b\d{4}-\d{6,}\b|\b\d{7,}\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Trámites: el de la unidad.
await ir('/tramites')
const fila = pagina.locator('main').getByRole('link', { name: new RegExp(TRAMITE) }).first()
await fila.waitFor()
await tomar('01-tramites', { entrada: menu.getByRole('link', { name: 'Trámites', exact: true }), fila: cenido(fila.locator('xpath=ancestor::td[1]')) })

// 2. El trámite, como siempre: qué se tramita y sus gestiones.
await fila.click()
await pagina.waitForURL(/\/tramites\/[0-9a-f-]{36}$/)
await pagina.waitForLoadState('networkidle')
const tarjeta = pagina.locator('[data-ficha-de-la-unidad]')
await tarjeta.waitFor()
// La página baja unos píxeles: en su lugar de siempre, la revisión lee el título «TR-0002-2026» sin sus
// guiones y con un 1 delante, diez cifras seguidas, como un teléfono.
await pagina.evaluate(() => window.scrollTo(0, 10))
const renglon = { margenVertical: 0 }
await tomar('02-tramite', {
  ruta: cenido(pagina.getByRole('navigation', { name: 'Ruta de navegación' }), renglon),
  titulo: cenido(pagina.locator('main h1').first().locator('xpath=..'), renglon),
})

// 3. Más abajo, la ficha técnica de la unidad: las dos partes, con sus archivos.
await tomar('03-ficha', { cabecera: cenido(tarjeta.getByRole('heading', { name: 'Ficha técnica de la unidad' }).locator('xpath=../..')), ...partesDeLaFicha(tarjeta) }, { arriba: tarjeta })

// 4. El archivo se abre con un toque, encima de la pantalla: en el visor se acerca, se gira, se baja y se cierra.
const { cerrar: cerrarVisor, ...visor } = await abrirEnElVisor(pagina, tarjeta, 'MEDIDAS')
await tomar('04-visor', { ...visor, cerrar: cerrarVisor })
await cerrarVisor.click()
await tarjeta.waitFor()

await cerrar()
console.log(`Capturas de ${formato} listas. El Tramitador vio la ficha técnica de ${CODIGO} en ${TRAMITE}.`)
