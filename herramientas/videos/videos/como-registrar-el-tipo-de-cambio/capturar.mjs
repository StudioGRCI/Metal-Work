/**
 * Las capturas de «Cómo registrar el tipo de cambio», con la cuenta de prueba de Contabilidad
 * (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-el-tipo-de-cambio/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. La demostración carga el cambio de todos los días, también el de
 * hoy; fuera de cámara se quita el de hoy de la base del banco (`enLaBaseDelBanco`), para que la
 * pantalla esté como una mañana cualquiera: sin el cambio del día. En cámara, Contabilidad lo
 * registra de verdad. La compra y la venta son inventadas; llevan tres decimales, así que la revisión
 * no las lee como importes y no se declaran. Los cambios de los otros días salen borrosos. Deja el
 * cambio de hoy registrado.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
// Inventados, con los tres decimales con que se publica el cambio.
const COMPRA = '3.750'
const VENTA = '3.760'

const quitados = enLaBaseDelBanco("delete from public.tipos_de_cambio where fecha = (now() at time zone 'America/Lima')::date returning fecha")
console.log(`  fuera de cámara: ${quitados ? `se quitó el cambio del ${quitados}` : 'hoy no tenía cambio'}`)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [Number(COMPRA), Number(VENTA)] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (nombre) => pagina.locator(`main #tc-${nombre}`)

// 1. Falta el cambio de hoy: la pantalla lo dice.
await ir('/tesoreria/tipo-de-cambio')
const falta = pagina.locator('main').getByText('Registrar el cambio de hoy', { exact: true })
await falta.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: 'Tipo de cambio', exact: true }), falta: cenido(falta) }, { arriba: pagina.locator('main h1') })

// 2. La compra y la venta que publica la SUNAT.
await campo('compra').fill(COMPRA)
await campo('venta').fill(VENTA)
await pagina.evaluate(() => document.activeElement?.blur())
const guardar = pagina.locator('main').getByRole('button', { name: 'Guardar cambio' })
await tomar('02-cambio', { fecha: campo('fecha'), compra: campo('compra'), venta: campo('venta'), fuente: campo('fuente'), guardar }, { arriba: pagina.locator('main h1') })

// 3. Guardado: el cambio de hoy queda registrado y entra a la lista.
await guardar.click()
const registrado = pagina.locator('main').getByText('Cambio de hoy registrado', { exact: true })
await registrado.waitFor({ timeout: 20000 })
await pagina.evaluate(() => document.activeElement?.blur())
const hoyEnLaLista = pagina.locator('main tbody tr').first()
await hoyEnLaLista.getByText(COMPRA).waitFor()
await tomar(
  '03-registrado',
  { registrado: cenido(registrado), valores: cenido(pagina.locator('main').getByText(/^Compra [\d.]+ · venta [\d.]+$/)), fila: hoyEnLaLista, fecha: campo('fecha'), guardar },
  { arriba: pagina.locator('main h1') },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Cambio de hoy: compra ${COMPRA}, venta ${VENTA}.`)
