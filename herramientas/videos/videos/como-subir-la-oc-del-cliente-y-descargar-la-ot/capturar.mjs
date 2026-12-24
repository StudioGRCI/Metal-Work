/**
 * Las capturas de «Cómo subir la OC del cliente y descargar la OT», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-subir-la-oc-del-cliente-y-descargar-la-ot/capturar.mjs horizontal
 *
 * Entrega 2 de Administración (PR 373). Va DESPUÉS de `como-cargar-la-ot-con-el-codigo-interno-sugerido`,
 * sobre el mismo banco: usa la OT 9702-2026 que ese video cargó (se detiene si no está o si ya tiene
 * su OC). Sube la OC del cliente (un PDF inventado, sin RUC), baja la OT en PDF y la muestra en un
 * visor (`scripts/visor-pdf.mjs`), y abre la pestaña «Documentos». Desde el PR 427 el documento se ve al
 * lado de la lista y «Ampliar» lo pone encima de la pantalla, donde se pasa de uno a otro. El RUC y el teléfono del cliente de
 * demostración salen borrosos; el monto es el de la cotización inventada.
 */
import { abrir, cenido, cerrar, entrar, enLaBaseDelBanco, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'
import { bajar, mostrarPdf } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const OT = '9702-2026'
const TOTAL = 52000 // la venta de la cotización inventada 9702-2026
const OC_CLIENTE = 'OC 4512-2026' // inventada

// La OT 9702-2026: la deja `como-cargar-la-ot-con-el-codigo-interno-sugerido`; si no está, se arma igual fuera de cámara.
if (!enLaBaseDelBanco(`select id from public.ordenes_trabajo where numero = '${OT}'`)) await prepararLaOt()
const id = enLaBaseDelBanco(`select id from public.ordenes_trabajo where numero = '${OT}'`)
if (enLaBaseDelBanco(`select count(*) from public.ot_adjuntos where orden_id = '${id}' and tipo = 'OC_CLIENTE'`) !== '0') {
  throw new Error(`La OT ${OT} ya tiene su OC del cliente: rehaz el banco y corre los dos videos en orden.`)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  montosInventados: [{ moneda: 'PEN', valor: TOTAL }],
  // El documento y el teléfono del cliente de demostración no son de la tarea.
  tapar: (p) => p.locator('[data-tapar]').or(p.locator('main :not(:has(*))').filter({ hasText: /^\s*(\(\d+\)\s*[\d-]+|\d{8,11})\s*$/ })),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [TOTAL] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Órdenes de trabajo y la OT.
await ir('/ordenes')
const fila = pagina.locator('main :is(tr, li)', { hasText: OT }).filter({ visible: true }).first()
await fila.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Órdenes de trabajo/ }), ot: cenido(fila.locator('td').first(), { margenVertical: 2 }) })

// 2. La cabecera: la venta y «Subir OC».
await ir(`/ordenes/${id}`)
const subirOc = pagina.locator('[data-oc-en-la-cabecera="falta"]')
await subirOc.waitFor()
await tomar('02-cabecera', { monto: cenido(pagina.locator('[data-monto-de-la-ot]').locator('xpath=..')), subir: cenido(subirOc.getByText('Subir OC').first()) }, { arriba: pagina.locator('main') })

