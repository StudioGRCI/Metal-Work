/**
 * Las capturas de «Cómo autorizar los insumos de un RQ», con la cuenta de prueba de Diseño
 * (`diseno.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-autorizar-los-insumos-de-un-rq/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. Fuera de cámara (`sembrar.mjs`), el supervisor de Producción pide
 * 60 KG de electrodos para una unidad cuyo metrado dice 45 y escribe por qué hace falta. En cámara,
 * Diseño lo ve en «Insumos por autorizar», lee el sustento y lo autoriza. Deja el insumo autorizado en
 * el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { sembrar } from './sembrar.mjs'

const formato = formatoPedido()
const s = await sembrar()
const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'diseno',
  tapar: (p) =>
    p.locator(':is(main, [role="dialog"]) :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d|\d\.\d\d x|\d\/\d"/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Por dónde se entra: «Insumos por autorizar», con su aviso.
await ir('/requerimientos/metrado')
const pedido = pagina.locator('main').locator(`:is(article, li, section, div)`, { hasText: s.numero }).filter({ has: pagina.getByRole('button', { name: 'Autorizar' }) }).last()
await pedido.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Insumos por autorizar/ }) })

// 2. El pedido: qué área, qué unidad y quién pidió.
await tomar('02-pedido', { numero: cenido(pedido.getByText(s.numero, { exact: true }).first()), area: cenido(pedido.getByText(/^Producción · /)) }, { arriba: pedido })

// 3. Lo que pasa del metrado y el sustento de quien pidió.
const insumo = pedido.getByText(/^Ítem 1 · /).first()
const cuenta = pedido.getByText(/Diseño metró 45 KG/)
const sustento = pedido.getByText(/^Sustento:/)
await tomar('03-sustento', { insumo: cenido(insumo), cuenta: cenido(cuenta), sustento: cenido(sustento) }, { arriba: pedido })

// 4. Los dos botones.
const autorizar = pedido.getByRole('button', { name: 'Autorizar', exact: true })
const no = pedido.getByRole('button', { name: 'No autorizar', exact: true })
await tomar('04-botones', { autorizar, no }, { arriba: pedido })

// 5. No autorizar pide una nota (se muestra, no se envía).
await no.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const nota = ventana.locator('textarea[name="nota"]')
await nota.fill('Pide solo lo que falta del metrado y vuelve a sustentar el resto.')
await nota.blur()
await tomar('05-nota', { nota })
await ventana.getByRole('button', { name: 'Cancelar' }).click()
await ventana.waitFor({ state: 'detached' })

// 6. Autorizar: el pedido sale de la lista.
await autorizar.click()
await pagina.getByText('Nada espera tu visto').waitFor({ timeout: 20000 })
await tomar('06-autorizado', { aviso: cenido(pagina.getByText(/Insumo autorizado/)), vacio: cenido(pagina.getByText('Nada espera tu visto')) })

await s.cerrar()
await cerrar()
console.log(`Capturas de ${formato} listas. Diseño autorizó el insumo de ${s.numero}.`)
