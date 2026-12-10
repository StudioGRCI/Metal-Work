/**
 * Las capturas de «Cómo validar el RQ de otra área», con la cuenta de prueba de Requerimientos
 * (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-validar-el-rq-de-otra-area/capturar.mjs horizontal
 *
 * Va después de `como-pedir-material-para-una-ot`, sobre el mismo banco: el colaborador de Diseño
 * pidió solo los insumos para la OT 0003-2026, y el pedido llega «Por validar» con «falta el área
 * que lo necesita». Desde el 2026-12-09 (PR 357) Requerimientos pone al validarlo el área que lo
 * necesita, la justificación y, si quiere, la fecha; después pasa a Almacén. Si no está ese pedido,
 * se detiene: correr antes el video del colaborador. El banco queda con el pedido validado.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const AREA = 'Maestranza'
const JUSTIFICACION = 'Luces del furgón: instalación eléctrica de la carrocería.'
const NOTA = 'Revisar primero el almacén de repuestos eléctricos.'

/** La fecha de dentro de `dias` días en Lima, como la pide el campo de fecha. */
function enDias(dias) {
  const lima = new Date(Date.now() - 5 * 3600 * 1000 + dias * 86400 * 1000)
  return lima.toISOString().slice(0, 10)
}

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'requerimientos',
  // Los importes no son de esta tarea; las medidas de los materiales («1/8"») se leen como importes.
  tapar: (p) =>
    p.locator('main :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d|\d\.\d\d x|\d\/\d"/ }),
})

// 1. El aviso: hay pedidos de las áreas esperando.
await ir('/requerimientos')
const banda = pagina.locator('[data-pedidos-por-validar]')
await banda.waitFor()
await tomar('01-aviso', { banda })

// 2. Solo los que esperan su validación; el del colaborador dice que le falta el área.
await ir('/requerimientos?ver=validar')
const tarjeta = pagina.locator('[data-rq]', { hasText: 'falta el área que lo necesita' }).first()
if (!(await tarjeta.count())) throw new Error('No hay un pedido del colaborador por validar: corre antes como-pedir-material-para-una-ot.')
const numero = await tarjeta.getAttribute('data-rq')
await tomar(
  '02-pedido',
  {
    estado: cenido(tarjeta.getByText('Por validar', { exact: true }).first()),
    falta: cenido(tarjeta.getByText(/falta el área que lo necesita/).first()),
    insumos: tarjeta.locator('li[data-insumo="1"]').locator('xpath=ancestor::ul[1]'),
    validar: tarjeta.getByRole('button', { name: /^Validar el pedido/ }),
    corregir: tarjeta.getByRole('button', { name: /^Corregir el requerimiento/ }),
    rechazar: tarjeta.getByRole('button', { name: /^Rechazar el pedido/ }),
  },
  { arriba: tarjeta },
)

// 3. La ventana: el área que lo necesita, para qué es y la fecha.
await tarjeta.getByRole('button', { name: /^Validar el pedido/ }).click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const area = ventana.locator('[id^="rq-area-validacion-"]')
const justificacion = ventana.locator('[id^="rq-justificacion-validacion-"]')
const fecha = ventana.locator('[id^="rq-fecha-validacion-"]')
const nota = ventana.locator('textarea[name="nota"]')
await tomar('03-ventana', { titulo: ventana.locator('h2').first(), area })
await area.selectOption({ label: AREA })
await justificacion.fill(JUSTIFICACION)
await justificacion.blur()
await tomar('04-area', { area, justificacion })
await fecha.fill(enDias(3))
await nota.fill(NOTA)
await nota.blur()
const validar = ventana.getByRole('button', { name: 'Validar y pasar a Almacén' })
await tomar('05-nota', { fecha, nota, validar })

// 4. Validado: el pedido ya dice el área y sigue a Almacén.
await validar.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
await ir('/requerimientos')
const validado = pagina.locator(`[data-rq="${numero}"]`)
await validado.waitFor()
const etapas = validado.locator('ol[aria-label^="En qué va"]')
await tomar(
  '06-validado',
  { area: cenido(validado.getByText(new RegExp(`^${AREA} · `)).first()), etapas, nota: validado.locator('[data-nota-validacion]') },
  { arriba: validado },
)

await cerrar()
console.log(`Capturas de ${formato} listas. Requerimientos validó ${numero} para ${AREA}.`)
