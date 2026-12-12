/**
 * Entrega 7 de las observaciones de Administración (RR. HH., pedidos 31 a 34),
 * con la cuenta de cada puesto y nunca con ADMIN:
 *
 *   32. RR. HH. busca a una persona en Personal por su nombre y por el año y
 *       el mes en que ingresó: sale ella sola; con otro año, nadie.
 *   34. Los indicadores del mes: RR. HH., Gerencia y Administración ven las
 *       tardanzas, los permisos y las faltas sin justificar de la persona y de
 *       su área, con las cifras de la base; el Excel y el PDF bajan. Almacén
 *       no entra.
 *   31. El supervisor de Maestranza evalúa desde el teléfono: elige a la
 *       persona de la lista (la de su área primero; se llenan su nombre,
 *       puesto y área), marca los veinte criterios, guarda y la envía a RR. HH.
 *       (decisión del 2026-12-12). Administración la ve y baja el reporte en
 *       Excel y PDF, pero no la recibe; RR. HH. la ve en «Por recibir» y la
 *       recibe. Gerencia abre la pantalla (evalúa a los suyos) y no la ve.
 *   33. Administración baja el perfil de la persona en Excel, PDF y Word, y el
 *       Excel lleva la evaluación; el de RR. HH. lleva el DNI y la evaluación,
 *       el de Administración no lleva el DNI, y el de Gerencia no la lleva.
 *
 * Las capturas salen en monitor (1440) y en teléfono (390), con datos de
 * prueba. Al terminar deja anulado lo sembrado y a la persona de baja.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  rrhh: 'rrhh.local@metalwork.test',
  supervisor: 'sup.mtz.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
  administracion: 'administracion.local@metalwork.test',
  almacen: 'almacen.local@metalwork.test',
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

async function comoPuesto(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from usuarios where correo = $1', [correo])
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
      JSON.stringify({ sub: id, role: 'authenticated' }),
      id,
    ])
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------ los datos de la prueba
const sello = Date.now().toString().slice(-6)
const pedro = { id: crypto.randomUUID(), nombres: `Pedro ${sello}`, apellidos: 'Prueba Indicadores', dni: `7${sello}3` }
const [{ hoy, dia }] = await consulta(`select to_char((now() at time zone 'America/Lima')::date, 'YYYY-MM-DD') as hoy,
                                              extract(day from (now() at time zone 'America/Lima')::date)::int as dia`)
if (dia < 6) throw new Error('La prueba necesita cinco días pasados del mismo mes: córrela después del 5.')
const antes = (n) => {
  const d = new Date(`${hoy}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}
const [d2, d3, d4, d5] = [antes(2), antes(3), antes(4), antes(5)]
const mes = hoy.slice(0, 7)
const anio = hoy.slice(0, 4)
const [{ id: rrhhId }] = await consulta('select id from usuarios where correo = $1', [CUENTAS.rrhh])
const [{ id: mtz, nombre: nombreMtz }] = await consulta(`select id, nombre from areas where codigo = 'MTZ'`)
let evaluacion = null

await comoPuesto(
  CUENTAS.rrhh,
  `select public.rrhh_guardar_trabajador($1, $2, $3, $4, 'Soldador', $5, '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', $6, null),
          public.rrhh_guardar_ingreso_trabajador($1, $7::date)`,
  [pedro.id, pedro.nombres, pedro.apellidos, pedro.dni, mtz, `191-2222${sello}`, `${mes}-01`],
)
// Dos tardanzas (a mano: la portería solo marca hoy), un permiso por justificar y una falta sin justificar.
for (const [d, h, m] of [
  [d5, '08:20', 20],
  [d4, '08:12', 12],
]) {
  await consulta(
    `insert into asistencias (trabajador_id, fecha, tipo, hora, tardanza_minutos, es_tardanza, registrado_por)
     values ($1, $2, 'INGRESO', $3, $4, true, $5)`,
    [pedro.id, d, h, m, rrhhId],
  )
}
await comoPuesto(CUENTAS.rrhh, `select public.rrhh_registrar_permiso(gen_random_uuid(), $1, $2::date, 2, $3)`, [pedro.id, d3, `Cita médica ${sello}`])
await comoPuesto(
  CUENTAS.rrhh,
  `select public.rrhh_registrar_observacion(gen_random_uuid(), $1, $2::date, 'OBSERVACION', 'FALTA_INJUSTIFICADA', $3, null, null)`,
  [pedro.id, d2, `No vino ni avisó ${sello}.`],
)

// ------------------------------------------------ el navegador
let navegador = null

async function entrar(correo, viewport) {
  const contexto = await navegador.newContext({
    viewport,
    deviceScaleFactor: 2,
    acceptDownloads: true,
    ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}),
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

/** Baja un reporte con la sesión de la página y dice su tipo y sus bytes. */
async function bajar(pagina, ruta) {
  const r = await pagina.request.get(`${BASE}${ruta}`)
  const cuerpo = await r.body()
  return { estado: r.status(), tipo: r.headers()['content-type'] ?? '', cuerpo }
}

