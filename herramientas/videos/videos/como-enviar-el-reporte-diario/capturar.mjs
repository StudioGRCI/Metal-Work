/**
 * Las capturas de «Cómo enviar el reporte diario», con la cuenta de prueba del
 * supervisor de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-enviar-el-reporte-diario/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: el código FUL_CM_N3_10_26/43 de la
 * demostración trae el plano P-01 de Maestranza y reportes de días anteriores.
 * Si el supervisor ya subió el reporte de hoy, se detiene y lo dice.
 *
 * En cámara, el supervisor sube el reporte de hoy: el día, el asunto, el código,
 * el plano en que trabajó con su avance, la persona con sus horas y, desde el
 * PR 346, lo que hará su gente el siguiente día. Después muestra el reporte con
 * «Descargar PDF» y «Para el siguiente día». Los textos son inventados; las
 * personas son las de la demostración.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'FUL_CM_N3_10_26/43' // de los datos de demostración del banco: el código de la OT 0003-2026
const ASUNTO = 'Habilitado de paneles del furgón'
const DESCRIPCION = 'Se cortaron y plegaron los paneles laterales. Falta el marco posterior.'
const AVANCE = '35'
const HORAS = '8'
const PLAN = 'Armar el marco posterior y soldar los paneles al chasis.'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Reporte diario: el botón «Nuevo reporte».
await ir('/reportes-diarios')
const nuevo = pagina.getByRole('link', { name: 'Nuevo reporte' })
// La demostración trae reportes de días anteriores; el de hoy lo sube el video.
const hoy = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Lima' }).format(new Date())
if (await pagina.locator('main').getByText(hoy, { exact: true }).count()) {
  console.error('El supervisor ya subió el reporte de hoy: corre esta captura sobre un banco recién preparado.')
  process.exit(1)
}
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Reporte diario' }), nuevo })
await nuevo.click()
await pagina.waitForURL(/reportes-diarios\/nuevo/)

// 2. El reporte: el día, el asunto y qué pasó.
await pagina.fill('#rd-asunto', ASUNTO)
await pagina.fill('#rd-descripcion', DESCRIPCION)
// Sin el foco en la descripción: el aro azul cambia cómo el OCR de la revisión lee el ícono del menú.
await pagina.locator('h1').first().click()
await tomar('02-cabecera', { dia: campo(pagina.locator('#rd-fecha')), asunto: campo(pagina.locator('#rd-asunto')), descripcion: campo(pagina.locator('#rd-descripcion')) }, { arriba: pagina.locator('#rd-fecha') })

// 3. El código interno: al escribirlo, el sistema trae lo que se puede reportar.
const codigo = pagina.locator('input[placeholder="Escribe parte del código"]').first()
await codigo.fill(CODIGO)
await pagina.keyboard.press('Escape')
await codigo.blur()
const cosas = pagina.getByText(/cosas para reportar en tu área/)
await cosas.waitFor({ timeout: 30000 })
await tomar('03-codigo', { codigo: campo(codigo), cosas: cenido(cosas) }, { arriba: codigo })

// 4. El trabajo: sobre qué plano y en cuánto va.
await pagina.locator('#rd-sobre-codigo-1-trabajo-1').click()
await pagina.locator('#rd-sobre-codigo-1-trabajo-1-lista [role=option]').filter({ hasText: 'Plano P-01' }).click()
await pagina.fill('#rd-avance-codigo-1-trabajo-1', AVANCE)
await tomar('04-trabajo', { sobre: campo(pagina.locator('#rd-sobre-codigo-1-trabajo-1')), avance: campo(pagina.locator('#rd-avance-codigo-1-trabajo-1')) }, { arriba: pagina.locator('#rd-sobre-codigo-1-trabajo-1') })

// 5. La gente: quién trabajó y cuántas horas.
const persona = pagina.locator('[aria-label="Personal del trabajo 1: persona 1"]')
await persona.click()
await pagina.locator('[role=listbox] [role=option]').first().click()
const horas = pagina.getByLabel('Personal del trabajo 1: horas de la persona 1')
await horas.fill(HORAS)
await tomar('05-gente', { persona, horas }, { arriba: persona })

// 6. Para el siguiente día: va al final del reporte y del PDF.
await pagina.fill('#rd-plan-siguiente', PLAN)
await pagina.locator('h1').first().click()
await tomar('06-siguiente', { plan: campo(pagina.locator('#rd-plan-siguiente')) }, { arriba: pagina.locator('#rd-siguiente') })

// 7. Subir el reporte: queda por validar.
const subir = pagina.getByRole('button', { name: 'Subir reporte' })
await subir.scrollIntoViewIfNeeded()
await tomar('07-subir', { subir })
await subir.click()
await pagina.getByText(/Reporte subido/).first().waitFor({ timeout: 30000 })
await pagina.waitForURL(/reportes-diarios\/[0-9a-f-]{36}/)
const validacion = pagina.getByRole('heading', { name: 'Validación' }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')
await validacion.waitFor()
await tomar('08-subido', { validacion }, { arriba: pagina.locator('main') })

// 8. El reporte se descarga en PDF, para enviarlo fuera del sistema, y termina con lo del siguiente día.
const pdf = pagina.locator('[data-descargar-pdf]')
await tomar('09-pdf', { pdf }, { arriba: pagina.locator('main') })
const siguiente = pagina.getByText(PLAN).first()
await tomar('10-en-el-reporte', { siguiente: cenido(siguiente) }, { arriba: pagina.getByText('Para el siguiente día', { exact: true }).last() })

await cerrar()
console.log(`Capturas de ${formato} listas. Reporte de hoy subido en ${CODIGO}: por validar por Gerencia y Recursos Humanos.`)
