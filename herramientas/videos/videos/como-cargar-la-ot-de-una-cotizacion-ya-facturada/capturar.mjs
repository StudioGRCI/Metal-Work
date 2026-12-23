/**
 * Las capturas de «Cómo cargar la OT de una cotización ya facturada», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 * Regla 2 del plan de áreas conectadas (entrega 6A): Contabilidad facturó la cotización antes de su OT,
 * y a Administración le quedó el pendiente en «Entre áreas». Al cargar la OT, la factura toma el código
 * interno sola, el pendiente se cierra y Contabilidad recibe el aviso.
 *
 * Va detrás de «Cómo facturar una cotización que todavía no tiene OT», que deja la cotización inventada
 * 9061-2026 facturada sin código. En cámara, Administración carga su OT con un PDF inventado aquí
 * (`pdfConTexto`): el número de la OT y el código interno también son inventados.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const COTIZACION = '9061-2026' // la que dejó facturada el video de Contabilidad
const CLIENTE = 'TRANSPORTES ANDINOS S.A.C.' // de los datos de demostración del banco
const ORDEN = { numero: '9161-2026', codigo: 'CMB_SR_O3_4_26/961', entrega: '15 de marzo de 2027' } // inventados
const FACTURA = 'E001-9061'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const [pendiente] = (
  await base.query(
    `select p.id::text from public.pendientes_entre_areas p
       join public.facturas_venta f on f.id = p.documento_id
       join public.cotizaciones_pdf c on c.id = f.cotizacion_pdf_id
      where p.regla_codigo = 'CODIGO_INTERNO_PARA_FACTURAR' and p.estado = 'ABIERTO' and c.numero = $1 and f.codigo_interno is null`,
    [COTIZACION],
  )
).rows
await base.end()
if (!pendiente) throw new Error(`La cotización ${COTIZACION} no tiene una factura esperando su OT: corre antes el video de Contabilidad.`)

const archivoOrden = {
  name: `OT ${ORDEN.numero}.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([
    `ORDEN DE TRABAJO N ${ORDEN.numero}`,
    `CLIENTE: ${CLIENTE}`,
    'PRODUCTO: SEMIRREMOLQUE CAMA BAJA 3 EJES',
    `FECHA DE ENTREGA DE LA UNIDAD: ${ORDEN.entrega}`,
    'Documento de prueba del banco local de Metal Work.',
  ]),
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
// La lista de cotizaciones trae los montos de la demostración: salen borrosos.
const tomar = tapando(pagina, tomarEntera)
// Lo que se resalta al final es el código interno que se acaba de poner: ese se lee.
const tomarConCodigo = tapando(pagina, tomarEntera, { patron: IMPORTES })
const principal = pagina.locator('main')
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. En el Dashboard, «Te toca» lleva a «Entre áreas».
await ir('/')
const teToca = principal.locator('a[href^="/entre-areas"]').filter({ visible: true }).first()
await teToca.waitFor({ timeout: 30000 })
await tomar('01-te-toca', { toca: cenido(teToca) }, { arriba: teToca })

// 2. «Entre áreas»: la factura que espera su OT, a nombre de Administración.
await teToca.click()
await pagina.waitForURL((u) => u.pathname === '/entre-areas', { timeout: 30000 })
const fila = principal.locator(`[data-entre-areas="pendiente:${pendiente.id}"]`).filter({ visible: true }).first()
await fila.waitFor({ timeout: 30000 })
// 3. «Abrir» lleva a la cotización, con «Subir el PDF de la OT».
const abrirla = fila.getByRole('link', { name: /Abrir/ })
await tomar('02-abrir', { fila: cenido(fila), abrir: abrirla }, { arriba: fila })
await Promise.all([pagina.waitForURL((u) => u.pathname === '/cotizaciones/pdf', { timeout: 30000 }), abrirla.click()])
const tarjeta = principal.locator('li[id]', { hasText: COTIZACION }).first()
await tarjeta.waitFor({ timeout: 30000 })
const subir = tarjeta.getByRole('button', { name: 'Subir el PDF de la OT' }).first()
await subir.waitFor({ timeout: 30000 })
await tomar('03-cotizacion', { numero: cenido(tarjeta.getByText(COTIZACION).first()), subir }, { arriba: tarjeta })

// 4. La ventana avisa que la factura ya está y toma el código que pongas.
await subir.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const nota = ventana.locator('[data-unidad-ya-facturada]')
await nota.waitFor()
await tomar('04-ventana', { nota: cenido(nota), titulo: cenido(ventana.locator('h2').first()) })

// 5. El PDF de la OT, su número y el código interno, y guardar.
await ventana.locator('input[type="file"]').setInputFiles(archivoOrden)
await ventana.getByText(/Datos leídos del PDF|No se reconocieron|No se pudo leer/).waitFor({ timeout: 30000 }).catch(() => {})
await ventana.locator('input[name="codigo_interno"]').fill(ORDEN.codigo)
if (!(await ventana.locator('input[name="numero"]').inputValue())) await ventana.locator('input[name="numero"]').fill(ORDEN.numero)
if (!(await ventana.locator('select[name="tipo_unidad"]').inputValue())) await ventana.locator('select[name="tipo_unidad"]').selectOption('SEMIRREMOLQUE')
await quieto()
const guardar = ventana.getByRole('button', { name: 'Guardar código y OT' })
await tomar('05-datos', { codigo: ventana.locator('input[name="codigo_interno"]'), numero: ventana.locator('input[name="numero"]') })
await guardar.scrollIntoViewIfNeeded()
await tomar('06-guardar', { guardar })
await guardar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })

// 6. La cotización queda con su código y su OT, y el pendiente se fue de «Entre áreas».
await ir(`/cotizaciones/pdf?q=${encodeURIComponent(COTIZACION)}`)
await tarjeta.waitFor({ timeout: 30000 })
const codigo = tarjeta.getByText(ORDEN.codigo).first()
await codigo.waitFor({ timeout: 30000 })
await tomarConCodigo('07-con-codigo', { codigo: cenido(codigo), numero: cenido(tarjeta.getByText(COTIZACION).first()) }, { arriba: tarjeta })
await ir('/entre-areas')
await principal.locator('h1').first().waitFor()
if (await principal.locator(`[data-entre-areas="pendiente:${pendiente.id}"]`).filter({ visible: true }).count()) {
  throw new Error('El pendiente de la factura sigue abierto después de cargar la OT.')
}
const tarjetaArea = principal.locator('[data-area-entre-areas="Administración"]').first()
// El guion resalta el título; si a Administración le queda otro pendiente, también su tarjeta.
const titulo = cenido(principal.locator('h1').first())
await tomar('08-sin-pendiente', (await tarjetaArea.count()) ? { titulo, area: cenido(tarjetaArea) } : { titulo }, { arriba: principal.locator('h1').first() })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración cargó la OT ${ORDEN.numero} de ${COTIZACION}; la factura ${FACTURA} tomó ${ORDEN.codigo}.`)
