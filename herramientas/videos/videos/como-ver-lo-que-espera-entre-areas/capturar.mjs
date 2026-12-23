/**
 * Las capturas de «Cómo ver lo que espera entre áreas», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-lo-que-espera-entre-areas/capturar.mjs horizontal
 *
 * Solo mira: va en cualquier momento, sobre la demostración tal como viene. La demostración deja
 * pendientes de varias áreas (Contabilidad, Logística, Almacén…), con sus días, y es lo que
 * Gerencia lee en «Entre áreas» (entrega 1 del plan de áreas conectadas). Se detiene si Logística
 * no tiene ninguno, porque el video baja a esa área. No hay importes en esta pantalla; se tapan
 * igual por si la demostración cambia.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  tapar: (p) => p.locator('[data-tapar]'),
})
// Solo los importes: los códigos internos sí se leen, porque dicen de qué unidad es cada pendiente.
const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  // 1. Por dónde se entra, y la línea que resume todo.
  await ir('/entre-areas')
  const resumen = principal.locator('[data-resumen-por-responsable]')
  await resumen.waitFor()
  const logistica = principal.locator('[data-area-entre-areas="Logística"]')
  if ((await logistica.count()) === 0) {
    console.error('Logística no tiene pendientes en el banco: corre esta captura sobre un banco recién preparado.')
    process.exit(1)
  }
  const titulo = principal.locator('h1')
  const linea = principal.getByText(/pendientes de \d+ responsables/).first()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Entre áreas/ }), linea: cenido(linea) }, { arriba: titulo })

  // 2. El resumen: cada responsable con cuántos tiene y cuánto espera el más antiguo.
  const irA = (nombre) => resumen.locator('a[data-ir-a]').filter({ has: pagina.locator('[data-nombre]', { hasText: nombre }) }).first()
  await tomar('02-resumen', { resumen, antiguo: irA('Contabilidad') }, { arriba: titulo })

  // 3. Un toque en el resumen baja a la lista de esa área.
  const deLogistica = irA('Logística')
  await tomar('03-elegir', { area: deLogistica }, { arriba: titulo })
  await deLogistica.click()
  await logistica.waitFor()
  await pagina.waitForTimeout(500)
  const cabecera = logistica.locator('h2, h3').first().locator('xpath=ancestor::div[1]/..')
  const fila = logistica.locator('tr[data-entre-areas]').first()
  await tomar('04-area', { area: cabecera, fila }, { arriba: logistica })

  // 4. Cada fila: el documento, el paso que falta y desde cuándo; «Abrir» lleva a donde se hace.
  const celdas = fila.locator('td')
  await tomar('05-fila', { documento: celdas.nth(0), paso: celdas.nth(1), desde: celdas.nth(2), abrir: fila.getByRole('link').last() }, { arriba: logistica })

  // 5. Solo lo detenido: dos días hábiles o más esperando el mismo paso.
  await ir('/entre-areas')
  const detenidos = principal.getByRole('link', { name: /^2 días hábiles o más/ })
  await detenidos.waitFor()
  await detenidos.click()
  await pagina.waitForURL(/ver=detenidos/)
  await principal.locator('[data-resumen-por-responsable]').waitFor()
  await pagina.waitForTimeout(500)
  const filtros = principal.locator('[data-filtros-entre-areas]')
  const activa = principal.getByRole('link', { name: /^2 días hábiles o más/ }).or(principal.locator('[aria-current]', { hasText: /2 días hábiles o más/ })).first()
  await tomar('06-detenidos', { filtros, activa }, { arriba: titulo })

  // 6. El responsable: la lista deja ver solo una área.
  const responsable = principal.getByLabel('Responsable', { exact: true })
  const opcion = (await responsable.locator('option').allInnerTexts()).find((t) => t.startsWith('Logística'))
  await responsable.selectOption({ label: opcion })
  await pagina.waitForURL(/area=/)
  await principal.locator('[data-area-entre-areas="Logística"]').waitFor()
  await pagina.waitForTimeout(500)
  await tomar('07-responsable', { responsable, area: principal.locator('[data-area-entre-areas="Logística"]') }, { arriba: titulo })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas.`)
