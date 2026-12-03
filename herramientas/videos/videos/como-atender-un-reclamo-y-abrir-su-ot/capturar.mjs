/**
 * Las capturas de «Cómo atender un reclamo y abrir su OT», con la cuenta de prueba de Administración
 * (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-atender-un-reclamo-y-abrir-su-ot/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración trae el reclamo RG-0001-2026, que registró Ventas
 * y espera su OT. En cámara, Administración le abre de verdad su OT de garantía: el número y el PDF
 * de la orden son inventados aquí (`pdfConTexto`). El teléfono de contacto del reclamo sale borroso.
 * El reloj del banco se pone a media mañana y vuelve a la hora real al terminar. Deja el reclamo con
 * su OT en borrador: de ahí parte «Cómo anotar la causa de un reclamo», que se captura después.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const RECLAMO = 'RG-0001-2026' // de los datos de demostración del banco
const NUMERO = '9301' // inventado: una OT que la demostración no usa
const TRABAJO = 'Garantía: cambiar el pestillo de la baranda derecha y reforzar su soporte.'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.getByText(/^\(?0\d\)?[ \d-]{6,}$/),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  await relojDelBanco('09:10')

  // 1. Los reclamos de garantía: el que espera a Administración.
  await ir('/garantias')
  const fila = principal.locator(`tr[data-reclamo="${RECLAMO}"]`)
  await fila.waitFor()
  if ((await fila.getAttribute('data-situacion')) !== 'ESPERA_OT' && !(await fila.getByText('Espera su OT').count())) {
    console.error(`El reclamo ${RECLAMO} ya no espera su OT: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Garantías/ }), fila, toca: cenido(fila.getByText('Te toca', { exact: true })) }, { arriba: principal.locator('h1') })

  // 2. El reclamo: qué reclama el cliente, de qué unidad, y qué te toca.
  await fila.getByRole('link', { name: RECLAMO }).click()
  await pagina.waitForURL(/garantias\/[0-9a-f-]{36}/)
  const abrirOt = principal.locator('[data-abrir-ot]')
  await abrirOt.waitFor()
  const queReclama = principal.getByText('Qué reclama el cliente', { exact: true }).locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')
  await tomar(
    '02-reclamo',
    {
      reclama: queReclama,
      sigue: principal.locator('[data-que-sigue]'),
      abrir: abrirOt,
      noProcede: principal.locator('[data-accion="no-procede"]'),
    },
    { arriba: principal.locator('h1') },
  )

  // 3. Su OT de garantía: el cliente y la unidad vienen del reclamo.
  await abrirOt.click()
  await pagina.waitForURL(/ordenes\/nueva\?reclamo=/)
  const aviso = principal.getByText(/Esta OT de garantía atiende el reclamo/)
  await aviso.waitFor()
  const clienteYUnidad = principal.getByText(/no se cambian aquí/).locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')
  await tomar('03-ot', { aviso: cenido(aviso), cliente: clienteYUnidad }, { arriba: principal.locator('h1') })

  // 4. El trabajo de la garantía.
  const descripcion = principal.locator('#descripcion')
  await descripcion.fill(TRABAJO)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('04-trabajo', { descripcion, tipo: cenido(principal.getByText('Garantía', { exact: true }).first()) }, { arriba: principal.locator('#sede_id') })

  // 5. El número de la OT, su PDF, y registrar.
  const numero = principal.locator('#numero')
  await numero.fill(NUMERO)
  await principal.locator('#pdf_orden').setInputFiles({
    name: `OT ${NUMERO}-2026.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfConTexto([`ORDEN DE TRABAJO N ${NUMERO}-2026 (documento de prueba)`, `Garantía del reclamo ${RECLAMO}`, 'Banco local de Metal Work: no es una orden real.']),
  })
  const pdf = principal.getByText(`OT ${NUMERO}-2026.pdf`).first()
  await pdf.waitFor()
  await pagina.evaluate(() => document.activeElement?.blur())
  const registrar = principal.getByRole('button', { name: 'Registrar orden' })
  await registrar.scrollIntoViewIfNeeded()
  await tomar('05-pdf', { registrar, numero, pdf: cenido(pdf) })
  await registrar.click()

  // 6. De vuelta en el reclamo: su OT enlazada, y ahora lo tiene el taller.
  await pagina.waitForURL(/garantias\/[0-9a-f-]{36}/, { timeout: 60000 })
  const ot = principal.locator('[data-ot-del-reclamo]')
  await ot.waitFor({ timeout: 20000 })
  await tomar('06-enlazada', { ot, sigue: principal.locator('[data-que-sigue]') }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. El reclamo ${RECLAMO} quedó con la OT ${NUMERO}-2026.`)
