/**
 * Las capturas de «Cómo crear la OT en el sistema» (PR 389), con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-crear-la-ot-en-el-sistema/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado, sin sembrar nada: la cotización 9583-2026 de la demostración es
 * de dos unidades y la segunda espera su OT. En cámara, Administración la crea en el sistema: el
 * número y el código ya vienen puestos, elige el tipo y la fecha, escribe el color en la ficha
 * técnica, desmarca un accesorio que el cliente no pidió y la emite. Se detiene si esa OT ya está.
 * De ella parten «Cómo corregir la ficha de una OT», «Cómo cambiar de cliente la unidad de una OT»
 * y los que siguen.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'
import {
  ACCESORIO_QUE_NO_PIDIO, alBorde, COLOR, COTIZACION_CON_OT_POR_CREAR, enUnMes, laOtDeLaTolva, lineaDeAccesorio, lineaDelColor,
} from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
if (laOtDeLaTolva()) {
  throw new Error(`La segunda unidad de la ${COTIZACION_CON_OT_POR_CREAR} ya tiene su OT: rehaz el banco con preparar.sh antes de otra corrida.`)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
// Los importes de la cotización y el RUC de prueba no son de la tarea.
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const quieto = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}
const tarjetaDe = (titulo) => pagina.locator('main').getByRole('heading', { name: titulo, exact: true }).first()

// 1. Cotización › «Aprobadas que esperan OT»: su tarjeta ofrece crear la OT.
await ir('/cotizaciones/pdf?estado=APROBADA_SIN_OT')
const tarjeta = pagina.locator('li[id]', { hasText: COTIZACION_CON_OT_POR_CREAR }).first()
await tarjeta.waitFor()
const crear = tarjeta.locator('a[data-crear-la-ot]')
await tomar('01-cotizacion', {
  entrada: menu.getByRole('link', { name: /^Cotización/ }),
  pestana: pagina.getByRole('link', { name: /^Aprobadas que esperan OT/ }),
  numero: cenido(tarjeta.getByText(COTIZACION_CON_OT_POR_CREAR, { exact: true }).first()),
  crear,
  subir: tarjeta.getByRole('button', { name: /^Subir el PDF de la OT/ }),
})

// 2. «Datos de la OT»: el número y el código ya vienen puestos.
await crear.click()
await pagina.waitForURL(/\/ordenes\/crear\?/, { timeout: 30000 })
const numero = pagina.locator('[data-numero-de-la-ot]')
await numero.waitFor({ timeout: 30000 })
const codigo = pagina.locator('#crear-codigo')
const sugerido = pagina.locator('#crear-codigo-sugerido')
await sugerido.waitFor()
await pagina.locator('#crear-tipo').selectOption('SEMIRREMOLQUE')
const fecha = pagina.locator('main input[type="date"]').first()
await fecha.fill(enUnMes(75))
await quieto()
await tomar('02-datos', {
  numero: cenido(numero, { margenVertical: -4 }),
  codigo,
  sugerido: cenido(sugerido),
  tipo: pagina.locator('#crear-tipo'),
  fecha,
}, { arriba: tarjetaDe('Datos de la OT') })

// 3. La ficha técnica nace de la plantilla de su carrocería.
const plantilla = pagina.locator('#crear-plantilla')
await tomar('03-plantilla', {
  plantilla,
  secciones: pagina.locator('details[data-seccion-de-ficha]').first(),
}, { arriba: tarjetaDe('Ficha técnica') })

// 4. Se abre una sección y se ajusta una línea: el color que pidió el cliente.
const pintura = pagina.locator('details[data-seccion-de-ficha="PINTURA"]')
await pintura.locator('summary').click()
const detalle = lineaDelColor(pintura)
await detalle.fill(COLOR.emitida)
await quieto()
await tomar('04-linea', { linea: detalle, seccion: cenido(pintura.locator('summary')) }, { arriba: pintura })

// 5. Los accesorios: «Incluye» se desmarca en lo que el cliente no pidió.
const accesorio = await lineaDeAccesorio(pagina, ACCESORIO_QUE_NO_PIDIO)
await accesorio.getByLabel('Incluye').uncheck()
await quieto()
const emitir = pagina.locator('[data-emitir-ot]')
await tomar('05-accesorios', {
  incluye: accesorio.locator('label', { hasText: 'Incluye' }),
  accesorio: accesorio,
  cuenta: cenido(pagina.getByText(/^\d+ incluidos de \d+$/)),
  emitir,
}, { arriba: tarjetaDe('Accesorios') })

// 6. Emitida: aprobada, con su PDF y su ficha. Diseño ya la tiene.
await emitir.click()
await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?creada=1/, { timeout: 60000 })
const aviso = pagina.locator('[data-ot-emitida]')
await aviso.waitFor({ timeout: 30000 })
const ot = laOtDeLaTolva()
if (!ot) throw new Error('La OT no quedó en el banco.')
await quieto()
await tomar('06-emitida', {
  // Con el margen de siempre, el recuadro corta el número que va arriba, en la ruta de la página.
  numero: cenido(pagina.locator('main h1').first(), { margenVertical: -6 }),
  aviso: cenido(aviso),
}, { arriba: pagina.locator('main').first() })

// 7. La ficha técnica, en el Resumen de la OT: el color sale como se escribió.
const ficha = pagina.locator('#ficha-tecnica')
if (!(await ficha.evaluate((d) => d.open))) await ficha.locator('> summary').click()
const color = ficha.getByText(COLOR.emitida)
await quieto()
await alBorde(ficha.getByText('PINTURA', { exact: true }), 260)
await tomar('07-ficha', { color: cenido(color), seccion: cenido(ficha.getByText('PINTURA', { exact: true })) })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración creó la OT ${ot.numero} (${ot.codigo}).`)
