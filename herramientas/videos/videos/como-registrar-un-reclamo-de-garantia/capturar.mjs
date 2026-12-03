/**
 * Las capturas de «Cómo registrar un reclamo de garantía», con la cuenta de prueba de Ventas
 * (`ventas.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-reclamo-de-garantia/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado, o después de los videos de las garantías: no depende de ellos.
 * En cámara, Ventas registra de verdad un reclamo de la plataforma G9K-284, que la demostración
 * trae entregada: qué reclama el cliente, quién trae la unidad, cómo avisarle y una foto (una
 * ilustración que se dibuja aquí, `fotoDePrueba`: nunca una foto real). El contacto se escribe en
 * su campo y sale borroso, igual que el teléfono del reclamo que ya trae la demostración. El reloj
 * del banco se pone por la mañana y vuelve a la hora real al terminar. Deja un reclamo más, que
 * espera su OT: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const UNIDAD = 'G9K-284' // de los datos de demostración del banco
const RECLAMO = 'La compuerta trasera quedó descuadrada: no cierra bien y se abre al cargar. Pasa desde la entrega.'
const TRAE = 'PEDRO ALANIA RAMOS' // inventado
const CONTACTO = 'Avisar al chofer en la planta' // sale borroso: el campo recibe un teléfono o un correo

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'ventas',
  // El teléfono del reclamo de la demostración y lo que se escriba en «Contacto».
  tapar: (p) => p.getByText(/^\(?0\d\)?[ \d-]{6,}$/).or(p.locator('#reclamo-contacto')),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

try {
  await relojDelBanco('10:15')

  // 1. Garantías: «Registrar reclamo».
  await ir('/garantias')
  const antes = await principal.locator('tr[data-reclamo]').count()
  if (await principal.locator('tr[data-reclamo]').filter({ hasText: 'compuerta trasera' }).count()) {
    console.error('El reclamo de la compuerta ya está registrado: corre esta captura sobre un banco recién preparado.')
    process.exit(1)
  }
  const registrar = principal.getByRole('button', { name: /Registrar reclamo/ }).first()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Garantías/ }), registrar }, { arriba: principal.locator('h1') })

  // 2. La unidad: por la placa, el código interno o el cliente.
  await registrar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const unidad = ventana.locator('#reclamo-unidad')
  await unidad.click()
  await pagina.locator('[role=listbox] [role=option]').filter({ hasText: UNIDAD }).first().click()
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('02-unidad', { unidad: campo(unidad) })

  // 3. Qué reclama el cliente, con sus palabras.
  const descripcion = ventana.locator('#reclamo-descripcion')
  await descripcion.fill(RECLAMO)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-reclamo', { reclamo: campo(descripcion) })

  // 4. Quién trae la unidad y cómo avisarle.
  const trae = ventana.locator('#reclamo-trae')
  const contacto = ventana.locator('#reclamo-contacto')
  await trae.fill(TRAE)
  await contacto.fill(CONTACTO)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('04-quien', { trae: campo(trae), contacto: campo(contacto) })

  // 5. Las fotos de lo que falla, y registrar.
  await ventana.locator('input[type=file]').first().setInputFiles({ name: 'compuerta.png', mimeType: 'image/png', buffer: fotoDePrueba() })
  const foto = ventana.locator('section[aria-label="Fotos"] img').first()
  await foto.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  const enviar = ventana.locator('button[type=submit]')
  await enviar.scrollIntoViewIfNeeded()
  await tomar('05-foto', { enviar, foto })
  await enviar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 6. Sale con su número y le llega a Administración.
  await pagina.waitForURL(/garantias/)
  if (/garantias\/[0-9a-f-]{36}/.test(pagina.url())) await ir('/garantias')
  const fila = principal.locator('tr[data-reclamo]').filter({ hasText: 'compuerta trasera' })
  await fila.waitFor({ timeout: 20000 })
  if ((await principal.locator('tr[data-reclamo]').count()) !== antes + 1) throw new Error('El reclamo no quedó en la lista.')
  const aviso = principal.getByText(/registrado/).first()
  await tomar('06-registrado', (await aviso.count()) ? { fila, aviso: cenido(aviso) } : { fila }, { arriba: principal.locator('h1') })

  // 7. Su ficha: quién lo tiene y qué sigue.
  await fila.getByRole('link').first().click()
  await pagina.waitForURL(/garantias\/[0-9a-f-]{36}/)
  const sigue = pagina.locator('[data-que-sigue]')
  await sigue.waitFor()
  await tomar('07-detalle', { sigue: cenido(sigue) }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Ventas registró un reclamo de la unidad ${UNIDAD}.`)
