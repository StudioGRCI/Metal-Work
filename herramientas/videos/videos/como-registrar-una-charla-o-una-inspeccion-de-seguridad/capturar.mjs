/**
 * Las capturas de «Cómo registrar una charla o una inspección de seguridad», con la cuenta de prueba
 * de SSOMA (`ssoma.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-una-charla-o-una-inspeccion-de-seguridad/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. En cámara, SSOMA registra de verdad las dos cosas: la charla del
 * día, con el tema, quién la dio, los asistentes de dos áreas y la foto del grupo; y una inspección
 * planeada de Maestranza, con su lista de verificación, en la que un punto sale no conforme y lleva
 * su acción correctiva, con responsable y fecha. Las fotos son ilustraciones que se dibujan aquí
 * (`fotoDePrueba`): nunca fotos reales. El reloj del banco se pone por la tarde y vuelve a la hora
 * real al terminar. Deja una charla, una inspección y una acción abierta: rehacer el banco antes de
 * otra corrida.
 */
import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const TEMA = 'Orden y limpieza en el puesto de trabajo'
const QUIEN = 'Supervisión de SSOMA'
const AREAS_QUE_ASISTEN = ['Producción', 'Maestranza']
const AREA = 'Maestranza'
const PUNTO_NO_CONFORME = 5 // «Tableros, cables, enchufes y extensiones en buen estado»
const HALLAZGO = 'La extensión de la tronzadora tiene el enchufe roto y está reparada con cinta.'
const ACCION = 'Cambiar el enchufe de la extensión y retirar las que estén reparadas con cinta.'

/** La fecha de Lima de aquí a unos días, como la pide un campo de fecha. */
function enDias(dias) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
  const fecha = new Date(`${hoy}T12:00:00-05:00`)
  fecha.setUTCDate(fecha.getUTCDate() + dias)
  return fecha.toISOString().slice(0, 10)
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'ssoma' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const foto = (nombre) => ({ name: nombre, mimeType: 'image/png', buffer: fotoDePrueba() })

