/**
 * Las capturas de «Cómo confirmar la unidad de un material», con la cuenta de prueba de Almacén
 * (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-confirmar-la-unidad-de-un-material/capturar.mjs horizontal
 *
 * PR 431: el catálogo trae materiales cuya unidad nadie confirmó («UND por confirmar»), y la confirma
 * Almacén al contarlos o al ingresarlos. Los tres materiales son del catálogo del banco; fuera de cámara
 * solo quedan contados 3 rollos de manguera, de antes (`scripts/almacen-de-prueba.mjs`). En cámara: cuenta el thinner en
 * galones, ingresa aceite en galones, y pasa la manguera de rollos a metros contando 0 primero. Deja las
 * tres unidades confirmadas: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { materialDelBanco, proveedoresDePrueba, VENTANA, yaContado } from '../../scripts/almacen-de-prueba.mjs'

const formato = formatoPedido()
const CONTADO = { codigo: 'PQ-PT-LQ-TH-00001', cuanto: 12, unidad: 'Galón (GAL)' } // GALON DE THINNER
const INGRESADO = { codigo: 'SL-AC-HI-15-0002', busca: 'aceite sae 15w', cuanto: 10, unidad: 'Galón (GAL)', guia: 'GR-0472' } // ACEITE SAE 15W-40 MOBIL
const CON_SALDO = { codigo: 'SN-MG-PL-NE-00001', habia: 3, cuanto: 300, unidad: 'Metro (M)' } // MANGUERA NEUMATICA 6MM (ROLLO 100M)

const [contado, ingresado, conSaldo] = [CONTADO, INGRESADO, CON_SALDO].map((m) => materialDelBanco(m.codigo))
for (const m of [contado, ingresado, conSaldo]) {
  if (!m.porConfirmar) throw new Error(`«${m.nombre}» ya tiene su unidad confirmada: rehacer el banco antes de capturar.`)
}
if (conSaldo.saldo === 0) yaContado(conSaldo, CON_SALDO.habia)
proveedoresDePrueba()

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'almacen' })
const principal = pagina.locator('main')
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const v = pagina.locator(VENTANA)
// El campo entero: el rótulo, donde se escribe y lo que dice abajo (el `div` del rótulo solo dejaba el recuadro sobre el nombre).
const campo = (id) => v.locator(`#${id}`).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " space-y-1.5 ")][1]')
const sinCursor = () => pagina.evaluate(() => document.activeElement?.blur())

/** Inventario por familia, buscando ese material. */
async function enElInventario(m) {
  await ir(`/almacen/inventario?q=${encodeURIComponent(m.nombre.toLowerCase())}`)
  const fila = principal.locator(`tr[data-material="${m.codigo}"]`)
  await fila.waitFor()
  await pagina.mouse.move(0, 0)
  return { fila, duda: fila.locator('[data-unidad-por-confirmar]') }
}
async function guardarConteo(motivo) {
  await v.locator('#conteo-motivo').fill(motivo)
  await sinCursor()
}
async function enviarConteo() {
  await v.getByRole('button', { name: 'Guardar conteo' }).click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  await pagina.waitForLoadState('networkidle')
}

// 1. En Inventario por familia, el material que dice «por confirmar».
const thinner = await enElInventario(contado)
const enlace = thinner.duda.getByRole('link')
await tomar(
  '01-por-confirmar',
  { entrada: menu.getByRole('link', { name: 'Inventario por familia' }), duda: cenido(thinner.duda, { margenVertical: -4 }), enlace },
  { arriba: principal.locator('h1') },
)

// 2. Se cuenta y se dice en qué: el conteo la confirma.
await enlace.click()
await v.waitFor()
await v.locator('#conteo-unidad').selectOption({ label: CONTADO.unidad })
await v.locator('#conteo-cantidad').fill(String(CONTADO.cuanto))
await guardarConteo('Conteo del estante de pinturas.')
await tomar('02-conteo', {
  unidad: campo('conteo-unidad'),
  cantidad: campo('conteo-cantidad'),
  motivo: campo('conteo-motivo'),
  guardar: v.getByRole('button', { name: 'Guardar conteo' }),
})
await enviarConteo()

