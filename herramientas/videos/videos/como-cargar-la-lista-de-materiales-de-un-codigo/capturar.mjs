/**
 * Las capturas de «Cómo cargar la lista de materiales de un código», con la cuenta de prueba
 * de Diseño e Ingeniería (`diseno.local@metalwork.test`) en el banco local. Desde el
 * 2026-12-07 (#355) el colaborador de Diseño ya no tiene «Gestión de materiales»: la lista la
 * carga Diseño e Ingeniería.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cargar-la-lista-de-materiales-de-un-codigo/capturar.mjs horizontal
 *
 * Pide un banco recién preparado: el código de la demostración tiene que estar «Sin lista».
 *
 * Diseño entra a «Gestión de materiales», abre un código sin lista, agrega dos líneas
 * del catálogo, corrige la cantidad de una y ve la lista contra lo comprado y lo salido. Al
 * final consulta el catálogo «Materiales».
 *
 * No sale ningún monto: la lista de materiales no trae precios. Se tapa solo la medida
 * «5/8"» de un perno de la demostración, que la revisión lee como un monto en soles.
 */
import { abrir, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { alBorde } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'FUL_CM_N3_10_26/43' // de la demostración: el furgón de la OT 0003-2026, sin lista
const LINEAS = [
  { busca: 'plancha a36 1/4', material: /^PLANCHA A36 1\/4"/, cantidad: '6', observacion: 'Para el piso del furgón.' },
  { busca: 'angulo de 1/4" x 2', material: /^ANGULO DE 1\/4" X 2"/, cantidad: '10', observacion: 'Refuerzos de los laterales.' },
]
const CORREGIDA = '8'
const enlace = `/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}&vista=materiales`

// La medida «5/8"» de un perno de la demostración se lee como un monto («S/8»): se tapa ese trozo.
const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno', tapar: (p) => p.locator('[data-tapar]') })
const tomar = tapando(pagina, tomarEntera, { patron: '5/8' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (id, raiz = pagina) => raiz.locator(`#${id}`).locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const tarjetaTitulada = (titulo) =>
  pagina.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')

// 1. En Gestión de materiales, el código sin lista.
await ir('/diseno/materiales?ver=sin')
const fila = pagina.locator(`a[data-codigo="${CODIGO}"]`).first()
await fila.waitFor()
if (!(await fila.getByText('Sin lista').count())) {
  console.error(`El código ${CODIGO} ya tiene lista: este video pide un banco recién preparado.`)
  process.exit(1)
}
await tomar('01-gestion', { entrada: menu.getByRole('link', { name: 'Gestión de materiales' }), fila: fila.locator('xpath=ancestor::li[1]') })

// 2. El material se busca en el catálogo, por parte del nombre o del código.
await ir(enlace)
const formulario = pagina.locator('form').filter({ has: pagina.locator('#material-nueva') })
await formulario.waitFor()
const elegir = async (linea) => {
  await pagina.locator('#material-nueva').click()
  await pagina.keyboard.type(linea.busca)
  const opcion = pagina.locator('#material-nueva-lista [role=option]').filter({ hasText: linea.material }).first()
  await opcion.waitFor()
  return opcion
}
const conPlano = async () => {
  if ((await pagina.locator('#plano-nueva option').count()) > 1) await pagina.locator('#plano-nueva').selectOption({ index: 1 })
}
const primera = LINEAS[0]
const opcion = await elegir(primera)
await alBorde(formulario) // las pestañas de la ficha se quedan pegadas bajo la barra
await tomar('02-buscar', { buscar: campo('material-nueva'), opcion })
await opcion.click()

// 3. Cuánto, de qué plano sale y para qué va.
await pagina.fill('#cantidad-nueva', primera.cantidad)
await conPlano()
await pagina.fill('#observacion-nueva', primera.observacion)
const agregar = formulario.getByRole('button', { name: 'Agregar a la lista', exact: true })
await alBorde(formulario) // las pestañas de la ficha se quedan pegadas bajo la barra
await tomar('03-linea', { cantidad: campo('cantidad-nueva'), plano: campo('plano-nueva'), observacion: campo('observacion-nueva'), agregar })
await agregar.click()
await pagina.getByText('Material agregado a la lista.').waitFor({ timeout: 30000 })

// Fuera de cámara, una línea más, igual que la primera.
for (const linea of LINEAS.slice(1)) {
  await (await elegir(linea)).click()
  await pagina.fill('#cantidad-nueva', linea.cantidad)
  await conPlano()
  await pagina.fill('#observacion-nueva', linea.observacion)
  await formulario.getByRole('button', { name: 'Agregar a la lista', exact: true }).click()
  await pagina.getByText(linea.observacion).first().waitFor({ timeout: 30000 })
}

// 4. La lista del código: cada línea trae su lápiz para corregirla y su tacho para quitarla.
const lista = pagina.getByText(primera.observacion).first().locator('xpath=ancestor::table[1]')
await lista.waitFor()
await ir(enlace)
await lista.waitFor()
const linea = lista.locator('tbody tr').filter({ hasText: primera.observacion }).first()
const corregir = linea.getByRole('button', { name: /^Corregir / })
const quitar = linea.getByRole('button', { name: /^Quitar / })
await alBorde(lista) // las pestañas de la ficha se quedan pegadas bajo la barra
await tomar('04-lista', { lista, corregir, quitar })

// 5. Corregir: la misma ficha, en una ventana.
await corregir.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const cantidad = ventana.locator('input[name="cantidad"]')
await cantidad.fill(CORREGIDA)
const guardar = ventana.getByRole('button', { name: 'Guardar', exact: true })
await tomar('05-corregir', { cantidad: cantidad.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]'), guardar })
await guardar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })

// 6. La lista contra lo comprado y lo salido.
await ir(enlace)
const contra = tarjetaTitulada('La lista contra lo comprado y lo salido')
await contra.waitFor()
await alBorde(contra) // las pestañas de la ficha se quedan pegadas bajo la barra
await tomar('06-contra', { contra })

// 7. El catálogo «Materiales».
await ir('/materiales')
const buscador = pagina.getByPlaceholder('Nombre o código del material')
await buscador.waitFor()
await buscador.fill('plancha a36')
const tabla = pagina.locator('main table').first()
await tabla.getByText(/^PLANCHA A36/).first().waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const filas = tabla.locator('tbody tr')
await tomar('07-catalogo', { entrada: menu.getByRole('link', { name: 'Materiales', exact: true }), buscador, fila: filas.first(), nuevo: pagina.getByRole('button', { name: 'Nuevo material' }) })

await cerrar()
console.log(`Capturas de ${formato} listas. Diseño cargó ${LINEAS.length} materiales en ${CODIGO} y corrigió una cantidad a ${CORREGIDA}.`)
