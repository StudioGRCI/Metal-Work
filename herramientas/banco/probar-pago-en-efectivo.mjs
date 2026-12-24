/**
 * Clic real sobre el pedido de DKS del 2026-12-16 (migración 20261217200000):
 * «falta la opción de efectivo… un pequeño comentario de tener cuidado y hacer
 * firmar un papel… con DNI y nombre escrito por la persona y número de teléfono
 * para evitar denuncias con SUNAFIL».
 *
 * RR. HH. abre la ficha de una persona de la planilla diaria, elige «Efectivo»,
 * ve el aviso de la constancia y guarda: la base queda con `EFECTIVO` y sin banco.
 * Escribir «Efectivo» en el banco también la pasa. La lista dice «Efectivo».
 * Tesorería abre esa planilla diaria y ve, en la persona, que se le paga en
 * efectivo con el aviso, no «Sin cuenta registrada». Al final RR. HH. la vuelve a
 * su cuenta por la pantalla y la base queda como estaba.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo), CAPTURAS.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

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

const base = new pg.Client({ host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 5433), user: process.env.PGUSER ?? 'postgres', database: process.env.BANCO_BASE ?? 'mw_demo' })
await base.connect()

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

// Una persona con cuenta que está en una planilla diaria vigente.
const { rows: [persona] } = await base.query(`
  select t.id, t.nombres || ' ' || t.apellidos as nombre, t.apellidos || ', ' || t.nombres as en_lista, p.id as planilla, p.numero,
         c.banco, c.tipo_cuenta, c.numero_cuenta, c.cci
    from public.planilla_diaria_personas pp
    join public.planillas_diarias p on p.id = pp.planilla_id and p.anulado_en is null
    join public.trabajadores t on t.id = pp.trabajador_id and t.activo
    join public.trabajador_cuentas c on c.trabajador_id = t.id and c.tipo_cuenta <> 'EFECTIVO'
   order by p.fecha desc limit 1`)
if (!persona) {
  console.error('El banco no tiene una persona con cuenta en una planilla diaria: corre preparar.sh.')
  process.exit(1)
}
console.log(`Persona: ${persona.nombre} · planilla ${persona.numero}`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, ancho) {
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: ancho < 500 ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: ancho < 500,
    timezoneId: 'America/Lima',
  })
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

async function abrirFicha(pagina) {
  await pagina.goto(`${BASE}/rrhh/personal`, { waitUntil: 'networkidle' })
  await pagina.getByRole('button', { name: `Corregir la ficha de ${persona.nombre}` }).first().click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor({ state: 'visible', timeout: 15000 })
  return ventana
}

async function cuentaEnLaBase() {
  const { rows } = await base.query('select banco, tipo_cuenta, numero_cuenta, cci from public.trabajador_cuentas where trabajador_id = $1', [persona.id])
  return rows[0]
}

// Si algo falla a medias, la persona vuelve a su cuenta igual: el banco no queda cambiado.
async function devolverSuCuenta() {
  await base.query(
    'update public.trabajador_cuentas set banco = $2, tipo_cuenta = $3, numero_cuenta = $4, cci = $5 where trabajador_id = $1',
    [persona.id, persona.banco, persona.tipo_cuenta, persona.numero_cuenta, persona.cci],
  )
}

try {
// ---------------------------------------------------------------- RR. HH., monitor
{
  const { pagina, contexto, errores } = await entrar('rrhh.local@metalwork.test', 1440)
  const ventana = await abrirFicha(pagina)
  comprobar(await ventana.getByLabel('Banco').isVisible(), 'con cuenta, la ficha pide el banco')

  // Escribir «Efectivo» en el banco también la pasa a efectivo.
  await ventana.getByLabel('Banco').fill('Efectivo')
  comprobar(await ventana.locator('[data-aviso-efectivo]').isVisible(), 'escribir «Efectivo» en el banco la pasa a efectivo')
  await pagina.waitForTimeout(200)
  comprobar(await ventana.getByLabel('Efectivo').evaluate((el) => el === document.activeElement), 'y el cursor pasa a la opción «Efectivo»')
  await ventana.getByLabel('Depósito en cuenta').check()
  comprobar(await ventana.getByLabel('Banco').isVisible(), 'de vuelta a «Depósito en cuenta» pide el banco otra vez')
  // Lo escrito del banco se conserva al ir y volver.
  await ventana.getByLabel('Número de cuenta').fill('123-4567890')
  await ventana.getByLabel('Efectivo').check()
  await ventana.getByLabel('Depósito en cuenta').check()
  comprobar((await ventana.getByLabel('Número de cuenta').inputValue()) === '123-4567890', 'ir a efectivo y volver no borra lo escrito')
  await ventana.getByLabel('Número de cuenta').fill(persona.numero_cuenta)

  await ventana.getByLabel('Efectivo').check()
  const aviso = ventana.locator('[data-aviso-efectivo]')
  comprobar(await aviso.isVisible(), 'al elegir «Efectivo» sale el aviso')
  const texto = (await aviso.innerText()).toLowerCase()
  comprobar(['firmar', 'dni', 'nombre', 'teléfono', 'sunafil'].every((p) => texto.includes(p)), `el aviso pide firma, DNI, nombre, teléfono y nombra SUNAFIL («${texto.slice(0, 80)}…»)`)
  comprobar(!(await ventana.getByLabel('Banco').isVisible()) && (await ventana.getByLabel('Banco').isDisabled()), 'en efectivo ya no pide banco ni cuenta')
  await aviso.scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'efectivo-ficha-rrhh-1440.png') })

  await ventana.getByRole('button', { name: 'Guardar la ficha' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const c = await cuentaEnLaBase()
  comprobar(c?.tipo_cuenta === 'EFECTIVO' && c.banco === null && c.numero_cuenta === null && c.cci === null,
    `la base la guarda en efectivo, sin banco ni cuenta (${JSON.stringify(c)})`)

  await pagina.goto(`${BASE}/rrhh/personal`, { waitUntil: 'networkidle' })
  const fila = pagina.locator('tr', { hasText: persona.en_lista }).first()
  comprobar((await fila.innerText()).includes('Efectivo'), 'la lista del personal dice «Efectivo»')
  await fila.scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'efectivo-lista-rrhh-1440.png') })
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------------------------------- RR. HH., teléfono
{
  const { pagina, contexto, errores } = await entrar('rrhh.local@metalwork.test', 390)
  const ventana = await abrirFicha(pagina)
  comprobar(await ventana.getByLabel('Efectivo').isChecked(), 'la ficha vuelve a abrir con «Efectivo» elegido')
  await ventana.locator('[data-aviso-efectivo]').scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, 'efectivo-ficha-rrhh-390.png') })
  await pagina.keyboard.press('Escape')
  comprobar(errores.length === 0, `sin errores de consola en el teléfono (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------------------------------- Tesorería
for (const ancho of [1440, 390]) {
  const { pagina, contexto, errores } = await entrar('tesoreria.local@metalwork.test', ancho)
  await pagina.goto(`${BASE}/planilla-diaria/${persona.planilla}`, { waitUntil: 'networkidle' })
  const fila = pagina.locator(`li[data-persona="${persona.nombre}"]`)
  const linea = fila.locator('[data-pago-efectivo]')
  const visible = await linea.isVisible().catch(() => false)
  comprobar(visible, `Tesorería ve en ${persona.numero}, en la fila de la persona, que se le paga en efectivo (${ancho})`)
  // El monto sigue a la derecha, en el renglón del nombre, como en las demás filas.
  const [cajaNombre, cajaMonto] = await Promise.all([
    fila.locator('p.font-medium').first().boundingBox(),
    fila.locator('p.tabular.font-semibold').first().boundingBox(),
  ])
  comprobar(cajaNombre && cajaMonto && Math.abs(cajaNombre.y - cajaMonto.y) < 12 && cajaMonto.x > cajaNombre.x,
    `el monto queda a la derecha del nombre (${JSON.stringify(cajaNombre)} / ${JSON.stringify(cajaMonto)})`)
  if (visible) {
    const t = (await linea.innerText()).toLowerCase()
    comprobar(t.includes('firmar') && t.includes('dni') && t.includes('sunafil'), 'con el aviso de la constancia')
    await linea.scrollIntoViewIfNeeded()
    await pagina.evaluate(() => window.scrollBy(0, -200))
  }
  await pagina.screenshot({ path: join(CAPTURAS, `efectivo-planilla-tesoreria-${ancho}.png`) })

  // La ventana del pago la distingue y no la marca en el lote.
  const registrar = pagina.locator('[data-registrar-pago]')
  if (await registrar.isVisible().catch(() => false)) {
    await registrar.click()
    const ventana = pagina.getByRole('dialog')
    await ventana.waitFor({ state: 'visible', timeout: 15000 })
    const suCasilla = ventana.locator('label', { hasText: persona.nombre })
    comprobar((await suCasilla.innerText()).includes('Efectivo'), 'en la ventana del pago lleva la insignia «Efectivo»')
    comprobar(!(await suCasilla.locator('input[type="checkbox"]').isChecked()), 'no sale marcada en el lote')
    comprobar((await ventana.locator('[data-aviso-efectivo]').textContent()).trim() === '', 'sin marcarla, no hay aviso')
    await suCasilla.locator('input[type="checkbox"]').check()
    const aviso = ventana.locator('[data-aviso-efectivo]')
    comprobar(await aviso.isVisible(), 'al marcarla, la ventana pide pagarle aparte con su constancia')
    await aviso.scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, `efectivo-ventana-pago-${ancho}.png`) })
    await pagina.keyboard.press('Escape')
  } else {
    comprobar(false, 'Tesorería tiene «Registrar pago» en la planilla')
  }
  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------------------------------- vuelve a su cuenta
{
  const { pagina, contexto } = await entrar('rrhh.local@metalwork.test', 1440)
  const ventana = await abrirFicha(pagina)
  await ventana.getByLabel('Depósito en cuenta').check()
  await ventana.getByRole('button', { name: 'Guardar la ficha' }).click()
  // La cuenta escrita antes de pasar a efectivo se conserva al volver; aquí venía de la base y se borró, así que se escribe.
  await pagina.waitForTimeout(800)
  comprobar((await cuentaEnLaBase())?.tipo_cuenta === 'EFECTIVO' && (await ventana.locator('input:invalid').count()) > 0,
    'sin banco ni cuenta, la ficha no se guarda')
  await ventana.getByLabel('Banco').fill(persona.banco)
  await ventana.getByLabel('Tipo de cuenta').selectOption(persona.tipo_cuenta)
  await ventana.getByLabel('Número de cuenta').fill(persona.numero_cuenta)
  await ventana.getByLabel('CCI').fill(persona.cci ?? '')
  await ventana.getByRole('button', { name: 'Guardar la ficha' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const c = await cuentaEnLaBase()
  comprobar(c?.tipo_cuenta === persona.tipo_cuenta && c.banco === persona.banco && c.numero_cuenta === persona.numero_cuenta && (c.cci ?? null) === (persona.cci ?? null),
    'de vuelta a su cuenta, la base queda como estaba')
  await contexto.close()
}
} finally {
  await devolverSuCuenta()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n✘ ${fallas.length} falla(s)` : '\n✔ Todo pasa')
process.exit(fallas.length ? 1 : 0)
