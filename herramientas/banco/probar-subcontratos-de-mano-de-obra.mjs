/**
 * Recorre con clic real el subcontrato de mano de obra, con la cuenta de cada
 * puesto (nunca ADMIN):
 *
 *   1. Recursos Humanos tiene «Subcontratos de mano de obra» en su menú, da de
 *      alta al soldador (persona natural), registra su subcontrato con código
 *      interno y área, y sube su recibo por honorarios.
 *   2. Ve que nadie reportó todavía su avance (sin barra de «0 %»), en la lista y
 *      en el detalle.
 *   3. Administración lo ve en su lista (con su insignia, filtrando por tipo) pero
 *      no tiene botones para registrarlo; lo abre en /subcontratos/[id] y su miga
 *      lo trae de vuelta; en /rrhh/subcontratos no puede dar de alta.
 *   4. Un soldador del padrón de Administración se pasa a RR. HH. con su motivo,
 *      RR. HH. lo ve y lo devuelve, cada uno con su botón «Pasar a …».
 *   5. El recibo espera la aprobación de Gerencia: Tesorería lo ve sin «Registrar
 *      pago» (migración 20261214100000, regla 27). Gerencia aprueba el costo con su
 *      botón y recién entonces queda «Por pagar» para RR. HH. y para Tesorería,
 *      que lo ve con «Mano de obra» y abre el subcontrato en /subcontratos/[id].
 *   6. El supervisor de Producción lo ve en «Subcontratos» de su área.
 *
 * Capturas en teléfono (390) y en monitor (1440) de la pantalla de RR. HH.
 * Necesita las cuentas `*.local@metalwork.test` de RR. HH., Administración,
 * Tesorería, Gerencia y Supervisión de Producción. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { escribirCodigo } from './campo-codigo.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  rrhh: process.env.RRHH ?? 'rrhh.local@metalwork.test',
  administracion: process.env.ADMINISTRACION ?? 'administracion.local@metalwork.test',
  tesoreria: process.env.TESORERIA ?? 'tesoreria.local@metalwork.test',
  gerencia: process.env.GERENCIA ?? 'gerencia.local@metalwork.test',
  supervisorPrd: process.env.SUPERVISOR_PRD ?? 'sup.prd.local@metalwork.test',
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

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

/**
 * La red quieta, sin colgarse: Chromium deja a veces una precarga del menú abierta
 * para siempre y `networkidle` no llega nunca (ver probar-oc-de-varios-rq.mjs). Se
 * espera la carga completa y, a lo sumo diez segundos, la red quieta.
 */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, url) {
  const respuesta = await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina)
  return respuesta
}

async function entrar(correo, viewport = MONITOR) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

async function esperarVentana(pagina) {
  const v = pagina.locator('[role="dialog"]')
  await Promise.race([
    v.waitFor({ state: 'hidden', timeout: 30000 }),
    v.locator('[role="alert"]').waitFor({ timeout: 30000 }),
  ]).catch(() => {})
  return limpio(await v.locator('[role="alert"]').textContent({ timeout: 500 }).catch(() => ''))
}

function rucDePrueba(cuerpo) {
  const base10 = `10${cuerpo}`.slice(0, 10)
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
  const suma = pesos.reduce((t, p, i) => t + Number(base10[i]) * p, 0)
  let d = 11 - (suma % 11)
  if (d === 10) d = 0
  if (d === 11) d = 1
  return `${base10}${d}`
}

const archivos = join(CAPTURAS, 'archivos-subcontratos-mano-de-obra')
mkdirSync(archivos, { recursive: true })
{
  const p = await (await navegador.newContext()).newPage()
  const pdf = await p.pdf({ format: 'A5' }).catch(() => null)
  const minimo = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
  )
  writeFileSync(join(archivos, 'recibo.pdf'), pdf ?? minimo)
  await p.context().close()
}

