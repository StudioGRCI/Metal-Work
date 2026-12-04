/**
 * Clic real: Recursos Humanos reparte las etapas por área de cada código
 * interno (migración 20261201300000), con la cuenta de cada puesto (nunca
 * ADMIN):
 *
 *   1. RR. HH. abre un código sin etapas y ve «Repartir el trabajo entre las
 *      áreas»; da tres etapas (Maestranza, Producción y Acabados) con su fecha.
 *   2. Mueve la fecha comprometida de Habilitado con «Cambiar»: sin motivo no
 *      se guarda; con motivo, la etapa dice de cuál a cuál se movió, guarda el
 *      historial y al supervisor le llega el aviso con el motivo.
 *   3. Sube una etapa con la flecha y quita otra con su confirmación.
 *   4. En el teléfono (390) la pantalla no se sale de costado.
 *   5. Gerencia consulta: sin formulario ni botones.
 *   6. Diseño solo consulta las etapas: ni las arma ni las marca, y no se le reparte una.
 *   7. El supervisor de Maestranza ve su etapa en Planos y etapas, le agrega
 *      una actividad de su cronograma (migración 20261204200000), y ya no tiene
 *      «Agregar una etapa».
 *
 * Trabaja sobre VSC_SR_O4_11_26/45 de la demostración (una OT sin etapas): al
 * empezar quita lo que dejó la vuelta anterior, para volver a correrlo.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * CAPTURAS.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const BASE_DE_DATOS = process.env.BANCO_BASE ?? 'mw_demo'
const CODIGO = 'VSC_SR_O4_11_26/45'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

function sql(texto) {
  return execFileSync(
    'psql',
    ['-h', process.env.PGHOST ?? '/tmp', '-p', process.env.PGPORT ?? '5433', '-U', process.env.PGUSER ?? 'postgres', '-d', BASE_DE_DATOS, '-AtqX', '-v', 'ON_ERROR_STOP=1', '-c', texto],
    { encoding: 'utf8' },
  ).trim()
}

// Lo que dejó la vuelta anterior se quita (no se borra: una etapa no se borra).
sql(`
update public.codigo_etapas set quitada_en = now(), quitada_por = (select id from public.usuarios where correo = 'rrhh.local@metalwork.test')
 where codigo_interno = '${CODIGO}' and quitada_en is null and padre_id is not null;
update public.codigo_etapas set quitada_en = now(), quitada_por = (select id from public.usuarios where correo = 'rrhh.local@metalwork.test')
 where codigo_interno = '${CODIGO}' and quitada_en is null;`)
const fechas = JSON.parse(
  sql(`select json_build_object('hoy', current_date, 'mas5', current_date + 5, 'mas7', current_date + 7, 'mas12', current_date + 12,
    'mas16', current_date + 16, 'hoyTexto', to_char(current_date, 'DD/MM/YYYY'), 'mas5Texto', to_char(current_date + 5, 'DD/MM/YYYY'),
    'mas7Texto', to_char(current_date + 7, 'DD/MM/YYYY'))`),
)
const desde = sql(`select now()`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, ancho = 1440, alto = 900) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

const etapa = (pagina, nombre) => pagina.locator(`[data-etapa="${nombre}"]`)
const desborda = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const DETALLE = `${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: CODIGO })}`

async function agregar(pagina, nombre, area, inicio, fin) {
  const form = pagina.locator('[data-formulario-etapa="agregar"]')
  await form.getByLabel('Etapa').fill(nombre)
  await form.getByLabel('Área que la hace').selectOption({ label: area })
  await form.getByLabel('Empieza').fill(inicio)
  await form.getByLabel('Fecha comprometida').fill(fin)
  await form.getByRole('button', { name: 'Agregar etapa' }).click()
  await etapa(pagina, nombre).first().waitFor({ timeout: 30000 })
}

// ------------------------------------------------------------------ 1 a 3. Recursos Humanos
{
  const { pagina, contexto, errores } = await entrar('rrhh.local@metalwork.test')
  await pagina.goto(DETALLE, { waitUntil: 'networkidle' })
  const seccion = pagina.locator('details#repartir')
  comprobar(
    (await seccion.locator('summary').innerText()).includes('Repartir el trabajo entre las áreas') && (await seccion.getAttribute('open')) !== null,
    'sin etapas, RR. HH. ve «Repartir el trabajo entre las áreas», abierta',
  )
  const opciones = await pagina.locator('[data-formulario-etapa="agregar"] select option').allInnerTexts()
  comprobar(
    opciones.includes('Maestranza') && opciones.includes('Acabados') && !opciones.includes('Calidad') && !opciones.includes('Diseño'),
    `ofrece las áreas con supervisor que marque, sin Diseño ni Calidad (${opciones.join(', ')})`,
  )
  await pagina.screenshot({ path: `${CAPTURAS}/rrhh-repartir-vacio-1440.png`, fullPage: true })

  await agregar(pagina, 'Habilitado', 'Maestranza', fechas.hoy, fechas.mas5)
  comprobar(/Etapa agregada/.test(await pagina.locator('[data-lo-que-paso]').innerText()), 'dice que la etapa quedó')
  comprobar(
    (await seccion.locator('summary').innerText()).includes('Agregar otra etapa') && (await seccion.getAttribute('open')) !== null,
    'con una etapa pasa a «Agregar otra etapa» y sigue abierta para la siguiente',
  )
  await agregar(pagina, 'Ensamblaje', 'Producción', fechas.mas5, fechas.mas12)
  await agregar(pagina, 'Arenado y pintura', 'Acabados', fechas.mas12, fechas.mas16)
  await agregar(pagina, 'Etapa de sobra', 'Producción', fechas.hoy, fechas.mas5)
  comprobar((await pagina.locator('[data-etapa]').count()) === 4, 'las cuatro etapas están en la lista')

  // Mover la fecha comprometida de Habilitado.
  await etapa(pagina, 'Habilitado').getByRole('button', { name: /Corregir o mover la fecha/ }).click()
  const ventana = pagina.getByRole('dialog')
  await ventana.getByLabel('Fecha comprometida').fill(fechas.mas7)
  // Sin motivo, la base no la mueve y el cursor va al campo del motivo con su porqué.
  await ventana.getByRole('button', { name: 'Guardar' }).click()
  const motivo = ventana.getByRole('textbox', { name: 'Motivo del cambio' })
  await pagina.waitForFunction(() => document.activeElement?.getAttribute('name') === 'motivo', null, { timeout: 30000 }).catch(() => {})
  comprobar(
    (await motivo.getAttribute('aria-invalid')) === 'true' && (await motivo.evaluate((el) => el === document.activeElement)),
    'sin motivo no se mueve: el campo lo pide y tiene el cursor',
  )
  await motivo.fill('Falta la plancha de 6 mm')
  await ventana.getByRole('button', { name: 'Guardar' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  const movida = etapa(pagina, 'Habilitado').locator('[data-fecha-movida]')
  await movida.waitFor({ timeout: 30000 }).catch(() => {})
  const textoMovida = (await movida.count()) ? (await movida.innerText()).replace(/\s+/g, ' ') : ''
  comprobar(textoMovida.includes(fechas.mas5Texto) && textoMovida.includes(fechas.mas7Texto), `la etapa dice de cuál a cuál se movió («${textoMovida}»)`)
  const historial = pagina.locator('[data-historial-fechas="Habilitado"]')
  await historial.locator('summary').click()
  const textoHistorial = (await historial.innerText()).replace(/\s+/g, ' ')
  comprobar(/1 cambio/.test(textoHistorial) && textoHistorial.includes('Falta la plancha de 6 mm') && textoHistorial.includes(fechas.mas7Texto),
    `el historial dice el cambio con su motivo («${textoHistorial.slice(0, 160)}»)`)

  // Subir Arenado y pintura sobre Ensamblaje.
  await pagina.getByRole('button', { name: 'Subir Arenado y pintura' }).click()
  await pagina.waitForFunction(() => [...document.querySelectorAll('[data-etapa]')].map((e) => e.getAttribute('data-etapa')).indexOf('Arenado y pintura') === 1, null, { timeout: 30000 }).catch(() => {})
  const orden = await pagina.locator('[data-etapa]').evaluateAll((els) => els.map((e) => e.getAttribute('data-etapa')))
  comprobar(orden[1] === 'Arenado y pintura', `la flecha la sube (${orden.join(' > ')})`)

  // Quitar la que sobra.
  await pagina.getByRole('button', { name: 'Quitar la etapa Etapa de sobra' }).click()
  await pagina.getByRole('dialog').getByRole('button', { name: 'Sí, quitar' }).click()
  await etapa(pagina, 'Etapa de sobra').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  comprobar((await etapa(pagina, 'Etapa de sobra').count()) === 0, 'quita la etapa que sobra')
  comprobar(
    /quitada/.test(await pagina.locator('[data-lo-que-paso]').innerText()) &&
      (await pagina.locator('[data-lo-que-paso]').evaluate((el) => el === document.activeElement)),
    'dice que la quitó y el cursor queda en ese aviso',
  )

  comprobar(errores.length === 0, `sin errores en la consola (${errores.join(' | ')})`)
  await pagina.locator('[data-etapa="Habilitado"]').scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: `${CAPTURAS}/rrhh-etapas-1440.png`, fullPage: true })
  // La ventana de «Cambiar», para la captura.
  await etapa(pagina, 'Ensamblaje').getByRole('button', { name: /Corregir o mover la fecha/ }).click()
  await pagina.getByRole('dialog').waitFor()
  await pagina.screenshot({ path: `${CAPTURAS}/rrhh-cambiar-1440.png` })
  await contexto.close()
}

// La base: lo que quedó y los avisos al área.
{
  const r = JSON.parse(
    sql(`select json_build_object(
      'etapas', (select string_agg(e.nombre || '>' || a.codigo, ', ' order by e.orden) from public.codigo_etapas e join public.areas a on a.id = e.area_id
                  where e.codigo_interno = '${CODIGO}' and e.quitada_en is null),
      'primera', (select fin_plan_inicial from public.codigo_etapas where codigo_interno = '${CODIGO}' and nombre = 'Habilitado' and quitada_en is null),
      'fin', (select fin_plan from public.codigo_etapas where codigo_interno = '${CODIGO}' and nombre = 'Habilitado' and quitada_en is null),
      'nueva', (select count(*) from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
                 where u.correo = 'sup.mtz.local@metalwork.test' and n.titulo like 'Etapa nueva para tu área: Habilitado%' and n.creado_en >= '${desde}'),
      'cambio', (select count(*) from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
                 where u.correo = 'sup.mtz.local@metalwork.test' and n.titulo like 'Cambió la fecha de Habilitado%'
                   and n.cuerpo like '%Motivo: Falta la plancha de 6 mm%' and n.creado_en >= '${desde}'),
      'historial', (select count(*) from public.codigo_etapa_cambios_de_fecha c join public.codigo_etapas e on e.id = c.etapa_id
                     where e.codigo_interno = '${CODIGO}' and e.nombre = 'Habilitado' and c.motivo = 'Falta la plancha de 6 mm' and c.cambiado_en >= '${desde}'),
      'quitada', (select count(*) from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
                   where u.correo = 'sup.prd.local@metalwork.test' and n.creado_en >= '${desde}'
                     and (n.titulo like 'Etapa nueva para tu área: Etapa de sobra%' or n.titulo like 'Etapa quitada: Etapa de sobra%')))`),
  )
  comprobar(r.etapas === 'Habilitado>MTZ, Arenado y pintura>ACB, Ensamblaje>PRD', `en la base quedan las tres, en su orden (${r.etapas})`)
  comprobar(r.primera === fechas.mas5 && r.fin === fechas.mas7, `la base guarda la primera fecha (${r.primera}) y la nueva (${r.fin})`)
  comprobar(r.nueva === 1 && r.cambio === 1, `a Maestranza le llegó la etapa nueva (${r.nueva}) y el cambio de fecha con su motivo (${r.cambio})`)
  comprobar(r.historial === 1, `el historial guarda el cambio con su motivo (${r.historial})`)
  comprobar(r.quitada === 2, `a Producción le llegó la etapa de sobra y que se quitó (${r.quitada} de 2)`)
}

// ------------------------------------------------------------------ 4. Recursos Humanos, teléfono
{
  const { pagina, contexto } = await entrar('rrhh.local@metalwork.test', 390, 844)
  await pagina.goto(DETALLE, { waitUntil: 'networkidle' })
  comprobar((await desborda(pagina)) <= 0, 'en el teléfono no se sale de costado')
  comprobar((await pagina.locator('details#repartir').getAttribute('open')) === null, 'con etapas, «Agregar otra etapa» sale cerrada y la lista queda arriba')
  await pagina.screenshot({ path: `${CAPTURAS}/rrhh-etapas-390.png`, fullPage: true })
  await contexto.close()
}

// ------------------------------------------------------------------ 5. Gerencia consulta
{
  const { pagina, contexto } = await entrar('gerencia.local@metalwork.test')
  await pagina.goto(DETALLE, { waitUntil: 'networkidle' })
  comprobar((await etapa(pagina, 'Habilitado').count()) === 1, 'Gerencia ve las etapas')
  comprobar((await pagina.locator('#repartir').count()) === 0 && (await pagina.getByRole('button', { name: /Corregir o mover la fecha/ }).count()) === 0,
    'Gerencia no tiene el formulario ni «Cambiar»')
  await contexto.close()
}

// ------------------------------------------------------------------ 6. Diseño consulta
{
  const { pagina, contexto, errores } = await entrar('diseno.local@metalwork.test')
  await pagina.goto(`${BASE}/diseno/codigo?${new URLSearchParams({ codigo: CODIGO, vista: 'etapas' })}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-etapa]').count()) >= 3, 'Diseño ve las etapas que repartió RR. HH.')
  comprobar((await pagina.getByRole('button', { name: /Cargar Habilitado y Ensamblaje|Agregar etapa|Editar o agregar etapa/ }).count()) === 0,
    'Diseño ya no tiene botones para armar etapas')
  comprobar((await pagina.getByRole('button', { name: /Marcar/ }).count()) === 0, 'ni marca ninguna: solo consulta')
  comprobar(errores.length === 0, `sin errores en la consola (${errores.join(' | ')})`)
  await pagina.screenshot({ path: `${CAPTURAS}/diseno-etapas-1440.png`, fullPage: true })
  await contexto.close()
  const tel = await entrar('diseno.local@metalwork.test', 390, 844)
  await tel.pagina.goto(`${BASE}/diseno/codigo?${new URLSearchParams({ codigo: CODIGO, vista: 'etapas' })}`, { waitUntil: 'networkidle' })
  comprobar((await desborda(tel.pagina)) <= 0, 'Diseño en el teléfono no se sale de costado')
  await tel.pagina.screenshot({ path: `${CAPTURAS}/diseno-etapas-390.png`, fullPage: true })
  await tel.contexto.close()
}

// ------------------------------------------------------------------ 7. El supervisor de Maestranza
{
  const { pagina, contexto, errores } = await entrar('sup.mtz.local@metalwork.test')
  await pagina.goto(`${BASE}/planos?${new URLSearchParams({ q: CODIGO })}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.getByText('Agregar una etapa de', { exact: false }).count()) === 0, 'Planos y etapas ya no tiene «Agregar una etapa»')
  const hab = pagina.locator('[data-etapa="Habilitado"]').first()
  comprobar((await hab.count()) === 1, 'el supervisor ve la etapa de su área')
  if (await hab.count()) {
    await hab.getByRole('button', { name: 'Actividad' }).click()
    const ventana = pagina.getByRole('dialog')
    await ventana.getByLabel('Actividad').fill('Corte de planchas')
    // La actividad nace dentro del plazo: empieza el día que empieza la etapa y termina ese mismo día.
    const empieza = (await ventana.getByLabel('Empieza').inputValue()) || fechas.hoy
    await ventana.getByLabel('Empieza').fill(empieza)
    await ventana.getByLabel('Termina').fill(empieza)
    await ventana.getByRole('button', { name: /Agregar|Guardar/ }).click()
    await ventana.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {})
    await pagina.locator('[data-etapa="Corte de planchas"]').first().waitFor({ timeout: 30000 }).catch(() => {})
    comprobar((await pagina.locator('[data-etapa="Corte de planchas"]').count()) >= 1, 'agrega una actividad a su cronograma, debajo de la etapa')
  }
  comprobar(errores.length === 0, `sin errores en la consola (${errores.join(' | ')})`)
  await pagina.screenshot({ path: `${CAPTURAS}/supervisor-planos-1440.png`, fullPage: true })
  await contexto.close()
}

await navegador.close()
if (fallas.length) {
  console.error(`\n${fallas.length} falla(s).`)
  process.exit(1)
}
console.log('\nTodo pasa.')
