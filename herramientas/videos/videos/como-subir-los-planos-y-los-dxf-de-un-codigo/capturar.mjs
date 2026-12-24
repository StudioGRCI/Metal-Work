/**
 * Las capturas de «Cómo subir los planos y los DXF de un código», con la cuenta
 * de prueba de Diseño e Ingeniería (`diseno.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-subir-los-planos-y-los-dxf-de-un-codigo/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: parte del código de la OT 0006-2026 de la
 * demostración, que llega sin planos ni DXF. Es el primero de la cadena de
 * Diseño; después van las etapas Habilitado y Ensamblaje con fecha,
 * `como-armar-la-lista-de-materiales-y-fijar-la-merma` y
 * `como-recibir-el-plano-y-marcar-las-etapas-de-mi-area`.
 *
 * En cámara, Diseño carga el plano de Maestranza (un PDF inventado) con su
 * porcentaje de la unidad, y los DXF para el corte (archivos inventados).
 *
 * Desde el PR 453 las pestañas del código van arriba y se quedan pegadas: tapan lo que `arriba` de
 * `tomar` deja a 76 px. Por eso las tomas del medio bajan lo que enseñan con `alBorde`. «Lo que Diseño entrega»
 * es la última tarjeta de la pantalla.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'
import { alBorde } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'VSC_SR_O4_11_26/45' // de los datos de demostración del banco: el código de la OT 0006-2026
const PLANO = { numero: '001', nombre: 'Estructura del chasis', area: 'Maestranza', peso: '40', observacion: 'Cortar primero los largueros.' }
const DXF = 'Corte de largueros y travesaños'
const enlace = (vista) => `/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}${vista ? `&vista=${vista}` : ''}`

const pdf = {
  name: `Plano ${PLANO.numero} ${PLANO.nombre.toLowerCase()}.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([`PLANO ${PLANO.numero}`, PLANO.nombre.toUpperCase(), `CODIGO ${CODIGO}`, 'Documento de prueba del banco local de Metal Work.']),
}
// Un DXF mínimo, válido y vacío: solo para que el sistema lo reciba.
const dxfVacio = (nombre) => ({ name: nombre, mimeType: 'application/dxf', buffer: Buffer.from('0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n') })
const dxfs = [dxfVacio('largueros.dxf'), dxfVacio('travesanos.dxf')]

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. En Planos, el código que todavía no tiene ninguno.
await ir('/diseno/planos?ver=sin')
const fila = pagina.locator(`a[data-codigo="${CODIGO}"]`).first()
await fila.waitFor()
if (!(await fila.getByText('Sin planos').count())) {
  console.error(`El código ${CODIGO} ya tiene planos: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}
// Ceñida a lo escrito: la fila ocupa todo el ancho. Lo que falta va debajo del enlace, fuera de él.
await tomar('01-lista', {
  entrada: menu.getByRole('link', { name: 'Planos', exact: true }),
  fila: cenido(fila.locator('div.min-w-0.space-y-0\\.5').first()),
  falta: cenido(fila.locator('xpath=..').locator('[data-lo-que-debe-diseno] ul')),
})

// 2. El plano: número, nombre y a qué área va.
await ir(enlace())
const formulario = pagina.locator('form').filter({ has: pagina.locator('#plano-numero') })
await formulario.waitFor()
await pagina.fill('#plano-numero', PLANO.numero)
await pagina.fill('#plano-nombre', PLANO.nombre)
await pagina.selectOption('#plano-area', { label: PLANO.area })
const campo = (id) => pagina.locator(`#${id}`).locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
await alBorde(formulario)
await tomar('02-plano', { numero: campo('plano-numero'), nombre: campo('plano-nombre'), area: campo('plano-area') })

// 3. Cuánto de la unidad es, el PDF y una observación para el área.
await pagina.fill('#plano-peso', PLANO.peso)
await pagina.setInputFiles('#plano-pdf', pdf)
await pagina.fill('#plano-observacion', PLANO.observacion)
await alBorde(formulario)
await tomar('03-peso', { peso: campo('plano-peso'), pdf: campo('plano-pdf'), observacion: campo('plano-observacion') })

// 4. Cargado: le llega el aviso al supervisor del área y queda por recibir.
const cargar = formulario.getByRole('button', { name: 'Cargar plano' })
await alBorde(formulario)
await tomar('04-cargar', { cargar })
await cargar.click()
const aviso = pagina.getByText(/Plano 001 cargado/)
await aviso.waitFor({ timeout: 30000 })
const elPlano = pagina.locator('li', { hasText: `${PLANO.numero} · ${PLANO.nombre}` }).last()
await elPlano.waitFor()
await tomar('05-aviso', { aviso: cenido(aviso, { margenVertical: 2 }) })
// La fila del plano queda al pie de la página: se resaltan su nombre y su estado, que sí se ven enteros.
await alBorde(pagina.getByRole('heading', { name: 'Planos del código' }))
await tomar('06-por-recibir', {
  plano: cenido(elPlano.getByText(PLANO.nombre).first(), { margenVertical: 0 }),
  porRecibir: cenido(elPlano.getByText('Por recibir', { exact: true }).first(), { margenVertical: 0 }),
})

// 5. Los DXF del corte, en su pestaña.
await ir(enlace('dxf'))
const formDxf = pagina.locator('form').filter({ has: pagina.locator('#dxf-descripcion') })
await formDxf.waitFor()
await pagina.fill('#dxf-descripcion', DXF)
await pagina.setInputFiles('#dxf-archivos', dxfs)
await alBorde(formDxf)
// «Qué traen» va por partes, su nombre y su campo: su caja es tan alta como la lista de archivos de al lado.
await tomar('07-dxf', { que: formDxf.locator('label[for="dxf-descripcion"]'), campoQue: pagina.locator('#dxf-descripcion'), archivos: campo('dxf-archivos') })
await formDxf.getByRole('button', { name: 'Cargar DXF' }).click()
const avisoDxf = pagina.getByText(/archivos cargados\. Al supervisor de Maestranza/)
await avisoDxf.waitFor({ timeout: 30000 })
const envio = pagina.locator('li', { hasText: DXF }).last()
await envio.waitFor()
await alBorde(formDxf)
await tomar('08-dxf-cargado', { aviso: cenido(avisoDxf, { margenVertical: 2 }), envio: cenido(envio.getByText(DXF).first(), { margenVertical: 2 }) })

// 6. Lo que Diseño entrega: planos y DXF ya marcados.
const entrega = pagina.locator('[data-tarjeta-lo-que-debe]')
await tomar('09-entrega', { titulo: cenido(entrega.locator('xpath=./div[1]')), puntos: cenido(entrega.locator('li[data-punto]').first().locator('xpath=..')) }, { arriba: entrega })

await cerrar()
console.log(`Capturas de ${formato} listas. Código ${CODIGO}: plano ${PLANO.numero} y ${dxfs.length} DXF.`)