try {
  await relojDelBanco('16:20')

  // 1. Charlas e inducciones: «Registrar charla».
  await ir('/ssoma/charlas')
  if (await principal.locator('tr[data-charla]').filter({ hasText: TEMA }).count()) {
    console.error('La charla ya está registrada: corre esta captura sobre un banco recién preparado.')
    process.exit(1)
  }
  const registrarCharla = principal.getByRole('button', { name: /Registrar charla/ }).first()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Charlas e inducciones/ }), registrar: registrarCharla }, { arriba: principal.locator('h1') })

  // 2. La charla: qué fue, el tema, quién la dio y la fecha.
  await registrarCharla.click()
  let ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.locator('input[name="tipo"][value="CHARLA"]').check()
  const tema = ventana.locator('#charla-tema')
  const expositor = ventana.locator('#charla-expositor')
  await tema.fill(TEMA)
  await expositor.fill(QUIEN)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('02-charla', { tema: campo(tema), expositor: campo(expositor), fecha: campo(ventana.locator('#charla-fecha')) })

  // 3. Quiénes asistieron: uno por uno o el área completa.
  for (const area of AREAS_QUE_ASISTEN) await ventana.getByRole('button', { name: new RegExp(`^Marcar a .* de ${area}$`) }).click()
  const marcados = ventana.getByText(/^Marcados: \d+ de \d+$/)
  const deProduccion = ventana.locator('fieldset').filter({ has: pagina.getByRole('button', { name: /de Producción$/ }) }).last()
  await pagina.evaluate(() => document.activeElement?.blur())
  await deProduccion.scrollIntoViewIfNeeded()
  await tomar('03-asistentes', { area: deProduccion })
  await marcados.scrollIntoViewIfNeeded()
  await tomar('03-marcados', { marcados: cenido(marcados) })

  // 4. La foto del grupo: es la evidencia. Y registrar.
  await ventana.locator('input[type=file]').first().setInputFiles(foto('charla.png'))
  const fotoCharla = ventana.locator('section[aria-label="Fotos de la charla"] img').first()
  await fotoCharla.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  const registrar = ventana.getByRole('button', { name: 'Registrar', exact: true })
  await registrar.scrollIntoViewIfNeeded()
  await tomar('04-foto', { registrar, foto: fotoCharla })
  await registrar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 5. Registrada: y arriba, quiénes todavía no asisten este mes.
  const charla = principal.locator('tr[data-charla]').filter({ hasText: TEMA })
  await charla.waitFor({ timeout: 20000 })
  await tomar('05-registrada', { charla }, { arriba: charla })
  const faltaron = principal.locator('[data-no-asistieron]')
  await tomar('05-faltaron', { faltaron: cenido(faltaron.locator('h2').first()), resumen: cenido(principal.locator('[data-resumen-charlas]')) }, { arriba: principal.locator('h1') })

  // 6. Inspecciones de seguridad: «Nueva inspección».
  await ir('/ssoma/inspecciones')
  const nueva = principal.getByRole('button', { name: /Nueva inspección/ }).first()
  await nueva.waitFor()
  await tomar('06-inspecciones', { entrada: menu.getByRole('link', { name: /Inspecciones de seguridad/ }), nueva }, { arriba: principal.locator('h1') })

  // 7. El área: sale su lista de verificación.
  await nueva.click()
  ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const area = ventana.locator('#inspeccion-area')
  await area.selectOption({ label: AREA })
  const lista = ventana.locator('[data-lista-de-inspeccion]')
  await lista.waitFor()
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('07-area', { area: campo(area), fecha: campo(ventana.locator('#inspeccion-fecha')) })

  // 8. Cada punto: conforme, no conforme o no aplica.
  const puntos = lista.locator('fieldset')
  const total = await puntos.count()
  const marcar = (n, valor) => puntos.nth(n - 1).locator(`input[value="${valor}"]`).locator('xpath=ancestor::label[1]').click()
  for (let n = 1; n < PUNTO_NO_CONFORME; n++) await marcar(n, 'CONFORME')
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('08-puntos', { primero: puntos.nth(0), segundo: puntos.nth(1) }, { arriba: puntos.nth(0) })

  // 9. Lo no conforme lleva su acción: qué se hace, quién y hasta cuándo.
  await marcar(PUNTO_NO_CONFORME, 'NO_CONFORME')
  const hallazgo = puntos.nth(PUNTO_NO_CONFORME - 1).locator('[data-hallazgo]')
  await hallazgo.waitFor()
  await hallazgo.locator('textarea').nth(0).fill(HALLAZGO)
  await hallazgo.locator('textarea').nth(1).fill(ACCION)
  const responsable = hallazgo.locator('button[id^="inspeccion-responsable-"]')
  await responsable.click()
  await pagina.locator('[role=listbox] [role=option]').filter({ hasText: /maestranza/i }).first().click()
  const limite = hallazgo.locator('input[type=date]')
  await limite.fill(enDias(7))
  for (let n = PUNTO_NO_CONFORME + 1; n <= total; n++) await marcar(n, 'CONFORME')
  await pagina.evaluate(() => document.activeElement?.blur())
  // El punto entero, con su acción, no cabe en la ventana: primero la marca y después la acción.
  const noConforme = puntos.nth(PUNTO_NO_CONFORME - 1).locator('input[value="NO_CONFORME"]').locator('xpath=ancestor::label[1]')
  await noConforme.scrollIntoViewIfNeeded()
  await tomar('09-no-conforme', { marca: noConforme })
  await hallazgo.scrollIntoViewIfNeeded()
  await tomar('09-accion', { accion: hallazgo })

  // 10. Registrada: la acción queda abierta hasta que el responsable la cierre.
  const registrarInspeccion = ventana.getByRole('button', { name: 'Registrar inspección' })
  await registrarInspeccion.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  const inspeccion = principal.locator('tr[data-inspeccion]').filter({ hasText: AREA }).first()
  await inspeccion.waitFor({ timeout: 20000 })
  await tomar('10-registrada', { inspeccion }, { arriba: inspeccion })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Charla «${TEMA}» e inspección de ${AREA} registradas.`)
