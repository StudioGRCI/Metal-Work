/**
 * Las capturas de «Cómo pagar el recibo por honorarios del personal», con la cuenta de prueba de
 * Tesorería (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-el-recibo-por-honorarios-del-personal/capturar.mjs horizontal
 *
 * Entrega 6 de Administración (PR 381). Fuera de cámara, RR. HH. marca a una persona de la
 * demostración con un RUC de prueba y un monto fijo INVENTADO de S/ 2,000.00 y carga su recibo, y
 * Gerencia lo aprueba. En cámara, Tesorería lo ve en «Personal de la casa», paga el neto
 * (S/ 1,840.00) desde una cuenta de la caja con su voucher y lo ve en «Pagados». RUC y cuentas
 * salen borrosos. Sobre un banco recién preparado.
 */
import { abrir, cerrar, enLaBaseDelBanco, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { aprobarRxh, cargarRxh, marcarRxh, PDF_DE_PRUEBA, personaSinRxh, rucDePrueba } from '../../scripts/honorarios-de-prueba.mjs'

const formato = formatoPedido()
const MONTO = 2000 // inventado
const NETO = 1840
const RETENCION = 160
const NUMERO = 'E001-419'
const persona = personaSinRxh()

// Fuera de cámara: RR. HH. carga el recibo y Gerencia lo aprueba.
const rrhh = await entrar('rrhh', formato)
await marcarRxh(rrhh, persona.id, { ruc: rucDePrueba('50419001'), monto: MONTO })
await cargarRxh(rrhh, persona.id, { numero: NUMERO })
await rrhh.contexto.close()
const gerencia = await entrar('gerencia', formato)
await aprobarRxh(gerencia, NUMERO)
await gerencia.contexto.close()
console.log(`  fuera de cámara: RR. HH. cargó y Gerencia aprobó el recibo ${NUMERO}`)

const caja = enLaBaseDelBanco(
  `select id from cajas where activa and moneda = 'PEN' and fecha_inicio <= current_date
      and not exists (select 1 from cierres_caja k where k.caja_id = cajas.id and k.fecha >= current_date and k.anulado_en is null)
    order by nombre limit 1`,
)
if (!caja) throw new Error('No hay una cuenta de la caja en soles abierta hoy.')

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: MONTO }, { moneda: 'PEN', valor: NETO }, { moneda: 'PEN', valor: RETENCION }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [MONTO, NETO, RETENCION] })
const fila = pagina.locator(`li[data-rxh="${NUMERO}"]`)
const campo = (v, nombre) => v.locator(`[name="${nombre}"]`).locator('xpath=ancestor::*[.//label][1]')

// 1. Tesorería › Recibos por honorarios › Personal de la casa.
await ir('/tesoreria/recibos-por-honorarios?de=personal')
await fila.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Recibos por\s*honorarios/ }),
  pestana: pagina.locator('main').getByRole('link', { name: 'Personal de la casa' }),
})

// 2. El recibo aprobado: el neto, la cuenta de la persona y «Registrar pago».
await pagina.mouse.move(0, 0)
await tomar('02-recibo', {
  recibo: fila,
  neto: fila.getByText(/retención del 8/).locator('xpath=..'),
  pagar: fila.locator(`[data-pagar-rxh="${NUMERO}"]`),
})

// 3. El pago: el día, la operación, la cuenta de la caja y el voucher.
await fila.locator(`[data-pagar-rxh="${NUMERO}"]`).click()
const v = pagina.getByRole('dialog')
await v.waitFor()
await v.locator('input[name="operacion"]').fill('OP-41900')
await v.locator('select[name="caja_id"]').selectOption(caja)
await v.locator('input[name="archivo"]').setInputFiles({ name: `Voucher ${NUMERO}.pdf`, mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA(`VOUCHER DEL PAGO DEL RECIBO ${NUMERO}`) })
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-pago', {
  titulo: v.locator('h2').first().locator('xpath=..'),
  fecha: v.locator('[name="fecha_pago"]').locator('xpath=ancestor::div[contains(@class,"grid")][1]'),
  caja: campo(v, 'caja_id'),
  voucher: campo(v, 'archivo'),
  registrar: v.locator('button[type="submit"]'),
})

// 4. Pagado: queda en «Pagados», con su voucher.
await v.locator('button[type="submit"]').click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await ir('/tesoreria/recibos-por-honorarios?de=personal&ver=pagados')
let pagados = pagina.locator('main').getByRole('link', { name: /^Pagados/ })
if (!(await fila.count())) {
  await pagados.click()
  await pagina.waitForLoadState('networkidle')
  pagados = pagina.locator('main').getByRole('link', { name: /^Pagados/ })
}
await fila.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('04-pagado', { pestana: pagados, recibo: fila })

await cerrar()
console.log(`Capturas de ${formato} listas. Tesorería pagó el recibo ${NUMERO}.`)
