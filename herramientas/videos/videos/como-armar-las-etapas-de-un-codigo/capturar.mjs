/**
 * Las capturas de «Cómo armar las etapas de un código», con la cuenta de prueba
 * de Diseño e Ingeniería (`diseno.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-armar-las-etapas-de-un-codigo/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado y, sobre él, `como-subir-los-planos-y-los-dxf-de-un-codigo`:
 * este video parte del código de la OT 0006-2026 con su plano de Maestranza ya
 * cargado y sin etapas. Si ya las tiene, se detiene y lo dice.
 *
 * En cámara, Diseño carga el par de etapas (Habilitado para Maestranza y
 * Ensamblaje para Producción) y les pone su inicio y su fecha comprometida.
 * Las fechas son inventadas, dentro de la entrega prometida de la demostración.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VSC_SR_O4_11_26/45' // de los datos de demostración del banco: el código de la OT 0006-2026
const FECHAS = {
  Habilitado: { inicio: '2026-12-07', fin: '2026-12-18' },
  Ensamblaje: { inicio: '2026-12-21', fin: '2027-01-08' },
}
const enlace = (vista) => `/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}&vista=${vista}`

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjetaTitulada = (titulo) =>
  pagina.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')
const etapa = (nombre) => pagina.getByRole('button', { name: `Corregir la etapa ${nombre}` }).locator('xpath=ancestor::li[1]')

// 1. En Control de etapas, el código que todavía no tiene.
await ir('/diseno/etapas?ver=sin')
const fila = pagina.locator(`a[data-codigo="${CODIGO}"]`).first()
await fila.waitFor()
if (!(await fila.getByText('Sin etapas').count())) {
  console.error(`El código ${CODIGO} ya tiene etapas: corre antes como-subir-los-planos-y-los-dxf-de-un-codigo sobre un banco recién preparado.`)
  process.exit(1)
}
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Control de etapas' }), fila })

// 2. El par de etapas, de un toque.
await ir(enlace('etapas'))
const cargar = pagina.getByRole('button', { name: 'Cargar Habilitado y Ensamblaje' })
await cargar.waitFor()
const formPar = pagina.locator('form').filter({ has: cargar })
await tomar('02-cargar', { cargar, juego: pagina.locator('#par-juego').locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]') }, { arriba: formPar })
await cargar.click()
const aviso = pagina.getByText(/Habilitado y Ensamblaje cargados/)
await aviso.waitFor({ timeout: 30000 })
await etapa('Habilitado').waitFor()
const etapas = tarjetaTitulada('Etapas de la unidad')
await tomar('03-cargadas', {
  aviso: cenido(aviso),
  habilitado: etapa('Habilitado'),
  ensamblaje: etapa('Ensamblaje'),
  sinFecha: cenido(etapa('Habilitado').getByText('Sin fecha comprometida').first()),
}, { arriba: aviso })

// 3. Cada etapa con su inicio y su fecha comprometida.
for (const [nombre, f] of Object.entries(FECHAS)) {
  await pagina.getByRole('button', { name: `Corregir la etapa ${nombre}` }).click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.locator('input[name=inicio_plan]').fill(f.inicio)
  await ventana.locator('input[name=fin_plan]').fill(f.fin)
  const campo = (n) => ventana.locator(`input[name=${n}]`).locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
  const guardar = ventana.getByRole('button', { name: 'Guardar', exact: true })
  if (nombre === 'Habilitado') {
    await tomar('04-ventana', { titulo: cenido(ventana.locator('h2').first()), inicio: campo('inicio_plan'), fin: campo('fin_plan') })
    await tomar('05-guardar', { guardar })
  }
  await guardar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  await etapa(nombre).getByText(/^Vence el|^Faltan/).first().waitFor({ timeout: 30000 }).catch(() => {})
}

// 4. Las dos con fecha: el plan de cada una y lo que le toca a cada área.
await pagina.waitForTimeout(800)
await tomar('06-con-fecha', {
  habilitado: etapa('Habilitado'),
  ensamblaje: etapa('Ensamblaje'),
}, { arriba: etapas })

// 5. Lo que Diseño entrega: ahora dice para cuándo necesita cada área su plano.
const entrega = tarjetaTitulada('Lo que Diseño entrega')
await tomar('07-entrega', {
  maestranza: cenido(entrega.getByText(/^Plano de Maestranza/).locator('xpath=..')),
  produccion: cenido(entrega.getByText(/^Plano de Producción/).locator('xpath=..')),
}, { arriba: entrega })

await cerrar()
console.log(`Capturas de ${formato} listas. Código ${CODIGO}: Habilitado y Ensamblaje con fecha.`)
