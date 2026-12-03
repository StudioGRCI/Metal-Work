/**
 * Las capturas de «Cómo validar el RQ de otra área», con la cuenta de prueba de Requerimientos
 * (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-validar-el-rq-de-otra-area/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae un pedido de Maestranza esperando
 * validación (RQ-0014-2026, «Arnés eléctrico…»). Requerimientos lo valida con una nota y pasa a
 * Almacén; el banco queda con ese pedido validado: rehacerlo antes de otra corrida.
 *
 * El plan decía «pasarlo a Logística», pero el botón dice «Validar y pasar a Almacén»: Almacén revisa
 * el stock y Logística compra solo lo que falta. El video dice lo que hace el sistema.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = 'RQ-0014-2026'
const NOTA = 'Revisar primero el almacén de consumibles.'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'requerimientos',
  tapar: (p) => p.locator('main :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d/ }),
})

// 1. El aviso: hay pedidos de las áreas esperando.
await ir('/requerimientos')
const banda = pagina.locator('[data-pedidos-por-validar]')
await banda.waitFor()
await tomar('01-aviso', { banda })

// 2. Solo los que esperan su validación.
await ir('/requerimientos?ver=validar')
const tarjeta = pagina.locator(`[data-rq="${NUMERO}"]`)
await tarjeta.waitFor()
await tomar(
  '02-pedido',
  { estado: cenido(tarjeta.getByText('Por validar', { exact: true }).first()), validar: tarjeta.getByRole('button', { name: /^Validar el pedido/ }), corregir: tarjeta.getByRole('button', { name: /^Corregir el requerimiento/ }), rechazar: tarjeta.getByRole('button', { name: /^Rechazar el pedido/ }) },
  { arriba: tarjeta },
)

// 3. Lo que pide: el área, la justificación y el insumo.
await tomar(
  '03-detalle',
  { area: cenido(tarjeta.getByText(/^Maestranza · /)), insumo: cenido(tarjeta.getByText(/Arnés eléctrico completo para carrocería/)) },
  { arriba: tarjeta },
)

// 4. Validar con una nota.
await tarjeta.getByRole('button', { name: /^Validar el pedido/ }).click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const nota = ventana.locator('textarea[name="nota"]')
await nota.fill(NOTA)
await nota.blur()
const validar = ventana.getByRole('button', { name: 'Validar y pasar a Almacén' })
await tomar('04-ventana', { nota, validar })

// 5. Validado: el pedido sale de «Por validar» y sigue en el recorrido.
await validar.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
await ir('/requerimientos')
const validado = pagina.locator(`[data-rq="${NUMERO}"]`)
await validado.waitFor()
const etapas = validado.locator('ol[aria-label^="En qué va"]')
await tomar('05-validado', { etapas, nota: validado.locator('[data-nota-validacion]') }, { arriba: validado })

await cerrar()
console.log(`Capturas de ${formato} listas. Requerimientos validó ${NUMERO}.`)
