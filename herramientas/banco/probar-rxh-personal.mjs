/**
 * Recorre con clic real el recibo por honorarios del personal de la casa
 * (pedido 14 de Administración, migración 20261214200000), con la cuenta de
 * cada puesto (nunca ADMIN):
 *
 *   1. RR. HH., en la hoja de una persona con cuenta de pago, marca que emite
 *      recibo por honorarios con su RUC y su monto fijo.
 *   2. Desde la misma tarjeta carga el recibo del periodo, con su PDF: el
 *      monto y el periodo salen de la ficha. Queda por aprobar y el PDF en
 *      Storage.
 *   3. Gerencia lo ve en «Por decidir» y lo observa; RR. HH. contesta; Gerencia
 *      lo aprueba.
 *   4. Tesorería lo ve en «Recibos por honorarios › Personal de la casa», con la
 *      cuenta de la persona, y lo paga con su voucher desde una cuenta de la
 *      caja: el pago queda por el neto y la caja diaria con su egreso.
 *   5. RR. HH. descarga el reporte en Excel y en PDF.
 *   6. Tesorería no entra a la pantalla de RR. HH.; Gerencia no ve «Marcar» ni
 *      «Cargar recibo».
 *
 * La persona la elige el script: una activa con cuenta de pago y sin ficha de
 * recibo por honorarios. Variables: BANCO_CLAVE, BASE, CAPTURAS, BANCO_BASE.
 * Con SOLO_CARGAR=1 se detiene con el recibo por aprobar (para las capturas de Gerencia).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  rrhh: process.env.RRHH ?? 'rrhh.local@metalwork.test',
  gerencia: process.env.GERENCIA ?? 'gerencia.local@metalwork.test',
  tesoreria: process.env.TESORERIA ?? 'tesoreria.local@metalwork.test',
  administracion: process.env.ADMINISTRACION ?? 'administracion.local@metalwork.test',
}
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const PDF = join(CAPTURAS, 'recibo-rxh.pdf')
writeFileSync(PDF, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
const VOUCHER = join(CAPTURAS, 'voucher-rxh.png')
writeFileSync(VOUCHER, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))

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
async function entrar(correo, viewport = { width: 1280, height: 900 }) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima', acceptDownloads: true })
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

// La persona: activa, con cuenta de pago, sin ficha de recibo por honorarios y sin días en una
// planilla diaria: el recibo no paga los días que esa planilla ya paga.
const [persona] = await consulta(
  `select t.id, upper(t.apellidos || ', ' || t.nombres) as nombre
     from trabajadores t
    where t.activo
      and exists (select 1 from trabajador_cuentas c where c.trabajador_id = t.id)
      and not exists (select 1 from trabajador_rxh x where x.trabajador_id = t.id)
      and not exists (select 1 from planilla_diaria_personas pp
                        join planillas_diarias p on p.id = pp.planilla_id
                       where pp.trabajador_id = t.id and p.anulado_en is null)
    order by t.apellidos limit 1`,
)
if (!persona) throw new Error('No queda una persona activa con cuenta, sin ficha de recibo por honorarios y sin días en una planilla diaria.')
const sufijo = String(Date.now()).slice(-6)
/** Un RUC de persona natural con su dígito de control de SUNAT (como `public.ruc_es_valido`). */
function rucDePrueba(cuerpo) {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
  const diez = `10${cuerpo}`.slice(0, 10)
  const suma = [...diez].reduce((t, d, i) => t + Number(d) * pesos[i], 0)
  const dv = (11 - (suma % 11)) % 10
  return `${diez}${dv}`
}
const RUC = rucDePrueba(String(Date.now()).slice(-8))
const NUMERO = `E001-${sufijo}`
console.log(`Persona: ${persona.nombre} · RUC ${RUC} · recibo ${NUMERO}`)

