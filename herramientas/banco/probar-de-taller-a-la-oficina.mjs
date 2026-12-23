/**
 * Clic real sobre lo que pasa cuando alguien cambia de cómo cobra (punto 07 de
 * la supervisión del 23/12/2026, migraciones 20270107100000, 20270107125000 y 20270107140000),
 * con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Julia era del taller y pasó a la oficina a mitad del mes pasado. Pagos de
 *      la oficina no le cuenta los días que le paga la planilla diaria, «Desde»
 *      empieza el día siguiente y la ventana lo dice, con el día de en medio en que
 *      no tiene horas ni nadie le paga. Ese día se registra suelto: «Hasta» no se
 *      llena con los de taller, si los incluye se avisa, y la planilla le sigue
 *      pagando los demás. El pago que cruza la planilla ya enviada no entra y se
 *      dice con sus días. Descontar un permiso de cuando era del taller dice que
 *      lo resta su próximo pago, con las horas de su reporte.
 *   2. El pago desde ese día entra. Si la respuesta no llega y se reenvía con
 *      otro monto, la ventana dice sin rojo que el primero ya quedó y solo deja
 *      cerrar.
 *   3. Rita es de la oficina y cobra con recibo: la lista y la ventana dicen que
 *      aquí se registra solo para el costeo.
 *   4. A Dora la planilla le restó un permiso y las tardanzas del mes, y después
 *      pasó a cobrar con recibo. Al anular el permiso y justificar una tardanza,
 *      la pantalla dice cuánto va en su próximo recibo.
 *   5. Al cargar ese recibo, la casilla lo suma al monto y queda anotado: Tardanzas
 *      deja de darlo por devolver.
 *   6. Dora pasa a la oficina: la ventana de Pagos dice que fue del taller, sin
 *      decir que la planilla diaria se lo paga.
 *
 * Necesita la cuenta `rrhh.local@metalwork.test`. Las personas las crea el script, inventadas y distintas en cada
 * corrida; al terminar deja sus pagos, su planilla y sus reportes anulados.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const RRHH = process.env.RRHH ?? 'rrhh.local@metalwork.test'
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
const sumar = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

// ------------------------------------------------ los datos de la prueba
const sello = Date.now().toString().slice(-6)
const persona = (nombre, n) => ({ id: crypto.randomUUID(), nombres: `${nombre} ${sello}`, apellidos: 'Prueba Cambio', dni: `5${sello}${n}` })
const julia = persona('Julia', 1)
const rita = persona('Rita', 2)
const dora = persona('Dora', 3)
const [{ id: rrhhId }] = await consulta('select id from public.usuarios where correo = $1', [RRHH])
const [{ mes, desde, hasta, hoy }] = await consulta(`
  select to_char((now() at time zone 'America/Lima')::date, 'YYYY-MM-DD') hoy, to_char(m - interval '1 month', 'YYYY-MM') mes, to_char(m - interval '1 month', 'YYYY-MM-DD') desde, to_char(m - interval '1 day', 'YYYY-MM-DD') hasta
    from (select date_trunc('month', (now() at time zone 'America/Lima')::date) m) b`)
const ruc = async (dni) => (await consulta(`select '10${dni}' || d ruc from generate_series(0, 9) d where public.ruc_es_valido('10${dni}' || d) limit 1`))[0].ruc
// El último día de taller de Julia: uno con otro día de taller detrás, para que la planilla termine ahí.
const [{ corte }] = await consulta(
  `select to_char(min(d), 'YYYY-MM-DD') corte from generate_series($1::date + 9, $2::date, interval '1 day') d
    where public.es_laborable(d::date) and public.es_laborable(d::date + 1) and extract(isodow from d) < 5`,
  [desde, hasta],
)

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
/** Lo que las pantallas no dejan tocar: sin disparadores, solo para armar la prueba. */
async function sinDisparadores(sql, valores) {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(sql, valores)
  await base.query('commit')
}
await como(rrhhId, async () => {
  for (const p of [julia, rita, dora]) {
    await base.query(`select public.rrhh_guardar_trabajador($1, $2, $3, $4, 'Asistente', null, '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', $5, null)`, [
      p.id,
      p.nombres,
      p.apellidos,
      p.dni,
      `191-${p.dni}`,
    ])
    await base.query('select public.rrhh_guardar_remuneracion_trabajador($1, 2400)', [p.id])
    await base.query('select public.rrhh_guardar_costo_trabajador($1, 3200)', [p.id])
  }
  await base.query(`select public.rrhh_guardar_planilla_trabajador($1, 'ADMINISTRATIVA')`, [rita.id])
  await base.query(`select public.rrhh_guardar_rxh_trabajador($1, $2, 1200, 'QUINCENAL', false, true)`, [rita.id, await ruc(rita.dni)])
})
// Las horas del mes pasado se ponen a mano, ya validadas: Supervisión solo registra los últimos días.
await base.query('begin')
await base.query('set local session_replication_role = replica')
await base.query(`update public.trabajadores set fecha_ingreso = ($2::date - interval '2 months')::date where id = any($1::uuid[])`, [[julia.id, rita.id, dora.id], desde])
const reportes = await consulta(
  `with dias as (select gen_random_uuid() id, d::date dia from generate_series($1::date, $2::date, interval '1 day') d where public.es_laborable(d::date)),
        r as (insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por, visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
              select id, dia, 'PLANTA', 'Prueba del banco ${sello}', 'Trabajo del día, para la prueba.', $3, $3, now(), $3, now() from dias returning id, fecha)
   select id, to_char(fecha, 'YYYY-MM-DD') fecha from r order by fecha`,
  [desde, corte, rrhhId],
)
for (const r of reportes)
  // Julia no fue el segundo día: ni horas ni permiso.
  for (const p of r === reportes[1] ? [dora] : [julia, dora])
    await base.query(`insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas) values ($1, $2, $3, $4, 8)`, [r.id, p.id, p.nombres, r.fecha])
