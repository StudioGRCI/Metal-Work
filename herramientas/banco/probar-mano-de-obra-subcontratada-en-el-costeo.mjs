/**
 * Recorre con clic real cómo entra al costeo la mano de obra subcontratada
 * (migración 20261210610000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Recursos Humanos da de alta a un soldador y registra dos subcontratos de
 *      mano de obra: uno de S/ 2,800 para una unidad nueva, con un recibo de
 *      S/ 1,000 por pagar, y otro de S/ 600 para PLANTA, sin recibo.
 *   2. Gerencia abre el código de la unidad: la cifra «Mano de obra
 *      subcontratada» dice S/ 2,800 (lo pactado desde que se registra), y la
 *      pestaña Costeo lista el recibo por pagar y el saldo «Sin recibo».
 *      Lo que dice la pantalla se compara con la base, leída como Gerencia.
 *   3. En la lista de códigos, la fila del código trae su parte «Mano de obra
 *      subcontratada» con «con lo pactado sin recibo».
 *   4. Gerencia ve los S/ 600 de PLANTA en Gasto operativo, en su grupo; el
 *      supervisor de Producción, que ve el gasto de su área, no ve ese grupo.
 *
 * Capturas en teléfono (390) y en monitor (1440). Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), CAPTURAS, BANCO_BASE, BANCO_CHROMIUM.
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

/** Lee como la cuenta del puesto, con su permiso y el RLS (nunca como postgres). */
async function comoCuenta(correo, sql, valores = []) {
  const [u] = await consulta('select id::text as auth_id from usuarios where correo = $1', [correo])
  if (!u?.auth_id) throw new Error(`No existe la cuenta ${correo}`)
  await base.query('begin')
  try {
    const claims = JSON.stringify({ sub: u.auth_id, role: 'authenticated' })
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [claims, u.auth_id])
    await base.query('set local role authenticated')
    return (await base.query(sql, valores)).rows
  } finally {
    await base.query('rollback')
  }
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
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

const archivos = join(CAPTURAS, 'archivos-mano-de-obra-en-el-costeo')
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
const ruc = rucDePrueba(sello.padStart(8, '7'))
const nombre = `Soldador del costeo ${sello}`
const codigo = `PRB_MOC_${sello}`
const numeroRecibo = `E001-${Number(sello) + 7}`

// ------------------------------------------------ 1. RR. HH. registra
async function registrarSubcontrato(pagina, cod, monto) {
  const v = pagina.locator('[role="dialog"]')
  await pagina.goto(`${BASE}/rrhh/subcontratos`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-nuevo-subcontrato]').click()
  await pagina.getByRole('combobox', { name: 'Subcontratista' }).click()
  await pagina.keyboard.type(sello)
  await pagina.getByRole('option', { name: new RegExp(sello) }).first().click()
  await v.locator('textarea[name="descripcion"]').fill(`Soldadura de prueba para ${cod}.`)
  await escribirCodigo(v.locator('input[name="codigo_interno"]'), cod)
  await v.locator('input[name="monto"]').fill(String(monto))
  await v.locator('select[name="area"]').selectOption('PRD')
  await v.getByRole('button', { name: 'Registrar subcontrato' }).click()
  await pagina.waitForURL(/\/rrhh\/subcontratos\/[0-9a-f-]{36}$/, { timeout: 30000 }).catch(() => {})
  await pagina.locator('h1').waitFor({ timeout: 15000 }).catch(() => {})
  return pagina.url().match(/subcontratos\/([0-9a-f-]{36})/)?.[1] ?? null
}

