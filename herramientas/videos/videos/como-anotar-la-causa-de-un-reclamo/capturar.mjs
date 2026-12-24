/**
 * Las capturas de «Cómo anotar la causa de un reclamo», con la cuenta de prueba de Control de calidad
 * (`calidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-anotar-la-causa-de-un-reclamo/capturar.mjs horizontal
 *
 * Calidad anota la causa cuando la garantía ya está terminada, así que antes hay tres pasos de otros
 * puestos, que aquí se dan fuera de cámara y con la cuenta de cada uno: Administración le abre su OT
 * de garantía al reclamo RG-0001-2026 (si no la dejó ya «Cómo atender un reclamo y abrir su OT»),
 * Gerencia la aprueba y Administración la da por terminada. En cámara, Calidad elige la causa, cuenta
 * qué pasó y cierra el reclamo de verdad. El teléfono de contacto sale borroso. El reloj del banco se
 * pone por la tarde y vuelve a la hora real al terminar. Deja el reclamo cerrado: rehacer el banco
 * antes de otra corrida.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, pdfConTexto, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const RECLAMO = 'RG-0001-2026' // de los datos de demostración del banco
const NUMERO = '9301' // la OT de garantía, inventada: solo si no la dejó ya «Cómo atender un reclamo y abrir su OT»
const TRABAJO = 'Garantía: cambiar el pestillo de la baranda derecha y reforzar su soporte.'
const NOTA_DEL_TALLER = 'Se cambió el pestillo y se reforzó su soporte. Avisó el taller.'
const DETALLE = 'El pestillo se soldó con un solo punto y se abrió con la vibración. Se cambió y se reforzó el soporte.'

/** Fuera de cámara: lo que hacen Administración y Gerencia antes de que le toque a Calidad. */
async function dejarLaGarantiaTerminada() {
  const administracion = await entrar('administracion')
  let p = administracion.pagina
  await administracion.ir('/garantias')
  await p.locator(`main tr[data-reclamo="${RECLAMO}"]`).getByRole('link', { name: RECLAMO }).click()
  await p.waitForURL(/garantias\/[0-9a-f-]{36}/)
  const reclamo = new URL(p.url()).pathname
  await p.locator('[data-que-sigue]').waitFor()
  if (await p.locator('[data-abrir-ot]').count()) {
    await p.locator('[data-abrir-ot]').click()
    await p.waitForURL(/ordenes\/nueva\?reclamo=/)
    await p.locator('#descripcion').fill(TRABAJO)
    // Con el número del papel, inventado: la serie de las OT del banco no se gasta para un video. Desde
    // el PR 392 viene marcado «Crearla en el sistema», que no pide ni el número ni el PDF.
    await p.locator('input[name="modo"][value="papel"]').check()
    await p.locator('#numero').fill(NUMERO)
    await p.locator('#pdf_orden').setInputFiles({
      name: `OT ${NUMERO}-2026.pdf`,
      mimeType: 'application/pdf',
      buffer: pdfConTexto([`ORDEN DE TRABAJO N ${NUMERO}-2026 (documento de prueba)`, 'Banco local de Metal Work: no es una orden real.']),
    })
    await p.getByText(`OT ${NUMERO}-2026.pdf`).first().waitFor()
    await p.getByRole('button', { name: 'Registrar orden' }).click()
    await p.waitForURL(/garantias\/[0-9a-f-]{36}/, { timeout: 60000 })
    console.log(`  fuera de cámara: Administración abrió la OT ${NUMERO}-2026`)
  }
  const enlace = p.locator('[data-ot-del-reclamo] a[href^="/ordenes/"]').first()
  await enlace.waitFor({ timeout: 20000 })
  const orden = await enlace.getAttribute('href')
  await administracion.contexto.close()

  const gerencia = await entrar('gerencia')
  p = gerencia.pagina
  await gerencia.ir(orden)
  await p.locator('main h1').waitFor()
  const aprobar = p.locator('main').getByRole('button', { name: 'Aprobar orden' })
  if (await aprobar.count()) {
    await aprobar.click()
    const ventana = p.getByRole('dialog')
    await ventana.waitFor()
    await ventana.getByRole('button', { name: 'Aprobar orden' }).click()
    await p.locator('main').getByText('Garantía por terminar').first().waitFor({ timeout: 30000 })
    console.log('  fuera de cámara: Gerencia aprobó la OT')
  }
  await gerencia.contexto.close()

  const otraVez = await entrar('administracion')
  p = otraVez.pagina
  await otraVez.ir(orden)
  await p.locator('main h1').waitFor()
  const terminar = p.locator('main').getByRole('button', { name: 'Dar por terminada la garantía' })
  if (await terminar.count()) {
    await terminar.click()
    const ventana = p.getByRole('dialog')
    await ventana.waitFor()
    await ventana.locator('#nota_garantia').fill(NOTA_DEL_TALLER)
    await ventana.getByRole('button', { name: 'Dar por terminada' }).click()
    await p.locator('main').getByText('Garantía terminada').first().waitFor({ timeout: 30000 })
    console.log('  fuera de cámara: Administración dio la garantía por terminada')
  }
  await otraVez.contexto.close()
  return reclamo
}

