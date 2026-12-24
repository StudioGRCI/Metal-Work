/**
 * Las capturas de «Cómo seguir los tiempos de cada área por código», con la
 * cuenta de prueba de Recursos Humanos (`rrhh.local@metalwork.test`) en el
 * banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-seguir-los-tiempos-de-cada-area/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`): la
 * corrida asigna una persona de verdad y la siguiente necesita el código sin
 * nadie a cargo.
 *
 * Fuera de cámara (`sembrar.mjs`): el supervisor de Producción sube su reporte
 * diario del código vencido, RR. HH. ya repartió dos etapas de otros códigos y
 * corre la revisión diaria de los avisos.
 *
 * En cámara, RR. HH. hace su trabajo de verdad: lee el semáforo, filtra lo
 * vencido, abre el código, mira cada área y asigna quién lleva la etapa
 * vencida; al final, lo que lleva cada persona.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { EN_CAMARA, VENCIDO, sembrar } from './sembrar.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}

const s = await sembrar()
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'rrhh' })
const main = pagina.locator('main')
const filaDelVencido = main.locator(`a[data-codigo="${VENCIDO}"]`)
const indicador = (pie) => main.locator('a', { hasText: pie }).first()

// 1. El tablero: el menú, la fila del código y el semáforo.
await ir('/rrhh/tiempos-de-entrega')
const menu = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Tiempos de entrega/ })
await tomar(
  '01-tablero',
  {
    menu,
    fila: filaDelVencido,
    rojo: indicador('Una etapa o la entrega ya pasó'),
    ambar: indicador('Hoy o en 3 días hábiles'),
    verde: indicador('Más de 3 días hábiles'),
    porpersona: main.getByRole('link', { name: 'Por persona' }),
  },
  { arriba: main.locator('h1') },
)

// 2. Solo lo vencido.
const vencidos = main.getByRole('link', { name: /^Vencidos \(\d+\)$/ })
await vencidos.click()
await pagina.waitForURL(/ver=vencidos/)
await pagina.waitForLoadState('networkidle')
const filas = await main.locator('a[data-codigo]').count()
if (filas !== 1) throw new Error(`Con «Vencidos» se esperaba un solo código y salen ${filas}.`)
await tomar('02-vencidos', { filtro: main.getByRole('link', { name: /^Vencidos \(\d+\)$/ }), fila: filaDelVencido }, { arriba: main.locator('h1') })

// 3. El código: la entrega, cada área con su plan, su real y su avance.
await filaDelVencido.click()
await pagina.waitForURL(/\/rrhh\/tiempos-de-entrega\/codigo/)
await pagina.waitForLoadState('networkidle')
const etapa = main.locator('[data-etapa="Ensamblaje"]')
const asignar = etapa.getByRole('button', { name: /Asignar persona a/ })
const actividad = main.locator('tbody tr', { hasText: 'Armado del chasis' })
await actividad.waitFor()
const etapas = main.locator('ol').filter({ has: pagina.locator('[data-etapa]') }).first()
await tomar('03-codigo', { indicadores: main.locator('div.grid').first() }, { arriba: main.locator('h1') })
// Desde el PR 435 la página trae también «Agregar otra etapa» y el área sin etapa: lo de abajo ya no entra en la misma toma.
await tomar('04-etapas', { etapas, etapa, actividad, asignar }, { arriba: etapas })

// 4. Asignar a la persona que lleva la etapa vencida.
await asignar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await ventana.getByRole('combobox').click()
await pagina.getByRole('option', { name: new RegExp(`${EN_CAMARA.apellidos}, ${EN_CAMARA.nombres}`) }).click()
const boton = ventana.getByRole('button', { name: 'Asignar', exact: true })
await tomar('05-ventana', { persona: ventana.getByRole('combobox'), boton })
await boton.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const lleva = etapa.locator('[data-responsable]')
await pagina.waitForFunction(
  (nombre) => document.querySelector('[data-etapa="Ensamblaje"] [data-responsable]')?.getAttribute('data-responsable')?.includes(nombre),
  EN_CAMARA.apellidos,
  { timeout: 30000 },
)
// La base lo tiene: la pantalla no dice «listo» sin haberlo hecho.
const [{ n }] = await s.consulta(
  `select count(*)::int as n from public.etapa_responsables r join public.codigo_etapas e on e.id = r.etapa_id
     join public.trabajadores t on t.id = r.trabajador_id
    where e.codigo_interno = $1 and e.nombre = 'Ensamblaje' and r.quitado_en is null and t.apellidos = $2`,
  [VENCIDO, EN_CAMARA.apellidos],
)
if (n !== 1) throw new Error('La asignación no quedó en la base.')
await tomar('06-asignada', { lleva: cenido(lleva), etapa }, { arriba: etapas })

// 5. Lo que lleva cada persona, lo vencido primero.
await ir('/rrhh/tiempos-de-entrega')
const porPersona = main.getByRole('link', { name: 'Por persona' })
await porPersona.click()
await pagina.waitForURL(/\/personas/)
await pagina.waitForLoadState('networkidle')
const persona = main.locator('section[data-semaforo="ROJO"]').first()
await persona.waitFor()
await tomar('07-personas', { vencida: persona }, { arriba: main.locator('h1') })

await s.cerrar()
await cerrar()
console.log(`Capturas de ${formato} listas. Código de prueba: ${VENCIDO}.`)
