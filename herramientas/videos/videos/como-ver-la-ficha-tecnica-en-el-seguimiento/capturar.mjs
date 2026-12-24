/**
 * Las capturas de «Cómo ver la ficha técnica en el seguimiento por código», con la cuenta de
 * prueba de la Gerencia de Producción (`gerencia.produccion.local@metalwork.test`) en el banco
 * local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-la-ficha-tecnica-en-el-seguimiento/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado, o detrás de `como-ver-la-ficha-tecnica-en-planos-y-etapas`, que
 * usa la misma unidad (la tolva de la OT 0001-2026). Fuera de cámara, Diseño le adjunta la ficha con
 * dos PDF inventados y dibujados en `scripts/ficha-tecnica-de-prueba.mjs`. No va detrás de
 * `como-adjuntar-la-ficha-tecnica-de-una-unidad`: sus hojas no llevan dibujo, y se detiene.
 *
 * La Gerencia de Producción solo consulta: abre el código en «Seguimiento por código», toca la
 * sección «Ficha técnica», al final de la fila, ve las medidas generales y las vistas, y abre el
 * archivo en el visor, encima de la pantalla (PR 427).
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { abrirEnElVisor, conFichaTecnica, partesDeLaFicha } from '../../scripts/ficha-tecnica-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'VPP_CM_N3_10_26/41' // de la demostración: la tolva de la OT 0001-2026

// Fuera de cámara: Diseño adjunta la ficha de esa unidad, si todavía no la tiene.
await conFichaTecnica(CODIGO, 'tolva', formato)

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia.produccion' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Seguimiento: la lista de códigos, y el de la unidad.
await ir('/seguimiento')
const enLista = pagina.locator('main').getByRole('link', { name: new RegExp(CODIGO.replace('/', '\\/')) }).first()
await enLista.waitFor()
await tomar('01-seguimiento', { entrada: menu.getByRole('link', { name: /Seguimiento/ }).first(), codigo: cenido(enLista.getByText(CODIGO, { exact: true }).locator('xpath=..')) })

// 2. El código: se abre en «Etapas», y al final de la fila está «Ficha técnica».
await ir(`/seguimiento/codigo?codigo=${encodeURIComponent(CODIGO)}`)
const secciones = pagina.locator('nav[aria-label^="Secciones del código"]')
const seccion = secciones.getByRole('link', { name: 'Ficha técnica', exact: true })
await seccion.waitFor()
await tomar('02-secciones', { primera: secciones.getByRole('link', { name: 'Etapas', exact: true }), seccion })

// 3. La ficha: las dos partes, con sus archivos.
await seccion.click()
await pagina.waitForURL((u) => u.searchParams.get('vista') === 'ficha', { timeout: 30000 })
const tarjeta = pagina.locator('[data-ficha-de-la-unidad]')
await tarjeta.waitFor({ timeout: 30000 })
await tomar('03-ficha', { cabecera: cenido(tarjeta.getByRole('heading', { name: 'Ficha técnica de la unidad' }).locator('xpath=../..')), ...partesDeLaFicha(tarjeta) })

// 4. El archivo se abre con un toque, encima de la pantalla: en el visor se acerca, se gira, se baja y se cierra.
const { cerrar: cerrarVisor, ...visor } = await abrirEnElVisor(pagina, tarjeta, 'MEDIDAS')
await tomar('04-visor', { ...visor, cerrar: cerrarVisor })
await cerrarVisor.click()
await tarjeta.waitFor()

await cerrar()
console.log(`Capturas de ${formato} listas. La Gerencia de Producción vio la ficha técnica de ${CODIGO}.`)
