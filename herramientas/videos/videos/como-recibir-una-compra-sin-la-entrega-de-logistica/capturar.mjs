/**
 * Las capturas de «Cómo recibir una compra sin la entrega de Logística», con la cuenta de prueba de
 * Almacén (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-recibir-una-compra-sin-la-entrega-de-logistica/capturar.mjs horizontal
 *
 * Regla 18 del plan de áreas conectadas (entrega 3), en «Avisa»: la compra llegó al almacén, pero
 * Logística todavía no marcó su entrega. Almacén la recibe igual, con la guía y un motivo corto; el
 * material entra al kardex y a Logística le queda el pendiente, con aviso.
 *
 * Sobre un banco recién preparado: la demostración trae OC aprobadas, por recoger y sin la entrega de
 * Logística; se toma la primera. Se detiene si ya no ofrece «Recibir». Deja la compra recibida: rehacer el
 * banco antes de otra corrida. Después va «Cómo revisar una compra que Almacén recibió sin tu
 * entrega» (Logística), que parte de esta recepción.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
// La OC sale del banco: la primera que Control de compras ofrece «Recibir» sin la entrega de Logística
// (o la que se pida con OC=…). El número no va escrito aquí: la serie es la misma de producción.
let OC = process.env.OC ?? ''
const GUIA = 'GR-0458'
const MOTIVO = 'El proveedor dejó la compra en el almacén.'

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'almacen',
  tapar: (p) => p.locator('[data-tapar]'),
})
// Los importes de la compra no son de esta tarea: van borrosos. También la medida del disco
// («1/8"»), que la revisión lee como un importe.
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\d+\\/\\d+"` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  // 1. Control de compras: la OC aprobada que Logística no marcó como entregada ofrece «Recibir».
  if (!OC) {
    await ir('/almacen/compras?vista=pendientes')
    await principal.locator('h1').waitFor()
    OC = (await principal.locator('[data-recibir-sin-entrega]').first().getAttribute('data-recibir-sin-entrega', { timeout: 20000 }).catch(() => '')) ?? ''
    if (!OC) {
      console.error('Ninguna OC ofrece «Recibir» sin la entrega de Logística: corre esta captura sobre un banco recién preparado.')
      process.exit(1)
    }
  }
  await ir(`/almacen/compras?vista=pendientes&q=${encodeURIComponent(OC)}`)
  const recibir = principal.locator(`[data-recibir-sin-entrega="${OC}"]`).first()
  if (!(await recibir.count())) {
    console.error(`La ${OC} ya no ofrece «Recibir»: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  const fila = principal.locator(`tr[data-compra="${OC}"]`).first()
  const nota = principal.locator('[data-espera-entrega]').first()
  const entrada = menu.getByRole('link', { name: /^Control de compras/ })
  await tomar('01-lista', { entrada, oc: cenido(fila.getByText(OC, { exact: true }).first()) }, { arriba: principal.locator('h1') })
  await tomar('02-fila', { nota: cenido(nota), recibir }, { arriba: fila })

  // 2. La ventana dice qué falta y de quién, y pide el motivo junto al botón.
  await recibir.click()
  const ventana = principal.locator('form[id^="recibir-"]').or(pagina.locator('form[id^="recibir-"]')).first()
  await ventana.waitFor()
  const aviso = ventana.locator('[data-seguir-sin-esperar]')
  await tomar('03-ventana', { aviso })
  await ventana.locator('[id^="doc-"]').first().fill(GUIA)
  const motivo = ventana.locator('input[name="motivo_para_seguir"]')
  await motivo.fill(MOTIVO)
  await motivo.blur()
  await tomar('04-motivo', { guia: ventana.locator('[id^="doc-"]').first(), motivo, cantidades: ventana.locator('input[name^="cantidad_"]').first() })
  const enviar = ventana.locator('button[type="submit"]').last()
  await tomar('05-enviar', { motivo, enviar })

  // 3. Recibida: el material entra al kardex y la fila lo dice.
  await enviar.click()
  const verde = principal.locator(`[data-recibido-sin-entrega="${OC}"]`).first()
  await verde.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(600)
  await tomar('06-recibida', { verde: cenido(verde) }, { arriba: principal.locator(`tr[data-compra="${OC}"]`).first() })

  // 4. En el Dashboard, «Te toca» cuenta lo que hiciste seguir; lleva a «Entre áreas», con su motivo,
  // hasta que Logística lo revise.
  await ir('/')
  const enTeToca = principal.locator('a[href="/entre-areas#hiciste-seguir"]').first()
  await enTeToca.waitFor({ timeout: 20000 })
  await tomar('07-te-toca', { fila: enTeToca }, { arriba: principal.locator('h1').first() })
  await enTeToca.click()
  await pagina.waitForURL(/entre-areas/)
  const seguir = principal.locator('[data-tu-parte="hiciste"]').or(principal.locator('[data-tu-parte]').filter({ hasText: 'Hiciste seguir' })).first()
  await seguir.waitFor({ timeout: 20000 })
  const suFila = seguir.locator('tr[data-entre-areas]').filter({ hasText: OC }).first()
  await tomar('08-hiciste-seguir', { lista: seguir.locator('h2, h3').first(), fila: suFila }, { arriba: seguir })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. La ${OC} quedó recibida sin la entrega de Logística.`)
