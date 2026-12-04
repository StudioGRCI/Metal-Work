/**
 * Las capturas de «Cómo recibir el plano y marcar las etapas de mi área», con la
 * cuenta de prueba del supervisor de Maestranza (`sup.mtz.local@metalwork.test`)
 * en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-recibir-el-plano-y-marcar-las-etapas-de-mi-area/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado y, sobre él, `como-subir-los-planos-y-los-dxf-de-un-codigo`
 * y las etapas Habilitado y Ensamblaje con fecha (y, si se quiere, el de materiales): parte del
 * código de la OT 0006-2026 con el plano 001 por recibir y la etapa Habilitado
 * con fecha. Si el plano ya está recibido, se detiene y lo dice.
 *
 * En cámara, el supervisor marca recibido el plano, le agrega a Habilitado sus
 * subetapas y la marca empezada. Nombres y fechas de las subetapas, inventados.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VSC_SR_O4_11_26/45' // de los datos de demostración del banco: el código de la OT 0006-2026
const SUBETAPAS = [
  { nombre: 'Corte de largueros', inicio: '2026-12-07', fin: '2026-12-11' },
  { nombre: 'Armado del chasis', inicio: '2026-12-12', fin: '2026-12-18' },
]

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
// La tarjeta del código: el bloque más cercano que trae su nombre y su botón de actividad.
const tarjeta = () =>
  pagina.locator(`xpath=//*[@data-lo-que-debe-diseno="${CODIGO}"]/ancestor::*[.//button[normalize-space()="Actividad"]][1]`)
const habilitado = () => tarjeta().locator('li', { has: pagina.getByText('Habilitado', { exact: true }) }).first()

// 1. Planos y etapas: arriba, los que tienen planos por recibir.
await ir('/planos')
const porRecibir = pagina.getByRole('link', { name: /Con planos por recibir \(1\)/ })
if (!(await porRecibir.count())) {
  console.error(`No hay planos por recibir: corre antes los videos de planos y de etapas sobre un banco recién preparado.`)
  process.exit(1)
}
const entrada = menu.locator(`a[href="/planos"]`).first()
await tomar('01-planos', { entrada, porRecibir })

// 2. El plano nuevo: ábrelo y márcalo recibido.
await porRecibir.click()
await pagina.waitForURL(/ver=por-recibir/)
const recibir = pagina.getByRole('button', { name: 'Marcar recibido el plano 001' })
await recibir.waitFor()
const elPlano = recibir.locator('xpath=ancestor::li[1]')
await tomar('02-plano', {
  plano: cenido(elPlano.getByText('Estructura del chasis').first()),
  pdf: elPlano.getByRole('link', { name: /Abrir PDF/ }),
  nota: cenido(elPlano.getByText('Cortar primero los largueros.')),
  recibir,
}, { arriba: tarjeta() })
await recibir.click()
// Irse antes de que conteste cancela el envío: primero que el botón se vaya.
await recibir.waitFor({ state: 'detached', timeout: 30000 })
await ir('/planos')
const recibido = tarjeta().getByText(/Recibido por Maestranza el/).first()
await recibido.waitFor({ timeout: 30000 })
await tomar('03-recibido', { recibido: cenido(recibido) }, { arriba: tarjeta() })

// 3. Las actividades del cronograma de Habilitado, según el material que se procesa (dentro de su plazo).
for (const [i, sub] of SUBETAPAS.entries()) {
  await habilitado().getByRole('button', { name: 'Actividad', exact: true }).click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const nombre = ventana.locator('input[name=nombre]')
  await nombre.fill(sub.nombre)
  await ventana.locator('input[name=inicio_plan]').fill(sub.inicio)
  await ventana.locator('input[name=fin_plan]').fill(sub.fin)
  const agregar = ventana.getByRole('button', { name: 'Agregar actividad' })
  if (i === 0) {
    await ventana.locator('h2').first().click()
    await tomar('04-subetapa', {
      titulo: cenido(ventana.locator('h2').first()),
      nombre: campo(nombre),
      fechas: ventana.locator('input[name=fin_plan]').locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]/..'),
      agregar,
    })
  }
  await agregar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  await tarjeta().getByText(sub.nombre, { exact: true }).first().waitFor({ timeout: 30000 })
}
await pagina.waitForTimeout(600)
const subs = SUBETAPAS.map((s) => tarjeta().getByText(s.nombre, { exact: true }).first())
await tomar('05-subetapas', { primera: cenido(subs[0]), segunda: cenido(subs[1]) }, { arriba: habilitado() })

// 4. Cuando empieza, la marca: queda la fecha real.
await habilitado().getByRole('button', { name: 'Empezó', exact: true }).first().click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const marcar = ventana.getByRole('button', { name: 'Marcar empezada' })
await ventana.locator('h2').first().click()
await tomar('06-empezo', { fecha: campo(ventana.locator('input[name=fecha]')), marcar })
await marcar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
const enProceso = habilitado().getByText('En proceso', { exact: true }).first()
await enProceso.waitFor({ timeout: 30000 })
await tomar('07-en-proceso', { estado: cenido(enProceso), real: cenido(habilitado().getByText(/Real:/).first()) }, { arriba: habilitado() })

await cerrar()
console.log(`Capturas de ${formato} listas. Código ${CODIGO}: plano recibido, ${SUBETAPAS.length} subetapas y Habilitado empezada.`)
