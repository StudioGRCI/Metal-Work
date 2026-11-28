/**
 * Las capturas del recorrido completo de Mantenimiento de equipos y averías:
 * todo lo que tiene ese grupo del menú, igual que su manual. Con la cuenta de
 * prueba (`mantenimiento.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-mantenimiento-de-equipos/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`).
 * Fuera de cámara: el supervisor de Maestranza reporta, con su sesión, que la
 * inversora MS-03 se apaga sola. En cámara: el padrón (sin dar de alta nada:
 * el «Nuevo equipo» se abre y se cancela), la avería atendida y cerrada, y la
 * historia del equipo.
 */
import { conectar } from '../../scripts/banco.mjs'
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const EQUIPO = 'MS-03'
const FALLA = 'Se apaga sola a los cinco minutos de soldar.'
const DIAGNOSTICO = 'Relé térmico que corta antes de tiempo y ventilador trabado.'
const TRABAJO = 'Se cambió el relé térmico y se destrabó el ventilador; se probó media hora.'

const b = await conectar()
const [equipo] = await b.consulta('select id::text, estado from public.equipos where codigo = $1', [EQUIPO])
if (!equipo) throw new Error(`Falta el equipo ${EQUIPO} en el banco: rehaz el banco con preparar.sh.`)
if (equipo.estado !== 'OPERATIVO') throw new Error(`${EQUIPO} no está operativo en el banco: rehaz el banco con preparar.sh.`)
const id = crypto.randomUUID()
const [reporte] = await b.como('sup.mtz', `select * from public.averias_reportar($1, $2, 'AVERIA', true, false, $3, '[]')`, [id, equipo.id, FALLA])
const NUMERO = reporte.numero_averia

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'mantenimiento',
  // La serie de fábrica de una máquina tiene siete u ocho cifras y se lee como un teléfono: sale borrosa.
  tapar: (p) => p.locator('main').getByText(/Serie\s+[A-Z0-9-]+/),
})
const nav = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = () => pagina.getByRole('dialog')

// Lo que tienes: el Dashboard y los dos grupos del menú.
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })

// Tarea 1: el padrón de equipos.
await ir('/equipos')
const nuevo = pagina.getByRole('button', { name: 'Nuevo equipo' })
await tomar('02-padron', { menu: nav.getByRole('link', { name: /^Equipos/ }).first(), nuevo })
const fila = pagina.getByRole('button', { name: `Estado de ${EQUIPO}` }).locator('xpath=ancestor::tr[1]')
await tomar('03-botones', {
  estado: pagina.getByRole('button', { name: `Estado de ${EQUIPO}` }),
  editar: pagina.getByRole('button', { name: `Editar ${EQUIPO}` }),
  cargo: pagina.getByRole('button', { name: `A cargo de ${EQUIPO}` }),
  fila,
})
await nuevo.click()
await ventana().waitFor()
const categoria = ventana().locator('select[name="categoria_id"]')
const opcion = await categoria.locator('option', { hasText: /Amoladora/i }).first().getAttribute('value')
await categoria.selectOption(opcion)
await pagina.waitForTimeout(400)
await tomar('04-nuevo', { categoria, codigo: ventana().locator('input[name="codigo"]') })
await ventana().getByRole('button', { name: 'Cancelar' }).click()
await ventana().waitFor({ state: 'hidden' })

// Tarea 2: atender una avería.
await ir('/averias')
const filaAveria = pagina.locator(`tr[data-averia="${NUMERO}"]`)
await tomar('05-bandeja', { fila: filaAveria, menu: nav.getByRole('link', { name: /^Averías/ }).first() })
await ir(`/averias/${id}`)
const atender = pagina.locator('[data-atender-averia]')
await tomar('06-ficha', { falla: cenido(pagina.getByText(FALLA).first()), atender }, { arriba: pagina.locator('main h1') })
await atender.click()
await ventana().waitFor()
const diagnostico = ventana().getByRole('textbox', { name: /^Diagnóstico/ })
await diagnostico.fill(DIAGNOSTICO)
await tomar('07-diagnostico', { diagnostico, enviar: ventana().getByRole('button', { name: 'Atender' }) })
await ventana().getByRole('button', { name: 'Atender' }).click()
await ventana().waitFor({ state: 'hidden', timeout: 30000 })
await pagina.locator('p[role="status"]', { hasText: /Diagnóstico anotado/ }).first().waitFor({ timeout: 30000 })
const cerrarla = pagina.locator('[data-cerrar-averia]')
await tomar('08-en-atencion', { enlazar: pagina.locator('[data-enlazar-rq]'), cerrar: cerrarla })
await cerrarla.click()
await ventana().waitFor()
const trabajo = ventana().getByRole('textbox', { name: /^Trabajo hecho/ })
await trabajo.fill(TRABAJO)
const horas = ventana().getByRole('textbox', { name: /^Horas parado/ })
await horas.fill('1')
await tomar('09-trabajo', { trabajo, horas, enviar: ventana().getByRole('button', { name: 'Cerrar la avería' }) })
await ventana().getByRole('button', { name: 'Cerrar la avería' }).click()
await ventana().waitFor({ state: 'hidden', timeout: 30000 })
const verde = pagina.locator('p[role="status"]', { hasText: /operativo/ }).first()
await verde.waitFor({ timeout: 30000 })
await tomar('10-cerrada', { verde: cenido(verde) })

// Tarea 3: la historia del equipo.
await ir(`/equipos/${equipo.id}`)
await pagina.waitForLoadState('networkidle')
await tomar('11-historia', { titulo: pagina.locator('main h1'), averia: cenido(pagina.locator('main').getByText(NUMERO).first()) }, { arriba: pagina.locator('main h1') })

await cerrar()
await b.cerrar()
console.log(`Capturas de ${formato} listas. Avería de prueba: ${NUMERO}.`)
