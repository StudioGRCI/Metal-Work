/**
 * Las capturas de «Cómo buscar una OC y sacar su reporte», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-buscar-una-oc-y-sacar-su-reporte/capturar.mjs horizontal
 *
 * Entrega 3 de Administración, pedidos 26 a 29 (PR 376). Solo mira y baja: sale de la demostración
 * tal como viene y va en cualquier momento. En «OC de planta» busca las órdenes de un proveedor,
 * filtra las de crédito, abre «Precio frente a las compras de antes» y los documentos de una OC, y
 * baja el reporte del año en PDF (en un visor, `scripts/visor-pdf.mjs`). Los importes, el RUC y los
 * números largos salen borrosos; los porcentajes de la variación de precio se ven.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { bajar, mostrarPdf, reportePorPeriodo } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const PROVEEDOR = 'ACEROS' // ACEROS DEL PACÍFICO S.A.C., de la demostración

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  // La vista previa de la OC trae el RUC, la dirección y la cuenta del proveedor: sale borrosa entera.
  tapar: (p) => p.locator('[data-tapar], main canvas').or(p.locator('main :not(:has(*))').filter({ hasText: /RUC\s*\d|\b\d{11}\b/ })),
})
const tomar = tapando(pagina, tomarEntera)
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const titulo = pagina.locator('main h1')

// 1. Compras de planta › OC de planta.
const grupo = menu.getByRole('button', { name: /Compras de planta/ })
if ((await grupo.count()) && (await grupo.getAttribute('aria-expanded')) === 'false') await grupo.click()
await ir('/compras/ordenes?de=planta')
const buscador = pagina.locator('[data-buscador-oc]')
await buscador.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /OC de planta/ }), pastillas: pagina.getByRole('link', { name: /^De planta/ }) }, { arriba: titulo })

// 2. Buscar por proveedor.
const caja = buscador.getByRole('searchbox').first()
await caja.fill(PROVEEDOR)
await caja.press('Enter')
await pagina.waitForURL((u) => (u.searchParams.get('q') ?? '').toUpperCase() === PROVEEDOR, { timeout: 15000 })
await pagina.waitForLoadState('networkidle')
const resultado = pagina.locator('[data-busqueda-oc]')
await resultado.waitFor()
await tomar('02-busqueda', { caja, resultado: cenido(resultado) }, { arriba: titulo })

// 3. Crédito o contado, y las fechas.
await tomar('03-filtros', { pago: pagina.getByRole('link', { name: 'A crédito' }), fechas: pagina.locator('[data-fechas-oc]') }, { arriba: titulo })

// 4. El precio frente a las compras de antes, plegado bajo la fila.
await ir('/compras/ordenes?de=planta')
const pliegue = pagina.locator('[data-precios-de-antes]').filter({ has: pagina.locator('[data-precio-cambio="sube"], [data-precio-cambio="baja"]') }).first()
await pliegue.waitFor({ timeout: 15000 })
const fila = pliegue.locator('xpath=ancestor::tr[1]')
await pliegue.locator('summary').click()
await pliegue.locator('[data-precio-cambio]').first().waitFor()
await pagina.mouse.move(0, 0)
const cambio = pliegue.locator('[data-precio-cambio="sube"], [data-precio-cambio="baja"]').first()
await tomar('04-precio', { orden: cenido(fila.locator('td').first()), cambio }, { arriba: fila })

// 5. Los documentos de la OC en un visor.
const documentos = fila.locator('[data-documentos-oc]')
await tomar('05-documentos', { documentos }, { arriba: fila })
await documentos.click()
await pagina.waitForURL(/\/documentos/)
await pagina.waitForLoadState('networkidle')
await pagina.locator('canvas, iframe, img').first().waitFor({ timeout: 60000 }).catch(() => {})
await pagina.waitForTimeout(1500)
await pagina.mouse.move(0, 0)
await tomar('06-visor', { titulo, lista: pagina.getByText('La orden de compra').first().locator('xpath=..') }, { arriba: titulo })

// 6. El reporte del año, en Excel, PDF o Word.
await ir('/compras/ordenes?de=planta')
const reporte = reportePorPeriodo(pagina)
await reporte.abrir()
await reporte.periodo.selectOption('anio')
await pagina.mouse.move(0, 0)
await tomar('07-reporte', { titulo: reporte.titulo, periodo: reporte.periodo, botones: cenido(reporte.pdf.locator('xpath=..')) }, { arriba: titulo })

const pdf = await bajar(pagina, reporte.pdf)
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, pdf, { ancho: 1300 })
await tomarEntera('08-pdf', { nombre: hoja.nombre, titulo: await hoja.zona('titulo', (t) => /^REPORTE DE|^AÑO \d{4}$/.test(t)) }, { arriba: hoja.hoja })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración buscó las OC de ${PROVEEDOR} y bajó ${pdf.nombre}.`)
