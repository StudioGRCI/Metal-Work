/**
 * El área de una etapa con trabajo, dos que guardan a la vez, y lo que ya se pidió
 * (migración 20270111300000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. A la vez, con dos sesiones en la base. Diseño guarda las etapas y
 *      Administración programa una: con otra persona teniendo tomada la OT, los dos
 *      esperan su turno y los dos entran (antes uno chocaba con el otro). El
 *      supervisor registra su actividad mientras Diseño, sin terminar, pasa la
 *      etapa a otra área o la quita: espera, y se le dice qué pasó. Al revés,
 *      Diseño espera a la actividad y no puede pasar la etapa. Y de a dos, muchas
 *      veces: dos supervisores en la misma etapa, Administración con el supervisor,
 *      Diseño con Administración, la jefatura de Diseño que reparte el equipo
 *      mientras Diseño corrige un plano; entran siempre los dos. Dos que quitan a
 *      la vez dos planos con el mismo material: entra uno, y al otro se le dice
 *      cuál es el material y cuánto hay en cada lado.
 *   2. En pantalla, a 1440 y a 390. Diseño intenta pasar a Maestranza la etapa
 *      donde Producción ya cargó su tarea: no entra, dice de quién es, y lo escrito
 *      sigue ahí; con el área de antes guarda lo demás. Desde una pantalla de
 *      antes, Diseño agrega un plano a la etapa que quitó en otra pestaña, y
 *      Administración la programa: a los dos se les dice. Quita un plano que ya
 *      tiene un material: el plano se va, la hoja lo dice y el material se queda en
 *      la lista. El que tiene su material ya pedido lo dice al intentarlo, y el que
 *      tiene PDF, sin preguntar. La Supervisión no registra tareas en la pantalla
 *      de la OT (la consulta desde el 2026-12-02): lo suyo va en el paso 1.
 *   3. La lista de Diseño contra lo comprado, como Diseño, Gerencia y Almacén: lo
 *      que va en un RQ dice «Pedido» o «Pedido en parte» y cuánto, no «Sin pedir»;
 *      con una parte comprada, en la misma marca o en otra, también dice lo que
 *      sigue pedido, y pedido dos veces dice «Pasa lo diseñado», también si lo
 *      primero se compró en otra marca. Lo que se prestó a otro código y se pidió
 *      reponer no cuenta dos veces. Lo devuelto al proveedor sin reposición deja de
 *      estar comprado y vuelve a decir «Pedido».
 *
 * Arma sus propios datos ficticios (QA_EPT_…), que se quedan: la OT, los RQ y las OC
 * llevan número y no se borran. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), BANCO_BASE (mw_demo), CAPTURAS, BANCO_CHROMIUM, PASOS (123).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const conexion = {
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
}
const base = new pg.Client(conexion)
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]
const nuevoId = async () => (await uno('select gen_random_uuid() as id')).id
const espera = (ms) => new Promise((r) => setTimeout(r, ms))

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

/** Otra conexión, con la transacción abierta y la sesión del puesto `quien`; sin `quien`, la base sola. */
async function sesion(quien) {
  const cliente = new pg.Client(conexion)
  await cliente.connect()
  const { pid } = (await cliente.query('select pg_backend_pid() as pid')).rows[0]
  await cliente.query('begin')
  if (quien) {
    const { id } = await uno('select id from public.usuarios where correo = $1', [`${quien}.local@metalwork.test`])
    await cliente.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
    )
    await cliente.query('set local role authenticated')
  }
  return {
    /** Corre y devuelve 'ok' o el error, sin lanzar. */
    hacer: (sql, valores = []) => cliente.query(sql, valores).then(() => 'ok', (e) => e.message),
    /** ¿Está esperando a otra sesión? Mira hasta 3 s. */
    async esperando() {
      for (let i = 0; i < 30; i++) {
        if ((await uno('select cardinality(pg_blocking_pids($1)) > 0 as si', [pid])).si) return true
        await espera(100)
      }
      return false
    },
    async cerrar(como = 'commit') {
      const r = await cliente.query(como).then((x) => x.command, (e) => e.message)
      await cliente.end()
      return r
    },
  }
}
/** Corre `sql` con la sesión del puesto y lo deja guardado. */
async function como(quien, sql, valores = []) {
  const s = await sesion(quien)
  const r = await s.hacer(sql, valores)
  await s.cerrar(r === 'ok' ? 'commit' : 'rollback')
  if (r !== 'ok') throw new Error(`${quien}: ${r}`)
}

