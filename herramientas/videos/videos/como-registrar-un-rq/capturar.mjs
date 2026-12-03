/**
 * Las capturas de «Cómo registrar un RQ», con la cuenta de prueba de Requerimientos
 * (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-rq/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. Requerimientos registra el pedido de un área (por ejemplo, el que le
 * dieron por teléfono): como lo registra él, ya no necesita validación y va directo a Almacén. Deja un
 * RQ nuevo en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const AREA = 'Producción'
const UNIDAD = 'VPP_CM_N3_10_26/41' // de los datos de demostración del banco
const JUSTIFICACION = 'Pedido por teléfono del jefe de Producción: se acabaron los electrodos del turno.'
const INSUMO = { busca: 'electrodo 7018', cantidad: '12' }

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'requerimientos',
  // Las medidas de los materiales («1.20 x 2.40 m», «5/8"») las lee la revisión como importes.
  tapar: (p) =>
    p.locator('main :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d|\d\.\d\d x|\d\/\d"/ }),
})

// 1. Por dónde se entra: «Nuevo requerimiento».
await ir('/requerimientos')
const nuevo = pagina.getByRole('button', { name: 'Nuevo requerimiento', exact: true })
await nuevo.waitFor()
await tomar('01-entrada', { nuevo })

// 2. El área y la unidad.
await nuevo.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
await ventana.locator('#rq-area').selectOption({ label: AREA })
const codigo = ventana.locator('#rq-codigo')
await codigo.click()
await pagina.keyboard.type(UNIDAD, { delay: 15 })
const opcion = pagina.locator('[role="option"]').filter({ hasText: UNIDAD }).first()
await opcion.waitFor()
await opcion.click()
await tomar('02-area', { area: ventana.locator('#rq-area'), codigo })

// 3. La justificación.
const justificacion = ventana.locator('#rq-justificacion')
await justificacion.fill(JUSTIFICACION)
await justificacion.blur()
await tomar('03-justificacion', { justificacion })

// 4. El insumo, del catálogo de Almacén.
const insumo = ventana.locator('[id^="rq-mat-"]').first()
const cantidad = ventana.locator('[id^="rq-cant-"]').first()
await insumo.click()
await pagina.keyboard.type(INSUMO.busca, { delay: 15 })
const lista = pagina.locator('[role="listbox"]')
await lista.locator('[role="option"]').first().waitFor()
await tomar('04-buscar', { lista: lista.locator('[role="option"]').first(), buscador: pagina.getByPlaceholder('Nombre o código del material…') })
await lista.locator('[role="option"]').first().click()
await cantidad.fill(INSUMO.cantidad)
await cantidad.blur()
await tomar('05-cantidad', { cantidad, insumo })

// 5. Registrar.
const registrar = ventana.getByRole('button', { name: /^Registrar y mandar a/ })
await tomar('06-registrar', { registrar })
await registrar.click()
const aviso = pagina.locator('[role="status"]').filter({ hasText: /RQ-\d{4}-\d{4}/ }).first()
await aviso.waitFor({ timeout: 20000 })
const numero = (await aviso.innerText()).match(/RQ-\d{4}-\d{4}/)[0]
await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await tomar('07-registrado', { aviso })

// 6. Cómo va: ya está en Almacén, sin pasar por validación.
await ir('/requerimientos')
const tarjeta = pagina.locator(`[data-rq="${numero}"]`)
await tarjeta.waitFor()
const etapas = tarjeta.locator('ol[aria-label^="En qué va"]')
await tomar('08-avance', { etapas }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. RQ de prueba: ${numero}.`)
