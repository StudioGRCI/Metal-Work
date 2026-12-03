/**
 * Las capturas de «Cómo reportar una avería». La avería la reporta cualquier puesto; aquí, la cuenta
 * de prueba del supervisor de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-reportar-una-averia/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la tronzadora TRO-14-01 del padrón de la demostración está
 * operativa. En cámara se reporta de verdad su avería, que detiene el trabajo: el equipo queda
 * parado en el padrón y a Mantenimiento le llega el aviso. La foto es una ilustración que se dibuja
 * aquí (`fotoDePrueba`): nunca una foto real. El reloj del banco se pone a media mañana y vuelve a la
 * hora real al terminar. Deja un reporte nuevo y el equipo parado: rehacer el banco antes de otra
 * corrida.
 */
import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const EQUIPO = 'TRO-14-01' // del padrón de la demostración del banco
const QUE_HACE = 'El disco se traba al cortar y el motor se recalienta. La desenchufé y avisé al área.'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  await relojDelBanco('10:35')

  // 1. «Reportar avería» está en el menú de todos los puestos.
  await ir('/averias')
  if (await principal.locator('tr[data-averia]').filter({ hasText: EQUIPO }).count()) {
    console.error(`El equipo ${EQUIPO} ya tiene un reporte: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  const reportar = principal.locator('[data-reportar-averia]').locator('visible=true').first()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Reportar avería/ }), reportar }, { arriba: principal.locator('h1') })

  // 2. El equipo: por el código que lleva grabado.
  await reportar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const grupo = (texto) => ventana.locator('fieldset fieldset').filter({ hasText: texto }).first()
  const equipo = ventana.locator('#averia-equipo')
  await equipo.click()
  await pagina.locator('[role=listbox] [role=option]').filter({ hasText: EQUIPO }).click()
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('02-equipo', { equipo })

  // 3. Avería o posible avería, si detiene el trabajo y si es un riesgo.
  await ventana.locator('input[name="tipo"][value="AVERIA"]').check()
  const detiene = grupo('¿Detiene el trabajo?')
  await detiene.waitFor()
  await ventana.locator('input[name="detiene"][value="SI"]').check()
  await ventana.locator('input[name="riesgo"][value="NO"]').check()
  await pagina.evaluate(() => document.activeElement?.blur())
  const tipo = grupo('¿Avería o posible avería?')
  const riesgo = grupo('¿Es un riesgo para las personas?')
  await tomar('03-tipo', { tipo })
  await tomar('03-detiene', { detiene, riesgo })

  // 4. Qué hace el equipo, con tus palabras, y una foto.
  const descripcion = ventana.locator('#averia-descripcion')
  await descripcion.fill(QUE_HACE)
  await ventana.locator('input[type=file]').first().setInputFiles({ name: 'averia.png', mimeType: 'image/png', buffer: fotoDePrueba() })
  const foto = ventana.locator('section[aria-label="Fotos"] img').first()
  await foto.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('04-que', { descripcion })
  const enviar = ventana.getByRole('button', { name: 'Enviar el reporte' })
  await enviar.scrollIntoViewIfNeeded()
  await tomar('04-enviar', { enviar, foto })
  await enviar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 5. Registrado: el equipo queda parado y Mantenimiento ya lo sabe.
  const registrado = principal.getByText(/Reporte AV-\d+-\d+ registrado/)
  await registrado.waitFor({ timeout: 20000 })
  const fila = principal.locator('tr[data-averia]').filter({ hasText: EQUIPO })
  await tomar('05-enviado', { registrado: cenido(registrado), fila }, { arriba: principal.locator('h1') })

  // 6. Cómo va: quién la tiene.
  await fila.getByRole('link').first().click()
  await pagina.waitForURL(/averias\/[0-9a-f-]{36}/)
  const parado = principal.locator('[data-dejo-parado]')
  await parado.waitFor()
  const quien = principal.locator('[data-quien-la-tiene]').first()
  await tomar('06-detalle', { quien, parado: cenido(parado) }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Avería de ${EQUIPO} reportada: el equipo quedó parado.`)
