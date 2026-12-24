/**
 * Un toque de más no decide la fila siguiente (supervisión del 23/12/2026, punto
 * 10), en las otras listas que se deciden de un toque. En Aprobación de compras lo
 * mira `probar-toque-de-mas.mjs`; aquí, con la cuenta de cada puesto:
 *
 *   extras      «Pagar» y «Reservar» de Horas extras, en sus dos tarjetas (RR. HH.)
 *   metrado     «Autorizar» y «No autorizar» de Insumos por autorizar (Requerimientos)
 *   ingresos    «Validar ingreso» del Kardex, lo que dejó el conductor (Almacén)
 *   materiales  «Confirmar tal cual», «Corregir» y «Ya está en el catálogo» (Almacén)
 *
 * En cada una, con el dedo de verdad (toques por coordenadas):
 *
 *   1. Dos toques en el MISMO punto, el segundo a 0,6 s, a 1,2 s y apenas la pantalla
 *      se pone al día: en la base queda decidida una sola.
 *   2. La decidida se queda en su sitio, dice cómo quedó y toma el cursor; las demás
 *      no se mueven ni un píxel, y sus botones sirven.
 *   3. La que vuelve a esperar vuelve con sus botones, y la que decidió otra persona se
 *      queda en su sitio y lo dice. Si vuelve una de más arriba entre los dos toques, la que
 *      se tocó no se corre, tampoco si en la otra lista de la pantalla se tocó algo antes.
 *      Lo que cambió antes de decidirse no se da por bueno.
 *   4. La última: lo que quedó y, debajo, el vacío. Al volver a entrar ya no está.
 *
 * Solo en el banco. Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE
 * (mw_demo), BANCO_CHROMIUM, CAPTURAS, ANCHO (360, 390 o 1440), SOLO (una de las de arriba).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHO = Number(process.env.ANCHO ?? 390)
const TELEFONO = ANCHO <= 480
const SOLO = process.env.SOLO
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const SUFIJO = Date.now().toString(36).toUpperCase().slice(-5)

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]

const fallas = []
const errores = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const correoDe = (puesto) => `${puesto}.local@metalwork.test`
const idDe = async (puesto) => (await uno('select id from public.usuarios where correo = $1', [correoDe(puesto)]))?.id

/** Lo que hace un puesto por la API, con su sesión y el rol `authenticated`, y queda hecho. */
async function comoPuesto(puesto, sql, valores) {
  const id = await idDe(puesto)
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
    )
    await base.query('set local role authenticated')
    const { rows } = await base.query(sql, valores)
    await base.query('commit')
    return rows
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------ navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(puesto) {
  const contexto = await navegador.newContext({
    viewport: { width: ANCHO, height: TELEFONO ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: TELEFONO,
    isMobile: TELEFONO,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correoDe(puesto))
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  return { pagina, contexto }
}
async function abrir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
async function hasta(leer, listo, ms = 15000) {
  const limite = Date.now() + ms
  for (;;) {
    const v = await leer()
    if (listo(v) || Date.now() > limite) return v
    await esperar(100)
  }
}
/** Pasar a otra aplicación y volver a los `ms`: la pantalla se pone al día sola. */
const alVolver = (pagina, ms = 60000) =>
  pagina.evaluate((rato) => {
    const poner = (v) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    poner('hidden')
    const deVerdad = Date.now
    Date.now = () => deVerdad() + rato
    poner('visible')
  }, ms)
/** El centro de un botón, para tocar ese punto y no el elemento. */
async function puntoDe(boton) {
  const c = await boton.boundingBox()
  if (!c) throw new Error('El botón no está a la vista')
  return { x: c.x + c.width / 2, y: c.y + c.height / 2 }
}
const tocar = (pagina, p) => (TELEFONO ? pagina.touchscreen.tap(p.x, p.y) : pagina.mouse.click(p.x, p.y))
/** Dónde empieza cada fila y cuánto mide, sin redondear. */
const sitios = (filas) => filas.evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().top + window.scrollY, el.getBoundingClientRect().height]))
const seMovio = (antes, despues) => Math.max(0, ...antes.map(([y, h], i) => Math.max(Math.abs(y - (despues[i]?.[0] ?? 0)), Math.abs(h - (despues[i]?.[1] ?? 0)))))
/** Dos toques en el mismo punto: el segundo a los `cuando` ms, o al cumplirse `cuando()`. Dice cuánto se movieron las filas. */
async function dosToques(pagina, filas, boton, cuando) {
  await boton.scrollIntoViewIfNeeded()
  const antes = await sitios(filas)
  const punto = await puntoDe(boton)
  await tocar(pagina, punto)
  await (typeof cuando === 'number' ? esperar(cuando) : cuando())
  await tocar(pagina, punto)
  await esperar(1500)
  return seMovio(antes, await sitios(filas))
}
/**
 * Un toque en `alPie` y uno en `boton`, y antes del segundo `vuelve()` trae una fila arriba: sujetar la primera corre el
 * botón. Lo que quede en ese punto no se decide. Dice cuánto se corrió el botón.
 */
async function unToqueEnCadaUna(pagina, boton, vuelve, alPie) {
  await alPie.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  const punto = await puntoDe(boton)
  await tocar(pagina, await puntoDe(alPie))
  await vuelve()
  await tocar(pagina, punto)
  const corrido = (await puntoDe(boton)).y - punto.y
  await esperar(1500)
  return corrido
}
/**
 * Los dos toques, y entre ellos `vuelve()` cambia la lista (una de más arriba vuelve a esperar, entra otra). Dice cuánto
 * se corrió la tocada en la pantalla. `alPie`: una fila de la lista de abajo que se tocó antes y sigue a la vista.
 */
async function dosToquesMientrasVuelve(pagina, fila, boton, vuelve, alPie) {
  if (alPie) {
    await alPie.scrollIntoViewIfNeeded()
    await tocar(pagina, await puntoDe(alPie))
    await alPie.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  } else await boton.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const arriba = () => fila.evaluate((el) => el.getBoundingClientRect().top)
  const antes = await arriba()
  const punto = await puntoDe(boton)
  await tocar(pagina, punto)
  await vuelve()
  await tocar(pagina, punto)
  await esperar(1500)
  return Math.abs((await arriba()) - antes)
}
const seLee = (cuando) => (typeof cuando === 'number' ? `el segundo a los ${cuando} ms` : 'el segundo al ponerse al día')
/** La fila recién llegada, corrida o devuelta no toma toques por un segundo: quien la lee antes de tocarla tarda más. */
const leerla = () => esperar(1100)
const conCursor = (pagina, texto) => pagina.evaluate((t) => document.activeElement?.getAttribute('role') === 'status' && document.activeElement.textContent.includes(t), texto)
const foto = (pagina, nombre) => pagina.screenshot({ path: `${CAPTURAS}/toque-${nombre}-${ANCHO}.png` })

const corre = (seccion) => !SOLO || SOLO === seccion

