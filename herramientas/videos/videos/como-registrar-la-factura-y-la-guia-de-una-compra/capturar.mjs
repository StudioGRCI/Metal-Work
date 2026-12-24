/**
 * Las capturas de «Cómo registrar la factura y la guía de una compra», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-la-factura-y-la-guia-de-una-compra/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la OC-7030-MW en el almacén, con la
 * factura que anexó Logística todavía sin registrar y sin su guía de remisión. Contabilidad
 * registra la factura (al elegir la que anexó Logística se llenan el proveedor, el número, la fecha
 * y la OC) y después carga la guía, con un PDF inventado aquí. El total de la OC es de la
 * demostración y se declara (`montosInventados`); el RUC, los demás importes y los códigos internos
 * salen borrosos, y el número de la guía es corto a propósito para que no parezca un documento.
 * Deja la factura registrada y la guía cargada: rehacer el banco antes de otra corrida.
 */
import { IMPORTES, NUMEROS_LARGOS, abrir, cenido, cerrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OC = 'OC-7030-MW' // de los datos de demostración del banco
const FACTURA = 'F002-4602' // la que anexó Logística a esa OC
const TOTAL = 1121
const VENCE = '2026-12-31' // crédito a 15 días desde su emisión
const GUIA = 'T001-457' // inventado y corto: uno de ocho cifras se leería como un documento

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: [{ moneda: 'PEN', valor: TOTAL }],
  // El RUC del proveedor se llena solo en su campo: sale borroso, como todo RUC.
  tapar: (p) => p.locator('[data-tapar], #adq-ruc'),
})
// La fecha de la factura, sola en su renglón, la revisión la lee como un teléfono: sale borrosa.
const tomar = tapando(pagina, tomarEntera, { dejar: [TOTAL], patron: `${IMPORTES}|${NUMEROS_LARGOS}|22/12/2026` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const filaDe = (numero) => pagina.locator(`main tr[data-orden="${numero}"]`)

// 1. Adquisiciones: a Contabilidad le abre en «Esperan su factura».
await ir('/adquisiciones')
let fila = filaDe(OC)
await fila.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Adquisiciones/ }), titulo: pagina.locator('main h1'), esperan: pagina.getByRole('link', { name: /^Esperan su factura/ }).first() }, { arriba: pagina.locator('main h1') })

// 2. La orden: su factura espera que la registren y le falta la guía.
await tomar(
  '02-orden',
  {
    orden: cenido(fila.getByText(OC, { exact: true }).first()),
    porRegistrar: cenido(fila.getByText(/por registrar/).first()),
    faltaGuia: cenido(fila.getByText(/^Falta la guía de remisión/).first()),
  },
  { arriba: fila },
)

// 3. «Registrar factura» lleva al comprobante nuevo.
const registrarFactura = pagina.getByRole('link', { name: /Registrar factura/ })
await pagina.evaluate(() => window.scrollTo(0, 0))
await tomar('03-registrar', { registrar: registrarFactura })
await registrarFactura.click()
const anexada = pagina.locator('#adq-documento')
await anexada.waitFor()

// 4. La factura que anexó Logística: al elegirla se llenan el proveedor, el número, la fecha y la OC.
const opcion = await anexada.locator('option', { hasText: FACTURA }).first().getAttribute('value')
await anexada.scrollIntoViewIfNeeded()
await tomar('04-anexada', { anexada })
await anexada.selectOption(opcion)
await anexada.blur()
const marcada = pagina.locator('main label', { hasText: OC }).first()
await pagina.locator('#adq-numero').scrollIntoViewIfNeeded()
await pagina.waitForFunction((n) => document.querySelector('#adq-numero')?.value === n, FACTURA)
await pagina.waitForTimeout(1200) // el detector termina de leer el PDF de Logística
await tomar(
  '05-llenada',
  { proveedor: pagina.locator('#adq-proveedor'), numero: pagina.locator('#adq-numero'), orden: marcada },
  { arriba: pagina.locator('main').getByText('Nuevo comprobante', { exact: true }).first() },
)

