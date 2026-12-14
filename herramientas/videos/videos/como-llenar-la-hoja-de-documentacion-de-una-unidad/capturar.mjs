/**
 * Las capturas de «Cómo llenar la hoja de documentación de una unidad», con la cuenta de prueba del
 * Tramitador (`tramitador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-llenar-la-hoja-de-documentacion-de-una-unidad/capturar.mjs horizontal
 *
 * Entrega 9 de Administración, pedido 39 (PR 385). En cámara, el Tramitador elige el semirremolque
 * sin placa de la demostración, abre su ficha y registra la hoja de fabricación con datos
 * INVENTADOS: un VIN de 16 caracteres se rechaza y el cursor vuelve al VIN; con 17 se guarda.
 * Después sube un documento de prueba. RUC y códigos internos salen borrosos; las medidas (con dos
 * decimales en la ficha) van declaradas como inventadas. Sobre un banco recién preparado.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'
import { HOJA, MEDIDAS, PDF_DE_PRUEBA, UNIDAD, unidadPorCodigo, VIN, VIN_CORTO } from '../../scripts/documentacion-de-prueba.mjs'

const formato = formatoPedido()
const unidad = unidadPorCodigo(UNIDAD)
if (enLaBaseDelBanco(`select count(*) from unidad_documentacion where unidad_id = '${unidad}'`) !== '0')
  throw new Error('La unidad ya tiene su hoja: corre este video sobre un banco recién preparado.')
const medidas = Object.values(MEDIDAS).map(Number)

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tramitador',
  montosInventados: medidas.map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { patron: `${IMPORTES}|${NUMEROS_LARGOS}`, dejar: medidas })
const titulo = pagina.locator('main h1')
const campo = (ventana, id) => ventana.locator(`#${id}`).locator('xpath=ancestor::*[.//label][1]')

// 1. Trámites › Documentación de unidades.
await ir('/tramites/documentacion')
const registrar = pagina.locator('[data-accion="abrir-unidad"]')
await registrar.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Documentación de\s*unidades/ }),
  registrar,
}, { arriba: titulo })

// 2. Elegir la unidad y abrir su ficha.
await registrar.click()
let v = pagina.getByRole('dialog')
await v.waitFor()
await pagina.locator('#documentacion-unidad').click()
await pagina.locator('#documentacion-unidad-lista').getByRole('option', { name: new RegExp(UNIDAD) }).click()
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('02-elegir', { unidad: campo(v, 'documentacion-unidad'), abrir: v.getByRole('button', { name: 'Abrir su ficha' }) })
await v.getByRole('button', { name: 'Abrir su ficha' }).click()
await pagina.waitForURL(new RegExp(`/tramites/documentacion/${unidad}$`), { timeout: 30000 })
await pagina.waitForLoadState('networkidle')

// 3. Su ficha, todavía sin hoja.
const editar = pagina.locator('[data-accion="editar-hoja"]')
await editar.waitFor()
await pagina.mouse.move(0, 0)
await tomar('03-ficha', { titulo: cenido(titulo), editar }, { arriba: titulo })

// 4. La hoja: qué se hizo, el producto y la fecha.
await editar.click()
v = pagina.getByRole('dialog')
await v.waitFor()
await v.locator('input[name="actividad"][value="FABRICACION"]').check()
for (const [nombre, valor] of Object.entries(HOJA)) await v.locator(`#hoja-${nombre}`).fill(valor)
await v.locator('#hoja-vin').fill(VIN_CORTO)
await pagina.evaluate(() => document.activeElement?.blur())
const actividad = v.locator('input[name="actividad"]').first().locator('xpath=ancestor::fieldset[1]')
await actividad.scrollIntoViewIfNeeded()
await tomar('04-actividad', {
  actividad,
  producto: campo(v, 'hoja-producto'),
  fecha: campo(v, 'hoja-fecha'),
})

// 5. El vehículo, y las medidas y los pesos.
const vehiculo = v.locator('#hoja-tipo_vehiculo').locator('xpath=ancestor::section[1]')
await vehiculo.scrollIntoViewIfNeeded()
await tomar('05-vehiculo', { vehiculo })
const medidasYPesos = v.locator('#hoja-largo_m').locator('xpath=ancestor::section[1]')
await medidasYPesos.scrollIntoViewIfNeeded()
await tomar('06-medidas', { medidas: medidasYPesos, neto: campo(v, 'hoja-peso_neto_kg') })

// 6. Un VIN de 16 caracteres: no entra, y el cursor vuelve al VIN.
await v.getByRole('button', { name: 'Guardar la hoja' }).click()
await pagina.waitForFunction(() => document.activeElement?.id === 'hoja-vin', null, { timeout: 15000 })
await v.getByText(/17 caracteres exactos/).first().waitFor({ timeout: 15000 })
const vin = campo(v, 'hoja-vin')
await vin.scrollIntoViewIfNeeded()
if (enLaBaseDelBanco(`select count(*) from unidad_documentacion where unidad_id = '${unidad}'`) !== '0')
  throw new Error('El VIN de 16 caracteres entró a la base.')
await tomar('07-vin-corto', { vin })

// 7. Con 17 caracteres, se guarda.
await v.locator('#hoja-vin').fill(VIN)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('08-vin', { vin, guardar: v.getByRole('button', { name: 'Guardar la hoja' }) })
await v.getByRole('button', { name: 'Guardar la hoja' }).click()
await v.waitFor({ state: 'detached', timeout: 30000 })
if (enLaBaseDelBanco(`select vin from unidad_documentacion where unidad_id = '${unidad}'`) !== VIN)
  throw new Error('La hoja no quedó guardada con su VIN.')
await pagina.locator('[data-accion="editar-hoja"]', { hasText: 'Corregir la hoja' }).waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')

// 8. La hoja guardada: la carga útil la calcula el sistema; y lo que falta subir.
const hoja = pagina.getByRole('heading', { name: 'Datos para documentación de unidad' }).locator('xpath=ancestor::*[.//dl][1]')
await pagina.evaluate(() => window.scrollTo(0, 0))
await pagina.mouse.move(0, 0)
await tomar('09-hoja', {
  hoja,
  vin: hoja.getByText(VIN, { exact: true }),
  pesos: hoja.getByText(/kg · .* kg · .* kg/).first(),
}, { arriba: titulo })

// 9. Subir un documento de la unidad.
const documentos = pagina.getByRole('heading', { name: 'Documentos' }).locator('xpath=ancestor::*[.//ul or .//p][2]')
await pagina.locator('[data-accion="subir-documento"]').first().click()
v = pagina.getByRole('dialog')
await v.waitFor()
const clases = await v.locator('input[name="clase"]').evaluateAll((es) => es.map((e) => e.value))
console.log(`  el Tramitador puede subir: ${clases.join(', ')}`)
const clase = clases.includes('TARJETA_PROPIEDAD') ? 'TARJETA_PROPIEDAD' : clases[0]
await v.locator(`input[name="clase"][value="${clase}"]`).check()
await v.locator('input[type="file"][name="archivo"]').setInputFiles({ name: 'tarjeta-de-prueba.pdf', mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA('TARJETA DE PROPIEDAD DE PRUEBA') })
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('10-subir', {
  clase: v.locator(`input[name="clase"][value="${clase}"]`).locator('xpath=ancestor::label[1]'),
  archivo: v.locator('input[type="file"][name="archivo"]').locator('xpath=ancestor::*[.//label][1]'),
  guardar: v.getByRole('button', { name: 'Guardar en la unidad' }),
})
await v.getByRole('button', { name: 'Guardar en la unidad' }).click()
await v.waitFor({ state: 'detached', timeout: 30000 })
const subido = pagina.locator(`li[data-documento="${clase}"]`).first()
await subido.waitFor({ timeout: 30000 })
await subido.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('11-subido', { documentos, subido })

await cerrar()
console.log(`Capturas de ${formato} listas. El Tramitador registró la hoja de ${UNIDAD}.`)
