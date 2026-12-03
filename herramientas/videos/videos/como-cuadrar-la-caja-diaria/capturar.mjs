/**
 * Las capturas de «Cómo cuadrar la caja diaria», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cuadrar-la-caja-diaria/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la caja chica con el día abierto y un
 * pago que entró solo desde Cuentas por pagar. Tesorería revisa sus movimientos, escribe lo que
 * contó y cierra el día. El saldo con que empieza, lo que salió y el saldo con que termina son de
 * la demostración y se declaran (`montosInventados`); los saldos de las otras cuentas, los demás
 * importes y los números de operación salen borrosos. Deja cerrado el día de la caja chica:
 * rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CUENTA = 'Caja chica' // de los datos de demostración del banco
const INICIAL = 2186.5
const EGRESOS = 95
const FINAL = 2091.5
const DIFERENCIA = 0 // lo contado menos lo que dice la caja: cuadra

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [INICIAL, EGRESOS, FINAL, DIFERENCIA].map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [INICIAL, EGRESOS, FINAL, DIFERENCIA] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
// La tabla de saldos del día es la primera; cada cuenta tiene después su tarjeta con sus movimientos.
const filaDeSaldos = () => pagina.locator('main table').first().locator('tbody tr', { hasText: CUENTA }).locator('visible=true').first()
const tarjeta = pagina.locator('main [id^="cuenta-"]', { hasText: 'Efectivo · soles' }).first()

// 1. La caja diaria: cada cuenta con lo que entró, lo que salió y su saldo.
await ir('/tesoreria/caja-diaria')
await filaDeSaldos().waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Caja diaria/ }), saldos: filaDeSaldos() }, { arriba: pagina.locator('main h1') })

// 2. Los movimientos de la cuenta: los pagos y los cobros entran solos.
await tarjeta.waitFor()
const movimiento = tarjeta.locator('tbody tr', { hasText: 'Se anula en' }).first()
await tomar(
  '02-movimientos',
  {
    cuenta: cenido(tarjeta.locator('span', { hasText: CUENTA }).first()),
    movimiento,
    registrar: tarjeta.locator(`[data-registrar-movimiento="${CUENTA}"]`),
  },
  { arriba: tarjeta },
)

// 3. «Cerrar el día», cuando ya está todo anotado.
const cerrarDia = tarjeta.locator(`[data-cerrar-dia="${CUENTA}"]`)
await tomar('03-cerrar', { resumen: cenido(tarjeta.getByText(/empieza el día con/).first()), cerrar: cerrarDia }, { arriba: tarjeta })

// 4. La ventana: la caja dice un saldo, y se escribe lo que se contó.
await cerrarDia.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
const contado = ventana.locator('[name="saldo_banco"]')
await tomar('04-ventana', { dice: cenido(ventana.getByText(/^La caja dice/).first()), contado })

// 5. Lo contado cuadra con la caja.
await contado.fill(FINAL.toFixed(2))
await contado.blur()
const cuadra = ventana.getByText('Cuadra con la caja.', { exact: true })
await cuadra.waitFor()
const confirmar = ventana.getByRole('button', { name: 'Cerrar el día' })
await tomar('05-cuadra', { contado, cuadra: cenido(cuadra), observaciones: ventana.locator('[name="observaciones"]') })
await confirmar.scrollIntoViewIfNeeded()
await tomar('06-confirmar', { foto: cenido(ventana.getByText('Elegir el PDF o la foto').first()), confirmar })
await confirmar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 6. Cerrado: el día ya no cambia, y queda lo contado junto al saldo.
const estado = () => filaDeSaldos().getByText('Cerrado', { exact: true }).locator('visible=true').first()
await estado().waitFor({ timeout: 20000 })
await tomar('07-cerrado', { saldos: filaDeSaldos(), estado: estado() }, { arriba: pagina.locator('main h1') })

// 7. Y en la cuenta queda quién lo cerró, cuándo y con cuánto.
const cierre = tarjeta.getByText(/^Cerrado por/).locator('visible=true').first()
await cierre.waitFor()
await tomar('08-quien', { cierre: cenido(cierre), reabrir: tarjeta.getByRole('button', { name: /Reabrir/ }).first() }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. Día cerrado de ${CUENTA}.`)
