/**
 * Las capturas de «Cómo avisar que lo entregado no llegó o llegó incompleto», con la cuenta de
 * prueba del supervisor de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-avisar-que-lo-entregado-no-llego/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae el RQ-0004-2026 de Maestranza, entregado
 * con una salida de 12 pernos del almacén. El supervisor anota que llegaron 9; la salida del kardex no
 * cambia, queda la nota con quién y cuándo. Deja esa nota en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = 'RQ-0004-2026' // de los datos de demostración del banco
const LLEGARON = '9'
const NOTA = 'Llegaron 9 pernos; en la caja faltaban 3.'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'sup.mtz',
  // Las medidas de los materiales («5/8"», «1.20 x 2.40 m») las lee la revisión como importes: se tapa el renglón que las trae.
  tapar: (p) =>
    p
      .locator(':is(main, [role="dialog"]) :is(.tabular, p, span, strong, li):not(:has(button, a, [role="radio"])):not([data-cierre] *)')
      .filter({ hasText: /S\/\s*-?\d|\d\.\d\d x|\d\/\d"/ })
      // Los códigos de las otras tarjetas del fondo («…N3_10_26/43») se leen como importes cuando dos tomas se funden.
      .or(p.locator(`main [data-rq]:not([data-rq="${NUMERO}"]) .font-mono`)),
})

// 1. El RQ entregado, en la lista de su área.
await ir('/requerimientos')
const tarjeta = pagina.locator(`[data-rq="${NUMERO}"]`)
await tarjeta.waitFor()
await tomar('01-entregado', { estado: cenido(tarjeta.getByText('Entregado con faltante', { exact: true }).first()) }, { arriba: tarjeta })

// 2. Su insumo, con lo que salió del almacén y el botón.
await tarjeta.locator('summary').first().click()
const boton = tarjeta.getByRole('button', { name: '¿No llegó o llegó incompleto?' })
await boton.waitFor()
const salio = tarjeta.getByText(/^Salió 12 UND/)
await tomar('02-salida', { salio: cenido(salio), boton }, { arriba: salio })

// 3. Qué pasó: la ventana.
await boton.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const incompleto = ventana.getByLabel('Llegó incompleto')
await incompleto.check()
const recibido = ventana.locator('input[name="recibido"]')
await recibido.fill(LLEGARON)
await recibido.blur()
await tomar('03-que-paso', { tipo: ventana.locator('fieldset').first(), recibido })

// 4. La nota para Almacén.
const nota = ventana.locator('textarea[name="nota"]')
await nota.fill(NOTA)
await nota.blur()
const anotar = ventana.getByRole('button', { name: 'Anotar', exact: true })
await tomar('04-nota', { nota, anotar })

// 5. Anotado: el aviso queda en la tarjeta.
await anotar.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
const hecho = tarjeta.locator('[data-anotado]').first()
await hecho.getByText(/./).first().waitFor({ timeout: 20000 })
await tomar('05-anotado', { hecho: cenido(hecho.getByText(/./).first()) }, { arriba: hecho })

await cerrar()
console.log(`Capturas de ${formato} listas. El supervisor anotó que ${NUMERO} llegó incompleto.`)