// ------------------------------------------------------------------ armazón
const sello = Date.now().toString().slice(-6)
const area = async (codigo) => uno('select id, nombre from public.areas where codigo = $1', [codigo])
const [mtz, prd] = [await area('MTZ'), await area('PRD')]
const cliente = (
  await uno(
    `insert into public.clientes (tipo_documento, numero_documento, razon_social)
     select 'RUC', n::text, 'CLIENTE DE PRUEBA QA ETAPAS S.A.C.' from generate_series(20999711000::bigint, 20999711099::bigint) n where public.ruc_es_valido(n::text) limit 1
     on conflict (tipo_documento, numero_documento) do update set razon_social = excluded.razon_social returning id`,
  )
).id
let cuantas = 0
/** Una OT con «Corte» de Producción al 40 % y, si se pide, más etapas. */
async function ordenCon(etapas = [['Corte', prd, 40]]) {
  cuantas += 1
  const ot = await uno(
    `insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
     values (gen_random_uuid(), $1, $2, (select id from public.sedes where activo order by creado_en limit 1), 'FABRICACION', 'NORMAL',
             'Prueba del banco: el área de una etapa con trabajo', 'APROBADA') returning id, numero`,
    [`${sello.slice(-4)}${String(cuantas).padStart(3, '0')}-2099`, cliente],
  )
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [
    ot.id, JSON.stringify(await Promise.all(etapas.map(async ([nombre, a, peso]) => ({ id: await nuevoId(), nombre, area_id: a.id, peso_pct: peso })))), '[]',
  ])
  return { ...ot, etapas: await etapasEnLaBase(ot) }
}
const etapasEnLaBase = (ot) => consulta('select id, nombre, area_id, peso_pct::float as peso_pct from public.ot_etapas where orden_id = $1 order by orden_secuencia', [ot.id])
const etapasDe = async (ot) =>
  (await consulta('select e.nombre, a.codigo, e.peso_pct::float as peso from public.ot_etapas e join public.areas a on a.id = e.area_id where e.orden_id = $1 order by e.orden_secuencia', [ot.id]))
    .map((e) => `${e.nombre} ${e.codigo} ${e.peso}`).join(', ')
/** «Guardar etapas»: lo que `cambio` hace con las que hay. */
const guardarEtapas = (ot, cambio) => [
  'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [ot.id, JSON.stringify(cambio(structuredClone(ot.etapas))), JSON.stringify(ot.etapas)],
]
const programar = (etapa) => [`select public.programar_etapa_administracion($1, current_date + 1, current_date + 5)`, [etapa.id]]
const actividad = (ot, etapa, nombre) => [
  `insert into public.ot_actividades (orden_id, etapa_id, area_id, orden_secuencia, nombre, peso_pct, creado_por)
   values ($1, $2, $3, (select count(*) + 1 from public.ot_actividades where orden_id = $1), $4, 0, public.usuario_actual())`,
  [ot.id, etapa.id, prd.id, nombre],
]

/** Quien elabora los planos de esa OT. */
async function autorDe(ot) {
  await como('diseno', `insert into public.ot_equipo_diseno (orden_id, nombre, funcion, creado_por) select $1::uuid, 'PERSONA DE PRUEBA QA', 'RESPONSABLE', public.usuario_actual()
    where not exists (select 1 from public.ot_equipo_diseno where orden_id = $1)`, [ot.id])
  return (await uno('select id from public.ot_equipo_diseno where orden_id = $1', [ot.id])).id
}
/** Planos de Diseño en la primera etapa y, si se da `cantidad`, el mismo material anotado en cada uno. Devuelve sus ids. */
async function planosCon(ot, numeros, cantidad = 0) {
  const autor = await autorDe(ot)
  const ids = []
  for (const numero of numeros) {
    const id = await nuevoId()
    await como('diseno', 'insert into public.ot_planos (id, orden_id, etapa_id, integrante_diseno_id, numero_plano, nombre) values ($1, $2, $3, $4, $5, $6)', [id, ot.id, ot.etapas[0].id, autor, numero, `Plano ${numero}`])
    if (cantidad) await anotar(ot, id, cantidad)
    ids.push(id)
  }
  return ids
}
/** Anota en el plano el primer material del catálogo. */
const anotar = (ot, plano, cantidad) => como('diseno', `insert into public.ot_materiales (orden_id, plano_id, etapa_id, material_id, cantidad, area_destino, creado_por)
    values ($1, $2, $3, (select id from public.materiales where activo order by codigo limit 1), $4, 'PRD', public.usuario_actual())`, [ot.id, plano, ot.etapas[0].id, cantidad])

