/**
 * Las capturas de «Cómo marcar el área que una unidad no lleva», con la cuenta de prueba de Recursos
 * Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-marcar-el-area-que-una-unidad-no-lleva/capturar.mjs horizontal
 *
 * Desde el PR 435 la OT termina sola cuando Maestranza, Producción y Acabados cierran su etapa. Si a un
 * área le falta la suya, Recursos Humanos se la da o marca que esa unidad no la lleva, con su motivo.
 *
 * Sobre un banco recién preparado: el código VSC_SR_O4_11_26/45 (OT 0006-2026) nace en la demostración
 * sin ninguna etapa. Fuera de cámara, con la misma cuenta, se le da la suya a Maestranza (es el paso de
 * «Cómo repartir el trabajo entre las áreas»): sin ninguna etapa la pantalla no dice qué área falta. En
 * cámara, Recursos Humanos le da su etapa a Producción y marca que la unidad no lleva Acabados. Se
 * detiene si el código ya tiene etapas o marcas: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VSC_SR_O4_11_26/45' // de los datos de demostración del banco: la OT 0006-2026
const MOTIVO = 'El cliente la pinta por su cuenta.'
const RUTA = `/rrhh/tiempos-de-entrega/codigo?codigo=${encodeURIComponent(CODIGO)}`

/** El día de hoy en Lima más `dias`, como lo pide un campo de fecha. */
function dentroDe(dias) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
  const d = new Date(`${hoy}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

const yaTiene = enLaBaseDelBanco(
  `select (select count(*) from public.codigo_etapas where codigo_interno = '${CODIGO}' and quitada_en is null)
        + (select count(*) from public.codigo_areas_que_no_lleva where codigo_interno = '${CODIGO}' and quitada_en is null)`,
)
if (yaTiene !== '0') {
  console.error(`El código ${CODIGO} ya tiene etapas o marcas: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}

// Fuera de cámara: la revisión de las 7:00 a. m., que en producción corre sola cada día. En el banco no
// corre, y la pantalla lo avisa en rojo.
enLaBaseDelBanco('select public.revisar_tiempos_de_entrega()')

// Fuera de cámara: la etapa de Maestranza, con la misma cuenta.
{
  const fuera = await entrar('rrhh', formato)
  await fuera.ir(RUTA)
  const formulario = fuera.pagina.locator('[data-formulario-etapa="agregar"]')
  await formulario.locator('input[name="nombre"]').fill('Habilitado')
  await formulario.locator('select[name="area"]').selectOption({ label: 'Maestranza' })
  await formulario.locator('input[name="inicio_plan"]').fill(dentroDe(1))
  await formulario.locator('input[name="fin_plan"]').fill(dentroDe(12))
  await formulario.getByRole('button', { name: 'Agregar etapa' }).click()
  await fuera.pagina.locator('[data-la-ot-espera]').waitFor({ timeout: 30000 })
  await fuera.contexto.close()
  console.log('  fuera de cámara: Recursos Humanos le dio su etapa a Maestranza')
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'rrhh' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const ventana = pagina.getByRole('dialog')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const filaDe = (area) => principal.locator(`[data-area-de-la-unidad="${area}"]`)
/** Los campos de una ventana recién abierta toman el cursor: se le quita antes de la foto. */
const sinCursor = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. Tiempos de entrega: el código de la unidad.
await ir('/rrhh/tiempos-de-entrega')
const codigo = principal.locator(`[data-codigo="${CODIGO}"]`)
await codigo.waitFor()
await tomar(
  '01-lista',
  { entrada: menu.getByRole('link', { name: /^Tiempos de entrega/ }), codigo },
  { arriba: principal.locator('[data-codigo]').first() },
)
await codigo.click()
await pagina.waitForURL(/tiempos-de-entrega\/codigo\?/)

// 2. Qué áreas espera la OT.
const espera = principal.locator('[data-la-ot-espera]')
await espera.waitFor()
await tomar(
  '02-falta',
  {
    espera: cenido(espera),
    produccion: cenido(filaDe('Producción').locator('p').first()),
    acabados: cenido(filaDe('Acabados').locator('p').first()),
    darle: principal.locator('[data-darle-su-etapa="Producción"]'),
  },
  { arriba: principal.getByText('Etapas de la unidad', { exact: true }).first() },
)

// 3. Producción sí la trabaja: su etapa, desde su misma fila.
await principal.locator('[data-darle-su-etapa="Producción"]').click()
await ventana.waitFor()
await ventana.locator('input[name="nombre"]').fill('Ensamblaje')
await ventana.locator('input[name="inicio_plan"]').fill(dentroDe(13))
await ventana.locator('input[name="fin_plan"]').fill(dentroDe(30))
await sinCursor()
await tomar('03-etapa', {
  nombre: campo(ventana.locator('input[name="nombre"]')),
  fechas: campo(ventana.locator('input[name="fin_plan"]')),
  empieza: campo(ventana.locator('input[name="inicio_plan"]')),
  agregar: ventana.getByRole('button', { name: 'Agregar etapa' }),
})
await ventana.getByRole('button', { name: 'Agregar etapa' }).click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
await filaDe('Producción').waitFor({ state: 'detached', timeout: 30000 })

// 4. Acabados no la lleva: la marca, con su motivo.
const noLleva = principal.locator('[data-no-la-lleva="Acabados"]')
await noLleva.waitFor()
await pagina.waitForTimeout(600)
await tomar('04-acabados', { noLleva }, { arriba: principal.getByText('Etapas de la unidad', { exact: true }).first() })
await noLleva.click()
await ventana.waitFor()
await ventana.locator('textarea[name="motivo"]').fill(MOTIVO)
await sinCursor()
await tomar('05-motivo', {
  motivo: campo(ventana.locator('textarea[name="motivo"]')),
  marcar: ventana.getByRole('button', { name: 'Marcar que no la lleva' }),
})
await ventana.getByRole('button', { name: 'Marcar que no la lleva' }).click()

// 5. Marcada: su motivo, el puesto y la fecha, y cómo se quita.
const quitar = principal.locator('[data-si-la-lleva="Acabados"]')
await quitar.waitFor({ timeout: 30000 })
await ventana.waitFor({ state: 'detached', timeout: 30000 })
await pagina.waitForTimeout(600)
await sinCursor()
await tomar(
  '06-marcada',
  { marca: cenido(filaDe('Acabados').locator('div').first()), dice: cenido(principal.locator('[data-lo-que-paso]')), quitar },
  { arriba: principal.getByText('Etapas de la unidad', { exact: true }).first() },
)

await cerrar()
console.log(`Capturas de ${formato} listas. La unidad ${CODIGO} ya no espera a Acabados.`)
