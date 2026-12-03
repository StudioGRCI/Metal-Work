/**
 * Las capturas de «Cómo pagar la planilla diaria», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-la-planilla-diaria/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la planilla PD-0002-2026, que RR. HH.
 * envió y está pagada en parte. Tesorería paga de verdad, en un solo lote y con un comprobante (un
 * PDF inventado aquí), a las cuatro personas que faltan, y le adjunta su boleta a una. El total del
 * lote y lo de esa persona son de la demostración y se declaran (`montosInventados`); los demás
 * importes, las cuentas y el número de operación del pago anterior salen borrosos. Deja la planilla
 * pagada y un egreso en «BCP soles»: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PLANILLA = 'PD-0002-2026' // de los datos de demostración del banco
const PERSONA = 'JULIO PARI CONDORI' // una de las cuatro que faltan pagar
const DE_LA_PERSONA = 106.66
const LOTE = 560 // las cuatro que faltan
const OPERACION = '715204' // inventado: seis cifras, para que no parezca un teléfono ni un documento
const CUENTA = 'BCP soles · soles'

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [LOTE, DE_LA_PERSONA].map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [LOTE, DE_LA_PERSONA] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Las planillas que mandó RR. HH.
await ir('/planilla-diaria')
const enlace = pagina.locator(`main a[data-planilla="${PLANILLA}"]`)
await enlace.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Planilla diaria/ }), planilla: enlace }, { arriba: pagina.locator('main h1') })

// 2. La planilla: lo que se le paga a cada persona y a qué cuenta.
await enlace.click()
await pagina.waitForURL(/planilla-diaria\/[0-9a-f-]{36}/)
const persona = pagina.locator(`main li[data-persona="${PERSONA}"]`)
await persona.waitFor()
const registrar = pagina.locator('[data-registrar-pago]')
await tomar('02-planilla', { persona, pendiente: cenido(persona.getByText('Por pagar', { exact: true })) }, { arriba: persona })
await tomar('02-registrar', { registrar }, { arriba: pagina.locator('main h1') })

// 3. El pago: a quién, en un solo lote.
await registrar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const campo = (nombre) => ventana.locator(`[name="${nombre}"]`)
const quienes = ventana.locator('fieldset').filter({ hasText: 'A quién le pagaste' })
for (const casilla of await campo('personas').all()) await casilla.check()
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-quienes', { quienes, total: cenido(quienes.getByText(/^Total marcado/)) })

// 4. El día, la operación y la cuenta de la que salió.
await campo('operacion').fill(OPERACION)
await campo('caja_id').selectOption({ label: CUENTA })
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-datos', { dia: campo('fecha_pago'), operacion: campo('operacion'), cuenta: campo('caja_id') })

// 5. El comprobante, y registrar.
await campo('archivo').setInputFiles({
  name: 'comprobante-planilla.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['CONSTANCIA DE PAGO EN LOTE (documento de prueba)', `Planilla diaria ${PLANILLA}`, 'Banco local de Metal Work: no es un comprobante real.']),
})
const guardar = ventana.getByRole('button', { name: 'Registrar el pago' })
const comprobante = ventana.getByText('comprobante-planilla.pdf').first()
await comprobante.waitFor()
await guardar.scrollIntoViewIfNeeded()
await tomar('05-comprobante', { comprobante: cenido(comprobante), guardar })
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 6. Pagada: cada persona con su pago.
const estado = pagina.locator('main').getByText('Pagada', { exact: true }).first()
await estado.waitFor({ timeout: 20000 })
await persona.getByText(/^Pagado el/).waitFor()
await tomar('06-pagada', { estado: cenido(estado) }, { arriba: pagina.locator('main h1') })
await tomar('06-persona', { persona, pagado: cenido(persona.getByText(/^Pagado el/)) }, { arriba: persona })

// 7. La boleta de cada persona.
const subir = persona.locator('[data-subir-boleta]')
await tomar('07-boleta', { subir }, { arriba: persona })
await subir.click()
await ventana.waitFor()
await campo('archivo').setInputFiles({
  name: 'boleta-de-pago.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['BOLETA DE PAGO (documento de prueba)', `${PERSONA} · planilla ${PLANILLA}`, 'Banco local de Metal Work: no es una boleta real.']),
})
await ventana.getByText('boleta-de-pago.pdf').first().waitFor()
await ventana.getByRole('button', { name: 'Adjuntar', exact: true }).click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const porEntregar = persona.getByText('Boleta por entregar', { exact: true })
await porEntregar.waitFor({ timeout: 20000 })
await tomar('08-con-boleta', { boleta: cenido(porEntregar), persona }, { arriba: persona })

// 8. El egreso ya está en la caja diaria.
await ir('/tesoreria/caja-diaria')
const egreso = pagina.locator('main tr').filter({ hasText: PLANILLA }).filter({ hasText: OPERACION }).first()
await egreso.waitFor({ timeout: 20000 })
await tomar('09-caja', { entrada: menu.getByRole('link', { name: /Caja diaria/ }), egreso }, { arriba: egreso })

await cerrar()
console.log(`Capturas de ${formato} listas. Planilla pagada: ${PLANILLA}.`)