// 1 y 2. RR. HH. marca y carga.
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh)
  await pagina.goto(`${BASE}/rrhh/personal/${persona.id}`, { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator('[data-rxh-de-la-persona]')
  comprobar((await tarjeta.count()) === 1, 'la hoja de la persona tiene la tarjeta «Recibo por honorarios»')
  comprobar(limpio(await tarjeta.innerText()).includes('No emite recibo por honorarios'), 'sin ficha dice que no emite')
  await tarjeta.locator('[data-ficha-rxh]').click()
  const v = pagina.locator(VENTANA)
  await v.locator('input[name="ruc"]').fill(RUC)
  await v.locator('input[name="monto_fijo"]').fill('2000')
  await v.locator('select[name="frecuencia"]').selectOption('MENSUAL')
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [ficha] = await hasta(
    () => consulta('select ruc, monto_fijo, frecuencia, activo from trabajador_rxh where trabajador_id = $1', [persona.id]),
    (f) => f.length === 1,
  )
  comprobar(ficha?.ruc === RUC && Number(ficha?.monto_fijo) === 2000 && ficha?.activo, 'la ficha quedó con su RUC y S/ 2,000 de monto fijo')
  await pagina.locator('[data-cargar-rxh]').waitFor({ timeout: 15000 })
  comprobar(limpio(await tarjeta.innerText()).includes(RUC), 'la tarjeta muestra el RUC')

  await pagina.locator('[data-cargar-rxh]').click()
  const c = pagina.locator(VENTANA)
  await c.locator('input[name="numero"]').fill(NUMERO)
  const monto = await c.locator('input[name="monto"]').inputValue()
  comprobar(monto.replace(/,/g, '').startsWith('2000'), `el monto sale del fijo de la ficha (${monto})`)
  comprobar((await c.locator('input[name="desde"]').inputValue()) !== '', 'el periodo viene sugerido')
  await c.locator('input[name="archivo"]').setInputFiles(PDF)
  await c.locator('button[type="submit"]').click()
  await c.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [rec] = await hasta(
    () => consulta('select id, estado, monto_bruto, monto_neto, archivo_ruta from rxh_personal where numero = $1', [NUMERO]),
    (f) => f.length === 1,
  )
  comprobar(rec?.estado === 'POR_APROBAR', 'el recibo quedó por aprobar')
  const [obj] = rec ? await consulta(`select count(*)::int n from storage.objects where bucket_id = 'rxh-personal' and name = $1`, [rec.archivo_ruta]) : [{ n: 0 }]
  comprobar(obj.n === 1, 'su PDF está en Storage')
  await pagina.screenshot({ path: join(CAPTURAS, 'rxh-hoja-rrhh-1280.png'), fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola en RR. HH. (${errores.join(' | ')})`)
  globalThis.recibo = rec
  await contexto.close()
}

const recibo = globalThis.recibo
if (process.env.SOLO_CARGAR) {
  await navegador.close()
  await base.end()
  console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nQuedó por aprobar.')
  process.exit(fallas.length ? 1 : 0)
}
// 3. Gerencia observa; RR. HH. contesta; Gerencia aprueba.
{
  const { pagina, contexto } = await entrar(CUENTAS.gerencia)
  await pagina.goto(`${BASE}/por-decidir`, { waitUntil: 'networkidle' })
  comprobar(limpio(await pagina.locator('main').innerText()).includes(NUMERO), '«Por decidir» de Gerencia lista el recibo')
  await pagina.goto(`${BASE}/rrhh/personal/${persona.id}`, { waitUntil: 'networkidle' })
  comprobar(
    (await pagina.locator('[data-rxh-de-la-persona]').count()) === 1 && (await pagina.locator('[data-ficha-rxh], [data-cargar-rxh]').count()) === 0,
    'Gerencia ve la tarjeta sin «Marcar» ni «Cargar recibo»',
  )
  await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=por-aprobar`, { waitUntil: 'networkidle' })
  await pagina.locator(`[data-observar-rxh="${NUMERO}"]`).click()
  const v = pagina.locator(VENTANA)
  await v.locator('textarea[name="observacion"]').fill('El periodo no coincide con lo trabajado.')
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [o] = await hasta(() => consulta('select estado from rxh_personal where id = $1', [recibo.id]), (f) => f[0]?.estado === 'OBSERVADO')
  comprobar(o?.estado === 'OBSERVADO', 'Gerencia lo observó')
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.rrhh)
  await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=observados`, { waitUntil: 'networkidle' })
  await pagina.locator(`[data-responder-rxh="${NUMERO}"]`).click()
  const v = pagina.locator(VENTANA)
  await v.locator('textarea[name="respuesta"]').fill('Es el periodo pactado: del 1 al último del mes.')
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [o] = await hasta(() => consulta('select estado from rxh_personal where id = $1', [recibo.id]), (f) => f[0]?.estado === 'POR_APROBAR')
  comprobar(o?.estado === 'POR_APROBAR', 'RR. HH. contestó y vuelve a Gerencia')
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.gerencia)
  await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=por-aprobar`, { waitUntil: 'networkidle' })
  await pagina.locator(`[data-aprobar-rxh="${NUMERO}"]`).click()
  const v = pagina.locator(VENTANA)
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [o] = await hasta(() => consulta('select estado from rxh_personal where id = $1', [recibo.id]), (f) => f[0]?.estado === 'APROBADO')
  comprobar(o?.estado === 'APROBADO', 'Gerencia lo aprobó')
  await contexto.close()
}

