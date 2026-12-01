/**
 * Las capturas de «Cómo aprobar un trabajo sin orden», con la cuenta de prueba
 * de Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-aprobar-un-trabajo-sin-orden/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: el trabajo sin orden F5W-731 de la
 * demostración. Fuera de cámara, el supervisor de producción sube el reporte
 * del día (`sup.prd.local@metalwork.test`); en cámara, Administración lo abre y
 * lo aprueba. Los textos son inventados.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PLACA = 'F5W-731' // de los datos de demostración del banco: la tolva de AGROINDUSTRIAS LA JOYA
const DESCRIPCION = 'Se pintó la compuerta y se engrasaron las bisagras nuevas.'

// Fuera de cámara: el supervisor sube el reporte del día de este trabajo.
{
  const sup = await entrar('sup.prd')
  await sup.ir('/avance/trabajos')
  await sup.pagina.locator(`a[href^="/avance/trabajos/"]:not([href$="nueva"])`).filter({ hasText: PLACA }).first().click()
  await sup.pagina.waitForURL(/avance\/trabajos\/[0-9a-f-]{36}/)
  await sup.pagina.getByRole('button', { name: 'Reportar', exact: true }).click()
  const ventana = sup.pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.locator('#rf-descripcion').fill(DESCRIPCION)
  await ventana.locator('#rf-avance').fill('95')
  await ventana.getByRole('button', { name: 'Registrar' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  await sup.pagina.getByText(DESCRIPCION).first().waitFor({ timeout: 30000 })
  await cerrar()
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'administracion' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Trabajos sin orden: el que tiene reportes por aprobar va primero.
await ir('/avance/trabajos')
const tarjeta = pagina.locator(`a[href^="/avance/trabajos/"]:not([href$="nueva"])`).filter({ hasText: PLACA }).first()
await tarjeta.waitFor()
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Trabajos sin orden' }), tarjeta })
await tarjeta.click()
await pagina.waitForURL(/avance\/trabajos\/[0-9a-f-]{36}/)

// 2. El reporte nuevo: qué se hizo, en cuánto va y quién lo subió.
const reporte = pagina.locator(`xpath=//main//*[contains(normalize-space(text()), "${DESCRIPCION}")]/ancestor::*[.//button[normalize-space()="Aprobar"]][1]`)
await reporte.waitFor()
await tomar('02-reporte', { reporte }, { arriba: reporte })

// 3. Aprobar, o pedir que lo corrijan con su motivo.
const aprobar = reporte.getByRole('button', { name: 'Aprobar' })
const observar = reporte.getByRole('button', { name: 'Observar' })
await tomar('03-aprobar', { aprobar, observar }, { arriba: reporte })
await aprobar.click()
const aprobado = pagina.getByText(/^Aprobado por Administración/)
await aprobado.waitFor({ timeout: 30000 })
await tomar('04-aprobado', { aprobado: cenido(aprobado) }, { arriba: aprobado })

await cerrar()
console.log(`Capturas de ${formato} listas. Trabajo ${PLACA}: el reporte del día quedó aprobado por Administración.`)
