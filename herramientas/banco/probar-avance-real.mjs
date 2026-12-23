/**
 * Clic real sobre el avance de la unidad por plano y por actividad (migración
 * 20261020100000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Diseño carga tres planos con su % de la unidad: el que pasa del 100 %
 *      no entra y lo escrito no se pierde; después le baja el % a uno con
 *      «Cambiar %». El cuarto va a Acabados, que desde la migración
 *      20261204700000 reporta por su cronograma: su plano va en 0 % y la pantalla
 *      lo dice, sin pedir un % que la base rechaza. Y ve el par Habilitado y
 *      Ensamblaje que reparte RR. HH.
 *   2. El supervisor de Maestranza, en el teléfono, reporta el plano de su
 *      área y abre su propia actividad «Corte de materia prima» en 9 %.
 *   3. Al día siguiente la continúa: el formulario pide de 10 a 100; un 9 no
 *      pasa ni en el navegador ni en la base, ni abrir otra igual; 10 sí.
 *   4. El supervisor de Producción reporta su subcontrato sin gente propia y
 *      no ve la actividad de Maestranza.
 *   5. Gerencia ve el 25 % y de dónde sale (plano por plano y el resto por
 *      etapas) y la mano de obra en el costeo del código.
 *   6. Gerencia observa el reporte del viernes; el supervisor lo corrige: el
 *      formulario se abre sobre las mismas actividades, contadas sin el
 *      observado.
 *   7. Logística no entra al reporte diario.
 *
 * Necesita las cuentas `*.local@metalwork.test` de cada puesto. El personal,
 * el subcontrato y el código los crea el script, distintos en cada corrida.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  diseno: 'diseno.local@metalwork.test',
  mtz: 'sup.mtz.local@metalwork.test',
  prd: 'sup.prd.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
  administracion: 'administracion.local@metalwork.test',
  logistica: 'logistica.local@metalwork.test',
}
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
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

/** La red quieta, a lo sumo diez segundos: con Next 16 una precarga abandonada la deja «abierta» para siempre. */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, url) {
  await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina)
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }

async function entrar(correo, viewport = { width: 1280, height: 900 }) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

/** Elige en el `SeleccionBuscable` de nombre accesible `etiqueta` la opción que empieza por `texto`. */
async function elegir(pagina, etiqueta, texto) {
  await pagina.getByRole('combobox', { name: etiqueta }).click()
  // Se escribe cuando la caja de búsqueda ya tiene el foco (como en
  // probar-reporte-diario.mjs): el panel la enfoca en el cuadro siguiente y, si
  // no, las primeras letras se pierden en el botón y la opción no aparece.
  await pagina.locator('input[type="search"]:focus').waitFor({ timeout: 10000 })
  await pagina.keyboard.type(texto)
  await pagina.getByRole('option', { name: new RegExp(texto, 'i') }).first().click()
}