await base.query('commit')
// Dora: tres llegadas tarde, que dan 5 % de descuento, y un permiso de dos horas.
const marcas = []
for (const r of reportes.slice(0, 3)) {
  const [{ id }] = await consulta(
    `insert into public.asistencias (trabajador_id, fecha, tipo, hora, tardanza_minutos, es_tardanza, registrado_por) values ($1, $2, 'INGRESO', '08:40', 40, true, $3) returning id`,
    [dora.id, r.fecha, rrhhId],
  )
  marcas.push({ id, dia: r.fecha })
}
const [{ id: permiso }] = await consulta(
  `insert into public.permisos_personal (trabajador_id, fecha, horas, motivo, registrado_por) values ($1, $2, 2, $3, $4) returning id`,
  [dora.id, reportes[4].fecha, `Trámite personal ${sello}`, rrhhId],
)
// Julia tiene un permiso sin justificar de un día en que trabajó en el taller.
const [{ id: permisoDeJulia }] = await consulta(
  `insert into public.permisos_personal (trabajador_id, fecha, horas, motivo, registrado_por) values ($1, $2, 2, $3, $4) returning id`,
  [julia.id, reportes[5].fecha, `Trámite personal de Julia ${sello}`, rrhhId],
)
const planilla = crypto.randomUUID()
await como(rrhhId, async () => {
  await base.query('select public.rrhh_descontar_permiso(gen_random_uuid(), $1)', [permiso])
  await base.query(`select public.rrhh_guardar_planilla_trabajador($1, 'ADMINISTRATIVA')`, [julia.id])
})
// Dora cobra por la planilla y recién después pasa al recibo. La planilla de Julia todavía no sale.
const planillaDeDora = async () => {
  await como(rrhhId, () => base.query('select public.enviar_planilla_diaria($1)', [planilla]))
  await como(rrhhId, async () => base.query(`select public.rrhh_guardar_rxh_trabajador($1, $2, 1200, 'QUINCENAL', false, true)`, [dora.id, await ruc(dora.dni)]))
}

// ------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }
let cortando = false

async function entrar(correo, viewport = MONITOR) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (cortando && /net::ERR_FAILED|Failed to fetch|TypeError/.test(m.text())) return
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
/** Las acciones que llevan `marca` llegan al servidor, pero su próxima respuesta no llega al navegador. */
async function cortarRespuesta(pagina, marca) {
  let quedan = 1
  await pagina.route('**/*', async (r) => {
    const q = r.request()
    if (q.method() !== 'POST' || !q.headers()['next-action'] || !(q.postData() ?? '').includes(marca) || quedan <= 0) return r.continue()
    quedan--
    await r.fetch().catch(() => {})
    return r.abort('failed')
  })
}
const PAGOS = `/rrhh/pagos-oficina?mes=${mes}`