// ------------------------------------------------ 1. A la vez
const PASOS = (process.env.PASOS ?? '123').split('')
if (PASOS.includes('1')) {
  // Otra persona tiene tomada la OT; Diseño y Administración llegan y hacen cola.
  // Al soltarla, antes, Diseño tomaba la OT y esperaba la etapa que ya tenía
  // Administración, que esperaba la OT: uno de los dos se quedaba sin guardar.
  for (const [quien, primero] of [['Diseño', 'diseno'], ['Administración', 'administracion']]) {
    const ot = await ordenCon()
    const otra = await sesion()
    await otra.hacer('select 1 from public.ordenes_trabajo where id = $1 for update', [ot.id])
    const s = { diseno: await sesion('diseno'), administracion: await sesion('administracion') }
    const pide = { diseno: guardarEtapas(ot, (e) => [{ ...e[0], peso_pct: 45 }]), administracion: programar(ot.etapas[0]) }
    const segundo = primero === 'diseno' ? 'administracion' : 'diseno'
    const uno1 = s[primero].hacer(...pide[primero])
    const e1 = await s[primero].esperando()
    const dos = s[segundo].hacer(...pide[segundo])
    const e2 = await s[segundo].esperando()
    await otra.cerrar()
    const r1 = await uno1
    await s[primero].cerrar(r1 === 'ok' ? 'commit' : 'rollback')
    const r2 = await dos
    await s[segundo].cerrar(r2 === 'ok' ? 'commit' : 'rollback')
    const fechas = (await uno('select fecha_fin_programada is not null as si from public.ot_etapas where orden_id = $1', [ot.id])).si
    comprobar(e1 && e2 && r1 === 'ok' && r2 === 'ok' && (await etapasDe(ot)) === 'Corte PRD 45' && fechas, `${quien} llega primero: los dos esperan y los dos entran (${r1} / ${r2}; ${await etapasDe(ot)}; ${fechas ? 'con' : 'sin'} fechas)`)
  }

  // El supervisor registra mientras Diseño, sin terminar, pasa la etapa a otra área.
  let ot = await ordenCon()
  let [diseno, supervisor] = [await sesion('diseno'), await sesion('sup.prd')]
  await diseno.hacer(...guardarEtapas(ot, (e) => [{ ...e[0], area_id: mtz.id }]))
  let registro = supervisor.hacer(...actividad(ot, ot.etapas[0], 'Soldar'))
  let espero = await supervisor.esperando()
  await diseno.cerrar()
  let dicho = await registro
  await supervisor.cerrar('rollback')
  comprobar(
    espero && dicho === `La etapa «Corte» es de ${mtz.nombre}: esta actividad va en una etapa de ${prd.nombre}. Si Diseño la acaba de cambiar, vuelve a cargar la pantalla.`,
    `la actividad espera a Diseño y no entra en la etapa que ya es de otra área («${dicho}»)`,
  )

  // Lo mismo si la quita.
  ot = await ordenCon([['Corte', prd, 40], ['Pintura', prd, 20]])
  ;[diseno, supervisor] = [await sesion('diseno'), await sesion('sup.prd')]
  await diseno.hacer(...guardarEtapas(ot, (e) => [e[1]]))
  registro = supervisor.hacer(...actividad(ot, ot.etapas[0], 'Soldar'))
  espero = await supervisor.esperando()
  await diseno.cerrar()
  dicho = await registro
  await supervisor.cerrar('rollback')
  comprobar(espero && dicho === 'Esa etapa no está en esta OT. Si Diseño la acaba de quitar, vuelve a cargar la pantalla y elige otra.', `si la quita, se le dice («${dicho}»)`)

  // Al revés: la actividad entra primero y Diseño, que espera, ya no pasa la etapa.
  ot = await ordenCon()
  ;[diseno, supervisor] = [await sesion('diseno'), await sesion('sup.prd')]
  await supervisor.hacer(...actividad(ot, ot.etapas[0], 'Soldar'))
  const guardado = diseno.hacer(...guardarEtapas(ot, (e) => [{ ...e[0], area_id: mtz.id }]))
  espero = await diseno.esperando()
  await supervisor.cerrar()
  dicho = await guardado
  await diseno.cerrar('rollback')
  comprobar(espero && dicho.startsWith(`La etapa «Corte» ya tiene actividades de ${prd.nombre}: no puede pasar a ${mtz.nombre}.`), `Diseño espera a la actividad y no pasa la etapa («${dicho}»)`)

  // De a dos y a la vez, muchas veces. Antes, dos tareas en la misma etapa, o las
  // fechas y las etapas, se esperaban una a la otra cada tanto y una no entraba.
  // El banco no trae a la jefatura de Diseño: aquí solo hace falta su sesión en la base.
  await consulta(`with nueva as (
      insert into auth.users (id, email) select gen_random_uuid(), 'lider.qa.local@metalwork.test'
       where not exists (select 1 from public.usuarios where correo = 'lider.qa.local@metalwork.test') returning id)
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select n.id, 'JEFATURA', 'DE PRUEBA QA', 'lider.qa.local@metalwork.test', r.id, a.id from nueva n, public.roles r, public.areas a where r.codigo = 'DISENO_LIDER' and a.codigo = 'DIS'`)
  const pareja = {
    'dos supervisores crean una tarea': (o) => [['sup.prd', actividad(o, o.etapas[0], 'Soldar')], ['sup.prd', actividad(o, o.etapas[0], 'Pulir')]],
    'Administración programa y el supervisor crea una tarea': (o) => [['administracion', programar(o.etapas[0])], ['sup.prd', actividad(o, o.etapas[0], 'Soldar')]],
    'Diseño guarda y Administración programa': (o) => [['diseno', guardarEtapas(o, (e) => [{ ...e[0], peso_pct: 45 }])], ['administracion', programar(o.etapas[0])]],
    'La jefatura de Diseño reparte el equipo y Diseño corrige un plano': (o) => [
      ['lider.qa', [`select public.asignar_equipo_diseno($1, '', (select jsonb_object_agg(p.id, '') from public.ot_planos p where p.orden_id = $1))`, [o.id]]],
      ['diseno', [`update public.ot_planos set nombre = 'Corregido' where orden_id = $1`, [o.id]]],
    ],
  }
  for (const [que, pide] of Object.entries(pareja)) {
    const dichos = []
    for (let vuelta = 0; vuelta < 40; vuelta++) {
      const o = await ordenCon()
      if (que.includes('plano')) await planosCon(o, ['A'])
      const abiertas = await Promise.all(pide(o).map(async ([quien, sql]) => ({ s: await sesion(quien), sql })))
      dichos.push(...(await Promise.all(abiertas.map(async ({ s, sql }, i) => {
        await espera(i === vuelta % 2 ? vuelta % 10 : 0)
        const r = await s.hacer(...sql)
        await s.cerrar(r === 'ok' ? 'commit' : 'rollback')
        return r
      }))))
    }
    const malos = dichos.filter((r) => r !== 'ok')
    comprobar(malos.length === 0, `${que} a la vez, 40 veces: entran los dos (${dichos.length - malos.length} de ${dichos.length})${malos[0] ? ` «${malos[0]}»` : ''}`)
  }

  // Dos que quitan a la vez dos planos con el mismo material: el segundo espera, y lee
  // lo que dejó el primero en vez de «Ya existe un registro con esos datos».
  ot = await ordenCon()
  const [planoA, planoB] = await planosCon(ot, ['A', 'B'], 4)
  const [una, dos] = [await sesion('diseno'), await sesion('diseno')]
  const rUna = await una.hacer('delete from public.ot_planos where id = $1', [planoA])
  const quita = dos.hacer('delete from public.ot_planos where id = $1', [planoB])
  espero = await dos.esperando()
  await una.cerrar()
  dicho = await quita
  await dos.cerrar('rollback')
  comprobar(espero && rUna === 'ok' && /^El material «.+» está en el plano B \(4 .+\) y también en la lista sin plano \(4 .+\)\. En la pestaña Materiales deja una sola línea con el total y vuelve a quitar el plano\.$/.test(dicho),
    `dos planos con el mismo material, quitados a la vez: entra uno y al otro se le dice («${dicho}»)`)
}