try {
  await relojDelBanco('15:10')
  await dejarLaGarantiaTerminada()
  await relojDelBanco('15:40')

  const { pagina, ir, tomar } = await abrir({
    video: import.meta.url,
    formato,
    cuenta: 'calidad',
    tapar: (p) => p.getByText(/^(?!\d{4}-20\d\d$)\(?0\d\)?[ \d-]{6,}$/),
  })
  const menu = pagina.locator('nav[aria-label="Menú principal"]')
  const principal = pagina.locator('main')

  // 1. Los reclamos: el que espera la causa.
  await ir('/garantias')
  const fila = principal.locator(`tr[data-reclamo="${RECLAMO}"]`)
  await fila.getByText('Espera la causa').locator('visible=true').first().waitFor({ timeout: 20000 })
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Garantías/ }), fila, toca: cenido(fila.getByText('Te toca', { exact: true })) }, { arriba: principal.locator('h1') })

  // 2. El reclamo: qué reclamó el cliente y cómo se atendió.
  await fila.getByRole('link', { name: RECLAMO }).click()
  await pagina.waitForURL(/garantias\/[0-9a-f-]{36}/)
  const anotar = principal.locator('[data-accion="anotar-causa"]')
  await anotar.waitFor()
  const queReclama = principal.getByText('Qué reclama el cliente', { exact: true }).locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')
  await tomar('02-reclamo', { reclama: queReclama, sigue: principal.locator('[data-que-sigue]'), anotar }, { arriba: principal.locator('h1') })
  const terminada = principal.locator('[data-garantia-terminada]')
  await tomar('02-atendido', { terminada: cenido(terminada), ot: principal.locator('[data-ot-del-reclamo]') }, { arriba: principal.locator('[data-ot-del-reclamo]') })

  // 3. La causa: por qué falló.
  await anotar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const causas = ventana.locator('fieldset').first()
  await ventana.locator('input[name="causa"][value="FABRICACION"]').check()
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-causa', { causas, elegida: ventana.locator('input[name="causa"][value="FABRICACION"]').locator('xpath=ancestor::label[1]') })

  // 4. Qué pasó, y cerrar.
  const detalle = ventana.locator('textarea[name="detalle"]')
  await detalle.fill(DETALLE)
  await pagina.evaluate(() => document.activeElement?.blur())
  const cerrarReclamo = ventana.getByRole('button', { name: 'Anotar y cerrar' })
  await cerrarReclamo.scrollIntoViewIfNeeded()
  await tomar('04-detalle', { cerrar: cerrarReclamo, detalle })
  await cerrarReclamo.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 5. Cerrado, con su causa.
  const causa = principal.locator('[data-causa]')
  await causa.waitFor({ timeout: 20000 })
  await tomar('05-cerrado', { causa, estado: cenido(principal.getByText('Cerrado', { exact: true }).first()) }, { arriba: principal.locator('h1') })

  // 6. En la lista, pasa a los cerrados.
  await ir('/garantias')
  const cerrados = principal.getByRole('link', { name: /Cerrados/ }).first()
  await cerrados.click()
  await principal.locator(`tr[data-reclamo="${RECLAMO}"]`).waitFor({ timeout: 20000 })
  await tomar('06-lista', { cerrados, fila: principal.locator(`tr[data-reclamo="${RECLAMO}"]`) }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. El reclamo ${RECLAMO} quedó cerrado con su causa.`)
