/**
 * Las capturas de «Cómo recibir lo que devuelve el taller», con la cuenta de prueba de Almacén
 * (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-recibir-lo-que-devuelve-el-taller/capturar.mjs horizontal
 *
 * PR 431: lo devuelto se elige entre todas las entregas de ese material que no volvieron enteras, y entra
 * con el precio con que salió. La demostración trae una entrega de thinner acrílico, de hoy; fuera de
 * cámara queda otra de hace cinco días (`scripts/almacen-de-prueba.mjs`), para que haya que elegir. En
 * cámara vuelven 2 galones de los 4 de esa. Rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, enLaBaseDelBanco } from '../../scripts/captura.mjs'
import { materialDelBanco, seEntrego, VENTANA, yaHabia } from '../../scripts/almacen-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'THI-ACR' // Thinner acrílico
const PLACA = 'C4L-118'
const SALIERON = 4
const VUELVEN = 2
const VALE = 'Vale de devolución 012'

const material = materialDelBanco(CODIGO)
const cuantos = (tipo, y = 'true') =>
  Number(enLaBaseDelBanco(`select count(*) from public.movimientos_materiales where material_id = '${material.id}' and tipo = '${tipo}' and ${y}`))
if (cuantos('INGRESO', 'devolucion_de is not null')) throw new Error('El thinner ya tiene una devolución: rehacer el banco antes de capturar.')
if (!cuantos('SALIDA')) throw new Error('La demostración no trae la entrega de thinner acrílico: rehacer el banco.')
if (cuantos('SALIDA') === 1) {
  yaHabia(material, 10, 12)
  seEntrego(material, SALIERON, PLACA, 'Luis Torres', 5)
}
const habia = materialDelBanco(CODIGO).saldo

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'almacen' })
const principal = pagina.locator('main')
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const v = pagina.locator(VENTANA)
// El campo entero: el rótulo, donde se escribe y lo que dice abajo (el `div` del rótulo solo dejaba el recuadro sobre el nombre).
const campo = (id) => v.locator(`#${id}`).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " space-y-1.5 ")][1]')
const sinCursor = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. Kardex › «Registrar ingreso».
await ir('/almacen/kardex')
const registrar = principal.getByRole('button', { name: 'Registrar ingreso' })
await tomar('01-kardex', { entrada: menu.getByRole('link', { name: /^Kardex/ }), registrar }, { arriba: principal.locator('h1') })

// 2. El material, y que es una devolución: se va el precio y aparece la entrega.
await registrar.click()
await v.waitFor()
await v.locator('#ing-material').fill('thinner acr')
await v.getByRole('list', { name: 'Del catálogo' }).getByRole('button', { name: new RegExp(CODIGO) }).click()
await v.locator('#ing-origen').selectOption('DEVOLUCION')
await v.locator('[data-entregas-para-devolver="2"]').waitFor({ timeout: 30000 })
await sinCursor()
await tomar('02-devolucion', { material: campo('ing-material'), tipo: campo('ing-origen'), entrega: campo('ing-devolucion') })

// 3. De qué entrega vuelve.
await v.locator('#ing-devolucion').click()
const opcion = pagina.locator('[role="option"]', { hasText: PLACA })
await opcion.waitFor()
await tomar('03-entregas', { lista: pagina.getByRole('listbox'), opcion })
await opcion.click()

// 4. Cuánto vuelve y con qué documento.
await v.locator('#ing-cantidad').fill(String(VUELVEN))
await v.locator('#ing-doc').fill(VALE)
await sinCursor()
await tomar('04-cuanto', {
  cantidad: campo('ing-cantidad'),
  documento: campo('ing-doc'),
  entrega: campo('ing-devolucion'),
  precio: cenido(v.getByText(/Entra con el precio con que salió/)),
  confirmar: v.getByRole('button', { name: 'Confirmar ingreso' }),
})
await v.getByRole('button', { name: 'Confirmar ingreso' }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
if (materialDelBanco(CODIGO).saldo !== habia + VUELVEN) throw new Error(`El saldo del thinner no subió ${VUELVEN} galones.`)

// 5. El Kardex, con el filtro de ese material: la devolución con su documento.
await ir(`/almacen/kardex?material=${material.id}`)
const historial = principal.locator('#historial')
const fila = historial.locator('tbody tr', { hasText: VALE }).first()
await fila.waitFor()
await pagina.mouse.move(0, 0)
await tomar(
  '05-en-el-kardex',
  { fila, saldo: cenido(fila.locator('td').last()), salio: historial.locator('tbody tr', { hasText: 'Luis Torres' }).first() },
  { arriba: historial },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Volvieron ${VUELVEN} de ${SALIERON} galones de ${material.nombre}.`)
