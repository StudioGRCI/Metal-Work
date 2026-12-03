/**
 * Las capturas de «Cómo corregir una observación de calidad», con la cuenta de prueba de la jefa de
 * diseño (`diseno.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-corregir-una-observacion-de-calidad/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. La demostración no trae ninguna observación para Diseño, así que
 * Calidad la registra antes, fuera de cámara y con su propia sesión (`entrar()`): una inspección no
 * conforme del código VSC_SR_O4_11_26/45, que todavía no tiene etapas, a nombre del área de Diseño.
 * En cámara, Diseño la marca corregida de verdad, con una nota de qué cambió en el plano. El reloj
 * del banco se pone por la mañana y vuelve a la hora real al terminar. Deja la observación «Por
 * revisar»: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VSC_SR_O4_11_26/45' // de los datos de demostración del banco: todavía sin etapas
const AREA = 'Diseño'
const OBSERVACION = 'El plano del bastidor no indica el espesor de los refuerzos laterales: no se puede revisar contra el plano.'
const NOTA = 'Se agregó al plano el espesor de los refuerzos laterales y se subió la versión 2.'

/** Fuera de cámara: Calidad observa el plano de ese código, a nombre de Diseño. */
async function dejarUnaObservacionParaDiseno() {
  const { pagina: p, contexto, ir: irA } = await entrar('calidad')
  await irA('/calidad')
  await p.locator('main').getByRole('button', { name: /Registrar inspección/ }).first().click()
  const ventana = p.getByRole('dialog')
  await ventana.waitFor()
  await ventana.locator('#calidad-codigo').click()
  await p.locator('[role=listbox] [role=option]').filter({ hasText: CODIGO }).first().click()
  await ventana.locator('#calidad-area').selectOption({ label: AREA })
  await ventana.locator('input[name="resultado"][value="NO_CONFORME"]').locator('xpath=ancestor::label[1]').click()
  await ventana.locator('#calidad-observacion').fill(OBSERVACION)
  await ventana.locator('button[type=submit]').click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  await p.locator('main').getByText(/Observación de .* registrada/).waitFor({ timeout: 20000 })
  await contexto.close()
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const laFila = () => principal.locator('tr[data-inspeccion-calidad]').filter({ hasText: CODIGO })

try {
  await relojDelBanco('09:15')
  await ir('/calidad')
  if (await laFila().count()) {
    console.error(`Diseño ya tiene una observación de ${CODIGO}: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  await dejarUnaObservacionParaDiseno()
  await relojDelBanco('11:40')

  // 1. Lo que Calidad observó en el trabajo de Diseño.
  await ir('/calidad')
  const fila = laFila()
  await fila.waitFor()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Observaciones de calidad/ }), fila }, { arriba: principal.locator('h1') })

  // 2. La observación: el código y qué está no conforme.
  await fila.getByRole('link', { name: CODIGO }).click()
  await pagina.waitForURL(/calidad\/[0-9a-f-]{36}/)
  const titulo = principal.getByText('Qué está no conforme', { exact: true })
  await titulo.waitFor()
  const hallazgo = titulo.locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')
  const marcar = pagina.locator('[data-paso-calidad="CORREGIDA"]')
  await tomar('02-observacion', { hallazgo, marcar }, { arriba: principal.locator('h1') })

  // 3. Marcar corregido: qué cambió y en qué versión quedó.
  await marcar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const nota = ventana.locator('#calidad-nota')
  await nota.fill(NOTA)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-nota', { nota })

  // 4. Enviar: le llega a Calidad.
  const enviar = ventana.locator('button[type=submit]')
  await enviar.scrollIntoViewIfNeeded()
  await tomar('04-enviar', { enviar })
  await enviar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 5. Queda por revisar: ahora la tiene Calidad.
  const llego = principal.getByText(/Corrección registrada/)
  await llego.waitFor({ timeout: 20000 })
  const estado = principal.getByText('Por revisar', { exact: true }).first()
  await tomar('05-corregida', { llego: cenido(llego), estado: cenido(estado) }, { arriba: principal.locator('h1') })

  // 6. El recorrido: quién observó, quién corrigió y quién la tiene ahora.
  const recorrido = pagina.locator('[data-recorrido]')
  await tomar('06-recorrido', { recorrido }, { arriba: recorrido })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. La observación de ${CODIGO} quedó por revisar.`)
