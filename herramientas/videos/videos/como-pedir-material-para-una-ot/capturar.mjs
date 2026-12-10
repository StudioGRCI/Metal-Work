/**
 * Las capturas de «Cómo pedir material para una OT», con la cuenta de prueba del colaborador de
 * Diseño (`colaborador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pedir-material-para-una-ot/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la OT 0003-2026 (FUL_CM_N3_10_26/43) con
 * lo que se pidió para ella. Desde el 2026-12-07 (PR 356 y 357) el colaborador pide desde la OT solo
 * los insumos y su cantidad; Requerimientos pone el área y para qué es al validarlo. El pedido que
 * deja este video es el que valida `como-validar-el-rq-de-otra-area`: van en ese orden.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OT = '0003-2026'
const INSUMOS = [
  { grupo: /^SISTEMA ELECTRICO \(/, busca: 'faro lateral 6 led ambar', cantidad: '6' },
  { grupo: null, busca: 'alarma de retroceso', cantidad: '1' },
]

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'colaborador',
  // Las medidas de los materiales («7" x 1/8"», «5/8"») las lee la revisión como importes.
  tapar: (p) =>
    p.locator('main :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d|\d\.\d\d x|\d\/\d"/ }),
})

// 1. Requerimientos: las OT, la última que ingresó primero.
await ir('/requerimientos')
const fila = pagina.locator(`[data-ot="${OT}"]`)
await fila.waitFor()
await tomar('01-ots', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Requerimientos' }),
  ot: fila.locator('td').first(),
  fila,
})

// 2. La OT: arriba su código, la unidad y el cliente; abajo lo que ya se pidió.
await fila.getByRole('link').first().click()
const anadir = pagina.getByRole('button', { name: 'Añadir requerimiento' })
await anadir.waitFor()
const cabecera = pagina.locator('main h1').locator('xpath=ancestor::div[contains(@class,"justify-between")][1]')
const pedido = pagina.locator('main table').first()
await tomar('02-ot', { cabecera, pedido, anadir }, { arriba: pagina.locator('main h1') })

// 3. La ventana: el código de la OT ya viene puesto.
await anadir.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
await tomar('03-ventana', { para: cenido(ventana.getByText(`OT ${OT}`, { exact: true }).first().locator('xpath=..')), titulo: ventana.locator('h2').first() })

// 4. El grupo y el insumo del catálogo de Almacén.
const grupo = (i) => ventana.locator('[id^="rq-grupo-"]').nth(i)
const insumo = (i) => ventana.locator('[id^="rq-mat-"]').nth(i)
const cantidad = (i) => ventana.locator('[id^="rq-cant-"]').nth(i)
const valorDeGrupo = await grupo(0)
  .locator('option')
  .evaluateAll((os, fuente) => os.find((o) => new RegExp(fuente).test(o.textContent ?? ''))?.value ?? null, INSUMOS[0].grupo.source)
if (!valorDeGrupo) throw new Error('No está el grupo «SISTEMA ELECTRICO» en el catálogo del banco.')
await grupo(0).selectOption(valorDeGrupo)
await insumo(0).click()
await pagina.keyboard.type(INSUMOS[0].busca, { delay: 15 })
const lista = pagina.locator('[role="listbox"]')
await lista.locator('[role="option"]').first().waitFor()
await tomar('04-insumo', { grupo: grupo(0), opcion: lista.locator('[role="option"]').first(), buscador: pagina.getByPlaceholder('Nombre o código del material…') })
await lista.locator('[role="option"]').first().click()
await cantidad(0).fill(INSUMOS[0].cantidad)
await cantidad(0).blur()
await tomar('05-cantidad', { insumo: insumo(0), cantidad: cantidad(0), unidad: cantidad(0).locator('xpath=ancestor::div[contains(@class,"grid")][1]') })

// 5. Otro insumo con «Agregar insumo».
const agregar = ventana.getByRole('button', { name: 'Agregar insumo' })
await agregar.click()
await insumo(1).click()
await pagina.keyboard.type(INSUMOS[1].busca, { delay: 15 })
await lista.locator('[role="option"]').first().waitFor()
await lista.locator('[role="option"]').first().click()
await cantidad(1).fill(INSUMOS[1].cantidad)
await cantidad(1).blur()
const registrar = ventana.getByRole('button', { name: 'Registrar y mandar a Requerimientos' })
await tomar('06-otro', { agregar, segundo: insumo(1).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]'), registrar })

// 6. Registrar: le llega a Requerimientos.
await registrar.click()
const aviso = pagina.locator('[role="status"]').filter({ hasText: /RQ-\d{4}-\d{4}/ }).first()
await aviso.waitFor({ timeout: 20000 })
const numero = (await aviso.innerText()).match(/RQ-\d{4}-\d{4}/)[0]
await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await tomar('07-registrado', { aviso })

// 7. Lo pedido queda arriba en la OT, lo más nuevo primero.
await pagina.reload()
await pagina.waitForLoadState('networkidle')
const nuevas = pagina.locator('main table tbody tr', { hasText: numero })
await nuevas.first().waitFor()
await tomar('08-en-la-ot', { nuevas: pagina.locator('main table tbody tr').filter({ hasText: numero }).first(), numero: cenido(nuevas.first().locator('td').first()) }, { arriba: pagina.locator('main table').first() })

await cerrar()
console.log(`Capturas de ${formato} listas. RQ de prueba: ${numero}.`)
