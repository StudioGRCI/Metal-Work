/**
 * Las capturas de «Cómo decidir lo pendiente en «Por decidir»», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-decidir-lo-pendiente-en-por-decidir/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración deja a Gerencia cotizaciones por revisar, compras
 * y servicios por aprobar, dos reportes diarios sin su visto y un código listo para cerrar el costeo.
 * En cámara, Gerencia abre desde «Por decidir» uno de los reportes diarios, le da de verdad su visto
 * bueno en su pantalla, vuelve y lo encuentra en «Decisiones tomadas». Los importes de las
 * cotizaciones y las compras salen borrosos: son de la demostración, pero el video no trata de
 * ellos. El reloj del banco se pone por la tarde y vuelve a la hora real al terminar. Conviene
 * preparar el banco con el reloj al mediodía (`node scripts/reloj.mjs 13:00` antes de `preparar.sh`):
 * lo que la demostración fecha «hoy» sale unas horas antes de la carga, y con el banco preparado de
 * mañana «Decisiones tomadas» lo muestra de madrugada. Deja un reporte con el visto de Gerencia:
 * rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, relojDelBanco, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()

// Además de los importes, sale borroso el ícono de «Reporte diario» en el menú cuando es la pantalla
// abierta: no es un dato, pero la revisión automática lo lee como «$3», un monto.
const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  tapar: (p) =>
    p
      .locator('[data-tapar]')
      .or(p.locator('nav[aria-label="Menú principal"] a[aria-current="page"]').filter({ hasText: 'Reporte diario' }).locator('svg').first()),
})
// Solo los importes: los códigos internos sí se leen, porque dicen de qué unidad es cada decisión.
const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const tarjetaTitulada = (titulo) =>
  pagina.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')

try {
  await relojDelBanco('16:40')

  // 1. Por decidir: cuántas decisiones esperan y desde cuándo.
  await ir('/por-decidir')
  const reportes = principal.locator('[data-grupo-por-decidir="reportes"]')
  await reportes.waitFor()
  if ((await reportes.getAttribute('data-cantidad')) !== '2') {
    console.error('Los reportes diarios sin el visto de Gerencia ya no son dos: corre esta captura sobre un banco recién preparado.')
    process.exit(1)
  }
  const cuantas = principal.getByText(/decisiones te esperan/)
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Por decidir/ }), cuantas: cenido(cuantas) }, { arriba: principal.locator('h1') })

  // 2. Las tarjetas: un tipo de decisión cada una, con cuántas hay y cuánto lleva la más antigua.
  // Hay dos juegos de enlaces: los cortos del teléfono, ocultos aquí, y las tarjetas del monitor.
  const tablero = principal.locator('nav[aria-label="Grupos por decidir"]').locator('visible=true').first()
  const tarjetaDe = (clave) => tablero.locator(`a[href="#${clave}"]`)
  await tomar('02-grupos', { tablero, antigua: tarjetaDe('compras') }, { arriba: principal.locator('h1') })

  // 3. El grupo: qué es, quién lo pide, cuánto espera y el botón que lleva a su pantalla.
  const fila = reportes.locator('tr[data-por-decidir]').first()
  const abrirlo = fila.getByRole('link', { name: /^Dar el visto/ })
  await tomar('03-grupo', { grupo: reportes, filas: reportes.locator('tbody'), abrir: abrirlo }, { arriba: reportes })

  // 4. La pantalla de esa decisión: primero se lee lo que se va a decidir.
  await abrirlo.click()
  await pagina.waitForURL(/reportes-diarios\/[0-9a-f-]{36}/)
  const trabajos = tarjetaTitulada('Trabajos realizados')
  await trabajos.waitFor()
  const validacion = tarjetaTitulada('Validación')
  const visto = pagina.getByRole('button', { name: 'Dar visto bueno' })
  const observar = pagina.getByRole('button', { name: 'Observar', exact: true })
  await tomar('04-reporte', { trabajos }, { arriba: trabajos })
  await tomar('04-visto', { visto, observar }, { arriba: validacion })

  // 5. El visto: queda con el puesto y la hora.
  await visto.click()
  await pagina.getByText('Visto bueno registrado.').waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(600)
  await tomar('05-dado', { validacion }, { arriba: validacion })

  // 6. De vuelta: esa decisión ya no está en la lista.
  await ir('/por-decidir')
  await principal.locator('[data-grupo-por-decidir="reportes"][data-cantidad="1"]').waitFor({ timeout: 20000 })
  const tomadas = principal.getByRole('link', { name: 'Decisiones tomadas' })
  await tomar('06-vuelve', { cuantas: cenido(principal.getByText(/decisiones te esperan/)), reportes: tarjetaDe('reportes'), tomadas }, { arriba: principal.locator('h1') })

  // 7. Decisiones tomadas: cada una con su fecha, su documento y su motivo.
  await tomadas.click()
  await pagina.waitForURL(/por-decidir\/decisiones/)
  const decision = principal.locator('tr[data-decision]').first()
  await decision.waitFor()
  const lista = principal.locator('[data-decisiones]')
  await tomar('07-tomadas', { decision, lista: lista.locator('thead') }, { arriba: lista })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia dio su visto a un reporte diario desde «Por decidir».`)
