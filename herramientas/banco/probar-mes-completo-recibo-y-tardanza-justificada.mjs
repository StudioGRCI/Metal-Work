/**
 * Recorre con clic real los arreglos de planilla, tardanzas y pagos del personal
 * (punto 07 de la supervisión del 23/12/2026), con la cuenta de cada puesto
 * (nunca ADMIN):
 *
 *   1. Planilla diaria, RR. HH.: Ana no faltó el mes pasado y su total son 240 h
 *      (su remuneración entera), con sus domingos y feriados; trabajó un domingo
 *      y la pantalla dice que va sin recargo. Carla cobra con recibo por
 *      honorarios: no entra y la pantalla la nombra con sus horas.
 *   2. Horas extras: las de Carla van aparte y solo se reservan. Al cargar su
 *      recibo, la ventana dice las que esperan y lo que valen, y una casilla las
 *      suma al monto y las deja anotadas con él; a Contabilidad, que carga el que
 *      falta, solo las horas. Gerencia lo ve al aprobar, y si el recibo se anula
 *      las ofrece el siguiente. En Permisos, en
 *      Tardanzas y en su hoja no se le promete ningún descuento de la planilla.
 *   3. Tardanzas: Ana tenía permiso un día que llegó tarde. RR. HH. la justifica
 *      con su motivo: la marca queda con su hora, deja de contar, y su hoja y la
 *      asistencia lo dicen. Gerencia la ve sin botón.
 *   4. Asistencia: anular la marca de un día pasado avisa que ya no se vuelve a
 *      marcar.
 *   5. Personal: la remuneración y el costo ya puestos no se vacían, ni saltando
 *      el aviso del navegador.
 *   6. Planillas del mes: sin dólares ni meses futuros; la creada por error se
 *      quita mientras no tiene personas y se puede crear otra vez.
 *   7. Administración no puede quitar planillas ni justificar tardanzas.
 *
 * Necesita las cuentas `*.local@metalwork.test` de RR. HH., Gerencia,
 * Administración, Contabilidad y Portería. Las personas y sus horas del mes pasado las crea el script,
 * inventadas y distintas en cada corrida; al terminar deja todo anulado para no
 * colarse en las otras sondas. Variables: BANCO_CLAVE, BASE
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
  administracion: process.env.ADMINISTRACION ?? 'administracion.local@metalwork.test',
  contabilidad: process.env.CONTABILIDAD ?? 'contabilidad.local@metalwork.test',
  porteria: process.env.PORTERIA ?? 'porteria.local@metalwork.test',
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
const texto = async (localizador) => limpio(await localizador.first().innerText({ timeout: 15000 }).catch(() => ''))
const ddmm = (dia) => dia.split('-').reverse().join('/')

// ------------------------------------------------ los datos de la prueba
const sello = Date.now().toString().slice(-6)
const ana = { id: crypto.randomUUID(), nombres: `Ana ${sello}`, apellidos: 'Prueba Completa', dni: `6${sello}1` }
const carla = { id: crypto.randomUUID(), nombres: `Carla ${sello}`, apellidos: 'Prueba Recibo', dni: `6${sello}2` }
const [{ id: rrhhId }] = await consulta('select id from public.usuarios where correo = $1', [CUENTAS.rrhh])
const [{ id: gerenciaId }] = await consulta('select id from public.usuarios where correo = $1', [CUENTAS.gerencia])
const [{ mes, desde, hasta, ayer, este_mes: esteMes, mes_que_viene: mesQueViene }] = await consulta(`
  select to_char(m - interval '1 month', 'YYYY-MM') mes, to_char(m - interval '1 month', 'YYYY-MM-DD') desde, to_char(m - interval '1 day', 'YYYY-MM-DD') hasta,
         to_char(h - 1, 'YYYY-MM-DD') ayer, to_char(m, 'YYYY-MM-DD') este_mes, to_char(m + interval '1 month', 'YYYY-MM-DD') mes_que_viene
    from (select h, date_trunc('month', h) m from (select (now() at time zone 'America/Lima')::date h) a) b`)
const [{ ruc }] = await consulta(`select '10${carla.dni}' || d ruc from generate_series(0, 9) d where public.ruc_es_valido('10${carla.dni}' || d) limit 1`)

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
// La ficha, la remuneración, el costo y el recibo entran por las funciones, con la sesión de RR. HH.
await como(rrhhId, async () => {
  for (const p of [ana, carla]) {
    await base.query(
      `select public.rrhh_guardar_trabajador($1, $2, $3, $4, 'Soldador', null, '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', $5, null)`,
      [p.id, p.nombres, p.apellidos, p.dni, `191-${p.dni}`],
    )
    await base.query('select public.rrhh_guardar_remuneracion_trabajador($1, 2400)', [p.id])
    await base.query('select public.rrhh_guardar_costo_trabajador($1, 3200)', [p.id])
  }
  await base.query(`select public.rrhh_guardar_rxh_trabajador($1, $2, 1200, 'QUINCENAL', false, true)`, [carla.id, ruc])
})
// Las horas del mes pasado se ponen a mano, ya validadas: Supervisión solo registra los últimos días.
// Desde el lunes de la semana en que empieza: el descanso del primer domingo lo da esa semana.
await base.query('begin')
await base.query('set local session_replication_role = replica')
await base.query(`update public.trabajadores set fecha_ingreso = ($2::date - interval '2 months')::date where id = any($1::uuid[])`, [[ana.id, carla.id], desde])
const reportes = await consulta(
  `with dias as (select gen_random_uuid() id, d::date dia from generate_series(date_trunc('week', $1::date)::date, $2::date, interval '1 day') d
                  where public.es_laborable(d::date) or d::date = (select min(x)::date from generate_series($1::date + 7, $2::date, interval '1 day') x where extract(isodow from x) = 7)),
        r as (insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por, visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
              select id, dia, 'PLANTA', 'Prueba del banco ${sello}', 'Trabajo del día, para la prueba.', $3, $3, now(), $4, now() from dias returning id, fecha)
   select id, to_char(fecha, 'YYYY-MM-DD') fecha, extract(isodow from fecha) = 7 as domingo from r order by fecha`,
  [desde, hasta, gerenciaId, rrhhId],
)
const delMes = reportes.filter((r) => r.fecha >= desde)
for (const r of reportes) {
  const i = delMes.indexOf(r)
  // Ana, todos los días y el domingo; Carla, los cinco primeros, y el segundo con dos horas de más.
  await base.query(`insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas) values ($1, $2, $3, $4, 8)`, [r.id, ana.id, ana.nombres, r.fecha])
  if (i >= 0 && i < 5) await base.query(`insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas) values ($1, $2, $3, $4, $5)`, [r.id, carla.id, carla.nombres, r.fecha, i === 1 ? 10 : 8])
}
await base.query('commit')
const domingo = reportes.find((r) => r.domingo).fecha
const deTaller = delMes.filter((r) => !r.domingo).map((r) => r.fecha)
// Tres llegadas tarde de Ana; la segunda, con permiso ese día. Y su ingreso de ayer, para la ventana de anular.
const marcas = {}
for (const [i, dia] of deTaller.slice(0, 3).entries()) {
  const [{ id }] = await consulta(
    `insert into public.asistencias (trabajador_id, fecha, tipo, hora, tardanza_minutos, es_tardanza, registrado_por) values ($1, $2, 'INGRESO', '08:40', 40, true, $3) returning id`,
    [ana.id, dia, rrhhId],
  )
  marcas[i] = { id, dia }
}
// Carla, que cobra con recibo, también llegó tarde tres veces y pidió un permiso.
const marcasDeCarla = []
for (const dia of deTaller.slice(0, 3)) {
  const [{ id }] = await consulta(
    `insert into public.asistencias (trabajador_id, fecha, tipo, hora, tardanza_minutos, es_tardanza, registrado_por) values ($1, $2, 'INGRESO', '08:40', 40, true, $3) returning id`,
    [carla.id, dia, rrhhId],
  )
  marcasDeCarla.push(id)
}
const [{ id: permisoDeCarla }] = await consulta(
  `insert into public.permisos_personal (trabajador_id, fecha, horas, motivo, registrado_por) values ($1, $2, 2, $3, $4) returning id`,
  [carla.id, deTaller[2], `Trámite personal ${sello}`, rrhhId],
)
const [{ id: marcaDeAyer }] = await consulta(
  `insert into public.asistencias (trabajador_id, fecha, tipo, hora, tardanza_minutos, es_tardanza, registrado_por) values ($1, $2, 'INGRESO', '08:00', 0, false, $3) returning id`,
  [ana.id, ayer, rrhhId],
)
const motivoDelPermiso = `Cita médica en EsSalud ${sello}`
const [{ id: permiso }] = await consulta(`insert into public.permisos_personal (trabajador_id, fecha, horas, motivo, registrado_por) values ($1, $2, 1, $3, $4) returning id`, [
  ana.id,
  marcas[1].dia,
  motivoDelPermiso,
  rrhhId,
])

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
    acceptDownloads: true,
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
const captura = (pagina, nombre, opciones = { fullPage: true }) => pagina.screenshot({ path: `${CAPTURAS}/p07-${nombre}.png`, ...opciones })
const ventana = (pagina) => pagina.locator('[role="dialog"]')
const cerrada = (pagina) => ventana(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
const sinDesborde = async (pagina, nombre) => {
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `${nombre} no se sale de costado en el teléfono (${ancho} px)`)
}

const rrhh = await entrar(CUENTAS.rrhh)
{
  // ------------------------------------------------ 1. La planilla diaria
  const { pagina } = rrhh
  await abrir(pagina, '/planilla-diaria')
  const porEnviar = pagina.locator('[data-por-enviar]')
  const filaAna = porEnviar.locator('tr', { hasText: ana.nombres })
  const resumido = await texto(filaAna.locator('[data-dias-de] summary'))
  await filaAna.locator('[data-dias-de] summary').click()
  const deAna = await texto(filaAna)
  const [suma] = await como(rrhhId, async () =>
    (
      await base.query(
        `select sum(horas) filter (where fecha between $2 and $3 and concepto in ('ORDINARIAS', 'DESCANSO') and not (dia_de_descanso and concepto = 'ORDINARIAS'))::float mes,
                count(*) filter (where concepto = 'DESCANSO' and fecha between $2 and $3)::int descansos,
                sum(horas) filter (where fecha = $4 and concepto = 'ORDINARIAS')::float domingo
           from public.planilla_diaria_por_enviar() where trabajador_id = $1`,
        [ana.id, desde, hasta, domingo],
      )
    ).rows,
  )
  comprobar(suma.mes === 240, `Ana no faltó en ${mes}: 240 h, su remuneración entera (${suma.mes} h, con ${suma.descansos} domingos y feriados)`)
  comprobar(suma.domingo === 8, `y el domingo que trabajó va aparte, 8 h (${suma.domingo})`)
  comprobar(/ordinarias · .* de domingos y feriados/.test(resumido), `con el mes entero, su fila va resumida (${resumido})`)
  comprobar(/por domingo/.test(deAna), `la fila de Ana dice cuáles son sus domingos (${deAna.slice(0, 160)}…)`)
  const avisoDescanso = await texto(porEnviar.locator('[data-trabajo-en-descanso]'))
  comprobar(avisoDescanso.includes(ana.nombres) && /recargo/.test(avisoDescanso), `y la pantalla dice que trabajó un domingo, sin recargo todavía (${avisoDescanso})`)
  const fuera = await texto(porEnviar.locator('[data-fuera-por-recibo]'))
  // Sus cinco días de 8 h y el domingo o feriado de esas semanas, que tampoco le paga la planilla.
  const [{ horas: deCarla }] = await consulta(
    `select 40 + 8 * count(*)::int horas from public.dias_sin_taller(date_trunc('week', $1::date)::date, date_trunc('week', $2::date)::date + 6)`,
    [deTaller[0], deTaller[4]],
  )
  comprobar(fuera.includes(carla.nombres) && fuera.includes(`${deCarla} h`), `Carla cobra con recibo: no entra y se dice con sus ${deCarla} h (${fuera.slice(0, 200)})`)
  comprobar((await porEnviar.locator('table').filter({ hasText: carla.nombres }).count()) === 0, 'y no está en la lista de lo que se envía')
  await filaAna.locator('[data-dias-de] summary').click()
  await captura(pagina, 'planilla-diaria-1440')

  // ------------------------------------------------ 2. Las horas extras
  await abrir(pagina, '/rrhh/horas-extras')
  const suyas = pagina.locator('[data-extras-con-recibo]')
  const filaCarla = suyas.locator('tr[data-extras]', { hasText: carla.nombres })
  comprobar((await filaCarla.count()) === 1, 'las extras de Carla van en su propia tarjeta')
  comprobar((await pagina.locator('[data-por-decidir]').getByText(carla.nombres).count()) === 0, 'y no entre las que se pagan en la planilla')
  comprobar((await filaCarla.locator('[data-decidir="PAGAR"]').count()) === 0 && (await filaCarla.getByRole('button', { name: /Reservar/ }).count()) === 1, 'solo se pueden reservar')
  await captura(pagina, 'horas-extras-1440')

  // ------------------------------------------------ 2b. Su recibo dice las extras que nadie sumó
  const conExtras = deTaller[1]
  await abrir(pagina, '/rrhh/recibos-por-honorarios')
  await pagina.locator('[data-cargar-rxh]').click()
  const recibo = ventana(pagina)
  await recibo.locator('select[name="trabajador_id"]').selectOption(carla.id)
  comprobar((await recibo.locator('input[name="desde"]').inputValue()) !== '', 'al elegir a la persona, el periodo se propone')
  await recibo.locator('input[name="desde"]').fill(desde)
  await recibo.locator('input[name="hasta"]').fill(hasta)
  const extras = recibo.locator('[data-por-sumar]')
  const casilla = extras.locator('input[type="checkbox"]')
  const monto = recibo.locator('input[name="monto"]')
  const dicen = await texto(extras)
  comprobar(/Tiene S\/ 25[.,]00 por sumar/.test(dicen) && /2 h extras del/.test(dicen), `la ventana dice sus 2 h extras y lo que valen (${dicen})`)
  comprobar((await monto.inputValue()) === '1200' && (await recibo.locator('input[name="suma"]').count()) === 0, 'sin marcar, propone el monto fijo y no anota nada')
  await casilla.check()
  comprobar((await monto.inputValue()) === '1225' && (await recibo.locator('input[name="suma"]').count()) === 1, `marcada, el monto las suma (${await monto.inputValue()})`)
  await captura(pagina, 'recibo-por-sumar-1440', {})
  await monto.fill('1200')
  comprobar(/es solo su fijo: no lleva lo que marcaste/.test(await texto(extras)), 'con el fijo tal cual, dice que no lleva lo que se marcó')
  await monto.fill('1210')
  comprobar(/no llega a su fijo más lo que suma/.test(await texto(extras)), 'y si el monto escrito no llega, también')
  await casilla.uncheck()
  await monto.fill('1225')
  comprobar(/ya pasa su fijo en lo que tiene por sumar/.test(await texto(extras)), 'sin la marca y con el monto que las lleva, avisa que se sumarían otra vez')
  await casilla.check()
  await recibo.locator('input[name="hasta"]').fill(desde)
  comprobar(conExtras > desde && (await texto(extras)) === '' && (await casilla.count()) === 0, `un recibo que termina antes no las ofrece (son del ${conExtras})`)
  await recibo.locator('input[name="hasta"]').fill(hasta)
  comprobar((await casilla.count()) === 1 && !(await casilla.isChecked()), 'y al volver al día de antes, las ofrece sin marcar: hay que marcarlas otra vez')
  await recibo.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)

  // ------------------------------------------------ 2c. A Carla no se le promete un descuento de la planilla
  await abrir(pagina, '/rrhh/permisos')
  await pagina.locator(`[data-descontar="${permisoDeCarla}"]`).first().click()
  const promete = await texto(ventana(pagina))
  comprobar(/Cobra con recibo por honorarios/.test(promete) && !/próxima planilla/.test(promete), `descontar su permiso no promete restarlo en la planilla (${promete.slice(0, 260)})`)
  await captura(pagina, 'permiso-con-recibo-1440', {})
  await ventana(pagina).getByRole('button', { name: 'Cancelar' }).click()
  await abrir(pagina, `/rrhh/tardanzas?mes=${mes}`)
  const enTardanzas = await texto(pagina.locator(`tr[data-tardanzas="${carla.id}"]`))
  comprobar(/Cobra con recibo: no se le resta/.test(enTardanzas), `Tardanzas lo dice en su fila (${enTardanzas})`)
  await abrir(pagina, `/rrhh/personal/${carla.id}?mes=${mes}`)
  const cifras = await texto(pagina.locator('[data-cifras-hoja]'))
  comprobar(/cobra con recibo: no se le resta/.test(cifras) && !/se descuenta/.test(cifras), `y su hoja también (${cifras.slice(0, 160)})`)
  await captura(pagina, 'hoja-con-recibo-1440')
}
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.contabilidad)
  await abrir(pagina, '/rrhh/recibos-por-honorarios')
  await pagina.locator('[data-cargar-rxh]').click()
  const recibo = ventana(pagina)
  await recibo.locator('select[name="trabajador_id"]').selectOption(carla.id)
  await recibo.locator('input[name="desde"]').fill(desde)
  await recibo.locator('input[name="hasta"]').fill(hasta)
  const dicen = await texto(recibo.locator('[data-por-sumar]'))
  comprobar(/2 h extras/.test(dicen) && !/S\//.test(dicen) && /Pregunta a Recursos Humanos/.test(dicen), `Contabilidad ve las horas, no lo que valen (${dicen})`)
  comprobar(errores.length === 0, `Contabilidad sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

{
  // ------------------------------------------------ 2d. El recibo que las suma las deja anotadas; el que no, no
  const { pagina } = rrhh
  const numero = `E001-${sello}`
  await abrir(pagina, '/rrhh/recibos-por-honorarios')
  await pagina.locator('[data-cargar-rxh]').click()
  const recibo = ventana(pagina)
  await recibo.locator('select[name="trabajador_id"]').selectOption(carla.id)
  await recibo.locator('input[name="numero"]').fill(numero)
  await recibo.locator('input[name="desde"]').fill(desde)
  await recibo.locator('input[name="hasta"]').fill(hasta)
  await recibo.locator('[data-por-sumar] input[type="checkbox"]').check()
  await recibo.locator('input[type="file"]').setInputFiles({ name: 'recibo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n') })
  await recibo.locator('button[type="submit"]').click()
  await cerrada(pagina)
  const [cargado] = await consulta(
    `select x.id, x.monto_bruto::float8 monto, (select sum(d.horas)::float8 from public.horas_extras_decisiones d where d.rxh_personal_id = x.id and d.anulado_en is null) horas
       from public.rxh_personal x where x.trabajador_id = $1 and x.anulado_en is null`,
    [carla.id],
  )
  comprobar(cargado?.monto === 1225 && cargado.horas === 2, `en la base, el recibo va por 1225 y lleva sus 2 h extras (${JSON.stringify(cargado)})`)
  await abrir(pagina, '/rrhh/horas-extras')
  comprobar((await pagina.locator('[data-extras-con-recibo]').getByText(carla.nombres).count()) === 0, 'sus extras ya no esperan')
  const decidida = pagina.locator('li').filter({ hasText: carla.nombres })
  comprobar((await texto(decidida)).includes(`va en su recibo ${numero}`) && (await decidida.getByRole('button', { name: /Anular/ }).count()) === 0, `«Lo decidido» nombra el recibo y no ofrece anularla suelta (${await texto(decidida)})`)
  await captura(pagina, 'extras-en-su-recibo-1440')
  const g = await entrar(CUENTAS.gerencia)
  await abrir(g.pagina, '/rrhh/recibos-por-honorarios')
  const paraGerencia = await texto(g.pagina.locator('li, tr').filter({ hasText: numero }).locator('[data-lleva-sumado]'))
  comprobar(/suma 2 h extras/.test(paraGerencia), `Gerencia ve que el recibo suma 2 h extras (${paraGerencia})`)
  await g.contexto.close()
  // Anulado el recibo, siguen decididas como pagadas y esperan al que las sume; ahora sí se puede anular la decisión.
  await como(rrhhId, () => base.query('select public.rrhh_anular_rxh_personal($1, $2)', [cargado.id, 'Prueba del banco: el recibo se cargó mal.']))
  await abrir(pagina, '/rrhh/horas-extras')
  const otraVez = await texto(decidida)
  comprobar(otraVez.includes(`el recibo ${numero} se anuló: espera al que la sume`) && (await decidida.getByRole('button', { name: /Anular/ }).count()) === 1, `anulado el recibo, esperan al siguiente (${otraVez})`)
  await abrir(pagina, '/rrhh/recibos-por-honorarios')
  await pagina.locator('[data-cargar-rxh]').click()
  await recibo.locator('select[name="trabajador_id"]').selectOption(carla.id)
  await recibo.locator('input[name="hasta"]').fill(hasta)
  comprobar(/2 h extras del/.test(await texto(recibo.locator('[data-por-sumar]'))), 'y el recibo siguiente las vuelve a ofrecer')
  await recibo.getByRole('button', { name: 'Cancelar' }).click()
  await cerrada(pagina)
}

{
  // ------------------------------------------------ 3. Tardanzas
  const { pagina } = rrhh
  await abrir(pagina, `/rrhh/tardanzas?mes=${mes}`)
  const resumenDeAna = pagina.locator(`tr[data-tardanzas="${ana.id}"]`)
  const antes = await texto(resumenDeAna)
  comprobar(/120[.,]00/.test(antes), `con tres tardanzas Ana tiene descuento: 5 % de 2,400 (${antes})`)
  const aviso = await texto(pagina.locator('main [data-por-justificar]'))
  comprobar(/permiso/.test(aviso), `la pantalla avisa que hay tardanzas de días con permiso (${aviso})`)
  const marca = marcas[1]
  const fila = pagina.locator(`[data-llegada="${marca.id}"]`)
  comprobar((await texto(fila)).includes(motivoDelPermiso), `y muestra el permiso de ese día (${await texto(fila)})`)
  await captura(pagina, 'tardanzas-1440')
  await pagina.locator(`[data-justificar="${marca.id}"]`).click()
  await ventana(pagina).waitFor()
  const motivo = await ventana(pagina).locator('textarea[name="motivo"]').inputValue()
  comprobar(motivo.includes(motivoDelPermiso), `la ventana propone el permiso como motivo (${motivo})`)
  comprobar(/confirma que era para entrar más tarde/.test(await texto(ventana(pagina).locator('[data-confirma-el-permiso]'))), 'y pide confirmar que el permiso era para entrar más tarde')
  await captura(pagina, 'tardanzas-ventana-1440', {})
  await ventana(pagina).getByRole('button', { name: 'Justificar', exact: true }).click()
  await cerrada(pagina)
  const [enBase] = await consulta(
    `select es_tardanza, tardanza_minutos::int minutos, to_char(hora, 'HH24:MI') hora, (select motivo from public.tardanzas_justificadas j where j.id = a.id) motivo, tardanza_justificada_por quien, tardanza_justificada_en is not null justificada from public.asistencias a where id = $1`,
    [marca.id],
  )
  comprobar(
    enBase.justificada && enBase.quien === rrhhId && enBase.motivo === motivo && enBase.hora === '08:40' && enBase.minutos === 40,
    `en la base queda justificada con quién y por qué, y la marca con su hora (${JSON.stringify(enBase)})`,
  )
  comprobar(enBase.es_tardanza === false, 'y ya no cuenta como tardanza')
  const dicho = await texto(pagina.locator('[data-cada-tardanza] [role="status"]'))
  comprobar(dicho.includes(ana.nombres) && dicho.includes(ddmm(marca.dia)), `la tarjeta dice de quién y de qué día (${dicho})`)
  const [porteria] = await consulta('select id from public.usuarios where correo = $1', [CUENTAS.porteria])
  const ve = await como(porteria.id, async () => (await base.query(`select (select count(*)::int from public.asistencias where id = $1) marca, (select count(*)::int from public.tardanzas_justificadas) motivos`, [marca.id])).rows[0])
  comprobar(ve.marca === 1 && ve.motivos === 0, `Portería ve la marca y no el motivo (${JSON.stringify(ve)})`)
  const despues = await texto(resumenDeAna)
  comprobar(!/120[.,]00/.test(despues) && /Le falta 1/.test(despues), `con dos, Ana ya no tiene descuento (${despues})`)
  await pagina.locator('[data-justificadas] summary').click()
  comprobar((await texto(fila)).includes('Justificada'), `la justificada queda a la vista en su pliegue (${await texto(fila)})`)
  await captura(pagina, 'tardanzas-justificada-1440')

  await abrir(pagina, `/rrhh/personal/${ana.id}?mes=${mes}`)
  const hoja = await texto(pagina.locator('main'))
  comprobar(hoja.includes('Justificada') && hoja.includes(motivoDelPermiso), 'la hoja de Ana dice que esa tardanza está justificada y por qué')
  await captura(pagina, 'hoja-1440')
  const pdf = await rrhh.contexto.request.get(`${BASE}/rrhh/personal/${ana.id}/perfil?formato=pdf&periodo=mes&fecha=${desde}`)
  comprobar(pdf.ok() && (pdf.headers()['content-type'] ?? '').includes('pdf'), `y su hoja sale en PDF (${pdf.status()})`)

  await abrir(pagina, `/rrhh/asistencia?fecha=${marca.dia}`)
  comprobar((await texto(pagina.locator('main'))).includes('justificada'), 'la asistencia de ese día también')

  // ------------------------------------------------ 4. Anular la marca de un día pasado
  await abrir(pagina, `/rrhh/asistencia?fecha=${ayer}`)
  const filaDeAyer = pagina.locator('li, tr').filter({ hasText: ana.nombres }).last()
  await filaDeAyer.getByRole('button', { name: /^Anular/ }).first().click()
  const dice = await texto(ventana(pagina))
  comprobar(/no se podrá volver a marcar/.test(dice) && !/después se puede volver a marcar/.test(dice), `anular la de ayer avisa que ya no se vuelve a marcar (${dice.slice(0, 220)})`)
  await captura(pagina, 'anular-marca-1440', {})
  await ventana(pagina).getByRole('button', { name: 'Cancelar' }).click()
}

{
  // ------------------------------------------------ 5. Personal: los montos no se vacían
  const { pagina } = rrhh
  await abrir(pagina, '/rrhh/personal')
  await pagina.getByRole('button', { name: new RegExp(`Corregir la ficha de .*${ana.nombres}`, 'i') }).first().click()
  const campo = ventana(pagina).locator('input[name="remuneracion_mensual"]')
  comprobar((await campo.inputValue()).replace(/[^\d.]/g, '').startsWith('2400'), `la ventana trae su remuneración (${await campo.inputValue()})`)
  comprobar((await campo.getAttribute('required')) !== null && (await ventana(pagina).locator('input[name="costo_mensual"]').getAttribute('required')) !== null, 'la remuneración y el costo ya puestos son obligatorios')
  await campo.fill('')
  // Una pestaña vieja, o quien salte el aviso del navegador: lo dice la acción.
  await campo.evaluate((c) => c.removeAttribute('required'))
  await ventana(pagina).getByRole('button', { name: /Guardar/ }).click()
  const rechazo = await texto(ventana(pagina).getByRole('alert'))
  comprobar(/no se puede dejar vacía/.test(rechazo), `vaciarla se rechaza y se dice qué hacer (${rechazo})`)
  await captura(pagina, 'personal-remuneracion-1440', {})
  const [{ sigue }] = await consulta(`select remuneracion_mensual::int sigue from public.trabajador_remuneraciones where trabajador_id = $1`, [ana.id])
  comprobar(sigue === 2400, `en la base sigue la suya (${sigue})`)
}

{
  // ------------------------------------------------ 6. Las planillas del mes
  const { pagina } = rrhh
  const cuantas = async () => (await consulta(`select id, moneda from public.planillas where tipo = 'TALLER' and periodo = $1`, [esteMes]))
  comprobar((await cuantas()).length === 0, 'la prueba parte sin planilla de taller de este mes')
  await abrir(pagina, '/rrhh')
  const seccion = pagina.locator('details', { hasText: 'Crear planilla del mes' }).first()
  if (!(await pagina.locator('#pl-periodo').isVisible())) await seccion.locator('summary').first().click()
  comprobar((await pagina.locator('#pl-moneda').count()) === 0, 'crear la planilla ya no pregunta la moneda')
  await pagina.locator('#pl-tipo').selectOption('TALLER')
  const crear = seccion.getByRole('button', { name: /^Crear/ })
  await pagina.locator('#pl-periodo').fill(mesQueViene)
  comprobar(await pagina.locator('#pl-periodo').evaluate((c) => c.validity.rangeOverflow), 'un mes que no empezó no pasa el campo')
  await pagina.locator('#pl-periodo').evaluate((c) => c.removeAttribute('max'))
  await crear.click()
  const futuro = await texto(seccion.getByRole('alert'))
  comprobar(/mes/.test(futuro) && (await consulta(`select 1 from public.planillas where periodo = $1`, [mesQueViene])).length === 0, `y la acción también lo rechaza (${futuro})`)
  for (const vez of [1, 2]) {
    await pagina.locator('#pl-tipo').selectOption('TALLER')
    await pagina.locator('#pl-periodo').fill(esteMes)
    await crear.click()
    const quitar = pagina.locator('[data-quitar-planilla]').first()
    await quitar.waitFor({ timeout: 20000 })
    const [creada] = await cuantas()
    if (vez === 2) comprobar((await pagina.getByText(/^Se quitó la planilla/).count()) === 0, 'crear la siguiente se lleva el aviso de la quitada')
    comprobar(creada?.moneda === 'PEN', `${vez === 1 ? 'se crea' : 'se vuelve a crear'} la de este mes, en soles`)
    if (vez === 1) {
      await captura(pagina, 'planillas-1440')
      await crear.click()
      const repetida = await texto(seccion.getByRole('alert'))
      comprobar(/Ya hay/.test(repetida), `repetirla dice que ya está (${repetida})`)
    }
    await pagina.locator(`[data-quitar-planilla="${creada.id}"]`).click()
    if (vez === 1) await captura(pagina, 'planillas-quitar-1440', {})
    await ventana(pagina).getByRole('button', { name: 'Quitar planilla' }).click()
    await cerrada(pagina)
    await pagina.locator(`[data-planilla="${creada.id}"]`).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    comprobar((await cuantas()).length === 0, 'y se quita con su botón')
    const dicho = await texto(pagina.getByText(/^Se quitó la planilla de taller/))
    comprobar(dicho !== '', `la pantalla lo dice (${dicho})`)
    comprobar((await seccion.getByRole('status').filter({ hasText: /crea/i }).count()) === 0, 'y ya no dice que se creó')
  }
  const conGente = await consulta(`select p.id from public.planillas p where exists (select 1 from public.planilla_personas d where d.planilla_id = p.id)`)
  let sinBoton = true
  for (const p of conGente) if (await pagina.locator(`[data-quitar-planilla="${p.id}"]`).count()) sinBoton = false
  comprobar(sinBoton, `las que ya tienen personas no se pueden quitar (${conGente.length} en la base)`)
  comprobar(rrhh.errores.length === 0, `RR. HH. sin errores de consola${rrhh.errores.length ? `: ${rrhh.errores[0]}` : ''}`)
  await rrhh.contexto.close()
}

// ------------------------------------------------ en el teléfono
{
  const { pagina, contexto } = await entrar(CUENTAS.rrhh, CELULAR)
  for (const [ruta, nombre] of [
    ['/planilla-diaria', 'planilla-diaria'],
    ['/rrhh/horas-extras', 'horas-extras'],
    [`/rrhh/tardanzas?mes=${mes}`, 'tardanzas'],
    [`/rrhh/personal/${ana.id}?mes=${mes}`, 'hoja'],
    ['/rrhh', 'planillas'],
  ]) {
    await abrir(pagina, ruta)
    await sinDesborde(pagina, nombre)
    await captura(pagina, `${nombre}-390`)
  }
  await contexto.close()
}

// ------------------------------------------------ 7. Quien consulta
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia)
  await abrir(pagina, `/rrhh/tardanzas?mes=${mes}`)
  comprobar((await pagina.locator('[data-llegada]').count()) > 0 && (await pagina.locator('[data-justificar]').count()) === 0, 'Gerencia ve cada llegada tarde sin el botón de justificar')
  await abrir(pagina, '/planilla-diaria')
  comprobar((await pagina.locator('[data-enviar-planilla]').count()) === 0, 'y la planilla diaria sin enviar')
  comprobar(errores.length === 0, `Gerencia sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.administracion)
  await abrir(pagina, `/rrhh/tardanzas?mes=${mes}`)
  comprobar((await pagina.locator('[data-justificar]').count()) === 0, 'Administración tampoco justifica')
  await contexto.close()
  const [{ id: administracionId }] = await consulta('select id from public.usuarios where correo = $1', [CUENTAS.administracion])
  const rechazo = await como(administracionId, () => base.query(`select public.rrhh_justificar_tardanza($1, 'No debería poder justificarla')`, [marcas[0].id])).then(
    () => '',
    (e) => e.message,
  )
  comprobar(rechazo !== '', `ni llamando a la función (${rechazo})`)
}

await navegador.close()

// ------------------------------------------------ al terminar, lo de la prueba deja de contar
const deLaPrueba = 'Prueba del banco: se deja anulado al terminar'
await como(rrhhId, () => base.query('select public.rrhh_anular_permiso($1, $2)', [permiso, deLaPrueba])).catch((e) => fallas.push(`no se anuló el permiso: ${e.message}`))
await como(rrhhId, () => base.query('select public.rrhh_anular_permiso($1, $2)', [permisoDeCarla, deLaPrueba])).catch((e) => fallas.push(`no se anuló el permiso de Carla: ${e.message}`))
for (const id of [marcaDeAyer, ...marcasDeCarla, ...Object.values(marcas).map((m) => m.id)]) {
  await como(rrhhId, () => base.query('select public.anular_asistencia($1, $2)', [id, deLaPrueba])).catch((e) => fallas.push(`no se anuló la marca: ${e.message}`))
}
await base.query('begin')
await base.query('set local session_replication_role = replica')
await base.query(`update public.reportes_diarios set anulado_en = now(), anulado_por = $2, motivo_anulacion = $3 where id = any($1::uuid[])`, [reportes.map((r) => r.id), rrhhId, deLaPrueba])
await base.query('commit')
await base.end()

if (fallas.length) {
  console.error(`\n${fallas.length} comprobaciones fallaron.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