// 4. Tesorería paga.
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.tesoreria)
  await pagina.goto(`${BASE}/tesoreria/recibos-por-honorarios?de=personal`, { waitUntil: 'networkidle' })
  const fila = pagina.locator(`li[data-rxh="${NUMERO}"]`)
  comprobar((await fila.count()) === 1, 'Tesorería ve el recibo aprobado en «Personal de la casa»')
  comprobar(!limpio(await fila.innerText()).includes('Sin cuenta registrada'), 'con la cuenta de la persona a la vista')
  // Tesorería no lee `trabajadores`: el nombre viaja en el recibo (lo vieron los auditores).
  comprobar(limpio(await fila.innerText()).includes(persona.nombre), `con el nombre de la persona (${persona.nombre})`)
  await fila.locator(`[data-pagar-rxh="${NUMERO}"]`).click()
  const v = pagina.locator(VENTANA)
  const [caja] = await consulta(
    `select id from cajas where activa and moneda = 'PEN' and fecha_inicio <= current_date
        and not exists (select 1 from cierres_caja k where k.caja_id = cajas.id and k.fecha >= current_date and k.anulado_en is null)
      order by nombre limit 1`,
  )
  await v.locator('select[name="caja_id"]').selectOption(caja.id)
  await v.locator('input[name="operacion"]').fill(`OP${sufijo}`)
  await v.locator('input[name="archivo"]').setInputFiles(VOUCHER)
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [pago] = await hasta(
    () => consulta('select id, monto from rxh_personal_pagos where rxh_id = $1 and anulado_en is null', [recibo.id]),
    (f) => f.length === 1,
  )
  comprobar(pago && Number(pago.monto) === Number(recibo.monto_neto), `el pago quedó por el neto (${pago?.monto})`)
  const mov = pago ? await consulta(`select tipo, monto from movimientos_caja where origen = 'PAGO_RXH_PERSONAL' and origen_id = $1`, [pago.id]) : []
  comprobar(mov.length === 1 && mov[0].tipo === 'EGRESO', 'la caja diaria tiene su egreso')
  await pagina.screenshot({ path: join(CAPTURAS, 'rxh-tesoreria-1280.png'), fullPage: true })
  const r = await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios`, { waitUntil: 'networkidle' })
  comprobar(pagina.url().includes('/sin-permiso') || r?.status() === 404 || (await pagina.locator('h1', { hasText: 'Recibos por honorarios del personal' }).count()) === 0, 'Tesorería no entra a la pantalla de RR. HH.')
  comprobar(errores.length === 0, `sin errores de consola en Tesorería (${errores.join(' | ')})`)
  await contexto.close()
}

// 5. El reporte: RR. HH. y Administración, que lo pidió (pedido 14).
for (const quien of ['rrhh', 'administracion']) {
  const { pagina, contexto, errores } = await entrar(CUENTAS[quien])
  for (const formato of ['excel', 'pdf']) {
    const r = await pagina.request.get(`${BASE}/rrhh/recibos-por-honorarios/reporte?formato=${formato}&periodo=mes`)
    const cuerpo = await r.body()
    comprobar(r.ok() && cuerpo.length > 500, `${quien}: el reporte en ${formato} se descarga (${r.status()}, ${cuerpo.length} bytes)`)
    if (formato === 'excel' && r.ok()) {
      // El Excel es un zip: se mira el texto de sus hojas, sin cifras «NaN» y con el nombre.
      const { default: JSZip } = await import('jszip')
      const zip = await JSZip.loadAsync(cuerpo)
      let texto = ''
      for (const f of Object.keys(zip.files).filter((n) => n.startsWith('xl/'))) texto += await zip.files[f].async('string')
      comprobar(!texto.includes('NaN'), `${quien}: el Excel no tiene «NaN»`)
      comprobar(texto.includes(persona.nombre.split(',')[0]), `${quien}: el Excel lleva el nombre de la persona`)
    }
  }
  if (quien === 'administracion') {
    await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=pagados`, { waitUntil: 'networkidle' })
    const fila = pagina.locator(`li[data-rxh="${NUMERO}"]`)
    comprobar((await fila.count()) === 1, 'Administración consulta el recibo pagado')
    let botones = 0
    for (const ver of ['por-aprobar', 'observados', 'por-pagar', 'pagados']) {
      await pagina.goto(`${BASE}/rrhh/recibos-por-honorarios?ver=${ver}`, { waitUntil: 'networkidle' })
      botones += await pagina.locator('main button', { hasText: /Cargar|Anular|Aprobar|Observar|Contestar/ }).count()
    }
    comprobar(botones === 0, 'Administración no tiene botones para cargar, anular, aprobar ni contestar en ninguna vista')
    await pagina.goto(`${BASE}/rrhh/personal/${persona.id}`, { waitUntil: 'networkidle' })
    comprobar(
      (await pagina.locator('[data-rxh-de-la-persona]').count()) === 1 && (await pagina.locator('[data-ficha-rxh], [data-cargar-rxh]').count()) === 0,
      'Administración ve la tarjeta de la hoja, sin «Marcar» ni «Cargar recibo»',
    )
    comprobar(errores.length === 0, `sin errores de consola en Administración (${errores.join(' | ')})`)
  }
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.error(`\n${fallas.length} fallas.`)
  process.exit(1)
}
console.log('\nTodo en orden.')
