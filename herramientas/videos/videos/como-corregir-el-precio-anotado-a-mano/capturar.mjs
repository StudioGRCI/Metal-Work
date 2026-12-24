/**
 * Las capturas de «Cómo corregir el precio anotado a mano», con la cuenta de prueba de Logística
 * (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-corregir-el-precio-anotado-a-mano/capturar.mjs horizontal
 *
 * PR 431: el precio que Logística fija en Valorización vale desde ese día aunque Almacén haya anotado otro
 * al ingresar; si la última compra fue con OC, manda la OC. Fuera de cámara, Almacén ingresa 4 pares de
 * escarpines sin OC y anota 118 «sin IGV», cuando ese precio ya traía el IGV (`scripts/almacen-de-prueba.mjs`,
 * con su sesión). En cámara, Logística escribe 118 «con IGV» y el sistema saca 100. Los cuatro importes son
 * inventados y se declaran; los demás salen borrosos. Rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { ingresoAMano, materialDelBanco, VENTANA } from '../../scripts/almacen-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'AE-AL-00010' // ESCARPINES CON LOGO PARA PLATAFORMAS, por par
const PARES = 4
const [ANOTADO, SIN_IGV] = [118, 100] // inventados: 118 con IGV son 100 sin IGV
const IMPORTES_DEL_VIDEO = [ANOTADO, SIN_IGV, PARES * ANOTADO, PARES * SIN_IGV]
const ORIGEN = 'Factura del proveedor: el precio ya tenía el IGV.'
const CON_OC = 'Base anticorrosiva epóxica gris' // de la demostración: llegó con su OC

const material = materialDelBanco(CODIGO)
if (material.saldo !== 0) throw new Error(`«${material.nombre}» ya tiene saldo: rehacer el banco antes de capturar.`)
ingresoAMano(material, PARES, 'Factura 0318', ANOTADO)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  montosInventados: IMPORTES_DEL_VIDEO.map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: IMPORTES_DEL_VIDEO })
const principal = pagina.locator('main')
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const v = pagina.locator(VENTANA)
// El campo entero: el rótulo, donde se escribe y lo que dice abajo (el `div` del rótulo solo dejaba el recuadro sobre el nombre).
const campo = (id) => v.locator(`#${id}`).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " space-y-1.5 ")][1]')
const sinCursor = () => pagina.evaluate(() => document.activeElement?.blur())

/** Valorización del almacén, buscando ese material. */
async function enValorizacion(nombre) {
  await ir(`/compras/valorizacion?q=${encodeURIComponent(nombre.toLowerCase())}`)
  const fila = principal.locator('tbody tr', { hasText: nombre }).first()
  await fila.waitFor()
  await pagina.mouse.move(0, 0)
  return fila
}

// 1. El material dice «anotada a mano», y ese precio es el que usa el costeo.
let fila = await enValorizacion(material.nombre)
const celda = (n) => fila.locator('td').nth(n)
const fijar = fila.getByRole('button', { name: 'Fijar precio' })
await tomar(
  '01-a-mano',
  {
    entrada: menu.getByRole('link', { name: /Valorización del almacén/ }),
    buscador: principal.getByRole('searchbox').or(principal.getByRole('textbox')).first(),
    compra: cenido(celda(2)),
    costeo: cenido(celda(4)),
    valor: cenido(celda(5)),
    fijar,
  },
  { arriba: principal.locator('h1') },
)

// 2. La ventana parte del precio anotado, sin IGV. Aquí ese precio ya traía el IGV.
await fijar.click()
await v.waitFor()
await sinCursor()
await tomar('02-ventana', { aMano: cenido(v.getByText(/anotada a mano al ingresar/)), precio: campo('val-precio') })

// 3. Con IGV: el sistema saca el que vale. Moneda, y de dónde sale.
await v.locator('[data-modo-del-precio]').selectOption({ label: 'Con IGV' })
await v.locator('#val-observacion').fill(ORIGEN)
await sinCursor()
const guardar = v.getByRole('button', { name: 'Fijar precio' })
await tomar('03-con-igv', {
  modo: v.locator('[data-modo-del-precio]'),
  equivale: cenido(v.getByText(/^Equivale a/)),
  moneda: campo('val-moneda'),
  origen: campo('val-observacion'),
  guardar,
})
await guardar.click()
await v.waitFor({ state: 'detached', timeout: 30000 })

// 4. Desde hoy el costeo usa el de Logística; el anotado a mano sigue a la vista.
fila = await enValorizacion(material.nombre)
await fila.getByText('Logística', { exact: true }).locator('visible=true').first().waitFor({ timeout: 20000 })
await tomar(
  '04-corregido',
  { compra: cenido(celda(2)), precio: cenido(celda(3)), costeo: cenido(celda(4)), valor: cenido(celda(5)), cambiar: fila.getByRole('button', { name: 'Cambiar' }) },
  { arriba: principal.locator('h1') },
)

// 5. Si la última compra fue con OC, manda la OC: la ventana lo avisa.
fila = await enValorizacion(CON_OC)
await tomar('05-con-oc', { compra: cenido(celda(2)) }, { arriba: principal.locator('h1') })
await fila.getByRole('button', { name: /Fijar precio|Cambiar/ }).click()
await v.waitFor()
await v.locator('#val-precio').fill('')
await sinCursor()
await tomar('06-manda-la-oc', { manda: v.locator('[data-manda-la-oc]') })

await cerrar()
console.log(`Capturas de ${formato} listas. Logística corrigió el precio de ${material.nombre}.`)