let idUnidad = null
let idPlanta = null
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh)
  const v = pagina.locator('[role="dialog"]')
  await pagina.goto(`${BASE}/rrhh/subcontratos?vista=subcontratistas`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-nuevo-subcontratista]').click()
  await v.locator('input[name="ruc"]').fill(ruc)
  await v.locator('input[name="nombre"]').fill(nombre)
  await v.locator('input[name="banco"]').fill('BCP')
  await v.locator('input[name="numero_cuenta"]').fill(`19100${sello}`)
  await v.getByRole('button', { name: 'Dar de alta' }).click()
  const error = await esperarVentana(pagina)
  comprobar(!error, `RR. HH. da de alta al soldador${error ? `: ${error}` : ''}`)
  await pagina.locator(`[data-subcontratista="${ruc}"]`).waitFor({ timeout: 15000 }).catch(() => {})

  idUnidad = await registrarSubcontrato(pagina, codigo, 2800)
  comprobar(Boolean(idUnidad), `registra el subcontrato de S/ 2,800 para ${codigo}`)
  await pagina.locator('[data-subir-recibo]').click()
  await v.locator('input[name="numero"]').fill(numeroRecibo)
  await v.locator('input[name="monto_bruto"]').fill('1000')
  await v.locator('input[type="file"]').setInputFiles(join(archivos, 'recibo.pdf'))
  await v.getByRole('button', { name: 'Registrar recibo' }).click()
  const errorRecibo = await esperarVentana(pagina)
  comprobar(!errorRecibo, `y sube su recibo de S/ 1,000${errorRecibo ? `: ${errorRecibo}` : ''}`)
  await pagina.locator(`[data-recibo="${numeroRecibo}"]`).waitFor({ timeout: 15000 }).catch(() => {})

  idPlanta = await registrarSubcontrato(pagina, 'PLANTA', 600)
  comprobar(Boolean(idPlanta), 'registra otro de S/ 600 para PLANTA, sin recibo')
  const [sc] = await consulta('select codigo_interno, tipo, estado from subcontratos where id = $1', [idPlanta])
  comprobar(sc?.codigo_interno === 'PLANTA' && sc?.tipo === 'MANO_OBRA', `en la base, es de mano de obra para PLANTA (${sc?.codigo_interno}, ${sc?.tipo})`)
  comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ------------------------------------------------ 2. Lo que dice la base, leída como Gerencia
const [delCodigo] = await comoCuenta(
  CUENTAS.gerencia,
  'select pen, usd, por_pagar_pen, por_recibir_pen, subcontratos, recibos from public.codigos_internos_mano_obra_subcontratada() where codigo = $1',
  [codigo],
)
comprobar(
  Number(delCodigo?.pen) === 2800 && Number(delCodigo?.por_pagar_pen) === 1000 && Number(delCodigo?.por_recibir_pen) === 1800,
  `la base, leída como Gerencia, da S/ 2,800: 1,000 por pagar y 1,800 sin recibo (${JSON.stringify(delCodigo)})`,
)
const lineasBase = await comoCuenta(
  CUENTAS.gerencia,
  `select fuente, monto from public.codigo_interno_costeo($1) where fuente like 'MANO_OBRA_SUBCONTRATADA%' order by fuente`,
  [codigo],
).catch((e) => {
  console.log(`  (no se pudo leer el costeo como Gerencia: ${e.message})`)
  return []
})
comprobar(lineasBase.length === 2, `el costeo de la base trae dos líneas (${lineasBase.map((l) => `${l.fuente}=${l.monto}`).join(', ')})`)