// ------------------------------------------------------------------ navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(quien, ancho = 1440) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2, hasTouch: ancho < 768, timezoneId: 'America/Lima' })
  const errores = []
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error') errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', `${quien}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${quien}`)
  return { pagina, contexto, errores }
}
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
}
const capturar = (parte, nombre) => parte.screenshot({ path: `${CAPTURAS}/${nombre}.png`, style: '.sticky, .fixed { visibility: hidden !important }' })
const desborda = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const alerta = async (parte) => {
  await parte.locator('[role="alert"]').first().waitFor({ timeout: 20000 }).catch(() => {})
  return limpio(await parte.locator('[role="alert"]').first().innerText({ timeout: 500 }).catch(() => ''))
}

// ------------------------------------------------ 2. En pantalla
for (const ancho of PASOS.includes('2') ? [1440, 390] : []) {
  const ot = await ordenCon([['Corte', prd, 40], ['Pintura', prd, 20]])
  await como('sup.prd', ...actividad(ot, ot.etapas[0], 'Soldar la base'))
  const d = await entrar('diseno', ancho)
  await ir(d.pagina, `/ordenes/${ot.id}?vista=etapas`)
  await d.pagina.getByRole('button', { name: 'Editar o agregar etapa' }).click()
  const formulario = d.pagina.locator('form').filter({ hasText: 'Editar o agregar etapas' })
  await formulario.waitFor({ timeout: 15000 })
  const areaDe = (n) => formulario.locator('select[id^="area-"]').nth(n)
  const pesoDe = (n) => formulario.locator('input[id^="peso-"]').nth(n)
  const guardar = () => formulario.getByRole('button', { name: 'Guardar etapas' }).click()
  await areaDe(0).selectOption(mtz.id)
  await pesoDe(1).fill('25')
  await guardar()
  const porque = await alerta(formulario)
  comprobar(
    porque === `La etapa «Corte» ya tiene actividades de ${prd.nombre}: no puede pasar a ${mtz.nombre}. Déjala en ${prd.nombre} y agrega otra etapa para ${mtz.nombre}.`,
    `a ${ancho}: Diseño no pasa la etapa con trabajo de Producción, y dice qué hacer («${porque}»)`,
  )
  comprobar((await pesoDe(1).inputValue()) === '25' && (await etapasDe(ot)) === 'Corte PRD 40, Pintura PRD 20', `a ${ancho}: lo escrito sigue ahí y nada cambió (${await etapasDe(ot)})`)
  comprobar((await desborda(d.pagina)) <= 0, `a ${ancho}: con el aviso la pantalla no se desliza de costado`)
  await capturar(formulario, `2-area-con-trabajo-${ancho}`)
  await areaDe(0).selectOption(prd.id)
  await areaDe(1).selectOption(mtz.id)
  await guardar()
  await formulario.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  comprobar((await etapasDe(ot)) === 'Corte PRD 40, Pintura MTZ 25', `a ${ancho}: con el área de antes entra lo demás, y la etapa sin trabajo sí pasa (${await etapasDe(ot)})`)
  const delRechazo = d.errores.splice(0)
  comprobar(delRechazo.length === 0, `a ${ancho}: sin errores de consola como Diseño ${delRechazo.join(' | ')}`)

  // Otra pestaña de Diseño y la de Administración, abiertas antes de que Diseño quite la etapa.
  await autorDe(ot)
  const conArmado = [...(await etapasEnLaBase(ot)), { id: await nuevoId(), nombre: 'Armado', area_id: prd.id, peso_pct: 10 }]
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [ot.id, JSON.stringify(conArmado), JSON.stringify(await etapasEnLaBase(ot))])
  const armado = conArmado.at(-1)
  const a = await entrar('administracion', ancho)
  await Promise.all([ir(d.pagina, `/ordenes/${ot.id}/planos`), ir(a.pagina, `/ordenes/${ot.id}?vista=etapas`)])
  await d.pagina.getByRole('button', { name: 'Nuevo plano' }).click()
  const plano = d.pagina.locator('form').filter({ has: d.pagina.locator('#np-nombre') })
  await plano.locator('#np-nombre').fill('Estructura del cajón')
  await plano.locator('#np-etapa').selectOption(armado.id)
  await plano.locator('#np-autor').selectOption({ label: 'PERSONA DE PRUEBA QA' })
  const fila = a.pagina.locator(`li[id="etapa-${armado.id}"]`)
  await fila.getByRole('button', { name: 'Programar fechas' }).click()
  await fila.locator('input[name="inicio"]').fill('2099-01-04')
  await fila.locator('input[name="fin"]').fill('2099-01-09')
  const ahora = await etapasEnLaBase(ot)
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [ot.id, JSON.stringify(ahora.filter((e) => e.id !== armado.id)), JSON.stringify(ahora)])
  await plano.getByRole('button', { name: 'Agregar el plano' }).click()
  await fila.getByRole('button', { name: 'Guardar fechas' }).click()
  const [aDiseno, aAdministracion] = [await alerta(plano), await alerta(fila)]
  comprobar(aDiseno === 'Esa etapa no está en esta OT. Si Diseño la acaba de quitar, vuelve a cargar la pantalla y elige otra.' && (await plano.locator('#np-nombre').inputValue()) === 'Estructura del cajón', `a ${ancho}: el plano para una etapa que se quitó en otra pestaña no entra y lo dice, con lo escrito ahí («${aDiseno}»)`)
  comprobar(aAdministracion === 'Esa etapa ya no está: Diseño la quitó. Vuelve a cargar la pantalla.', `a ${ancho}: y a Administración, al programarla («${aAdministracion}»)`)
  comprobar((await desborda(d.pagina)) <= 0 && (await desborda(a.pagina)) <= 0, `a ${ancho}: ninguna de las dos se desliza de costado`)
  await capturar(plano, `2-etapa-quitada-diseno-${ancho}`)
  await capturar(fila, `2-etapa-quitada-administracion-${ancho}`)

  // Con la pantalla al día, el plano entra en la que queda y la fecha se guarda.
  await Promise.all([ir(d.pagina, `/ordenes/${ot.id}/planos`), ir(a.pagina, `/ordenes/${ot.id}?vista=etapas`)])
  await d.pagina.getByRole('button', { name: 'Nuevo plano' }).click()
  comprobar(!(await plano.locator('#np-etapa').innerText()).includes('Armado') && (await fila.count()) === 0, `a ${ancho}: al volver a cargar, a ninguno se le ofrece la etapa quitada`)
  await plano.locator('#np-nombre').fill('Estructura del cajón')
  await plano.locator('#np-etapa').selectOption(ot.etapas[0].id)
  await plano.locator('#np-autor').selectOption({ label: 'PERSONA DE PRUEBA QA' })
  await plano.getByRole('button', { name: 'Agregar el plano' }).click()
  await plano.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const corte = a.pagina.locator(`li[id="etapa-${ot.etapas[0].id}"]`)
  await corte.getByRole('button', { name: 'Programar fechas' }).click()
  await corte.locator('input[name="inicio"]').fill('2099-01-04')
  await corte.locator('input[name="fin"]').fill('2099-01-09')
  await corte.getByRole('button', { name: 'Guardar fechas' }).click()
  await corte.getByRole('button', { name: 'Cambiar fechas' }).waitFor({ timeout: 20000 }).catch(() => {})
  const quedo = await uno(`select (select string_agg(nombre, ', ') from public.ot_planos where etapa_id = $1) as plano, (select fecha_fin_programada::text from public.ot_etapas where id = $1) as fin`, [ot.etapas[0].id])
  comprobar(/estructura del cajón/i.test(quedo.plano ?? '') && quedo.fin === '2099-01-09', `a ${ancho}: y entran el plano y las fechas (${quedo.plano}, ${quedo.fin})`)

  // El plano con un material anotado se quita, y el material se queda en la lista de la OT.
  const { id: planoId } = await uno('select id from public.ot_planos where etapa_id = $1', [ot.etapas[0].id])
  await anotar(ot, planoId, 4)
  await ir(d.pagina, `/ordenes/${ot.id}/planos`)
  await d.pagina.getByRole('button', { name: 'Quitar el plano' }).click()
  const quitar = d.pagina.locator('form').filter({ hasText: '¿Quitar el plano' })
  comprobar(limpio(await quitar.innerText()).includes('Sus materiales se quedan en la lista de la OT, sin plano. Si uno ya está en un requerimiento, el plano no se podrá quitar.'), `a ${ancho}: antes de quitar el plano dice qué pasa con sus materiales`)
  await capturar(quitar, `2-quitar-plano-${ancho}`)
  await quitar.getByRole('button', { name: 'Sí, quitar' }).click()
  await quitar.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const tras = await uno(`select (select count(*) from public.ot_planos where orden_id = $1)::int as planos,
    (select string_agg(cantidad::float || ' ' || (plano_id is null)::text || ' ' || (etapa_id = $2)::text, ', ') from public.ot_materiales where orden_id = $1) as materiales`, [ot.id, ot.etapas[0].id])
  comprobar(tras.planos === 0 && tras.materiales === '4 true true', `a ${ancho}: el plano se quita y su material sigue en la OT, sin plano y con su etapa (${tras.planos} planos; ${tras.materiales})`)
  const seFue = await d.pagina.getByRole('button', { name: 'Quitar el plano' }).waitFor({ state: 'detached', timeout: 15000 }).then(() => true, () => false)
  comprobar(seFue, `a ${ancho}: y sale de la pantalla`)
  const lista = d.pagina.getByText(/^Plano 1 quitado\. Su material sigue en la lista de la OT, sin plano\.$/)
  comprobar(await lista.evaluate((e) => document.activeElement?.contains(e) ?? false, null, { timeout: 15000 }).catch(() => false), `a ${ancho}: la hoja dice que se quitó y qué pasó con su material, con el cursor ahí`)
  await capturar(d.pagina, `2-plano-quitado-${ancho}`)
  await d.pagina.getByRole('button', { name: 'Nuevo plano' }).click()
  comprobar((await lista.count()) === 0, `a ${ancho}: y al empezar otro plano, ese aviso se va`)

  // El plano con un material ya pedido lo dice al intentarlo; el que tiene PDF, sin
  // preguntar. El pedido desde la OT y el PDF en Storage se ponen a mano en la base.
  const [conPedido, conPdf] = await planosCon({ ...ot, etapas: [ot.etapas[1]] }, ['P', 'Q'])
  await consulta(`insert into public.ot_materiales (id, orden_id, plano_id, etapa_id, material_id, cantidad, area_destino, creado_por)
    select $4, $1, $2, $3, m.id, 1, 'MTZ', u.id from (select id from public.materiales where activo order by codigo offset 1 limit 1) m, public.usuarios u where u.correo = 'diseno.local@metalwork.test'`, [ot.id, conPedido, ot.etapas[1].id, await nuevoId()])
  await consulta(`with rq as (insert into public.requerimientos_materiales (orden_id, area_destino, solicitado_por)
      select $1, 'MTZ', id from public.usuarios where correo = 'sup.mtz.local@metalwork.test' returning id)
    insert into public.requerimiento_material_detalles (requerimiento_id, ot_material_id, cantidad_solicitada) select rq.id, m.id, 1 from rq, public.ot_materiales m where m.plano_id = $2`, [ot.id, conPedido])
  await consulta(`insert into public.ot_plano_versiones (id, plano_id, area_id, revision, nombre_archivo, ruta_storage, creado_por)
    select gen_random_uuid(), $1::uuid, $2, 1, 'plano.pdf', 'planos/qa/' || $1::text || '.pdf', id from public.usuarios where correo = 'diseno.local@metalwork.test'`, [conPdf, mtz.id])
  await ir(d.pagina, `/ordenes/${ot.id}/planos`)
  const tacho = (n) => d.pagina.getByRole('button', { name: 'Quitar el plano' }).nth(n)
  await tacho(0).click()
  await quitar.getByRole('button', { name: 'Sí, quitar' }).click()
  const pedido = await alerta(quitar)
  comprobar(/^El plano P \(«Plano P»\) no se puede quitar: su material «.+» ya está en un requerimiento\. Si el plano cambió, corrígelo o adjunta una nueva versión\.$/.test(pedido), `a ${ancho}: con su material ya pedido, dice cuál es y qué hacer («${pedido}»)`)
  comprobar((await desborda(d.pagina)) <= 0, `a ${ancho}: con ese aviso la pantalla no se desliza de costado`)
  await capturar(quitar, `2-plano-ya-pedido-${ancho}`)
  const enElTacho = (n) => tacho(n).evaluate((b) => document.activeElement === b)
  await quitar.getByRole('button', { name: 'No', exact: true }).click()
  comprobar(await enElTacho(0), `a ${ancho}: con «No», el cursor vuelve al botón de quitar`)
  await tacho(1).click()
  const sinPreguntar = d.pagina.getByText('Este plano ya tiene PDF y no se quita. Una corrección se adjunta como nueva versión del mismo plano.')
  comprobar((await sinPreguntar.waitFor({ timeout: 5000 }).then(() => true, () => false)) && (await quitar.count()) === 0, `a ${ancho}: el que tiene PDF dice que no se quita, sin preguntar`)
  await d.pagina.getByRole('button', { name: 'Cerrar', exact: true }).click()
  comprobar(await enElTacho(1), `a ${ancho}: con «Cerrar», también`)
  comprobar((await sinPreguntar.count()) === 0 && (await uno('select count(*)::int as n from public.ot_planos where orden_id = $1', [ot.id])).n === 2, `a ${ancho}: se cierra, y los dos planos siguen ahí`)
  for (const [quien, x] of [['Diseño', d], ['Administración', a]]) comprobar(x.errores.length === 0, `a ${ancho}: sin errores de consola como ${quien} ${x.errores.join(' | ')}`)
  await Promise.all([d, a].map((x) => x.contexto.close()))
}

