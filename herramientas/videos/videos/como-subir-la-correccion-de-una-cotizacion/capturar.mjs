/**
 * Las capturas de «Cómo subir la corrección de una cotización», con la cuenta
 * de prueba de Ventas (`ventas.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-subir-la-correccion-de-una-cotizacion/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado y, sobre él, `como-aprobar-o-rechazar-una-cotizacion`:
 * este video parte de la cotización INVENTADA 9002-2026 que Gerencia rechazó
 * ahí con su observación. Si no la encuentra rechazada, se detiene y lo dice.
 *
 * En cámara, Ventas lee lo que observó Gerencia, sube el PDF corregido (otro
 * documento inventado, con el plazo que pidió el cliente) y la cotización vuelve
 * a Gerencia con el mismo número. La lista se abre buscando su número: no sale
 * ninguna otra cotización ni su monto. El documento no trae RUC.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = '9002-2026'
const CLIENTE = 'TRANSPORTES ANDINOS S.A.C.' // de los datos de demostración del banco
const MONEDA = 'USD'
const TOTAL = 48500 // el mismo de la versión rechazada: se corrigió el plazo, no el precio
const MOTIVO = 'Se cambió el plazo de entrega a 60 días, como pidió el cliente.'
const dinero = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const corregido = {
  name: `Cotización ${NUMERO} corregida.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([
    `COTIZACION N° ${NUMERO.replace('-', '- ')}`,
    'Fecha : 01/12/2026',
    `Señores : ${CLIENTE}`,
    'SEMIRREMOLQUE CAMA BAJA 3 EJES',
    'CANTIDAD : 01 UNIDAD',
    'PLAZO DE ENTREGA : 60 DIAS',
    `TOTAL US$ ${dinero(TOTAL)}`,
    'PRECIO NO INCLUYE IGV',
    'Documento de prueba del banco local de Metal Work.',
  ]),
}

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'ventas',
  montosInventados: [{ moneda: MONEDA, valor: TOTAL }],
  // El campo del monto lo muestra sin separador de miles («48500.00») y la lectura
  // del video se come una cifra («4850.00»): es el mismo monto inventado, pero no
  // se puede distinguir de otro. El video no habla del monto: el campo va borroso.
  tapar: (p) => p.locator('#corregir-monto'),
})
const tarjeta = pagina.locator('li[id]', { hasText: NUMERO }).first()

// 1. La rechazada dice qué observó Gerencia.
await ir(`/cotizaciones/pdf?q=${NUMERO}`)
await tarjeta.waitFor()
if (!(await tarjeta.getByText('Rechazada', { exact: true }).count())) {
  console.error(`La cotización ${NUMERO} no está rechazada: corre antes como-aprobar-o-rechazar-una-cotizacion sobre un banco recién preparado.`)
  process.exit(1)
}
const observacion = tarjeta.getByText(/El plazo de entrega debe ser/).first()
const subir = tarjeta.getByRole('button', { name: 'Subir corrección' })
await tomar('01-rechazada', {
  observacion: cenido(observacion),
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Cotización' }),
})
await tomar('02-boton', { subir })

// 2. La ventana repite lo que observó Gerencia.
await subir.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await tomar('03-ventana', { titulo: cenido(ventana.locator('h2').first()), observo: cenido(ventana.getByText('Lo que observó Gerencia:').locator('xpath=..')) })

// 3. El archivo corregido y qué se corrigió.
const archivo = ventana.locator('[id^="corregir-archivo-"]')
await archivo.setInputFiles(corregido)
await ventana.getByText(/Leído del archivo|No se reconoc|No se pudo leer/).first().waitFor({ timeout: 30000 }).catch(() => {})
const monto = ventana.locator('#corregir-monto')
if ((await monto.count()) && !(await monto.inputValue())) await monto.fill(TOTAL.toFixed(2))
const moneda = ventana.locator('#corregir-moneda')
if ((await moneda.count()) && !(await moneda.inputValue())) await moneda.selectOption(MONEDA)
const igv = ventana.locator('#corregir-igv')
if ((await igv.count()) && !(await igv.inputValue())) await igv.selectOption('no')
const formaPago = ventana.locator('#corregir-forma-pago')
if ((await formaPago.count()) && !(await formaPago.inputValue())) await formaPago.fill('Contado contra entrega')
const motivo = ventana.locator('[id^="corregir-motivo-"]')
await motivo.fill(MOTIVO)
await tomar('04-archivo', { archivo: ventana.getByText(corregido.name).first() }, { arriba: formato === 'horizontal' ? undefined : motivo })
await tomar('05-motivo', { motivo })

// 4. Guardar y enviar.
const guardar = ventana.getByRole('button', { name: 'Guardar versión y enviar a Gerencia' })
await tomar('06-guardar', { guardar })
await guardar.click()
await ventana.waitFor({ state: 'hidden', timeout: 60000 })

// 5. Vuelve a Gerencia con el mismo número; la anterior queda en el historial.
await ir(`/cotizaciones/pdf?q=${NUMERO}`)
await tarjeta.waitFor()
const version = tarjeta.getByText(/versión 2/).first()
await version.waitFor({ timeout: 30000 })
await tarjeta.locator('details[data-recorrido] summary').click()
const ahora = tarjeta.locator('li[data-situacion="AHORA"]')
await ahora.waitFor()
await tomar('07-enviada', {
  version: cenido(version),
  historial: cenido(tarjeta.getByText(/Historial: 1 versión anterior/).first()),
  ahora: cenido(ahora),
}, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. Cotización de prueba: ${NUMERO}, versión 2.`)
