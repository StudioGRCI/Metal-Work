/**
 * Las capturas de «Cómo pedir un RQ», con la cuenta de prueba del supervisor
 * de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pedir-un-rq/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae las unidades de Maestranza. No hace falta
 * sembrar nada.
 *
 * Desde el cambio del 2026-12-01, el pedido de un área no llega directo a Almacén: nace «En
 * Requerimientos» y Requerimientos lo valida. La última pantalla muestra eso: el pedido registrado
 * con su número y su paso «Validación» en marcha.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const UNIDAD = 'FUL_CM_N3_10_26/43' // de los datos de demostración del banco
const JUSTIFICACION = 'Armado de la tolva: se acabaron los electrodos y los discos del área.'
const INSUMOS = [
  { busca: 'electrodo 7018', cantidad: '10' },
  { busca: 'disco de corte', cantidad: '6' },
]

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'sup.mtz',
  // Los códigos del fondo se ven; los importes no hay en esta tarea, pero se tapan por si acaso.
  // Las medidas de los materiales de las otras tarjetas («1.20 x 2.40 m», «5/8"») las lee la revisión como importes.
  tapar: (p) =>
    p.locator('main :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d|\d\.\d\d x|\d\/\d"/ }),
})

// 1. Por dónde se entra: RQ por unidad.
await ir('/requerimientos')
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'RQ por unidad' }),
})

// 2. La unidad y su botón.
await ir('/requerimientos/unidades')
const nuevo = pagina.getByRole('button', { name: `Nuevo RQ para ${UNIDAD}` })
await nuevo.waitFor()
await tomar('02-unidad', { unidad: cenido(pagina.getByText(UNIDAD, { exact: true }).first()), nuevo })

// 3. El formulario con el código ya puesto y la justificación.
await nuevo.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const justificacion = ventana.locator('#rq-justificacion')
await justificacion.fill(JUSTIFICACION)
await justificacion.blur()
await tomar('03-justificacion', { justificacion, codigo: ventana.getByText(UNIDAD, { exact: true }).first().locator('xpath=..') })

// 4. El insumo: se busca en el catálogo de Almacén…
const insumo = (i) => ventana.locator('[id^="rq-mat-"]').nth(i)
const cantidad = (i) => ventana.locator('[id^="rq-cant-"]').nth(i)
await insumo(0).click()
await pagina.keyboard.type(INSUMOS[0].busca, { delay: 15 })
const lista = pagina.locator('[role="listbox"]')
await lista.locator('[role="option"]').first().waitFor()
await tomar('04-buscar', { lista: lista.locator('[role="option"]').first(), buscador: pagina.getByPlaceholder('Nombre o código del material…') })
// … y se pone la cantidad. La unidad de medida sale sola.
await lista.locator('[role="option"]').first().click()
await cantidad(0).fill(INSUMOS[0].cantidad)
await cantidad(0).blur()
await tomar('05-cantidad', { cantidad: cantidad(0), insumo: insumo(0) })

// El segundo insumo, sin detenerse: el video muestra uno.
await ventana.getByRole('button', { name: 'Agregar insumo' }).click()
await insumo(1).click()
await pagina.keyboard.type(INSUMOS[1].busca, { delay: 15 })
await lista.locator('[role="option"]').first().waitFor()
await lista.locator('[role="option"]').first().click()
await cantidad(1).fill(INSUMOS[1].cantidad)
await cantidad(1).blur()

// 5. Registrar: va a Requerimientos.
const registrar = ventana.getByRole('button', { name: 'Registrar y mandar a Requerimientos' })
await tomar('06-registrar', { registrar })
await registrar.click()
const aviso = pagina.locator('[role="status"]').filter({ hasText: /RQ-\d{4}-\d{4}/ }).first()
await aviso.waitFor({ timeout: 20000 })
const numero = (await aviso.innerText()).match(/RQ-\d{4}-\d{4}/)[0]
await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await tomar('07-registrado', { aviso })

// 6. Cómo va: la tarjeta del RQ, parada en «Validación».
await ir('/requerimientos')
const tarjeta = pagina.locator(`[data-rq="${numero}"]`)
await tarjeta.waitFor()
const etapas = tarjeta.locator('ol[aria-label^="En qué va"]')
await tomar(
  '08-avance',
  { etapas, estado: cenido(tarjeta.getByText('En Requerimientos', { exact: true }).first()) },
  { arriba: tarjeta },
)

await cerrar()
console.log(`Capturas de ${formato} listas. RQ de prueba: ${numero}.`)