try {
  // ------------------------------------------------ 1. Los días que paga la planilla no le faltan
  const { pagina, errores } = await entrar(RRHH)
  await abrir(pagina, PAGOS)
  const faltan = pagina.locator('[data-faltan-pagos] li')
  const deJulia = faltan.filter({ hasText: julia.nombres })
  const libres = Number(hasta.slice(8)) - Number(corte.slice(8))
  comprobar((await texto(deJulia)).includes(`${libres} días sin pago, desde el ${ddmm(sumar(corte, 1))}`), `a Julia le faltan solo los días de la oficina, desde el siguiente al ${ddmm(corte)} (${await texto(deJulia)})`)
  const deRita = await texto(faltan.filter({ hasText: rita.nombres }))
  comprobar(/cobra con recibo por honorarios/.test(deRita), `la fila de Rita dice que cobra con recibo (${deRita})`)

  await pagina.getByRole('button', { name: 'Registrar pago' }).click()
  const v = ventana(pagina)
  const elegir = async (p) => {
    const valor = await v.locator('select[name="trabajador_id"] option', { hasText: p.nombres }).getAttribute('value')
    await v.locator('select[name="trabajador_id"]').selectOption(valor)
  }
  await elegir(rita)
  comprobar(/Tesorería le paga su recibo/.test(await texto(v.locator('[data-como-cobra]'))), `y la ventana también (${await texto(v.locator('[data-como-cobra]'))})`)
  await elegir(julia)
  const nota = await texto(v.locator('[data-como-cobra]'))
  comprobar(/La planilla diaria le paga los días que trabajó en el taller, del/.test(nota) && nota.includes(`al ${ddmm(corte)}: no van en este pago`) && !/recibo/.test(nota), `la de Julia dice qué días le paga la planilla (${nota})`)
  const sinPagar = await texto(v.locator('[data-sin-horas]'))
  comprobar(sinPagar.startsWith(`No tiene horas en el taller el ${ddmm(reportes[1].fecha)}, y nadie se lo paga`) && sinPagar.endsWith('regístralo aparte.'), `y qué día de en medio no se lo paga nadie (${sinPagar})`)
  comprobar(/esperan que los envíes/.test(nota), 'y que todavía esperan que se envíen')
  comprobar((await v.locator('input[name="desde"]').inputValue()) === sumar(corte, 1), `y «Desde» empieza el día siguiente (${await v.locator('input[name="desde"]').inputValue()})`)
  await captura(pagina, 'pago-oficina-1440', {})

  // El día suelto: «Hasta» no se llena con los de taller, y si se le ponen, se avisa.
  const suelto = reportes[1].fecha
  const pisa = v.locator('[data-pisa-el-taller]')
  await v.locator('input[name="desde"]').fill(suelto)
  comprobar((await v.locator('input[name="hasta"]').inputValue()) === suelto && (await texto(pisa)) === '', `con «Desde» en ese día, «Hasta» queda en el mismo y sin aviso (${await v.locator('input[name="hasta"]').inputValue()})`)
  await v.locator('input[name="hasta"]').fill(corte)
  comprobar(
    (await texto(pisa)).startsWith(`Este pago incluye del ${ddmm(sumar(suelto, 1))} al ${ddmm(corte)}, de cuando trabajó en el taller`) && /esos días los paga la planilla diaria, no la oficina\. Si los registras aquí, lo que falte enviar ya no saldrá en la planilla\.$/.test(await texto(pisa)),
    `si el pago incluye días de taller, se avisa antes de registrarlo (${await texto(pisa)})`,
  )
  await captura(pagina, 'pago-oficina-pisa-el-taller-1440', {})
  await v.locator('input[name="hasta"]').fill(suelto)
  comprobar((await texto(pisa)) === '', 'y sin ellos el aviso se va')
  const porPagarle = async () => (await consulta(`select coalesce(sum(horas), 0)::float8 h from public.planilla_diaria_pendiente() where trabajador_id = $1`, [julia.id]))[0].h
  const antes = await porPagarle()
  await v.locator('input[name="monto"]').fill('80')
  // Son días de un mes que ya pasó: la ventana pide decir si ya se depositó.
  await v.locator('select[name="deposito"]').selectOption('falta')
  await v.getByRole('button', { name: 'Registrar', exact: true }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  comprobar(antes > 0 && (await porPagarle()) === antes, `registrado ese día, la planilla le sigue pagando los demás (${antes} h antes, ${await porPagarle()} h después)`)
  // La ventana se cierra antes de que la página traiga el pago: se espera su fila.
  await pagina.locator('tbody tr').filter({ hasText: julia.nombres }).first().waitFor({ timeout: 15000 }).catch(() => {})
  await pagina.getByRole('button', { name: 'Registrar pago' }).click()
  await elegir(julia)
  comprobar((await v.locator('[data-sin-horas]').count()) === 0, 'y ya no lo da por no pagado')

  // Los días de taller que ya pagó la oficina, hasta el suelto, dejan de estar entre los que paga la planilla.
  const primero = reportes[0].fecha
  const pagoDelPrimero = crypto.randomUUID()
  await como(rrhhId, () => base.query('select public.rrhh_registrar_pago_oficina($1, $2, $3, $4, 80, null, null)', [pagoDelPrimero, julia.id, desde, primero]))
  await abrir(pagina, PAGOS)
  await pagina.getByRole('button', { name: 'Registrar pago' }).click()
  await elegir(julia)
  const sinElPagado = await texto(v.locator('[data-como-cobra]'))
  comprobar(
    nota.includes(`del ${ddmm(desde)} al`) && sinElPagado.includes(`La planilla diaria le paga los días que trabajó en el taller, del ${ddmm(sumar(suelto, 1))} al`),
    `lo que ya pagó la oficina no se dice que lo paga la planilla (${sinElPagado})`,
  )
  await como(rrhhId, () => base.query('select public.rrhh_anular_pago_oficina($1, $2)', [pagoDelPrimero, 'Prueba del banco: no iba']))
  await abrir(pagina, PAGOS)
  await pagina.getByRole('button', { name: 'Registrar pago' }).click()
  await elegir(julia)

  // Lo que queda del mes cruza la planilla, que ya salió: no entra, y dice qué días.
  await planillaDeDora()
  await v.locator('input[name="desde"]').fill(sumar(suelto, 1))
  await v.locator('input[name="hasta"]').fill(hasta)
  await v.locator('input[name="monto"]').fill('2400')
  await v.locator('select[name="deposito"]').selectOption('falta')
  await v.getByRole('button', { name: 'Registrar', exact: true }).click()
  const rechazo = await texto(v.getByRole('alert'))
  comprobar(/ya cobra días del .* en la planilla diaria/.test(rechazo), `el pago que cruza la planilla no entra (${rechazo})`)

  // ------------------------------------------------ 2. El pago entra, y el reenvío con otro monto lo dice
  const NOTA = `Quincena de la prueba ${sello}`
  await v.locator('input[name="desde"]').fill(sumar(corte, 1))
  await v.locator('input[name="hasta"]').fill(hasta)
  await v.locator('input[name="monto"]').fill('1200')
  // Con otros días, la ventana pregunta otra vez si ya se depositó.
  await v.locator('select[name="deposito"]').selectOption('falta')
  await v.locator('[name="nota"]').fill(NOTA)
  cortando = true
  await cortarRespuesta(pagina, NOTA)
  await v.getByRole('button', { name: 'Registrar', exact: true }).click()
  await v.getByRole('alert').filter({ hasText: /respuesta/i }).waitFor({ timeout: 20000 }).catch(() => {})
  const sinRespuesta = await texto(v.getByRole('alert'))
  comprobar(/respuesta/i.test(sinRespuesta), `sin respuesta, la ventana lo dice y sigue abierta (${sinRespuesta})`)
  await v.locator('input[name="monto"]').fill('1500')
  await v.getByRole('button', { name: 'Registrar', exact: true }).click()
  await v.locator('[data-ya-entro]').waitFor({ timeout: 20000 }).catch(() => {})
  const yaQuedo = await texto(v.locator('[data-ya-entro]'))
  comprobar(/ya quedó/.test(yaQuedo), `reenviado con otro monto, dice que el primero ya quedó (${yaQuedo})`)
  comprobar(
    (await v.locator('button[type="submit"]:not([disabled])').count()) === 0 && (await v.getByRole('button', { name: 'Cerrar' }).count()) > 0 && (await v.locator('input[name="monto"]').isDisabled()),
    'y solo deja cerrar',
  )
  await captura(pagina, 'pago-oficina-ya-quedo-1440', {})
  await v.getByRole('button', { name: 'Cerrar' }).last().click()
  await v.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  cortando = false
  const pagos = await consulta(`select id, monto::float8 monto from public.oficina_pagos where trabajador_id = $1 and desde = $2 and anulado_en is null`, [julia.id, sumar(corte, 1)])
  comprobar(pagos.length === 1 && pagos[0].monto === 1200, `en la base queda uno, con el monto de la primera vez (${JSON.stringify(pagos.map((p) => p.monto))})`)
  await deJulia.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  comprobar((await deJulia.count()) === 0, 'y a Julia ya no le faltan días: los del taller se los pagó la planilla')

  // ------------------------------------------------ 4. Lo que la planilla restó a quien ahora cobra con recibo
  const [{ descontado }] = await consulta(`select descontado::float8 descontado from public.rrhh_permisos_con_estado($1::date) where id = $2`, [desde, permiso]).catch(() => [{}])
  await abrir(pagina, `/rrhh/permisos?mes=${mes}`)
  await pagina.locator(`[data-descontar="${permisoDeJulia}"]`).click()
  const queResta = await texto(v)
  comprobar(/le cuenta 2 h de ellas como trabajadas: su próximo pago se las resta/.test(queResta), `descontar el permiso de un día de taller de Julia dice quién lo resta y por qué (${queResta.slice(0, 260)})`)
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await v.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  // El del día suelto, que ya le pagó la oficina, cuenta entero: la ventana dice lo mismo que después se le resta.
  const [{ id: permisoSuelto }] = await consulta(
    `insert into public.permisos_personal (trabajador_id, fecha, horas, motivo, registrado_por) values ($1, $2, 2, $3, $4) returning id`,
    [julia.id, suelto, `Trámite personal de Julia, el día suelto ${sello}`, rrhhId],
  )
  await abrir(pagina, `/rrhh/permisos?mes=${mes}`)
  await pagina.locator(`[data-descontar="${permisoSuelto}"]`).click()
  const queRestaSuelto = await texto(v)
  await v.getByRole('button', { name: 'Descontar', exact: true }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [{ falta }] = await consulta(`select coalesce(sum(monto), 0)::float8 falta from public.descuentos_pendientes(null) where trabajador_id = $1 and fecha = $2`, [julia.id, suelto])
  comprobar(
    falta > 0 && queRestaSuelto.includes(`Las 2 h del ${ddmm(suelto)} que faltan justificar se restan de su próximo pago: S/ ${falta.toFixed(2)}`),
    `y el de un día que pagó la oficina dice lo que de verdad se le va a restar, S/ ${falta} (${queRestaSuelto.slice(0, 260)})`,
  )
  const delPermiso = pagina.locator(`[data-registro-permiso*="${dora.nombres}"]`)
  await delPermiso.getByRole('button', { name: /Anular/ }).click()
  comprobar(/recibo/.test(await texto(v)), `anular el permiso de Dora avisa que cobra con recibo (${(await texto(v)).slice(0, 260)})`)
  await v.locator('textarea, input[type="text"]').first().fill('Se registró por error, para la prueba.')
  await v.locator('button[type="submit"]').click()
  await delPermiso.locator('[data-en-su-recibo]').waitFor({ timeout: 20000 }).catch(() => {})
  const porDevolver = await texto(delPermiso.locator('[data-en-su-recibo]'))
  comprobar(/Por devolver S\/ 20[.,]00: va en su próximo recibo/.test(porDevolver), `anulado, dice cuánto va en su próximo recibo (${porDevolver}; restado ${descontado ?? '—'})`)
  await captura(pagina, 'permiso-por-devolver-1440')

  await abrir(pagina, `/rrhh/tardanzas?mes=${mes}`)
  await pagina.locator(`[data-llegada="${marcas[1].id}"]`).getByRole('button', { name: /Justificar/ }).click()
  await v.locator('textarea').first().fill('Llegó tarde por un encargo de la empresa.')
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const suFila = pagina.locator('tr, li').filter({ hasText: dora.nombres }).filter({ has: pagina.locator('[data-en-su-recibo]') })
  await suFila.first().waitFor({ timeout: 15000 }).catch(() => {})
  const devolver = await texto(suFila.locator('[data-en-su-recibo]'))
  comprobar(/Por devolver S\/ 120[.,]00: va en su próximo recibo/.test(devolver), `justificada una tardanza, lo restado por el mes va en su próximo recibo (${devolver})`)
  await captura(pagina, 'tardanza-por-devolver-1440')

  await abrir(pagina, `/rrhh/personal/${dora.id}?mes=${mes}`)
  const cifras = await texto(pagina.locator('[data-cifras-hoja]'))
  comprobar(/por devolver S\/ 120[.,]00 en su próximo recibo/.test(cifras), `y su hoja también lo dice (${cifras.slice(0, 220)})`)

  // ------------------------------------------------ 5. Al cargar su recibo se marca que ya lo suma, y queda anotado
  await abrir(pagina, '/rrhh/recibos-por-honorarios')
  await pagina.locator('[data-cargar-rxh]').click()
  await v.locator('select[name="trabajador_id"]').selectOption(dora.id)
  await v.locator('input[name="numero"]').fill(`E001-${sello}`)
  await v.locator('input[name="desde"]').fill(sumar(hasta, 1))
  await v.locator('input[name="hasta"]').fill(hoy)
  const porSumar = v.locator('[data-por-sumar]')
  comprobar(/Tiene S\/ 140[.,]00 por sumar/.test(await texto(porSumar)), `la ventana dice los S/ 140.00 del permiso y las tardanzas (${await texto(porSumar)})`)
  const casilla = porSumar.locator('input[type="checkbox"]')
  await casilla.check()
  comprobar((await v.locator('input[name="monto"]').inputValue()) === '1340', `marcada la casilla, el monto los suma (${await v.locator('input[name="monto"]').inputValue()})`)
  // Sin la marca, el monto que lleva una parte o todo se avisa.
  await casilla.uncheck()
  await v.locator('input[name="monto"]').fill('1250')
  comprobar(/no llega a todo lo que tiene por sumar/.test(await texto(porSumar)), 'con un monto que lleva solo una parte, avisa que sin la marca todo vuelve a esperar')
  await v.locator('input[name="monto"]').fill('1340')
  comprobar(/Si el recibo lo lleva, márcalo/.test(await texto(porSumar)), 'y con el que lo lleva todo, que lo marque')
  await casilla.check()
  await v.locator('input[type="file"]').setInputFiles({ name: 'recibo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n') })
  await captura(pagina, 'recibo-suma-lo-devuelto-1440', {})
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'detached', timeout: 25000 }).catch(() => {})
  const [recibo] = await consulta(
    `select x.id, x.monto_bruto::float8 monto, coalesce((select sum(d.monto) from public.descuentos_del_pago d where d.rxh_personal_id = x.id), 0)::float8 anotado
       from public.rxh_personal x where x.trabajador_id = $1 and x.anulado_en is null`,
    [dora.id],
  )
  comprobar(recibo?.monto === 1340 && recibo.anotado === -140, `en la base, el recibo va por 1340 con 140 devueltos anotados (${JSON.stringify(recibo)})`)
  const fila = pagina.locator('li, tr').filter({ hasText: `E001-${sello}` })
  await fila.first().waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(/suma S\/ 140[.,]00 que se le devuelven/.test(await texto(fila.locator('[data-lleva-sumado]'))), `y su fila lo dice (${await texto(fila.locator('[data-lleva-sumado]'))})`)
  await abrir(pagina, `/rrhh/tardanzas?mes=${mes}`)
  const deDora = await texto(pagina.locator(`tr[data-tardanzas="${dora.id}"]`))
  comprobar(!/Por devolver/.test(deDora), `Tardanzas ya no lo da por devolver (${deDora})`)

  // ------------------------------------------------ 6. Quien cobra con recibo y pasa a la oficina
  await como(rrhhId, () => base.query(`select public.rrhh_guardar_planilla_trabajador($1, 'ADMINISTRATIVA')`, [dora.id]))
  await abrir(pagina, PAGOS)
  await pagina.getByRole('button', { name: 'Registrar pago' }).click()
  await elegir(dora)
  const conRecibo = await texto(v.locator('[data-como-cobra]'))
  comprobar(
    /Tesorería le paga su recibo/.test(conRecibo) && /Fue del taller del .*: esos días no van en este registro/.test(conRecibo) && !/La planilla diaria le paga/.test(conRecibo),
    `la ventana dice que fue del taller sin decir que la planilla se lo paga (${conRecibo})`,
  )
  await captura(pagina, 'pago-oficina-con-recibo-1440', {})

  // ------------------------------------------------ 7. Descontado, con el reporte de ese día sin sus vistos
  await como(rrhhId, async () => {
    await base.query(`select public.rrhh_guardar_planilla_trabajador($1, 'TALLER')`, [julia.id])
    await base.query('select public.rrhh_descontar_permiso(gen_random_uuid(), $1)', [permisoDeJulia])
  })
  const vistos = (quien) =>
    sinDisparadores(`update public.reportes_diarios set visto_rrhh_por = $2, visto_rrhh_en = case when $2::uuid is null then null else now() end where id = $1`, [reportes[5].id, quien])
  await vistos(null)
  await abrir(pagina, `/rrhh/permisos?mes=${mes}`)
  const suRegistro = pagina.locator(`[data-registro-permiso*="${julia.nombres}"]`).filter({ hasText: ddmm(reportes[5].fecha) })
  comprobar(/cuando el reporte de ese día tenga sus dos vistos/.test(await texto(suRegistro)), `sin los vistos del reporte, el permiso descontado dice qué espera (${await texto(suRegistro)})`)
  await vistos(rrhhId)

  comprobar(errores.length === 0, `RR. HH. sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)

  // ------------------------------------------------ en el teléfono
  const celular = await entrar(RRHH, CELULAR)
  for (const [ruta, nombre] of [
    [PAGOS, 'pagos-oficina'],
    [`/rrhh/permisos?mes=${mes}`, 'permisos'],
    [`/rrhh/tardanzas?mes=${mes}`, 'tardanzas-devolver'],
  ]) {
    await abrir(celular.pagina, ruta)
    const ancho = await celular.pagina.evaluate(() => document.documentElement.scrollWidth)
    comprobar(ancho <= 390, `${nombre} no se sale de costado en el teléfono (${ancho} px)`)
    await captura(celular.pagina, `${nombre}-390`)
  }
  await abrir(celular.pagina, PAGOS)
  await celular.pagina.getByRole('button', { name: 'Registrar pago' }).click()
  const vc = ventana(celular.pagina)
  await vc.locator('select[name="trabajador_id"]').selectOption((await vc.locator('select[name="trabajador_id"] option', { hasText: rita.nombres }).getAttribute('value')) ?? '')
  await captura(celular.pagina, 'pago-oficina-390', {})
  comprobar((await vc.getByRole('button', { name: 'Cancelar' }).count()) === 1, 'la ventana del pago se puede cancelar')
} catch (e) {
  fallas.push(e.message)
  console.error(e)
} finally {
  await navegador.close()
  // ------------------------------------------------ al terminar, lo de la prueba deja de contar
  const motivo = 'Prueba del banco: se deja anulado al terminar'
  const deshacer = (sql, valores, que) => como(rrhhId, () => base.query(sql, valores)).catch((e) => console.log(`  · ${que}: ${e.message}`))
  for (const { id } of await consulta(`select id from public.oficina_pagos where trabajador_id = any($1::uuid[]) and anulado_en is null`, [[julia.id, rita.id]]))
    await deshacer('select public.rrhh_anular_pago_oficina($1, $2)', [id, motivo], 'el pago no se anuló')
  if ((await consulta('select 1 from public.planillas_diarias where id = $1 and anulado_en is null', [planilla]).catch(() => [])).length) await deshacer('select public.anular_planilla_diaria($1, $2)', [planilla, motivo], 'la planilla no se anuló')
  for (const { id } of await consulta(`select id from public.rxh_personal where trabajador_id = $1 and anulado_en is null`, [dora.id]))
    await deshacer('select public.rrhh_anular_rxh_personal($1, $2)', [id, motivo], 'el recibo no se anuló')
  await deshacer('select public.rrhh_anular_permiso($1, $2)', [permisoDeJulia, motivo], 'el permiso de Julia no se anuló')
  for (const m of marcas) await deshacer('select public.anular_asistencia($1, $2)', [m.id, motivo], 'la marca no se anuló')
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(`update public.reportes_diarios set anulado_en = now(), anulado_por = $2, motivo_anulacion = $3 where id = any($1::uuid[])`, [reportes.map((r) => r.id), rrhhId, motivo])
  await base.query('update public.trabajadores set activo = false, fecha_baja = fecha_ingreso where id = any($1::uuid[])', [[julia.id, rita.id, dora.id]])
  await base.query('commit')
  await base.end()
}

if (fallas.length) {
  console.error(`\n${fallas.length} comprobaciones fallaron.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
