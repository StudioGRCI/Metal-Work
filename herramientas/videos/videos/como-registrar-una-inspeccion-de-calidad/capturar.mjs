/**
 * Las capturas de «Cómo registrar una inspección de calidad», con la cuenta de prueba de Control de
 * calidad (`calidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-una-inspeccion-de-calidad/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. En cámara, Calidad registra de verdad una inspección no conforme
 * de la etapa de Ensamblaje del código FUL_CM_N3_10_26/43, con su observación y una foto (una
 * ilustración que se dibuja aquí, `fotoDePrueba`: nunca una foto real), y después levanta la
 * observación que la demostración trae en VPP_CM_N3_10_26/41. Para que esa esté «Por revisar», el
 * supervisor de Producción la marca corregida antes, fuera de cámara y con su propia sesión
 * (`entrar()`), si no lo hizo ya el video de esa tarea. El reloj del banco se pone por la mañana y
 * vuelve a la hora real al terminar. Deja una observación nueva y otra levantada: rehacer el banco
 * antes de otra corrida.
 */
import { abrir, cenido, cerrar, entrar, fotoDePrueba, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'FUL_CM_N3_10_26/43' // de los datos de demostración del banco
const ETAPA = /Ensamblaje/
const OBSERVACION = 'Falta el cordón de soldadura en dos cartelas del bastidor, lado derecho.'
const CORREGIDO = 'VPP_CM_N3_10_26/41' // la observación que la demostración deja por corregir
const NOTA_DEL_AREA = 'Se esmeriló el cordón del travesaño 3 y se volvió a soldar. Quedó sin porosidad.'

/** Fuera de cámara: Producción marca corregida la observación de la demostración, si sigue por corregir. */
async function dejarUnaCorreccionPorRevisar() {
  const { pagina: p, contexto, ir: irA } = await entrar('sup.prd')
  await irA('/calidad')
  const fila = p.locator('main tr[data-inspeccion-calidad][data-estado="OBSERVADA"]').filter({ hasText: CORREGIDO })
  if (await fila.count()) {
    await fila.getByRole('link', { name: CORREGIDO }).click()
    await p.waitForURL(/calidad\/[0-9a-f-]{36}/)
    await p.locator('[data-paso-calidad="CORREGIDA"]').click()
    const ventana = p.getByRole('dialog')
    await ventana.waitFor()
    await ventana.locator('#calidad-nota').fill(NOTA_DEL_AREA)
    await ventana.locator('button[type=submit]').click()
    await p.locator('main').getByText(/Corrección registrada/).waitFor({ timeout: 30000 })
  }
  await contexto.close()
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'calidad' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

try {
  await relojDelBanco('09:30')
  await dejarUnaCorreccionPorRevisar()
  await relojDelBanco('11:10')

  // 1. Inspecciones de calidad: «Registrar inspección».
  await ir('/calidad')
  if (await principal.locator('tr[data-inspeccion-calidad]').filter({ hasText: CODIGO }).filter({ hasText: 'Por corregir' }).count()) {
    console.error(`${CODIGO} ya tiene una observación por corregir: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  const registrar = principal.getByRole('button', { name: /Registrar inspección/ }).first()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Inspecciones de calidad/ }), registrar }, { arriba: principal.locator('h1') })

  // 2. El código interno y la etapa que se revisó: la etapa dice de qué área es.
  await registrar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const codigo = ventana.locator('#calidad-codigo')
  await codigo.click()
  await pagina.locator('[role=listbox] [role=option]').filter({ hasText: CODIGO }).first().click()
  const etapa = ventana.locator('#calidad-etapa')
  await etapa.waitFor()
  const valor = await etapa.locator('option').evaluateAll((os, patron) => os.find((o) => new RegExp(patron).test(o.textContent))?.value, ETAPA.source)
  await etapa.selectOption(valor)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('02-codigo', { codigo: campo(codigo), etapa: campo(etapa) })

  // 3. El resultado: conforme, o no conforme.
  const noConforme = ventana.locator('input[name="resultado"][value="NO_CONFORME"]').locator('xpath=ancestor::label[1]')
  const conforme = ventana.locator('input[name="resultado"][value="CONFORME"]').locator('xpath=ancestor::label[1]')
  await noConforme.click()
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-resultado', { conforme, noConforme }, { arriba: conforme })

  // 4. Lo no conforme lleva su observación: es lo que el área va a corregir.
  const observacion = ventana.locator('#calidad-observacion')
  await observacion.fill(OBSERVACION)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('04-observacion', { observacion: campo(observacion) }, { arriba: noConforme })

  // 5. La foto, para que el área lo encuentre sin buscarlo. Y registrar.
  await ventana.locator('input[type=file]').first().setInputFiles({ name: 'cartelas.png', mimeType: 'image/png', buffer: fotoDePrueba() })
  const foto = ventana.locator('section[aria-label="Fotos"] img').first()
  await foto.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  const enviar = ventana.locator('button[type=submit]')
  await enviar.scrollIntoViewIfNeeded()
  await tomar('05-foto', { enviar, foto })
  await enviar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 6. Registrada: le llegó al área, y queda por corregir.
  const aviso = principal.getByText(/Observación de .* registrada/)
  await aviso.waitFor({ timeout: 20000 })
  const nueva = principal.locator('tr[data-inspeccion-calidad][data-estado="OBSERVADA"]').filter({ hasText: CODIGO })
  await nueva.waitFor()
  await tomar('06-registrada', { aviso: cenido(aviso), fila: nueva }, { arriba: principal.locator('h1') })

  // 7. Lo que el área ya corrigió espera a Calidad: se levanta, o se vuelve a observar.
  const porRevisar = principal.locator('tr[data-inspeccion-calidad][data-estado="CORREGIDA"]').filter({ hasText: CORREGIDO })
  await porRevisar.waitFor()
  await tomar('07-por-revisar', { fila: porRevisar }, { arriba: principal.locator('h1') })
  await porRevisar.getByRole('link', { name: CORREGIDO }).click()
  await pagina.waitForURL(/calidad\/[0-9a-f-]{36}/)
  const levantar = pagina.locator('[data-paso-calidad="LEVANTADA"]')
  const observarDeNuevo = pagina.locator('[data-paso-calidad="OBSERVADA_DE_NUEVO"]')
  await levantar.waitFor()
  const recorrido = pagina.locator('[data-recorrido]')
  await tomar('08-correccion', { recorrido }, { arriba: recorrido })
  await tomar('08-levantar', { levantar, observarDeNuevo }, { arriba: principal.locator('h1') })

  // 8. Levantada: la observación se cierra y al área le llega el aviso.
  await levantar.click()
  const paso = pagina.getByRole('dialog')
  await paso.waitFor()
  await paso.locator('button[type=submit]').click()
  await paso.waitFor({ state: 'hidden', timeout: 30000 })
  const levantada = principal.getByText(/Observación levantada/)
  await levantada.waitFor({ timeout: 20000 })
  const estado = principal.getByText('Levantada', { exact: true }).first()
  await tomar('09-levantada', { levantada: cenido(levantada), estado: cenido(estado) }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. ${CODIGO} quedó con una observación por corregir y la de ${CORREGIDO}, levantada.`)
