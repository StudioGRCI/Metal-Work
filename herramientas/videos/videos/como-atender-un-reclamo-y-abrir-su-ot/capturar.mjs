/**
 * Las capturas de «Cómo atender un reclamo y abrir su OT», con la cuenta de prueba de Administración
 * (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-atender-un-reclamo-y-abrir-su-ot/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración trae el reclamo RG-0001-2026, que registró Ventas
 * y espera su OT. En cámara, Administración le abre de verdad su OT de garantía, creada en el sistema
 * (PR 392): el número es el que sigue en la serie y no se adjunta nada. El teléfono de contacto del reclamo sale borroso.
 * El reloj del banco se pone a media mañana y vuelve a la hora real al terminar. Deja el reclamo con
 * su OT en borrador: de ahí parte «Cómo anotar la causa de un reclamo», que se captura después.
 */
import { abrir, cenido, cerrar, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const RECLAMO = 'RG-0001-2026' // de los datos de demostración del banco
const TRABAJO = 'Garantía: cambiar el pestillo de la baranda derecha y reforzar su soporte.'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  // El teléfono de contacto, y no el número de la OT que da la serie (0007-2026), que empieza igual.
  tapar: (p) => p.getByText(/^(?!\d{4}-20\d\d$)\(?0\d\)?[ \d-]{6,}$/),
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

  // 5. La OT en el sistema: viene marcado, con el número que sigue. La otra opción es la del papel.
  const opcion = (valor) => principal.locator(`input[name="modo"][value="${valor}"]`)
  if (!(await opcion('sistema').isChecked())) throw new Error('«Crearla en el sistema» ya no viene marcado: el guion dice que sí.')
  const numero = principal.locator('[data-numero-de-la-ot]')
  await numero.filter({ hasText: /\d+-\d{4}/ }).waitFor({ timeout: 20000 })
  const ot = (await numero.textContent()).trim()
  const etiqueta = (valor) => opcion(valor).locator('xpath=ancestor::label[1]')
  await tomar(
    '05-sistema',
    { sistema: etiqueta('sistema'), papel: etiqueta('papel'), numero: cenido(numero) },
    { arriba: principal.getByText('El documento de la OT', { exact: true }).first() },
  )
  const registrar = principal.locator('[data-registrar-orden]')
  await registrar.filter({ hasText: `Registrar la OT ${ot}` }).waitFor()
  await registrar.scrollIntoViewIfNeeded()
  await tomar('06-registrar', { registrar })
  await registrar.click()

  // 6. De vuelta en el reclamo: su OT enlazada, y ahora lo tiene el taller.
  await pagina.waitForURL(/garantias\/[0-9a-f-]{36}/, { timeout: 60000 })
  const enlazada = principal.locator('[data-ot-del-reclamo]')
  await enlazada.waitFor({ timeout: 20000 })
  await tomar('07-enlazada', { ot: cenido(enlazada), sigue: cenido(principal.locator('[data-que-sigue]'), { margenVertical: 4 }) }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. El reclamo ${RECLAMO} quedó con su OT.`)
