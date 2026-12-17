/**
 * Las capturas de «Cómo aprobar o rechazar una cotización», con la cuenta de
 * prueba de Gerencia (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-aprobar-o-rechazar-una-cotizacion/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`BANCO_CLAVE='…' ./herramientas/banco/preparar.sh`).
 *
 * Fuera de cámara, Ventas sube dos cotizaciones INVENTADAS de una unidad para
 * un cliente de los datos de demostración. En cámara, Gerencia aprueba la
 * primera con un toque y rechaza la segunda diciendo por qué.
 *
 * Las listas se abren buscando el número de cada una (`?q=`): así no sale en
 * pantalla ninguna otra cotización ni su monto. Ningún documento trae RUC. Los
 * montos son inventados y se declaran abajo con las mismas constantes con que
 * se escriben: la revisión automática deja pasar solo esos.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CLIENTE = 'TRANSPORTES ANDINOS S.A.C.' // de los datos de demostración del banco
const MONEDA = 'USD'
const APROBAR = { numero: '9001-2026', total: 52000, producto: 'SEMIRREMOLQUE PLATAFORMA 3 EJES', carroceria: 'Plataforma' }
const RECHAZAR = { numero: '9002-2026', total: 48500, producto: 'SEMIRREMOLQUE CAMA BAJA 3 EJES', carroceria: 'Cama baja' }
const OBSERVACION = 'El plazo de entrega debe ser de 60 días, como pidió el cliente.'
const dinero = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const archivo = (c) => ({
  name: `Cotización ${c.numero}.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([
    `COTIZACION N° ${c.numero.replace('-', '- ')}`,
    'Fecha : 01/12/2026',
    `Señores : ${CLIENTE}`,
    c.producto,
    'CANTIDAD : 01 UNIDAD',
    `TOTAL US$ ${dinero(c.total)}`,
    'PRECIO NO INCLUYE IGV',
    'Documento de prueba del banco local de Metal Work.',
  ]),
})

// Fuera de cámara: Ventas sube las dos.
{
  const ventas = await entrar('ventas')
  for (const c of [APROBAR, RECHAZAR]) {
    // Si ya se subió en una corrida anterior sobre el mismo banco, no se sube otra vez.
    await ventas.ir(`/cotizaciones/pdf?q=${c.numero}`)
    if (await ventas.pagina.locator('li[id]', { hasText: c.numero }).count()) continue
    await ventas.pagina.getByRole('button', { name: 'Subir cotización' }).click()
    const ventana = ventas.pagina.getByRole('dialog')
    await ventana.waitFor()
    const campo = (id) => ventana.locator(`#cot-${id}`)
    await campo('archivo').setInputFiles(archivo(c))
    await ventana.locator('[role="status"]').filter({ hasText: 'Leído del archivo' }).waitFor({ timeout: 30000 })
    if (!(await campo('unidades').inputValue())) await campo('unidades').fill('1')
    if (!(await campo('moneda').inputValue())) await campo('moneda').selectOption(MONEDA)
    if (!(await campo('igv').inputValue())) await campo('igv').selectOption('no')
    if (!(await campo('forma-pago').inputValue())) await campo('forma-pago').fill('50 % de adelanto y 50 % contra entrega')
    if (!(await campo('monto').inputValue())) await campo('monto').fill(c.total.toFixed(2))
    if (!(await campo('cliente').inputValue())) await campo('cliente').selectOption({ label: CLIENTE })
    if (!(await campo('carroceria').inputValue())) await campo('carroceria').selectOption({ label: c.carroceria })
    await ventana.getByRole('button', { name: 'Subir y mandar a Gerencia' }).click()
    await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  }
  await ventas.contexto.close()
}

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  montosInventados: [
    { moneda: MONEDA, valor: APROBAR.total },
    { moneda: MONEDA, valor: RECHAZAR.total },
  ],
})
const tarjetaDe = (c) => pagina.locator('li[id]', { hasText: c.numero }).first()

// 1. Por dónde se entra: Cotización, en «Por aprobar»; la que espera, con su PDF y su total.
await ir(`/cotizaciones/pdf?estado=POR_REVISAR&q=${APROBAR.numero}`)
const primera = tarjetaDe(APROBAR)
await primera.waitFor()
await tomar('01-por-revisar', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Cotización' }),
  tarjeta: primera,
})
await tomar('02-pdf', {
  pdf: primera.getByRole('link', { name: /Abrir el PDF/ }),
  total: cenido(primera.getByText(/Total de venta/)),
})

// 2. Aprobar: un toque.
const aprobar = primera.getByRole('button', { name: 'Aprobar', exact: true })
await tomar('03-aprobar', { aprobar })
await aprobar.click()
const falta = primera.getByText(/Falta que Administración/)
await falta.waitFor({ timeout: 30000 })
await tomar('04-aprobada', { falta: cenido(falta) })

// 3. Rechazar: dice por qué.
await ir(`/cotizaciones/pdf?estado=POR_REVISAR&q=${RECHAZAR.numero}`)
const segunda = tarjetaDe(RECHAZAR)
await segunda.waitFor()
const rechazar = segunda.getByRole('button', { name: 'Rechazar', exact: true })
await tomar('05-rechazar', { rechazar, tarjeta: segunda })
await rechazar.click()
const porque = segunda.getByRole('textbox', { name: 'Por qué se rechaza' })
await porque.fill(OBSERVACION)
const confirmar = segunda.getByRole('button', { name: 'Rechazar la cotización' })
await tomar('06-por-que', { porque, confirmar })
await confirmar.click()
await segunda.getByText('Rechazada', { exact: true }).first().waitFor({ timeout: 30000 })

// 4. Queda rechazada, con lo que dijo Gerencia, y vuelve a Ventas: el recorrido lo dice.
await ir(`/cotizaciones/pdf?q=${RECHAZAR.numero}`)
await segunda.waitFor()
const dicho = segunda.getByText(/El plazo de entrega debe ser/).first()
await dicho.waitFor({ timeout: 30000 })
await segunda.locator('details[data-recorrido] summary').click()
const ahora = segunda.locator('li[data-situacion="AHORA"]')
await ahora.waitFor()
await tomar('07-rechazada', { observacion: cenido(dicho), ahora: cenido(ahora) }, { arriba: segunda })

await cerrar()
console.log(`Capturas de ${formato} listas. Cotizaciones de prueba: ${APROBAR.numero} y ${RECHAZAR.numero}.`)
