/**
 * Las capturas de «Cómo armar la lista de materiales y fijar la merma», con la
 * cuenta de prueba de Diseño e Ingeniería (`diseno.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-armar-la-lista-de-materiales-y-fijar-la-merma/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado y, sobre él, `como-subir-los-planos-y-los-dxf-de-un-codigo`
 * y las etapas Habilitado y Ensamblaje con fecha: parte del código de la OT 0006-2026
 * con su plano 001 y sin lista de materiales. Si ya la tiene, se detiene y lo dice.
 *
 * En cámara, Diseño agrega materiales del catálogo de la demostración a la lista
 * del código y fija la merma de la OT. Cantidades, merma y textos son inventados.
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { alBorde } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'VSC_SR_O4_11_26/45' // de los datos de demostración del banco: el código de la OT 0006-2026
const OT = '0006-2026'
const LINEAS = [
  { busca: 'plancha a36 1/4', material: /^PLANCHA A36 1\/4"/, cantidad: '6', observacion: 'Para el piso de la tolva.' },
  { busca: 'angulo de 1/4" x 2', material: /^ANGULO DE 1\/4" X 2"/, cantidad: '10', observacion: 'Refuerzos de los laterales.' },
]
const MERMA = { porcentaje: '8', motivo: 'Recortes de plancha del piso y de los largueros.' }
const enlace = `/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}&vista=materiales`

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (id) => pagina.locator(`#${id}`).locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const tarjetaTitulada = (titulo) =>
  pagina.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')

// 1. En Gestión de materiales, el código sin lista.
await ir('/diseno/materiales?ver=sin')
const fila = pagina.locator(`a[data-codigo="${CODIGO}"]`).first()
await fila.waitFor()
if (!(await fila.getByText('Sin lista').count())) {
  console.error(`El código ${CODIGO} ya tiene lista: corre antes los videos de planos y de etapas sobre un banco recién preparado.`)
  process.exit(1)
}
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Gestión de materiales' }), fila: fila.locator('xpath=ancestor::li[1]') })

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
const primera = LINEAS[0]
const opcion = await elegir(primera)
await alBorde(formulario) // las pestañas de la ficha se quedan pegadas bajo la barra
await tomar('02-buscar', { buscar: campo('material-nueva'), opcion })
await opcion.click()

// 3. Cuánto, de qué plano sale y para qué va.
await pagina.fill('#cantidad-nueva', primera.cantidad)
await pagina.locator('#plano-nueva').selectOption({ index: 1 })
await pagina.fill('#observacion-nueva', primera.observacion)
const agregar = formulario.getByRole('button', { name: 'Agregar a la lista', exact: true })
await alBorde(formulario) // las pestañas de la ficha se quedan pegadas bajo la barra
await tomar('03-linea', { cantidad: campo('cantidad-nueva'), plano: campo('plano-nueva'), observacion: campo('observacion-nueva'), agregar })
await agregar.click()
const aviso = pagina.getByText('Material agregado a la lista.')
await aviso.waitFor({ timeout: 30000 })

// Fuera de cámara, una línea más, igual que la primera.
for (const linea of LINEAS.slice(1)) {
  await (await elegir(linea)).click()
  await pagina.fill('#cantidad-nueva', linea.cantidad)
  await pagina.locator('#plano-nueva').selectOption({ index: 1 })
  await pagina.fill('#observacion-nueva', linea.observacion)
  await formulario.getByRole('button', { name: 'Agregar a la lista', exact: true }).click()
  await pagina.getByText(linea.observacion).first().waitFor({ timeout: 30000 })
}

// 4. La lista del código: contra ella se mira lo que se compra y lo que sale del almacén.
const lista = pagina.getByText(LINEAS[0].observacion).first().locator('xpath=ancestor::table[1]')
await lista.waitFor()
await ir(enlace)
await lista.waitFor()
await alBorde(lista) // las pestañas de la ficha se quedan pegadas bajo la barra
await tomar('04-lista', { lista })

// 5. La merma, en la OT: Órdenes de trabajo, la OT y su pestaña Materiales.
await ir('/ordenes')
const enlaceOt = pagina.locator('a[href^="/ordenes/"]').filter({ hasText: new RegExp(`^${OT}$`) }).first()
await enlaceOt.waitFor()
const ruta = await enlaceOt.getAttribute('href')
await ir(`${ruta}?vista=materiales`)
const merma = tarjetaTitulada('Merma de material')
await merma.waitFor()
const fijar = merma.getByRole('button', { name: 'Fijar merma' })
await tomar('05-merma', { merma, fijar }, { arriba: merma })

// 6. El porcentaje y cómo se evaluó.
await fijar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await pagina.fill('#merma-porcentaje', MERMA.porcentaje)
await pagina.fill('#merma-motivo', MERMA.motivo)
const guardar = ventana.getByRole('button', { name: 'Guardar merma' })
await tomar('06-ventana', { porcentaje: campo('merma-porcentaje'), motivo: campo('merma-motivo'), guardar })
await guardar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })

// 7. Fijada: queda quién la fijó y cuándo, y el costeo la aplica.
await merma.getByText(MERMA.motivo).waitFor({ timeout: 30000 })
await tomar('07-fijada', { merma }, { arriba: merma })

await cerrar()
console.log(`Capturas de ${formato} listas. Código ${CODIGO}: ${LINEAS.length} materiales y merma de ${MERMA.porcentaje} %.`)
