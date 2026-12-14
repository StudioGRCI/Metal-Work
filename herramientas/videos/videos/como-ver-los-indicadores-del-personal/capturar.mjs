/**
 * Las capturas de «Cómo ver los indicadores del personal», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-los-indicadores-del-personal/capturar.mjs horizontal
 *
 * Entrega 7 de Administración, pedido 34 (PR 382). Solo mira y baja: sale de la demostración tal
 * como viene (sus tardanzas y permisos del mes) y va en cualquier momento. Mira las cifras del mes,
 * la tabla por área, filtra Maestranza y baja el reporte del año en PDF, que se muestra en un visor.
 */
import { abrir, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { bajar, mostrarPdf, reportePorPeriodo } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera)
const titulo = pagina.locator('main h1')

// 1. Consultas › Indicadores del personal.
await ir('/rrhh/indicadores')
const cifras = pagina.locator('[data-cifras-indicadores]')
await cifras.waitFor()
const entrada = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Indicadores del personal/ })
await entrada.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('01-entrada', { entrada, titulo }, { arriba: titulo })

// 2. Las cifras del mes y el periodo.
const periodo = pagina.locator('main select').first().locator('xpath=ancestor::*[.//label or .//p][1]')
await tomar('02-cifras', {
  periodo,
  tardanzas: cifras.locator(':scope > *').nth(0),
  permisos: cifras.locator(':scope > *').nth(1),
  faltas: cifras.locator(':scope > *').nth(2),
}, { arriba: titulo })

// 3. Por área.
const porArea = pagina.locator('[data-por-area]')
await porArea.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('03-por-area', { porArea, maestranza: porArea.locator('[data-area="Maestranza"]') })

// 4. Tocar un área deja solo a su gente.
await porArea.locator('[data-area="Maestranza"]').getByRole('link').first().click()
await pagina.waitForURL((u) => u.searchParams.get('area') === 'Maestranza', { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const personas = pagina.locator('[data-persona]')
await personas.first().waitFor()
const porPersona = personas.first().locator('xpath=ancestor::table[1]')
await porPersona.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('04-maestranza', { porPersona, primera: personas.first() })

// 5. El reporte del año, en PDF.
const reporte = reportePorPeriodo(pagina)
await reporte.caja.scrollIntoViewIfNeeded()
await reporte.abrir()
await reporte.periodo.selectOption('anio')
await reporte.caja.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('05-reporte', { titulo: reporte.titulo, periodo: reporte.periodo, pdf: reporte.pdf, excel: reporte.excel })
const pdf = await bajar(pagina, reporte.pdf)
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, pdf, { ancho: 1300 })
console.log(`  renglones del PDF: ${hoja.renglones.join(' | ').slice(0, 1200)}`)
await tomarEntera('06-pdf', {
  nombre: hoja.nombre,
  titulo: await hoja.zona('titulo', (t) => /^INDICADORES|^AÑO \d/i.test(t)),
}, { arriba: hoja.hoja })
await tomarEntera('07-filas', { filas: await hoja.zona('filas', (t) => /^TARDANZAS|^PERSONA$|^Maestranza|VARGAS LEÓN|NÚÑEZ PAREDES/.test(t)) }, { arriba: hoja.hoja })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración vio los indicadores del personal y bajó ${pdf.nombre}.`)
