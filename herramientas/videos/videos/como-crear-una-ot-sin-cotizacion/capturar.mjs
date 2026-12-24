/**
 * Las capturas de «Cómo crear una OT sin cotización» (PR 392), con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-crear-una-ot-sin-cotizacion/capturar.mjs horizontal
 *
 * Corre solo, con cualquier banco: en cámara, Administración registra una reparación INVENTADA de
 * una unidad de la demostración, hecha en el sistema. Se detiene si esa reparación ya tiene su OT.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { alBorde, enUnMes, LO_QUE_NO_SE_MUESTRA } from '../../scripts/ordenes-de-prueba.mjs'

const CLIENTE = 'AGROINDUSTRIAS LA JOYA S.A.'
const UNIDAD = 'G9K-284'
const TRABAJO = 'Reparación de las barandas y cambio del piso de la plataforma'

const formato = formatoPedido()
if (enLaBaseDelBanco(`select count(*) from public.ordenes_trabajo where descripcion = '${TRABAJO}'`) !== '0') {
  throw new Error('Esa reparación ya tiene su OT: rehaz el banco con preparar.sh antes de otra corrida.')
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { patron: LO_QUE_NO_SE_MUESTRA })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const quieto = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}
const campoDe = (id) => pagina.locator(id).locator('xpath=ancestor::div[contains(@class,"space-y")][1]')
const elegir = async (id, buscar) => {
  await pagina.locator(id).click()
  const opcion = pagina.locator('[role="option"]', { hasText: buscar }).first()
  const busca = pagina.getByRole('searchbox')
  if (await busca.count()) await busca.first().fill(buscar)
  await opcion.click()
}

// 1. Órdenes de trabajo: «Orden sin cotización».
await ir('/ordenes')
const sinCotizacion = pagina.locator('main a[href="/ordenes/nueva"]').first()
await sinCotizacion.waitFor()
await tomar('01-lista', {
  entrada: menu.getByRole('link', { name: /^Órdenes de trabajo/ }),
  boton: sinCotizacion,
}, { arriba: pagina.locator('main').first() })

// 2. El cliente y la unidad.
await sinCotizacion.click()
await pagina.waitForURL(/\/ordenes\/nueva/)
await pagina.locator('[data-numero-de-la-ot]').waitFor({ timeout: 30000 })
const numero = (await pagina.locator('[data-numero-de-la-ot]').innerText()).trim()
await elegir('#cliente_id', CLIENTE)
await elegir('#unidad_id', UNIDAD)
await quieto()
await tomar('02-cliente', {
  cliente: pagina.locator('#cliente_id'),
  unidad: pagina.locator('#unidad_id'),
}, { arriba: pagina.locator('main').first() })

// 3. El trabajo y la fecha de entrega.
await pagina.locator('#tipo_trabajo').selectOption('REPARACION')
await pagina.locator('#descripcion').fill(TRABAJO)
await pagina.locator('#fecha_entrega_comprometida').fill(enUnMes(20))
await quieto()
await alBorde(pagina.getByText('Trabajo a realizar', { exact: true }).first(), 90)
await tomar('03-trabajo', {
  tipo: campoDe('#tipo_trabajo'),
  descripcion: campoDe('#descripcion'),
  entrega: campoDe('#fecha_entrega_comprometida'),
})

// 4. El documento: ya viene «Crearla en el sistema», con su número.
await alBorde(pagina.getByText('El documento de la OT', { exact: true }).first(), 90)
await tomar('04-documento', {
  sistema: pagina.locator('input[name="modo"][value="sistema"]').locator('xpath=ancestor::label[1]'),
  numero: cenido(pagina.locator('[data-numero-de-la-ot]'), { margenVertical: -4 }),
  ficha: cenido(pagina.locator('[data-ficha-en-blanco]')),
})

// 5. Registrar.
const registrar = pagina.locator('[data-registrar-orden]')
await pagina.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
await tomar('05-registrar', { registrar })

// 6. La OT, en borrador y con su PDF.
await registrar.click()
const quedo = pagina.locator('[data-orden-registrada]')
await quedo.waitFor({ timeout: 60000 })
await pagina.waitForLoadState('networkidle')
await quieto()
await tomar('06-borrador', {
  // Con el margen de siempre, el recuadro corta el número que va arriba, en la ruta de la página.
  numero: cenido(pagina.locator('main h1').first(), { margenVertical: -6 }),
  quedo: cenido(quedo),
  pdf: cenido(pagina.getByText(`MW-OT-${numero}.pdf`, { exact: true }).first(), { margenVertical: -4 }),
}, { arriba: pagina.locator('main').first() })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración registró la OT ${numero}.`)
