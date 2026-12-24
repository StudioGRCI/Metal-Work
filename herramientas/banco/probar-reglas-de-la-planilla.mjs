/**
 * Recorre con clic real las reglas de la planilla diaria que Recursos Humanos
 * cambia en su pantalla (StudioGRCI, 2026-12-23; migración 20270126100000), con
 * la cuenta de cada puesto:
 *
 *   1. RR. HH., sin ninguna guardada: la planilla diaria nombra a quien trabajó un
 *      domingo, dice que va sin recargo y lleva a la pantalla de las reglas, que
 *      dice que faltan confirmar y con qué paga mientras tanto.
 *   2. Las guarda: el ejemplo cambia con el número, un recargo de 300 % lo rechaza
 *      el servidor sin perder lo escrito, y tres toques seguidos guardan una sola.
 *   3. La planilla diaria paga con ellas: el domingo trabajado con su recargo y el
 *      domingo de quien faltó según los días que fue. Las extras de ese domingo
 *      llevan el recargo mayor. Enviada, el renglón guarda el recargo y la ficha,
 *      el costeo del mes y el código lo dicen.
 *   4. Las siguientes ya no pueden regir en días pagados, y unas para más adelante
 *      quedan esperando su fecha sin tocar las de hoy.
 *   5. Gerencia y Tesorería las ven sin botón; Contabilidad y Portería no entran; ni
 *      Gerencia, ni Tesorería, ni el administrador las guardan llamando a la función.
 *   6. En el teléfono nada se sale de costado, y la ventana se usa entera.
 *
 * Las personas y sus horas del mes pasado las crea el script, inventadas y
 * distintas en cada corrida. Mientras dura aparta las planillas que ya hubiera (las
 * reglas no rigen en días pagados) y al terminar las repone, anula la suya y quita
 * sus reglas, para no colarse en las otras sondas. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  rrhh: process.env.RRHH ?? 'rrhh.local@metalwork.test',
  gerencia: process.env.GERENCIA ?? 'gerencia.local@metalwork.test',
  tesoreria: process.env.TESORERIA ?? 'tesoreria.local@metalwork.test',
  contabilidad: process.env.CONTABILIDAD ?? 'contabilidad.local@metalwork.test',
  porteria: process.env.PORTERIA ?? 'porteria.local@metalwork.test',
}
const PANTALLA = '/rrhh/reglas-de-la-planilla'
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
const texto = async (localizador) => limpio(await localizador.first().innerText({ timeout: 15000 }).catch(() => ''))
const ddmm = (dia) => dia.split('-').reverse().join('/')
const soles = (n) => `S/ ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// ------------------------------------------------ los datos de la prueba
const sello = Date.now().toString().slice(-6)
const ana = { id: crypto.randomUUID(), nombres: `Ana ${sello}`, apellidos: 'Prueba Domingo', dni: `7${sello}1` }
const beto = { id: crypto.randomUUID(), nombres: `Beto ${sello}`, apellidos: 'Prueba Falta', dni: `7${sello}2` }
const idDe = async (correo) => (await consulta('select id from public.usuarios where correo = $1', [correo]))[0].id
const rrhhId = await idDe(CUENTAS.rrhh)
const gerenciaId = await idDe(CUENTAS.gerencia)
const [{ mes, desde, hasta, futura }] = await consulta(`
  select to_char(m - interval '1 month', 'YYYY-MM') mes, to_char(m - interval '1 month', 'YYYY-MM-DD') desde,
         to_char(m - interval '1 day', 'YYYY-MM-DD') hasta, to_char(h + 20, 'YYYY-MM-DD') futura
    from (select h, date_trunc('month', h) m from (select (now() at time zone 'America/Lima')::date h) a) b`)

async function como(usuario, hacer) {
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [usuario])
    await base.query('set local role authenticated')
    const devuelve = await hacer()
    await base.query('commit')
    return devuelve
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
/** Lo que no pasa por una función: apartar lo de antes, poner días pasados y dejarlo todo como estaba. */
async function aMano(hacer) {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await hacer()
  await base.query('commit')
}

