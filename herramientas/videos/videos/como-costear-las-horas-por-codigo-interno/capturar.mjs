/**
 * Las capturas de «Cómo costear las horas por código interno», con la cuenta de prueba de
 * Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-costear-las-horas-por-codigo-interno/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: ya trae los reportes diarios de la demostración, cuyas horas entraron
 * solas al costeo. En cámara, RR. HH. mira el costeo del mes, carga a mano las horas de una persona que
 * no vino en ningún reporte y ve esa carga sumada a su código. Las horas cargadas por esta captura
 * quedan en el banco: sobre un banco que ya las tiene, se detiene y lo dice.
 *
 * Lo que vale la hora de cada persona y lo que cuestan los códigos no es parte de esta tarea: todos los
 * importes de la pantalla salen borrosos, salvo el costo de la hora de la persona elegida, que el
 * sistema dice al cargar y que la demostración inventa (`montosInventados`).
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'FUL_CM_N3_10_26/43' // de los datos de demostración del banco
const LABOR = 'Pintado de las puertas del furgón'
const HORAS = '4'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  // Lo que vale la hora de la persona elegida y lo que cuestan sus horas: lo único sin borrar, inventado por la demostración.
  montosInventados: [{ moneda: 'PEN', valor: 11.38 }, { moneda: 'PEN', valor: 45.5 }],
  // Todo importe en soles de la pantalla, salvo lo que se declara: el costeo por código no se muestra.
  tapar: (p) =>
    p
      .locator('main strong.tabular, main span.tabular, main td, main summary strong')
      .filter({ hasText: /S\/\s*\d/ })
      // Los códigos del fondo se confunden con montos cuando una pantalla se funde con la otra.
      .or(p.locator('main strong.font-mono, main td.font-mono')),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Costeo por código: lo que ya entró solo desde los reportes, y el botón de cargar.
await ir('/rrhh/costeo')
const cargar = pagina.getByRole('button', { name: 'Cargar horas' })
await cargar.waitFor()
if (await pagina.getByText(LABOR).count()) {
  console.error('Esas horas ya están cargadas: corre esta captura sobre un banco recién preparado.')
  process.exit(1)
}
const tarjeta = pagina.getByText('Mano de obra por código interno', { exact: true })
await tomar('01-costeo', { entrada: menu.getByRole('link', { name: /^Costeo por código/ }), tarjeta: cenido(tarjeta), cargar })

// 2. La ventana: persona, día, código y horas.
await cargar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const persona = ventana.locator('button[id^="tareo-persona-"]')
await persona.click()
const opcion = pagina.locator('[role=listbox] [role=option]').first()
await opcion.waitFor()
await opcion.click()
const horasCampo = ventana.locator('input[name=horas]')
await ventana.locator('input[name=codigo_interno]').fill(CODIGO)
await pagina.locator('[role=listbox] [role=option]').filter({ hasText: CODIGO }).first().click().catch(() => {})
await horasCampo.fill(HORAS)
await ventana.locator('input[name=labor]').fill(LABOR)
await ventana.locator('h2').first().click()
await ventana.getByText(/estas horas cuestan/).waitFor()
await tomar('02-ventana', {
  persona: campo(persona),
  codigo: campo(ventana.locator('input[name=codigo_interno]')),
  horas: campo(horasCampo),
})

// 3. El costo de la hora que pone el sistema.
const costo = ventana.getByText(/^La hora de .* vale/)
await tomar('03-costo', { costo: cenido(costo) }, { arriba: costo })

// 4. Cargar: la ventana se queda abierta para la siguiente persona.
await ventana.getByRole('button', { name: 'Cargar horas' }).click()
const aviso = ventana.getByRole('status')
await aviso.waitFor({ timeout: 30000 })
await pagina.waitForTimeout(500)
await tomar('04-cargado', { aviso })

// 5. Cerrar la ventana: la carga ya está en el día, con su persona y sus horas.
await ventana.getByRole('button', { name: 'Cancelar' }).click()
await ventana.waitFor({ state: 'hidden' })
const dia = pagina.getByText(/^Horas cargadas el /)
await dia.waitFor()
const fila = pagina.locator('#dia tr', { hasText: LABOR })
await fila.waitFor()
await tomar('05-dia', { fila: cenido(fila.locator('td').first()) }, { arriba: dia })

await cerrar()
console.log(`Capturas de ${formato} listas. RR. HH. cargó ${HORAS} h al código ${CODIGO}.`)
