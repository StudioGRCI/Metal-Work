/**
 * Las capturas de «Cómo aprobar una orden de pago de tributos», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-aprobar-una-orden-de-pago-de-tributos/capturar.mjs horizontal
 *
 * Segundo de los tres de la orden de pago de tributos (PR 413): va detrás del de Contabilidad, que
 * deja por aprobar la del IGV (S/ 3,450.00, inventado). Si no está, Contabilidad la emite fuera de
 * cámara. En cámara, Gerencia la encuentra en «Por decidir», la revisa, abre «Rechazar» para mostrar
 * que pide el motivo (sin enviarlo) y la aprueba: queda en Tesorería, para el tercer video.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'
import { emitirFueraDeCamara, IGV, loQueDice, ordenDeTributo, VENTANA } from '../../scripts/tributos-de-prueba.mjs'

const formato = formatoPedido()
if (ordenDeTributo('IGV', 'POR_PAGAR') || ordenDeTributo('IGV', 'PAGADA')) {
  throw new Error('La orden del IGV ya está aprobada en el banco: rehacer el banco antes de capturar.')
}
const numero = ordenDeTributo('IGV', 'POR_APROBAR') || (await emitirFueraDeCamara(formato, IGV, 'IGV de noviembre'))

// Además de los importes, el ícono de «Reporte diario» del menú: la revisión lo lee como «$3».
const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  montosInventados: [{ moneda: 'PEN', valor: IGV.monto }],
  tapar: (p) =>
    p.locator('[data-tapar]').or(p.locator('nav[aria-label="Menú principal"] a').filter({ hasText: 'Reporte diario' }).locator('svg').first()),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [IGV.monto], patron: IMPORTES })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const v = pagina.locator(VENTANA)

// 1. Por decidir: la orden está entre lo que espera su decisión.
await ir('/por-decidir')
const grupo = pagina.locator('[data-grupo-por-decidir="tributos"]')
await grupo.waitFor()
const tarjeta = pagina.locator('nav[aria-label="Grupos por decidir"]').locator('visible=true').first().locator('a[href="#tributos"]')
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Por decidir/ }), tarjeta }, { arriba: pagina.locator('main h1') })

// 2. Su fila: qué se paga, cuándo vence y el botón que la abre.
const abrirla = grupo.getByRole('link', { name: /^Aprobar o rechazar/ })
await tomar('02-grupo', { que: cenido(grupo.locator('tr[data-por-decidir] td').first()), abrir: abrirla }, { arriba: grupo })

// 3. La orden: el monto, el vencimiento y la declaración.
await abrirla.click()
await pagina.waitForURL((u) => u.pathname === '/tributos')
const fila = pagina.locator(`[data-orden-tributo="${numero}"]`)
await fila.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await pagina.mouse.move(0, 0)
await tomar('03-orden', {
  ...loQueDice(fila),
  vence: fila.locator('[data-vence]'),
  declaracion: fila.getByRole('link', { name: /Declaración/ }),
  aprobar: fila.locator(`[data-aprobar-orden="${numero}"]`),
  rechazar: fila.locator(`[data-rechazar-orden="${numero}"]`),
})

// 4. «Rechazar» pide el motivo. Se escribe para mostrarlo y no se envía.
await fila.locator(`[data-rechazar-orden="${numero}"]`).click()
await v.waitFor()
await v.locator('textarea[name="motivo"]').fill('El monto no es el de la declaración.')
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-rechazar', { motivo: v.locator('textarea[name="motivo"]').locator('xpath=ancestor::*[.//label][1]'), ventana: v })
await v.getByRole('button', { name: 'Cancelar' }).click()
await v.waitFor({ state: 'hidden' })

// 5. «Aprobar»: la ventana repite qué se paga, cuánto y cuándo vence.
await fila.locator(`[data-aprobar-orden="${numero}"]`).click()
await v.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('05-aprobar', { ventana: v, confirmar: v.locator('button[type="submit"]') })

// 6. Aprobada: pasa a «En Tesorería».
await v.locator('button[type="submit"]').click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await ir('/tributos?ver=por-pagar')
await fila.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('06-en-tesoreria', { pestana: pagina.locator('main').getByRole('link', { name: /^En Tesorería/ }), ...loQueDice(fila) })

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia aprobó la orden ${numero}.`)