// 3. Confirmada: el saldo ya está en galones.
const listo = await enElInventario(contado)
if (await listo.duda.count()) throw new Error('El thinner sigue con la unidad por confirmar.')
await tomar(
  '03-confirmada',
  { nombre: cenido(listo.fila.locator('td').first()), saldo: cenido(listo.fila.getByText(new RegExp(`^${CONTADO.cuanto}\\s*GAL$`)).first()) },
  { arriba: principal.locator('h1') },
)

// 4. También al ingresarlo: Kardex › «Registrar ingreso».
await ir('/almacen/kardex')
const registrar = principal.getByRole('button', { name: 'Registrar ingreso' })
await tomar('04-kardex', { registrar }, { arriba: principal.locator('h1') })
await registrar.click()
await v.waitFor()
await v.locator('#ing-material').fill(INGRESADO.busca)
await v.getByRole('list', { name: 'Del catálogo' }).getByRole('button', { name: new RegExp(INGRESADO.codigo) }).click()
await v.locator('#ing-unidad-confirmada').selectOption({ label: INGRESADO.unidad })
await v.locator('#ing-cantidad').fill(String(INGRESADO.cuanto))
await v.locator('#ing-doc').fill(INGRESADO.guia)
await sinCursor()
await tomar('05-ingreso', {
  material: campo('ing-material'),
  unidad: campo('ing-unidad-confirmada'),
  cantidad: campo('ing-cantidad'),
  documento: campo('ing-doc'),
  confirmar: v.getByRole('button', { name: 'Confirmar ingreso' }),
})
await v.getByRole('button', { name: 'Confirmar ingreso' }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
if (materialDelBanco(INGRESADO.codigo).porConfirmar) throw new Error('El aceite sigue con la unidad por confirmar.')

// 5. Con saldo en otra unidad no pasa: el sistema lo avisa antes de guardar.
const manguera = await enElInventario(conSaldo)
await manguera.duda.getByRole('link').click()
await v.waitFor()
await v.locator('#conteo-unidad').selectOption({ label: CON_SALDO.unidad })
await sinCursor()
const choca = v.locator('[data-choca-con-el-saldo]')
await choca.waitFor()
await tomar('06-con-saldo', { unidad: v.locator('#conteo-unidad'), choca })

// 6. Primero 0, con su motivo.
await v.locator('#conteo-cantidad').fill('0')
await guardarConteo('Estaba en rollos; se pasa a metros.')
await tomar('07-cero', {
  cantidad: v.locator('#conteo-cantidad'),
  ajuste: cenido(v.getByText(/^Quedará un ajuste/)),
  guardar: v.getByRole('button', { name: 'Guardar conteo' }),
})
await enviarConteo()

// 7. Y otra vez, ya en metros.
await (await enElInventario(conSaldo)).duda.getByRole('link').click()
await v.waitFor()
await v.locator('#conteo-unidad').selectOption({ label: CON_SALDO.unidad })
await v.locator('#conteo-cantidad').fill(String(CON_SALDO.cuanto))
await guardarConteo('Son 3 rollos de 100 metros.')
await tomar('08-en-metros', { unidad: campo('conteo-unidad'), cantidad: campo('conteo-cantidad'), guardar: v.getByRole('button', { name: 'Guardar conteo' }) })
await enviarConteo()
const final = await enElInventario(conSaldo)
if (await final.duda.count()) throw new Error('La manguera sigue con la unidad por confirmar.')
await tomar(
  '09-final',
  { nombre: cenido(final.fila.locator('td').first()), saldo: cenido(final.fila.getByText(new RegExp(`^${CON_SALDO.cuanto}\\s*M$`)).first()) },
  { arriba: principal.locator('h1') },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Almacén confirmó la unidad de ${contado.nombre}, ${ingresado.nombre} y ${conSaldo.nombre}.`)
