/**
 * Descarga con clic real el ESTADO DE CUENTA GENERAL CONTRATISTAS en Excel y lo
 * lee celda por celda (StudioGRCI, 2026-12-10: «un botón en subcontratos para
 * descargar un excel con este modelo»), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. RR. HH. tiene «Estado de cuenta» en su lista; la ventana trae hoy, no deja
 *      un día después de hoy y descarga el Excel.
 *   2. El Excel tiene el modelo: título, fecha, cabecera de la B a la T, un bloque
 *      por contratista con su fila de préstamos y su TOTAL, y las fórmulas.
 *      Cada subcontrato que da la base está, con su monto y lo pagado.
 *   3. Administración lo ve en la mano de obra y no en «Otros terceros»;
 *      Tesorería lo descarga; el supervisor de Producción no.
 *
 * La demo no trae mano de obra subcontratada: la siembra el recorrido, con las
 * funciones de la base y la sesión del puesto que da cada paso. Un contratista con
 * dos reportes de avance y dos recibos pagados (uno antes de la semana del corte y
 * otro en ella) y otro contratista sin avance ni pagos.
 *
 * Capturas en teléfono (390) y monitor (1440) de la lista y de la ventana.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  rrhh: process.env.RRHH ?? 'rrhh.local@metalwork.test',
  administracion: process.env.ADMINISTRACION ?? 'administracion.local@metalwork.test',
  tesoreria: process.env.TESORERIA ?? 'tesoreria.local@metalwork.test',
  supervisorPrd: process.env.SUPERVISOR_PRD ?? 'sup.prd.local@metalwork.test',
  gerencia: process.env.GERENCIA ?? 'gerencia.local@metalwork.test',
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

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

/** Corre `sql` con la sesión de `correo` y el rol authenticated, no como dueño de las tablas. */
async function como(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const { rows: [u] } = await base.query('select id::text from public.usuarios where correo = $1', [correo])
    await base.query(
      `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true),
              set_config('request.jwt.claim.role', 'authenticated', true)`,
      [JSON.stringify({ sub: u.id, role: 'authenticated' }), u.id],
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
/** Lo que la base le da a RR. HH. al corte, leído con su sesión y su rol. */
const loQueDaLaBase = (corte) => como(CUENTAS.rrhh, 'select * from public.estado_de_cuenta_contratistas($1::date)', [corte])

const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())

// ============================================ 0. La mano de obra subcontratada que la demo no trae
{
  const sello = Date.now().toString().slice(-7)
  const hace = (d) => new Date(Date.parse(`${hoy}T12:00:00Z`) - d * 86400000).toISOString().slice(0, 10)
  const rucDe = async (cuerpo) =>
    (await base.query(`select r from (select $1 || d as r from generate_series(0, 9) d) x where public.ruc_es_valido(r) limit 1`, [cuerpo])).rows[0].r
  const archivo = async (correo, subcontrato) => {
    const { rows: [u] } = await base.query('select id::text from public.usuarios where correo = $1', [correo])
    const ruta = `${subcontrato}/${crypto.randomUUID()}.pdf`
    // Como dueño de las tablas: el banco no aplica Storage al sembrar.
    await base.query(
      `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
       values ('subcontratos', $1, $2::uuid, $2::text, '{"mimetype":"application/pdf","size":84000}')`,
      [ruta, u.id],
    )
    return ruta
  }
  const { rows: [{ codigo }] } = await base.query(
    `select u.codigo_interno as codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
      where o.estado <> 'ANULADA' and u.codigo_interno is not null and o.tipo_trabajo::text not in ('GARANTIA', 'MANTENIMIENTO')
      order by o.numero limit 1`,
  )
  // Las cuentas de la demo ya tienen esos días cerrados: Tesorería abre una para estos pagos.
  const caja = crypto.randomUUID()
  await como(CUENTAS.tesoreria, `select public.guardar_caja($1, $2, 'EFECTIVO', null, 'PEN', 5000, $3::date, true, null)`, [caja, `Efectivo de prueba ${sello}`, hace(20)])
  const subcontrato = async (nombre, cuerpo, trabajo, monto) => {
    const contratista = crypto.randomUUID()
    const id = crypto.randomUUID()
    await como(CUENTAS.rrhh, `select public.guardar_subcontratista_mano_obra($1, $2, $3, null, 'BCP', $4, null, true)`,
      [contratista, await rucDe(cuerpo), `${nombre} ${sello}`, `1911${sello}012`])
    await como(CUENTAS.rrhh, `select public.registrar_subcontrato_mano_obra($1, $2, $3, $4, 'PEN', $5, $6::date, null, 'PRD')`,
      [id, contratista, codigo, trabajo, monto, hace(20)])
    // El costo de la mano de obra lo aprueba Gerencia antes de que Tesorería pague.
    await como(CUENTAS.gerencia, 'select public.subcontratos_decidir_costo($1, true, $2, null)', [id, monto])
    return id
  }
  const conPagos = await subcontrato('Soldador de prueba', `10${sello}1`, 'Soldadura de la estructura', 3000)
  await subcontrato('Pintor de prueba', `10${sello}2`, 'Pintura del bastidor', 1500)
  for (const [dias, avance] of [[7, 30], [0, 55]]) {
    await como(CUENTAS.supervisorPrd,
      `select public.registrar_reporte_diario(gen_random_uuid(), $1::date, $2, 'Soldadura de la estructura', 'Avance del subcontrato de prueba.', $3::jsonb)`,
      [hace(dias), codigo, JSON.stringify([{ subcontrato_id: conPagos, avance }])])
  }
  for (const [n, emitido, pagado, monto] of [[1, 12, 9, 800], [2, 3, 1, 700]]) {
    const recibo = crypto.randomUUID()
    await como(CUENTAS.rrhh, `select public.registrar_recibo_honorarios($1, $2, $3, $4::date, 'Avance de la soldadura', $5, false, $6)`,
      [recibo, conPagos, `E001-${n}`, hace(emitido), monto, await archivo(CUENTAS.rrhh, conPagos)])
    await como(CUENTAS.tesoreria, 'select public.registrar_pago_recibo_honorarios(gen_random_uuid(), $1, $2::date, $3, $4, $5, null)',
      [recibo, hace(pagado), `OP-${sello}-${n}`, await archivo(CUENTAS.tesoreria, conPagos), caja])
  }
  const suya = (await loQueDaLaBase(hoy)).find((f) => f.subcontrato_id === conPagos)
  comprobar(
    Number(suya?.monto) === 3000 && Number(suya?.pagado_antes) === 800 && Number(suya?.pagado_semana) === 700 &&
      Number(suya?.avance_antes) === 30 && Number(suya?.avance_corte) === 55,
    `la base da el subcontrato sembrado con su avance y sus pagos: pasado ${suya?.avance_antes} %, al corte ${suya?.avance_corte} %, pagado antes ${suya?.pagado_antes}, en la semana ${suya?.pagado_semana}`,
  )
}

/**
 * La red quieta, sin colgarse: con Next 16 una precarga del menú puede quedar
 * «abierta» para siempre en Playwright y `networkidle` no llega nunca.
 */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await quieta(pagina)
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const contexto = await navegador.newContext({
    viewport,
    isMobile: viewport.width < 500,
    hasTouch: viewport.width < 500,
    timezoneId: 'America/Lima',
    acceptDownloads: true,
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

// ============================================ 1. RR. HH. descarga
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh)
  await ir(pagina, '/rrhh/subcontratos')
  const boton = pagina.locator('[data-estado-de-cuenta]')
  comprobar((await boton.count()) === 1, 'RR. HH. tiene «Estado de cuenta» en su lista')
  await boton.click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.waitFor()
  comprobar(limpio(await ventana.locator('h2').first().textContent()) === 'Estado de cuenta de contratistas de mano de obra', 'se abre la ventana, que dice que es de la mano de obra')
  const fecha = ventana.locator('#estado-de-cuenta-corte')
  comprobar((await fecha.inputValue()) === hoy && (await fecha.getAttribute('max')) === hoy, `trae hoy (${hoy}) y no deja pasar de hoy`)
  await pagina.screenshot({ path: join(CAPTURAS, 'estado-de-cuenta-1440-ventana.png') })

  const semana = limpio(await ventana.locator('[data-semana-del-corte]').textContent())
  comprobar(/^Avance pasado al \d\d\/\d\d; pagos de la semana del \d\d\/\d\d al \d\d\/\d\d\.$/.test(semana), `dice a la vista qué semana cuenta: «${semana}»`)
  await fecha.fill('2099-01-01')
  comprobar(
    (await ventana.locator('[data-descargar-estado-de-cuenta]').isDisabled()) && (await ventana.getByText('Elige un día hasta hoy.').count()) === 1,
    'un día después de hoy no se descarga, y lo dice',
  )
  await fecha.fill('')
  comprobar((await ventana.getByText('Elige la fecha de corte.').count()) === 1, 'sin fecha, pide la fecha (no «hasta hoy»)')
  await fecha.fill(hoy)

  // La sesión que vence con la ventana abierta: no baja la página de ingreso, lo dice dentro.
  const cookies = await contexto.cookies()
  await contexto.clearCookies()
  // Con Enter en la fecha, el cursor no sale de la ventana mientras prepara.
  await pagina.route('**/subcontratos/estado-de-cuenta?**', async (ruta) => {
    await new Promise((r) => setTimeout(r, 800))
    await ruta.continue()
  })
  await fecha.focus()
  await pagina.keyboard.press('Enter')
  await pagina.waitForTimeout(300)
  comprobar(
    await pagina.evaluate(() => document.activeElement?.id === 'estado-de-cuenta-corte' && document.querySelector('[data-semana-del-corte]')?.textContent === 'Preparando el Excel…'),
    'mientras prepara, el cursor sigue en la fecha y se dice «Preparando el Excel…»',
  )
  // Esperando a que termine la que está en curso: si no, a veces la contesta dos veces.
  await pagina.unrouteAll({ behavior: 'wait' })
  const aviso = ventana.locator('[data-error-estado-de-cuenta]')
  await aviso.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(
    (await ventana.isVisible()) && /la sesión venció/.test(limpio(await aviso.textContent().catch(() => ''))),
    `sin sesión, la ventana sigue abierta y lo dice: «${limpio(await aviso.textContent().catch(() => ''))}»`,
  )
  comprobar(
    await pagina.evaluate(() => document.activeElement?.hasAttribute('data-error-estado-de-cuenta') === true),
    'tras el aviso, el cursor está en él, dentro de la ventana (no detrás)',
  )
  await contexto.addCookies(cookies)

  // Enter en la fecha descarga, como el botón.
  await fecha.focus()
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.keyboard.press('Enter')])
  comprobar(descarga.suggestedFilename() === `MW-Estado-de-cuenta-contratistas-${hoy}.xlsx`, `el archivo se llama ${descarga.suggestedFilename()}`)
  const ruta = join(CAPTURAS, descarga.suggestedFilename())
  await descarga.saveAs(ruta)
  await ventana.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {})
  comprobar(!(await ventana.isVisible().catch(() => false)), 'la ventana se cierra cuando el archivo bajó')

  // ============================================ 2. El Excel, celda por celda
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.readFile(ruta)
  const h = libro.worksheets[0]
  comprobar(h.name === `${hoy.slice(8, 10)}.${hoy.slice(5, 7)}.${hoy.slice(2, 4)}`, `la hoja se llama como el día de corte: ${h.name}`)
  comprobar(h.getCell('E1').value === 'ESTADO DE CUENTA CONTRATISTAS - METAL WORK PERU S.A.C.', 'el título del modelo')
  comprobar(h.getCell('E2').value instanceof Date && h.getCell('E2').value.toISOString().slice(0, 10) === hoy, 'la fecha de corte en E2')
  const cabecera = []
  for (let c = 2; c <= 20; c++) cabecera.push(String(h.getRow(4).getCell(c).value ?? ''))
  comprobar(
    cabecera[0] === 'CONTRATISTA' && cabecera[3] === 'TRABAJOS REALIZADOS' && cabecera[4] === 'COSTO TOTAL' && cabecera[15] === 'SE DEBE PAGAR HOY' && cabecera[18] === 'DEUDA ACTUAL',
    `la cabecera de la B a la T: ${cabecera.join(' | ')}`,
  )

  const filas = await loQueDaLaBase(hoy)
  const porNumero = new Map()
  const totales = []
  const prestamos = []
  h.eachRow((r, n) => {
    if (n < 5) return
    const d = r.getCell('D').value
    if (typeof d === 'string' && /^SC-/.test(d)) porNumero.set(d, r)
    if (r.getCell('B').value === 'TOTAL') totales.push(r)
    if (String(r.getCell('C').value ?? '').startsWith('PRESTAMOS')) prestamos.push(r)
  })
  comprobar(porNumero.size === filas.length, `cada subcontrato que da la base está: ${porNumero.size} de ${filas.length}`)
  const contratistas = new Set(filas.map((f) => `${f.subcontratista_id}|${f.moneda}`)).size
  comprobar(totales.length === contratistas && prestamos.length === contratistas, `un TOTAL y una fila de préstamos por contratista: ${totales.length} de ${contratistas}`)
  let cuadran = 0
  for (const f of filas) {
    const r = porNumero.get(f.numero)
    if (!r) continue
    const ok =
      Number(r.getCell('F').value) === Number(f.monto) &&
      Number(r.getCell('L').value) === Number(f.pagado_antes) &&
      Number(r.getCell('M').value) === Number(f.pagado_semana) &&
      (f.avance_corte === null ? r.getCell('H').value === null : Math.abs(Number(r.getCell('H').value) - Number(f.avance_corte) / 100) < 1e-9) &&
      (f.avance_antes === null ? r.getCell('G').value === null : Math.abs(Number(r.getCell('G').value) - Number(f.avance_antes) / 100) < 1e-9) &&
      String(r.getCell('E').value).includes(f.descripcion.trim().toUpperCase()) &&
      String(r.getCell('E').value).includes(f.codigo_interno.toUpperCase())
    if (ok) cuadran++
    else console.log('   no cuadra:', f.numero, r.values)
  }
  comprobar(filas.length >= 2 && cuadran === filas.length, `monto, pagos, avance y trabajo cuadran con la base en ${cuadran} de ${filas.length}`)
  const una = [...porNumero.values()][0]
  if (una) {
    const n = una.number
    comprobar(
      una.getCell('I').value?.formula === `H${n}-G${n}` && una.getCell('J').value?.formula === `F${n}*H${n}` && una.getCell('P').value?.formula === `J${n}-N${n}`,
      'las fórmulas del modelo en cada fila (diferencia, monto al %, lo que se debe)',
    )
  }
  {
    const r = [...porNumero.values()][0]
    comprobar(Boolean(r?.getCell('S').border?.left && r?.getCell('T').border?.right && totales[0]?.getCell('T').border?.bottom),
      'las columnas S y T y el TOTAL llevan sus bordes hasta la T')
  }
  const primerTotal = totales[0]
  if (primerTotal) {
    comprobar(String(primerTotal.getCell('F').value?.formula ?? '').startsWith('SUM('), 'el TOTAL suma con fórmula')
  }
  const debe = [...porNumero.values()].map((r) => r.getCell('Q').value).find((v) => v && typeof v === 'object' && 'formula' in v)
  comprobar(Boolean(debe?.formula?.match(/^K\d+\+O\d+-R\d+$/)), `«SE DEBE PAGAR HOY» con la fórmula del modelo: ${debe?.formula}`)
  comprobar(errores.length === 0, `sin errores de consola (${errores.length})`)
  await contexto.close()
}

