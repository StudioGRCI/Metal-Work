/**
 * Las listas que pasan de mil filas llegan enteras (Supabase corta cada
 * respuesta en mil sin decirlo, y el banco hace lo mismo). Con la cuenta de cada
 * puesto, nunca ADMIN:
 *
 *   1. Almacén, en su Dashboard: «Bajo su stock mínimo» y «Materiales con saldo»
 *      cuentan todos los materiales.
 *   2. Logística, en «Valorización del almacén»: cuántos hay con saldo y cuánto
 *      valen, contando los últimos por orden alfabético.
 *   3. Diseño, en la pestaña Materiales de una OT: el último del catálogo se
 *      encuentra y se puede elegir.
 *   4. Calidad, al registrar una inspección: el último código trae sus etapas.
 *   5. Recursos Humanos, en «Reporte diario» y en su Dashboard: todos los
 *      reportes del mes, también los de los primeros días.
 *
 * Siembra por SQL 1,100 materiales con su saldo y su precio, 1,100 etapas y
 * 1,050 reportes del mes, y al terminar los quita. Solo en el banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM.
 */
import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const q = async (sql, v = []) => (await base.query(sql, v)).rows
const uno = async (sql, v = []) => (await q(sql, v))[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const con = (n) => n.toLocaleString('en-US')

async function enReplica(hacer) {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    await hacer()
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------------------------ la siembra
const sello = Date.now().toString().slice(-6)
const MATERIALES = 1100
const CODIGOS = 22 // de 50 etapas cada uno
const REPORTES = 1050
const MARCA = `ZZ PRUEBA ${sello}` // al final de cualquier lista en orden alfabético
const CODIGO = `ZZQA${sello}`
const quien = async (cuenta) => (await uno('select id from public.usuarios where correo = $1', [`${cuenta}.local@metalwork.test`])).id
const [almacen, logistica, supervisor] = [await quien('almacen'), await quien('logistica'), await quien('sup.prd')]

async function sembrar() {
  await enReplica(async () => {
    const { categoria_id, unidad_medida_id } = await uno('select categoria_id, unidad_medida_id from public.materiales where activo and not de_oficina order by codigo limit 1')
    // Con saldo 3 y mínimo 5: todos bajo su mínimo.
    await q(
      `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, stock_minimo, creado_por)
       select 'ZQ${sello}-' || lpad(n::text, 4, '0'), $1 || ' ' || lpad(n::text, 4, '0'), $2, $3, 5, $4 from generate_series(1, $5::integer) n`,
      [MARCA, categoria_id, unidad_medida_id, almacen, MATERIALES],
    )
    await q(
      `insert into public.movimientos_materiales (id, tipo, cantidad, documento_referencia, registrado_por, material_id, origen)
       select gen_random_uuid(), 'INGRESO', 3, 'Saldo de prueba ${sello}', $1, id, 'SALDO_INICIAL' from public.materiales where descripcion like $2`,
      [almacen, `${MARCA} %`],
    )
    await q(
      `insert into public.valorizaciones_material (id, material_id, precio, moneda, registrado_por) select gen_random_uuid(), id, 10, 'PEN', $1 from public.materiales where descripcion like $2`,
      [logistica, `${MARCA} %`],
    )
    await q(
      `insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, creado_por)
       select $1 || '_' || lpad(c::text, 2, '0'), n, 'Etapa ' || n, (select id from public.areas where activo and not es_oficina order by orden_secuencia limit 1), $2
         from generate_series(1, $3::integer) c, generate_series(1, 50) n`,
      [CODIGO, logistica, CODIGOS],
    )
    // Del día 1 al de hoy, en ronda: los primeros días son los que se perdían.
    await q(
      `insert into public.reportes_diarios (fecha, codigo_interno, asunto, descripcion, registrado_por)
       select d.mes + (n % (d.hoy - d.mes + 1)), 'PLANTA', $1, 'Reporte de prueba', $2
         from (select h as hoy, date_trunc('month', h)::date as mes from (select (now() at time zone 'America/Lima')::date as h) x) d, generate_series(1, $3::integer) n`,
      [MARCA, supervisor, REPORTES],
    )
  })
}
async function dejarComoEstaba() {
  await enReplica(async () => {
    const suyos = `(select id from public.materiales where descripcion like $1)`
    await q(`delete from public.valorizaciones_material where material_id in ${suyos}`, [`${MARCA} %`])
    await q(`delete from public.movimientos_materiales where material_id in ${suyos}`, [`${MARCA} %`])
    await q('delete from public.materiales where descripcion like $1', [`${MARCA} %`])
    await q('delete from public.codigo_etapas where codigo_interno like $1', [`${CODIGO}\\_%`])
    await q('delete from public.reportes_diarios where asunto = $1', [MARCA])
  })
}

// ---------------------------------------------------------------- el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
async function conCuenta(cuenta, hacer) {
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Lima', locale: 'es-PE' })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('WebSocket')) errores.push(`${cuenta}: ${m.text().slice(0, 300)}`)
  })
  await pagina.goto(`${BASE}/ingresar`)
  await conReact(pagina)
  await pagina.fill('input[type="email"]', `${cuenta}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await pagina.click('button[type="submit"]')
  await pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 })
  await hacer(pagina)
  await contexto.close()
}
const ir = async (pagina, ruta) => {
  await pagina.goto(`${BASE}${ruta}`)
  await conReact(pagina)
}
/** La cifra del Dashboard o de la pantalla con ese rótulo. */
const cifra = async (pagina, rotulo) => {
  const tarjeta = pagina.locator('main a, main dl > div').filter({ hasText: rotulo }).first()
  await tarjeta.waitFor({ state: 'visible', timeout: 20000 })
  return limpio(await tarjeta.innerText())
}

let salida = 1
try {
  await sembrar()
  const real = await uno(
    `select (select count(*) from public.materiales where activo)::integer as activos,
            (select count(*) from public.v_existencias_materiales where existencia > 0)::integer as con_saldo,
            (select count(*) from public.materiales m join public.v_existencias_materiales e on e.material_id = m.id where m.activo and e.existencia < m.stock_minimo)::integer as bajo,
            (select count(*) from public.codigo_etapas where quitada_en is null)::integer as etapas,
            (select count(*) from public.reportes_diarios where anulado_en is null and fecha >= date_trunc('month', (now() at time zone 'America/Lima')))::integer as reportes`,
  )
  console.log(`     en la base: ${JSON.stringify(real)}`)

  await conCuenta('almacen', async (pagina) => {
    await ir(pagina, '/')
    const bajo = await cifra(pagina, 'Bajo su stock mínimo')
    comprobar(bajo.includes(` ${real.bajo} `), `Almacén: bajo su mínimo, los ${real.bajo} («${bajo}»)`)
    const saldo = await cifra(pagina, 'Materiales con saldo')
    comprobar(saldo.includes(` ${real.con_saldo} `), `Almacén: con saldo, los ${real.con_saldo} («${saldo}»)`)
  })
  await conCuenta('logistica', async (pagina) => {
    await ir(pagina, '/compras/valorizacion')
    const saldo = await cifra(pagina, 'Materiales con saldo')
    comprobar(saldo.includes(con(real.con_saldo)) || saldo.includes(String(real.con_saldo)), `Logística: la valorización cuenta los ${real.con_saldo} («${saldo}»)`)
    const ultimo = `${MARCA} ${String(MATERIALES).padStart(4, '0')}`
    comprobar((await pagina.getByText(ultimo, { exact: true }).count()) > 0, 'Logística: y trae el último por orden alfabético')
  })
  await conCuenta('diseno', async (pagina) => {
    const { id } = await uno(`select id from public.ordenes_trabajo where estado = 'EN_PROCESO' order by numero limit 1`)
    await ir(pagina, `/ordenes/${id}?vista=materiales`)
    // Con código interno, lo propio de la OT va debajo y plegado.
    const soloDeLaOt = pagina.getByText('Materiales solo de esta OT', { exact: true })
    if (await soloDeLaOt.count()) await soloDeLaOt.click()
    await pagina.getByRole('button', { name: /Agregar material/ }).first().click()
    await pagina.locator('#nm-material').click()
    const ultimo = `${MARCA} ${String(MATERIALES).padStart(4, '0')}`
    await pagina.keyboard.type(ultimo)
    await pagina.locator('[role="option"]').first().waitFor({ timeout: 5000 }).catch(() => {})
    const opciones = await pagina.locator('[role="option"]').allInnerTexts()
    comprobar(opciones.some((o) => o.includes(ultimo)), `Diseño: el último material del catálogo (${real.activos} activos) se encuentra en la OT («${limpio(opciones[0])}»)`)
  })
  await conCuenta('calidad', async (pagina) => {
    await ir(pagina, '/calidad')
    await pagina.locator('[data-registrar-inspeccion]').first().click()
    await pagina.locator('#calidad-codigo').click()
    const ultimo = `${CODIGO}_${CODIGOS}`
    await pagina.keyboard.type(ultimo)
    await pagina.locator('[role="option"]').filter({ hasText: ultimo }).first().click()
    const etapas = await pagina.locator('#calidad-etapa option').count()
    comprobar(etapas === 51, `Calidad: el último código (${real.etapas} etapas en total) trae las suyas (${Math.max(0, etapas - 1)} de 50)`)
  })
  await conCuenta('rrhh', async (pagina) => {
    await ir(pagina, '/')
    const delMes = await cifra(pagina, 'Reportes diarios del mes')
    comprobar(delMes.includes(` ${real.reportes} `), `Recursos Humanos: el Dashboard cuenta los ${real.reportes} del mes («${delMes}»)`)
    await ir(pagina, '/reportes-diarios')
    // Las tarjetas llegan después de la página: sin esperarlas contaba cero a ratos.
    await pagina.locator('main [data-reporte]').first().waitFor({ state: 'visible', timeout: 30000 })
    const cuantos = await pagina.locator('main [data-reporte]').count()
    comprobar(cuantos >= real.reportes, `Recursos Humanos: la lista trae los ${real.reportes} reportes del mes (${cuantos} tarjetas)`)
  })
  salida = 0
} finally {
  await dejarComoEstaba()
  await navegador.close()
  await base.end()
}
if (errores.length) {
  console.log(`Errores de consola:\n${errores.join('\n')}`)
  fallas.push('errores de consola')
}
console.log(fallas.length ? `\n${fallas.length} FALLAS` : '\nTodo bien')
process.exit(fallas.length ? 1 : salida)