const hoy = (await consulta(`select (now() at time zone 'America/Lima')::date::text as d`))[0].d
const dia = (n) => new Date(Date.parse(`${hoy}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10)
const sello = Date.now().toString().slice(-8)
const CODIGO = `AVR${sello.slice(-4)}_SR_O4_1_26/40`
const JUAN = `Juan ${sello}`
const PDF = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n')
console.log(`  · código de la prueba: ${CODIGO}`)

// ------------------------------------------------------------------ 0. el armazón
// Lo que harían RR. HH. y Administración: Juan en Maestranza con su costo
// (S/ 2,400: S/ 10 la hora) y un subcontrato de Producción para el código.
await consulta(
  `with nuevo as (
     insert into trabajadores (nombres, apellidos, dni, cargo, area_id, creado_por)
     values ($1, 'Habilitador', '7' || right($2, 7), 'Habilitador', (select id from areas where codigo = 'MTZ'),
             (select id from usuarios where correo = $3))
     returning id)
   insert into trabajador_costos (trabajador_id, costo_mensual) select id, 2400 from nuevo`,
  [JUAN, sello, 'rrhh.local@metalwork.test'],
)
const [{ ruc }] = await consulta(
  `select r as ruc from (select '10' || $1 || d as r from generate_series(0, 9) d) x where public.ruc_es_valido(r) limit 1`,
  [sello],
)
await base.query('begin')
await consulta(`select set_config('request.jwt.claim.sub', (select id::text from usuarios where correo = $1), true),
                       set_config('request.jwt.claim.role', 'authenticated', true)`, [CUENTAS.administracion])
const [{ sub }] = await consulta(`select public.guardar_subcontratista(gen_random_uuid(), $1, $2, null, null, null, null, true) as sub`, [
  ruc,
  `Soldador banco ${sello}`,
])
await consulta(
  `select public.registrar_subcontrato(gen_random_uuid(), $1, $2, 'Soldadura de refuerzos del piso', 'PEN', 3000, null, null, 'PRD')`,
  [sub, CODIGO],
)
await base.query('commit')

// ------------------------------------------------------------------ 1. Diseño reparte la unidad
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.diseno)
  const enlace = (vista) => `${BASE}/diseno/codigo?${new URLSearchParams({ codigo: CODIGO, ...(vista ? { vista } : {}) })}`
  await ir(pagina, enlace())
  comprobar(limpio(await pagina.locator('main').innerText()).includes('Quedan 100 % por repartir'), 'el formulario dice cuánto queda por repartir')

  async function cargarPlano({ numero, nombre, area, peso }) {
    await pagina.fill('#plano-numero', numero)
    await pagina.fill('#plano-nombre', nombre)
    await pagina.selectOption('#plano-area', { label: area })
    if (peso !== undefined) await pagina.fill('#plano-peso', peso)
    await pagina.setInputFiles('#plano-pdf', { name: `${numero}.pdf`, mimeType: 'application/pdf', buffer: PDF })
    await pagina.getByRole('button', { name: 'Cargar plano' }).click()
  }
  await cargarPlano({ numero: '001', nombre: 'Estructura del cajón', area: 'Maestranza', peso: '40' })
  await pagina.locator('[role="status"]').filter({ hasText: 'Plano 001 cargado' }).waitFor({ timeout: 30000 })
  await cargarPlano({ numero: '002', nombre: 'Bastidor', area: 'Producción', peso: '30' })
  await pagina.locator('[role="status"]').filter({ hasText: 'Plano 002 cargado' }).waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  comprobar(limpio(await pagina.locator('main').innerText()).includes('Quedan 30 % por repartir'), 'después de 40 y 30, quedan 30 %')

  // A Producción: el de Acabados no lleva % (va aparte, abajo).
  await cargarPlano({ numero: '003', nombre: 'Compuerta', area: 'Producción', peso: '40' })
  const alerta = pagina.locator('form [role="alert"]').first()
  await alerta.waitFor({ timeout: 30000 })
  comprobar(limpio(await alerta.innerText()).includes('a este le queda como mucho 30 %'), `el 003 en 40 % no entra (${limpio(await alerta.innerText())})`)
  comprobar((await pagina.inputValue('#plano-nombre')) === 'Compuerta', 'y lo escrito no se pierde')
  await pagina.fill('#plano-peso', '30')
  await pagina.setInputFiles('#plano-pdf', { name: '003.pdf', mimeType: 'application/pdf', buffer: PDF })
  await pagina.getByRole('button', { name: 'Cargar plano' }).click()
  await pagina.locator('[role="status"]').filter({ hasText: 'Plano 003 cargado' }).waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  const pesos = await consulta(`select numero, peso::float as peso from codigo_planos where codigo_interno = $1 order by numero`, [CODIGO])
  comprobar(pesos.map((p) => `${p.numero}:${p.peso}`).join(' ') === '001:40 002:30 003:30', `en la base: ${pesos.map((p) => `${p.numero} ${p.peso} %`).join(', ')}`)
  const lista = limpio(await pagina.locator('main').innerText())
  comprobar(lista.includes('Repartido entre los planos: 100 % de la unidad'), 'la lista dice que se repartió el 100 %')
  comprobar((await pagina.locator('[data-plano]', { hasText: '40 % de la unidad' }).count()) === 1, 'cada plano muestra su % de la unidad')

  // La compuerta todavía no se reparte: «Cambiar %» a 0.
  await pagina.getByRole('button', { name: 'Cambiar el % de la unidad del plano 003' }).click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.locator('input[name="peso"]').fill('31')
  await ventana.getByRole('button', { name: 'Guardar' }).click()
  await ventana.locator('[role="alert"]').waitFor({ timeout: 30000 })
  comprobar(limpio(await ventana.locator('[role="alert"]').innerText()).includes('como mucho 30 %'), 'cambiarlo a 31 % tampoco pasa del tope')
  await ventana.locator('input[name="peso"]').fill('0')
  await ventana.getByRole('button', { name: 'Guardar' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  await pagina.waitForTimeout(1500)
  const [c] = await consulta(`select peso::float as peso from codigo_planos where codigo_interno = $1 and numero = '003'`, [CODIGO])
  comprobar(c.peso === 0, `la compuerta queda en 0 % (${c.peso})`)
  comprobar(limpio(await pagina.locator('main').innerText()).includes('el 30 % restante se mide por las actividades del reporte diario'), 'sin etapas todavía, la lista dice que el 30 % restante va por las actividades')

  // El plano de Acabados, con 30 % libre: no lleva % de la unidad, porque su avance sale de las
  // actividades de su cronograma (migración 20261204700000). Elegir el área y enviar basta.
  await pagina.selectOption('#plano-area', { label: 'Acabados' })
  const campoDelPeso = limpio(await pagina.locator('#plano-peso').evaluate((e) => e.closest('div:has(label)')?.innerText ?? ''))
  comprobar((await pagina.inputValue('#plano-peso')) === '0' && /Acabados avanza por (las actividades de )?su cronograma: su plano va en 0 %/.test(campoDelPeso),
    `al elegir Acabados, el % queda en 0 y dice por qué («${campoDelPeso}»)`)
  await cargarPlano({ numero: '004', nombre: 'Pintura de la tolva', area: 'Acabados' })
  const cargado = pagina.locator('[role="status"]').filter({ hasText: 'Plano 004 cargado' })
  const basto = await cargado.waitFor({ timeout: 15000 }).then(() => true, () => false)
  comprobar(basto, 'elegir Acabados y enviar basta: el plano 004 entra sin escribirle un %')
  if (!basto) {
    // Para seguir con lo demás, el 0 a mano.
    await pagina.fill('#plano-peso', '0')
    await pagina.getByRole('button', { name: 'Cargar plano' }).click()
    await cargado.waitFor({ timeout: 30000 })
  }
  await pagina.waitForTimeout(1500)
  const [acabados] = await consulta(`select id, peso::float as peso from codigo_planos where codigo_interno = $1 and numero = '004'`, [CODIGO])
  comprobar(acabados?.peso === 0, `en la base, el plano de Acabados queda en 0 % (${acabados?.peso})`)
  const cambiarAcabados = pagina.getByRole('button', { name: 'Cambiar el % de la unidad del plano 004' })
  let ofrece = ''
  if ((await cambiarAcabados.count()) > 0) {
    await cambiarAcabados.click()
    const ventana = pagina.locator('[role="dialog"]')
    await ventana.locator('input[name="peso"]').waitFor({ timeout: 10000 })
    if (await ventana.locator('input[name="peso"]').isEditable() || !limpio(await ventana.innerText()).includes('su plano va en 0 %')) ofrece = limpio(await ventana.innerText())
    await pagina.keyboard.press('Escape')
    await pagina.locator('[role="dialog"]').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
  }
  comprobar(ofrece === '', `y su fila no ofrece subirle el %: la base no lo acepta${ofrece ? ` («${ofrece}»)` : ''}`)
  const rechazo = await comoPuesto(CUENTAS.diseno, 'select public.fijar_peso_plano($1, 10)', [acabados.id]).then(() => '', (e) => e.message)
  comprobar(rechazo.includes('sus planos no llevan porcentaje de la unidad'), `ni con 10 % (${rechazo || 'entró'})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'avance-real-diseno-planos.png'), fullPage: true })

  // El par lo reparte Recursos Humanos desde la 20261201300000 (su pantalla la
  // prueba probar-rrhh-reparte-etapas.mjs): aquí, con su sesión, por la función.
  await consulta(
    `select set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true),
            set_config('request.jwt.claim.sub', u.id::text, true),
            public.etapas_de_siempre_codigo($1)
       from public.usuarios u where u.correo = 'rrhh.local@metalwork.test'`,
    [CODIGO],
  )
  await ir(pagina, enlace('etapas'))
  await pagina.locator('[data-etapa="Ensamblaje"]').waitFor({ timeout: 30000 })
  comprobar((await pagina.locator('[data-etapa]').count()) === 2, 'Diseño ve el par que repartió RR. HH.: Habilitado y Ensamblaje')
  comprobar(errores.length === 0, `Diseño sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

/** Abre el formulario, pone día y código, y espera lo que se puede elegir. */
async function nuevoReporte(pagina, { fecha, asunto }) {
  await ir(pagina, `${BASE}/reportes-diarios/nuevo`)
  await pagina.fill('#rd-fecha', fecha)
  await pagina.fill('#rd-codigo', CODIGO.toLowerCase())
  await pagina.fill('#rd-asunto', asunto)
  await pagina.fill('#rd-descripcion', 'Lo que se avanzó en el día en la tolva.')
  await pagina.fill('#rd-plan-siguiente', 'Seguir con el armado y empezar el pintado.')
  await pagina.waitForFunction(
    () => /para reportar en tu área|no tiene planos/.test(document.querySelector('[data-opciones]')?.textContent ?? ''),
    null,
    { timeout: 30000 },
  )
  return limpio(await pagina.locator('[data-opciones]').innerText())
}
async function elegirPersona(pagina, n, persona, horas) {
  await elegir(pagina, `Personal del trabajo ${n}: persona 1`, persona)
  await pagina.getByRole('spinbutton', { name: `Personal del trabajo ${n}: horas de la persona 1` }).fill(horas)
}
const avanceDe = (pagina, n) => pagina.locator(`fieldset[data-trabajo="${n}"] input[id^="rd-avance-"]`)
async function subir(pagina, boton = 'Subir reporte') {
  const antes = pagina.url()
  await pagina.getByRole('button', { name: boton }).click()
  await Promise.race([
    pagina.waitForURL(/\/reportes-diarios\/[0-9a-f-]{36}\?subido=1/, { timeout: 30000 }),
    pagina.locator('form > p[role="alert"]').waitFor({ timeout: 30000 }),
  ]).catch(() => {})
  await quieta(pagina)
  const id = pagina.url() !== antes ? (pagina.url().match(/reportes-diarios\/([0-9a-f-]{36})/)?.[1] ?? null) : null
  const error = id ? null : limpio(await pagina.locator('form > p[role="alert"]').innerText().catch(() => ''))
  return { id, error }
}

// ------------------------------------------------------------------ 2. Maestranza, el jueves
let idViernes = null
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, CELULAR)
  const opciones = await nuevoReporte(pagina, { fecha: dia(3), asunto: `Habilitado ${sello} jueves` })
  comprobar(opciones.includes('1 cosa para reportar'), `Maestranza ve una sola cosa en el código: su plano (${opciones})`)
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Plano 001')
  comprobar(limpio(await pagina.locator('fieldset[data-trabajo="1"] [id^="rd-lleva-"]').innerText()) === 'Todavía nadie lo reportó.', 'el plano dice que nadie lo reportó')
  await avanceDe(pagina, 1).fill('20')
  await elegirPersona(pagina, 1, JUAN, '4')
  await pagina.getByRole('button', { name: 'Agregar trabajo' }).click()
  await elegir(pagina, 'Trabajo 2: sobre qué', 'Tarea nueva')
  await pagina.locator('fieldset[data-trabajo="2"] textarea').fill('Corte de materia prima')
  await avanceDe(pagina, 2).fill('9')
  await elegirPersona(pagina, 2, JUAN, '3')
  await pagina.screenshot({ path: join(CAPTURAS, 'avance-real-reporte-jueves.png'), fullPage: true })
  const r = await subir(pagina)
  comprobar(Boolean(r.id), `el reporte del jueves sube${r.error ? `: ${r.error}` : ''}`)
  const acts = await consulta(`select descripcion, plano_id is not null as de_plano from codigo_actividades where codigo_interno = $1 order by 1`, [CODIGO])
  comprobar(
    acts.length === 2 &&
      acts.some((a) => a.de_plano && a.descripcion === 'Plano 001 · Estructura del cajón') &&
      acts.some((a) => !a.de_plano && a.descripcion === 'Corte de materia prima'),
    `abre dos actividades: ${acts.map((a) => a.descripcion).join(' | ')}`,
  )

  // ---------------------------------------------------------------- 3. el viernes la continúa
  const opciones2 = await nuevoReporte(pagina, { fecha: dia(2), asunto: `Habilitado ${sello} viernes` })
  comprobar(opciones2.includes('2 cosas para reportar'), `el viernes hay dos: el plano y el corte (${opciones2})`)
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Corte de materia prima')
  const lleva = limpio(await pagina.locator('fieldset[data-trabajo="1"] [id^="rd-lleva-"]').innerText())
  comprobar(lleva.includes('Iba en 9 %') && lleva.includes('de 10 a 100'), `el corte dice que iba en 9 % y pide de 10 a 100 (${lleva})`)
  comprobar((await avanceDe(pagina, 1).getAttribute('min')) === '10', 'el campo de avance no baja de 10')
  await avanceDe(pagina, 1).fill('9')
  await elegirPersona(pagina, 1, JUAN, '2')
  await pagina.getByRole('button', { name: 'Subir reporte' }).click()
  await pagina.waitForTimeout(1000)
  comprobar(pagina.url().endsWith('/reportes-diarios/nuevo') && (await avanceDe(pagina, 1).evaluate((e) => e.validity.rangeUnderflow)),
    'con 9 el navegador no deja subir')
  // Aunque se salte el navegador, la base tampoco lo deja.
  await avanceDe(pagina, 1).evaluate((e) => e.removeAttribute('min'))
  const r9 = await subir(pagina)
  comprobar(!r9.id && r9.error.includes('ya iba en 9 %') && r9.error.includes('10 % o más'), `ni la base: «${r9.error}»`)

  // Otra «Corte de materia prima» nueva tampoco: se continúa la que hay.
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Tarea nueva')
  await pagina.locator('fieldset[data-trabajo="1"] textarea').fill('corte de MATERIA prima')
  await avanceDe(pagina, 1).fill('15')
  const rDoble = await subir(pagina)
  comprobar(!rDoble.id && rDoble.error.includes('Ya hay una actividad abierta'), `abrir otra igual no entra: «${rDoble.error}»`)

  // Bien: el corte en 10 y el plano en 50.
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Corte de materia prima')
  await avanceDe(pagina, 1).fill('10')
  await pagina.getByRole('button', { name: 'Agregar trabajo' }).click()
  await elegir(pagina, 'Trabajo 2: sobre qué', 'Plano 001')
  await avanceDe(pagina, 2).fill('50')
  const rBien = await subir(pagina)
  idViernes = rBien.id
  comprobar(Boolean(rBien.id), `con 10 % el reporte del viernes sube${rBien.error ? `: ${rBien.error}` : ''}`)
  const reportes = await consulta(`select count(*)::int as n from reportes_diarios where asunto = $1`, [`Habilitado ${sello} viernes`])
  comprobar(reportes[0].n === 1, `los intentos rechazados no dejaron reportes (${reportes[0].n})`)
  comprobar(errores.length === 0, `Maestranza sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ------------------------------------------------------------------ 4. Producción, su subcontrato
let idSubcontrato = null
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.prd)
  const opciones = await nuevoReporte(pagina, { fecha: dia(1), asunto: `Armado ${sello}` })
  comprobar(opciones.includes('3 cosas para reportar'), `Producción ve sus dos planos y su subcontrato (${opciones})`)
  await pagina.getByRole('combobox', { name: 'Trabajo 1: sobre qué' }).click()
  const nombres = await pagina.getByRole('option').allInnerTexts()
  comprobar(!nombres.some((t) => t.includes('Corte de materia prima')), 'no ve la actividad de Maestranza')
  await pagina.keyboard.press('Escape')
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Subcontrato')
  comprobar((await pagina.getByText('El subcontratista no va en el personal').count()) === 1, 'el subcontrato avisa que el subcontratista no va en el personal')
  await avanceDe(pagina, 1).fill('26')
  const r = await subir(pagina)
  comprobar(Boolean(r.id), `el subcontrato se reporta sin gente propia${r.error ? `: ${r.error}` : ''}`)
  idSubcontrato = r.id
  if (r.id) {
    const [p] = await consulta(`select count(*)::int as n from reporte_diario_personal where reporte_id = $1`, [r.id])
    comprobar(p.n === 0, 'el reporte queda sin horas')
  }
  comprobar(errores.length === 0, `Producción sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ------------------------------------------------------------------ 5. Gerencia: el porcentaje y el costo
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia)
  await ir(pagina, `${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo: CODIGO, vista: 'avance' })}`)
  const como = pagina.locator('[data-como-sale]')
  const texto = limpio(await como.innerText().catch(() => ''))
  // 20 del cajón + 30 % de (10 + 26) / 2 = 20 + 5,4: el cajón no vuelve a contar en su etapa. Las etapas
  // son las dos que reparte Recursos Humanos (migraciones 20261106100000 y 20261201300000), no las seis de antes.
  comprobar(texto.includes('Cómo sale el 25 %') && texto.includes('20.0 % por los planos + 5.4 % por las etapas'), `la unidad va en 25 % (${texto.slice(0, 120)})`)
  comprobar((await como.locator('[data-plano]').count()) === 4, 'con sus cuatro planos, cada uno con lo que aporta')
  comprobar(limpio(await como.locator('[data-plano="001"]').innerText()).includes('50 %'), 'el cajón va en 50 %')
  comprobar((await como.locator('[data-resto="30"]').count()) === 1, 'y el 30 % restante por las etapas')
  comprobar(
    (await como.locator('[data-etapa="Habilitado"][data-vale="10"]').count()) === 1,
    'en las etapas, el Habilitado vale 10: solo el corte, sin volver a contar el cajón',
  )
  await pagina.screenshot({ path: join(CAPTURAS, 'avance-real-gerencia.png'), fullPage: true })

  await ir(pagina, `${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo: CODIGO, vista: 'costeo' })}`)
  const [mo] = await consulta(
    `select coalesce(sum(costo), 0)::float as costo, coalesce(sum(horas), 0)::float as horas
       from tareos where public.normalizar_codigo_interno(codigo_interno) = $1 and anulado_en is null`,
    [CODIGO],
  )
  comprobar(mo.horas === 9 && mo.costo === 90, `las horas de Juan van al costo: ${mo.horas} h, S/ ${mo.costo}`)
  comprobar(limpio(await pagina.locator('main').innerText()).includes('90.00'), 'el costeo del código muestra los S/ 90.00 de mano de obra')
  comprobar(errores.length === 0, `Gerencia sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)

  // ---------------------------------------------------------------- 6. observa el viernes
  await ir(pagina, `${BASE}/reportes-diarios/${idViernes}`)
  await pagina.locator('[data-observar="GERENCIA"]').click()
  await pagina.locator('[role="dialog"] textarea').fill('El cajón no llegó a 50 %, revisa el avance del plano.')
  await pagina.locator('[role="dialog"]').getByRole('button', { name: 'Observar' }).click()
  await pagina.locator('[role="dialog"]').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  const [o] = await consulta(`select observado_en is not null as obs from reportes_diarios where id = $1`, [idViernes])
  comprobar(o.obs, 'Gerencia observa el reporte del viernes')
  await contexto.close()
}

