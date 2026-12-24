/**
 * Las capturas de «Cómo recibir lo que falta de una compra», con la cuenta de prueba de Almacén
 * (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-recibir-lo-que-falta-de-una-compra/capturar.mjs horizontal
 *
 * PR 423: lo que faltó de una compra que trajo el conductor se recibe después contra la misma OC, en el
 * Control de compras. Sale de la demostración tal como viene, sin sembrar nada: la OC de la base
 * anticorrosiva que el conductor dejó en almacén y nadie validó. En cámara, Almacén cuenta 7 de 10, la
 * valida con su observación, sigue el enlace del aviso y recibe los 3 que faltaban. Los importes salen
 * borrosos. Deja la OC recibida entera: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { materialDelBanco, VENTANA } from '../../scripts/almacen-de-prueba.mjs'

const formato = formatoPedido()
const MATERIAL = 'PIN-BASE' // «Base anticorrosiva epóxica gris», de la demostración
const FALTARON = 3
const GUIA = 'GR-0458'
const GUIA_DEL_RESTO = 'GR-0463'

// La OC sale del banco: el número no va escrito aquí, porque la serie de la demostración es la de producción.
const [oc, dejado] = enLaBaseDelBanco(
  `select o.numero || '|' || i.cantidad::numeric(14,0)
     from public.ingresos_pendientes_almacen i
     join public.ordenes_compra_materiales o on o.id = i.orden_compra_id
     join public.orden_compra_material_detalles d on d.id = i.orden_compra_detalle_id
     join public.materiales m on m.id = d.material_id
    where i.estado = 'PENDIENTE' and m.codigo = '${MATERIAL}' and i.cantidad > ${FALTARON} order by o.numero limit 1`,
).split('|')
if (!oc) throw new Error('No hay ninguna compra de base anticorrosiva por validar: rehacer el banco antes de capturar.')
const LLEGARON = Number(dejado) - FALTARON
const QUE_FALTO = `Llegaron ${LLEGARON} galones; el proveedor manda ${FALTARON} más en la tarde.`

const sesion = await abrir({ video: import.meta.url, formato, cuenta: 'almacen', tapar: (p) => p.locator('[data-tapar]') })
const { pagina, ir } = sesion
// Los importes de la compra no son de esta tarea: van borrosos.
const tomar = tapando(pagina, sesion.tomar)
const principal = pagina.locator('main')
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const sinCursor = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. Kardex › «Ingresos por validar»: lo que dejó el conductor.
await ir('/almacen/kardex')
const bandeja = principal.locator('#por-validar')
const compra = bandeja.locator('form', { hasText: oc })
await compra.waitFor()
const titulo = bandeja.getByText(/^Ingresos por validar/).first()
await tomar(
  '01-por-validar',
  { entrada: menu.getByRole('link', { name: /^Kardex/ }), titulo, oc: cenido(compra.locator('h3')) },
  { arriba: principal.locator('h1') },
)

// 2. Llegó menos: la cantidad, qué faltó y la guía.
const llego = compra.locator('input[name^="cantidad_"]').first()
await llego.fill(String(LLEGARON))
const falto = compra.locator('textarea[name^="observacion_"]').first()
await falto.waitFor()
await falto.fill(QUE_FALTO)
const guia = compra.locator('input[name="documento"]')
await guia.fill(GUIA)
await sinCursor()
const validar = compra.getByRole('button', { name: 'Validar con observación' })
await tomar('02-llego-menos', { llego, falto, guia, validar }, { arriba: titulo })

// 3. El aviso dice dónde se recibe lo que falta.
await validar.click()
const aviso = principal.getByRole('status').filter({ hasText: /Cuando llegue lo que falta, recíbelo en el Control de compras/ }).first()
await aviso.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const enlace = aviso.getByRole('link', { name: 'Control de compras' })
await tomar('03-aviso', { aviso: cenido(aviso), enlace }, { arriba: principal.locator('h1') })

// 4. Control de compras: la misma OC, con lo que falta.
await enlace.click()
await pagina.waitForURL((u) => u.pathname === '/almacen/compras' && u.searchParams.get('q') === oc, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const fila = principal.locator(`tr[data-compra="${oc}"]`).first()
const recibir = principal.locator(`[data-recibir-sin-entrega="${oc}"][data-ya-recibida]`).first()
await recibir.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar(
  '04-control',
  {
    pendientes: principal.getByRole('link', { name: /^Pendientes/ }).first(),
    parte: fila.getByText('Llegó una parte', { exact: true }).locator('visible=true').first(),
    nota: cenido(fila.getByText(/Cuando llegue lo que falta, recíbelo aquí/).locator('visible=true').first()),
    recibir,
  },
  { arriba: principal.getByRole('link', { name: /^Pendientes/ }).first() },
)

// 5. La ventana: cuánto llegó y con qué guía. Trae puesto lo que falta.
await recibir.click()
const v = pagina.locator(VENTANA)
await v.waitFor()
const documento = v.locator('input[name="documento"]')
await documento.fill(GUIA_DEL_RESTO)
await sinCursor()
await tomar('05-ventana', {
  titulo: cenido(v.locator('h2').first()),
  falta: cenido(v.getByText(/^Faltan llegar/).first()),
  cantidad: v.locator('input[name^="cantidad_"]').first(),
  documento,
  misma: cenido(v.getByText('Entra contra esta misma orden, con su precio.')),
  enviar: v.getByRole('button', { name: 'Recibir', exact: true }),
})

// 6. Completa: la fila ya no dice que falta.
await v.getByRole('button', { name: 'Recibir', exact: true }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
const verde = principal.locator(`[data-recibido-sin-entrega="${oc}"]`).first()
await verde.getByText(/recibido/i).waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await pagina.mouse.move(0, 0)
await tomar(
  '06-llego',
  { material: fila.getByText('Llegó', { exact: true }).locator('visible=true').first(), verde: cenido(verde) },
  { arriba: principal.getByRole('link', { name: /^Pendientes/ }).first() },
)

// 7. Y en el Kardex, los dos ingresos de la misma compra, con el filtro de ese material.
await ir(`/almacen/kardex?material=${materialDelBanco(MATERIAL).id}`)
const historial = principal.locator('#historial')
const primero = historial.locator('tbody tr', { hasText: GUIA }).first()
const segundo = historial.locator('tbody tr', { hasText: GUIA_DEL_RESTO }).first()
await segundo.waitFor()
await pagina.mouse.move(0, 0)
await tomar('07-kardex', { segundo, primero }, { arriba: historial })

await cerrar()
console.log(`Capturas de ${formato} listas. Almacén recibió la ${oc} en dos viajes: ${LLEGARON} y ${FALTARON}.`)