// ================================================ Horas extras
if (corre('extras')) {
  console.log('\n— Horas extras')
  const rrhh = await idDe('rrhh')
  const gerencia = await idDe('gerencia')
  // Un día viejo y propio de esta corrida: van juntas y arriba (la más vieja primero).
  const { dia } = await uno(
    `select to_char(d, 'YYYY-MM-DD') dia from (select (current_date - 400 - i)::date d from generate_series(0, 300) i) x
      where not exists (select 1 from public.reportes_diarios r where r.fecha = x.d) order by d limit 1`,
  )
  async function reporte(gente, horas) {
    await base.query('begin')
    await base.query('set local session_replication_role = replica')
    const { id } = await uno(
      `insert into public.reportes_diarios (fecha, codigo_interno, asunto, descripcion, registrado_por, visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
       values ($1, 'PLANTA', $2, 'Horas extras de la prueba del toque de más', $3, $4, now(), $3, now()) returning id`,
      [dia, `Prueba del toque ${SUFIJO}`, rrhh, gerencia],
    )
    for (const p of gente)
      await base.query(`insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, cargo, fecha, horas) values ($1, $2, $3, 'Soldador', $4, $5)`, [
        id,
        p.id,
        p.nombre,
        dia,
        horas,
      ])
    await base.query('commit')
  }
  /** Al final: sin sus reportes, la que quedó sin decidir no espera para siempre en el banco. */
  async function retirarSusReportes() {
    await base.query('begin')
    await base.query('set local session_replication_role = replica')
    await base.query(`update public.reportes_diarios set anulado_en = now(), anulado_por = $2, motivo_anulacion = 'Prueba del banco terminada.' where asunto = $1`, [
      `Prueba del toque ${SUFIJO}`,
      rrhh,
    ])
    await base.query('commit')
  }
  // Nombres de largo distinto: si las columnas dependieran de lo escrito, se verían correr.
  const NOMBRES = ['Alba', 'Benito Maximiliano', 'Celia', 'Dionisio Bartolomé', 'Elsa', 'Fermín', 'Genoveva del Carmen', 'Hugo', 'Irma', 'Jacinto Bernabé', 'Karina', 'Lucía']
  const RECIBO = ['Iris', 'Joaquín Sebastián']
  const TARDE = 'Óscar'
  const gente = []
  for (const [i, n] of [...NOMBRES, ...RECIBO, TARDE].entries()) {
    const nombre = `${n} Toque ${SUFIJO}`
    const { id } = await uno(
      `insert into public.trabajadores (nombres, apellidos, dni, cargo, area_id, creado_por)
       values ($1, $2, $3, 'Soldador', (select id from public.areas where codigo = 'MTZ'), $4) returning id`,
      [`${n} Toque`, SUFIJO, `7${String(i).padStart(2, '0')}${String(Date.now()).slice(-5)}`, rrhh],
    )
    await consulta('insert into public.trabajador_remuneraciones (trabajador_id, remuneracion_mensual, actualizado_por) values ($1, 2400, $2)', [id, rrhh])
    gente.push({ id, nombre, enLoDecidido: `${SUFIJO}, ${n} Toque` })
  }
  const planilla = gente.slice(0, NOMBRES.length)
  const conRecibo = gente.slice(NOMBRES.length, -1)
  const tarde = gente.at(-1)
  const { rucs } = await uno(
    `select array_agg(n) rucs from (select '10' || lpad((70000000 + i)::text, 8, '0') || d as n from generate_series(0, 900) i, generate_series(0, 9) d) x
      where public.ruc_es_valido(n) and not exists (select 1 from public.trabajador_rxh f where f.ruc = x.n)`,
  )
  for (const [i, p] of conRecibo.entries())
    await comoPuesto('rrhh', `select public.rrhh_guardar_rxh_trabajador($1, $2, 1200, 'QUINCENAL', false, true)`, [p.id, rucs[i]])
  await reporte(gente.slice(0, -1), 10)

  const { pagina, contexto } = await entrar('rrhh')
  await abrir(pagina, '/rrhh/horas-extras')
  const fila = (p) => pagina.locator('tr[data-extras]', { hasText: p.nombre })
  const boton = (p, cual) => fila(p).locator(`[data-decidir="${cual}"]`)
  const dice = async (p) => limpio(await fila(p).locator('[data-decidida]').textContent({ timeout: 500 }).catch(() => ''))
  const vigentes = (p) =>
    consulta('select decision, horas::float from public.horas_extras_decisiones where trabajador_id = $1 and anulado_en is null order by creado_en', [p.id])
  const cuentan = async () => limpio(await pagina.locator('[data-por-decidir]').textContent()).match(/en (\d+) jornadas?/)?.[1] ?? '0'
  const todas = pagina.locator('tr[data-extras]')
  const [a, b, c, d, e, f, g, h, k, l, m, n] = planilla
  const anular = async (p) =>
    comoPuesto('rrhh', `select public.rrhh_anular_decision_horas_extras($1, 'Se anuló desde otro equipo.')`, [
      (await uno('select id from public.horas_extras_decisiones where trabajador_id = $1 and anulado_en is null order by creado_en desc limit 1', [p.id])).id,
    ])
  comprobar((await todas.evaluateAll((els) => els.map((el) => el.dataset.extras.split(' ')[0]))).slice(0, NOMBRES.length).join() === NOMBRES.map((n) => n.split(' ')[0]).join(), 'van todas juntas y arriba')

  // 1 y 2. Dos toques en el mismo punto
  for (const [quien, siguiente, cual, segundo] of [
    [a, b, 'PAGAR', 600],
    [b, c, 'RESERVAR', 1200],
    [c, d, 'PAGAR', null],
  ]) {
    await boton(quien, cual).scrollIntoViewIfNeeded()
    const antes = await sitios(todas)
    const cuenta = Number(await cuentan())
    const punto = await puntoDe(boton(quien, cual))
    await tocar(pagina, punto)
    if (segundo) await esperar(segundo)
    else await hasta(cuentan, (n) => Number(n) === cuenta - 1)
    await tocar(pagina, punto)
    const texto = await hasta(() => dice(quien), Boolean)
    const ahora = await hasta(cuentan, (n) => Number(n) === cuenta - 1)
    await esperar(1500)
    const suyas = await vigentes(quien)
    const suelta = await vigentes(siguiente)
    const movido = seMovio(antes, await sitios(todas))
    comprobar(
      suyas.length === 1 && suyas[0].decision === cual && suelta.length === 0,
      `dos toques en «${cual}» (${segundo ? `a los ${segundo} ms` : 'al ponerse al día'}): decide solo a ${quien.nombre.split(' ')[0]} (${suyas.map((x) => x.decision)}; la siguiente, ${suelta.length})`,
    )
    comprobar(texto.startsWith(cual === 'PAGAR' ? 'Se pagan' : 'Reservadas'), `su fila sigue ahí y dice «${texto}»`)
    comprobar(movido < 0.5, `ninguna fila se movió ni cambió de alto (${movido.toFixed(2)} px)`)
    comprobar(await conCursor(pagina, texto), 'el cursor quedó en lo que dice')
    comprobar(Number(ahora) === cuenta - 1, `la cabecera cuenta solo las que esperan (${cuenta} → ${ahora})`)
  }
  comprobar(limpio(await pagina.locator('[data-saldo]', { hasText: b.nombre }).textContent()).includes('2 h'), 'lo reservado ya está en su saldo, sin volver a cargar')
  await foto(pagina, 'extras')

  // 3. Anulada en «Lo decidido», vuelve con sus botones; y con más horas validadas, también
  const lineaDecidida = pagina.locator('li', { hasText: a.enLoDecidido })
  await lineaDecidida.locator('[data-anular-extras]').click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.locator('textarea[name="motivo"]').fill('Se tocó «Pagar» y era «Reservar».')
  await ventana.locator('button[type="submit"]').click()
  await ventana.waitFor({ state: 'detached', timeout: 15000 })
  await boton(a, 'RESERVAR').waitFor({ timeout: 15000 })
  comprobar((await fila(a).locator('[data-vuelven-a-esperar]').count()) === 1, `anulada, vuelve con sus botones y lo dice (${limpio(await fila(a).textContent())})`)
  await reporte([b], 3)
  await alVolver(pagina)
  await boton(b, 'PAGAR').waitFor({ timeout: 15000 })
  comprobar(limpio(await fila(b).textContent()).includes('trabajó 13 h') && limpio(await fila(b).textContent()).includes('3 h al 35 %'), `con otras 3 h validadas vuelve a esperar por esas (${limpio(await fila(b).textContent())})`)
  await foto(pagina, 'extras-vuelven')
  await leerla()
  await boton(a, 'RESERVAR').click()
  await hasta(() => dice(a), Boolean)
  await boton(b, 'PAGAR').click()
  await hasta(() => dice(b), Boolean)
  await esperar(1000)
  comprobar((await vigentes(a)).map((x) => x.decision).join() === 'RESERVAR', 'y se decide otra vez: queda «Reservar»')
  comprobar((await vigentes(b)).map((x) => `${x.decision} ${x.horas}`).join() === 'RESERVAR 2,PAGAR 3', 'y las 3 h nuevas se pagan, sin tocar las 2 h reservadas')

  // 3b. Otra persona decide la de arriba mientras se toca la siguiente
  await boton(e, 'PAGAR').scrollIntoViewIfNeeded()
  const antes = await sitios(todas)
  await comoPuesto('rrhh', `select public.rrhh_decidir_horas_extras(gen_random_uuid(), $1, $2, 'RESERVAR')`, [d.id, dia])
  const punto = await puntoDe(boton(e, 'PAGAR'))
  await tocar(pagina, punto)
  await hasta(() => dice(d), Boolean)
  await tocar(pagina, punto)
  await esperar(1500)
  comprobar((await dice(d)) === 'Ya decididas: reservadas.', `la que decidió otra persona se queda y lo dice («${await dice(d)}»)`)
  comprobar((await vigentes(e)).length === 1 && (await vigentes(f)).length === 0, 'y los dos toques deciden solo la que se tocó')
  comprobar(seMovio(antes, await sitios(todas)) < 0.5, 'sin que se mueva ninguna fila')
  comprobar(await conCursor(pagina, await dice(e)), 'el cursor está en la que se tocó, no en la de la otra persona')

  // 3c. Cambió antes de tocarla: no se da por buena la cifra que se ve
  await reporte([f], 3)
  await boton(f, 'PAGAR').click()
  const cambio = await hasta(() => dice(f), (t) => t.startsWith('Cambiaron'))
  comprobar(cambio === 'Cambiaron mientras las mirabas: mira cómo quedaron en «Lo decidido».', `si cambiaron sin que la pantalla lo supiera, lo dice («${cambio}»)`)

  // 3d. Con el teclado: dos Enter deciden una y Tab llega a la siguiente
  await boton(g, 'RESERVAR').focus()
  await pagina.keyboard.press('Enter')
  await hasta(() => dice(g), Boolean)
  await pagina.keyboard.press('Enter')
  await esperar(1000)
  await pagina.keyboard.press('Tab')
  const enCual = await pagina.evaluate(() => [document.activeElement?.closest('[data-extras]')?.dataset.extras, document.activeElement?.dataset.decidir])
  comprobar((await vigentes(g)).length === 1 && (await vigentes(h)).length === 0 && enCual[0] === h.nombre && enCual[1] === 'PAGAR', `con el teclado, dos Enter deciden una y Tab llega a la siguiente (${enCual})`)

  // 3e. Una de más arriba vuelve a esperar entre los dos toques: crece, y la tocada no se corre
  for (const [quien, arriba, porQue, vuelve] of [
    [k, g, 'anulada en otro equipo', () => anular(g)],
    [l, a, 'con otras 3 h validadas', () => reporte([a], 3)],
  ]) {
    const corrida = await dosToquesMientrasVuelve(pagina, fila(quien), boton(quien, 'PAGAR'), async () => {
      await vuelve()
      await alVolver(pagina)
      await fila(arriba).locator('[data-vuelven-a-esperar]').waitFor({ timeout: 15000 })
    })
    const deArriba = (await vigentes(arriba)).length
    comprobar((await vigentes(quien)).length === 1 && deArriba === (arriba === a ? 1 : 0) && (await vigentes(m)).length === 0, `vuelve a esperar ${arriba.nombre.split(' ')[0]}, ${porQue}: los dos toques deciden solo a ${quien.nombre.split(' ')[0]}`)
    comprobar(corrida < 1, `y su fila sigue debajo del dedo (${corrida.toFixed(2)} px)`)
  }

  // 3f. «Pagar» entró sin que llegara la respuesta y se tocó «Reservar»; al anularla, vuelven los botones
  const deAntes = errores.length
  const cortar = async (ruta) => {
    if (ruta.request().method() !== 'POST') return ruta.continue()
    await ruta.fetch()
    await ruta.abort()
  }
  const altoDeM = (await fila(m).boundingBox()).height
  await pagina.route('**/rrhh/horas-extras', cortar)
  await boton(m, 'PAGAR').click()
  await fila(m).locator('[role="alert"]').waitFor({ timeout: 15000 })
  const crecio = (await fila(m).boundingBox()).height - altoDeM
  comprobar(crecio < 60 && limpio(await fila(m).locator('[role="alert"]').textContent()) === 'No llegó la respuesta. Toca otra vez.', `sin respuesta, lo dice en corto: las de abajo bajan ${crecio.toFixed(2)} px`)
  await pagina.unroute('**/rrhh/horas-extras', cortar)
  await boton(m, 'RESERVAR').click()
  await fila(m).getByText('la primera vez').waitFor({ timeout: 15000 })
  comprobar((await boton(m, 'PAGAR').count()) === 0 && (await vigentes(m)).map((x) => x.decision).join() === 'PAGAR', `con otro botón, dice que ya había quedado (${limpio(await fila(m).textContent())})`)
  await anular(m)
  await alVolver(pagina)
  await boton(m, 'PAGAR').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await boton(m, 'PAGAR').count()) === 1 && !/la primera vez/.test(await fila(m).textContent()), `anulada, vuelven sus botones y se va lo de antes (${limpio(await fila(m).textContent())})`)
  errores.splice(deAntes)

  // 3g. Decidida aquí, anulada en otro equipo y su reporte retirado: no sigue diciendo «Se pagan»
  await leerla()
  await boton(n, 'PAGAR').click()
  await hasta(() => dice(n), Boolean)
  await anular(n)
  await base.query(`begin; set local session_replication_role = replica; update public.reporte_diario_personal set horas = 8 where trabajador_id = '${n.id}'; commit`)
  await alVolver(pagina)
  const retirada = await hasta(() => dice(n), (t) => t.startsWith('Ya no'))
  comprobar(retirada === 'Ya no esperan decisión aquí.' && !/Pagarlas/.test(await fila(n).textContent()), `anulada y sin horas, lo dice («${retirada}»)`)

  // 3h. Con las dos tarjetas a la vista: la que se tocó antes en la de abajo no corre a la que se decide en la de arriba
  const [i, j] = conRecibo
  const conDosTarjetas = await dosToquesMientrasVuelve(
    pagina,
    fila(m),
    boton(m, 'RESERVAR'),
    async () => {
      await reporte([tarde], 10)
      await alVolver(pagina)
      await boton(tarde, 'RESERVAR').waitFor({ timeout: 15000 })
    },
    fila(i).locator('td').first(),
  )
  comprobar((await vigentes(m)).map((x) => x.decision).join() === 'RESERVAR' && (await vigentes(tarde)).length === 0 && (await vigentes(i)).length === 0, `con otra jornada que entra abajo y la tarjeta de recibos tocada antes, los dos toques deciden solo la que se tocó (${await Promise.all([m, tarde, i].map(async (x) => (await vigentes(x)).length))})`)
  comprobar(conDosTarjetas < 1, `y su fila sigue debajo del dedo (${conDosTarjetas.toFixed(2)} px)`)

  // 4. La tarjeta de quien cobra con recibo: la última no se la lleva
  const suTarjeta = pagina.locator('[data-extras-con-recibo]')
  const ajenas = (await suTarjeta.locator('tr[data-extras]').count()) - 2
  comprobar((await suTarjeta.locator('[data-decidir="PAGAR"]').count()) === 0, 'a quien cobra con recibo solo se le reserva')
  await boton(i, 'RESERVAR').scrollIntoViewIfNeeded()
  const deRecibo = await puntoDe(boton(i, 'RESERVAR'))
  await tocar(pagina, deRecibo)
  await esperar(600)
  await tocar(pagina, deRecibo)
  await hasta(() => dice(i), Boolean)
  await esperar(1500)
  comprobar((await vigentes(i)).length === 1 && (await vigentes(j)).length === 0, 'dos toques en su tarjeta deciden una sola')
  const deRecibo2 = suTarjeta.locator('tr[data-extras]')
  const anchos = () => deRecibo2.evaluateAll((filas) => filas.map((f) => [...f.cells].map((c) => c.getBoundingClientRect().width)))
  const [sitiosAntes, anchosAntes] = [await sitios(deRecibo2), await anchos()]
  await boton(j, 'RESERVAR').click()
  await hasta(() => dice(j), Boolean)
  await esperar(1500)
  const corridas = Math.max(...(await anchos()).flatMap((fila, n) => fila.map((ancho, c) => Math.abs(ancho - anchosAntes[n][c]))))
  const movido2 = seMovio(sitiosAntes, await sitios(deRecibo2))
  comprobar(movido2 < 1 && corridas < 1, `al salir el «Nadie más…», ni las filas ni las columnas se corren (${movido2.toFixed(2)} y ${corridas.toFixed(2)} px)`)
  comprobar((await suTarjeta.locator('[data-decidida]').count()) === 2, 'decidida la última, la tarjeta sigue y dice cómo quedaron')
  if (ajenas === 0) comprobar(limpio(await suTarjeta.textContent()).includes('Nadie más espera su recibo'), 'y que ya no queda nadie')
  await suTarjeta.scrollIntoViewIfNeeded()
  await foto(pagina, 'extras-recibo')

  // Al volver a entrar, lo decidido ya no está arriba
  await abrir(pagina, '/rrhh/horas-extras')
  comprobar((await fila(b).count()) === 0 && (await fila(h).count()) === 1, 'al volver a entrar quedan solo las que esperan')
  comprobar((await pagina.evaluate(() => document.documentElement.scrollWidth)) <= ANCHO, 'la página no se sale de costado')
  await contexto.close()

  // Quien consulta (Gerencia) las ve sin botones
  const g2 = await entrar('gerencia')
  await abrir(g2.pagina, '/rrhh/horas-extras')
  const deH = g2.pagina.locator('tr[data-extras]', { hasText: h.nombre })
  comprobar((await deH.count()) === 1 && (await deH.locator('button').count()) === 0 && !/Pagarlas/.test(await deH.textContent()), `Gerencia la ve sin botones (${limpio(await deH.textContent())})`)
  await foto(g2.pagina, 'extras-gerencia')
  await g2.contexto.close()
  await retirarSusReportes()
}

