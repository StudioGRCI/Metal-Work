/**
 * Las capturas de «Cómo subir la factura de Metal Work de una unidad», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-subir-la-factura-de-metal-work-de-una-unidad/capturar.mjs horizontal
 *
 * Entrega 9 de Administración, pedido 39 (PR 385). Fuera de cámara, el Tramitador registra la hoja
 * del semirremolque sin placa de la demostración (datos INVENTADOS). En cámara, Contabilidad abre
 * «Sin factura de Metal Work», entra a la unidad, sube la factura de Metal Work y la tarjeta de
 * propiedad (PDF de prueba) y la unidad sale de esa lista. RUC y códigos internos salen borrosos.
 * Sobre un banco recién preparado.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'
import { MEDIDAS, PDF_DE_PRUEBA, registrarHoja, UNIDAD, unidadPorCodigo } from '../../scripts/documentacion-de-prueba.mjs'

const formato = formatoPedido()
const unidad = unidadPorCodigo(UNIDAD)
if (enLaBaseDelBanco(`select count(*) from unidad_documentacion where unidad_id = '${unidad}'`) !== '0')
  throw new Error('La unidad ya tiene su hoja: corre este video sobre un banco recién preparado.')

// Fuera de cámara: el Tramitador registra la hoja.
const tramites = await entrar('tramitador', formato)
await registrarHoja(tramites, unidad)
await tramites.contexto.close()
console.log(`  fuera de cámara: el Tramitador registró la hoja de ${UNIDAD}`)

const medidas = Object.values(MEDIDAS).map(Number)
const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: medidas.map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { patron: `${IMPORTES}|${NUMEROS_LARGOS}`, dejar: medidas })
const titulo = pagina.locator('main h1')
const fila = pagina.locator(`tr[data-unidad="${unidad}"]`)

// 1. Documentación de unidades › Sin factura de Metal Work.
await ir('/tramites/documentacion')
const sinFactura = pagina.locator('main').getByRole('link', { name: /^Sin factura de Metal Work/ })
await sinFactura.waitFor()
const entrada = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Documentación de\s*unidades/ })
await entrada.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('01-entrada', { entrada, sinFactura }, { arriba: titulo })
await sinFactura.click()
await pagina.waitForURL((u) => u.searchParams.get('vista') === 'factura', { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await fila.waitFor()
await pagina.mouse.move(0, 0)
await tomar('02-sin-factura', { sinFactura, fila }, { arriba: titulo })

// 2. La unidad: su hoja y lo que le falta.
await fila.getByRole('link').first().click()
await pagina.waitForURL(new RegExp(`/tramites/documentacion/${unidad}$`), { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const subir = pagina.locator('[data-accion="subir-documento"]').first()
await subir.waitFor()
const falta = pagina.getByText(/^Faltan \d+ de los/).first()
await falta.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('03-falta', { falta, subir })

// 3. Subir la factura de Metal Work.
async function subirDocumento(clase, nombre, titulo, captura) {
  await subir.click()
  const v = pagina.getByRole('dialog')
  await v.waitFor()
  await v.locator(`input[name="clase"][value="${clase}"]`).check()
  await v.locator('input[type="file"][name="archivo"]').setInputFiles({ name: nombre, mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA(titulo) })
  await pagina.evaluate(() => document.activeElement?.blur())
  if (captura)
    await tomar(captura, {
      clase: v.locator(`input[name="clase"][value="${clase}"]`).locator('xpath=ancestor::label[1]'),
      archivo: v.locator('input[type="file"][name="archivo"]').locator('xpath=ancestor::*[.//label][1]'),
      guardar: v.getByRole('button', { name: 'Guardar en la unidad' }),
    })
  await v.getByRole('button', { name: 'Guardar en la unidad' }).click()
  await v.waitFor({ state: 'detached', timeout: 30000 })
  await pagina.locator(`li[data-documento="${clase}"]`).first().waitFor({ timeout: 30000 })
  const n = enLaBaseDelBanco(`select count(*) from unidad_documentos where unidad_id = '${unidad}' and clase = '${clase}' and retirado_en is null`)
  if (n !== '1') throw new Error(`La base no anotó el documento ${clase} (${n}).`)
}
const clases = await (async () => {
  await subir.click()
  const v = pagina.getByRole('dialog')
  await v.waitFor()
  const c = await v.locator('input[name="clase"]').evaluateAll((es) => es.map((e) => e.value))
  await pagina.keyboard.press('Escape')
  await v.waitFor({ state: 'detached' })
  return c
})()
console.log(`  Contabilidad puede subir: ${clases.join(', ')}`)
await subirDocumento('FACTURA_MWP', 'factura-de-prueba.pdf', 'FACTURA DE METAL WORK DE PRUEBA', '04-factura')
await pagina.mouse.move(0, 0)
await tomar('05-factura-subida', { factura: pagina.locator('li[data-documento="FACTURA_MWP"]').first() })

// 4. La tarjeta de propiedad, cuando SUNARP la entrega.
await subirDocumento('TARJETA_PROPIEDAD', 'tarjeta-de-prueba.pdf', 'TARJETA DE PROPIEDAD DE PRUEBA', '06-tarjeta')
const lista = pagina.locator('[data-documentos]')
await lista.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('07-completa', { estan: pagina.getByText(/^Están los \d+/).first(), lista })

// 5. Ya no está entre las que no tienen factura.
await ir('/tramites/documentacion?vista=factura')
await pagina.waitForLoadState('networkidle')
if (await fila.count()) throw new Error('La unidad sigue en «Sin factura de Metal Work».')
await pagina.mouse.move(0, 0)
await tomar('08-sin-pendientes', { sinFactura: cenido(sinFactura), lista: pagina.locator('main table').first() }, { arriba: titulo })

await cerrar()
console.log(`Capturas de ${formato} listas. Contabilidad subió la factura y la tarjeta de ${UNIDAD}.`)