// 5. Lo que falta escribir: la condición, el vencimiento y el total con IGV.
await pagina.locator('#adq-condicion').selectOption('CREDITO')
await pagina.locator('#adq-vencimiento').fill(VENCE)
await pagina.locator('#adq-total').fill(TOTAL.toFixed(2))
await pagina.locator('#adq-total').blur()
const registrar = pagina.getByRole('button', { name: 'Registrar comprobante' })
await tomar(
  '06-total',
  {
    emision: pagina.locator('#adq-emision'),
    condicion: pagina.locator('#adq-condicion'),
    vencimiento: pagina.locator('#adq-vencimiento'),
    total: pagina.locator('#adq-total'),
    calza: cenido(pagina.getByText(/^Calza con lo que falta facturar/).first()),
  },
  { arriba: pagina.locator('#adq-emision') },
)
await registrar.scrollIntoViewIfNeeded()
await tomar('07-registrar', { registrar })
await registrar.click()

// 6. Registrada: la factura calza con su OC y ya está en la lista de Tesorería.
const facturaEnLista = pagina.locator('main tr', { hasText: FACTURA }).filter({ hasText: 'Calza con sus OC' }).first()
await facturaEnLista.waitFor({ timeout: 30000 })
await tomar(
  '08-registrada',
  {
    factura: cenido(facturaEnLista.getByText(FACTURA, { exact: true }).first()),
    calza: facturaEnLista.getByText('Calza con sus OC', { exact: true }).first(),
    pago: cenido(facturaEnLista.getByText(/^Por pagar/).first()),
  },
  { arriba: facturaEnLista },
)

// 7. La guía: la orden ya no espera su factura; como le falta la guía, sale en «Incompletas».
await ir('/adquisiciones')
const incompletas = pagina.getByRole('link', { name: /^Incompletas/ }).first()
await tomar('09-incompletas', { incompletas }, { arriba: pagina.locator('main h1') })
await incompletas.click()
await pagina.waitForURL(/situacion=incompletas/)
fila = filaDe(OC)
await fila.waitFor()
const cargar = fila.getByRole('button', { name: /Cargar guía/ })
await tomar('09-guia', { faltaGuia: cenido(fila.getByText(/^Falta la guía de remisión/).first()), cargar }, { arriba: fila })
await cargar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await ventana.locator('[name="numero"]').fill(GUIA)
await ventana.locator('[name="archivo"]').setInputFiles({
  name: 'guia-de-remision.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['GUIA DE REMISION (documento de prueba)', `${GUIA} · ${OC}`, 'Banco local de Metal Work: no es una guia real.']),
})
const archivo = ventana.getByText('guia-de-remision.pdf').first()
await archivo.waitFor()
await ventana.locator('[name="numero"]').blur()
const cargarGuia = ventana.getByRole('button', { name: 'Cargar guía' })
await tomar('10-ventana', { peso: cenido(ventana.getByText(/Cárgala con el peso/).first()), numero: ventana.locator('[name="numero"]'), archivo: cenido(archivo), cargar: cargarGuia })
await cargarGuia.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 8. Completa: con sus dos documentos, ya no está en lo pendiente; queda en todas las vigentes.
await ir('/adquisiciones?situacion=todas')
fila = filaDe(OC)
await fila.waitFor()
await fila.getByText(/^Falta la guía de remisión/).first().waitFor({ state: 'detached', timeout: 20000 })
await tomar(
  '11-completa',
  { orden: cenido(fila.getByText(OC, { exact: true }).first()), documentos: fila.locator('td').nth(5), pago: fila.locator('td').nth(6) },
  { arriba: fila },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Factura ${FACTURA} y guía ${GUIA} de la ${OC}.`)
