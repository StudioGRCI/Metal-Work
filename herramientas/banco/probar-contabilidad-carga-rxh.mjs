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
 * Capturas a 390 y 1440 en CAPTURAS. Variables: BANCO_CLAVE, BASE, CAPTURAS, BANCO_BASE.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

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
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'

const [conta] = await consulta(`select id from usuarios where correo = $1`, [CUENTAS.contabilidad])
const [rrhh] = await consulta(`select id from usuarios where correo = $1`, [CUENTAS.rrhh])
if (!conta || !rrhh) throw new Error('Faltan las cuentas de Contabilidad o de RR. HH. en el banco.')
// Un recibo por aprobar u observado que cargó RR. HH., para ver que Contabilidad no lo anula ni lo
// contesta (`probar-rxh-personal.mjs` con SOLO_CARGAR=1 deja uno, con su ficha). Sin él, la prueba falla.
const [deRrhh] = await consulta(
  `select r.numero, case when r.estado = 'OBSERVADO' then 'observados' else 'por-aprobar' end as vista from rxh_personal r
    where r.registrado_por = $1 and r.anulado_en is null and r.estado in ('POR_APROBAR', 'OBSERVADO')
    order by r.creado_en desc limit 1`,
  [rrhh.id],
)
const sufijo = String(Date.now()).slice(-6)
const NUMERO = `E001-${sufijo}`
const NUMERO_MO = `E001-${String(Number(sufijo) + 1).padStart(6, '0')}`

// 1. Contabilidad carga el recibo del periodo que falta.
let persona = null
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.contabilidad)
  const menu = pagina.locator('nav a[href="/rrhh/recibos-por-honorarios"]')
  comprobar((await menu.count()) > 0, 'su menú trae «Recibos del personal»')
  comprobar((await pagina.locator('nav a[href="/subcontratos"]').count()) > 0, 'y «Subcontratos»')
  // El menú del monitor entra a 760 px de alto (skill diseno).
  await pagina.setViewportSize({ width: 1440, height: 760 })
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  const menuAlto = await pagina.evaluate(() => {
    const nav = [...document.querySelectorAll('aside nav, nav')].find((n) => n.querySelector('a[href="/rrhh/recibos-por-honorarios"]'))
    return nav ? { alto: nav.scrollHeight, cabe: nav.clientHeight } : null
  })
  comprobar(menuAlto !== null && menuAlto.alto <= menuAlto.cabe, `su menú entra a 760 px de alto (${JSON.stringify(menuAlto)})`)
  await pagina.setViewportSize({ width: 1440, height: 900 })
  await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios`, { waitUntil: 'networkidle' })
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
  persona = opciones[0]
  await c.locator('select[name="trabajador_id"]').selectOption(persona.valor)
  await c.locator('input[name="numero"]').fill(NUMERO)
  comprobar((await c.locator('input[name="desde"]').inputValue()) !== '', 'el periodo viene sugerido: el que sigue al último')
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
  await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=por-aprobar`, { waitUntil: 'networkidle' })
  const suyo = pagina.locator(`[data-rxh="${NUMERO}"]`)
  await suyo.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await suyo.getByRole('button', { name: /Anular/ }).count()) === 1, 'en el suyo tiene «Anular»')
  comprobar(Boolean(deRrhh), 'el banco tiene un recibo de RR. HH. por aprobar u observado (corre antes probar-rxh-personal.mjs con SOLO_CARGAR=1)')
  if (deRrhh) {
    await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=${deRrhh.vista}`, { waitUntil: 'networkidle' })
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
  await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=por-aprobar`, { waitUntil: 'networkidle' })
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
  await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=por-aprobar`, { waitUntil: 'networkidle' })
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
    await pagina.goto(`${BASE}/subcontratos/${mo.id}`, { waitUntil: 'networkidle' })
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
    await pagina.goto(`${BASE}/subcontratos/${otro.id}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-subir-recibo]').count()) === 0, `en el ${otro.numero} de Administración no tiene «Subir recibo»`)
  }
  comprobar(errores.length === 0, `sin errores de consola en subcontratos (${errores.join(' | ')})`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
