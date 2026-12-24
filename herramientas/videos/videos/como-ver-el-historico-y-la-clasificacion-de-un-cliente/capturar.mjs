/**
 * Las capturas de «Cómo ver el histórico y la clasificación de un cliente», con la cuenta de prueba
 * de Ventas (`ventas.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-el-historico-y-la-clasificacion-de-un-cliente/capturar.mjs horizontal
 *
 * Entrega 8 de Administración, pedidos 37 y 38 (PR 383). Solo mira y baja: sale de la
 * demostración tal como viene y va en cualquier momento. En Clientes mira la clasificación de cada
 * uno, filtra los ocasionales, abre la ficha de un cliente de la demostración con su histórico, lee
 * la regla con que se clasifica y baja el reporte del año en PDF. RUC, DNI, teléfonos, correos,
 * chasis y códigos internos salen borrosos.
 */
import { abrir, cerrar, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'
import { bajar, mostrarPdf, reportePorPeriodo } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLIENTE = 'TRANSPORTES ANDINOS S.A.C.'

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'ventas',
  tapar: (p) => p.locator('[data-tapar], main tbody td:nth-child(3)'),
})
const CONTACTO = String.raw`\(\d{2,3}\)\s?\d{3}-\d{4}|[\w.+-]+@[\w.-]*|\b[\w-]+\.example\b|\b(?=[A-Z0-9]*\d)[A-Z0-9]{17}\b`
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${NUMEROS_LARGOS}|${CONTACTO}` })
const titulo = pagina.locator('main h1')
const fila = pagina.locator('main tbody tr', { hasText: CLIENTE })

// 1. Clientes: cada uno con su clasificación y su última compra.
await ir('/clientes')
await fila.waitFor()
const clase = pagina.locator('main select').first()
await pagina.mouse.move(0, 0)
await tomar('01-lista', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /^Clientes/ }),
  clasificacion: fila.locator('[data-clasificacion]'),
}, { arriba: titulo })

// 2. Filtrar por la clasificación.
await clase.selectOption({ label: 'Ocasionales' })
await pagina.waitForURL((u) => u.searchParams.get('clase') === 'OCASIONAL', { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await fila.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await pagina.mouse.move(0, 0)
await tomar('02-filtro', { clase: clase.locator('xpath=ancestor::*[.//label][1]'), tabla: pagina.locator('main table').first() }, { arriba: titulo })

// 3. Su ficha: el histórico.
const enlace = fila.getByRole('link', { name: CLIENTE }).first()
const destino = await enlace.getAttribute('href')
await pagina.goto(`${BASE}${destino}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
const historico = pagina.locator('[data-historico-cliente]')
await historico.waitFor({ timeout: 90000 })
await pagina.waitForTimeout(1500)
const cifra = (dato) => pagina.locator(`[data-cifra="${dato}"]`)
await pagina.mouse.move(0, 0)
await tomar('03-historico', {
  historico,
  clase: historico.getByText(/^(Ocasional|Frecuente|Sin movimiento)$/).first(),
  fabricacion: cifra('en-fabricacion'),
  entregadas: cifra('entregadas'),
  total: cifra('total'),
  vinculo: cifra('primer-vinculo'),
  ultima: cifra('ultima-compra'),
}, { arriba: titulo })

// 4. La regla con que se clasifica, al pie de la lista.
await ir('/clientes')
const regla = pagina.locator('[data-regla-clasificacion]')
await regla.scrollIntoViewIfNeeded()
const pliegue = regla.locator('details').first()
if ((await pliegue.count()) && !(await pliegue.evaluate((d) => d.open))) await regla.locator('summary').first().click()
await pagina.waitForTimeout(400)
await regla.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('04-regla', { regla })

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
const hoja = await mostrarPdf(pagina, pdf, { ancho: 1300, tapar: /@|\.example$|^\(\d{2,3}\)$|^\d{3}-\d{4}$/ })
console.log(`  renglones del PDF: ${hoja.renglones.join(' | ').slice(0, 1500)}`)
await tomarEntera('06-pdf', { nombre: hoja.nombre, titulo: await hoja.zona('titulo', (t) => /^REPORTE DE|^AÑO \d/.test(t)) }, { arriba: hoja.hoja })
await tomarEntera('07-filas', { filas: await hoja.zona('filas', (t) => /^CLIENTE$|TRANSPORTES ANDINOS|^ÚLTIMA COM-|^10\/12\/2026$|^RUC .*TRANSANDINOS/.test(t)) }, { arriba: hoja.hoja })

await cerrar()
console.log(`Capturas de ${formato} listas. Ventas vio el histórico de ${CLIENTE} y bajó ${pdf.nombre}.`)
