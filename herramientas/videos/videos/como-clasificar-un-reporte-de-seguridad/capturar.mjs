/**
 * Las capturas de «Cómo clasificar un reporte de seguridad», con la cuenta de prueba de SSOMA
 * (`ssoma.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-clasificar-un-reporte-de-seguridad/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración trae el reporte RI-0001-2026, un incidente de
 * Producción que espera su clasificación. En cámara, SSOMA lo clasifica de verdad como incidente
 * peligroso, anota su causa y encarga una acción correctiva al supervisor de Producción, con su
 * fecha límite. El reloj del banco se pone por la tarde y vuelve a la hora real al terminar. Deja
 * el reporte «En corrección» con una acción abierta: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const REPORTE = 'RI-0001-2026' // de los datos de demostración del banco
const CAUSA = 'La manguera no tenía la abrazadera de seguridad y el acople rápido estaba gastado.'
const ACCION = 'Poner abrazadera de seguridad a las mangueras del compresor y cambiar los acoples gastados.'
const RESPONSABLE = /Supervisor de producción/i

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
const tarjetaDe = (l) => l.locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')

try {
  await relojDelBanco('15:10')

  // 1. Reportes de seguridad: los que esperan su clasificación.
  await ir('/ssoma')
  const fila = principal.locator(`tr[data-reporte-ssoma="${REPORTE}"]`)
  await fila.waitFor()
  if (!(await fila.getByText('Por clasificar', { exact: true }).count())) {
    console.error(`El reporte ${REPORTE} ya está clasificado: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Reportes de seguridad/ }), fila }, { arriba: fila })

  // 2. El reporte: qué pasó, dónde y cuándo.
  await fila.getByRole('link').first().click()
  await pagina.waitForURL(/ssoma\/[0-9a-f-]{36}/)
  const que = tarjetaDe(principal.getByText('Qué pasó', { exact: true }))
  await que.waitFor()
  const clasificar = pagina.locator('[data-clasificar-reporte]').locator('visible=true').first()
  await tomar('02-reporte', { que, clasificar }, { arriba: principal.locator('h1') })

  // 3. Clasificar: qué fue de verdad.
  await clasificar.click()
  let ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const opcion = (valor) => ventana.locator(`input[name="clasificacion"][value="${valor}"]`).locator('xpath=ancestor::label[1]')
  await opcion('INCIDENTE_PELIGROSO').click()
  await pagina.evaluate(() => document.activeElement?.blur())
  const opciones = opcion('ACCIDENTE_LEVE').locator('xpath=..')
  await tomar('03-clasificacion', { opciones }, { arriba: opciones })

  // 4. La causa: por qué pasó. La acción correctiva corrige esto.
  const causa = ventana.locator('textarea[name="causa"]')
  await causa.fill(CAUSA)
  await pagina.evaluate(() => document.activeElement?.blur())
  const guardar = ventana.locator('button[type=submit]')
  await guardar.scrollIntoViewIfNeeded()
  await tomar('04-causa', { causa: campo(causa), guardar })
  await guardar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 5. Clasificado: la clasificación y la causa las ven solo SSOMA y Gerencia.
  const clasificacion = principal.locator('[data-clasificacion]')
  await clasificacion.getByText('Incidente peligroso').waitFor({ timeout: 20000 })
  await tomar('05-clasificado', { clasificacion }, { arriba: clasificacion })

  // 6. Agregar la acción correctiva.
  const agregar = pagina.locator('[data-agregar-accion]').locator('visible=true').first()
  await tomar('06-agregar', { agregar }, { arriba: clasificacion })

  // 7. Qué se tiene que hacer, quién y hasta cuándo.
  await agregar.click()
  ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const queHacer = ventana.locator('textarea[name="descripcion"]')
  await queHacer.fill(ACCION)
  const responsable = ventana.locator('button[id^="ssoma-responsable-"]')
  await responsable.click()
  await pagina.locator('[role=listbox] [role=option]').filter({ hasText: RESPONSABLE }).first().click()
  const limite = ventana.locator('input[name="fecha_limite"]')
  await limite.fill(enDias(7))
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('07-accion', { que: campo(queHacer), responsable: campo(responsable), limite: campo(limite) })
  await ventana.locator('button[type=submit]').click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 8. Encargada: al responsable le llega el aviso, y el reporte queda en corrección.
  const accion = principal.locator('[data-accion-ssoma]').first()
  await accion.waitFor({ timeout: 20000 })
  await tomar('08-encargada', { accion }, { arriba: accion })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. El reporte ${REPORTE} quedó en corrección, con una acción abierta.`)
