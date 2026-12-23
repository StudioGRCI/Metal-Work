/**
 * Clic real sobre las pestañas de la OT y su lista (DKS, 2026-12-23: «mejora… la
 * gestión de visualización de OT»), con las cuentas que las abren y nunca ADMIN:
 *
 *   1. En el teléfono, fuera de Resumen, el avance y la entrega van en un renglón
 *      y la pestaña empieza arriba; en Resumen y en el monitor siguen enteros.
 *   2. Con código interno, Etapas muestra las del código, y las que la OT traía
 *      de antes van cerradas y sin «Vencida». La OT sin etapas propias no las nombra.
 *   3. Materiales, Planos y Taller dicen que eso está en el código, con un enlace
 *      que cada puesto sí puede abrir; ni ceros ni «todavía no hay».
 *   4. En la OT entregada, cada tarea dice su etapa por su nombre.
 *   5. En Entrega, quien solo consulta lee dónde está la ficha del vehículo, sin
 *      campos que no puede guardar; Costos y Materiales la llena como siempre.
 *   6. La lista: la columna Responsable sale solo si alguna OT lo tiene, el código
 *      no se repite en la fila y nada se sale de costado.
 *   7. El Expediente no dice dos veces la carrocería.
 *
 * Usa la base del banco (`preparar.sh`, `mw_demo`): las OT 0001 y 0004-2026, y
 * una copia de la 0006 sin etapas que quita al terminar.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE, BANCO_CHROMIUM, CAPTURAS.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas/pestanas-de-la-ot'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const uno = async (sql, valores = []) => (await base.query(sql, valores)).rows[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const deNumero = (numero) =>
  uno(
    `select o.id, o.numero, o.descripcion, t.nombre as carroceria, (select count(*)::int from public.ot_etapas e where e.orden_id = o.id) as etapas,
            u.codigo_interno as codigo
       from public.ordenes_trabajo o left join public.unidades u on u.id = o.unidad_id left join public.tipos_carroceria t on t.id = o.tipo_carroceria_id where o.numero = $1`,
    [numero],
  )
const ABIERTA = await deNumero('0001-2026')
const ENTREGADA = await deNumero('0004-2026')
const sinDisparadores = async (sql, valores) => {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(sql, valores)
  await base.query('commit')
}
// Las OT de la demostración traen todas sus etapas, y las que se cargan hoy no: una igual a la 0006, sin ellas, mientras dura la prueba.
const DE_LA_PRUEBA = '9106-2026'
const quitarLaDePrueba = () => sinDisparadores('delete from public.ordenes_trabajo where numero = $1', [DE_LA_PRUEBA])
await quitarLaDePrueba()
await sinDisparadores(
  `insert into public.ordenes_trabajo
   select (jsonb_populate_record(o, jsonb_build_object('id', gen_random_uuid(), 'numero', $1::text, 'estado', 'APROBADA'))).* from public.ordenes_trabajo o where o.numero = '0006-2026'`,
  [DE_LA_PRUEBA],
)
const SIN_ETAPAS = await deNumero(DE_LA_PRUEBA)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(puesto, ancho = 1440) {
  const telefono = ancho < 768
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 }, isMobile: telefono, hasTouch: telefono, locale: 'es-PE', timezoneId: 'America/Lima', reducedMotion: 'reduce',
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 300)))
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !/_next\/hmr|WebSocket|Failed to load resource/.test(m.text())) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }), pagina.click('button[type="submit"]')])
  return { pagina, contexto, errores }
}
const ir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle', timeout: 90000 })
const vista = (orden, v) => (v === 'planos' || v === 'expediente' ? `/ordenes/${orden.id}/${v}` : `/ordenes/${orden.id}?vista=${v}`)
const deCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const caja = async (l) => (await l.count()) ? await l.first().boundingBox() : null

// ------------------------------------------------ 1. La cabecera
for (const puesto of ['gerencia', 'diseno']) {
  const { pagina, contexto, errores } = await entrar(puesto, 390)
  const donde = `[${puesto} 390]`
  const barra = pagina.locator('main [role="progressbar"]').first()
  const tarjeta = pagina.locator('main [data-cabecera-de-la-ot]')
  await ir(pagina, vista(ABIERTA, 'resumen'))
  const enResumen = await caja(tarjeta)
  comprobar(limpio(await tarjeta.innerText()).includes('Entrega comprometida'), `${donde} en Resumen la cabecera va entera (${Math.round(enResumen.height)} px)`)
  for (const v of ['etapas', 'materiales', 'actividades', 'entrega', 'planos']) {
    await ir(pagina, vista(ABIERTA, v))
    const c = await caja(tarjeta)
    const [b, f] = [await caja(barra), await caja(tarjeta.getByText(/^\d{2}\/\d{2}\/\d{4}$/))]
    comprobar(c && c.height <= 90 && b && f && Math.abs(b.y - f.y) < 40, `${donde} en ${v} el avance y la entrega van en un renglón (${Math.round(c?.height ?? 0)} px)`)
    comprobar(!/Cotización|Abrir/.test(limpio(await tarjeta.innerText())), `${donde} en ${v} la cotización no se repite`)
    comprobar((await deCostado(pagina)) <= 0, `${donde} en ${v} nada se sale de costado`)
  }
  comprobar(errores.length === 0, `${donde} sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. Etapas
{
  const { pagina, contexto, errores } = await entrar('gerencia')
  await ir(pagina, vista(ABIERTA, 'etapas'))
  comprobar(limpio(await pagina.locator('main [data-cabecera-de-la-ot]').innerText()).includes('Entrega comprometida'), '[gerencia 1440] en el monitor la cabecera va entera en toda pestaña')
  comprobar((await pagina.getByRole('heading', { name: 'Etapas de la unidad' }).count()) === 1, `[gerencia] la OT ${ABIERTA.numero} muestra las etapas de ${ABIERTA.codigo}`)
  const deAntes = pagina.locator('[data-etapas-de-antes]')
  comprobar((await deAntes.count()) === 1 && !(await deAntes.isVisible()), `[gerencia] las ${ABIERTA.etapas} de antes van cerradas`)
  await pagina.getByText('Etapas de antes del código', { exact: true }).click()
  await deAntes.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
  const texto = limpio(await deAntes.innerText())
  comprobar(texto.length > 0 && !/Vencida|Toca ahora/.test(texto), `[gerencia] y abiertas no piden nada: ni «Vencida» ni «Toca ahora»`)
  await ir(pagina, vista(SIN_ETAPAS, 'etapas'))
  comprobar((await pagina.getByText('Etapas de antes del código').count()) === 0, `[gerencia] la OT ${SIN_ETAPAS.numero}, sin etapas propias, no las nombra`)
  // ---------------------------------------------- 4. La OT entregada
  await ir(pagina, vista(ENTREGADA, 'actividades'))
  const suCodigo = pagina.locator('[data-en-su-codigo]')
  comprobar((await suCodigo.getByRole('link', { name: /^Abrir los reportes de / }).count()) === 1, `[gerencia] Taller de la ${ENTREGADA.numero} dice que se reporta por código y lleva a sus reportes, aunque la OT tenga tareas propias`)
  const lasSuyas = pagina.locator('details').filter({ hasText: 'Tareas solo de esta OT' }).first()
  comprobar((await lasSuyas.getAttribute('open')) === null, '[gerencia] y las tareas de la OT van debajo, cerradas')
  await lasSuyas.locator('summary').first().click()
  const tareas = await pagina.locator('main').getByText(/^Etapa: /).allInnerTexts()
  comprobar(tareas.length > 0 && tareas.every((t) => !t.includes('Sin nombre')), `[gerencia] la OT ${ENTREGADA.numero}, entregada, nombra la etapa de cada tarea (${tareas.map(limpio).join(', ')})`)
  // Las fotos del taller están en Archivos del código, no en Avance.
  await suCodigo.getByRole('link', { name: 'Ver sus fotos y archivos' }).click()
  await pagina.waitForURL((u) => u.searchParams.get('vista') === 'archivos', { timeout: 20000 }).catch(() => {})
  comprobar(new URL(pagina.url()).pathname === '/codigos-internos/detalle' && (await pagina.locator('main').getByText('No tienes acceso').count()) === 0, `[gerencia] y las fotos se abren en Archivos del código (${new URL(pagina.url()).search})`)
  // El enlace a una tarea abre el pliegue donde está, en el monitor y en el teléfono.
  const tarea = await uno('select id from public.ot_actividades where orden_id = $1 limit 1', [ENTREGADA.id])
  for (const ancho of [1440, 390]) {
    await pagina.setViewportSize({ width: ancho, height: 900 })
    await pagina.goto('about:blank')
    await ir(pagina, `${vista(ENTREGADA, 'actividades')}#actividad-${tarea.id}`)
    const fila = pagina.locator(`[id="actividad-${tarea.id}"][data-del-aviso]`)
    await fila.waitFor({ timeout: 8000 }).catch(() => {})
    comprobar((await fila.isVisible().catch(() => false)) && (await fila.evaluate((f) => f === document.activeElement)), `[gerencia ${ancho}] el enlace a una tarea abre «Tareas solo de esta OT» y la señala`)
  }
  await pagina.setViewportSize({ width: 1440, height: 900 })
  // ---------------------------------------------- 7. El expediente
  await ir(pagina, vista(ABIERTA, 'expediente'))
  const encabezado = limpio(await pagina.locator('main header, main h1').first().locator('xpath=ancestor-or-self::*[self::header or self::div][1]').innerText())
  const veces = encabezado.split(ABIERTA.carroceria).length - 1
  comprobar(veces === 1, `[gerencia] el Expediente dice «${ABIERTA.carroceria}» una vez`)
  comprobar(errores.length === 0, `[gerencia] sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 3. Lo que está en el código, y su enlace
for (const [puesto, pestanas] of [
  ['gerencia', ['materiales', 'actividades', 'planos']],
  ['diseno', ['materiales', 'actividades', 'planos']],
  ['calidad', ['materiales', 'actividades', 'planos']],
  ['sup.prd', ['planos']],
]) {
  const { pagina, contexto, errores } = await entrar(puesto)
  for (const v of pestanas) {
    await ir(pagina, vista(SIN_ETAPAS, v))
    const tarjeta = pagina.locator('[data-en-su-codigo]')
    const texto = limpio(await tarjeta.innerText().catch(() => ''))
    comprobar((await tarjeta.count()) === 1 && /código interno/.test(texto), `[${puesto}] ${v}: «${texto}»`)
    comprobar((await pagina.getByText(/La lista todavía está vacía|todavía no registró tareas|Todavía no hay planos/).filter({ visible: true }).count()) === 0, `[${puesto}] ${v}: sin el vacío de la OT`)
    if (puesto === 'diseno' && v === 'materiales') {
      const aparte = pagina.locator('details').filter({ hasText: 'Materiales solo de esta OT' }).first()
      await aparte.locator('summary').first().click()
      comprobar(await aparte.getByRole('button', { name: 'Agregar material' }).isVisible(), '[diseno] materiales: lo que pida solo esta orden se sigue agregando en su pliegue')
    }
    const enlace = tarjeta.getByRole('link').first()
    if ((await enlace.count()) === 0) {
      comprobar(false, `[${puesto}] ${v}: sin enlace al código`)
      continue
    }
    await enlace.click()
    await pagina.waitForURL((u) => !u.pathname.startsWith('/ordenes/'), { timeout: 20000 }).catch(() => {})
    // El encabezado llega después de la dirección: se espera a él, no a la red.
    await pagina.locator('main h1').first().waitFor({ timeout: 20000 }).catch(() => {})
    const u = new URL(pagina.url())
    comprobar(u.pathname !== '/sin-permiso' && !u.pathname.startsWith('/ordenes/') && (await pagina.locator('main').innerText()).includes(SIN_ETAPAS.codigo), `[${puesto}] ${v}: el enlace abre ${u.pathname} con ${SIN_ETAPAS.codigo}`)
  }
  comprobar(errores.length === 0, `[${puesto}] sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// Recursos Humanos reparte las etapas en sus tiempos de entrega: la pestaña la lleva ahí.
{
  const { pagina, contexto } = await entrar('rrhh')
  await ir(pagina, vista(ABIERTA, 'etapas'))
  await pagina.locator('main').getByRole('link', { name: 'Abrir sus tiempos de entrega' }).click({ timeout: 8000 }).catch(() => {})
  await pagina.waitForURL((u) => u.pathname === '/rrhh/tiempos-de-entrega/codigo', { timeout: 20000 }).catch(() => {})
  await pagina.locator('main h1').filter({ hasText: ABIERTA.codigo }).waitFor({ timeout: 10000 }).catch(() => {})
  comprobar(new URL(pagina.url()).pathname === '/rrhh/tiempos-de-entrega/codigo' && limpio(await pagina.locator('main').innerText()).includes(ABIERTA.codigo), `[rrhh] Etapas la lleva a los tiempos de entrega de ${ABIERTA.codigo}`)
  await contexto.close()
}

// Las etapas de antes se corrigen; una nueva va en el código.
{
  const { pagina, contexto } = await entrar('diseno')
  await ir(pagina, vista(ABIERTA, 'etapas'))
  await pagina.getByText('Etapas de antes del código', { exact: true }).click()
  await pagina.getByRole('button', { name: 'Corregir estas etapas' }).click()
  const formulario = pagina.locator('[data-etapas-de-antes] form')
  await formulario.waitFor({ timeout: 10000 }).catch(() => {})
  comprobar((await formulario.count()) === 1 && (await formulario.getByRole('button', { name: /Agregar etapa/ }).count()) === 0, '[diseno] las etapas de antes se corrigen, sin ofrecer otra que no movería nada')
  // Sin ninguna, el formulario pedía «Agrega la primera» y no había con qué.
  const quitar = formulario.getByRole('button', { name: /^Quitar / })
  for (let i = 0; i < 40 && (await quitar.count()) > 1; i++) {
    const libre = formulario.locator('button:enabled', { hasText: 'Quitar' })
    if (!(await libre.count())) break
    await libre.first().click()
  }
  comprobar((await quitar.count()) >= 1 && (await formulario.locator('button:enabled', { hasText: 'Quitar' }).count()) === 0, `[diseno] y la última no se quita (quedan ${await quitar.count()})`)
  await contexto.close()
}

// ------------------------------------------------ 5. La ficha del vehículo en Entrega
for (const puesto of ['gerencia', 'administracion']) {
  const { pagina, contexto } = await entrar(puesto)
  await ir(pagina, vista(ABIERTA, 'entrega'))
  const ficha = pagina.locator('[data-ficha-en-el-vehiculo]')
  comprobar((await ficha.count()) === 1 && (await ficha.locator('input, textarea, select').count()) === 0, `[${puesto}] la ficha del vehículo no pide llenar lo que no puede guardar`)
  // Dice la fecha del ingreso enlazado o que no hay ninguno enlazado: el vehículo pudo entrar sin que nadie lo enlace.
  const ingreso = await uno(`select to_char(ingreso_en at time zone 'America/Lima', 'DD/MM/YYYY') as dia from public.registro_vehiculos where orden_id = $1 and anulado_en is null order by ingreso_en desc limit 1`, [ABIERTA.id])
  const dice = limpio(await ficha.innerText())
  comprobar(ingreso ? dice.includes(ingreso.dia) : dice.includes('todavía no tiene enlazado el ingreso de su vehículo'), `[${puesto}] y dice ${ingreso ? 'cuándo entró' : 'que ningún ingreso está enlazado a la OT'} («${dice.slice(0, 160)}»)`)
  const enlace = ficha.getByRole('link')
  if (await enlace.count()) {
    await enlace.click()
    await pagina.waitForURL((u) => u.pathname.startsWith('/vehiculos/'), { timeout: 20000 }).catch(() => {})
    comprobar(new URL(pagina.url()).pathname.startsWith('/vehiculos/'), `[${puesto}] y lleva a la del ingreso (${new URL(pagina.url()).pathname})`)
  }
  await contexto.close()
}
{
  // El banco no trae cuenta de Costos y Materiales: la de Portería toma su puesto por un momento.
  const cuenta = await uno(`select id, rol_id from public.usuarios where correo = 'porteria.local@metalwork.test'`)
  const ponerRol = (rol) => sinDisparadores('update public.usuarios set rol_id = $2 where id = $1', [cuenta.id, rol])
  await ponerRol((await uno(`select id from public.roles where codigo = 'COSTOS_MATERIALES'`)).id)
  try {
    const { pagina, contexto } = await entrar('porteria')
    await ir(pagina, vista(ABIERTA, 'entrega'))
    comprobar((await pagina.locator('[data-ficha-en-el-vehiculo]').count()) === 0 && (await pagina.getByLabel('Conductor al ingreso').count()) === 1, '[costos y materiales] conserva su formulario de la ficha')
    await contexto.close()
  } finally {
    await ponerRol(cuenta.rol_id)
  }
}

// ------------------------------------------------ 6. La lista
{
  const { pagina, contexto, errores } = await entrar('gerencia')
  const columnas = async () => (await pagina.locator('main thead th').allTextContents()).map(limpio)
  await ir(pagina, '/ordenes')
  const antes = await uno(`select count(responsable_id)::int as n from public.ordenes_trabajo where estado <> 'ANULADA'`)
  if (antes.n === 0) comprobar(!(await columnas()).includes('Responsable'), '[gerencia] sin responsables, la lista no lleva esa columna')
  comprobar((await pagina.locator('main tbody').getByText('Avance del código').count()) === 0, '[gerencia] bajo la barra, sin repetir «Avance del código»')
  const repetidos = await pagina.locator('main tbody tr').evaluateAll((filas) =>
    filas.filter((f) => {
      const debajo = f.querySelector('[role="progressbar"]')?.closest('td')?.querySelector('p')?.innerText.trim()
      return debajo && !/etapas$/.test(debajo) && f.children[1].innerText.includes(debajo)
    }).length,
  )
  comprobar(repetidos === 0, '[gerencia] ni el código que ya nombra a la unidad')
  for (const ancho of [768, 1280, 1400, 1440, 1536]) {
    await pagina.setViewportSize({ width: ancho, height: 900 })
    await pagina.waitForTimeout(150)
    const sobra = await pagina.locator('main table').evaluate((t) => t.parentElement.scrollWidth - t.parentElement.clientWidth)
    comprobar(sobra <= 0 && (await deCostado(pagina)) <= 0, `[gerencia ${ancho}] la tabla no se sale de su tarjeta`)
  }
  await pagina.setViewportSize({ width: 1440, height: 900 })
  const previo = await uno('select responsable_id from public.ordenes_trabajo where id = $1', [ABIERTA.id])
  const poner = (persona) => sinDisparadores('update public.ordenes_trabajo set responsable_id = $2 where id = $1', [ABIERTA.id, persona])
  const responsable = await uno(`select u.id, public.puesto(u) puesto from public.usuarios u where u.correo = 'gerencia.produccion.local@metalwork.test'`)
  await poner(responsable.id)
  try {
    await ir(pagina, '/ordenes')
    comprobar((await columnas()).includes('Responsable'), '[gerencia] con uno, la columna aparece')
    for (const ancho of [1366, 1400, 1440, 1600, 1700, 1920]) {
      await pagina.setViewportSize({ width: ancho, height: 900 })
      await pagina.waitForTimeout(150)
      const sobra = await pagina.locator('main table').evaluate((t) => t.parentElement.scrollWidth - t.parentElement.clientWidth)
      const alaVista = await pagina.locator('main table').getByText(responsable.puesto).locator('visible=true').count()
      comprobar(sobra <= 0 && alaVista === 1, `[gerencia ${ancho}] y con él la tabla sigue entrando y lo dice una vez (${sobra} px, ${alaVista})`)
    }
    await pagina.setViewportSize({ width: 1440, height: 900 })
  } finally {
    await poner(previo.responsable_id)
  }
  await pagina.screenshot({ path: `${CAPTURAS}/lista-1440.png` })
  comprobar(errores.length === 0, `[gerencia] sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

await navegador.close()
await quitarLaDePrueba()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
