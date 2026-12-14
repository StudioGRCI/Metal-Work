/**
 * Las capturas de «Cómo aprobar un recibo por honorarios del personal», con la cuenta de prueba de
 * Gerencia (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-aprobar-un-recibo-por-honorarios-del-personal/capturar.mjs horizontal
 *
 * Entrega 6 de Administración (PR 381). Fuera de cámara, RR. HH. marca a una persona de la
 * demostración con un RUC de prueba y un monto fijo INVENTADO de S/ 2,000.00, y carga su recibo
 * del mes. En cámara, Gerencia lo ve por aprobar con su monto fijo al lado, abre el recibo, lo
 * aprueba y lo ve pasar a «Por pagar». El RUC sale borroso. Sobre un banco recién preparado.
 */
import { abrir, cerrar, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { cargarRxh, marcarRxh, personaSinRxh, rucDePrueba } from '../../scripts/honorarios-de-prueba.mjs'

const formato = formatoPedido()
const MONTO = 2000 // inventado
const NETO = 1840
const RETENCION = 160
const NUMERO = 'E001-418'
const persona = personaSinRxh()

// Fuera de cámara: RR. HH. marca a la persona y carga su recibo.
const rrhh = await entrar('rrhh', formato)
await marcarRxh(rrhh, persona.id, { ruc: rucDePrueba('50418001'), monto: MONTO })
await cargarRxh(rrhh, persona.id, { numero: NUMERO })
await rrhh.contexto.close()
console.log(`  fuera de cámara: RR. HH. cargó el recibo ${NUMERO} de ${persona.nombre}`)

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  montosInventados: [{ moneda: 'PEN', valor: MONTO }, { moneda: 'PEN', valor: NETO }, { moneda: 'PEN', valor: RETENCION }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [MONTO, NETO, RETENCION] })

// 1. Recursos Humanos › Recibos del personal: lo que espera su aprobación.
await ir('/rrhh/recibos-por-honorarios?ver=por-aprobar')
await pagina.locator(`[data-aprobar-rxh="${NUMERO}"]`).waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Recibos del\s*personal/ }),
  pestana: pagina.locator('main').getByRole('link', { name: /^Por aprobar/ }),
})

// 2. El recibo: su monto al lado del fijo, el PDF, «Aprobar» y «Observar».
const caja = pagina.locator('main').getByText(`Recibo ${NUMERO}`, { exact: false }).locator('xpath=ancestor::*[.//*[@data-aprobar-rxh]][1]')
await pagina.mouse.move(0, 0)
await tomar('02-recibo', {
  recibo: caja,
  monto: caja.getByText('su monto fijo').locator('xpath=..'),
  pdf: caja.getByRole('link', { name: /Recibo/ }).or(caja.getByRole('button', { name: /^Recibo/ })).first(),
  aprobar: pagina.locator(`[data-aprobar-rxh="${NUMERO}"]`),
  observar: pagina.locator(`[data-observar-rxh="${NUMERO}"]`),
})

// 3. «Aprobar»: la ventana dice qué se aprueba.
await pagina.locator(`[data-aprobar-rxh="${NUMERO}"]`).click()
const v = pagina.getByRole('dialog')
await v.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-aprobar', { ventana: v, confirmar: v.locator('button[type="submit"]') })

// 4. Aprobado: pasa a «Por pagar», y Tesorería recibe el aviso.
await v.locator('button[type="submit"]').click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await ir('/rrhh/recibos-por-honorarios?ver=por-pagar')
const pagar = pagina.locator('main').getByText(`Recibo ${NUMERO}`, { exact: false }).first()
await pagar.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('04-por-pagar', {
  pestana: pagina.locator('main').getByRole('link', { name: /^Por pagar/ }),
  recibo: pagar.locator('xpath=ancestor::*[contains(@class,"rounded")][1]'),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia aprobó el recibo ${NUMERO}.`)