// ================================================ Insumos por autorizar
if (corre('metrado')) {
  console.log('\n— Insumos por autorizar')
  const CODIGO = `TOQUE-${SUFIJO}`
  const insumos = await consulta(
    `select m.id, m.descripcion from public.materiales m
      where m.activo and not coalesce(m.unidad_pendiente, false) and not m.revision_almacen_pendiente order by m.codigo limit 3`,
  )
  const { id: area } = await uno(`select id from public.areas where codigo = 'MTZ'`)
  await comoPuesto('diseno', `select public.guardar_material_codigo(null, $1, $2, 1, null, 'Metrado de la prueba del toque de más')`, [CODIGO, insumos[0].id])
  const sustentar = (rq, items, porque = 'El plano no cuenta lo que lleva el refuerzo') =>
    comoPuesto('requerimientos', 'select public.sustentar_insumos($1, $2::jsonb)', [
      rq,
      JSON.stringify(items.map((item) => ({ item, sustento: `${porque} del ítem ${item}.` }))),
    ])
  async function pedido(cuantos) {
    const { id } = await uno('select gen_random_uuid() id')
    await comoPuesto('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Insumos de la prueba del toque de más', null, $4::jsonb)`, [
      id,
      area,
      CODIGO,
      JSON.stringify(insumos.slice(0, cuantos).map((m, i) => ({ material_id: m.id, cantidad: 5 + i }))),
    ])
    const lineas = await comoPuesto('requerimientos', 'select item from public.metrado_de_requerimientos(array[$1::uuid]) where estado = $2 order by item', [id, 'SIN_SUSTENTO'])
    if (lineas.length !== cuantos) throw new Error(`El RQ de la prueba debía pasarse del metrado en ${cuantos} insumos y se pasa en ${lineas.length}`)
    await sustentar(id, lineas.map((l) => l.item))
    return { id, numero: (await uno('select numero from public.requerimientos where id = $1', [id])).numero }
  }
  /** Quien pidió corrige la cantidad: si sube, el insumo pide otro sustento. */
  async function corregir(rq, item, cantidad) {
    const { id } = await uno('select gen_random_uuid() id')
    const ruta = `${rq.id}/${id}.pdf`
    await consulta(`insert into storage.objects (bucket_id,name,owner_id,metadata) values ('justificantes-correccion',$1,$2,'{"mimetype":"application/pdf","size":1000}'::jsonb)`, [ruta, await idDe('requerimientos')])
    await comoPuesto('requerimientos', `select public.corregir_requerimiento($1, $2, 'La cantidad del plano cambió', $3, 'justificante.pdf', $4::jsonb)`, [
      id,
      rq.id,
      ruta,
      JSON.stringify({ lineas: [{ item, cantidad }] }),
    ])
  }
  const [a, b, c, d, e, f, g, h, i, j, k, l, n, o] = [
    await pedido(1),
    await pedido(2),
    await pedido(3),
    await pedido(1),
    await pedido(1),
    await pedido(2),
    await pedido(1),
    await pedido(1),
    await pedido(1),
    await pedido(2),
    await pedido(2),
    await pedido(3),
    await pedido(2),
    await pedido(2),
  ]
  const estados = async (rq) =>
    (await comoPuesto('requerimientos', 'select item, estado from public.metrado_de_requerimientos(array[$1::uuid]) order by item', [rq.id])).map((x) => x.estado).join()

  const { pagina, contexto } = await entrar('requerimientos')
  await abrir(pagina, '/requerimientos/metrado')
  const arriba = pagina.locator('section[aria-labelledby="por-autorizar"]')
  const todas = arriba.locator('> div')
  const tarjeta = (rq) => todas.filter({ has: pagina.locator(`text="${rq.numero}"`) })
  const boton = (rq, nombre = /^Autorizar/) => tarjeta(rq).getByRole('button', { name: nombre })
  const dice = async (rq) => limpio(await arriba.locator(`[data-decidida="${rq.numero}"]`).textContent({ timeout: 500 }).catch(() => ''))
  const insumo = (rq, item) => tarjeta(rq).locator(`li:has(> :is(label, span))`).nth(item - 1)
  const cuentan = async () => Number(limpio(await pagina.locator('#por-autorizar').textContent()).match(/· (\d+)$/)?.[1])
  const alDia = (cuenta) => () => hasta(cuentan, (n) => n === cuenta - 1)

  for (const [quien, siguiente, cuando] of [
    [a, b, 600],
    [b, c, 1200],
    [d, e, null],
  ]) {
    const cuenta = await cuentan()
    const como = cuando ?? alDia(cuenta)
    const movido = await dosToques(pagina, todas, boton(quien), como)
    const texto = await hasta(() => dice(quien), Boolean)
    const [suyo, suelto] = [await estados(quien), await estados(siguiente)]
    comprobar(/^AUTORIZADO(,AUTORIZADO)*$/.test(suyo) && !suelto.includes('AUTORIZADO'), `dos toques en «Autorizar» (${seLee(como)}): autoriza solo ${quien.numero} (${suyo}; el siguiente, ${suelto})`)
    comprobar(texto.startsWith(`${quien.numero}: Ítem`) && texto.includes('autorizado'), `su tarjeta sigue ahí y dice «${texto}»`)
    comprobar(movido < 0.5, `ninguna tarjeta se movió ni cambió de alto (${movido.toFixed(2)} px)`)
    comprobar(await conCursor(pagina, quien.numero), 'el cursor quedó en lo que dice')
    comprobar((await hasta(cuentan, (n) => n === cuenta - 1)) === cuenta - 1, 'el título cuenta solo los que esperan')
  }
  await tarjeta(b).scrollIntoViewIfNeeded()
  await foto(pagina, 'metrado')

  // Autorizar una parte: lo que se deja fuera no entra con el segundo toque, y nada cambia de sitio
  await insumo(c, 2).locator('input[type="checkbox"]').uncheck()
  comprobar((await boton(c).textContent()).includes('los 2 marcados'), `con uno desmarcado, «${limpio(await boton(c).textContent())}»`)
  let movido = await dosToques(pagina, todas, boton(c), 900)
  comprobar((await estados(c)) === 'AUTORIZADO,POR_AUTORIZAR,AUTORIZADO', `dos toques autorizan solo los dos marcados (${await estados(c)})`)
  comprobar(movido < 60, `los de abajo bajan solo lo que mide lo que quedó dicho (${movido.toFixed(2)} px)`)
  comprobar(limpio(await tarjeta(c).textContent()).includes('Ítems 1 y 3 autorizados.') && limpio(await tarjeta(c).textContent()).includes('El ítem 2 sigue esperando tu visto: márcalo arriba para decidirlo.'), 'dice qué quedó y qué falta')
  comprobar((await tarjeta(c).locator('[data-marca="AUTORIZADO"]').count()) === 2 && (await tarjeta(c).locator('input[type="checkbox"]').count()) === 1, 'los autorizados siguen en su lugar, con su marca')
  comprobar(!(await insumo(c, 2).locator('input[type="checkbox"]').isChecked()) && (await boton(c).isDisabled()), 'el que se dejó fuera sigue sin marcar, y el botón apagado')
  comprobar(limpio(await boton(c).textContent()) === 'Autorizar', `sin nada marcado, el botón dice solo «${limpio(await boton(c).textContent())}»`)
  await foto(pagina, 'metrado-parte')
  await insumo(c, 2).locator('input[type="checkbox"]').check()
  await boton(c).click()
  await hasta(() => dice(c), Boolean)
  comprobar((await estados(c)) === 'AUTORIZADO,AUTORIZADO,AUTORIZADO', `marcado, se autoriza (${await dice(c)})`)

  // «No autorizar»: la ventana se cierra y lo de atrás queda en su sitio
  await boton(f).scrollIntoViewIfNeeded()
  let antes = await sitios(todas)
  await boton(f, 'No autorizar').click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.locator('textarea[name="nota"]').fill('El plano no cambió: pide lo que dice el metrado.')
  await ventana.getByRole('button', { name: 'No autorizar' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 15000 })
  const sinAutorizar = await hasta(() => dice(f), Boolean)
  await esperar(1500)
  comprobar((await estados(f)) === 'RECHAZADO,RECHAZADO' && sinAutorizar.includes('Ítems 1 y 2 sin autorizar'), `sin autorizar, se queda y lo dice («${sinAutorizar}»)`)
  movido = seMovio(antes, await sitios(todas))
  comprobar(movido < 0.5, `y ninguna se movió (${movido.toFixed(2)} px)`)
  await foto(pagina, 'metrado-no')

  // Vuelve a esperar con otro sustento
  await sustentar(f.id, [1, 2])
  await alVolver(pagina)
  await boton(f).waitFor({ timeout: 15000 })
  comprobar((await tarjeta(f).locator('[data-vuelve-a-esperar]').count()) === 1 && (await tarjeta(f).locator('input:checked').count()) === 0 && (await boton(f).isDisabled()), 'sustentado otra vez, vuelve con sus botones, sin marcar, y lo dice')
  await foto(pagina, 'metrado-vuelve')
  await leerla()

  // Otra persona decide la de arriba mientras se toca la siguiente
  await boton(g).scrollIntoViewIfNeeded()
  antes = await sitios(todas)
  await comoPuesto('requerimientos', `select public.autorizar_insumos($1, '{1}', true, null)`, [e.id])
  const punto = await puntoDe(boton(g))
  await tocar(pagina, punto)
  await hasta(() => dice(e), Boolean)
  await tocar(pagina, punto)
  await esperar(1500)
  comprobar((await dice(e)) === `${e.numero}: Ítem 1: ya está autorizado.`, `la que decidió otra persona se queda y lo dice («${await dice(e)}»)`)
  comprobar((await estados(g)) === 'AUTORIZADO' && (await estados(f)) === 'POR_AUTORIZAR,POR_AUTORIZAR', 'y los dos toques deciden solo la que se tocó')
  movido = seMovio(antes, await sitios(todas))
  comprobar(movido < 0.5, `sin que se mueva ninguna (${movido.toFixed(2)} px)`)
  comprobar(await conCursor(pagina, g.numero), 'el cursor está en la que se tocó, no en la de la otra persona')
  comprobar((await pagina.evaluate(() => document.documentElement.scrollWidth)) <= ANCHO, 'la página no se sale de costado')

  // Cambió antes del visto: la cantidad que se ve no es la que quedó autorizada
  await corregir(h, 1, 50)
  await sustentar(h.id, [1])
  await boton(h).click()
  const conOtro = await hasta(() => dice(h), (t) => t.includes('otra vez'))
  comprobar(conOtro === `${h.numero}: Ítem 1: se sustentó otra vez y ya está autorizado. Lo que dice esta tarjeta es de antes.`, `si cambió antes de tocarla, no da por buena la cantidad que se ve («${conOtro}»)`)
  await foto(pagina, 'metrado-cambio')

  // Se corrigió después del visto, y pide otro sustento: la autorización dejó de valer
  await boton(i).click()
  await hasta(() => dice(i), Boolean)
  await corregir(i, 1, 60)
  await insumo(j, 2).locator('input[type="checkbox"]').uncheck()
  await boton(j).click()
  await tarjeta(j).locator('[data-marca="AUTORIZADO"]').waitFor({ timeout: 15000 })
  await esperar(1000)
  await corregir(j, 1, 70)
  await alVolver(pagina)
  const sinVisto = await hasta(() => dice(i), (t) => t.includes('ya no espera'))
  comprobar(sinVisto === `${i.numero}: Ítem 1: ya no espera tu visto.`, `corregida después del visto, no la da por autorizada («${sinVisto}»)`)
  const suParte = await hasta(() => tarjeta(j).locator('[data-marca="AUTORIZADO"]').count(), (cuantas) => cuantas === 0)
  comprobar(suParte === 0 && (await tarjeta(j).locator('[data-otros-frenan]').count()) === 1, `ni el insumo de una tarjeta que sigue esperando (${limpio(await tarjeta(j).locator('[data-otros-frenan]').textContent().catch(() => ''))})`)
  const deParte = async (rq) => limpio(await tarjeta(rq).locator('form [role="status"]').textContent({ timeout: 500 }).catch(() => ''))
  comprobar((await deParte(j)) === 'Ítem 1: ya no espera tu visto. El ítem 2 sigue esperando tu visto: márcalo arriba para decidirlo.', `ni sigue diciendo «Ítem 1 autorizado», y dice qué falta («${await deParte(j)}»)`)
  await foto(pagina, 'metrado-corregida')
  await sustentar(j.id, [1])
  await alVolver(pagina)
  const vuelveUna = await hasta(() => deParte(j), (t) => t.includes('vuelve'))
  comprobar(vuelveUna === 'El ítem 1 vuelve a esperar tu visto: mira el sustento de ahora.', `y sustentado otra vez, lo dice («${vuelveUna}»)`)
  comprobar((await tarjeta(j).locator('input:checked').count()) === 0, 'sin marcar, como el que se había apartado')
  await foto(pagina, 'metrado-parte-vuelve')
  await leerla()

  // En dos partes, y vuelve la primera: lo dice aunque la última siga valiendo, y también al cancelar un «No autorizar»
  for (const item of [2, 3]) await insumo(l, item).locator('input[type="checkbox"]').uncheck()
  await boton(l).click()
  await tarjeta(l).locator('[data-marca="AUTORIZADO"]').waitFor({ timeout: 15000 })
  await insumo(l, 2).locator('input[type="checkbox"]').check()
  await boton(l).click()
  await hasta(() => tarjeta(l).locator('[data-marca="AUTORIZADO"]').count(), (cuantas) => cuantas === 2)
  await esperar(1000)
  await corregir(l, 1, 80)
  await sustentar(l.id, [1])
  await alVolver(pagina)
  const laPrimera = await hasta(() => deParte(l), (t) => t.includes('vuelve'))
  comprobar(laPrimera === 'Ítem 2 autorizado. El ítem 1 vuelve a esperar tu visto: mira el sustento de ahora.', `si vuelve el que se autorizó antes, lo dice («${laPrimera}»)`)
  await leerla()
  await insumo(l, 1).locator('input[type="checkbox"]').check()
  await boton(l, 'No autorizar').click()
  await pagina.locator('[role="dialog"]').getByRole('button', { name: 'Cancelar' }).click()
  const trasCancelar = limpio(await tarjeta(l).locator('[data-vuelve-a-esperar]').textContent({ timeout: 2000 }).catch(() => ''))
  comprobar(trasCancelar === 'El ítem 1 vuelve a esperar tu visto: mira el sustento de ahora.', `y lo sigue diciendo si se cancela «No autorizar» («${trasCancelar}»)`)
  await insumo(l, 3).locator('input[type="checkbox"]').check()
  await boton(l).click()
  comprobar((await hasta(() => dice(l), Boolean)).includes('autorizados') && (await estados(l)) === 'AUTORIZADO,AUTORIZADO,AUTORIZADO', `y se autoriza lo que faltaba (${await estados(l)})`)

  // Vuelve el que ya se autorizó, con otra cantidad, entre los dos toques al que faltaba: el segundo no lo autoriza
  await insumo(n, 2).locator('input[type="checkbox"]').uncheck()
  await boton(n).click()
  await tarjeta(n).locator('[data-marca="AUTORIZADO"]').waitFor({ timeout: 15000 })
  await esperar(1000)
  await corregir(n, 1, 77)
  await sustentar(n.id, [1])
  await insumo(n, 2).locator('input[type="checkbox"]').check()
  await dosToques(pagina, todas, boton(n), 900)
  const deN = limpio(await tarjeta(n).locator('[data-vuelve-a-esperar]').textContent({ timeout: 2000 }).catch(() => ''))
  comprobar((await estados(n)) === 'POR_AUTORIZAR,AUTORIZADO' && (await boton(n).isDisabled()), `el que vuelve con otra cantidad entra sin marcar: el segundo toque no lo autoriza (${await estados(n)})`)
  comprobar(deN === 'El ítem 1 vuelve a esperar tu visto: mira el sustento de ahora.', `y lo dice («${deN}»)`)
  await insumo(n, 1).locator('input[type="checkbox"]').check()
  await boton(n).click()
  await hasta(() => dice(n), Boolean)

  // «No autorizar» una parte: lo que se apartó tampoco vuelve marcado
  await insumo(o, 1).locator('input[type="checkbox"]').uncheck()
  await boton(o, 'No autorizar').click()
  await ventana.locator('textarea[name="nota"]').fill('El plano no cambió: pide lo que dice el metrado.')
  await ventana.getByRole('button', { name: 'No autorizar' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 15000 })
  const falta = await hasta(() => deParte(o), Boolean)
  comprobar((await estados(o)) === 'POR_AUTORIZAR,RECHAZADO' && (await boton(o).isDisabled()) && falta === 'Ítem 2 sin autorizar. Con tu nota, quien pidió sustenta otra vez o corrige. El ítem 1 sigue esperando tu visto: márcalo arriba para decidirlo.', `sin autorizar una parte, la apartada sigue sin marcar y lo dice («${falta}»)`)
  await insumo(o, 1).locator('input[type="checkbox"]').check()
  await boton(o).click()
  await hasta(() => dice(o), Boolean)

  // Corrigen el sustento del que se apartó entre los dos toques: sigue apartado
  await insumo(k, 2).locator('input[type="checkbox"]').uncheck()
  await dosToquesMientrasVuelve(pagina, tarjeta(k), boton(k), async () => {
    await sustentar(k.id, [2], 'Lo pide el cambio de travesaño')
    await alVolver(pagina)
    await insumo(k, 2).getByText('travesaño').waitFor({ timeout: 15000 })
  })
  comprobar((await estados(k)) === 'AUTORIZADO,POR_AUTORIZAR' && !(await insumo(k, 2).locator('input').isChecked()), `el apartado que se sustenta otra vez entre los dos toques sigue sin marcar (${await estados(k)})`)
  await insumo(k, 2).locator('input[type="checkbox"]').check()
  await boton(k).click()
  await hasta(() => dice(k), Boolean)
  await comoPuesto('requerimientos', `select public.anular_requerimiento($1, 'Ya no se necesita: prueba del banco.')`, [g.id])
  await alVolver(pagina)
  const anulado = await hasta(() => dice(g), (t) => t.includes('ya no espera'))
  comprobar(anulado === `${g.numero}: Ítem 1: ya no espera tu visto.`, `ni la del requerimiento anulado («${anulado}»)`)

  // La última: lo que quedó y, debajo, el vacío
  for (const item of [1, 2]) for (const rq of [j, f]) await insumo(rq, item).locator('input[type="checkbox"]').check()
  await boton(j).click()
  await hasta(() => dice(j), Boolean)
  const ajenas = (await cuentan()) - 1
  await boton(f).click()
  await hasta(() => dice(f), Boolean)
  await esperar(1500)
  if (ajenas === 0) comprobar(await arriba.getByText('Nada espera tu visto').isVisible(), 'decidida la última, debajo dice que nada espera')
  await foto(pagina, 'metrado-ultima')
  await abrir(pagina, '/requerimientos/metrado')
  comprobar((await tarjeta(a).count()) === 0 && (await pagina.locator(`section[aria-labelledby="ya-autorizados"] [data-rq="${a.numero}"]`).count()) === 1, 'al volver a entrar ya no está arriba: va en «Ya autorizados»')
  await contexto.close()
}

// ================================================ Kardex: ingresos por validar
if (corre('ingresos')) {
  console.log('\n— Kardex: ingresos por validar')
  const [m1, m2] = await consulta(
    `select m.id, m.descripcion from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id
      where m.activo and u.codigo = 'UND' and not coalesce(m.unidad_pendiente, false) and not m.revision_almacen_pendiente order by m.codigo limit 2`,
  )
  const proveedor = await uno(`select id from public.proveedores where activo order by razon_social limit 1`)
  if (!m1 || !m2 || !proveedor) throw new Error('El banco no tiene materiales ni proveedor: prepáralo de nuevo.')
  async function dejada(i, detalles) {
    const { id } = await uno('select gen_random_uuid() id')
    await comoPuesto(
      'logistica',
      `select public.emitir_compra_directa($1, $2, $3, 'Prueba del toque de más en el kardex', $4::jsonb, current_date + 3, 'CONTADO', 0, 'PEN', false, 'PLANTA')`,
      [id, proveedor.id, `COT-T${SUFIJO}-${i}`, JSON.stringify(detalles.map(([m, cantidad]) => ({ material_id: m.id, cantidad, precio: 5 })))],
    )
    const { aprobacion, numero } = await uno('select aprobacion, numero from public.ordenes_compra_materiales where id = $1', [id])
    if (aprobacion === 'POR_APROBAR') await comoPuesto('gerencia', 'select public.aprobar_compra($1)', [id])
    await comoPuesto('logistica', 'select public.programar_recojo($1, 10)', [id])
    for (const paso of ['marcar_compra_en_recojo', 'marcar_compra_recogida', 'marcar_compra_dejada_almacen']) await comoPuesto('conductor', `select public.${paso}($1)`, [id])
    return { id, numero }
  }
  const compras = []
  for (const [i, detalles] of [[[m1, 20]], [[m1, 8], [m2, 5]], [[m1, 20], [m2, 6]], [[m2, 4]], [[m1, 3]], [[m2, 7]], [[m1, 9]], [[m2, 2]]].entries()) compras.push(await dejada(i, detalles))
  const [a, b, c, d, e, f, g, h] = compras
  const estados = async (oc) =>
    (await consulta('select estado from public.ingresos_pendientes_almacen where orden_compra_id = $1 order by cantidad desc', [oc.id])).map((x) => x.estado).join()

  const deAbajo = await uno('select gen_random_uuid() id')
  await comoPuesto('logistica', `select public.logistica_alta_material($1, $2, (select id from public.categorias_material where activo and almacen is not null order by codigo limit 1), (select id from public.unidades_medida where codigo = 'UND'), 'Norma de la prueba')`, [deAbajo.id, `Lima Toque ${SUFIJO}`])

  const { pagina, contexto } = await entrar('almacen')
  await abrir(pagina, '/almacen/kardex')
  const bandeja = pagina.locator('#por-validar')
  const todas = bandeja.locator(':is([data-fila-de], [data-decidida])')
  const bloque = (oc) => todas.filter({ hasText: oc.numero })
  const boton = (oc) => bloque(oc).locator('button[type="submit"]')
  const dice = async (oc) => limpio(await bandeja.locator(`[data-decidida="${oc.numero}"] [role="status"]`).textContent({ timeout: 500 }).catch(() => ''))
  const cuentan = async () => Number(limpio(await bandeja.locator('h2, h3').first().textContent()).match(/· (\d+) compra/)?.[1] ?? 0)

  for (const [quien, siguiente, cuando] of [
    [a, b, 600],
    [b, c, 1200],
    [d, e, null],
  ]) {
    const cuenta = await cuentan()
    const como = cuando ?? (() => hasta(cuentan, (n) => n === cuenta - 1))
    const movido = await dosToques(pagina, todas, boton(quien), como)
    const texto = await hasta(() => dice(quien), Boolean)
    const [suyo, suelto] = [await estados(quien), await estados(siguiente)]
    comprobar(/^VALIDADO(,VALIDADO)*$/.test(suyo) && !/VALIDADO/.test(suelto), `dos toques en «Validar ingreso» (${seLee(como)}): entra solo la ${quien.numero} (${suyo}; la siguiente, ${suelto})`)
    comprobar(texto === `${quien.numero}: Ingreso validado: ya está en el kardex con su saldo.`, `su bloque sigue ahí y dice «${texto}»`)
    comprobar(movido < 0.5, `ningún bloque se movió ni cambió de alto (${movido.toFixed(2)} px)`)
    comprobar(await conCursor(pagina, quien.numero), 'el cursor quedó en lo que dice')
    comprobar((await cuentan()) === cuenta - 1, 'el título cuenta solo las que esperan')
  }
  comprobar(/Llegó8 UND/.test(limpio(await bloque(b).textContent())) && (await bloque(b).locator('input, button').count()) === 0 && (await bloque(b).locator('[data-dias-en-espera]').count()) === 0, `la validada se lee con lo que llegó, sin campos ni días de espera (${limpio(await bloque(b).textContent())})`)
  await bloque(b).scrollIntoViewIfNeeded()
  await foto(pagina, 'ingresos')

  // Llegó una parte: lo escrito queda a la vista y dice dónde se recibe lo que falta
  await bloque(c).locator('input[max="20"]').fill('12')
  await bloque(c).locator('textarea').fill('Llegaron 12; el proveedor manda las que faltan el lunes')
  comprobar(limpio(await boton(c).textContent()) === 'Validar con observación', 'con menos de lo que dejó el conductor, valida con observación')
  let movido = await dosToques(pagina, todas, boton(c), 900)
  const conFalta = await hasta(() => dice(c), Boolean)
  comprobar((await estados(c)).split(',').sort().join() === 'OBSERVADO,VALIDADO' && !/VALIDADO|OBSERVADO/.test(await estados(e)), `dos toques: entra solo la ${c.numero} (${await estados(c)})`)
  comprobar(new URL(pagina.url()).pathname === '/almacen/kardex', 'el segundo toque no abre otra pantalla')
  comprobar(/Lo observado le llegó a Logística/.test(conFalta), `dice cómo quedó («${conFalta}»)`)
  comprobar((await bloque(c).locator(`a[href="/almacen/compras?vista=pendientes&q=${c.numero}"]`).count()) === 1, 'con el enlace a esa compra')
  const leida = limpio(await bloque(c).textContent())
  comprobar(/Llegó12 UND/.test(leida) && /Llegó6 UND/.test(leida) && /Qué faltóLlegaron 12; el proveedor/.test(leida) && /Falta una parte/.test(leida) && /Cuando llegue lo que falta, recíbelo en el Control de compras/.test(leida), `y lo que se escribió se sigue leyendo (${leida})`)
  comprobar(movido < 0.5, `sin que se mueva ninguno (${movido.toFixed(2)} px)`)
  const aLaVista = await bandeja.locator(`[data-decidida="${c.numero}"] [role="status"]`).evaluate((el) => { const r = el.getBoundingClientRect(); return document.activeElement === el && r.top >= 0 && r.bottom <= innerHeight })
  comprobar(aLaVista, 'lo que dice está a la vista, con el cursor')
  await foto(pagina, 'ingresos-parte')

  // Otra persona valida la de arriba mientras se toca la siguiente
  await boton(f).scrollIntoViewIfNeeded()
  const antes = await sitios(todas)
  await comoPuesto(
    'almacen',
    `select public.validar_ingresos_compra($1, (select jsonb_agg(jsonb_build_object('id', id, 'movimiento_id', gen_random_uuid(), 'cantidad', cantidad, 'observacion', null))
       from public.ingresos_pendientes_almacen where orden_compra_id = $1), null)`,
    [e.id],
  )
  const punto = await puntoDe(boton(f))
  await tocar(pagina, punto)
  await hasta(() => dice(e), Boolean)
  await tocar(pagina, punto)
  await esperar(1500)
  comprobar((await dice(e)) === `${e.numero}: ya se validó y está en el kardex con su saldo.`, `la que validó otra persona se queda y lo dice («${await dice(e)}»)`)
  comprobar((await estados(f)) === 'VALIDADO' && (await estados(g)) === 'PENDIENTE', 'y los dos toques validan solo la que se tocó')
  movido = seMovio(antes, await sitios(todas))
  comprobar(movido < 0.5, `sin que se mueva ninguno (${movido.toFixed(2)} px)`)
  comprobar(await conCursor(pagina, f.numero), 'el cursor está en la que se tocó, no en la de la otra persona')
  await foto(pagina, 'ingresos-otra')

  // Con el teclado: dos Enter validan una y Tab llega a la siguiente
  await boton(g).focus()
  await pagina.keyboard.press('Enter')
  await hasta(() => dice(g), Boolean)
  await pagina.keyboard.press('Enter')
  await esperar(1000)
  await pagina.keyboard.press('Tab')
  comprobar((await estados(g)) === 'VALIDADO' && (await estados(h)) === 'PENDIENTE' && (await pagina.evaluate((n) => document.activeElement?.closest('form')?.textContent.includes(n), h.numero)), 'con el teclado, dos Enter validan una y Tab llega a la siguiente')

  // Lo que se rechaza se lee ahí mismo, con lo escrito en su sitio
  await bloque(h).locator('input[name^="cantidad_"]').fill('1')
  await bloque(h).locator('textarea').fill('          ')
  await boton(h).click()
  const rechazo = bloque(h).locator('[role="alert"]')
  await rechazo.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/Cuenta qué faltó/.test(limpio(await rechazo.textContent().catch(() => ''))) && (await rechazo.evaluate((el) => el === document.activeElement)), `el rechazo se lee en su bloque, con el cursor («${limpio(await rechazo.textContent().catch(() => ''))}»)`)
  comprobar((await bloque(h).locator('input[name^="cantidad_"]').inputValue()) === '1', 'y lo escrito sigue en el campo')
  await bloque(h).locator('input[name^="cantidad_"]').fill('2')

  // La última: lo que quedó y, debajo, el vacío
  const ajenas = (await cuentan()) - 1
  // Con la bandeja de materiales asomando debajo y uno de los suyos tocado antes, entra otra compra entre los dos toques
  let tarde
  const conDosBandejas = await dosToquesMientrasVuelve(
    pagina,
    bloque(h),
    boton(h),
    async () => {
      tarde = await dejada(9, [[m1, 6]])
      await alVolver(pagina)
      await bloque(tarde).waitFor({ timeout: 15000 })
    },
    pagina.locator('#materiales-por-revisar [data-por-revisar] h3').first(),
  )
  comprobar((await estados(h)) === 'VALIDADO' && (await estados(tarde)) === 'PENDIENTE', `entra otra compra entre los dos toques, con un material tocado antes: valida solo la ${h.numero} (la nueva, ${await estados(tarde)})`)
  comprobar(conDosBandejas < 1, `y su bloque sigue debajo del dedo (${conDosBandejas.toFixed(2)} px)`)
  // Un toque en un material y otro en «Validar ingreso», y entra una compra entre los dos: no se valida la que nadie contó
  let nueva
  const corrido = await unToqueEnCadaUna(
    pagina,
    boton(tarde),
    async () => {
      nueva = await dejada(10, [[m2, 9]])
      await alVolver(pagina)
      await bloque(nueva).waitFor({ timeout: 15000 })
    },
    pagina.locator('#materiales-por-revisar [data-por-revisar] h3').first(),
  )
  comprobar((await estados(nueva)) === 'PENDIENTE', `la compra que entra donde iba el dedo no se valida (el botón se corrió ${corrido.toFixed(0)} px)`)
  await boton(nueva).click()
  await hasta(() => dice(nueva), Boolean)
  if ((await estados(tarde)) === 'PENDIENTE') await boton(tarde).click()
  comprobar((await hasta(() => dice(tarde), Boolean)) !== '', 'y el toque siguiente sí valida')
  await esperar(1000)
  if (ajenas === 0) comprobar(await bandeja.getByText('Nada por validar').isVisible(), 'validada la última, debajo dice que no queda nada')
  comprobar((await pagina.evaluate(() => document.documentElement.scrollWidth)) <= ANCHO, 'la página no se sale de costado')
  await foto(pagina, 'ingresos-ultima')
  await abrir(pagina, '/almacen/kardex')
  comprobar((await bandeja.getByText(a.numero).count()) === 0, 'al volver a entrar ya no está')
  await contexto.close()

  // Gerencia consulta: ve lo que espera, sin botones
  const deGerencia = await dejada(8, [[m1, 2]])
  const g2 = await entrar('gerencia')
  await abrir(g2.pagina, '/almacen/kardex')
  const suyo = g2.pagina.locator('#por-validar form', { hasText: deGerencia.numero })
  comprobar((await suyo.count()) === 1 && (await suyo.locator('button').count()) === 0, 'Gerencia la ve, sin botones')
  await g2.contexto.close()
  await comoPuesto(
    'almacen',
    `select public.validar_ingresos_compra($1, (select jsonb_agg(jsonb_build_object('id', id, 'movimiento_id', gen_random_uuid(), 'cantidad', cantidad, 'observacion', null))
       from public.ingresos_pendientes_almacen where orden_compra_id = $1), null)`,
    [deGerencia.id],
  )
  await comoPuesto('almacen', 'select public.almacen_unir_material($1, $2)', [deAbajo.id, m1.id])
}

// ================================================ Kardex: materiales por revisar
if (corre('materiales')) {
  console.log('\n— Kardex: materiales por revisar')
  const [cat, otraCat] = await consulta(`select id, nombre from public.categorias_material where activo and almacen is not null order by codigo limit 2`)
  const existente = await uno(
    `select m.id, m.descripcion, m.codigo, m.unidad_medida_id from public.materiales m join public.v_existencias_materiales v on v.material_id = m.id
      where m.activo and not m.revision_almacen_pendiente order by m.codigo limit 1`,
  )
  async function deAlta(nombre) {
    const { id } = await uno('select gen_random_uuid() id')
    await comoPuesto('logistica', `select public.logistica_alta_material($1, $2, $3, $4, 'Norma de la prueba')`, [id, `${nombre} Toque ${SUFIJO}`, cat.id, existente.unidad_medida_id])
    return { id, nombre: `${nombre} Toque ${SUFIJO}`, codigo: (await uno('select codigo from public.materiales where id = $1', [id])).codigo }
  }
  const nuevos = []
  for (const n of ['Ángulo', 'Bisagra', 'Canal', 'Disco', 'Electrodo', 'Faja', 'Grillete', 'Horquilla', 'Imán', 'Jebe', 'Kit']) nuevos.push(await deAlta(n))
  const [a, b, c, d, e, f, g, h, i, j, k] = nuevos
  const pendiente = async (m) => (await uno('select revision_almacen_pendiente p from public.materiales where id = $1', [m.id])).p

  const { pagina, contexto } = await entrar('almacen')
  await abrir(pagina, '/almacen/kardex')
  const bandeja = pagina.locator('#materiales-por-revisar')
  const todas = bandeja.locator(':is([data-por-revisar], [data-decidida])')
  const bloque = (m) => bandeja.locator(`:is([data-por-revisar="${m.id}"], [data-decidida="${m.id}"])`)
  const boton = (m, nombre = 'Confirmar tal cual') => bloque(m).getByRole('button', { name: nombre })
  const dice = async (m) => limpio(await bandeja.locator(`[data-decidida="${m.id}"] [role="status"]`).textContent({ timeout: 500 }).catch(() => ''))
  const cuentan = async () => Number(limpio(await bandeja.locator('h2, h3').first().textContent()).match(/· (\d+) material/)?.[1] ?? 0)

  for (const [quien, siguiente, cuando] of [
    [a, b, 600],
    [b, c, 1200],
    [c, d, null],
  ]) {
    const cuenta = await cuentan()
    const como = cuando ?? (() => hasta(cuentan, (n) => n === cuenta - 1))
    const movido = await dosToques(pagina, todas, boton(quien), como)
    const texto = await hasta(() => dice(quien), Boolean)
    comprobar(!(await pendiente(quien)) && (await pendiente(siguiente)), `dos toques en «Confirmar tal cual» (${seLee(como)}): confirma solo ${quien.nombre}`)
    comprobar(texto === `«${quien.nombre}» quedó confirmado con el código ${quien.codigo}.`, `su bloque sigue ahí y dice «${texto}»`)
    comprobar(movido < 0.5, `ningún bloque se movió ni cambió de alto (${movido.toFixed(2)} px)`)
    comprobar(await conCursor(pagina, quien.nombre), 'el cursor quedó en lo que dice')
    comprobar((await cuentan()) === cuenta - 1, 'el título cuenta solo los que esperan')
  }
  await bloque(b).scrollIntoViewIfNeeded()
  await foto(pagina, 'materiales')

  // Corregido: se lee como quedó, y el segundo toque no confirma el que sigue
  await boton(d, 'Corregir').click()
  await bloque(d).getByLabel('Nombre').fill(`${d.nombre} corregido`)
  await bloque(d).getByRole('textbox', { name: /^Código/ }).fill(`mp-tq-${SUFIJO}`)
  await bloque(d).getByRole('combobox', { name: /^Categoría/ }).selectOption(otraCat.id)
  let movido = await dosToques(pagina, todas, boton(d, 'Guardar y confirmar'), 900)
  await hasta(() => dice(d), Boolean)
  const corregido = limpio(await bloque(d).textContent())
  comprobar(!(await pendiente(d)) && (await pendiente(e)), 'dos toques en «Guardar y confirmar» guardan solo ese')
  comprobar(
    limpio(await bloque(d).locator('h3').textContent()) === `${d.nombre} corregido` && corregido.includes(`MP-TQ-${SUFIJO}`) && corregido.includes(otraCat.nombre) && !corregido.includes(d.codigo),
    `se lee con lo corregido (${corregido})`,
  )
  comprobar(movido < 0.5, `sin que se mueva ninguno (${movido.toFixed(2)} px)`)
  await foto(pagina, 'materiales-corregido')

  // «Ya está en el catálogo»
  await boton(e, 'Ya está en el catálogo').click()
  await bloque(e).getByRole('combobox').click()
  await bloque(e).getByRole('searchbox').fill(existente.descripcion.slice(0, 12))
  await bloque(e).getByRole('option').filter({ hasText: existente.codigo }).first().click()
  movido = await dosToques(pagina, todas, boton(e, 'Unir al del catálogo'), 900)
  const unido = await hasta(() => dice(e), Boolean)
  comprobar(!(await pendiente(e)) && (await pendiente(f)) && unido.startsWith(`Quedó unido a «${existente.descripcion}»`), `unido, se queda y lo dice («${unido}»); el que sigue espera`)
  comprobar(movido < 0.5, `sin que se mueva ninguno (${movido.toFixed(2)} px)`)
  await foto(pagina, 'materiales-unido')

  // Otra persona revisa los de arriba (uno con cambios, otro lo une) mientras se toca el siguiente
  await boton(h).scrollIntoViewIfNeeded()
  const antes = await sitios(todas)
  await comoPuesto('almacen', 'select public.almacen_revisar_material($1, $2, $3, $4, $5, null)', [f.id, `${f.nombre} de otra persona`, cat.id, existente.unidad_medida_id, `MP-TF-${SUFIJO}`])
  await comoPuesto('almacen', 'select public.almacen_unir_material($1, $2)', [g.id, existente.id])
  const punto = await puntoDe(boton(h))
  await tocar(pagina, punto)
  await hasta(() => dice(f), Boolean)
  await tocar(pagina, punto)
  await esperar(1500)
  comprobar((await dice(f)) === `«${f.nombre}» ya está confirmado, con cambios: búscalo en el kardex para ver cómo quedó.`, `el que confirmó otra persona, con cambios («${await dice(f)}»)`)
  comprobar((await dice(g)) === `«${g.nombre}» ya no está en el catálogo: se unió a otro material o se dio de baja.`, `el que unió otra persona («${await dice(g)}»)`)
  comprobar(!limpio(await bloque(f).textContent()).includes(f.codigo), 'y ya no se lee el código de antes')
  comprobar(!(await pendiente(h)) && (await pendiente(i)), 'los dos toques confirman solo el que se tocó')
  movido = seMovio(antes, await sitios(todas))
  comprobar(movido < 0.5, `sin que se mueva ninguno (${movido.toFixed(2)} px)`)
  comprobar(await conCursor(pagina, h.nombre), 'el cursor está en el que se tocó, no en los de la otra persona')
  await foto(pagina, 'materiales-otra')

  // «Confirmar tal cual» entró sin que llegara la respuesta, y se corrigió: lo corregido no se guardó
  const deAntes = errores.length
  const cortar = async (ruta) => {
    if (ruta.request().method() !== 'POST') return ruta.continue()
    await ruta.fetch()
    await ruta.abort()
  }
  await pagina.route('**/almacen/kardex', cortar)
  await boton(j).click()
  await bloque(j).locator('[role="alert"]', { hasText: 'respuesta' }).waitFor({ timeout: 15000 })
  await pagina.unroute('**/almacen/kardex', cortar)
  await boton(j, 'Corregir').click()
  await bloque(j).getByLabel('Nombre').fill(`${j.nombre} completo`)
  await boton(j, 'Guardar y confirmar').click()
  const perdido = await hasta(() => dice(j), Boolean)
  comprobar(perdido === `«${j.nombre}» ya estaba confirmado desde tu primer envío: lo que corregiste no se guardó.`, `lo corregido que no entró, lo dice («${perdido}»)`)
  // La primera corrección sí entró, sin que llegara la respuesta, y se volvió a corregir
  await boton(k, 'Corregir').click()
  await bloque(k).getByLabel('Nombre').fill(`${k.nombre} completo`)
  await pagina.route('**/almacen/kardex', cortar)
  await boton(k, 'Guardar y confirmar').click()
  await bloque(k).locator('[role="alert"]', { hasText: 'respuesta' }).waitFor({ timeout: 15000 })
  await pagina.unroute('**/almacen/kardex', cortar)
  await bloque(k).getByLabel('Nombre').fill(`${k.nombre} otra vez`)
  await boton(k, 'Guardar y confirmar').click()
  const otraVez = await hasta(() => dice(k), Boolean)
  comprobar(otraVez === `«${k.nombre}» ya estaba confirmado, con otros datos: lo último que corregiste no se guardó. Búscalo en el kardex para ver cómo quedó.`, `si la primera corrección sí entró, no dice que nada se guardó («${otraVez}»)`)
  errores.splice(deAntes)

  // El último: lo que quedó y, debajo, el vacío
  const ajenos = (await cuentan()) - 1
  await boton(i).click()
  await hasta(() => dice(i), Boolean)
  await esperar(1000)
  if (ajenos === 0) comprobar(await bandeja.getByText('Nada por revisar', { exact: true }).isVisible(), 'confirmado el último, debajo dice que no queda nada')
  comprobar((await pagina.evaluate(() => document.documentElement.scrollWidth)) <= ANCHO, 'la página no se sale de costado')
  await foto(pagina, 'materiales-ultimo')
  await abrir(pagina, '/almacen/kardex')
  comprobar((await bandeja.getByText(a.nombre).count()) === 0, 'al volver a entrar ya no está')
  await contexto.close()
}

comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`)
await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} FALLAS` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
