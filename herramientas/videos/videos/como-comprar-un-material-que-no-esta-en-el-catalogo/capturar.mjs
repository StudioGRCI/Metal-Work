/**
 * Las capturas de «Cómo comprar un material que no está en el catálogo», con la cuenta de
 * prueba de Logística (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-comprar-un-material-que-no-esta-en-el-catalogo/capturar.mjs horizontal
 *
 * Sale de la demostración tal como viene. Logística abre una OC directa, baja por la lista de
 * materiales con su barra (el pedido del 2026-12-02: la barra no respondía), busca un material
 * que no está, lo da de alta ahí mismo con su categoría y su unidad, y queda elegido en la
 * línea. La orden no se emite: el video termina con el material puesto. Deja un material nuevo
 * por revisar en Almacén: es el que revisa `como-revisar-un-material-nuevo-de-logistica`, que va
 * después sobre el mismo banco.
 *
 * El material es inventado. Las capturas salen con las barras de desplazamiento a la vista
 * (`barras`), porque una de ellas es la tarea.
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const BUSCA = 'lona impermeable'
const MATERIAL = 'Lona impermeable para furgón'
const CATEGORIA = 'Accesorios'
const UNIDAD = 'M · Metro'
const PROVEEDOR = 'FERRETERÍA INDUSTRIAL SAN JORGE E.I.R.L.'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  barras: true,
  // Los importes de las otras órdenes y el RUC de los proveedores no son de esta tarea. En la
  // lista, la medida «5/8» se lee «S/8» y un decimal como un importe: esos renglones salen borrosos.
  tapar: (p) =>
    p
      .locator('main :not(:has(*)):not([data-objetivo] *)')
      .filter({ hasText: /S\/\s*-?\d|US\$\s*-?\d|RUC\s*\d/ })
      .or(p.locator('[role="dialog"] [role="option"]').filter({ hasText: /[5S]\/\s?\d|\d\.\d{2}/ })),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Órdenes de compra: la OC directa y, al lado, «Nuevo material».
await ir('/compras/ordenes')
const nueva = pagina.getByRole('button', { name: /Nueva OC directa/ })
const nuevoMaterial = pagina.getByRole('button', { name: 'Nuevo material' })
await nueva.waitFor()
await tomar('01-ordenes', { entrada: menu.getByRole('link', { name: 'Órdenes de compra' }), nueva, nuevoMaterial })

// 2. La orden, con su proveedor y su motivo, y la lista de materiales abierta.
await nueva.click()
const orden = pagina.getByRole('dialog', { name: /orden de compra directa/i })
await orden.waitFor()
await orden.locator('#ocd-proveedor').click()
await pagina.getByRole('option', { name: PROVEEDOR }).first().click()
await orden.locator("#ocd-motivo").fill('Lona para cubrir la carga del furgón de muestra.')
// El subtotal dice «S/ 0.00» hasta que hay precio, y este video no pone precios: no se muestra.
const subtotal = orden.getByText(/^Subtotal sin IGV/)
await subtotal.evaluate((el) => (el.style.visibility = 'hidden'))
const campo = orden.locator('[id^="ocd-mat-"]').first()
await campo.scrollIntoViewIfNeeded()
await campo.click()
const lista = orden.getByRole('listbox')
await lista.waitFor()
const panel = lista.locator('xpath=..')
await tomar('02-lista', { campo, lista: panel }, { arriba: orden.getByText(/^Materiales ·/) })

// 3. La barra de la lista: se presiona y se arrastra con el ratón, y la lista sigue abierta.
const caja = await lista.boundingBox()
const x = caja.x + caja.width - 6
await pagina.mouse.move(x, caja.y + 24)
await pagina.mouse.down()
await pagina.waitForTimeout(150)
await pagina.mouse.move(x, caja.y + 150, { steps: 10 })
await pagina.mouse.up()
await pagina.waitForTimeout(200)
if (!(await lista.isVisible()) || (await lista.evaluate((el) => el.scrollTop)) < 100) {
  console.error('La barra de la lista no bajó: ¿está el arreglo del PR 328 en esta rama?')
  process.exit(1)
}
// Dónde quedó la barra, para resaltarla: no es un elemento de la página.
await pagina.evaluate(
  ({ x, y, alto }) => {
    const marca = document.createElement('div')
    marca.id = 'marca-barra'
    marca.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:26px;height:${alto}px;pointer-events:none;z-index:99`
    document.body.appendChild(marca)
  },
  { x: caja.x + caja.width - 22, y: caja.y, alto: caja.height },
)
await tomar('03-barra', { barra: pagina.locator('#marca-barra'), lista: panel }, { arriba: orden.getByText(/^Materiales ·/) })
await pagina.locator('#marca-barra').evaluate((el) => el.remove())

// 4. Se busca y no está: la misma lista ofrece darlo de alta con lo escrito.
const buscar = orden.getByRole('searchbox')
await buscar.fill(BUSCA)
const alta = orden.getByRole('button', { name: `Darlo de alta «${BUSCA}»` })
await alta.waitFor()
await tomar('04-no-esta', { buscar, alta }, { arriba: orden.getByText(/^Materiales ·/) })

// 5. La ventana del material: nombre, categoría y unidad.
await alta.click()
const ventana = pagina.getByRole('dialog', { name: 'Material nuevo' })
await ventana.waitFor()
await ventana.getByLabel('Nombre').fill(MATERIAL)
await ventana.getByLabel('Categoría').selectOption({ label: CATEGORIA })
await ventana.getByLabel('Unidad').selectOption({ label: UNIDAD })
const darDeAlta = ventana.getByRole('button', { name: 'Dar de alta el material' })
await tomar('05-material-nuevo', {
  nombre: ventana.locator('#mn-descripcion'),
  categoria: ventana.locator('#mn-categoria'),
  unidad: ventana.locator('#mn-unidad'),
  darDeAlta,
})

// 6. Queda en el catálogo y elegido en la línea; la orden sigue abierta, sin emitir.
await darDeAlta.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
const aviso = orden.getByText('quedó en el catálogo y elegido en esta línea')
await aviso.waitFor({ timeout: 20000 })
if (!(await campo.innerText()).includes(MATERIAL)) {
  console.error('El material nuevo no quedó elegido en la línea de la orden.')
  process.exit(1)
}
await tomar('06-en-la-linea', { campo, aviso }, { arriba: orden.getByText(/^Materiales ·/) })

// 7. La cantidad, en su unidad, y lo que falta de la orden.
const cantidad = orden.locator('[id^="ocd-cant-"]').first()
await cantidad.fill('24')
await cantidad.blur()
await tomar('07-cantidad', { cantidad, campo }, { arriba: orden.getByText(/^Materiales ·/) })

await cerrar()
console.log(`Capturas de ${formato} listas. Logística dio de alta «${MATERIAL}».`)
