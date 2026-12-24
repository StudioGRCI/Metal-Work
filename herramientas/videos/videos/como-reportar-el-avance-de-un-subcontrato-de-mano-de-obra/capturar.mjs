/**
 * Las capturas de «Cómo reportar el avance de un subcontrato de mano de obra», con la cuenta de
 * prueba del supervisor de Producción (`sup.prd.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-reportar-el-avance-de-un-subcontrato-de-mano-de-obra/capturar.mjs horizontal
 *
 * Es el segundo de los cinco videos del subcontrato de mano de obra: va después de
 * `como-registrar-un-subcontrato-de-mano-de-obra`, sobre el mismo banco, y sin que el supervisor
 * haya subido antes el reporte de hoy de ese código. El subcontrato del soldador que registró
 * Recursos Humanos va vigente, sin fechas reales ni avance.
 *
 * En cámara, el supervisor lo encuentra en «Subcontratos» de su área, marca el día en que el
 * soldador empezó y reporta su avance desde el reporte diario. Fechas y textos son inventados.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const SOLDADOR = 'LUIS ROJAS PRUEBA' // el que dio de alta Recursos Humanos en el video anterior
const INICIO = '2026-12-03'
const ASUNTO = 'Soldadura de la plataforma'
const DESCRIPCION = 'El soldador armó la estructura y avanzó con los travesaños.'
const AVANCE = '40'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.prd' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const subcontrato = () => pagina.locator('main li').filter({ hasText: SOLDADOR }).first()

// 1. Subcontratos: los de su área, por código interno. El del soldador ya está.
await ir('/subcontratos/area')
await subcontrato().waitFor()
const NUMERO = (await subcontrato().innerText()).match(/SC-\d{4}-\d{4}/)?.[0]
if (!NUMERO || !(await subcontrato().getByText('Real: sin marcar').count())) {
  console.error('El subcontrato del soldador no está, o ya tiene fechas reales: corre antes la captura de Recursos Humanos, sobre un banco recién preparado.')
  process.exit(1)
}
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Subcontratos' }), subcontrato: subcontrato() })
await tomar('02-plazo', { plazo: cenido(subcontrato().getByText(/Día \d+ de \d+/)), avance: cenido(subcontrato().getByText('Todavía nadie reportó su avance.')) }, { arriba: subcontrato() })

// 2. Cuando el soldador empieza, el supervisor marca el inicio real.
const marcar = subcontrato().getByRole('button', { name: /^Marcar inicio real/ })
await tomar('03-marcar', { marcar }, { arriba: subcontrato() })
await marcar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await ventana.locator('input[name=inicio_real]').fill(INICIO)
const guardar = ventana.getByRole('button', { name: 'Guardar', exact: true })
await ventana.locator('h2').first().click()
await tomar('04-inicio', { titulo: cenido(ventana.locator('h2').first()), empezo: campo(ventana.locator('input[name=inicio_real]')), guardar })
await guardar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
const real = subcontrato().getByText('Real: 03/12/2026').first()
await real.waitFor({ timeout: 30000 })
await tomar('05-marcado', { real: cenido(real) }, { arriba: subcontrato() })

// 3. Su avance, desde el reporte diario: ya viene con el código y el subcontrato elegidos.
const reportar = subcontrato().getByRole('link', { name: /^Reportar avance/ })
await tomar('06-reportar', { reportar }, { arriba: subcontrato() })
await reportar.click()
await pagina.waitForURL(/reportes-diarios\/nuevo/)
await pagina.fill('#rd-asunto', ASUNTO)
await pagina.fill('#rd-descripcion', DESCRIPCION)
const sobre = pagina.locator('#rd-sobre-codigo-1-trabajo-1')
await sobre.filter({ hasText: NUMERO }).waitFor({ timeout: 30000 })
await pagina.fill('#rd-avance-codigo-1-trabajo-1', AVANCE)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('07-avance', { sobre: campo(sobre), avance: campo(pagina.locator('#rd-avance-codigo-1-trabajo-1')) }, { arriba: sobre })
await pagina.fill('#rd-plan-siguiente', 'Seguir con lo que falta del mismo trabajo.')
await pagina.locator('#rd-plan-siguiente').blur()
const subir = pagina.getByRole('button', { name: 'Subir reporte' })
await subir.scrollIntoViewIfNeeded()
await tomar('08-subir', { subir })
await subir.click()
await pagina.getByText(/Reporte subido/).first().waitFor({ timeout: 30000 })

// 4. De vuelta en Subcontratos: el avance ya está, y Recursos Humanos lo ve en el suyo.
await ir('/subcontratos/area')
const subido = subcontrato().getByText(`${AVANCE} %`, { exact: true }).first()
await subido.waitFor({ timeout: 30000 })
await tomar('09-avance-subido', { subido: cenido(subido), subcontrato: subcontrato() }, { arriba: subcontrato() })

await cerrar()
console.log(`Capturas de ${formato} listas. ${NUMERO}: inicio real marcado el ${INICIO} y ${AVANCE} % de avance reportado.`)