{
  const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, CELULAR)
  await ir(pagina, `${BASE}/reportes-diarios/${idViernes}`)
  await pagina.getByRole('link', { name: 'Corregir y subir de nuevo' }).click()
  await pagina.waitForURL(/corrige=/, { timeout: 30000 })
  await quieta(pagina)
  const t1 = limpio(await pagina.locator('fieldset[data-trabajo="1"]').innerText())
  const t2 = limpio(await pagina.locator('fieldset[data-trabajo="2"]').innerText())
  comprobar(t1.includes('Corte de materia prima') && t1.includes('Iba en 9 %'), `al corregir, el corte sigue elegido y cuenta sin el observado (${t1.slice(0, 120)})`)
  comprobar(t2.includes('Plano 001') && t2.includes('Iba en 20 %'), `y el plano también, con el 20 % del jueves (${t2.slice(0, 120)})`)
  await avanceDe(pagina, 2).fill('40')
  const r = await subir(pagina, 'Subir el reporte corregido')
  comprobar(Boolean(r.id), `el corregido sube${r.error ? `: ${r.error}` : ''}`)
  const filas = await consulta(
    `select (select anulado_en is not null from reportes_diarios where id = $1) as anulado,
            (select count(distinct actividad_id)::int from reporte_diario_trabajos t join reportes_diarios r on r.id = t.reporte_id
              where r.codigo_interno = $2 and r.registrado_por = (select id from usuarios where correo = $3)) as actividades`,
    [idViernes, CODIGO, CUENTAS.mtz],
  )
  comprobar(filas[0].anulado && filas[0].actividades === 2, `el observado queda anulado y todo sigue en las mismas dos actividades (${filas[0].actividades})`)
  comprobar(errores.length === 0, `la corrección sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// Con el cajón corregido a 40 %: 16 + 30 % de (10 + 26) / 2 = 16 + 5,4 = 21 %.
{
  const { pagina, contexto } = await entrar(CUENTAS.gerencia)
  await ir(pagina, `${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo: CODIGO, vista: 'avance' })}`)
  const texto = limpio(await pagina.locator('[data-como-sale]').innerText().catch(() => ''))
  comprobar(texto.includes('Cómo sale el 21 %') && texto.includes('16.0 % por los planos + 5.4 % por las etapas'), `con la corrección, la unidad va en 21 % (${texto.slice(0, 80)})`)
  await contexto.close()
}

// -------------------------------------------- 6b. El miércoles que se olvidó: va por debajo del jueves
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, CELULAR)
  await nuevoReporte(pagina, { fecha: dia(4), asunto: `Habilitado ${sello} miércoles` })
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Corte de materia prima')
  const lleva = limpio(await pagina.locator('fieldset[data-trabajo="1"] [id^="rd-lleva-"]').innerText())
  comprobar(lleva.includes('ya iba en 9 %') && lleva.includes('de 0 a 8'), `un día anterior se ofrece por debajo del jueves (${lleva})`)
  comprobar((await avanceDe(pagina, 1).getAttribute('max')) === '8', 'y el campo no pasa de 8')
  await avanceDe(pagina, 1).fill('5')
  await elegirPersona(pagina, 1, JUAN, '1')
  const r = await subir(pagina)
  comprobar(Boolean(r.id), `el reporte del miércoles entra${r.error ? `: ${r.error}` : ''}`)
  if (r.id) {
    const [fila] = await consulta(
      `select r.fecha::text as fecha, t.avance, a.descripcion
         from reporte_diario_trabajos t
         join reportes_diarios r on r.id = t.reporte_id
         join codigo_actividades a on a.id = t.actividad_id
        where r.id = $1`,
      [r.id],
    )
    comprobar(
      fila?.fecha === dia(4) && fila?.avance === 5 && fila?.descripcion === 'Corte de materia prima',
      `y en la base queda el miércoles, en 5 %, sobre el mismo corte (${JSON.stringify(fila)})`,
    )
  }
  comprobar(errores.length === 0, `el miércoles sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// -------------------------------------- 6c. Lo elegido que se cae al cambiar el código dice por qué
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, CELULAR)
  await nuevoReporte(pagina, { fecha: dia(0), asunto: `Habilitado ${sello} código mal escrito` })
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Corte de materia prima')
  await pagina.fill('#rd-codigo', 'zzz999')
  await pagina.waitForFunction(() => /ZZZ999/.test(document.querySelector('[data-opciones]')?.textContent ?? ''), null, { timeout: 30000 })
  const aviso = limpio(await pagina.locator('[data-opciones]').innerText())
  comprobar(
    aviso.includes('Corte de materia prima no es de ZZZ999') && aviso.includes('Revisa que el código esté bien escrito'),
    `al cambiar a un código que no existe, dice qué se quitó y que revise el código (${aviso})`,
  )
  comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ------------- 6d. Administración termina el subcontrato, Gerencia observa su reporte y Producción lo corrige