/** El texto de todas las celdas de un Excel. */
async function textoDelExcel(bytes) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(bytes)
  const partes = []
  libro.eachSheet((hoja) => hoja.eachRow((fila) => fila.eachCell((c) => partes.push(String(c.text ?? c.value ?? '')))))
  return partes.join(' | ')
}

const EXCEL = 'spreadsheetml'
const PDF = 'application/pdf'
const WORD = 'wordprocessingml'

try {
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

  // ---------------------------------------------- 32. el buscador de Personal
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, viewport)
    const ancho = viewport.width
    await pagina.goto(`${BASE}/rrhh/personal?estado=todos&q=${encodeURIComponent(pedro.apellidos)}&ingreso=${mes}`, { waitUntil: 'networkidle' })
    const filas = await pagina.locator(`a[href="/rrhh/personal/${pedro.id}"]`).count()
    comprobar(filas >= 1, `${ancho}: Personal con su nombre y su mes de ingreso lo encuentra (${filas})`)
    const texto = limpio(await pagina.locator('main').innerText())
    comprobar(!texto.includes('Juan ') || !texto.includes('Prueba Hoja'), `${ancho}: no salen otras personas de prueba`)
    await pagina.screenshot({ path: `${CAPTURAS}/e7-32-rrhh-${ancho}-buscador.png`, fullPage: true })
    await pagina.goto(`${BASE}/rrhh/personal?estado=todos&q=${encodeURIComponent(pedro.apellidos)}&ingreso=${Number(anio) - 1}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.getByText('Nadie coincide').count()) >= 1, `${ancho}: con el año anterior dice «Nadie coincide»`)
    comprobar(errores.length === 0, `${ancho}: Personal sin errores en la consola (${errores.join(' · ')})`)
    await contexto.close()
  }

  // ---------------------------------------------- 34. los indicadores
  for (const [puesto, correo] of [
    ['rrhh', CUENTAS.rrhh],
    ['gerencia', CUENTAS.gerencia],
    ['administracion', CUENTAS.administracion],
  ]) {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      const { pagina, contexto, errores } = await entrar(correo, viewport)
      const ancho = viewport.width
      await pagina.goto(`${BASE}/rrhh/indicadores?periodo=${mes}`, { waitUntil: 'networkidle' })
      const fila = pagina.locator(`[data-persona="${pedro.id}"]`)
      comprobar((await fila.count()) === 1, `${puesto} ${ancho}: Pedro sale en «Por persona»`)
      const titulos = await fila.locator('[title]').evaluateAll((els) => els.map((e) => e.getAttribute('title')))
      comprobar(
        titulos.includes('2 tardanzas') && titulos.includes('1 permiso') && titulos.includes('1 falta sin justificar'),
        `${puesto} ${ancho}: su fila dice 2 tardanzas, 1 permiso y 1 falta (${titulos.join(', ')})`,
      )
      comprobar((await pagina.locator(`[data-por-area] [data-area="${nombreMtz}"]`).count()) === 1, `${puesto} ${ancho}: su área sale en «Por área»`)
      if (ancho === 1440) {
        await pagina.screenshot({ path: `${CAPTURAS}/e7-34-${puesto}-1440-indicadores.png`, fullPage: true })
        // Filtrar por su área deja a Maestranza.
        await pagina.goto(`${BASE}/rrhh/indicadores?periodo=${mes}&area=${encodeURIComponent(nombreMtz)}`, { waitUntil: 'networkidle' })
        comprobar((await pagina.locator(`[data-persona="${pedro.id}"]`).count()) === 1, `${puesto}: con el filtro de su área sigue Pedro`)
        const excel = await bajar(pagina, `/rrhh/indicadores/reporte?periodo=mes&fecha=${hoy}&formato=excel`)
        comprobar(excel.estado === 200 && excel.tipo.includes(EXCEL), `${puesto}: el Excel de indicadores baja (${excel.estado})`)
        if (excel.estado === 200) {
          const t = await textoDelExcel(excel.cuerpo)
          comprobar(t.includes(pedro.apellidos), `${puesto}: el Excel de indicadores lleva a Pedro`)
        }
        const pdf = await bajar(pagina, `/rrhh/indicadores/reporte?periodo=anio&fecha=${hoy}&formato=pdf`)
        comprobar(pdf.estado === 200 && pdf.tipo.includes(PDF), `${puesto}: el PDF del año baja (${pdf.estado})`)
        const semana = await bajar(pagina, `/rrhh/indicadores/reporte?periodo=semana&fecha=${hoy}&formato=pdf`)
        comprobar(semana.estado === 400, `${puesto}: por semana no se ofrece (${semana.estado})`)
      } else {
        await pagina.screenshot({ path: `${CAPTURAS}/e7-34-${puesto}-390-indicadores.png`, fullPage: true })
      }
      comprobar(errores.length === 0, `${puesto} ${ancho}: indicadores sin errores en la consola (${errores.join(' · ')})`)
      await contexto.close()
    }
  }
  {
    const { pagina, contexto } = await entrar(CUENTAS.almacen, { width: 1440, height: 900 })
    await pagina.goto(`${BASE}/rrhh/indicadores`, { waitUntil: 'networkidle' })
    comprobar(pagina.url().includes('/sin-permiso') || (await pagina.locator('[data-cifras-indicadores]').count()) === 0, `almacén no abre los indicadores (${pagina.url()})`)
    const r = await bajar(pagina, `/rrhh/indicadores/reporte?periodo=mes&fecha=${hoy}&formato=excel`)
    comprobar(r.estado !== 200 || !r.tipo.includes(EXCEL), `almacén no baja el Excel de indicadores (${r.estado})`)
    await contexto.close()
  }

  // ---------------------------------------------- 31. el supervisor evalúa desde el teléfono
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.supervisor, { width: 390, height: 844 })
    await pagina.goto(`${BASE}/diseno/evaluaciones`, { waitUntil: 'networkidle' })
    comprobar(!pagina.url().includes('/sin-permiso'), `el supervisor abre Evaluación de desempeño (${pagina.url()})`)
    await pagina.screenshot({ path: `${CAPTURAS}/e7-31-supervisor-390-lista.png`, fullPage: true })
    await pagina.goto(`${BASE}/diseno/evaluaciones/nueva`, { waitUntil: 'networkidle' })
    const opcion = pagina.locator(`#ev-persona option[value="${pedro.id}"]`)
    comprobar((await opcion.count()) === 1, 'Pedro está en la lista del personal para evaluar')
    const primerGrupo = await pagina.locator('#ev-persona optgroup').first().getAttribute('label')
    comprobar(primerGrupo === nombreMtz, `la lista empieza por la gente de su área (${primerGrupo})`)
    await pagina.selectOption('#ev-persona', pedro.id)
    comprobar((await pagina.inputValue('#ev-nombre')).includes(pedro.apellidos), 'elegirlo llena su nombre')
    comprobar((await pagina.inputValue('#ev-puesto')) === 'Soldador', 'y su puesto')
    comprobar((await pagina.inputValue('#ev-area')) === nombreMtz, `y su área (${await pagina.inputValue('#ev-area')})`)
    await pagina.fill('#ev-evaluador', 'Supervisor de Prueba')
    await pagina.screenshot({ path: `${CAPTURAS}/e7-31-supervisor-390-formulario.png` })
    for (let i = 0; i < 20; i++) {
      await pagina.locator(`input[name="puntaje_${i}"][value="${i % 2 ? 4 : 5}"]`).check()
    }
    comprobar(limpio(await pagina.locator('[data-nivel-elegido="0"]').innerText()) === '5 · Muy alto', 'bajo el criterio dice el nivel elegido')
    await Promise.all([
      pagina.waitForURL(/\/diseno\/evaluaciones\/[0-9a-f-]{36}$/, { timeout: 30000 }).catch(() => {}),
      pagina.getByRole('button', { name: 'Guardar evaluación' }).click(),
    ])
    evaluacion = pagina.url().match(/evaluaciones\/([0-9a-f-]{36})$/)?.[1] ?? null
    comprobar(Boolean(evaluacion), `guardada, abre su ficha (${pagina.url()})`)
    const [fila] = evaluacion ? await consulta('select trabajador_id, estado from diseno_evaluaciones where id = $1', [evaluacion]) : [null]
    comprobar(fila?.trabajador_id === pedro.id && fila?.estado === 'BORRADOR', `en la base queda en borrador y enlazada a Pedro (${JSON.stringify(fila)})`)
    await pagina.getByRole('button', { name: 'Enviar a RR. HH.' }).click()
    await pagina.getByRole('button', { name: 'Enviar', exact: true }).click()
    await pagina.waitForTimeout(2500)
    const [enviada] = evaluacion ? await consulta('select estado from diseno_evaluaciones where id = $1', [evaluacion]) : [null]
    comprobar(enviada?.estado === 'ENVIADA', `enviada a RR. HH. (${enviada?.estado})`)
    await pagina.screenshot({ path: `${CAPTURAS}/e7-31-supervisor-390-enviada.png`, fullPage: true })
    comprobar(errores.length === 0, `supervisor sin errores en la consola (${errores.join(' · ')})`)
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar(CUENTAS.supervisor, { width: 1440, height: 900 })
    await pagina.goto(`${BASE}/diseno/evaluaciones/nueva`, { waitUntil: 'networkidle' })
    await pagina.screenshot({ path: `${CAPTURAS}/e7-31-supervisor-1440-formulario.png`, fullPage: true })
    await contexto.close()
  }

  // Administración la recibe y baja el reporte; después el perfil de Pedro (33).
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const { pagina, contexto, errores } = await entrar(CUENTAS.administracion, viewport)
    const ancho = viewport.width
    await pagina.goto(`${BASE}/diseno/evaluaciones`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator(`[data-evaluacion="${evaluacion}"]`).count()) >= 1, `administración ${ancho}: la evaluación sale en su lista`)
    await pagina.screenshot({ path: `${CAPTURAS}/e7-31-administracion-${ancho}-lista.png`, fullPage: true })
    if (ancho === 1440) {
      await pagina.goto(`${BASE}/diseno/evaluaciones?area=${encodeURIComponent(nombreMtz)}`, { waitUntil: 'networkidle' })
      comprobar((await pagina.locator(`[data-evaluacion="${evaluacion}"]`).count()) >= 1, 'administración: con el filtro de Maestranza sigue')
      const excel = await bajar(pagina, `/diseno/evaluaciones/reporte?periodo=semana&fecha=${hoy}&formato=excel`)
      comprobar(excel.estado === 200 && excel.tipo.includes(EXCEL), `administración: el Excel de la semana baja (${excel.estado})`)
      if (excel.estado === 200) comprobar((await textoDelExcel(excel.cuerpo)).includes(pedro.apellidos), 'el Excel de evaluaciones lleva a Pedro')
      const pdf = await bajar(pagina, `/diseno/evaluaciones/reporte?periodo=mes&fecha=${hoy}&formato=pdf`)
      comprobar(pdf.estado === 200 && pdf.tipo.includes(PDF), `administración: el PDF del mes baja (${pdf.estado})`)
      await pagina.goto(`${BASE}/diseno/evaluaciones/${evaluacion}`, { waitUntil: 'networkidle' })
      comprobar((await pagina.getByRole('button', { name: 'Marcar como recibida' }).count()) === 0, 'administración no tiene «Marcar como recibida»: la recibe RR. HH.')

      for (const [formato, tipo] of [
        ['excel', EXCEL],
        ['pdf', PDF],
        ['word', WORD],
      ]) {
        const r = await bajar(pagina, `/rrhh/personal/${pedro.id}/perfil?periodo=mes&fecha=${hoy}&formato=${formato}`)
        comprobar(r.estado === 200 && r.tipo.includes(tipo), `administración: el perfil en ${formato} baja (${r.estado})`)
        if (formato === 'excel' && r.estado === 200) {
          const t = await textoDelExcel(r.cuerpo)
          comprobar(t.includes('Evaluación de desempeño'), 'el perfil lleva la evaluación')
          comprobar(t.includes('Tardanza') && t.includes('Permiso'), 'y sus tardanzas y permisos')
          comprobar(!t.includes(pedro.dni), 'y no lleva el DNI')
        }
      }
      await pagina.goto(`${BASE}/rrhh/personal/${pedro.id}`, { waitUntil: 'networkidle' })
      await pagina.screenshot({ path: `${CAPTURAS}/e7-33-administracion-1440-hoja.png`, fullPage: true })
    } else {
      await pagina.goto(`${BASE}/rrhh/personal/${pedro.id}`, { waitUntil: 'networkidle' })
      await pagina.screenshot({ path: `${CAPTURAS}/e7-33-administracion-390-hoja.png`, fullPage: true })
    }
    comprobar(errores.length === 0, `administración ${ancho}: sin errores en la consola (${errores.join(' · ')})`)
    await contexto.close()
  }

  // RR. HH.: la recibe desde «Por recibir»; su perfil lleva el DNI y la evaluación.
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, viewport)
    const ancho = viewport.width
    await pagina.goto(`${BASE}/diseno/evaluaciones`, { waitUntil: 'networkidle' })
    comprobar(!pagina.url().includes('/sin-permiso'), `rrhh ${ancho} abre las evaluaciones`)
    await pagina.screenshot({ path: `${CAPTURAS}/e7-31-rrhh-${ancho}-por-recibir.png`, fullPage: true })
    if (ancho === 1440) {
      comprobar((await pagina.locator(`[data-evaluacion="${evaluacion}"]`).count()) === 1, 'rrhh: la evaluación sale una sola vez, en «Por recibir»')
      await pagina.goto(`${BASE}/diseno/evaluaciones/${evaluacion}`, { waitUntil: 'networkidle' })
      // Otra pestaña con la misma evaluación abierta antes de recibirla.
      const otra = await contexto.newPage()
      await otra.goto(`${BASE}/diseno/evaluaciones/${evaluacion}`, { waitUntil: 'networkidle' })
      await pagina.getByRole('button', { name: 'Marcar como recibida' }).click()
      await pagina.waitForTimeout(2500)
      const [recibida] = await consulta('select estado, recibida_por from diseno_evaluaciones where id = $1', [evaluacion])
      comprobar(recibida?.estado === 'RECIBIDA' && recibida?.recibida_por === rrhhId, `rrhh la recibe (${recibida?.estado})`)
      // Desde la pestaña vieja, devolverla ya no dice «listo»: dice que cambió.
      await otra.getByRole('button', { name: 'Devolver para corregir' }).click()
      await otra.locator('textarea[name="observacion"]').fill('Prueba desde la pestaña vieja: no debe entrar.')
      await otra.getByRole('button', { name: 'Devolver con esta observación' }).click()
      const aviso = otra.getByRole('alert').filter({ hasText: 'ya cambió' })
      await aviso.waitFor({ timeout: 15000 }).catch(() => {})
      comprobar((await aviso.count()) === 1, `la pestaña vieja dice que la evaluación ya cambió (${(await otra.getByRole('alert').allInnerTexts()).join(' · ')})`)
      const [sigue] = await consulta('select estado from diseno_evaluaciones where id = $1', [evaluacion])
      comprobar(sigue?.estado === 'RECIBIDA', `y sigue recibida (${sigue?.estado})`)
      await otra.close()
      const r = await bajar(pagina, `/rrhh/personal/${pedro.id}/perfil?periodo=anio&fecha=${hoy}&formato=excel`)
      comprobar(r.estado === 200, `rrhh: el perfil del año baja (${r.estado})`)
      if (r.estado === 200) {
        const t = await textoDelExcel(r.cuerpo)
        comprobar(t.includes(pedro.dni), 'el perfil de RR. HH. lleva el DNI')
        comprobar(t.includes('Evaluación de desempeño'), 'y la evaluación de desempeño, que ahora recibe')
      }
      const x = await bajar(pagina, `/diseno/evaluaciones/reporte?periodo=anio&fecha=${hoy}&formato=excel`)
      comprobar(x.estado === 200 && x.tipo.includes(EXCEL), `rrhh: el Excel del año baja (${x.estado})`)
    }
    comprobar(errores.length === 0, `rrhh ${ancho}: sin errores en la consola (${errores.join(' · ')})`)
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar(CUENTAS.gerencia, { width: 1440, height: 900 })
    await pagina.goto(`${BASE}/diseno/evaluaciones`, { waitUntil: 'networkidle' })
    comprobar(!pagina.url().includes('/sin-permiso'), `gerencia abre las evaluaciones: evalúa a los suyos (${pagina.url()})`)
    comprobar((await pagina.locator(`[data-evaluacion="${evaluacion}"]`).count()) === 0, 'gerencia no ve la evaluación del supervisor')
    const r = await bajar(pagina, `/rrhh/personal/${pedro.id}/perfil?periodo=mes&fecha=${hoy}&formato=excel`)
    if (r.estado === 200) comprobar(!(await textoDelExcel(r.cuerpo)).includes('Evaluación de desempeño'), 'el perfil de Gerencia no lleva la evaluación')
    await contexto.close()
  }
} catch (e) {
  fallas.push(`la prueba se cortó: ${e?.message ?? e}`)
} finally {
  await navegador?.close()
  for (const p of await consulta(`select id from permisos_personal where trabajador_id = $1 and anulado_en is null`, [pedro.id])) {
    await comoPuesto(CUENTAS.rrhh, `select public.rrhh_anular_permiso($1, 'Prueba del banco')`, [p.id]).catch((e) => fallas.push(`no se pudo deshacer lo sembrado: ${e?.message ?? e}`))
  }
  for (const o of await consulta(`select id from observaciones_personal where trabajador_id = $1 and anulado_en is null`, [pedro.id])) {
    await comoPuesto(CUENTAS.rrhh, `select public.rrhh_anular_observacion($1, 'Prueba del banco')`, [o.id]).catch((e) => fallas.push(`no se pudo deshacer lo sembrado: ${e?.message ?? e}`))
  }
  for (const a of await consulta(`select id from asistencias where trabajador_id = $1 and anulado_en is null`, [pedro.id])) {
    await comoPuesto(CUENTAS.rrhh, `select public.anular_asistencia($1, 'Prueba del banco')`, [a.id]).catch((e) => fallas.push(`no se pudo deshacer lo sembrado: ${e?.message ?? e}`))
  }
  await comoPuesto(CUENTAS.rrhh, `select public.rrhh_dar_de_baja_trabajador($1, $2::date)`, [pedro.id, hoy]).catch((e) => fallas.push(`no se pudo deshacer lo sembrado: ${e?.message ?? e}`))
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
