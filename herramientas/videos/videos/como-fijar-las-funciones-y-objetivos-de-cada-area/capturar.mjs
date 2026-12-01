/**
 * Las capturas de «Cómo fijar las funciones y objetivos de cada área», con la
 * cuenta de prueba de Recursos Humanos (`rrhh.local@metalwork.test`) en el
 * banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-fijar-las-funciones-y-objetivos-de-cada-area/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`): la
 * corrida registra funciones y objetivos de verdad y no se borran.
 *
 * Fuera de cámara (`scripts/escenario-informe.mjs`): el administrador ya puso
 * como responsables de Almacén y Logística a sus cuentas.
 *
 * En cámara, RR. HH. hace su trabajo de verdad: abre «Funciones y objetivos»,
 * entra a Almacén, registra dos objetivos (con su meta y su peso, que suman
 * 100 %) y dos funciones del MOF, y vuelve a la lista, donde Almacén sale
 * «Listo».
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { ALMACEN, sembrar } from '../../scripts/escenario-informe.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}

const s = await sembrar()
// El organigrama de la lista trae nombres de personas: el video no los muestra, salen borrosos.
const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  tapar: (p) => p.locator('main td', { hasText: /\(organigrama:/ }),
})
const main = pagina.locator('main')
const ventana = pagina.getByRole('dialog')
const esperar = () => pagina.waitForLoadState('networkidle')
const tarjeta = (titulo) => main.getByText(titulo, { exact: true }).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]')

// 1. La lista de áreas: el menú, Almacén sin registrar.
await ir('/rrhh/objetivos')
const menu = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Funciones y objetivos/ })
const filaAlmacen = main.locator('tr', { hasText: 'Almacén' }).first()
await tomar('01-lista', { menu, fila: filaAlmacen }, { arriba: main.locator('h1') })

// 2. Entra a Almacén: todavía sin nada.
await main.getByRole('link', { name: /^Almacén/ }).first().click()
await pagina.waitForURL(/area=ALM/)
await esperar()
await tomar('02-area', { objetivo: main.getByRole('button', { name: 'Agregar objetivo' }), funcion: main.getByRole('button', { name: 'Agregar función' }) }, { arriba: main.locator('h1') })

// 3. El primer objetivo: la ventana llena, antes de registrar.
const [o1, o2] = ALMACEN.objetivos
async function registrarObjetivo(o, nombre) {
  await main.getByRole('button', { name: 'Agregar objetivo' }).click()
  await ventana.waitFor()
  await ventana.getByLabel('Objetivo').fill(o.texto)
  await ventana.getByLabel(/Cómo se mide/).fill(o.indicador)
  await ventana.getByLabel('Se busca').selectOption(o.sentido)
  await ventana.getByLabel('Se mide en').selectOption(o.unidad)
  await ventana.getByLabel('Meta del mes').fill(String(o.meta))
  await ventana.getByLabel(/Peso en el área/).fill(String(o.peso))
  const boton = ventana.getByRole('button', { name: 'Registrar' })
  if (nombre) await tomar(nombre, { meta: ventana.getByLabel('Meta del mes'), peso: ventana.getByLabel(/Peso en el área/), boton })
  await boton.click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  await esperar()
  await main.getByText(o.texto).first().waitFor()
}
await registrarObjetivo(o1, '03-ventana-objetivo')
await registrarObjetivo(o2, null)
await tomar('04-objetivos', { tabla: tarjeta('Objetivos del mes'), pesos: cenido(main.getByText(/suman 100 %/).first()) }, { arriba: main.locator('h1') })

// 4. Las funciones del MOF.
const [f1, f2] = ALMACEN.funciones
async function registrarFuncion(f, nombre) {
  await main.getByRole('button', { name: 'Agregar función' }).click()
  await ventana.waitFor()
  await ventana.getByLabel('Función').fill(f.texto)
  const boton = ventana.getByRole('button', { name: 'Registrar' })
  if (nombre) await tomar(nombre, { campo: ventana.getByLabel('Función'), boton })
  await boton.click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  await esperar()
  await main.getByText(f.texto).first().waitFor()
}
await registrarFuncion(f1, '05-ventana-funcion')
await registrarFuncion(f2, null)
await tomar('06-funciones', { tabla: tarjeta('Funciones del MOF') }, { arriba: tarjeta('Funciones del MOF') })

// 5. La base lo tiene: la pantalla no dice «listo» sin haberlo hecho.
const [{ n }] = await s.consulta(
  `select count(*)::int as n from public.area_objetivos o join public.areas a on a.id = o.area_id where a.codigo = 'ALM' and o.retirado_desde is null`,
)
if (n !== 4) throw new Error(`Almacén debería tener 4 renglones y tiene ${n}.`)
const [{ informes }] = await s.consulta(`select count(*)::int as informes from public.informes_mensuales i join public.areas a on a.id = i.area_id where a.codigo = 'ALM'`)
if (informes !== 1) throw new Error('El informe de Almacén no se abrió al registrar.')

// 6. De vuelta a la lista: Almacén, «Listo».
await ir('/rrhh/objetivos')
const lista = main.locator('tr', { hasText: 'Almacén' }).first()
await lista.getByText('Listo').waitFor()
await tomar('07-lista', { fila: lista }, { arriba: main.locator('h1') })

await s.cerrar()
await cerrar()
console.log(`Capturas de ${formato} listas.`)
