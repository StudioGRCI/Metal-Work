/**
 * Las capturas de «Cómo anular una factura de compra mal registrada», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-anular-una-factura-de-compra-mal-registrada/capturar.mjs horizontal
 *
 * PR 473. Sale de la demostración tal como viene, sin sembrar nada: una factura de compra registrada, sin
 * pagos ni nota de crédito, que cubre una sola OC. Se busca en la base, porque la serie cambia. En cámara,
 * Contabilidad la anula con su motivo, la ve tachada en «Todas» y ve su OC entre las que esperan factura.
 * Al final abre, sin enviar nada, la de otra que ya tiene un pago. Los importes y los RUC salen borrosos.
 * Deja la factura anulada: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const MOTIVO = 'El proveedor la dio de baja y emitió otra.'

const [factura, orden] = enLaBaseDelBanco(
  `select a.numero_documento || '|' || o.numero
     from public.adquisiciones a join public.ordenes_compra_materiales o on o.id = a.orden_compra_id
    where a.tipo = 'FACTURA_COMPRA' and a.estado = 'REGISTRADA'
      and not exists (select 1 from public.notas_credito_compra n where n.adquisicion_id = a.id)
      and not exists (select 1 from public.pagos_adquisicion p where p.adquisicion_id = a.id and p.anulado_en is null)
    order by a.fecha_emision desc limit 1`,
).split('|')
if (!factura || !orden) throw new Error('No hay ninguna factura de compra registrada sin pagos: rehacer el banco antes de capturar.')

const sesion = await abrir({ video: import.meta.url, formato, cuenta: 'contabilidad', tapar: (p) => p.locator('[data-tapar], #adq-ruc') })
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { patron: `${IMPORTES}|${NUMEROS_LARGOS}|RUC \\d+` })
const principal = pagina.locator('main')
const titulo = principal.locator('h1')
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.locator('[role="dialog"]:not([data-nextjs-dialog])')
const sinCursor = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. Adquisiciones › Facturas.
await ir('/adquisiciones')
const pestana = principal.getByRole('link', { name: /^Facturas/ }).first()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Adquisiciones/ }), pestana }, { arriba: titulo })
await pestana.click()
await pagina.waitForURL((u) => u.searchParams.get('vista') !== null)
await pagina.waitForLoadState('networkidle')
const fila = principal.locator('tr', { has: pagina.locator(`[data-anular-factura="${factura}"]`) }).first()
await fila.waitFor()
const anular = fila.locator(`[data-anular-factura="${factura}"]`)
await tomar(
  '02-factura',
  { numero: cenido(fila.getByText(factura, { exact: true }).first()), corregir: fila.getByRole('button', { name: /Corregir/ }).or(fila.getByRole('link', { name: /Corregir/ })).first(), anular },
  { arriba: fila },
)

// 2. La ventana: qué va a pasar y el motivo.
await anular.click()
await ventana.waitFor()
const motivo = ventana.locator('textarea[name="motivo"]')
await motivo.fill(MOTIVO)
await sinCursor()
await tomar('03-ventana', { quePasa: ventana.locator('[data-que-pasa]'), motivo, confirmar: ventana.getByRole('button', { name: 'Anular', exact: true }) })
await ventana.getByRole('button', { name: 'Anular', exact: true }).click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
await pagina.waitForLoadState('networkidle')

// 3. Tachada en «Todas», y su OC espera la factura buena.
await ir('/adquisiciones?vista=facturas')
const tachada = principal.locator('tr', { hasText: factura }).first()
await tachada.getByText(MOTIVO).first().waitFor({ timeout: 30000 })
await tomar('05-tachada', { fila: tachada }, { arriba: tachada })
const espera = principal.locator('tr', { hasText: orden }).filter({ hasText: 'Espera su factura' }).first()
await espera.waitFor()
await tomar('06-espera', { orden: espera }, { arriba: espera })

// 4. La que ya tiene un pago: la ventana dice quién lo destraba y no pide motivo.
const otras = principal.locator('[data-anular-factura]:visible')
let traba = null
for (let i = 0; i < (await otras.count()) && !traba; i += 1) {
  await otras.nth(i).click()
  await ventana.waitFor()
  const aviso = ventana.getByText(/Todavía no se puede anular\..*[Pp]ago/).first()
  if (await aviso.isVisible()) traba = aviso
  else {
    await pagina.keyboard.press('Escape')
    await ventana.waitFor({ state: 'detached' })
  }
}
if (!traba) throw new Error('La demostración no trae ninguna factura con pagos: rehacer el banco.')
await sinCursor()
await tomar('07-pagada', { traba: cenido(traba) })

await cerrar()
console.log(`Capturas de ${formato} listas. Contabilidad anuló la ${factura}, de la ${orden}.`)
