/**
 * Las capturas de «Cómo cargar la OT con el código interno sugerido», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cargar-la-ot-con-el-codigo-interno-sugerido/capturar.mjs horizontal
 *
 * Entrega 2 de Administración, pedido 9 (PR 375). Fuera de cámara, Ventas sube una cotización
 * INVENTADA (la 9702-2026, sin RUC) de una tolva volquete de piso semicircular, la carrocería
 * que en la demostración ya tiene código (VSC_SR_O4_11_26/45), y Gerencia la aprueba. En cámara,
 * Administración abre «Subir el PDF de la OT»: el código nace armado, escribe un cero donde va
 * la letra O y el sistema avisa, vuelve al sugerido, sube la OT (un PDF inventado) y guarda.
 * Se detiene si la 9702-2026 ya existe: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, entrar, enLaBaseDelBanco, formatoPedido, IMPORTES, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = '9702-2026'
const CLIENTE = 'TRANSPORTES ANDINOS S.A.C.' // de los datos de demostración del banco
const CARROCERIA = 'Tolva volquete · piso semicircular'
const TOTAL = 52000 // inventado
const OT = '9702-2026' // el número de la OT de prueba
const dinero = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

if (enLaBaseDelBanco(`select count(*) from public.cotizaciones_pdf where numero = '${NUMERO}'`) !== '0') {
  throw new Error(`La ${NUMERO} ya está en el banco: rehazlo con preparar.sh antes de otra corrida.`)
}

// Fuera de cámara: Ventas sube la cotización y Gerencia la aprueba.
{
  const ventas = await entrar('ventas', formato)
  await ventas.ir('/cotizaciones/pdf')
  await ventas.pagina.getByRole('button', { name: 'Subir cotización' }).click()
  const ventana = ventas.pagina.getByRole('dialog')
  await ventana.waitFor()
  const campo = (id) => ventana.locator(`#cot-${id}`)
  await campo('archivo').setInputFiles({
    name: `Cotización ${NUMERO}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfConTexto([
      `COTIZACION N° ${NUMERO.replace('-', '- ')}`,
      'Fecha : 02/12/2026',
      `Señores : ${CLIENTE}`,
      'SEMIRREMOLQUE TOLVA VOLQUETE - PISO SEMICIRCULAR',
      'CANTIDAD : 01 UNIDAD',
      `TOTAL S/ ${dinero(TOTAL)}`,
      'PRECIO INCLUYE IGV',
      'Documento de prueba del banco local de Metal Work.',
    ]),
  })
  await ventana.locator('[role="status"]').filter({ hasText: /Leído del archivo|No se/ }).waitFor({ timeout: 30000 }).catch(() => {})
  if (!(await campo('moneda').inputValue())) await campo('moneda').selectOption('PEN')
  if (!(await campo('igv').inputValue())) await campo('igv').selectOption('si')
  if (!(await campo('forma-pago').inputValue())) await campo('forma-pago').fill('50 % de adelanto y 50 % contra entrega')
  if (!(await campo('monto').inputValue())) await campo('monto').fill(TOTAL.toFixed(2))
  await campo('cliente').selectOption({ label: CLIENTE })
  await campo('carroceria').selectOption({ label: CARROCERIA })
  await ventana.getByRole('button', { name: 'Subir y mandar a Gerencia' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  await ventas.contexto.close()

  const gerencia = await entrar('gerencia', formato)
  await gerencia.ir('/cotizaciones/pdf?estado=POR_REVISAR')
  const suya = gerencia.pagina.locator('li[id]', { hasText: NUMERO }).first()
  await suya.getByRole('button', { name: 'Aprobar', exact: true }).click()
  await suya.getByText(/Falta que Administración/).waitFor({ timeout: 30000 })
  await gerencia.contexto.close()
  console.log(`  fuera de cámara: Ventas subió la ${NUMERO} y Gerencia la aprobó`)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  montosInventados: [{ moneda: 'PEN', valor: TOTAL }],
  tapar: (p) => p.locator('[data-tapar]'),
})
// Solo los importes y los números largos: el código interno es la tarea y se ve.
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b`, dejar: [TOTAL] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Cotización › «Aprobadas que esperan OT».
await ir('/cotizaciones/pdf?estado=APROBADA_SIN_OT')
const pastilla = pagina.getByRole('link', { name: /^Aprobadas que esperan OT/ })
const tarjeta = pagina.locator('li[id]', { hasText: NUMERO }).first()
await tarjeta.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Cotización/ }), pastilla })

// 2. La cotización aprobada y su botón.
const cargar = tarjeta.getByRole('button', { name: 'Subir el PDF de la OT' })
const crear = tarjeta.getByRole('link', { name: 'Crear la OT' }).or(tarjeta.getByRole('button', { name: 'Crear la OT' }))
await tomar('02-tarjeta', { numero: cenido(tarjeta.getByText(NUMERO, { exact: true }).first()), cargar, crear }, { arriba: tarjeta })

// 3. El código nace armado y dice de dónde sale.
await cargar.click()
const codigo = pagina.locator('#eo-codigo-interno')
await codigo.waitFor({ state: 'visible', timeout: 15000 })
const ventana = pagina.getByRole('dialog')
const sugerido = await codigo.inputValue()
if (!/^VSC_SR_O4_11_26\/\d+$/.test(sugerido)) throw new Error(`El código sugerido es «${sugerido}»; se esperaba VSC_SR_O4_11_26/… de la demostración.`)
const linea = pagina.locator('[data-codigo-sugerido]')
await linea.waitFor()
await tomar('03-sugerido', { codigo, linea }, { arriba: ventana.locator('h2').first() })

// 4. Un cero donde va la letra O: el sistema avisa.
await codigo.fill(sugerido.replace('_O4_', '_04_'))
const forma = pagina.locator('[data-forma-del-codigo]')
await forma.getByText(/letra O/).waitFor({ timeout: 10000 })
const volver = pagina.locator('[data-volver-al-sugerido]')
await tomar('04-aviso', { codigo, forma, volver }, { arriba: ventana.locator('h2').first() })

// 5. «Volver al sugerido».
await volver.click()
await pagina.waitForFunction((s) => document.querySelector('#eo-codigo-interno')?.value === s, sugerido)

// 6. El PDF de la OT, su número y el tipo de unidad.
await ventana.locator('input[type="file"]').first().setInputFiles({
  name: `OT ${OT}.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([
    `ORDEN DE TRABAJO N ${OT}`,
    `CLIENTE: ${CLIENTE}`,
    'PRODUCTO: SEMIRREMOLQUE TOLVA VOLQUETE PISO SEMICIRCULAR',
    'FECHA DE ENTREGA DE LA UNIDAD: 15 de marzo de 2027',
    'Documento de prueba del banco local de Metal Work.',
  ]),
})
await ventana.getByText(/Datos leídos del PDF|No se reconocieron|No se pudo leer/).waitFor({ timeout: 30000 }).catch(() => {})
if ((await codigo.inputValue()) !== sugerido) await codigo.fill(sugerido)
const numero = pagina.locator('#eo-numero')
if (!(await numero.inputValue())) await numero.fill(OT)
const tipo = pagina.locator('#eo-tipo')
await tipo.selectOption('SEMIRREMOLQUE')
const guardar = ventana.getByRole('button', { name: 'Guardar código y OT' })
await tomar('05-ot', { archivo: ventana.locator('[class*="group/archivo"]').first(), numero, tipo }, { arriba: ventana.locator('[class*="group/archivo"]').first() })
await guardar.scrollIntoViewIfNeeded()
await tomar('06-guardar', { guardar })

// 7. Guardado: la tarjeta lleva el código y la OT.
await guardar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
await ir(`/cotizaciones/pdf?q=${encodeURIComponent(NUMERO)}`)
const lista = pagina.locator('li[id]', { hasText: NUMERO }).first()
await lista.getByText(sugerido).first().waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('07-cargada', { codigo: cenido(lista.getByText(sugerido).first().locator('xpath=..')) }, { arriba: lista })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración cargó la OT de la ${NUMERO} con ${sugerido}.`)
