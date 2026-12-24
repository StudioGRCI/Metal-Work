/**
 * Contabilidad carga el recibo por honorarios que RR. HH. no cargó (migración
 * 20261227700000; StudioGRCI, 2026-12-18), con clic real y la cuenta del
 * puesto (nunca ADMIN):
 *
 *   1. Contabilidad entra a «Recibos por honorarios del personal» desde su
 *      menú, ve «Cargar recibo» y a quién se le puede cargar, sin enlace a la
 *      hoja del personal. Carga el del periodo que falta, con su PDF: queda por
 *      aprobar, a su nombre, y RR. HH. recibe el aviso.
 *   2. En el recibo que cargó RR. HH. no tiene «Anular»; en el suyo, sí.
 *   3. RR. HH. lo ve con «lo cargó Contabilidad».
 *   4. En un subcontrato de mano de obra vigente, Contabilidad sube el recibo
 *      que faltaba; en uno de Administración no aparece el botón.
 *
 * La demostración no trae a nadie que emita recibos ni mano de obra: lo siembra
 * él mismo, con las funciones de la base y la sesión de RR. HH., que es quien da
 * esos pasos. La ficha de una persona con cuenta de pago y su recibo de hace dos
 * meses, por aprobar; y un contratista inventado con un subcontrato vigente.
 *
 * Capturas a 390 y 1440 en CAPTURAS. Variables: BANCO_CLAVE, BASE, CAPTURAS,
 * BANCO_BASE, PGHOST, PGPORT, PGUSER.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'
import { abrir } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  contabilidad: process.env.CONTABILIDAD ?? 'contabilidad.local@metalwork.test',
  rrhh: process.env.RRHH ?? 'rrhh.local@metalwork.test',
}
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const PDF = join(CAPTURAS, 'recibo-contabilidad.pdf')
writeFileSync(PDF, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
/** Corre `sql` con la sesión de la cuenta y el rol authenticated, y lo deja hecho. */
async function como(correo, sql, valores = []) {
  const [cuenta] = await consulta('select id from public.usuarios where correo = $1', [correo])
  if (!cuenta) throw new Error(`El banco no tiene la cuenta ${correo}: corre preparar.sh.`)
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                             set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [cuenta.id])
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
async function hasta(leer, cumple, ms = 15000) {
  const fin = Date.now() + ms
  let v = await leer()
  while (!cumple(v) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 250))
    v = await leer()
  }
  return v
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const telefono = viewport.width < 500
  const contexto = await navegador.newContext({
    viewport,
    deviceScaleFactor: 2,
    isMobile: telefono,
    hasTouch: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'

const [conta] = await consulta(`select id from usuarios where correo = $1`, [CUENTAS.contabilidad])
const [rrhh] = await consulta(`select id from usuarios where correo = $1`, [CUENTAS.rrhh])
if (!conta || !rrhh) throw new Error('Faltan las cuentas de Contabilidad o de RR. HH. en el banco.')
const sufijo = String(Date.now()).slice(-6)
const NUMERO = `E001-${sufijo}`
const NUMERO_MO = `E001-${String(Number(sufijo) + 1).padStart(6, '0')}`

/** Un RUC de persona natural, válido y sin usar en el padrón ni en las fichas, desde `10` y estos dígitos. */
const rucLibre = async (desde) =>
  (await consulta(
    `select n::text as ruc from generate_series(10000000000 + $1::bigint * 10, 10000000000 + $1::bigint * 10 + 99) n
      where public.ruc_es_valido(n::text) and not exists (select 1 from subcontratistas s where s.ruc = n::text)
        and not exists (select 1 from trabajador_rxh x where x.ruc = n::text) limit 1`,
    [desde],
  ))[0].ruc
/** El PDF que la pantalla ya habría subido a Storage. */
const archivoDe = (bucket, ruta, dueno) =>
  consulta(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ($1, $2, $3::uuid, $3::text, '{"mimetype": "application/pdf", "size": 50000}')`,
    [bucket, ruta, dueno],
  )

/**
 * RR. HH. marca a una persona como quien emite recibos y le carga el de hace dos
 * meses (la misma que elige `probar-rxh-personal.mjs`: con cuenta de pago, sin
 * ficha y sin días en una planilla diaria, que el recibo no puede pagar otra vez).
 */
async function sembrarElRecibo() {
  const [persona] = await consulta(
    `select t.id from trabajadores t
      where t.activo
        and exists (select 1 from trabajador_cuentas c where c.trabajador_id = t.id)
        and not exists (select 1 from trabajador_rxh x where x.trabajador_id = t.id)
        and not exists (select 1 from planilla_diaria_personas pp join planillas_diarias p on p.id = pp.planilla_id
                         where pp.trabajador_id = t.id and p.anulado_en is null)
      order by t.apellidos limit 1`,
  )
  if (!persona) throw new Error('No queda una persona activa con cuenta, sin ficha de recibo por honorarios y sin días en una planilla diaria.')
  await como(CUENTAS.rrhh, `select public.rrhh_guardar_rxh_trabajador($1, $2, 2000, 'MENSUAL', false, true)`, [persona.id, await rucLibre(sufijo)])
  const ruta = `${persona.id}/${crypto.randomUUID()}.pdf`
  await archivoDe('rxh-personal', ruta, rrhh.id)
  const numero = `E001-${String(Number(sufijo) + 2).padStart(6, '0')}`
  await como(
    CUENTAS.rrhh,
    `select public.rrhh_registrar_rxh_personal(gen_random_uuid(), $1, $2, m.hasta, m.desde, m.hasta, 2000, false, 'Honorarios del mes', $3)
       from (select date_trunc('month', now() at time zone 'America/Lima')::date - interval '2 months' as d) x,
            lateral (select x.d::date as desde, (x.d + interval '1 month - 1 day')::date as hasta) m`,
    [persona.id, numero, ruta],
  )
  return persona.id
}
/** RR. HH. da de alta a un contratista inventado y le registra un subcontrato de mano de obra, vigente. */
async function sembrarLaManoDeObra() {
  const contratista = crypto.randomUUID()
  await como(CUENTAS.rrhh, `select public.guardar_subcontratista_mano_obra($1, $2, $3, null, 'BCP', $4, null, true)`, [
    contratista, await rucLibre(Number(sufijo) + 20), `CONTRATISTA DEL BANCO ${sufijo}`, `19100000${sufijo}`,
  ])
  const [{ codigo }] = await consulta(
    `select normalizar_codigo_interno(codigo_interno) as codigo from unidades u where activo and codigo_interno is not null
        and not exists (select 1 from codigo_interno_cierres k where k.codigo = normalizar_codigo_interno(u.codigo_interno) and k.reabierto_en is null)
      order by codigo_interno limit 1`,
  )
  await como(
    CUENTAS.rrhh,
    `select public.registrar_subcontrato_mano_obra(gen_random_uuid(), $1, $2, $3, 'PEN', 3000,
       (now() at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date + 10, 'PRD')`,
    [contratista, codigo, `Soldadura de travesaños (${sufijo})`],
  )
}
const emisor = await sembrarElRecibo()
await sembrarLaManoDeObra()
// El recibo por aprobar que cargó RR. HH., para ver que Contabilidad no lo anula ni lo contesta.
const [deRrhh] = await consulta(
  `select r.numero, case when r.estado = 'OBSERVADO' then 'observados' else 'por-aprobar' end as vista, (r.periodo_hasta + 1)::text as sigue
     from rxh_personal r
    where r.registrado_por = $1 and r.trabajador_id = $2 and r.anulado_en is null and r.estado in ('POR_APROBAR', 'OBSERVADO')
    order by r.creado_en desc limit 1`,
  [rrhh.id, emisor],
)

// 1. Contabilidad carga el recibo del periodo que falta.
let persona = null
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.contabilidad)
  const menu = pagina.locator('nav a[href="/rrhh/recibos-por-honorarios"]')
  comprobar((await menu.count()) > 0, 'su menú trae «Recibos del personal»')
  comprobar((await pagina.locator('nav a[href="/subcontratos"]').count()) > 0, 'y «Subcontratos»')
  // El menú del monitor entra a 760 px de alto (skill diseno).
  await pagina.setViewportSize({ width: 1440, height: 760 })
  await abrir(pagina, `${BASE}/`)
  const menuAlto = await pagina.evaluate(() => {
    const nav = [...document.querySelectorAll('aside nav, nav')].find((n) => n.querySelector('a[href="/rrhh/recibos-por-honorarios"]'))
    return nav ? { alto: nav.scrollHeight, cabe: nav.clientHeight } : null
  })
  comprobar(menuAlto !== null && menuAlto.alto <= menuAlto.cabe, `su menú entra a 760 px de alto (${JSON.stringify(menuAlto)})`)
  await pagina.setViewportSize({ width: 1440, height: 900 })
  await abrir(pagina, `${BASE}/rrhh/recibos-por-honorarios`)
  const texto = limpio(await pagina.locator('main').innerText())
  comprobar(texto.includes('Recibos por honorarios del personal'), 'entra a la pantalla')
  comprobar((await pagina.locator('main a[href^="/rrhh/personal/"]').count()) === 0, 'sin enlaces a la hoja del personal, que no abre')
  const quienes = await pagina.locator('[data-persona-rxh]').count()
  comprobar(quienes > 0, `ve quiénes emiten (${quienes})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'contabilidad-rxh-1440.png'), fullPage: true })

  await pagina.locator('[data-cargar-rxh]').click()
  const c = pagina.locator(VENTANA)
  const opciones = await c.locator('select[name="trabajador_id"] option').evaluateAll((os) => os.map((o) => ({ valor: o.value, texto: o.textContent })).filter((o) => o.valor))
  comprobar(opciones.length > 0 && opciones.every((o) => o.texto?.trim()), `la lista de personas trae sus nombres (${opciones.length})`)
  persona = opciones.find((o) => o.valor === emisor)
  comprobar(Boolean(persona), 'y está la persona que RR. HH. marcó como quien emite recibos')
  await c.locator('select[name="trabajador_id"]').selectOption(persona.valor)
  await c.locator('input[name="numero"]').fill(NUMERO)
  const desde = await c.locator('input[name="desde"]').inputValue()
  comprobar(Boolean(deRrhh) && desde === deRrhh.sigue, `el periodo viene sugerido: el que sigue al último (${desde})`)
  await c.locator('input[name="archivo"]').setInputFiles(PDF)
  await pagina.screenshot({ path: join(CAPTURAS, 'contabilidad-rxh-ventana-1440.png') })
  await c.locator('button[type="submit"]').click()
  await c.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [rec] = await hasta(
    () => consulta('select id, estado, registrado_por, archivo_ruta from rxh_personal where numero = $1', [NUMERO]),
    (f) => f.length === 1,
  )
  comprobar(rec?.estado === 'POR_APROBAR' && rec?.registrado_por === conta.id, 'quedó por aprobar, a nombre de Contabilidad')
  const [obj] = rec ? await consulta(`select count(*)::int n from storage.objects where bucket_id = 'rxh-personal' and name = $1`, [rec.archivo_ruta]) : [{ n: 0 }]
  comprobar(obj.n === 1, 'su PDF está en Storage')
  const [aviso] = await consulta(`select count(*)::int n from notificaciones where usuario_id = $1 and titulo = $2`, [rrhh.id, `Contabilidad cargó el recibo ${NUMERO}`])
  comprobar(aviso.n === 1, 'RR. HH. recibió el aviso')

  // 2. Anula el suyo; el de RR. HH., no.
  await abrir(pagina, `${BASE}/rrhh/recibos-por-honorarios?ver=por-aprobar`)
  const suyo = pagina.locator(`[data-rxh="${NUMERO}"]`)
  await suyo.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await suyo.getByRole('button', { name: /Anular/ }).count()) === 1, 'en el suyo tiene «Anular»')
  comprobar(Boolean(deRrhh), 'el banco tiene un recibo de RR. HH. por aprobar')
  if (deRrhh) {
    await abrir(pagina, `${BASE}/rrhh/recibos-por-honorarios?ver=${deRrhh.vista}`)
    const ajeno = pagina.locator(`[data-rxh="${deRrhh.numero}"]`)
    comprobar((await ajeno.count()) === 1, `ve el ${deRrhh.numero} que cargó RR. HH.`)
    comprobar((await ajeno.getByRole('button', { name: /Anular|Contestar/ }).count()) === 0, `en el ${deRrhh.numero} de RR. HH. no tiene «Anular» ni «Contestar»`)
    comprobar((await ajeno.locator('[data-de-rrhh]').count()) === 1, 'y la fila dice que lo lleva RR. HH.')
  }
  // El reporte de los recibos, que Contabilidad necesita para la retención.
  const reporte = await pagina.request.get(`${BASE}/rrhh/recibos-por-honorarios/reporte?formato=excel&periodo=mes&fecha=${new Date().toISOString().slice(0, 10)}`, { maxRedirects: 0 })
  comprobar(reporte.status() === 200, `baja el reporte en Excel (${reporte.status()})`)
  if (reporte.status() === 200) {
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.load(await reporte.body())
    const celdas = []
    libro.worksheets[0].eachRow((fila) => fila.eachCell((c) => celdas.push(String(c.value ?? ''))))
    comprobar(celdas.includes('Respuesta a Gerencia') && !celdas.some((c) => c.includes('Respuesta de RR. HH.')), 'el Excel titula «Respuesta a Gerencia»')
    comprobar(celdas.some((c) => c === 'Cargo'), 'y trae la columna del cargo')
  }
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// En el teléfono.
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.contabilidad, { width: 390, height: 844 })
  await abrir(pagina, `${BASE}/rrhh/recibos-por-honorarios?ver=por-aprobar`)
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `no se sale de costado en 390 px (${ancho})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'contabilidad-rxh-390.png'), fullPage: true })
  await pagina.locator('[data-cargar-rxh]').click()
  await pagina.locator(VENTANA).waitFor()
  await pagina.screenshot({ path: join(CAPTURAS, 'contabilidad-rxh-ventana-390.png') })
  comprobar(errores.length === 0, `sin errores de consola en el teléfono (${errores.join(' | ')})`)
  await contexto.close()
}

// 3. RR. HH. lo ve cargado por Contabilidad.
{
  const { pagina, contexto } = await entrar(CUENTAS.rrhh)
  await abrir(pagina, `${BASE}/rrhh/recibos-por-honorarios?ver=por-aprobar`)
  const fila = pagina.locator(`[data-rxh="${NUMERO}"]`)
  await fila.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await fila.locator('[data-cargado-por-contabilidad]').count()) === 1, 'RR. HH. ve «lo cargó Contabilidad»')
  comprobar((await fila.getByRole('button', { name: /Anular/ }).count()) === 1, 'y puede anularlo, como cualquier recibo del personal')
  await pagina.screenshot({ path: join(CAPTURAS, 'rrhh-ve-el-de-contabilidad-1440.png'), fullPage: true })
  await contexto.close()
}

// 4. Mano de obra: sube el que falta; en uno de Administración no hay botón.
{
  const [mo] = await consulta(`select id, numero from subcontratos where tipo = 'MANO_OBRA' and estado = 'VIGENTE' order by creado_en desc limit 1`)
  const [otro] = await consulta(`select id, numero from subcontratos where tipo = 'OTRO' and estado = 'VIGENTE' order by creado_en desc limit 1`)
  const { pagina, contexto, errores } = await entrar(CUENTAS.contabilidad)
  if (!mo) comprobar(false, 'el banco tiene un subcontrato de mano de obra vigente')
  else {
    await abrir(pagina, `${BASE}/subcontratos/${mo.id}`)
    comprobar(pagina.url().includes(`/subcontratos/${mo.id}`), `abre el ${mo.numero} de mano de obra`)
    comprobar((await pagina.getByRole('button', { name: /Corregir|Terminar|Anular el subcontrato/ }).count()) === 0, 'sin corregir ni terminar el subcontrato')
    await pagina.locator('[data-subir-recibo]').click()
    const v = pagina.locator(VENTANA)
    await v.locator('input[name="numero"]').fill(NUMERO_MO)
    await v.locator('input[name="monto_bruto"]').fill('900')
    await v.locator('input[type="file"]').setInputFiles(PDF)
    await v.getByRole('button', { name: 'Registrar recibo' }).click()
    await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const [rh] = await hasta(
      () => consulta('select registrado_por, monto_bruto from recibos_honorarios where subcontrato_id = $1 and numero = $2', [mo.id, NUMERO_MO]),
      (f) => f.length === 1,
    )
    comprobar(rh?.registrado_por === conta.id && Number(rh?.monto_bruto) === 900, 'el recibo de mano de obra quedó, a nombre de Contabilidad')
    const fila = pagina.locator(`[data-recibo="${NUMERO_MO}"]`)
    await fila.waitFor({ timeout: 15000 }).catch(() => {})
    comprobar((await fila.getByRole('button', { name: /Anular/ }).count()) === 1, 'y lo puede anular, porque lo subió ella')
    comprobar((await fila.locator('[data-subido-por-contabilidad]').count()) === 1, 'la fila dice «lo cargó Contabilidad»')
    await pagina.screenshot({ path: join(CAPTURAS, 'contabilidad-mano-de-obra-1440.png'), fullPage: true })
  }
  if (otro) {
    await abrir(pagina, `${BASE}/subcontratos/${otro.id}`)
    comprobar((await pagina.locator('[data-subir-recibo]').count()) === 0, `en el ${otro.numero} de Administración no tiene «Subir recibo»`)
  }
  comprobar(errores.length === 0, `sin errores de consola en subcontratos (${errores.join(' | ')})`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