/** Una sentencia con la cuenta de un puesto, como la corre la aplicación (nunca ADMIN). */
async function comoPuesto(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from usuarios where correo = $1', [correo])
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
      JSON.stringify({ sub: id, role: 'authenticated' }),
      id,
    ])
    await base.query('set local role authenticated')
    await base.query(sql, valores)
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
if (idSubcontrato) {
  const [sc] = await consulta(
    `select s.id, s.numero from subcontratos s where public.normalizar_codigo_interno(s.codigo_interno) = $1 and s.estado = 'VIGENTE'`,
    [CODIGO],
  )
  await comoPuesto(CUENTAS.administracion, `select public.cambiar_estado_subcontrato($1, 'TERMINADO')`, [sc.id])
  await comoPuesto(CUENTAS.gerencia, `select public.observar_reporte_diario($1, 'GERENCIA', 'Describe mejor la soldadura')`, [idSubcontrato])
  const { pagina, contexto, errores } = await entrar(CUENTAS.prd, CELULAR)
  await ir(pagina, `${BASE}/reportes-diarios/${idSubcontrato}`)
  await pagina.getByRole('link', { name: 'Corregir y subir de nuevo' }).click()
  await pagina.waitForURL(/corrige=/, { timeout: 30000 })
  await quieta(pagina)
  const elegido = limpio(await pagina.getByRole('combobox', { name: 'Trabajo 1: sobre qué' }).innerText())
  comprobar(elegido.startsWith(`Subcontrato ${sc.numero}`), `al corregir, el subcontrato terminado sigue elegido (${elegido})`)
  await avanceDe(pagina, 1).fill('26')
  const r = await subir(pagina, 'Subir el reporte corregido')
  comprobar(Boolean(r.id), `la corrección del subcontrato terminado sube${r.error ? `: ${r.error}` : ''}`)
  if (r.id) {
    const [f] = await consulta(
      `select (select anulado_en is not null from reportes_diarios where id = $1) as anulado,
              (select a.subcontrato_id::text from reporte_diario_trabajos t join codigo_actividades a on a.id = t.actividad_id
                where t.reporte_id = $2) as subcontrato,
              (select avance from reporte_diario_trabajos where reporte_id = $2) as avance`,
      [idSubcontrato, r.id],
    )
    comprobar(
      f.anulado && f.subcontrato === sc.id && f.avance === 26,
      `en la base, el observado queda anulado y la corrección va sobre el mismo subcontrato en 26 (${JSON.stringify(f)})`,
    )
  }
  comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ------------------------------------------------------------------ 7. Logística no entra
{
  const { pagina, contexto } = await entrar(CUENTAS.logistica)
  await ir(pagina, `${BASE}/reportes-diarios/nuevo`)
  comprobar((await pagina.locator('#rd-codigo').count()) === 0, `Logística no abre el formulario (${new URL(pagina.url()).pathname})`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas.`)
process.exit(fallas.length === 0 ? 0 : 1)
