/**
 * Las capturas de «Cómo registrar la factura de una OC pagada a cuenta», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-la-factura-de-una-oc-pagada-a-cuenta/capturar.mjs horizontal
 *
 * Regla 24 (PR 434 y 472): lo que Tesorería pagó a cuenta de una OC es un anticipo del proveedor, y
 * la factura que Contabilidad registra después lo toma sola. Va detrás de
 * `como-pagar-a-cuenta-una-oc-sin-esperar-su-factura`, sobre el mismo banco: lee de su `caso.json` qué
 * OC quedó con dinero a cuenta y cuánto. Contabilidad registra su factura, con un número y un PDF
 * inventados aquí, por el total de la OC: el formulario dice antes cuánto descuenta y cuánto queda por
 * pagar, y en la lista la factura dice de qué OC salió el anticipo. Se declaran el total de la OC, lo
 * que queda a cuenta y lo que falta pagar; el RUC y los demás importes salen borrosos. Deja la factura
 * registrada: rehacer el banco (y el video de Tesorería) antes de otra corrida.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const FACTURA = 'F001-11431' // inventada: corta, para que no parezca un documento real
const anterior = join(dirname(fileURLToPath(import.meta.url)), '..', 'como-pagar-a-cuenta-una-oc-sin-esperar-su-factura', 'capturas', formato, 'caso.json')
let caso
try {
  caso = JSON.parse(readFileSync(anterior, 'utf8'))
} catch {
  throw new Error('Falta el caso del video de Tesorería: corre antes su capturar.mjs sobre este mismo banco.')
}
if (!/^[0-9a-f-]{36}$/.test(caso.oc)) throw new Error('El caso del video de Tesorería no trae una OC.')
const [OC, TOTAL] = enLaBaseDelBanco(
  `select public.nombre_de_oc(numero, referencia) || '|' || public.total_orden_compra(id)::numeric(12,2) from public.ordenes_compra_materiales where id = '${caso.oc}'`,
)
  .trim()
  .split('|')
const total = Number(TOTAL)
const QUEDA = Number(caso.queda)
const FALTA = Math.round((total - QUEDA) * 100) / 100
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: [
    { moneda: 'PEN', valor: total },
    { moneda: 'PEN', valor: QUEDA },
    { moneda: 'PEN', valor: FALTA },
  ],
  // El RUC del proveedor se llena solo en su campo: sale borroso, como todo RUC.
  tapar: (p) => p.locator('[data-tapar], #adq-ruc'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [total, QUEDA, FALTA] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Adquisiciones: la OC dice que tiene dinero a cuenta sin descontar.
await ir('/adquisiciones')
const fila = pagina.locator(`[data-orden="${OC}"]:visible, [data-orden-telefono="${OC}"]:visible`).first()
await fila.waitFor()
const sinDescontar = fila.locator('[data-sin-descontar]')
await sinDescontar.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Adquisiciones/ }), sin: cenido(sinDescontar) }, { arriba: fila })

// 2. El comprobante nuevo: al marcar la OC se llenan el proveedor y su RUC, y avisa lo pagado a cuenta.
await ir('/adquisiciones?vista=facturas#nuevo-comprobante')
const casilla = pagina.locator(`input[name="ordenes_compra"][value="${caso.oc}"]`)
await casilla.waitFor()
await casilla.check()
const aviso = pagina.locator('[data-anticipo-del-proveedor]')
await aviso.waitFor({ timeout: 15000 })
const marcada = pagina.locator('main label', { has: casilla }).first()
await tomar('02-oc', { orden: marcada, aviso }, { arriba: marcada })

// 3. Número, día, contado (vence el mismo día) y el total: el aviso dice cuánto descuenta y cuánto queda por pagar.
await pagina.locator('#adq-numero').fill(FACTURA)
await pagina.locator('#adq-emision').fill(hoy)
await pagina.locator('#adq-condicion').selectOption('CONTADO')
await pagina.locator('#adq-vencimiento').fill(hoy) // de contado vence el día de su emisión
await pagina.locator('#adq-total').fill(total.toFixed(2))
await pagina.locator('#adq-total').blur()
await aviso.filter({ hasText: /le quedan/ }).waitFor({ timeout: 10000 })
await tomar('03-total', { numero: pagina.locator('#adq-numero'), total: pagina.locator('#adq-total'), aviso: cenido(aviso) }, { arriba: pagina.locator('#adq-numero') })

// 4. El PDF de la factura, y registrar.
await pagina.locator('#adq-pdf').setInputFiles({
  name: 'factura-proveedor.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['FACTURA ELECTRONICA (documento de prueba)', `${FACTURA} · ${OC}`, 'Banco local de Metal Work: no es una factura real.']),
})
const archivo = pagina.getByText('factura-proveedor.pdf').first()
await archivo.waitFor()
await pagina.waitForTimeout(1500) // el detector termina de intentar leer el PDF
// Lo que el detector no pudo leer no pisa lo escrito; se vuelve a poner por si acaso.
if ((await pagina.locator('#adq-numero').inputValue()) !== FACTURA) await pagina.locator('#adq-numero').fill(FACTURA)
if (Number(await pagina.locator('#adq-total').inputValue()) !== total) await pagina.locator('#adq-total').fill(total.toFixed(2))
const registrar = pagina.getByRole('button', { name: 'Registrar comprobante' })
// El aviso del anticipo arriba y entero, bajo la barra: cortado, el OCR leía «S/» como un 5; y las fechas del
// formulario quedan fuera, que el OCR leía como un teléfono.
await pagina.locator('[data-anticipo-del-proveedor]').first().evaluate((e) => {
  e.scrollIntoView({ block: 'start' })
  window.scrollBy(0, -(document.querySelector('[data-barra-superior]')?.getBoundingClientRect().height ?? 80) - 16)
})
await pagina.waitForTimeout(300)
await tomar('04-registrar', { archivo: cenido(archivo), registrar })
await registrar.click()

// 5. Registrada: en la lista dice que descontó el anticipo y de qué OC salió. La factura que tomó antes
// parte de ese pago también lo dice: se busca la fila de esta.
const filaFactura = pagina.locator('main tr:visible', { hasText: FACTURA }).filter({ has: pagina.locator(`[data-anticipo-de="${OC}"]`) }).last()
await filaFactura.waitFor({ timeout: 30000 })
const enLista = filaFactura.locator(`[data-anticipo-de="${OC}"]`).first()
// El recuadro toma el renglón entero: la fecha y el monto del voucher van fuera del texto del anticipo, y el borde
// del recuadro cortaba «S/ 133.00» (la revisión lo leía como otro monto).
const renglonDelAnticipo = enLista.locator('xpath=ancestor::li[1]')
await tomar('05-registrada', { factura: cenido(filaFactura.getByText(FACTURA).first()), anticipo: cenido(renglonDelAnticipo) }, { arriba: filaFactura })

await cerrar()
console.log(`Capturas de ${formato} listas. ${FACTURA} descontó S/ ${QUEDA.toFixed(2)} a cuenta.`)