// Las capturas en el teléfono: la lista y la ventana.
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, CELULAR)
  await ir(pagina, '/rrhh/subcontratos')
  await pagina.screenshot({ path: join(CAPTURAS, 'estado-de-cuenta-390-lista.png') })
  const caja = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(caja <= 0, `en el teléfono la página no se sale de costado (${caja} px)`)
  await pagina.locator('[data-estado-de-cuenta]').click()
  await pagina.locator('[role="dialog"]').waitFor()
  await pagina.screenshot({ path: join(CAPTURAS, 'estado-de-cuenta-390-ventana.png') })
  comprobar(errores.length === 0, `sin errores de consola en el teléfono (${errores.length})`)
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.rrhh)
  await ir(pagina, '/rrhh/subcontratos')
  await pagina.screenshot({ path: join(CAPTURAS, 'estado-de-cuenta-1440-lista.png') })
  await contexto.close()
}

// ============================================ 3. Los demás puestos
{
  const { pagina, contexto } = await entrar(CUENTAS.administracion)
  await ir(pagina, '/subcontratos?tipo=MANO_OBRA')
  comprobar((await pagina.locator('[data-estado-de-cuenta]').count()) === 1, 'Administración lo ve en la mano de obra')
  await ir(pagina, '/subcontratos?tipo=OTRO')
  comprobar((await pagina.locator('[data-estado-de-cuenta]').count()) === 0, 'y no en «Otros terceros»')
  await ir(pagina, '/subcontratos?tipo=todos')
  comprobar((await pagina.locator('[data-estado-de-cuenta]').count()) === 1, 'y en «Todos», donde entran Tesorería y Gerencia')
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.tesoreria)
  const r = await pagina.request.get(`${BASE}/subcontratos/estado-de-cuenta?corte=${hoy}`)
  comprobar(r.status() === 200 && (r.headers()['content-type'] ?? '').includes('spreadsheetml'), 'Tesorería lo descarga')
  const futuro = await pagina.request.get(`${BASE}/subcontratos/estado-de-cuenta?corte=2099-01-01`)
  comprobar((futuro.headers()['content-disposition'] ?? '').includes(`-${hoy}.xlsx`), 'un corte después de hoy se toma como hoy')
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.supervisorPrd)
  const r = await pagina.request.get(`${BASE}/subcontratos/estado-de-cuenta?corte=${hoy}`)
  comprobar(!(r.headers()['content-type'] ?? '').includes('spreadsheetml'), `el supervisor de Producción no lo descarga (${r.status()} ${r.url().replace(BASE, '')})`)
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.error(`\n${fallas.length} falla(s).`)
  process.exit(1)
}
console.log('\nTodo ok.')
