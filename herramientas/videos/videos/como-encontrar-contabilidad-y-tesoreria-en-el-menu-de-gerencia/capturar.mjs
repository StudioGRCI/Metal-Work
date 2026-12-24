/**
 * Las capturas de «Cómo encontrar Contabilidad y Tesorería en el menú de Gerencia», con la
 * cuenta de prueba de Gerencia (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-encontrar-contabilidad-y-tesoreria-en-el-menu-de-gerencia/capturar.mjs horizontal
 *
 * Gerencia solo consulta: en su menú, donde estaba «Finanzas», ahora hay dos grupos. Abre
 * «Contabilidad», entra a una de sus pantallas, y lo mismo con «Tesorería». No cambia nada. Desde el
 * PR 413 Contabilidad trae también «Pago de tributos», lo único de ese grupo que Gerencia aprueba.
 *
 * El video es del menú: los importes de las pantallas de Gerencia se tapan todos, y no se
 * declara ningún monto inventado.
 */
import { abrir, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const DE_CONTABILIDAD = 'Tipo de cambio'
const DE_TESORERIA = 'Caja diaria'

const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia', tapar: (p) => p.locator('[data-tapar]') })
const tomar = tapando(pagina, tomarEntera)
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const grupo = (nombre) => menu.locator(`[data-grupo="${nombre}"]`)
const cabecera = (nombre) => grupo(nombre).getByRole('button', { name: nombre })
const abierto = async (nombre) => (await cabecera(nombre).getAttribute('aria-expanded')) === 'true'
const abrirGrupo = async (nombre) => {
  if (!(await abierto(nombre))) await cabecera(nombre).click()
  await grupo(nombre).locator('ul a').first().waitFor()
  await grupo(nombre).scrollIntoViewIfNeeded()
  await pagina.mouse.move(0, 0) // sin el renglón gris que queda bajo el cursor
}
const cerrarGrupo = async (nombre) => {
  if (await abierto(nombre)) await cabecera(nombre).click()
}

// La pantalla llegó entera: su título y sus cifras ya están, y no van a cambiar bajo lo que se tapa.
const llego = async (titulo) => {
  await pagina.locator('main h1', { hasText: titulo }).first().waitFor({ timeout: 30000 })
  await pagina.locator('main table').first().waitFor({ timeout: 30000 })
  await pagina.waitForLoadState('networkidle')
  await pagina.waitForTimeout(1200)
}

// 1. El menú de Gerencia: dos grupos donde estaba «Finanzas».
await ir('/')
await cabecera('Contabilidad').waitFor()
if ((await menu.locator('[data-grupo="Finanzas"]').count()) > 0) {
  console.error('El menú de Gerencia todavía trae «Finanzas»: el banco no tiene el cambio.')
  process.exit(1)
}
await cerrarGrupo('Contabilidad')
await cerrarGrupo('Tesorería')
await tomar('01-menu', { contabilidad: grupo('Contabilidad'), tesoreria: grupo('Tesorería') })

// 2. Contabilidad, abierta: sus seis pantallas; los tributos, además, los aprueba Gerencia.
await abrirGrupo('Contabilidad')
const deContabilidad = (await grupo('Contabilidad').locator('ul a').allInnerTexts()).map((t) => t.replace(/\s+\d+$/, '').trim())
const DICE = ['Adquisiciones', 'Facturación', 'Pago de tributos', 'Tipo de cambio', 'Gastos del mes', 'Gasto operativo'] // lo que lista la voz
if (deContabilidad.join('|') !== DICE.join('|')) throw new Error(`El grupo Contabilidad trae otras pantallas: ${deContabilidad.join(', ')}. Corregir el guion.`)
await tomar('02-contabilidad', { grupo: grupo('Contabilidad'), tributos: grupo('Contabilidad').getByRole('link', { name: 'Pago de tributos' }) })

// 3. Una de ellas, en consulta.
await grupo('Contabilidad').getByRole('link', { name: DE_CONTABILIDAD, exact: true }).click()
await pagina.waitForURL((u) => u.pathname !== '/', { timeout: 30000 })
await llego(DE_CONTABILIDAD)
await abrirGrupo('Contabilidad')
await tomar('03-de-contabilidad', { entrada: grupo('Contabilidad').getByRole('link', { name: DE_CONTABILIDAD, exact: true }), titulo: pagina.locator('main h1').first() })

// 4. Tesorería, abierta: sus cinco pantallas.
await cerrarGrupo('Contabilidad')
await abrirGrupo('Tesorería')
await tomar('04-tesoreria', { grupo: grupo('Tesorería') })

// 5. Una de ellas, en consulta.
const antes = pagina.url()
await grupo('Tesorería').getByRole('link', { name: DE_TESORERIA, exact: true }).click()
await pagina.waitForURL((u) => u.toString() !== antes, { timeout: 30000 })
await llego(DE_TESORERIA)
await abrirGrupo('Tesorería')
await tomar('05-de-tesoreria', { entrada: grupo('Tesorería').getByRole('link', { name: DE_TESORERIA, exact: true }), titulo: pagina.locator('main h1').first() })

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia abrió «${DE_CONTABILIDAD}» en Contabilidad y «${DE_TESORERIA}» en Tesorería, sin cambiar nada.`)