const [{ cuantas: reglasDeAntes }] = await consulta('select count(*)::int cuantas from public.planilla_diaria_reglas')
if (reglasDeAntes > 0) {
  console.error('Esta base ya tiene reglas guardadas: rehazla antes de correr esta sonda.')
  process.exit(1)
}
const apartadas = (await consulta('select id from public.planillas_diarias where anulado_en is null')).map((p) => p.id)

await como(rrhhId, async () => {
  for (const p of [ana, beto]) {
    await base.query(
      `select public.rrhh_guardar_trabajador($1, $2, $3, $4, 'Soldador', null, '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', $5, null)`,
      [p.id, p.nombres, p.apellidos, p.dni, `191-${p.dni}`],
    )
    // S/ 2,400.00 al mes: S/ 10.00 la hora.
    await base.query('select public.rrhh_guardar_remuneracion_trabajador($1, 2400)', [p.id])
    await base.query('select public.rrhh_guardar_costo_trabajador($1, 3200)', [p.id])
  }
})
// Un domingo del mes pasado para Ana, y una semana entera de seis días de taller para Beto, que faltó tres.
const [{ domingo }] = await consulta(
  `select to_char(min(x), 'YYYY-MM-DD') domingo from generate_series($1::date + 7, $2::date, interval '1 day') x where extract(isodow from x) = 7`,
  [desde, hasta],
)
const [semana] = await consulta(
  `select to_char(l, 'YYYY-MM-DD') lunes, to_char(l + interval '6 days', 'YYYY-MM-DD') domingo from generate_series($1::date, $2::date - 6, interval '1 day') l
    where extract(isodow from l) = 1 and l >= $1::date and (select count(*) from generate_series(l, l + interval '6 days', interval '1 day') d where public.es_laborable(d::date)) = 6
    order by l desc limit 1`,
  [desde, hasta],
)
const [{ codigo_interno: codigo }] = await consulta(
  'select codigo_interno from public.reportes_diarios where anulado_en is null group by 1 order by count(*) desc, 1 limit 1',
)
let reportes = []
await aMano(async () => {
  await base.query(`update public.planillas_diarias set anulado_en = now(), anulado_por = $2, motivo_anulacion = 'Apartada mientras corre la sonda' where id = any($1::uuid[])`, [apartadas, rrhhId])
  await base.query(`update public.trabajadores set fecha_ingreso = ($2::date - interval '2 months')::date where id = any($1::uuid[])`, [[ana.id, beto.id], desde])
  reportes = await consulta(
    `with dias as (select gen_random_uuid() id, d::date dia from generate_series(date_trunc('week', $1::date)::date, $2::date, interval '1 day') d
                    where public.es_laborable(d::date) or d::date = $5::date),
          r as (insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por, visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
                select id, dia, $6, 'Prueba del banco ${sello}', 'Trabajo del día, para la prueba.', $3, $3, now(), $4, now() from dias returning id, fecha)
     select id, to_char(fecha, 'YYYY-MM-DD') fecha from r order by fecha`,
    [desde, hasta, gerenciaId, rrhhId, domingo, codigo],
  )
  for (const r of reportes) {
    // Ana, todos los días y el domingo, con dos horas de más.
    await base.query(`insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas) values ($1, $2, $3, $4, $5)`, [r.id, ana.id, ana.nombres, r.fecha, r.fecha === domingo ? 10 : 8])
    // Beto, solo los tres primeros días de su semana y los demás enteros.
    const falto = r.fecha >= semana.lunes && r.fecha <= semana.domingo && reportes.filter((x) => x.fecha >= semana.lunes && x.fecha < r.fecha).length >= 3
    if (r.fecha !== domingo && !falto) await base.query(`insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas) values ($1, $2, $3, $4, 8)`, [r.id, beto.id, beto.nombres, r.fecha])
  }
})

