/**
 * Las capturas de «Cómo hacer la OC de un RQ», con la cuenta de prueba de Logística
 * (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-hacer-la-oc-de-un-rq/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae RQ por comprar de Maestranza (RQ-0009-2026
 * pide tubos y ángulos que Almacén no tiene). Logística marca el tubo, elige proveedor, pone el
 * precio y emite la OC. El precio es inventado, y lo que sale de él se declara (`montosInventados`).
 * Deja una OC nueva en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { enUnMes } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const PROVEEDOR = 'ACEROS DEL PACÍFICO S.A.C.'
const PRECIO = '21' // por metro, inventado: 36 M son S/ 756.00 sin IGV. Sin decimales: la revisión se come un cero de «21.00»
const ENTREGA = enUnMes(7) // dentro de una semana: con una fecha pasada, la orden saldría atrasada

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  montosInventados: [756, 136.08, 892.08].map((valor) => ({ moneda: 'PEN', valor })), // subtotal, IGV y total
  // El RUC del proveedor y los importes de las otras órdenes no son parte de esta tarea.
  tapar: (p) =>
    p
      .locator(':is(main, [role="dialog"]) :is(.tabular, p, span, strong, li, td):not(:has(button, a, input, select))')
      .filter({ hasText: /RUC\s*\d/ })
      .or(p.locator('main :not(:has(*)):not([data-objetivo] *):not([role="dialog"] *)').filter({ hasText: /S\/\s*-?\d/ }))
      .or(p.locator('[data-tapar]')),
})
// Las medidas de los otros insumos («1/4"») las leería la revisión como importes: se tapa solo ese trozo.
const tomar = tapando(pagina, tomarEntera, { patron: String.raw`\d\/\d"`, raiz: 'main' })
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
// Hasta que se pone el precio, los totales dicen «S/ 0.00»: la revisión los leería como importes sin
// declarar. Se esconden en vez de taparlos: borrosos, al fundirse con la toma del precio se leía «864,00».
const totales = ventana.locator('[data-montos-de-la-orden]')
await totales.evaluate((el) => (el.style.visibility = 'hidden'))
await tomar('03-proveedor', { proveedor: ventana.locator('#ocd-proveedor'), atiende: ventana.getByText('Atiende el requerimiento').locator('xpath=..') })

// 4. Cómo se paga y cuándo llega.
await ventana.locator('#ocd-fecha').fill(ENTREGA)
await ventana.locator('#ocd-fecha').blur()
// La etiqueta de un campo se resalta ceñida: con el borde justo, el recuadro cortaba su primera letra.
const dice = (campo) => cenido(ventana.locator(`label[for^="${campo}"]`).first())
await tomar('04-condiciones', { comprobante: dice('ocd-comprobante'), fecha: ventana.locator('#ocd-fecha'), pago: ventana.locator('#ocd-pago') })

// 5. La cantidad que ya trae el RQ, y el precio: el sistema calcula el total. Desde el PR 447 cada
// campo dice su unidad; la del tubo es la misma que se pidió, y por eso su cantidad no sale vacía.
await ventana.getByRole('button', { name: 'Emitir orden de compra' }).scrollIntoViewIfNeeded() // para que se vean también los totales
await ventana.locator('label', { hasText: /^Precio unitario por M\b/ }).waitFor()
await tomar('05-cantidad', { diceCantidad: dice('ocd-cant-'), cantidad: ventana.locator('[id^="ocd-cant-"]').first() }, { arriba: totales })
const precio = ventana.locator('[id^="ocd-precio-"]').first()
await precio.fill(PRECIO)
await precio.blur()
await tomar('06-precio', { dicePrecio: dice('ocd-precio-'), precio, igv: ventana.locator('[data-modo-del-precio]').first() }, { arriba: totales })
// El total aparece en su propia toma, con el mismo encuadre: así no se funde con otra pantalla.
await totales.evaluate((el) => (el.style.visibility = ''))
await tomar('06-total', { totales: cenido(totales) }, { arriba: totales })

// 6. Emitir.
const emitir = ventana.getByRole('button', { name: 'Emitir orden de compra' })
await tomar('07-emitir', { emitir })
await emitir.click()
const aviso = pagina.locator('[role="status"]').filter({ hasText: /OC-\d+-MW/ }).first()
await aviso.waitFor({ timeout: 20000 })
const numero = (await aviso.innerText()).match(/OC-\d+-MW/)[0]
await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await tomar('08-emitida', { aviso: cenido(aviso) })

// 7. La OC en su lista, ya en camino.
await ir('/compras/ordenes')
const fila = pagina.locator('tbody tr', { hasText: numero }).first()
await fila.waitFor()
await fila.evaluate((el) => el.setAttribute('data-objetivo', ''))
await tomar('09-lista', { orden: cenido(fila.getByText(numero, { exact: true }).first()), enCamino: fila.locator('td').nth(3) }, { arriba: fila })

await cerrar()
console.log(`Capturas de ${formato} listas. Logística emitió ${numero}.`)