// 3. La tarjeta «OC del cliente».
const tarjeta = pagina.locator('[data-oc-del-cliente]')
// Se sube la tarjeta de encima: con la suya arriba, las pestañas de la OT le tapaban el título.
const anterior = tarjeta.locator('xpath=preceding-sibling::*[1]')
await tomar('03-tarjeta', { tarjeta }, { arriba: anterior })
await tarjeta.locator('input[type="file"]').setInputFiles({
  name: `${OC_CLIENTE}.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([
    `ORDEN DE COMPRA ${OC_CLIENTE}`,
    'TRANSPORTES ANDINOS S.A.C.',
    'Proveedor: METAL WORK PERU S.A.C.',
    'Por: SEMIRREMOLQUE TOLVA VOLQUETE PISO SEMICIRCULAR',
    'Referencia: cotización 9702-2026',
    'Documento de prueba del banco local de Metal Work: no es una OC real.',
  ]),
})
await pagina.waitForFunction(() => document.querySelector('[data-oc-del-cliente]')?.getAttribute('data-oc-del-cliente') === '1', null, { timeout: 30000 })
await pagina.waitForTimeout(800)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-subida', { archivo: cenido(tarjeta.getByText(`${OC_CLIENTE}.pdf`).first().locator('xpath=../..')) }, { arriba: anterior })

// 4. La cabecera pasa a «Abrir OC».
await pagina.reload({ waitUntil: 'networkidle' })
const abrirOc = pagina.locator('[data-oc-en-la-cabecera="si"]')
await abrirOc.waitFor()
const descargar = pagina.locator('[data-descargar-ot]')
await tomar('05-abrir-oc', { oc: abrirOc, descargar: cenido(descargar) }, { arriba: pagina.locator('main') })

// 5. La OT en PDF, Word o Excel: se baja el PDF y se muestra.
const pdf = await bajar(pagina, descargar.getByRole('button', { name: /PDF/ }).or(descargar.getByRole('link', { name: /PDF/ })).first())
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, pdf, { dejar: [TOTAL] })
await tomarEntera('06-pdf', { nombre: hoja.nombre, titulo: await hoja.zona('titulo', (t) => /^ORDEN DE TRABAJO$|^N\.º/.test(t)) }, { arriba: hoja.hoja })
const comercial = hoja.renglones.find((r) => /COMERCIAL/.test(r))
if (comercial) await tomarEntera('07-comercial', { comercial: await hoja.zona('comercial', (t) => /COMERCIAL|Monto de la venta|OC del cliente|OC 4512/.test(t)) }, { arriba: hoja.linea(comercial) })

// 6. «Documentos»: la OT, su PDF, la OC del cliente y la cotización juntos, y el elegido al lado.
await ir(`/ordenes/${id}?vista=documentos`)
const oc = pagina.locator('[data-documento-del-visor="oc"]')
await oc.waitFor()
await oc.click()
await pagina.locator('[data-visor-de-documentos] canvas').waitFor({ state: 'visible', timeout: 60000 })
await pagina.waitForTimeout(1200)
await pagina.mouse.move(0, 0)
const visorAlLado = pagina.locator('[data-visor-de-documentos]')
const grupos = visorAlLado.locator('nav > div')
const pestana = pagina.getByRole('link', { name: 'Documentos', exact: true }).or(pagina.getByRole('tab', { name: 'Documentos' })).first()
await pagina.evaluate(() => window.scrollTo(0, 0))
await tomar(
  '08-documentos',
  {
    pestana,
    primero: grupos.first(),
    ultimo: grupos.last(),
    // El grupo «OC del cliente», con su nombre y su archivo.
    grupoOc: oc.locator('xpath=ancestor::ul[1]/..'),
  },
  // Las pestañas arriba: con el número de la orden arriba, la barra cortaba el renglón de la ruta.
  { arriba: pestana.locator('xpath=ancestor::nav[1]') },
)
// La lista y, al lado, lo que está escrito en el documento: el PDF es un dibujo, así que su lugar sale de la hoja.
const alLado = {
  first: () => ({
    async boundingBox() {
      const lista = await grupos.first().boundingBox()
      const ampliar = await visorAlLado.locator('[data-ampliar]').boundingBox()
      const hoja = await visorAlLado.locator('[data-vista-previa] canvas').boundingBox()
      return { x: lista.x, y: lista.y, width: ampliar.x - 46 - lista.x, height: hoja.y + hoja.width * 0.285 - lista.y }
    },
  }),
}
await tomar('09-vista', { alLado, ampliar: visorAlLado.locator('[data-ampliar]') }, { arriba: visorAlLado })

// 7. «Ampliar» lo pone encima de la pantalla (el visor del PR 427): ahí se pasa de uno a otro.
await visorAlLado.locator('[data-ampliar]').click()
const enGrande = pagina.locator('[data-visor-de-archivos]')
await enGrande.locator('[data-hoja][data-estado="lista"]').first().waitFor({ timeout: 60000 })
const siguiente = enGrande.locator('[data-visor-siguiente]')
if ((await siguiente.getAttribute('aria-disabled')) === 'true') throw new Error('«Siguiente» está apagado: la OC del cliente no puede ser el último documento.')
await pagina.mouse.move(0, 0)
await tomar('10-en-grande', { anterior: cenido(enGrande.locator('[data-visor-anterior]')), siguiente: cenido(siguiente) })
// Se comprueba lo que dice la voz: pasa al otro documento y, al cerrar, sigue en la orden.
await siguiente.click()
await enGrande.locator('h2', { hasText: `Cotización ${OT}` }).waitFor({ timeout: 30000 })
await enGrande.locator('[data-visor-cerrar]').click()
await enGrande.waitFor({ state: 'detached' })
if (!pagina.url().includes(`/ordenes/${id}?vista=documentos`)) throw new Error('Al cerrar el documento, la pantalla no quedó en la orden.')

await cerrar()
console.log(`Capturas de ${formato} listas. Administración subió la OC del cliente a la OT ${OT} y bajó ${pdf.nombre}.`)

/** Fuera de cámara, como en el video anterior: Ventas sube la 9702-2026, Gerencia la aprueba y Administración carga su OT. */
async function prepararLaOt() {
  const dinero = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const cliente = 'TRANSPORTES ANDINOS S.A.C.'
  const ventas = await entrar('ventas', formato)
  await ventas.ir('/cotizaciones/pdf')
  await ventas.pagina.getByRole('button', { name: 'Subir cotización' }).click()
  const v = ventas.pagina.getByRole('dialog')
  await v.waitFor()
  const campo = (c) => v.locator(`#cot-${c}`)
  await campo('archivo').setInputFiles({
    name: `Cotización ${OT}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfConTexto([`COTIZACION N° ${OT.replace('-', '- ')}`, 'Fecha : 02/12/2026', `Señores : ${cliente}`, 'SEMIRREMOLQUE TOLVA VOLQUETE - PISO SEMICIRCULAR', 'CANTIDAD : 01 UNIDAD', `TOTAL S/ ${dinero(TOTAL)}`, 'PRECIO INCLUYE IGV', 'Documento de prueba del banco local de Metal Work.']),
  })
  await v.locator('[role="status"]').filter({ hasText: /Leído del archivo|No se/ }).waitFor({ timeout: 30000 }).catch(() => {})
  if (!(await campo('moneda').inputValue())) await campo('moneda').selectOption('PEN')
  if (!(await campo('igv').inputValue())) await campo('igv').selectOption('si')
  if (!(await campo('forma-pago').inputValue())) await campo('forma-pago').fill('50 % de adelanto y 50 % contra entrega')
  if (!(await campo('monto').inputValue())) await campo('monto').fill(TOTAL.toFixed(2))
  await campo('cliente').selectOption({ label: cliente })
  await campo('carroceria').selectOption({ label: 'Tolva volquete · piso semicircular' })
  await v.getByRole('button', { name: 'Subir y mandar a Gerencia' }).click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  await ventas.contexto.close()

  const gerencia = await entrar('gerencia', formato)
  await gerencia.ir('/cotizaciones/pdf?estado=POR_REVISAR')
  const suya = gerencia.pagina.locator('li[id]', { hasText: OT }).first()
  await suya.getByRole('button', { name: 'Aprobar', exact: true }).click()
  await suya.getByText(/Falta que Administración/).waitFor({ timeout: 30000 })
  await gerencia.contexto.close()

  const adm = await entrar('administracion', formato)
  await adm.ir(`/cotizaciones/pdf?q=${OT}`)
  await adm.pagina.locator('li[id]', { hasText: OT }).first().getByRole('button', { name: 'Subir el PDF de la OT' }).click()
  const c = adm.pagina.getByRole('dialog')
  await adm.pagina.locator('#eo-codigo-interno').waitFor({ state: 'visible', timeout: 15000 })
  await c.locator('input[type="file"]').first().setInputFiles({ name: `OT ${OT}.pdf`, mimeType: 'application/pdf', buffer: pdfConTexto([`ORDEN DE TRABAJO N ${OT}`, `CLIENTE: ${cliente}`, 'FECHA DE ENTREGA DE LA UNIDAD: 15 de marzo de 2027', 'Documento de prueba del banco local de Metal Work.']) })
  await c.getByText(/Datos leídos del PDF|No se reconocieron|No se pudo leer/).waitFor({ timeout: 30000 }).catch(() => {})
  if (!(await adm.pagina.locator('#eo-numero').inputValue())) await adm.pagina.locator('#eo-numero').fill(OT)
  await adm.pagina.locator('#eo-tipo').selectOption('SEMIRREMOLQUE')
  await c.getByRole('button', { name: 'Guardar código y OT' }).click()
  await c.waitFor({ state: 'hidden', timeout: 30000 })
  await adm.contexto.close()
  console.log(`  fuera de cámara: la OT ${OT} quedó cargada, como en el video anterior`)
}
