/**
 * Las capturas de «Cómo registrar un cobro», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-cobro/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la factura de venta E001-9419, cobrada a
 * medias. Tesorería registra el depósito del saldo con su voucher (un PDF inventado aquí), la deja
 * cobrada y ve el ingreso en la caja diaria. El saldo de la factura es de la demostración y se
 * declara (`montosInventados`); los demás importes, los números de operación y los códigos
 * internos salen borrosos. Deja la factura cobrada y un ingreso en «BCP soles»: rehacer el banco
 * antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const FACTURA = 'E001-9419' // de los datos de demostración del banco
const SALDO = 14500
const OPERACION = '582417' // inventado: seis cifras, para que no parezca un teléfono ni un documento

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: SALDO }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [SALDO] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjetaDe = (numero) =>
  pagina
    .locator('main')
    .getByText(`Factura ${numero}`, { exact: true })
    .locator('visible=true')
    .first()
    .locator('xpath=ancestor::*[contains(concat(" ", @class, " "), " border ")][1]')

// 1. Dónde están las facturas que esperan su cobro.
await ir('/tesoreria/por-cobrar')
let tarjeta = tarjetaDe(FACTURA)
await tarjeta.waitFor()
const titulo = pagina.locator('main').getByText('Por cobrar', { exact: true }).first()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Cuentas por cobrar/ }), lista: cenido(titulo) }, { arriba: pagina.locator('main h1') })

// 2. La factura: de quién es, cuánto se cobró y cuánto falta.
await tomar(
  '02-factura',
  {
    factura: cenido(tarjeta.getByText(`Factura ${FACTURA}`, { exact: true })),
    cliente: cenido(tarjeta.getByText(/CONSTRUCTORA DEL SUR/).first()),
    saldo: cenido(tarjeta.getByText(/^Saldo/).first()),
    registrar: tarjeta.getByRole('button', { name: 'Registrar cobro' }),
  },
  { arriba: tarjeta },
)

// 3. El cobro: el día ya viene puesto, y el importe se escribe.
await tarjeta.getByRole('button', { name: 'Registrar cobro' }).click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const campo = (nombre) => ventana.locator(`[name="${nombre}"]`)
// El importe viene puesto con el saldo, «14500.00». Aquí se escribe como lo escribe la persona, «14500»:
// la revisión, al leer «14500.00» en movimiento, se comía un cero y veía otro importe con decimales.
await campo('monto').fill(String(SALDO))
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-importe', { dia: campo('fecha'), importe: campo('monto') })

// 4. Si con este cobro la factura queda cancelada.
await campo('cancela').selectOption({ label: 'Sí, queda cobrada' })
await campo('cancela').blur()
await tomar('04-cancela', { cancela: campo('cancela') })

// 5. El número de operación y la cuenta a la que entró.
await campo('operacion').fill(OPERACION)
await campo('caja_id').selectOption({ label: 'BCP soles · soles' })
await campo('caja_id').blur()
await tomar('05-cuenta', { operacion: campo('operacion'), cuenta: campo('caja_id') })

// 6. El voucher, y registrar.
await campo('archivo').setInputFiles({
  name: 'voucher-deposito.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['CONSTANCIA DE DEPOSITO (documento de prueba)', `Cobro de la factura ${FACTURA}`, 'Banco local de Metal Work: no es un voucher real.']),
})
const registrar = ventana.getByRole('button', { name: 'Registrar el cobro' })
const voucher = ventana.getByText('voucher-deposito.pdf').first()
await voucher.waitFor()
await registrar.scrollIntoViewIfNeeded()
await tomar('06-voucher', { voucher: cenido(voucher), registrar })
await registrar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 7. Cobrada: sale de «por cobrar» y queda entre las cobradas, con su voucher.
const cobradas = pagina.locator('main').getByText(/^(Cobradas \(\d+\)|Las últimas \d+ cobradas)/).first()
await pagina.waitForFunction((n) => !document.querySelector('main')?.innerText.includes(`Cobro de la factura ${n}`), FACTURA).catch(() => {})
await pagina.waitForTimeout(1500)
await cobradas.scrollIntoViewIfNeeded()
await cobradas.click()
tarjeta = tarjetaDe(FACTURA)
await tarjeta.waitFor()
await tomar(
  '07-cobrada',
  {
    cobradas: cenido(cobradas),
    factura: cenido(tarjeta.getByText(`Factura ${FACTURA}`, { exact: true })),
    cobro: cenido(tarjeta.getByText(new RegExp(`op\\. ${OPERACION}`)).first()),
  },
  { arriba: cobradas },
)

// 8. Y el ingreso entró solo en la caja diaria.
await ir('/tesoreria/caja-diaria')
const ingreso = pagina.locator('main tr', { hasText: FACTURA }).first()
await ingreso.waitFor()
await tomar('08-caja', { entrada: menu.getByRole('link', { name: /Caja diaria/ }), ingreso }, { arriba: ingreso.locator('xpath=ancestor::*[starts-with(@id,"cuenta-")][1]') })

await cerrar()
console.log(`Capturas de ${formato} listas. Factura cobrada: ${FACTURA}.`)
