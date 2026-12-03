/**
 * Las capturas de «Cómo hacer la OC de un RQ», con la cuenta de prueba de Logística
 * (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-hacer-la-oc-de-un-rq/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae RQ por comprar de Maestranza (RQ-0009-2026
 * pide tubos y ángulos que Almacén no tiene). Logística marca el tubo, elige proveedor, pone el
 * precio y emite la OC. El precio es inventado y se declara (`montosInventados`). Deja una OC nueva
 * en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PROVEEDOR = 'ACEROS DEL PACÍFICO S.A.C.'
const PRECIO = '24.00' // por metro, inventado: 36 M → S/ 864.00 sin IGV
const ENTREGA = '2026-12-09'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  montosInventados: [{ moneda: 'PEN', valor: 24 }, { moneda: 'PEN', valor: 864 }, { moneda: 'PEN', valor: 1019.52 }],
  // El RUC del proveedor no es parte de esta tarea. Las medidas de los otros insumos («1/4"») y los
  // importes de las otras órdenes los leería la revisión como importes sin declarar.
  tapar: (p) =>
    p
      .locator(':is(main, [role="dialog"]) :is(.tabular, p, span, strong, li, td):not(:has(button, a, input, select))')
      .filter({ hasText: /RUC\s*\d/ })
      .or(p.locator('main :not(:has(*)):not([data-objetivo] *):not([role="dialog"] *)').filter({ hasText: /\d\/\d"|S\/\s*-?\d/ })),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Lo que Almacén no tiene, en «Por comprar».
await ir('/requerimientos/atencion?vista=comprar')
const lista = pagina.locator('table').first()
await lista.waitFor()
await tomar('01-por-comprar', { entrada: menu.getByRole('link', { name: /Atención de requerimiento/ }), pestana: pagina.getByRole('link', { name: /^Por comprar/ }) })

// 2. Marcar lo que se le compra al mismo proveedor.
const marca = pagina.getByRole('checkbox', { name: /^Marcar Tubo estructural .* del RQ-0009-2026/ })
await marca.check()
const generar = pagina.getByRole('button', { name: /^Generar OC/ }).first()
await tomar('02-marcar', { marca, generar })

// 3. El proveedor, de su padrón.
await generar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
await ventana.locator('#ocd-proveedor').click()
await pagina.getByRole('option', { name: PROVEEDOR }).first().click()
await ventana.locator('#ocd-referencia').fill('COT-AP-2310')
await ventana.locator('#ocd-referencia').blur()
// Hasta que se pone el precio, el subtotal dice «S/ 0.00»: la revisión lo leería como un importe sin
// declarar. Se esconde en vez de taparlo: borroso, al fundirse con la toma del precio se leía «864,00».
const subtotal = ventana.getByText(/^Subtotal sin IGV/)
await subtotal.evaluate((el) => (el.style.visibility = 'hidden'))
await tomar('03-proveedor', { proveedor: ventana.locator('#ocd-proveedor'), atiende: ventana.getByText('Atiende el requerimiento').locator('xpath=..') })

// 4. Cómo se paga y cuándo llega.
await ventana.locator('#ocd-fecha').fill(ENTREGA)
await ventana.locator('#ocd-fecha').blur()
await tomar('04-condiciones', { comprobante: ventana.locator('#ocd-comprobante'), fecha: ventana.locator('#ocd-fecha'), pago: ventana.locator('#ocd-pago') })

// 5. El precio: el sistema calcula el total.
const precio = ventana.locator('[id^="ocd-precio-"]').first()
await precio.fill(PRECIO)
await precio.blur()
await tomar('05-precio', { precio }, { arriba: subtotal })
// El total aparece en su propia toma, con el mismo encuadre: así no se funde con otra pantalla.
await subtotal.evaluate((el) => (el.style.visibility = ''))
await tomar('05-total', { subtotal: cenido(subtotal) }, { arriba: subtotal })

// 6. Emitir.
const emitir = ventana.getByRole('button', { name: 'Emitir orden de compra' })
await tomar('06-emitir', { emitir })
await emitir.click()
const aviso = pagina.locator('[role="status"]').filter({ hasText: /OC-\d+-MW/ }).first()
await aviso.waitFor({ timeout: 20000 })
const numero = (await aviso.innerText()).match(/OC-\d+-MW/)[0]
await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await tomar('07-emitida', { aviso })

// 7. La OC en su lista, ya en camino.
await ir('/compras/ordenes')
const fila = pagina.locator('tbody tr', { hasText: numero }).first()
await fila.waitFor()
await fila.evaluate((el) => el.setAttribute('data-objetivo', ''))
await tomar('08-lista', { orden: cenido(fila.getByText(numero, { exact: true }).first()), enCamino: fila.locator('td').nth(3) })

await cerrar()
console.log(`Capturas de ${formato} listas. Logística emitió ${numero}.`)