async function terminar() {
  await navegador.close()
  await base.end()
  console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} falla(s):\n - ${fallas.join('\n - ')}`)
  process.exit(fallas.length === 0 ? 0 : 1)
}
if (!PASOS.includes('3')) await terminar()

// ------------------------------------------------ 3. Lo que ya se pidió, y lo que volvió
const codigo = `QA_EPT_${sello}`
const und = (await uno(`select id from public.unidades_medida where codigo = 'UND'`)).id
const cat = (await uno(`select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)).id
const material = {}
for (const [clave, nombre] of [
  ['plancha', 'Plancha LAF 2 mm'], ['angulo', 'Ángulo de 2 pulgadas'], ['disco', 'Disco de corte'], ['pintura', 'Pintura base'], ['gris', 'Pintura base gris'],
  ['tubo', 'Tubo cuadrado'], ['tubo2', 'Tubo cuadrado de otra marca'], ['largo', 'Esmeril/Amoladora-Angular-1500W-11000RPM-DWF4314-B2'],
  ['cable', 'Cable vulcanizado'], ['perno', 'Perno de media'], ['perfil', 'Perfil U'], ['perfil2', 'Perfil U de otra marca'], ['chapa', 'Chapa estriada'],
]) {
  material[clave] = await uno(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo)
     values ($1, $2, $3, $4, false, true) returning id, codigo, descripcion`,
    [`QA-EPT-${sello}-${clave.toUpperCase()}`, `${nombre} QA ${sello}`, cat, und],
  )
}
const lista = { plancha: 4, angulo: 5, disco: 2, pintura: 6, tubo: 3, largo: 1, cable: 4, perno: 4, perfil: 3, chapa: 5 }
for (const [clave, n] of Object.entries(lista)) await como('diseno', 'select public.guardar_material_codigo(null, $1, $2, $3, null, null)', [codigo, material[clave].id, n])
const pide = [['plancha', 4], ['angulo', 3], ['pintura', 6], ['tubo', 3], ['largo', 1], ['cable', 4], ['perno', 4], ['perfil', 3], ['chapa', 5]]
const rq = await nuevoId()
await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Trabajo de prueba del banco', null, $4::jsonb)`, [
  rq, mtz.id, codigo, JSON.stringify(pide.map(([clave, n]) => ({ material_id: material[clave].id, cantidad: n }))),
])
// De la pintura hay 2 en Almacén, del cable 1 y las 5 chapas; lo demás falta entero.
await como('almacen', `select public.registrar_ingreso_almacen(gen_random_uuid(), $1, 5, 'INGRESO_GENERAL', 'Ingreso de la prueba', 10, 'PEN', null)`, [material.chapa.id])
const enAlmacen = { pintura: 2, cable: 1, chapa: 5 }
await como('almacen', 'select public.rq_revisar_stock($1, $2::jsonb, null)', [rq, JSON.stringify(pide.map(([clave], i) => ({ item: i + 1, en_stock: enAlmacen[clave] ?? 0 })))])
const lineas = (await consulta('select id from public.requerimiento_lineas where requerimiento_id = $1 order by item', [rq])).map((l) => l.id)
const proveedor = (
  await uno(
    `insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
     select n::text, 'PROVEEDOR DE PRUEBA QA ETAPAS', 'Av. Argentina 457, Lima', '999 333 447'
       from generate_series(20999712000::bigint, 20999712099::bigint) n where public.ruc_es_valido(n::text) limit 1
     on conflict (tipo_documento, numero_documento) do update set activo = true returning id`,
  )
).id
const comprar = async (compra) => {
  const oc = await nuevoId()
  await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, null, null, 'CONTADO', 0, 'PEN', true)`, [
    oc, JSON.stringify(compra.map(([clave, n, linea]) => ({ material_id: material[clave].id, cantidad: n, precio: 10, insumos: [linea] }))), proveedor,
  ])
  return oc
}
await comprar([['gris', 4, lineas[2]]])
await comprar([['cable', 3, lineas[5]]])
await comprar([['perfil2', 3, lineas[7]]])
// Otra persona pide otra vez los mismos pernos, y los perfiles que ya se compraron en otra marca.
await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Trabajo de prueba del banco', null, $4::jsonb)`, [
  await nuevoId(), mtz.id, codigo, JSON.stringify([{ material_id: material.perno.id, cantidad: 4 }, { material_id: material.perfil.id, cantidad: 3 }]),
])
// Almacén presta 2 de las 5 chapas a otra unidad y Requerimientos pide reponerlas.
const prestamo = await nuevoId()
const deAlmacen = (await uno(`select id from public.usuarios where correo = 'almacen.local@metalwork.test'`)).id
await consulta(`insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ('evidencias-almacen', $1::text || '/' || $2::text || '.jpg', $1::uuid, $1::text, '{"mimetype": "image/jpeg", "size": 2048}')`, [deAlmacen, prestamo])
await como('almacen', `select public.registrar_prestamo_entre_codigos($1, $2, 2, null, $3, 'Salida urgente para otra unidad', 'Operario de prueba', $4, null, $5::jsonb, 'La otra unidad sale hoy y la suya no llega')`, [
  prestamo, material.chapa.id, `${codigo}_B`, `${deAlmacen}/${prestamo}.jpg`, JSON.stringify([{ codigo, cantidad: 2 }]),
])
await como('requerimientos', `select public.registrar_rq_de_reposicion((select id from public.prestamos_entre_codigos where movimiento_id = $1), $2, $3, 'Reposición de lo prestado a otra unidad', null)`, [prestamo, await nuevoId(), mtz.id])
// El tubo de otra marca llega y vuelve entero: el proveedor no lo repone.
const ocTubo = await comprar([['tubo2', 3, lineas[3]]])

