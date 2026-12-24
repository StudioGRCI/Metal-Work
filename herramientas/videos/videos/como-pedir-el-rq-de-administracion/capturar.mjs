/**
 * Las capturas de «Cómo pedir el RQ de Administración», con la cuenta de prueba de Administración
 * (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pedir-el-rq-de-administracion/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae dos RQA de Administración. El que se
 * registra aquí es de oficina (código OFICINA) y de un insumo que su base todavía no tiene:
 * Administración lo registra como insumo nuevo y queda en la base de insumos de oficina. No cambia el
 * recorrido del RQ de Administración, que no pasa por la validación de Requerimientos. Deja un RQA
 * nuevo en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const AREA = 'Contabilidad'
const CODIGO = 'OFICINA'
const JUSTIFICACION = 'Útiles para la oficina del área: se acabaron las resmas.'
const INSUMO = { descripcion: 'Resma de papel bond A4 de 75 g', cantidad: '10', tipo: 'Útil', categoria: 'Papelería' }

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) =>
    p.locator(':is(main, [role="dialog"]) :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d|\d\.\d\d x|\d\/\d"/ }),
})

// 1. Por dónde se entra: «Nuevo requerimiento de Administración».
await ir('/requerimientos')
const nuevo = pagina.getByRole('button', { name: /^Nuevo requerimiento de Administración/ })
await nuevo.waitFor()
await tomar('01-entrada', { nuevo })

// 2. El área y a qué se carga.
await nuevo.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const area = ventana.locator('#rq-area')
await area.selectOption({ label: AREA })
const codigo = ventana.locator('#rq-codigo')
await codigo.click()
await pagina.keyboard.type(CODIGO, { delay: 15 })
const opcion = pagina.locator('[role="option"]').filter({ hasText: CODIGO }).first()
await opcion.waitFor()
await opcion.click()
await tomar('02-area', { area, cargo: ventana.locator('#rq-cargo'), codigo })

// 3. La justificación.
const justificacion = ventana.locator('#rq-justificacion')
await justificacion.fill(JUSTIFICACION)
await justificacion.blur()
await tomar('03-justificacion', { justificacion })

// 4. El insumo: como no está en la base de oficina, se registra como insumo nuevo.
await ventana.getByRole('button', { name: 'Registrarlo como insumo nuevo' }).click()
const descripcion = ventana.locator('[id^="rq-desc-"]')
await descripcion.fill(INSUMO.descripcion)
await ventana.locator('[id^="rq-cant-"]').fill(INSUMO.cantidad)
await ventana.locator('[id^="rq-und-"]').selectOption({ label: 'UND' })
await ventana.locator('[id^="rq-cat-"]').selectOption({ label: INSUMO.categoria })
await ventana.locator('[id^="rq-tipo-"]').selectOption({ label: INSUMO.tipo })
await descripcion.blur()
await tomar('04-material-nuevo', { descripcion, tipo: ventana.locator('[id^="rq-tipo-"]'), categoria: ventana.locator('[id^="rq-cat-"]') })

// 5. Registrar.
const registrar = ventana.getByRole('button', { name: /^Registrar y mandar a/ })
await tomar('05-registrar', { registrar })
await registrar.click()
const aviso = pagina.locator('[role="status"]').filter({ hasText: /RQA-\d{4}-\d{4}/ }).first()
await aviso.waitFor({ timeout: 20000 })
const numero = (await aviso.innerText()).match(/RQA-\d{4}-\d{4}/)[0]
await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await tomar('06-registrado', { aviso })

// 6. Cómo va: en Almacén, sin pasar por Requerimientos.
await ir('/requerimientos')
const tarjeta = pagina.locator(`[data-rq="${numero}"]`)
await tarjeta.waitFor()
const etapas = tarjeta.locator('ol[aria-label^="En qué va"]')
await tomar('07-avance', { etapas }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. RQA de prueba: ${numero}.`)
