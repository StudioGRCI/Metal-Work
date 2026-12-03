/**
 * Las capturas de «Cómo consultar una orden de trabajo desde Supervisión», con la cuenta de
 * prueba del supervisor de Producción (`sup.prd.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-consultar-una-orden-de-trabajo-desde-supervision/capturar.mjs horizontal
 *
 * El supervisor solo consulta: entra por «Consultas › Órdenes de trabajo», abre la OT de la
 * demostración y recorre sus tres pestañas (Resumen, Expediente y Planos y revisiones). No
 * cambia nada: lo único que puede dejar en la OT es una observación, y aquí no la anota.
 * Lo mismo ven los supervisores de Maestranza y de Acabados.
 *
 * No sale ningún monto: la OT, para Supervisión, no trae importes. Se tapan las medidas de la
 * unidad (con dos decimales, la revisión las lee como montos) y el número de chasis inventado.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OT = '0001-2026' // de la demostración: la tolva del código VPP_CM_N3_10_26/41
const CODIGO = 'VPP_CM_N3_10_26/41'

const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.prd', tapar: (p) => p.locator('[data-tapar]') })
const tomar = tapando(pagina, tomarEntera, { patron: '\\d\\.\\d{2}|\\b[0-9A-Z]{17}\\b' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjetaTitulada = (titulo) =>
  pagina.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')
const pestana = (nombre) => pagina.locator('main ul.pestanas-con-corte a').filter({ hasText: new RegExp(`^${nombre}$`) }).first()

// 1. Consultas › Órdenes de trabajo: la lista, sin «Nueva orden».
await ir('/ordenes')
const enlace = pagina.locator('a[href^="/ordenes/"]').filter({ hasText: new RegExp(`^${OT}$`) }).first()
await enlace.waitFor()
const fila = enlace.locator('xpath=ancestor::tr[1]')
await fila.scrollIntoViewIfNeeded()
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Órdenes de trabajo' }), fila })

// 2. La orden: sus tres pestañas y el avance de la unidad.
const ruta = await enlace.getAttribute('href')
await ir(ruta)
const pestanas = pagina.locator('main ul.pestanas-con-corte').first()
await pestanas.waitFor()
const avance = pagina.getByText('Avance de la unidad', { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]')
await tomar('02-resumen', { pestanas, avance })

// 3. En el resumen: las etapas de la unidad, área por área.
const etapas = tarjetaTitulada('Etapas de la unidad')
await etapas.waitFor()
await tomar('03-etapas', { etapas }, { arriba: etapas })

// 4. Lo único que se puede dejar: una observación, si la orden trae un error.
const anotar = pagina.getByRole('button', { name: 'Anotar observación' }).first()
await anotar.waitFor()
const sinObservaciones = pagina.getByText(/^Sin observaciones\./).first()
await tomar('04-observacion', { anotar, aviso: cenido(sinObservaciones) }, { arriba: anotar })

// 5. Expediente: los hitos de la orden, de la emisión a la salida de planta.
await pestana('Expediente').click()
await pagina.waitForURL(/\/expediente$/, { timeout: 30000 })
const hitos = tarjetaTitulada('Hitos')
await hitos.waitFor()
await tomar('05-expediente', { pestana: pestana('Expediente'), hitos })

// 6. Planos y revisiones: los planos van por el código interno de la unidad.
await pestana('Planos y revisiones').click()
await pagina.waitForURL(/\/planos$/, { timeout: 30000 })
const abrirPlanos = pagina.getByRole('link', { name: new RegExp(`Abrir los planos de ${CODIGO.replace('/', '\\/')}`) })
await abrirPlanos.waitFor()
await tomar('06-planos', { pestana: pestana('Planos y revisiones'), abrir: cenido(abrirPlanos) })

await cerrar()
console.log(`Capturas de ${formato} listas. El supervisor consultó la OT ${OT} en sus tres pestañas, sin cambiar nada.`)
