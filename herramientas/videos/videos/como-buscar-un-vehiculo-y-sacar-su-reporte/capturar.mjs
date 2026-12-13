/**
 * Las capturas de «Cómo buscar un vehículo y sacar su reporte», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-buscar-un-vehiculo-y-sacar-su-reporte/capturar.mjs horizontal
 *
 * Entrega 8 de Administración, pedido 35 (PR 383). Solo mira y baja: sale de la demostración tal
 * como viene y va en cualquier momento. En el historial de Vehículos busca por el RUC de un cliente
 * de la demostración, filtra por el motivo y el mes de ingreso, y baja el reporte del año en PDF,
 * que se muestra en un visor. RUC, chasis y códigos internos salen borrosos, también en el buscador.
 */
import { abrir, cerrar, enLaBaseDelBanco, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'
import { bajar, mostrarPdf, reportePorPeriodo } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const CLIENTE = 'TRANSPORTES ANDINOS S.A.C.'
const ruc = enLaBaseDelBanco(`select numero_documento from clientes where razon_social = '${CLIENTE}'`)
if (!ruc) throw new Error(`${CLIENTE} no está en la demostración.`)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar], main input[type="search"], main input[aria-label="Buscar"]'),
})
const CHASIS = String.raw`\b(?=[A-Z0-9]*\d)[A-Z0-9]{17}\b`
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${NUMEROS_LARGOS}|${CHASIS}` })
const titulo = pagina.locator('main h1')
const filas = pagina.locator('main tbody tr').filter({ has: pagina.locator('a[href^="/vehiculos/"]') })

// 1. Consultas › Vehículos › Historial.
await ir('/vehiculos?vista=historial')
await filas.first().waitFor()
const entrada = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /^Vehículos/ })
await entrada.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('01-entrada', { entrada, historial: pagina.locator('main').getByRole('link', { name: /^Historial/ }) }, { arriba: titulo })

// 2. Por el RUC del cliente.
const buscar = pagina.getByLabel('Buscar')
await buscar.fill(ruc)
await pagina.waitForURL((u) => u.searchParams.get('q') === ruc, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await pagina.evaluate(() => document.activeElement?.blur())
await pagina.mouse.move(0, 0)
await tomar('02-por-ruc', { buscar, filas: filas.first().locator('xpath=ancestor::table[1]') }, { arriba: titulo })

// 3. Por el motivo y la fecha de ingreso: el mes de noviembre.
await pagina.locator('[data-filtro-periodo]').selectOption('mes')
await pagina.waitForURL((u) => u.searchParams.get('periodo') === 'mes', { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await pagina.locator('[data-filtro-dia]').fill('2026-11-14')
await pagina.waitForURL((u) => u.searchParams.get('dia') === '2026-11-14', { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const motivo = pagina.locator('main select').filter({ has: pagina.locator('option', { hasText: 'Todos los motivos' }) })
await motivo.selectOption({ label: 'Fabricación' })
await pagina.waitForURL((u) => u.searchParams.get('motivo') !== null, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await filas.first().waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await pagina.mouse.move(0, 0)
const fechaDeIngreso = pagina.locator('[data-filtro-periodo]').locator('xpath=ancestor::*[.//label][1]')
await tomar('03-filtros', {
  fecha: fechaDeIngreso,
  motivo: motivo.locator('xpath=ancestor::*[.//label][1]'),
  periodo: pagina.locator('[data-periodo-del-filtro]'),
  fila: filas.first(),
}, { arriba: titulo })
console.log(`  con los filtros quedan ${await filas.count()} vehículos`)

// 4. El reporte, con la misma búsqueda.
const reporte = reportePorPeriodo(pagina)
await reporte.caja.scrollIntoViewIfNeeded()
await reporte.abrir()
await reporte.periodo.selectOption('anio')
await reporte.caja.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('04-reporte', { titulo: reporte.titulo, periodo: reporte.periodo, pdf: reporte.pdf, excel: reporte.excel })
const pdf = await bajar(pagina, reporte.pdf)
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, pdf, { ancho: 1300, tapar: new RegExp(`^(?:${CHASIS}|[A-Z]{2,4}_(CM|SR)_.*)$`) })
console.log(`  renglones del PDF: ${hoja.renglones.join(' | ').slice(0, 1200)}`)
await tomarEntera('05-pdf', {
  nombre: hoja.nombre,
  titulo: await hoja.zona('titulo', (t) => /^REPORTE DE|^AÑO \d|^Por la fecha|^los que siguen|^motivo|^búsqueda/.test(t)),
}, { arriba: hoja.hoja })
await tomarEntera('06-filas', { filas: await hoja.zona('filas', (t) => /^INGRESO$|^14\/11\/2026|TRANSPORTES ANDINOS|^VOLVO FMX|^SALIDA$|^FOTOS$/.test(t)) }, { arriba: hoja.hoja })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración buscó los vehículos de ${CLIENTE} y bajó ${pdf.nombre}.`)