const sello = Date.now().toString().slice(-6)
const ruc = rucDePrueba(sello.padStart(8, '6'))
const nombre = `Soldador de prueba ${sello}`
const codigo = `prb_mo_${sello}`
const numeroRecibo = `E001-${Number(sello)}`
let subcontratoId = null
let numeroSc = null

// ------------------------------------------------ 1 y 2. RR. HH.
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh)
  const enMenu = await pagina.locator('nav a[href="/rrhh/subcontratos"]').count()
  const enPlegado = await pagina.getByText('Subcontratos de mano de obra').count()
  comprobar(enMenu > 0 || enPlegado > 0, 'RR. HH. tiene «Subcontratos de mano de obra» en su menú')

  const sinAdmin = await ir(pagina, `${BASE}/subcontratos`)
  comprobar(pagina.url().includes('/rrhh/subcontratos'), `/subcontratos lleva a RR. HH. a su pantalla (${pagina.url()}, ${sinAdmin?.status()})`)

  await ir(pagina, `${BASE}/rrhh/subcontratos?vista=subcontratistas`)
  await pagina.locator('[data-nuevo-subcontratista]').click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('input[name="ruc"]').fill(ruc)
  await v.locator('input[name="nombre"]').fill(nombre)
  await v.locator('input[name="banco"]').fill('BCP')
  await v.locator('input[name="numero_cuenta"]').fill(`19100${sello}`)
  await v.locator('input[name="cci"]').fill(`0021910000${sello}0099`.slice(0, 20))
  await v.getByRole('button', { name: 'Dar de alta' }).click()
  let error = await esperarVentana(pagina)
  comprobar(!error, `da de alta al soldador${error ? `: ${error}` : ''}`)
  await pagina.locator(`[data-subcontratista="${ruc}"]`).waitFor({ timeout: 15000 }).catch(() => {})
  const [sub] = await consulta('select tipo from subcontratistas where ruc = $1', [ruc])
  comprobar(sub?.tipo === 'MANO_OBRA', `en la base, el subcontratista es de mano de obra (${sub?.tipo})`)

  await ir(pagina, `${BASE}/rrhh/subcontratos`)
  await pagina.locator('[data-nuevo-subcontrato]').click()
  await pagina.getByRole('combobox', { name: 'Subcontratista' }).click()
  await pagina.keyboard.type(sello)
  await pagina.getByRole('option', { name: new RegExp(sello) }).first().click()
  await v.locator('textarea[name="descripcion"]').fill('Soldadura de la estructura del furgón de prueba.')
  await escribirCodigo(v.locator('input[name="codigo_interno"]'), codigo)
  await v.locator('input[name="monto"]').fill('2800')
  await v.locator('select[name="area"]').selectOption('PRD')
  await v.getByRole('button', { name: 'Registrar subcontrato' }).click()
  await pagina.waitForURL(/\/rrhh\/subcontratos\/[0-9a-f-]{36}$/, { timeout: 30000 }).catch(() => {})
  await quieta(pagina)
  subcontratoId = pagina.url().match(/subcontratos\/([0-9a-f-]{36})/)?.[1] ?? null
  numeroSc = limpio(await pagina.locator('h1').textContent().catch(() => ''))
  comprobar(Boolean(subcontratoId) && /^SC-\d{4}-\d{4}$/.test(numeroSc), `registra el subcontrato y se abre en /rrhh/subcontratos (${numeroSc})`)
  const [sc] = await consulta('select tipo, codigo_interno from subcontratos where id = $1', [subcontratoId])
  comprobar(sc?.tipo === 'MANO_OBRA' && sc?.codigo_interno === codigo.toUpperCase(), `en la base, es de mano de obra con su código (${sc?.tipo}, ${sc?.codigo_interno})`)

  await pagina.locator('[data-subir-recibo]').click()
  await v.locator('input[name="numero"]').fill(numeroRecibo.toLowerCase())
  await v.locator('input[name="monto_bruto"]').fill('1000')
  await v.locator('input[type="file"]').setInputFiles(join(archivos, 'recibo.pdf'))
  await v.getByRole('button', { name: 'Registrar recibo' }).click()
  error = await esperarVentana(pagina)
  comprobar(!error, `RR. HH. sube el recibo por honorarios${error ? `: ${error}` : ''}`)
  await pagina.locator(`[data-recibo="${numeroRecibo}"]`).waitFor({ timeout: 15000 }).catch(() => {})
  const recibo = limpio(await pagina.locator(`[data-recibo="${numeroRecibo}"]`).textContent().catch(() => ''))
  // El costo de la mano de obra lo aprueba Gerencia antes de que Tesorería pague (migración 20261214100000).
  comprobar(recibo.includes('Espera la aprobación de Gerencia') && !recibo.includes('Por pagar'), `el recibo espera la aprobación de Gerencia (${recibo.slice(0, 160)})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'mo-01-detalle-1440.png'), fullPage: true })

  await ir(pagina, `${BASE}/rrhh/subcontratos`)
  const fila = limpio(await pagina.locator(`[data-subcontrato="${numeroSc}"]`).textContent().catch(() => ''))
  comprobar(fila.includes('Todavía nadie reportó su avance en Producción'), `RR. HH. ve que nadie reportó todavía (${fila.slice(0, 160)})`)
  comprobar((await pagina.locator(`[data-subcontrato="${numeroSc}"] [role="progressbar"]`).count()) === 0, 'y la lista no pinta una barra de 0 % que se lea como un dato')
  await pagina.screenshot({ path: join(CAPTURAS, 'mo-02-lista-1440.png'), fullPage: true })
  await ir(pagina, `${BASE}/rrhh/subcontratos/${subcontratoId}`)
  const detalleAvance = limpio(await pagina.locator('[data-avance]').first().textContent().catch(() => ''))
  comprobar(detalleAvance.includes('Todavía nadie reportó su avance'), `el detalle también dice el avance (${detalleAvance})`)
  comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// Teléfono
{
  const { pagina, contexto } = await entrar(CUENTAS.rrhh, CELULAR)
  await ir(pagina, `${BASE}/rrhh/subcontratos`)
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(ancho <= 0, `en el teléfono la página no se sale de costado (${ancho} px)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'mo-03-lista-390.png'), fullPage: true })
  await ir(pagina, `${BASE}/rrhh/subcontratos/${subcontratoId}`)
  const ancho2 = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(ancho2 <= 0, `y el detalle tampoco (${ancho2} px)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'mo-04-detalle-390.png'), fullPage: true })
  await contexto.close()
}

// ------------------------------------------------ 3. Administración
const ruc2 = rucDePrueba(sello.padStart(8, '5'))
const nombre2 = `Soldador pasado ${sello}`
{
  const { pagina, contexto } = await entrar(CUENTAS.administracion)
  await ir(pagina, `${BASE}/subcontratos?tipo=todos`)
  const hay = await pagina.locator(`[data-subcontrato="${numeroSc}"]`).count()
  comprobar(hay > 0, 'Administración lo ve en su lista, con el filtro «Todos»')
  await ir(pagina, `${BASE}/subcontratos`)
  const sinFiltro = await pagina.locator(`[data-subcontrato="${numeroSc}"]`).count()
  comprobar(sinFiltro === 0, 'y en su lista de siempre (otros terceros) no aparece')
  await ir(pagina, `${BASE}/subcontratos?tipo=MANO_OBRA`)
  const enlace = await pagina.locator(`[data-subcontrato="${numeroSc}"] a`).first().getAttribute('href')
  comprobar(enlace === `/subcontratos/${subcontratoId}`, `lo abre en /subcontratos/[id] (${enlace})`)
  await ir(pagina, `${BASE}/subcontratos/${subcontratoId}`)
  const miga = limpio(await pagina.locator('nav[aria-label*="igas"], nav[aria-label*="Ruta"], ol').first().textContent().catch(() => ''))
  comprobar(!miga.includes('Recursos Humanos'), `su miga no lo manda a Recursos Humanos (${miga})`)
  comprobar((await pagina.locator('[data-subir-recibo], [data-anular]').count()) === 0 && (await pagina.locator('h1').count()) > 0, 'y no tiene botones sobre él')
  await ir(pagina, `${BASE}/rrhh/subcontratos`).catch(() => {})
  const alta = await pagina.locator('[data-nuevo-subcontratista], [data-nuevo-subcontrato]').count()
  comprobar(alta === 0, 'en /rrhh/subcontratos no tiene botones para registrar ni dar de alta mano de obra')

  // Un soldador de su padrón pasa a RR. HH.
  await ir(pagina, `${BASE}/subcontratos?vista=subcontratistas`)
  await pagina.locator('[data-nuevo-subcontratista]').click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('input[name="ruc"]').fill(ruc2)
  await v.locator('input[name="nombre"]').fill(nombre2)
  await v.getByRole('button', { name: 'Dar de alta' }).click()
  let error = await esperarVentana(pagina)
  comprobar(!error, `Administración da de alta un soldador en su padrón${error ? `: ${error}` : ''}`)
  const fila = pagina.locator(`[data-subcontratista="${ruc2}"]`)
  await fila.waitFor({ timeout: 15000 }).catch(() => {})
  const nombreDelBoton = (await fila.locator('[data-pasar="MANO_OBRA"]').getAttribute('aria-label')) ?? ''
  comprobar(nombreDelBoton.startsWith('Pasar a RR. HH.'), `el nombre del botón empieza con lo que se lee (${nombreDelBoton})`)
  await fila.locator('[data-pasar="MANO_OBRA"]').click()
  await v.locator('textarea[name="motivo"]').fill('corto')
  await v.getByRole('button', { name: /Pasar a Recursos Humanos/ }).click().catch(() => {})
  await pagina.waitForTimeout(800)
  const [antes] = await consulta('select tipo from subcontratistas where ruc = $1', [ruc2])
  comprobar(antes?.tipo === 'OTRO', 'con un motivo de cinco letras no pasa (sigue en Administración)')
  await v.locator('textarea[name="motivo"]').fill('Es soldador de planta: lo lleva Recursos Humanos.')
  await v.getByRole('button', { name: /Pasar a Recursos Humanos/ }).click()
  error = await esperarVentana(pagina)
  comprobar(!error, `lo pasa a Recursos Humanos con su motivo${error ? `: ${error}` : ''}`)
  await fila.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  const avisoPase = (await pagina.locator('[data-aviso-pase]').first().innerText().catch(() => '')).trim()
  comprobar(avisoPase.includes('pasó a Recursos Humanos'), `al salir la fila, el padrón dice a quién pasó (${avisoPase.slice(0, 80)})`)
  const [pasado] = await consulta('select tipo from subcontratistas where ruc = $1', [ruc2])
  comprobar(pasado?.tipo === 'MANO_OBRA' && (await fila.count()) === 0, 'queda de mano de obra en la base y sale de su padrón')
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.rrhh)
  await ir(pagina, `${BASE}/rrhh/subcontratos?vista=subcontratistas`)
  const fila = pagina.locator(`[data-subcontratista="${ruc2}"]`)
  comprobar((await fila.count()) === 1, 'RR. HH. lo ve en su padrón')
  await pagina.screenshot({ path: join(CAPTURAS, 'mo-06-padron-1440.png'), fullPage: true })
  const aviso = await consulta("select count(*)::int as n from notificaciones n join usuarios u on u.id = n.usuario_id join roles r on r.id = u.rol_id where r.codigo = 'RECURSOS_HUMANOS' and n.titulo like $1", [`Subcontratista pasado a Recursos Humanos: ${nombre2}%`])
  comprobar(aviso[0].n >= 1, 'a RR. HH. le llegó el aviso')
  await fila.locator('[data-pasar="OTRO"]').click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('textarea[name="motivo"]').fill('Se pasó por error: es de Administración.')
  await v.getByRole('button', { name: /Pasar a Administración/ }).click()
  const error = await esperarVentana(pagina)
  comprobar(!error, `y lo devuelve a Administración${error ? `: ${error}` : ''}`)
  await fila.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  const [vuelto] = await consulta('select tipo from subcontratistas where ruc = $1', [ruc2])
  comprobar(vuelto?.tipo === 'OTRO', 'queda de Administración otra vez')
  await contexto.close()
}

// ------------------------------------------------ 5. Tesorería
{
  const { pagina, contexto } = await entrar(CUENTAS.tesoreria)
  await ir(pagina, `${BASE}/tesoreria/recibos-por-honorarios`)
  const enEspera = pagina.locator(`[data-recibo="${numeroRecibo}"]`)
  comprobar(
    (await enEspera.locator('[data-espera-gerencia]').count()) === 1 && (await enEspera.locator('[data-pagar-recibo]').count()) === 0,
    'mientras Gerencia no aprueba el costo, Tesorería ve que la espera y no tiene «Registrar pago»',
  )
  {
    const ger = await entrar(CUENTAS.gerencia)
    await ir(ger.pagina, `${BASE}/subcontratos/${subcontratoId}`)
    await ger.pagina.locator('[data-aprobar-costo]').click()
    await ger.pagina.locator('[role="dialog"]').getByRole('button', { name: 'Aprobar', exact: true }).click()
    await ger.pagina.locator('[data-costo="APROBADO"]').waitFor({ timeout: 15000 }).catch(() => {})
    const [costo] = await consulta('select costo_estado from subcontratos where id = $1', [subcontratoId])
    comprobar(costo?.costo_estado === 'APROBADO', `Gerencia aprueba el costo con su botón (${costo?.costo_estado})`)
    await ger.contexto.close()
    const rh = await entrar(CUENTAS.rrhh)
    await ir(rh.pagina, `${BASE}/rrhh/subcontratos/${subcontratoId}`)
    const aprobado = limpio(await rh.pagina.locator(`[data-recibo="${numeroRecibo}"]`).textContent().catch(() => ''))
    comprobar(aprobado.includes('Por pagar') && !aprobado.includes('Espera la aprobación'), `y para RR. HH. el recibo queda por pagar (${aprobado.slice(0, 160)})`)
    await rh.contexto.close()
  }
  await ir(pagina, `${BASE}/tesoreria/recibos-por-honorarios`)
  comprobar((await enEspera.locator(`[data-pagar-recibo="${numeroRecibo}"]`).count()) === 1, 'con el costo aprobado, Tesorería tiene «Registrar pago»')
  const texto = limpio(await pagina.locator(`[data-recibo="${numeroRecibo}"]`).textContent().catch(() => ''))
  comprobar(texto.includes('Mano de obra') && texto.includes(nombre), `Tesorería ve el recibo con «Mano de obra» (${texto.slice(0, 140)})`)
  const enlaceT = await pagina.locator(`[data-recibo="${numeroRecibo}"] a`).first().getAttribute('href')
  comprobar(enlaceT === `/subcontratos/${subcontratoId}`, `y abre el subcontrato en /subcontratos/[id] (${enlaceT})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'mo-05-tesoreria-1440.png'), fullPage: true })
  await contexto.close()
}

// ------------------------------------------------ 6. Supervisor de Producción
{
  const { pagina, contexto } = await entrar(CUENTAS.supervisorPrd)
  await ir(pagina, `${BASE}/subcontratos/area`)
  const cuerpo = limpio(await pagina.locator('main').textContent().catch(() => ''))
  comprobar(cuerpo.includes(numeroSc ?? '¿?'), 'el supervisor de Producción lo ve en «Subcontratos» de su área')
  comprobar(!cuerpo.includes('2,800'), 'y no ve el monto pactado')
  await contexto.close()
}

await base.end()
await navegador.close()
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo ok')
process.exit(fallas.length ? 1 : 0)
