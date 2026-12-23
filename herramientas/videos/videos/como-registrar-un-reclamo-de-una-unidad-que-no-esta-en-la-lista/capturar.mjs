/**
 * Las capturas de «Cómo registrar un reclamo de una unidad que no está en la lista», con la cuenta de
 * prueba de Ventas (`ventas.local@metalwork.test`) en el banco local.
 *
 * Regla 4 del plan de áreas conectadas (entrega 6B): si la unidad que vuelve no está en la lista, Ventas
 * ya no espera a que la registren. Registra el reclamo con el cliente y la unidad descrita con sus
 * palabras: queda «Unidad por confirmar», y Diseño la confirma en Unidades. Recién entonces
 * Administración abre su OT de garantía.
 *
 * En cámara, Ventas registra de verdad el reclamo de una plataforma de un cliente de los datos de
 * demostración, descrita como llegó. Lo que reclama y quién la trae son inventados. Deja el reclamo por
 * confirmar: de ahí parte «Cómo confirmar la unidad de un reclamo de garantía», de Diseño. El reloj del
 * banco se pone por la mañana y vuelve a la hora real al terminar.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, relojDelBanco, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CLIENTE = 'AGROINDUSTRIAS LA JOYA S.A.' // de los datos de demostración del banco
const UNIDAD = 'Plataforma blanca de tres ejes, llegó sin placa a la vista'
const RECLAMO = 'Una baranda lateral se suelta al cargar: el pestillo no traba.'
const TRAE = 'JULIO RAMOS PRUEBA' // inventado

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'ventas',
  // El teléfono del reclamo que ya trae la demostración.
  tapar: (p) => p.getByText(/^\(?0\d\)?[ \d-]{6,}$/).or(p.locator('[data-tapar]')),
})
// La hora de cada reclamo («10:20 a. m.») la lee el OCR de la revisión como un monto: va borrosa.
const HORA = String.raw`\b\d{1,2}:\d{2}\s?[ap]\.\s?m\.`
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${HORA}` })
const principal = pagina.locator('main')
const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

try {
  await relojDelBanco('10:20')

  // 1. Garantías: «Registrar reclamo», como siempre.
  await ir('/garantias')
  if (await principal.locator('[data-reclamo]').filter({ hasText: 'sin placa a la vista' }).count()) {
    console.error('El reclamo de la plataforma sin placa ya está registrado: corre esta captura sobre un banco recién preparado.')
    process.exit(1)
  }
  const registrar = principal.getByRole('button', { name: /Registrar reclamo/ }).first()
  await registrar.waitFor()

  // 2. La ventana pregunta si la unidad está en la lista.
  await registrar.click()
  await ventana.waitFor()
  const opcion = ventana.locator('[data-opcion-por-confirmar]')
  await opcion.waitFor()
  const pregunta = opcion.locator('xpath=ancestor::fieldset[1]')
  await tomar('01-pregunta', { pregunta: (await pregunta.count()) ? pregunta : opcion, opcion })

  // 3. No está: se describe la unidad y se elige el cliente.
  await opcion.click()
  const escrita = ventana.locator('#reclamo-unidad-escrita')
  await escrita.fill(UNIDAD)
  await ventana.locator('#reclamo-cliente').click()
  await pagina.getByRole('option', { name: CLIENTE }).first().click()
  await quieto()
  await tomar('02-unidad', { unidad: campo(escrita), cliente: campo(ventana.locator('#reclamo-cliente')) })

  // 4. Lo demás es igual: qué reclama y quién la trae.
  const descripcion = ventana.locator('#reclamo-descripcion')
  await descripcion.fill(RECLAMO)
  await ventana.locator('#reclamo-trae').fill(TRAE)
  await quieto()
  await tomar('03-reclamo', { reclamo: campo(descripcion), trae: campo(ventana.locator('#reclamo-trae')) })

  // 5. Junto al botón dice quién sigue: Diseño la confirma.
  const nota = ventana.locator('[data-nota-por-confirmar]')
  const enviar = ventana.getByRole('button', { name: 'Registrar el reclamo' })
  await enviar.scrollIntoViewIfNeeded()
  await tomar('04-nota', { nota: cenido(nota), enviar })
  await enviar.click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })

  // 6. Entra con su número, «Unidad por confirmar».
  if (/garantias\/[0-9a-f-]{36}/.test(pagina.url())) await ir('/garantias')
  const fila = principal.locator('[data-reclamo]').filter({ hasText: 'sin placa a la vista' }).filter({ visible: true }).first()
  await fila.waitFor({ timeout: 30000 })
  const porConfirmar = fila.getByText(/por confirmar/i).filter({ visible: true }).last()
  const verde = principal.locator('p[role="status"]').filter({ hasText: /por confirmar/ }).first()
  await tomar('05-registrado', (await verde.count()) ? { fila, marca: cenido(porConfirmar), verde: cenido(verde) } : { fila, marca: cenido(porConfirmar) }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Ventas registró el reclamo de la plataforma sin placa, por confirmar.`)
