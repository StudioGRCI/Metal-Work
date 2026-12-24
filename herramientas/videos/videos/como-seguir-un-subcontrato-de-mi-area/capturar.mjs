/**
 * Las capturas de «Cómo seguir un subcontrato de mi área», con la cuenta de
 * prueba del supervisor de Maestranza (`sup.mtz.local@metalwork.test`) en el
 * banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-seguir-un-subcontrato-de-mi-area/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado y sin que el supervisor haya subido antes el
 * reporte de hoy del código (no corre después de `como-enviar-el-reporte-diario`:
 * ese reporte ya existiría). El subcontrato SC-0005-2026 de la demostración
 * va vigente, sin fechas reales ni avance.
 *
 * En cámara, el supervisor mira el plazo del subcontrato, marca su inicio real
 * y reporta su avance. El subcontratista no va en el personal. Fechas y textos
 * son inventados.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = 'SC-0005-2026' // de los datos de demostración del banco: el subcontrato del furgón de la OT 0003-2026
const INICIO = '2026-11-30'
const ASUNTO = 'Instalación eléctrica del furgón'
const DESCRIPCION = 'El subcontratista empezó con el cableado de la cabina y las luces.'
const AVANCE = '20'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const subcontrato = () => pagina.locator('main li').filter({ hasText: NUMERO }).first()

// 1. Subcontratos: los de su área, con su plazo.
await ir('/subcontratos/area')
await subcontrato().waitFor()
if (!(await subcontrato().getByText('Real: sin marcar').count())) {
  console.error(`${NUMERO} ya tiene fechas reales: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Subcontratos' }), subcontrato: subcontrato() })
await tomar('02-plazo', { plazo: cenido(subcontrato().getByText(/Día \d+ de \d+/)), avance: cenido(subcontrato().getByText('Todavía nadie reportó su avance.')) }, { arriba: subcontrato() })

// 2. Cuando el subcontratista empieza, el supervisor marca el inicio real.
await subcontrato().getByRole('button', { name: /^Marcar inicio real/ }).click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await ventana.locator('input[name=inicio_real]').fill(INICIO)
const guardar = ventana.getByRole('button', { name: 'Guardar', exact: true })
await ventana.locator('h2').first().click()
await tomar('03-inicio', { titulo: cenido(ventana.locator('h2').first()), empezo: campo(ventana.locator('input[name=inicio_real]')), guardar })
await guardar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
const real = subcontrato().getByText('Real: 30/11/2026').first()
await real.waitFor({ timeout: 30000 })
await tomar('04-marcado', { real: cenido(real) }, { arriba: subcontrato() })

// 3. Su avance, desde el reporte diario: ya viene con el código y el subcontrato elegidos.
const reportar = subcontrato().getByRole('link', { name: /^Reportar avance/ })
await tomar('05-reportar', { reportar }, { arriba: subcontrato() })
await reportar.click()
await pagina.waitForURL(/reportes-diarios\/nuevo/)
await pagina.fill('#rd-asunto', ASUNTO)
await pagina.fill('#rd-descripcion', DESCRIPCION)
const sobre = pagina.locator('#rd-sobre-codigo-1-trabajo-1')
await sobre.filter({ hasText: NUMERO }).waitFor({ timeout: 30000 })
await pagina.fill('#rd-avance-codigo-1-trabajo-1', AVANCE)
await tomar('06-avance', { sobre: campo(sobre), avance: campo(pagina.locator('#rd-avance-codigo-1-trabajo-1')) }, { arriba: sobre })
await pagina.fill('#rd-plan-siguiente', 'Seguir con lo que falta del mismo trabajo.')
await pagina.locator('#rd-plan-siguiente').blur()
const subir = pagina.getByRole('button', { name: 'Subir reporte' })
await subir.click()
await pagina.getByText(/Reporte subido/).first().waitFor({ timeout: 30000 })

// 4. De vuelta en Subcontratos: el avance ya está.
await ir('/subcontratos/area')
const subido = subcontrato().getByText(`${AVANCE} %`, { exact: true }).first()
await subido.waitFor({ timeout: 30000 })
await tomar('07-avance-subido', { subido: cenido(subido) }, { arriba: subcontrato() })

await cerrar()
console.log(`Capturas de ${formato} listas. ${NUMERO}: inicio real marcado el ${INICIO} y ${AVANCE} % de avance reportado.`)
