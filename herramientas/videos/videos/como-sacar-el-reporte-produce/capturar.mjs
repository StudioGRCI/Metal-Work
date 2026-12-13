/**
 * Las capturas de «Cómo sacar el reporte PRODUCE», con la cuenta de prueba del Tramitador
 * (`tramitador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-sacar-el-reporte-produce/capturar.mjs horizontal
 *
 * Entrega 9 de Administración, pedidos 40 y 41 (PR 385). Fuera de cámara, el Tramitador registra la
 * hoja de dos unidades de la demostración con datos INVENTADOS: el semirremolque que se fabrica
 * (desde la pantalla) y el camión que se monta (con la función de la base y su sesión). En cámara,
 * mira la lista con lo que falta de cada una, abre el reporte trimestral PRODUCE con sus dos tablas
 * y lo baja en PDF, que se muestra en un visor. RUC y códigos internos salen borrosos.
 * Sobre un banco recién preparado.
 */
import { abrir, cerrar, enLaBaseDelBanco, entrar, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'
import { hojaDeMontajePorSql, MEDIDAS, registrarHoja, UNIDAD, UNIDAD_DE_MONTAJE, unidadPorCodigo } from '../../scripts/documentacion-de-prueba.mjs'
import { bajar, mostrarPdf } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const fabricada = unidadPorCodigo(UNIDAD)
const montada = unidadPorCodigo(UNIDAD_DE_MONTAJE)
if (enLaBaseDelBanco(`select count(*) from unidad_documentacion`) !== '0')
  throw new Error('Ya hay hojas de documentación: corre este video sobre un banco recién preparado.')

// Fuera de cámara: las dos hojas.
const tramites = await entrar('tramitador', formato)
await registrarHoja(tramites, fabricada)
await tramites.contexto.close()
hojaDeMontajePorSql(montada)
if (enLaBaseDelBanco(`select count(*) from unidad_documentacion`) !== '2') throw new Error('No quedaron las dos hojas.')
console.log('  fuera de cámara: las hojas de la unidad fabricada y de la montada')

const medidas = Object.values(MEDIDAS).map(Number)
const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tramitador',
  // Las medidas no salen como montos en ninguna captura (la revisión lo comprobó): no se declaran.
  montosInventados: [],
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { patron: `${IMPORTES}|${NUMEROS_LARGOS}`, dejar: medidas })
const titulo = pagina.locator('main h1')

// 1. La lista: cada unidad con lo que le falta.
await ir('/tramites/documentacion')
const filas = pagina.locator('main tbody tr')
await filas.nth(1).waitFor()
await pagina.mouse.move(0, 0)
await tomar('01-lista', {
  vistas: pagina.locator('main').getByRole('link', { name: /^Todas/ }).locator('xpath=..'),
  tabla: pagina.locator('main table').first(),
}, { arriba: titulo })

// 2. Reporte PRODUCE: el trimestre y las unidades marcadas.
const boton = pagina.locator('main').getByRole('link', { name: 'Reporte PRODUCE' })
await tomar('02-boton', { boton }, { arriba: titulo })
await boton.click()
await pagina.waitForURL(/\/tramites\/produce/, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const elegidas = pagina.locator('[data-elegidas]')
await elegidas.waitFor()
const tablas = pagina.locator('[data-tabla-produce]')
await pagina.mouse.move(0, 0)
await tomar('03-produce', {
  trimestre: pagina.locator('main').getByRole('link', { name: /enero|octubre|trimestre/i }).first().locator('xpath=..'),
  elegidas,
}, { arriba: titulo })

// 3. Las dos tablas del formato.
await tablas.first().scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('04-tablas', { fabricacion: tablas.nth(0), modificados: tablas.nth(1) })

// 4. Descargar en PDF.
await pagina.evaluate(() => window.scrollTo(0, 0))
await pagina.mouse.move(0, 0)
const pdfBoton = pagina.locator('[data-bajar-pdf]')
await tomar('05-bajar', { excel: pagina.locator('[data-bajar-excel]'), pdf: pdfBoton }, { arriba: titulo })
const pdf = await bajar(pagina, pdfBoton)
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, pdf, { ancho: 1300, dejar: medidas, tapar: /^[A-Z]{3}_[A-Z]{2}_/ })
console.log(`  renglones del PDF: ${hoja.renglones.join(' | ').slice(0, 1500)}`)
await sesion.tomar('06-pdf', {
  nombre: hoja.nombre,
  titulo: await hoja.zona('titulo', (t) => /^REPORTE TRIMESTRAL PRODUCE ·|^OCTUBRE A DICIEMBRE|^todas las unidades|^por la fecha/.test(t)),
}, { arriba: hoja.hoja })
await sesion.tomar('07-filas', { filas: await hoja.zona('filas', (t) => /^N\.°$|^SEMIRREMOLQUE$|^9A9MW00000T000045$|^Vehículos fabricados/.test(t)) }, { arriba: hoja.hoja })

await cerrar()
console.log(`Capturas de ${formato} listas. El Tramitador bajó ${pdf.nombre}.`)
