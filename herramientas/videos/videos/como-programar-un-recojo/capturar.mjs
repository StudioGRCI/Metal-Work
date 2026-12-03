/**
 * Las capturas de «Cómo programar un recojo», con la cuenta de prueba de Logística
 * (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-programar-un-recojo/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae compras aprobadas «Por programar».
 * Logística le pone el peso a la OC-5603-MW (thinner) y la manda primera en la lista del conductor.
 * El RUC de los proveedores, el número de las guías y las medidas de los materiales salen borrosos:
 * la revisión los leería como datos reales o como importes. Deja la compra programada en el banco:
 * rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OC = 'OC-5603-MW' // de los datos de demostración del banco
const PESO = '24'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  tapar: (p) =>
    p
      .locator('main :is(p, span, li, a):not(:has(*))')
      .filter({ hasText: /RUC\s*\d|T\d{3}-\d|\d\.\d\d x|\d\/\d"/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjetaDe = (numero) =>
  pagina.locator('main h2', { hasText: numero }).locator('xpath=ancestor::div[contains(@class,"rounded")][1]')

// 1. Dónde esperan las compras aprobadas.
await ir('/compras/gestion')
const porProgramar = pagina.locator('#titulo-por-programar')
await porProgramar.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Gestión de compras/ }), seccion: porProgramar }, { arriba: pagina.locator('main h1') })

// 2. Una compra: dónde se recoge y qué trae.
let tarjeta = tarjetaDe(OC)
await tarjeta.waitFor()
await tomar(
  '02-compra',
  { orden: cenido(tarjeta.locator('h2')), recoge: cenido(tarjeta.getByText(/^Recoge en/).first()), insumo: tarjeta.locator('ul').last() },
  { arriba: tarjeta },
)

// 3. El peso: con él se emite la guía de remisión.
const peso = tarjeta.locator('[id^="peso-"]')
await peso.fill(PESO)
await peso.blur()
await tomar('03-peso', { peso, sinGuia: cenido(tarjeta.getByText(/^Sin guía de remisión/)) }, { arriba: tarjeta })

// 4. El lugar en la lista: esta va primera.
const lugar = tarjeta.locator('[id^="lugar-"]')
await lugar.selectOption('1')
const poner = tarjeta.getByRole('button', { name: 'Poner en la lista' })
await tomar('04-lugar', { lugar, poner }, { arriba: tarjeta })

// 5. En la lista del conductor, primera y esperando su guía.
await poner.click()
const lista = pagina.locator('section[aria-labelledby="titulo-lista"]')
tarjeta = lista.locator('h2', { hasText: OC }).locator('xpath=ancestor::div[contains(@class,"rounded")][1]')
await tarjeta.waitFor({ timeout: 20000 })
await tomar(
  '05-en-lista',
  { seccion: pagina.locator('#titulo-lista'), orden: cenido(tarjeta.locator('h2')), guia: tarjeta.getByText('Sin guía', { exact: true }) },
  { arriba: pagina.locator('#titulo-lista') },
)

// 6. Si cambia el plan: subir, bajar o sacarla.
const bajar = tarjeta.getByRole('button', { name: /^Bajar / })
const sacar = tarjeta.getByRole('button', { name: 'Sacar de la lista' })
await tomar('06-mover', { bajar, sacar }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. Logística programó ${OC}.`)
