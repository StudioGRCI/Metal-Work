/**
 * Las capturas de «Cómo ver la ficha técnica en Planos y etapas», con la cuenta de prueba del
 * supervisor de Acabados (`sup.acb.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-la-ficha-tecnica-en-planos-y-etapas/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado, o detrás de `como-ver-la-ficha-tecnica-en-el-seguimiento`, que usa
 * la misma unidad: la tolva de la OT 0001-2026, que Acabados tiene por arenar y pintar. Fuera de cámara,
 * Diseño le adjunta la ficha con dos PDF inventados y dibujados en `scripts/ficha-tecnica-de-prueba.mjs`.
 * No va detrás de `como-adjuntar-la-ficha-tecnica-de-una-unidad`: sus hojas no llevan dibujo, y se detiene.
 *
 * El supervisor solo consulta: en «Planos y etapas», con el código de la unidad, encuentra la
 * sección «Ficha técnica de la unidad» con las medidas generales y las vistas, y abre las vistas en el
 * visor, encima de la pantalla (PR 427). Lo mismo ven los supervisores de Producción y de Maestranza.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { abrirEnElVisor, conFichaTecnica, partesDeLaFicha } from '../../scripts/ficha-tecnica-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'VPP_CM_N3_10_26/41' // de la demostración: la tolva de la OT 0001-2026

// Fuera de cámara: Diseño adjunta la ficha de esa unidad, si todavía no la tiene.
await conFichaTecnica(CODIGO, 'tolva', formato)

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.acb' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Planos y etapas: los códigos que su área tiene por hacer.
await ir('/planos')
const tarjeta = pagina.locator(`[data-codigo="${CODIGO}"]`)
await tarjeta.waitFor()
const ficha = tarjeta.locator('[data-ficha-de-la-unidad]')
await ficha.waitFor()
await tomar('01-planos', { entrada: menu.getByRole('link', { name: 'Planos y etapas' }), codigo: cenido(tarjeta.getByText(CODIGO, { exact: true }).first().locator('xpath=../..')) }, { arriba: pagina.locator('main h1').first() })

// 2. Con el código, su etapa, como siempre.
const etapa = tarjeta.locator('[data-etapa="Arenado y pintura"]').getByText('Arenado y pintura', { exact: true })
await tomar('02-etapa', { etapa: cenido(etapa.locator('xpath=../..')) }, { arriba: tarjeta })

// 3. Y la ficha técnica de la unidad: las medidas generales y las vistas.
await tomar('03-ficha', { cabecera: cenido(ficha.locator('h3')), ...partesDeLaFicha(ficha) }, { arriba: ficha })

// 4. El archivo se abre con un toque, encima de la pantalla: en el visor se acerca, se gira, se baja y se cierra.
const { cerrar: cerrarVisor, ...visor } = await abrirEnElVisor(pagina, ficha, 'VISTAS')
await tomar('04-visor', { ...visor, cerrar: cerrarVisor })
await cerrarVisor.click()
await ficha.waitFor()

await cerrar()
console.log(`Capturas de ${formato} listas. El supervisor de Acabados vio la ficha técnica de ${CODIGO}.`)
