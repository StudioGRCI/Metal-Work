/**
 * Las capturas de «Cómo autorizar los insumos de un RQ», con la cuenta de prueba de Requerimientos
 * (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-autorizar-los-insumos-de-un-rq/capturar.mjs horizontal
 *
 * Desde la migración 20261203400000 el visto a lo que se pasa del metrado lo da Requerimientos, y
 * Diseño solo consulta: este video reemplaza al que se hizo para Diseño.
 *
 * Fuera de cámara (`sembrar.mjs`), el supervisor de Producción pide 60 KG de electrodos para una
 * unidad cuyo metrado dice 45, escribe por qué hace falta, y Requerimientos valida el pedido. En
 * cámara, Requerimientos lo ve en «Insumos por autorizar», lee el sustento y lo autoriza. Deja el
 * insumo autorizado en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { sembrar } from './sembrar.mjs'

const formato = formatoPedido()
const s = await sembrar()
const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'requerimientos',
  tapar: (p) =>
    p.locator(':is(main, [role="dialog"]) :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d|\d\.\d\d x|\d\/\d"/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const entrada = menu.getByRole('link', { name: /Insumos por autorizar/ })

// 1. En sus requerimientos, el aviso de lo que espera su visto; y la entrada del menú.
await ir('/requerimientos')
const aviso = pagina.locator('main [data-esperan-tu-visto]')
await aviso.waitFor()
await pagina.waitForLoadState('networkidle')
await tomar('01-aviso', { aviso, entrada })

// 2. La bandeja. El pedido: qué área, qué unidad y qué puesto pidió.
await ir('/requerimientos/metrado')
const pedido = pagina.locator(`main [data-rq="${s.numero}"]`).filter({ has: pagina.getByRole('button', { name: 'Autorizar', exact: true }) })
await pedido.waitFor()
await pagina.waitForLoadState('networkidle')
await tomar(
  '02-pedido',
  { numero: cenido(pedido.getByText(s.numero, { exact: true }).first()), area: cenido(pedido.getByText(/^Producción · /)), pidio: cenido(pedido.locator('[data-pidio]'), { margenVertical: 2 }) },
  { arriba: pedido },
)

// 3. Lo que pasa del metrado y el sustento de quien pidió.
const insumo = pedido.getByText(/^Ítem 1 · /).first()
const cuenta = pedido.getByText(/Diseño metró 45 KG/)
// La línea entera del sustento, no solo su rótulo: el recuadro ceñido a «Sustento:» tapaba el texto.
const sustento = pedido.getByText(/^Sustento:/).locator('xpath=..')
// Renglones apretados: con el margen de siempre, cada recuadro cruzaba el renglón vecino.
const justo = { margenVertical: 2 }
await tomar('03-sustento', { insumo: cenido(insumo, justo), cuenta: cenido(cuenta, justo), sustento: cenido(sustento, justo) }, { arriba: pedido })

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

// 6. Autorizar: el pedido lo dice en su sitio, y abajo queda con su recorrido.
await autorizar.click()
const hecho = pagina.locator(`main [data-decidida="${s.numero}"]`).getByRole('status').filter({ hasText: /Ítem 1 autorizado/ })
await hecho.waitFor({ timeout: 20000 })
const yaAutorizado = pagina.locator(`main [data-ya-autorizados] [data-rq="${s.numero}"]`)
await yaAutorizado.waitFor({ timeout: 20000 })
await pagina.waitForLoadState('networkidle')
await tomar('06-autorizado', { aviso: cenido(hecho), ya: yaAutorizado })

await s.cerrar()
await cerrar()
console.log(`Capturas de ${formato} listas. Requerimientos autorizó el insumo de ${s.numero}.`)