const PANTALLAS = [['diseno', '/diseno/codigo'], ['gerencia', '/codigos-internos/detalle'], ['almacen', '/seguimiento/codigo']]
const filas = (pagina) => pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((tr) => ({ material: tr.dataset.material, texto: tr.innerText.replace(/\s+/g, ' ').trim() })))
const seSale = (pagina) => pagina.locator('table').filter({ has: pagina.locator('tr[data-material]') }).evaluate((t) => t.parentElement.scrollWidth - t.parentElement.clientWidth)
async function mirar(quien, ruta, ancho, que, nombre) {
  const { pagina, contexto, errores } = await entrar(quien, ancho)
  await ir(pagina, `${ruta}?${new URLSearchParams({ codigo, vista: 'materiales' })}`)
  const trs = await filas(pagina)
  for (const [clave, tiene, noTiene] of que) {
    const texto = trs.find((f) => f.material === material[clave].codigo)?.texto ?? 'no está'
    comprobar(tiene.every((t) => texto.includes(t)) && noTiene.every((t) => !texto.includes(t)), `${quien} a ${ancho}: ${clave}, «${tiene.join('» y «')}» (${texto})`)
  }
  comprobar((await desborda(pagina)) <= 0 && (await seSale(pagina)) <= 0, `${quien} a ${ancho}: la tabla cabe entera`)
  comprobar(errores.length === 0, `sin errores de consola como ${quien} a ${ancho} ${errores.join(' | ')}`)
  const tarjeta = pagina.locator('div').filter({ has: pagina.locator('tr[data-material]') }).filter({ hasText: 'contra lo comprado y lo salido' }).last()
  await capturar(tarjeta, `3-${nombre}-${quien}-${ancho}`)
  await contexto.close()
}
for (const ancho of [1440, 390]) {
  await Promise.all(PANTALLAS.map(([quien, ruta]) => mirar(quien, ruta, ancho, [
    ['plancha', ['Pedido', 'En requerimiento: 4 UND.'], ['Pedido en parte', 'Sin pedir']],
    ['angulo', ['Pedido en parte', 'En requerimiento: 3 UND.'], ['Sin pedir']],
    ['disco', ['Sin pedir'], ['En requerimiento']],
    ['pintura', ['Con reemplazo', `En su lugar: 4 UND de «${material.gris.descripcion}».`, 'En requerimiento: 2 UND.'], ['Sin pedir']],
    ['gris', ['Reemplazo'], ['En requerimiento']],
    ['tubo', ['Con reemplazo', 'En su lugar: 3 UND'], ['En requerimiento']],
    ['largo', ['Pedido', 'En requerimiento: 1 UND.'], ['Sin pedir']],
    ['cable', ['En camino', 'En requerimiento: 1 UND.'], ['Pedido', 'Pasa lo diseñado']],
    ['perno', ['Pasa lo diseñado', 'En requerimiento: 8 UND.'], ['Pedido']],
    ['perfil', ['Pasa lo diseñado', 'En su lugar: 3 UND', 'En requerimiento: 3 UND.'], ['Con reemplazo']],
    ['chapa', ['Pedido', 'En requerimiento: 5 UND.'], ['Pasa lo diseñado', 'Pedido en parte']],
  ], 'lo-pedido')))
}