// ------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const contexto = await navegador.newContext({
    viewport,
    isMobile: viewport.width < 500,
    hasTouch: viewport.width < 500,
    deviceScaleFactor: 2,
    timezoneId: 'America/Lima',
    locale: 'es-PE',
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}
const abrir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
async function captura(de, nombre, opciones = { fullPage: true }) {
  // El botón de desarrollo de Next no es de la pantalla.
  await (de.page?.() ?? de).addStyleTag({ content: 'nextjs-portal { display: none }' })
  await de.screenshot({ path: `${CAPTURAS}/reglas-${nombre}.png`, ...opciones })
}
const ventana = (pagina) => pagina.locator('[role="dialog"]')
const cerrada = (pagina) => ventana(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
const valorDe = (pagina, titulo) => texto(pagina.locator('[data-reglas-de-hoy] [data-regla]', { hasText: titulo }).locator('[data-valor]'))
const guardadas = () => consulta(`select id, to_char(rige_desde, 'YYYY-MM-DD') rige_desde, recargo_descanso::float recargo, descanso_con_faltas, mes_incompleto, registrado_por from public.planilla_diaria_reglas order by orden`)

let planilla = null
try {
  // ------------------------------------------------ 1. Antes de guardar ninguna
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh)
  await abrir(pagina, '/planilla-diaria')
  const porEnviar = pagina.locator('[data-por-enviar]')
  const fila = (p) => porEnviar.locator('tr', { hasText: p.nombres })
  const dias = async (p) => {
    await fila(p).locator('[data-dias-de] summary').click()
    return texto(fila(p).locator('[data-dias-de]'))
  }
  const aviso = await texto(porEnviar.locator('[data-trabajo-en-descanso]'))
  comprobar(aviso.includes(ana.nombres) && !aviso.includes(beto.nombres) && /sin recargo/.test(aviso), `la planilla nombra a quien trabajó un domingo y dice que va sin recargo (${aviso})`)
  const anaAntes = await dias(ana)
  comprobar(/8 h ordinarias, trabajadas en domingo \(sin recargo\)/.test(anaAntes), 'y su renglón también lo dice')
  const betoAntes = await dias(beto)
  comprobar(betoAntes.includes(`${ddmm(semana.domingo)} · 8 h por domingo`), 'Beto, que faltó tres días de una semana, cobra ese domingo entero')
  await pagina.locator('[data-enviar-planilla]').click()
  comprobar(/sin recargo/.test(await texto(ventana(pagina).locator('[data-sin-recargo]'))), 'la ventana de enviar avisa que ese domingo va sin recargo')
  await ventana(pagina).getByRole('link', { name: 'Reglas de la planilla' }).click()
  await pagina.waitForURL((u) => u.pathname === PANTALLA, { timeout: 30000 })
  await pagina.locator('[data-reglas-de-hoy]').waitFor()
  comprobar(await pagina.locator('[data-sin-confirmar]').isVisible(), 'y su enlace lleva a las reglas, que dicen que falta confirmarlas con el contador')
  comprobar((await valorDe(pagina, 'Horas trabajadas')) === 'Sin recargo' && (await valorDe(pagina, 'quien faltó')) === 'Entero', 'con lo que se paga mientras tanto')
  comprobar((await texto(pagina.locator('nav a[aria-current="page"]'))).includes('Reglas de la planilla'), 'y están en su menú')
  await captura(pagina, 'sin-confirmar-1440')

  // ------------------------------------------------ 2. Guardarlas
  await pagina.locator('[data-cambiar-reglas]').click()
  const f = pagina.locator('[data-formulario-reglas]')
  await f.locator('#reglas-recargo').fill('100')
  comprobar(/S\/ 160\.00 \(100 % más\) y los S\/ 80\.00 de su domingo/.test(await texto(f.locator('[data-ejemplo-recargo]'))), `el ejemplo cambia con el número (${await texto(f.locator('[data-ejemplo-recargo]'))})`)
  await f.locator('input[name="descanso_con_faltas"][value="PROPORCIONAL"]').check()
  await f.locator('#reglas-desde').fill(desde)
  await captura(pagina, 'ventana-1440', { fullPage: false })
  // Un número que el navegador ya frena, mandado igual: lo rechaza el servidor y no se pierde lo escrito.
  await f.locator('#reglas-recargo').fill('300')
  await f.evaluate((el) => {
    el.noValidate = true
  })
  await f.getByRole('button', { name: 'Guardar' }).click()
  await f.locator('[role="alert"]').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/0 % a 200 %/.test(await texto(f.locator('[role="alert"]'))), `300 % no entra (${await texto(f.locator('[role="alert"]'))})`)
  comprobar(
    (await f.locator('#reglas-recargo').inputValue()) === '300' && (await f.locator('input[value="PROPORCIONAL"]').isChecked()) && (await f.locator('#reglas-desde').inputValue()) === desde,
    'y lo escrito sigue ahí',
  )
  // Primero desde una fecha que no llega: hasta entonces se paga igual, y la planilla no deja de avisar.
  await f.locator('#reglas-recargo').fill('100')
  await f.locator('#reglas-desde').fill(futura)
  await f.getByRole('button', { name: 'Guardar' }).click()
  await cerrada(pagina)
  comprobar((await texto(pagina.locator('main'))).includes(`Empiezan a regir el ${ddmm(futura)}`) && (await pagina.locator('[data-sin-confirmar]').count()) === 0, 'guardadas para más adelante, dice cuándo empiezan y ya no pide confirmarlas')
  comprobar((await valorDe(pagina, 'Horas trabajadas')) === 'Sin recargo', 'y que hoy se paga igual')
  await captura(pagina, 'solo-futura-1440')
  await abrir(pagina, '/planilla-diaria')
  const todavia = await texto(porEnviar.locator('[data-trabajo-en-descanso]'))
  comprobar(todavia.includes(ana.nombres) && todavia.includes(`rigen recién desde el ${ddmm(futura)}`), `la planilla sigue avisando que ese domingo va sin recargo (${todavia})`)
  await pagina.locator('[data-enviar-planilla]').click()
  comprobar((await texto(ventana(pagina).locator('[data-sin-recargo]'))).includes(`rigen recién desde el ${ddmm(futura)}`), 'y la ventana de enviar también')
  await ventana(pagina).getByRole('link', { name: 'Reglas de la planilla' }).click()
  await pagina.waitForURL((u) => u.pathname === PANTALLA, { timeout: 30000 })
  await pagina.locator('[data-cambiar-reglas]').click()
  await f.locator('#reglas-desde').fill(desde)
  comprobar((await texto(f.locator('[data-reemplaza]'))).includes(ddmm(futura)), 'con una fecha anterior, avisa que reemplazan a las que esperaban')
  await f.getByRole('button', { name: 'Guardar' }).click({ clickCount: 3, delay: 30 })
  await cerrada(pagina)
  const primeras = await guardadas()
  comprobar(primeras.length === 2, `tres toques guardan una sola vez (${primeras.length - 1})`)
  const g = primeras[1] ?? {}
  comprobar(g.rige_desde === desde && g.recargo === 100 && g.descanso_con_faltas === 'PROPORCIONAL' && g.mes_incompleto === 'CALENDARIO' && g.registrado_por === rrhhId, `quedaron como se eligieron, con quién las puso (${JSON.stringify(g)})`)
  comprobar((await valorDe(pagina, 'Horas trabajadas')) === 'Con 100 % de recargo' && (await valorDe(pagina, 'quien faltó')) === 'Según los días que fue', 'la pantalla ya las muestra')
  comprobar(/Reglas guardadas: rigen desde el/.test(await texto(pagina.locator('[data-aviso-reglas]'))), 'y dice que quedaron guardadas')
  comprobar((await pagina.locator('[data-sin-confirmar]').count()) === 0 && (await texto(pagina.locator('[data-cambiar-reglas]'))) === 'Cambiar las reglas', 'ya no pide confirmarlas')
  comprobar((await pagina.locator('[data-reglas-guardadas="vigente"]').count()) === 1, 'y quedan en los cambios guardados')
  await captura(pagina, 'guardadas-1440')
  // Las mismas otra vez no cambian nada: se dice, y no se guardan dos.
  await pagina.locator('[data-cambiar-reglas]').click()
  await f.locator('#reglas-desde').fill(desde)
  comprobar((await texto(f.locator('[data-reemplaza]'))).startsWith(`Reemplazan a las que rigen desde el ${ddmm(desde)}. Lo que falta enviar`), `con la fecha de las que rigen hoy, avisa que las reemplaza (${await texto(f.locator('[data-reemplaza]'))})`)
  await f.getByRole('button', { name: 'Guardar' }).click()
  await f.locator('[role="alert"]').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/ya son las que rigen/.test(await texto(f.locator('[role="alert"]'))) && (await guardadas()).length === 2, `las mismas no se guardan dos veces (${await texto(f.locator('[role="alert"]'))})`)
  await f.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)

  // ------------------------------------------------ 3. La planilla paga con ellas
  await abrir(pagina, '/rrhh/horas-extras')
  const extrasDeAna = await texto(pagina.locator('tr[data-extras]', { hasText: ana.nombres }))
  comprobar(/2 h al 100 %/.test(extrasDeAna) && extrasDeAna.includes('Pagarlas: S/ 40.00'), `las extras de ese domingo llevan el recargo mayor (${extrasDeAna})`)
  await abrir(pagina, '/planilla-diaria')
  comprobar((await porEnviar.locator('[data-trabajo-en-descanso]').count()) === 0, 'la planilla deja de avisar que falta el recargo')
  comprobar(/8 h ordinarias, trabajadas en domingo \(100 % de recargo\)/.test(await dias(ana)), 'el domingo de Ana va con 100 % de recargo')
  comprobar((await dias(beto)).includes(`${ddmm(semana.domingo)} · 4 h por domingo, según los días que fue`), 'y Beto, que fue 3 de 6 días, cobra 4 h de ese domingo')
  const leer = () =>
    como(rrhhId, async () =>
      (await base.query(`select trabajador_id, concepto, horas::float horas, to_char(fecha, 'YYYY-MM-DD') fecha from public.planilla_diaria_por_enviar() where trabajador_id = any($1::uuid[])`, [[ana.id, beto.id]])).rows,
    )
  const renglones = await leer()
  const deAna = renglones.filter((r) => r.trabajador_id === ana.id && r.concepto !== 'EXTRAS')
  const totalDeAna = deAna.reduce((n, r) => n + r.horas * 10 * (r.concepto === 'ORDINARIAS' && r.fecha === domingo ? 2 : 1), 0)
  comprobar((await texto(fila(ana).locator('td').last())).startsWith(soles(totalDeAna)), `y su total lo suma: ${soles(totalDeAna)} (${await texto(fila(ana).locator('td').last())})`)
  await captura(pagina, 'planilla-diaria-1440')
  await pagina.locator('[data-enviar-planilla]').click()
  comprobar((await ventana(pagina).locator('[data-sin-recargo]').count()) === 0, 'la ventana de enviar ya no avisa')
  await ventana(pagina).getByRole('button', { name: 'Enviar', exact: true }).click()
  await pagina.waitForURL((u) => /^\/planilla-diaria\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 })
  planilla = pagina.url().split('/').pop().split('?')[0]
  const [pagada] = await consulta(
    `select d.recargo_descanso::float recargo, d.monto::float monto, pp.total::float total from public.planilla_diaria_detalle d join public.planilla_diaria_personas pp on pp.id = d.persona_id
      where pp.planilla_id = $1 and pp.trabajador_id = $2 and d.fecha = $3 and d.concepto = 'ORDINARIAS'`,
    [planilla, ana.id, domingo],
  )
  comprobar(pagada?.recargo === 100 && pagada?.monto === 160 && pagada?.total === totalDeAna, `enviada, el renglón guarda el recargo y el monto (${JSON.stringify(pagada)})`)
  const suya = pagina.locator(`[data-persona*="${ana.nombres}"]`)
  await suya.first().waitFor({ timeout: 20000 })
  comprobar(/incluye S\/ 80\.00 de recargo por domingo o feriado/.test(await texto(suya)), 'la ficha de la planilla dice cuánto fue el recargo')
  await suya.locator('details summary').last().click()
  comprobar(/trabajadas en domingo \(100 % de recargo\)/.test(await texto(suya)), 'y en qué día')
  await captura(suya.first(), 'ficha-1440', {})
  await abrir(pagina, `/rrhh/costeo?mes=${mes}`)
  comprobar((await texto(pagina.locator(`[data-recargo="${codigo}"]`))).includes('S/ 80.00'), `el costeo del mes suma ese recargo a ${codigo} (${await texto(pagina.locator(`[data-recargo="${codigo}"]`))})`)
  const [{ del_codigo: delCodigo }] = await consulta(`select coalesce(sum(monto), 0)::float del_codigo from public.codigo_interno_lineas_recargo($1) where fecha = $2`, [codigo, domingo])
  comprobar(delCodigo === 80, `y el costo del código también (${delCodigo})`)

  // ------------------------------------------------ 4. Las siguientes
  await abrir(pagina, PANTALLA)
  const [{ pagado, siguiente }] = await como(rrhhId, async () =>
    (await base.query(`select to_char(d, 'YYYY-MM-DD') pagado, to_char(d + 1, 'YYYY-MM-DD') siguiente from public.planilla_diaria_ultimo_dia_pagado() d`)).rows,
  )
  await pagina.locator('[data-cambiar-reglas]').click()
  comprobar((await f.locator('#reglas-desde').getAttribute('min')) === siguiente && (await f.locator('#reglas-desde').inputValue()) >= siguiente, `la fecha no baja de lo ya pagado (${ddmm(pagado)})`)
  comprobar((await texto(f)).includes(`ya pagan hasta el ${ddmm(pagado)}`), 'y dice por qué')
  await f.locator('#reglas-recargo').fill('50')
  await f.locator('#reglas-desde').fill(pagado)
  await f.evaluate((el) => {
    el.noValidate = true
  })
  await f.getByRole('button', { name: 'Guardar' }).click()
  await f.locator('[role="alert"]').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/Ya hay planillas enviadas que pagan hasta el/.test(await texto(f.locator('[role="alert"]'))), `mandada igual, la base la rechaza (${await texto(f.locator('[role="alert"]'))})`)
  await f.locator('#reglas-desde').fill(futura)
  await f.getByRole('button', { name: 'Guardar' }).click()
  await cerrada(pagina)
  comprobar((await texto(pagina.locator('[data-reglas-proximas]'))).includes(`Desde el ${ddmm(futura)}`), 'las de más adelante se anuncian bajo las de hoy')
  comprobar((await valorDe(pagina, 'Horas trabajadas')) === 'Con 100 % de recargo', 'que siguen siendo las mismas')
  comprobar((await pagina.locator('[data-reglas-guardadas="futura"]').count()) === 1 && (await pagina.locator('[data-reglas-guardadas="vigente"]').count()) === 1, 'y en los cambios guardados cada una dice si rige')
  await captura(pagina, 'proximas-1440')
  await pagina.locator('[data-cambiar-reglas]').click()
  comprobar((await f.locator('#reglas-desde').inputValue()) === futura && /Reemplazan/.test(await texto(f.locator('[data-reemplaza]'))), 'con otras esperando, propone su fecha y avisa que las reemplaza')
  await f.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)
  comprobar(errores.filter((e) => !e.includes('400')).length === 0, `Recursos Humanos sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()

  // ------------------------------------------------ 5. Quien consulta y quien no entra
  for (const [clave, nombre] of [['gerencia', 'Gerencia'], ['tesoreria', 'Tesorería']]) {
    const s = await entrar(CUENTAS[clave])
    await abrir(s.pagina, '/planilla-diaria')
    await s.pagina.getByRole('main').getByRole('link', { name: 'Reglas de la planilla' }).click()
    await s.pagina.waitForURL((u) => u.pathname === PANTALLA, { timeout: 30000 })
    comprobar((await valorDe(s.pagina, 'Horas trabajadas')) === 'Con 100 % de recargo', `${nombre} llega desde la planilla diaria y ve las que rigen`)
    comprobar((await s.pagina.locator('[data-cambiar-reglas]').count()) === 0, 'sin el botón de cambiarlas')
    await captura(s.pagina, `${clave}-1440`)
    comprobar(s.errores.length === 0, `sin errores de consola${s.errores.length ? `: ${s.errores[0]}` : ''}`)
    await s.contexto.close()
  }
  for (const [clave, nombre] of [['contabilidad', 'Contabilidad'], ['porteria', 'Portería']]) {
    const s = await entrar(CUENTAS[clave])
    await abrir(s.pagina, PANTALLA)
    comprobar((await s.pagina.locator('[data-reglas-de-hoy]').count()) === 0 && s.pagina.url().includes('/sin-permiso'), `${nombre} no entra (${new URL(s.pagina.url()).pathname})`)
    await s.contexto.close()
  }
  const [{ id: adminId }] = await consulta(`select u.id from public.usuarios u join public.roles r on r.id = u.rol_id where r.codigo = 'ADMIN' and u.activo limit 1`)
  for (const [quien, nombre] of [[gerenciaId, 'Gerencia'], [await idDe(CUENTAS.tesoreria), 'Tesorería'], [adminId, 'el administrador']]) {
    const rechazo = await como(quien, () => base.query(`select public.planilla_diaria_guardar_reglas(gen_random_uuid(), $1, 0, 'ENTERO', 'CALENDARIO')`, [futura])).then(
      () => '',
      (e) => e.message,
    )
    comprobar(/permiso|puesto/i.test(rechazo), `ni ${nombre} las guarda llamando a la función (${rechazo.slice(0, 120)})`)
  }
  comprobar((await guardadas()).length === 3, 'y siguen siendo las tres de Recursos Humanos')

  // ------------------------------------------------ 6. En el teléfono
  {
    const s = await entrar(CUENTAS.rrhh, CELULAR)
    for (const [ruta, nombre] of [[PANTALLA, 'reglas'], ['/planilla-diaria', 'planilla-diaria'], [`/planilla-diaria/${planilla}`, 'ficha'], ['/rrhh/horas-extras', 'horas-extras'], [`/rrhh/costeo?mes=${mes}`, 'costeo']]) {
      await abrir(s.pagina, ruta)
      const ancho = await s.pagina.evaluate(() => document.documentElement.scrollWidth)
      comprobar(ancho <= 390, `${nombre} no se sale de costado en el teléfono (${ancho} px)`)
      if (nombre !== 'ficha') await captura(s.pagina, `${nombre}-390`)
    }
    await abrir(s.pagina, PANTALLA)
    await s.pagina.locator('[data-cambiar-reglas]').tap()
    await ventana(s.pagina).waitFor()
    const caja = await ventana(s.pagina).evaluate((d) => ({ sale: d.scrollWidth - d.clientWidth }))
    comprobar(caja.sale <= 0, `la ventana tampoco (${caja.sale} px)`)
    await captura(s.pagina, 'ventana-390', { fullPage: false })
    const guardar = s.pagina.locator('[data-formulario-reglas]').getByRole('button', { name: 'Guardar' })
    await guardar.scrollIntoViewIfNeeded()
    const lugar = await guardar.boundingBox()
    comprobar(lugar !== null && lugar.y + lugar.height <= CELULAR.height && lugar.height >= 44, `y se llega a «Guardar» con el dedo (${Math.round(lugar?.height ?? 0)} px de alto)`)
    await captura(s.pagina, 'ventana-abajo-390', { fullPage: false })
    await s.contexto.close()
  }
} finally {
  await navegador.close()
  // ------------------------------------------------ al terminar, todo como estaba
  const deLaPrueba = 'Prueba del banco: se deja anulada al terminar'
  if (planilla) await como(rrhhId, () => base.query('select public.anular_planilla_diaria($1, $2)', [planilla, deLaPrueba])).catch((e) => fallas.push(`no se anuló la planilla: ${e.message}`))
  await aMano(async () => {
    await base.query('delete from public.planilla_diaria_reglas')
    await base.query('update public.planillas_diarias set anulado_en = null, anulado_por = null, motivo_anulacion = null where id = any($1::uuid[])', [apartadas])
    await base.query(`update public.reportes_diarios set anulado_en = now(), anulado_por = $2, motivo_anulacion = $3 where id = any($1::uuid[])`, [reportes.map((r) => r.id), rrhhId, deLaPrueba])
  })
  await base.end()
}

if (fallas.length) {
  console.error(`\n${fallas.length} comprobaciones fallaron.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
