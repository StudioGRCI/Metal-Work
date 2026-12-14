/**
 * Las capturas de «Cómo sacar el reporte de OT por periodo», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-sacar-el-reporte-de-ot-por-periodo/capturar.mjs horizontal
 *
 * Entrega 2 de Administración, pedido 7 (PR 373). Solo mira y baja: sale de la demostración tal
 * como viene y va en cualquier momento. Filtra las OT «En taller» y baja el reporte del año en
 * PDF, que se muestra en un visor (`scripts/visor-pdf.mjs`). Los importes de venta, los códigos
 * internos y los números largos salen borrosos.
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
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const titulo = pagina.locator('main h1')

// 1. Órdenes de trabajo: los filtros de la lista.
await ir('/ordenes')
const buscar = pagina.getByRole('searchbox', { name: 'Buscar órdenes' })
const estado = pagina.getByRole('combobox', { name: 'Filtrar por estado' })
const prioridad = pagina.getByRole('combobox', { name: 'Filtrar por prioridad' })
const atrasadas = pagina.locator('label', { hasText: 'Solo atrasadas' })
await estado.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Órdenes de trabajo/ }), titulo }, { arriba: titulo })
await tomar('02-filtros', { buscar, estado, prioridad, atrasadas }, { arriba: titulo })

// 2. Solo las que están en el taller.
await estado.selectOption('ABIERTAS')
await pagina.waitForURL((u) => u.searchParams.get('estado') === 'ABIERTAS')
await pagina.waitForLoadState('networkidle')
await pagina.locator('main tbody tr').first().waitFor()
await pagina.mouse.move(0, 0)
await tomar('03-en-taller', { estado, lista: pagina.locator('main table').first() }, { arriba: titulo })

// 3. El reporte del año, con el mismo filtro.
const reporte = reportePorPeriodo(pagina)
await reporte.abrir()
await reporte.periodo.selectOption('anio')
await pagina.mouse.move(0, 0)
await tomar('04-reporte', { titulo: reporte.titulo, periodo: reporte.periodo, elegido: reporte.elegido }, { arriba: titulo })
await tomar('05-bajar', { pdf: reporte.pdf, excel: reporte.excel }, { arriba: titulo })

// 4. El PDF bajado, en un visor.
const pdf = await bajar(pagina, reporte.pdf)
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, pdf, { ancho: 1300, tapar: /^[A-Z]{2,4}_(CM|SR)_/ })
const cabecera = hoja.renglones.find((r) => /^REPORTE DE/.test(r))
await tomarEntera('06-pdf', { nombre: hoja.nombre, titulo: await hoja.zona('titulo', (t) => /^REPORTE DE|^AÑO|En taller|abiertas/i.test(t)) }, { arriba: hoja.hoja })
const tabla = await hoja.zona('tabla', (t) => /^N\.?º|^\d{4}-\d{4}/.test(t))
await tomarEntera('07-filas', { tabla }, { arriba: hoja.hoja })
console.log(`  cabecera del PDF: ${cabecera}`)

await cerrar()
console.log(`Capturas de ${formato} listas. Administración bajó ${pdf.nombre}.`)