if ((await uno('select aprobacion from public.ordenes_compra_materiales where id = $1', [ocTubo])).aprobacion === 'POR_APROBAR') await como('gerencia', 'select public.aprobar_compra($1)', [ocTubo])
await como('logistica', 'select public.mandar_compra_a_recojo($1)', [ocTubo])
await como('logistica', 'select public.programar_recojo($1, 25, null)', [ocTubo])
for (const paso of ['marcar_compra_en_recojo', 'marcar_compra_recogida', 'marcar_compra_dejada_almacen']) await como('conductor', `select public.${paso}($1)`, [ocTubo])
const ingreso = await nuevoId()
const pendiente = await uno('select id, cantidad from public.ingresos_pendientes_almacen where orden_compra_id = $1', [ocTubo])
await como('almacen', 'select public.validar_ingresos_compra($1, $2::jsonb, null)', [ocTubo, JSON.stringify([{ id: pendiente.id, movimiento_id: ingreso, cantidad: Number(pendiente.cantidad) }])])
await como('almacen', 'select public.devolver_al_proveedor($1, $2, 3, $3, $4, false)', [await nuevoId(), ingreso, 'GR-QA', 'Llegaron doblados'])
for (const ancho of [1440, 390]) {
  await Promise.all(PANTALLAS.map(([quien, ruta]) => mirar(quien, ruta, ancho, [
    ['tubo', ['Pedido', 'En requerimiento: 3 UND.'], ['Con reemplazo', 'En su lugar', 'Sin pedir']],
    ['tubo2', ['no está'], []],
  ], 'lo-devuelto')))
}

await terminar()
