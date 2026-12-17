/**
 * Las capturas de «Cómo seguir la producción y el cobro de las cotizaciones», con la cuenta de
 * prueba de Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-seguir-la-produccion-y-el-cobro-de-las-cotizaciones/capturar.mjs horizontal
 *
 * Entrega 1 de Administración (PR 371). Desarchiva la 9701-2026 que Ventas archiva en
 * `como-archivar-una-cotizacion-que-no-se-vendio`; si no está, Ventas la sube y la archiva fuera de
 * cámara, igual que en ese video (y si está por revisar sin archivar, rehacer el banco). Mira
 * las pastillas «En producción» y «Por cobrar», desarchiva y baja el reporte del mes en PDF, que se
 * muestra en un visor (`scripts/visor-pdf.mjs`). Los importes de la demostración y los códigos
 * internos salen borrosos; solo se ve el total inventado de la 9701-2026.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'
import { bajar, mostrarPdf, reportePorPeriodo } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const ARCHIVADA = '9701-2026'
const TOTAL = 46800 // el total inventado de la 9701-2026, del video de Ventas

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  montosInventados: [{ moneda: 'PEN', valor: TOTAL }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [TOTAL] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const pastilla = (texto) => pagina.getByRole('link', { name: new RegExp(`^${texto}`) }).first()

// 1. Cotización y la pastilla «En producción».
await ir('/cotizaciones/pdf')
await pastilla('En producción').waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Cotización/ }), produccion: pastilla('En producción') })

// 2. En producción: cada tarjeta dice cuántas unidades se fabrican y cómo va el cobro.
await pastilla('En producción').click()
await pagina.waitForURL((u) => u.searchParams.get('estado') === 'EN_PRODUCCION')
await pagina.waitForLoadState('networkidle')
const conCobro = pagina.locator('li[id]').filter({ has: pagina.locator('[data-produccion-y-cobro]', { hasText: /Por cobrar/ }) }).first()
await conCobro.waitFor()
const situacion = conCobro.locator('[data-produccion-y-cobro]')
await tomar('02-produccion', { unidades: cenido(situacion.getByText(/en producción/).first()), cobro: cenido(situacion.getByText(/Por cobrar/).first()) }, { arriba: conCobro })

// 3. «Por cobrar»: lo que ya se fabrica y todavía falta cobrar.
await pastilla('Por cobrar').click()
await pagina.waitForURL((u) => u.searchParams.get('estado') === 'POR_COBRAR')
await pagina.waitForLoadState('networkidle')
await pagina.locator('li[id]').first().waitFor()
await tomar('03-por-cobrar', { pastilla: pastilla('Por cobrar'), tarjeta: cenido(pagina.locator('li[id] [data-produccion-y-cobro]').first()) })

// 4. «Archivadas»: la que Ventas archivó, con su motivo, y «Desarchivar».
await ir('/cotizaciones/pdf?estado=ARCHIVADA')
let archivada = pagina.locator('li[id]', { hasText: ARCHIVADA }).first()
if (!(await archivada.count())) {
  await archivarFueraDeCamara()
  await ir('/cotizaciones/pdf?estado=ARCHIVADA')
  archivada = pagina.locator('li[id]', { hasText: ARCHIVADA }).first()
  await archivada.waitFor()
}
const desarchivar = archivada.locator('[data-desarchivar] button')
await tomar('04-archivadas', { pastilla: pastilla('Archivadas'), nota: archivada.locator('[data-archivada]'), desarchivar }, { arriba: pagina.locator('main h1') })

// 5. Desarchivada: vuelve a su sitio, por revisar.
await Promise.all([pagina.waitForURL((u) => u.searchParams.get('q') === ARCHIVADA, { timeout: 30000 }), desarchivar.click()])
await pagina.waitForLoadState('networkidle')
const devuelta = pagina.locator('li[id]', { hasText: ARCHIVADA }).first()
await devuelta.waitFor()
await pagina.mouse.move(0, 0)
await tomar('05-desarchivada', { numero: cenido(devuelta.getByText(ARCHIVADA, { exact: true }).first()), estado: devuelta.getByText('Por revisar', { exact: true }).first() }, { arriba: pagina.locator('main h1') })

// 6. El reporte del mes, con el logo.
await ir('/cotizaciones/pdf')
const reporte = reportePorPeriodo(pagina)
await reporte.abrir()
await reporte.periodo.selectOption('mes')
await reporte.elegido.waitFor()
await pagina.mouse.move(0, 0)
await tomar('06-reporte', { titulo: reporte.titulo, periodo: reporte.periodo, botones: cenido(reporte.pdf.locator('xpath=..')) }, { arriba: pagina.locator('main h1') })

// 7. El PDF bajado, en un visor.
const pdf = await bajar(pagina, reporte.pdf)
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, pdf, { ancho: 1300, dejar: [TOTAL] })
await tomarEntera('07-pdf', { nombre: hoja.nombre, titulo: hoja.linea('REPORTE DE COTIZACIONES') }, { arriba: hoja.hoja })
const totales = hoja.renglones.find((r) => /^Total de venta, sin/.test(r))
if (totales) await tomarEntera('08-totales', { totales: hoja.linea(totales) })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración desarchivó la ${ARCHIVADA} y bajó ${pdf.nombre}.`)

/** Fuera de cámara, como en el video de Ventas: sube la 9701-2026 y la archiva con su motivo. */
async function archivarFueraDeCamara() {
  const ventas = await entrar('ventas', formato)
  await ventas.ir('/cotizaciones/pdf')
  await ventas.pagina.getByRole('button', { name: 'Subir cotización' }).click()
  const v = ventas.pagina.getByRole('dialog')
  await v.waitFor()
  const campo = (c) => v.locator(`#cot-${c}`)
  await campo('archivo').setInputFiles({
    name: `Cotización ${ARCHIVADA}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfConTexto([`COTIZACION N° ${ARCHIVADA.replace('-', '- ')}`, 'Fecha : 01/12/2026', 'Señores : CONSTRUCTORA DEL SUR E.I.R.L.', 'TOLVA VOLQUETE 15 M3 - PISO PLANO', 'CANTIDAD : 01 UNIDAD', 'TOTAL S/ 46,800.00', 'PRECIO INCLUYE IGV', 'Documento de prueba del banco local de Metal Work.']),
  })
  await v.locator('[role="status"]').filter({ hasText: /Leído del archivo|No se/ }).waitFor({ timeout: 30000 }).catch(() => {})
  if (!(await campo('moneda').inputValue())) await campo('moneda').selectOption('PEN')
  if (!(await campo('igv').inputValue())) await campo('igv').selectOption('si')
  if (!(await campo('forma-pago').inputValue())) await campo('forma-pago').fill('50 % de adelanto y 50 % contra entrega')
  if (!(await campo('monto').inputValue())) await campo('monto').fill(TOTAL.toFixed(2))
  if (!(await campo('cliente').inputValue())) await campo('cliente').selectOption({ label: 'CONSTRUCTORA DEL SUR E.I.R.L.' })
  if (!(await campo('carroceria').inputValue())) await campo('carroceria').selectOption({ label: 'Tolva volquete' })
  await v.getByRole('button', { name: 'Subir y mandar a Gerencia' }).click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  await ventas.ir(`/cotizaciones/pdf?q=${ARCHIVADA}`)
  const t = ventas.pagina.locator('li[id]', { hasText: ARCHIVADA }).first()
  await t.locator('[data-archivar]').click()
  const f = t.locator('[data-archivar-formulario]')
  await f.locator('textarea').fill('El cliente compró la tolva en otro taller.')
  await Promise.all([ventas.pagina.waitForURL((u) => u.searchParams.get('estado') === 'ARCHIVADA', { timeout: 30000 }), f.getByRole('button', { name: 'Archivar la cotización' }).click()])
  await ventas.contexto.close()
  console.log(`  fuera de cámara: Ventas subió y archivó la ${ARCHIVADA}`)
}
