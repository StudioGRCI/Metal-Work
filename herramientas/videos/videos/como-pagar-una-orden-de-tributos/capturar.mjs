/**
 * Las capturas de «Cómo pagar una orden de tributos», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-una-orden-de-tributos/capturar.mjs horizontal
 *
 * Tercero de los tres de la orden de pago de tributos (PR 413): va detrás del de Gerencia, que deja
 * en Tesorería la del IGV (S/ 3,450.00, inventado). Si no está, Contabilidad la emite y Gerencia la
 * aprueba fuera de cámara. En cámara, Tesorería la paga desde «BCP soles» con su número de operación
 * y su constancia (un PDF inventado), la ve en «Pagadas» y encuentra su egreso en la caja diaria.
 * Los demás importes de la caja salen borrosos.
 */
import { abrir, cerrar, enLaBaseDelBanco, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'
import { decidirFueraDeCamara, dentroDe, emitirFueraDeCamara, IGV, loQueDice, ordenDeTributo, VENTANA } from '../../scripts/tributos-de-prueba.mjs'

const formato = formatoPedido()
if (ordenDeTributo('IGV', 'PAGADA')) throw new Error('La orden del IGV ya está pagada en el banco: rehacer el banco antes de capturar.')
let numero = ordenDeTributo('IGV', 'POR_PAGAR')
if (!numero) {
  numero = ordenDeTributo('IGV', 'POR_APROBAR') || (await emitirFueraDeCamara(formato, IGV, 'IGV de noviembre'))
  await decidirFueraDeCamara(formato, numero)
}

const caja = enLaBaseDelBanco(
  `select id from cajas where activa and moneda = 'PEN' and nombre = 'BCP soles'
      and not exists (select 1 from cierres_caja k where k.caja_id = cajas.id and k.fecha >= current_date and k.anulado_en is null)`,
)
if (!caja) throw new Error('«BCP soles» no está abierta hoy en el banco: rehacer el banco antes de capturar.')

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: IGV.monto }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [IGV.monto] })
const v = pagina.locator(VENTANA)
const campo = (nombre) => v.locator(`[name="${nombre}"]`).locator('xpath=ancestor::*[.//label][1]')
const fila = pagina.locator(`[data-orden-tributo="${numero}"]`)

// 1. Tesorería › Pago de tributos: lo que Gerencia ya aprobó.
await ir('/tributos')
await fila.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Pago de tributos' }),
  pestana: pagina.locator('main').getByRole('link', { name: /^En Tesorería/ }),
})
await tomar('02-orden', {
  ...loQueDice(fila),
  vence: fila.locator('[data-vence]'),
  pagar: fila.locator(`[data-pagar-orden="${numero}"]`),
})

// 3. El pago: el día, la operación, la cuenta de la caja y la constancia.
await fila.locator(`[data-pagar-orden="${numero}"]`).click()
await v.waitFor()
await v.locator('input[name="operacion"]').fill('OP-4130')
await v.locator('select[name="caja_id"]').selectOption(caja)
await v.locator('input[name="archivo"]').setInputFiles({
  name: 'Constancia IGV de noviembre.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto([`CONSTANCIA DEL PAGO DE LA ORDEN ${numero}`, 'Documento de prueba del banco local de Metal Work.']),
})
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-pago', {
  titulo: v.locator('h2').first().locator('xpath=..'),
  fecha: campo('fecha_pago'),
  operacion: campo('operacion'),
  caja: campo('caja_id'),
  constancia: campo('archivo'),
  registrar: v.locator('button[type="submit"]'),
})

// 4. Pagada: con su día, su operación, su cuenta y su constancia.
await v.locator('button[type="submit"]').click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await ir('/tributos?ver=pagadas')
await fila.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('04-pagada', {
  pestana: pagina.locator('main').getByRole('link', { name: /^Pagadas/ }),
  ...loQueDice(fila),
  constancia: fila.getByRole('link', { name: /Constancia/ }),
  anular: fila.locator(`[data-anular-pago-orden="${numero}"]`),
})

// 5. La caja diaria: el egreso salió solo.
await ir(`/tesoreria/caja-diaria?fecha=${dentroDe(0)}&caja=${caja}`)
const egreso = pagina.locator('main tr', { hasText: `Pago de la orden ${numero}` }).first()
await egreso.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('05-caja', { egreso })

await cerrar()
console.log(`Capturas de ${formato} listas. Tesorería pagó la orden ${numero}.`)
