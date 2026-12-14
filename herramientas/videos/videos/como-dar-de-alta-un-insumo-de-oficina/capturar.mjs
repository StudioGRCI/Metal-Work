/**
 * Las capturas de «Cómo dar de alta un insumo de oficina», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-dar-de-alta-un-insumo-de-oficina/capturar.mjs horizontal
 *
 * Entrega 3 de Administración (PR 376): la base de insumos de oficina, aparte de la de planta.
 * Administración busca primero el insumo para no repetirlo, no lo encuentra, lo da de alta con su
 * tipo, categoría y unidad, y la base le pone el código ADM-<tipo>-<categoría>-<número>. Deja el
 * insumo en el banco: rehacerlo antes de otra corrida (el script se para si ya existe).
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NOMBRE = 'Engrapadora de 50 hojas'
const BUSQUEDA = 'engrapadora'

if (enLaBaseDelBanco(`select count(*) from materiales where descripcion = '${NOMBRE}'`) !== '0') {
  throw new Error(`«${NOMBRE}» ya está en el banco: rehacer el banco antes de capturar.`)
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'administracion' })

// 1. Compras de oficina › Insumos de oficina.
await ir('/requerimientos/insumos-de-oficina')
const titulo = pagina.getByRole('heading', { name: 'Insumos de oficina' })
await titulo.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Insumos de oficina' }),
  cuantos: cenido(pagina.getByText(/insumos en la base de Administración/)),
  tipos: pagina.locator('main').getByRole('link', { name: /^Todos \(/ }).locator('xpath=..'),
})

// 2. Buscar antes de crear: no está.
const buscador = pagina.getByRole('searchbox', { name: 'Buscar un insumo' })
await buscador.fill(BUSQUEDA)
await pagina.waitForURL((u) => u.searchParams.get('q') === BUSQUEDA, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const vacio = pagina.getByText('Ningún insumo coincide')
await vacio.waitFor()
await buscador.blur()
await tomar('02-buscar', {
  buscador,
  vacio: vacio.locator('xpath=ancestor::td[1]'),
  nuevo: pagina.locator('[data-nuevo-insumo-de-oficina]'),
})

// 3. Nuevo insumo: nombre, tipo, categoría y unidad.
await pagina.locator('[data-nuevo-insumo-de-oficina]').click()
const ventana = pagina.locator('[data-formulario-insumo-de-oficina]')
await ventana.waitFor()
await ventana.locator('#io-descripcion').fill(NOMBRE)
await ventana.locator('#io-tipo').selectOption('UTL')
await ventana.locator('#io-categoria').selectOption({ label: 'Escritorio' })
const unidad = ventana.locator('#io-unidad')
const und = await unidad.locator('option', { hasText: /^UND/ }).first().getAttribute('value')
await unidad.selectOption(und)
await unidad.blur()
const campo = (id) => ventana.locator(`#${id}`).locator('xpath=ancestor::*[.//label][1]')
await tomar('03-formulario', {
  nombre: campo('io-descripcion'),
  tipo: ventana.locator('#io-tipo').locator('xpath=ancestor::div[contains(@class,"grid")][1]'),
  unidad: campo('io-unidad'),
  registrar: ventana.getByRole('button', { name: 'Registrar insumo' }),
})

// 4. Queda en la base con su código.
await ventana.getByRole('button', { name: 'Registrar insumo' }).click()
const aviso = pagina.locator('p[role="status"]', { hasText: 'quedó en tu base con el código' })
await aviso.waitFor({ timeout: 30000 })
const codigo = enLaBaseDelBanco(`select codigo from materiales where descripcion = '${NOMBRE}'`)
if (!/^ADM-UTL-ESC-\d{3}$/.test(codigo)) throw new Error(`El código del insumo nuevo no es el esperado: ${codigo}`)
const fila = pagina.locator(`tr[data-insumo-de-oficina="${codigo}"]`)
await fila.waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('04-codigo', {
  aviso,
  fila,
  codigo: cenido(fila.getByText(codigo, { exact: true })),
})

// 5. «Sumar del catálogo», para el que Almacén ya tiene.
await ir('/requerimientos/insumos-de-oficina')
await pagina.locator('[data-sumar-del-catalogo]').click()
const sumar = pagina.locator('[data-formulario-sumar-insumo]')
await sumar.waitFor()
await tomar('05-catalogo', {
  ventana: sumar.locator('xpath=ancestor::*[@role="dialog"][1]'),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Administración dio de alta ${NOMBRE} con el código ${codigo}.`)
