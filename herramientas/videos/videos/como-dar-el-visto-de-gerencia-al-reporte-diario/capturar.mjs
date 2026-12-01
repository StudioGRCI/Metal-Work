/**
 * Las capturas de «Cómo dar el visto de Gerencia al reporte diario», con la
 * cuenta de prueba de Gerencia de Producción (`gerencia.produccion.local@metalwork.test`)
 * en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-dar-el-visto-de-gerencia-al-reporte-diario/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado y, sobre él, `como-enviar-el-reporte-diario`:
 * parte del reporte de hoy de Maestranza, por validar. Si Gerencia ya dio su
 * visto, se detiene y lo dice.
 *
 * En cámara, Gerencia abre el reporte por validar, lo lee y le da su visto bueno.
 * Falta el de Recursos Humanos: lo da el video siguiente.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia.produccion' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjetaTitulada = (titulo) =>
  pagina.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')

// 1. Reporte diario: arriba, lo que le falta a Gerencia.
await ir('/reportes-diarios')
const falta = pagina.getByRole('link', { name: /^Falta Gerencia \(1\)/ })
if (!(await falta.count())) {
  console.error('No hay reportes a los que le falte Gerencia: corre antes «como-enviar-el-reporte-diario» sobre un banco recién preparado.')
  process.exit(1)
}
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Reporte diario' }), falta })
await falta.click()
await pagina.waitForURL(/validar=|filtro=|ver=|estado=/).catch(() => {})
const fila = pagina.locator('a[href^="/reportes-diarios/"]:not([href$="nuevo"])').first()
await fila.waitFor()
await tomar('02-reporte', { fila })
await fila.click()
await pagina.waitForURL(/reportes-diarios\/[0-9a-f-]{36}/)

// 2. El reporte: lo que cuenta, los trabajos y su gente.
const trabajos = tarjetaTitulada('Trabajos realizados')
await trabajos.waitFor()
await tomar('03-trabajos', { trabajos }, { arriba: trabajos })

// 3. Su visto bueno, de un toque.
const validacion = tarjetaTitulada('Validación')
const visto = pagina.getByRole('button', { name: 'Dar visto bueno' })
await tomar('04-visto', { visto }, { arriba: validacion })
await visto.click()
await pagina.getByText('Visto bueno registrado.').waitFor({ timeout: 30000 })
await pagina.waitForTimeout(600)
await tomar('05-dado', { validacion }, { arriba: validacion })

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia dio su visto: falta el de Recursos Humanos.`)