// ------------------------------------------------ 3. Gerencia en el monitor
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia)
  await pagina.goto(`${BASE}/codigos-internos/detalle?codigo=${encodeURIComponent(codigo)}`, { waitUntil: 'networkidle' })
  const cifra = await pagina.locator('span[data-mano-obra-subcontratada]').first().getAttribute('data-mano-obra-subcontratada').catch(() => null)
  comprobar(Number(cifra) === Number(delCodigo?.pen), `la cifra «Mano de obra subcontratada» del código es la de la base (${cifra})`)
  const tarjetaCifra = limpio(await pagina.locator('span[data-mano-obra-subcontratada]').first().locator('xpath=ancestor::*[3]').innerText().catch(() => ''))
  comprobar(tarjetaCifra.includes('S/ 1,800.00 pactado sin recibo') && tarjetaCifra.includes('con recibo por pagar'), `su pie dice qué parte está por pagar y cuál sin recibo (${tarjetaCifra.slice(0, 200)})`)
  const donde = limpio(await pagina.locator('main p').filter({ hasText: 'Aparece en' }).first().innerText().catch(() => ''))
  comprobar(donde.includes('1 subcontrato de mano de obra') && !donde.includes('anulados'), `el encabezado dice dónde aparece el código (${donde})`)
  const propia = await pagina.getByText('Mano de obra propia', { exact: true }).count()
  comprobar(propia > 0, 'la mano de obra de la planilla se llama «Mano de obra propia»')
  await pagina.screenshot({ path: join(CAPTURAS, 'moc-01-resumen-1440.png'), fullPage: true })

  await pagina.goto(`${BASE}/codigos-internos/detalle?codigo=${encodeURIComponent(codigo)}&vista=costeo`, { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator('[data-mano-obra-subcontratada]').filter({ has: pagina.locator('table') }).first()
  await tarjeta.waitFor({ timeout: 15000 }).catch(() => {})
  const porPagar = limpio(await tarjeta.locator('[data-linea-mano-obra-subcontratada="MANO_OBRA_SUBCONTRATADA_POR_PAGAR"]').innerText().catch(() => ''))
  const sinRecibo = limpio(await tarjeta.locator('[data-linea-mano-obra-subcontratada="MANO_OBRA_SUBCONTRATADA_POR_RECIBIR"]').innerText().catch(() => ''))
  comprobar(porPagar.includes('Por pagar') && porPagar.includes('S/ 1,000.00'), `la pestaña Costeo lista el recibo por pagar (${porPagar})`)
  comprobar(sinRecibo.includes('Sin recibo') && sinRecibo.includes('S/ 1,800.00') && sinRecibo.includes('Saldo sin recibo · desde'), `y el saldo pactado sin recibo (${sinRecibo})`)
  comprobar((sinRecibo.match(/SC-\d{4}-\d{4}/g) ?? []).length === 1, 'el saldo no repite el número del subcontrato en su detalle')
  const total = limpio(await tarjeta.locator('tbody tr').last().innerText().catch(() => ''))
  comprobar(total.includes('S/ 2,800.00'), `con su total (${total})`)
  const otros = await pagina.getByText('Otros subcontratos', { exact: true }).count()
  comprobar(otros > 0, 'los de Administración quedan aparte, en «Otros subcontratos»')
  const ancho = await tarjeta.evaluate((t) => t.scrollWidth - t.clientWidth)
  comprobar(ancho <= 0, `la tarjeta no se sale de costado en el monitor (${ancho} px)`)
  await tarjeta.scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'moc-02-costeo-1440.png'), fullPage: true })

  // El enlace del documento lleva a la lista con el subcontrato, también si ya no está vigente.
  await Promise.all([
    pagina.waitForURL(/\/subcontratos\?/, { timeout: 30000 }).catch(() => {}),
    tarjeta.locator('[data-linea-mano-obra-subcontratada="MANO_OBRA_SUBCONTRATADA_POR_RECIBIR"] a').first().click(),
  ])
  await pagina.locator('[data-subcontrato]').first().waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(
    pagina.url().includes('estado=todos') && (await pagina.locator('[data-subcontrato]').count()) > 0,
    `el enlace del documento abre la lista con su subcontrato (${pagina.url().replace(BASE, '')})`,
  )

  await pagina.goto(`${BASE}/codigos-internos?q=${encodeURIComponent(codigo)}`, { waitUntil: 'networkidle' })
  const parte = limpio(await pagina.locator(`[data-codigo="${codigo}"] [data-costo-parte="mano-obra-subcontratada"]`).innerText().catch(() => ''))
  comprobar(parte.includes('S/ 2,800.00') && parte.includes('con lo pactado sin recibo'), `la lista de códigos trae la parte en su fila (${parte})`)
  const fila = limpio(await pagina.locator(`[data-codigo="${codigo}"]`).innerText().catch(() => ''))
  comprobar(fila.includes('1 subcontrato de mano de obra') && !fila.includes('Solo en documentos anulados'), `y no dice que solo está en anulados (${fila.slice(0, 120)})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'moc-03-lista-1440.png'), fullPage: true })

  const mes = (await consulta(`select to_char(now() at time zone 'America/Lima', 'YYYY-MM') as mes`))[0].mes
  await pagina.goto(`${BASE}/gasto-operativo?mes=${mes}`, { waitUntil: 'networkidle' })
  const grupo = limpio(await pagina.locator('[data-grupo="MANO_OBRA_SUBCONTRATADA"]').innerText().catch(() => ''))
  comprobar(grupo.includes('Mano de obra subcontratada'), `Gasto operativo tiene su grupo (${grupo})`)
  const lineaPlanta = await pagina.locator('[data-linea="MANO_OBRA_SUBCONTRATADA_POR_RECIBIR"]').filter({ hasText: 'S/ 600.00' }).count()
  comprobar(lineaPlanta > 0, 'y la línea de PLANTA sin recibo por S/ 600')
  await pagina.screenshot({ path: join(CAPTURAS, 'moc-04-gasto-operativo-1440.png'), fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ------------------------------------------------ Gerencia en el teléfono
{
  const { pagina, contexto } = await entrar(CUENTAS.gerencia, CELULAR)
  await pagina.goto(`${BASE}/codigos-internos/detalle?codigo=${encodeURIComponent(codigo)}`, { waitUntil: 'networkidle' })
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(ancho <= 0, `en el teléfono el resumen no se sale de costado (${ancho} px)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'moc-05-resumen-390.png'), fullPage: true })
  await pagina.goto(`${BASE}/codigos-internos/detalle?codigo=${encodeURIComponent(codigo)}&vista=costeo`, { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator('[data-mano-obra-subcontratada]').filter({ has: pagina.locator('table') }).first()
  const anchoTarjeta = await tarjeta.evaluate((t) => t.scrollWidth - t.clientWidth).catch(() => 999)
  comprobar(anchoTarjeta <= 0, `ni la tarjeta del costeo (${anchoTarjeta} px)`)
  const estado = limpio(await tarjeta.locator('[data-linea-mano-obra-subcontratada="MANO_OBRA_SUBCONTRATADA_POR_RECIBIR"]').innerText().catch(() => ''))
  comprobar(estado.includes('Sin recibo'), `en el teléfono el estado baja bajo el trabajo (${estado})`)
  await tarjeta.screenshot({ path: join(CAPTURAS, 'moc-06-costeo-tarjeta-390.png') })
  await pagina.screenshot({ path: join(CAPTURAS, 'moc-07-costeo-390.png'), fullPage: true })
  await contexto.close()
}

// ------------------------------------------------ 4. El supervisor no ve el grupo
{
  const { pagina, contexto } = await entrar(CUENTAS.supervisorPrd)
  const respuesta = await pagina.goto(`${BASE}/gasto-operativo`, { waitUntil: 'networkidle' })
  const enPantalla = pagina.url().includes('/gasto-operativo')
  if (enPantalla) {
    const grupo = await pagina.locator('[data-grupo="MANO_OBRA_SUBCONTRATADA"]').count()
    const lineas = await pagina.locator('[data-linea^="MANO_OBRA_SUBCONTRATADA"]').count()
    comprobar(grupo === 0 && lineas === 0, `el supervisor de Producción no ve la mano de obra subcontratada en su gasto (${grupo} grupos, ${lineas} líneas)`)
  } else {
    comprobar(true, `el supervisor de Producción no entra a Gasto operativo (${pagina.url()}, ${respuesta?.status()})`)
  }
  const deSuArea = await comoCuenta(
    CUENTAS.supervisorPrd,
    `select count(*)::int as n from public.gasto_operativo(date_trunc('month', now())::date, (date_trunc('month', now()) + interval '1 month - 1 day')::date) where fuente like 'MANO_OBRA_SUBCONTRATADA%'`,
  ).catch((e) => [{ n: `rechazado: ${e.message.slice(0, 80)}` }])
  comprobar(deSuArea[0]?.n === 0 || String(deSuArea[0]?.n).startsWith('rechazado'), `y la base tampoco se la da (${deSuArea[0]?.n})`)
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.log(`\n${fallas.length} fallas`)
  process.exit(1)
}
console.log('\nTodo ok')
