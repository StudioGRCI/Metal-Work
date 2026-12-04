/**
 * Clic real: Acabados sube su reporte diario por las actividades de su
 * cronograma, no por planos (migración 20261204700000), con la cuenta del
 * supervisor de Acabados (nunca ADMIN):
 *
 *   1. En «Sobre qué» salen sus actividades del cronograma, rotuladas
 *      «Tu cronograma», y no el plano de Acabados que dejó Diseño.
 *   2. Elige una actividad, le pone su avance y su gente y sube el reporte: el
 *      avance queda en la actividad y la actividad empieza ese día.
 *   3. En el teléfono (390) la lista se lee y nada se sale de costado.
 *   4. Maestranza sigue viendo planos en su código, no el cronograma de Acabados.
 *
 * Trabaja sobre VPP_CM_N3_10_26/41 de la demostración (Arenado y pintura, del
 * plazo que tenga en la base). Al empezar quita las actividades que dejó la vuelta anterior.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo), CAPTURAS.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const BASE_DE_DATOS = process.env.BANCO_BASE ?? 'mw_demo'
const CODIGO = 'VPP_CM_N3_10_26/41'
const ACB = 'sup.acb.local@metalwork.test'
const MTZ = 'sup.mtz.local@metalwork.test'
const GERENCIA = 'gerencia.local@metalwork.test'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
function sql(texto) {
  return execFileSync(
    'psql',
    [
      '-h',
      process.env.PGHOST ?? '/tmp',
      '-p',
      process.env.PGPORT ?? '5433',
      '-U',
      process.env.PGUSER ?? 'postgres',
      '-d',
      BASE_DE_DATOS,
      '-AtqX',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      texto,
    ],
    { encoding: 'utf8' },
  ).trim()
}

// ------------------------------------------------------------ armazón
// Lo de la vuelta anterior se quita (no se borra). Diseño le deja a Acabados un
// plano en el código, que ya no debe salir en su reporte.
const sello = Date.now().toString().slice(-5)
sql(`
update public.codigo_etapas set quitada_en = now(), quitada_por = (select id from public.usuarios where correo = '${ACB}')
 where codigo_interno = '${CODIGO}' and quitada_en is null and padre_id is not null
   and area_id = (select id from public.areas where codigo = 'ACB');
insert into public.codigo_planos (codigo_interno, numero, nombre, area_id, creado_por)
select '${CODIGO}', 'P-ACB-PRUEBA', 'Plano de pintura (no se reporta)', (select id from public.areas where codigo = 'ACB'),
       (select id from public.usuarios where correo = 'diseno.local@metalwork.test')
 where not exists (select 1 from public.codigo_planos where codigo_interno = '${CODIGO}' and numero = 'P-ACB-PRUEBA');`)
// Las fechas salen del plazo de la etapa de Acabados: Arenado sus dos primeros
// días, Pintado del tercero al final.
const plazo = JSON.parse(
  sql(`select json_build_object('a1', e.inicio_plan, 'a2', e.inicio_plan + 1, 'p1', e.inicio_plan + 2, 'p2', e.fin_plan)
         from public.codigo_etapas e join public.areas a on a.id = e.area_id and a.codigo = 'ACB'
        where e.codigo_interno = '${CODIGO}' and e.padre_id is null and e.quitada_en is null`),
)
const ddmm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
// El supervisor de Acabados arma su cronograma con su sesión, como en «Planos y etapas».
const ids = JSON.parse(
  sql(`
begin;
select set_config('request.jwt.claim.sub', (select id::text from public.usuarios where correo = '${ACB}'), true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
with pintura as (
  select e.id from public.codigo_etapas e join public.areas a on a.id = e.area_id and a.codigo = 'ACB'
   where e.codigo_interno = '${CODIGO}' and e.padre_id is null and e.quitada_en is null)
select json_build_object(
  'arenado', public.guardar_actividad_cronograma(null, (select id from pintura), 'Arenado ${sello}', date '${plazo.a1}', date '${plazo.a2}', null),
  'pintado', public.guardar_actividad_cronograma(null, (select id from pintura), 'Pintado de acabado ${sello}', date '${plazo.p1}', date '${plazo.p2}', null));
commit;`)
    .split('\n')
    .find((l) => l.startsWith('{')),
)
// Una persona de Acabados nueva en cada vuelta, con su costo: las horas del día
// de otra vuelta no se le suman.
const persona = `Rosa ${sello}`
sql(`with nueva as (
  insert into public.trabajadores (nombres, apellidos, dni, cargo, area_id, creado_por)
  values ('${persona}', 'Prueba Pintura', '8' || '${sello}' || '01', 'Pintora', (select id from public.areas where codigo = 'ACB'),
          (select id from public.usuarios where correo = 'rrhh.local@metalwork.test'))
  returning id)
insert into public.trabajador_costos (trabajador_id, costo_mensual) select id, 2400 from nueva;`)
comprobar(Boolean(ids.arenado && ids.pintado && persona), `armazón: dos actividades en el cronograma de Acabados y una persona del área (${persona})`)

const navegador = await chromium.launch({
  executablePath: NAVEGADOR,
  args: ['--no-sandbox'],
})

async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({
    viewport,
    isMobile: movil,
    hasTouch: movil,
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
    pagina
      .waitForURL((u) => !u.pathname.startsWith('/ingresar'), {
        timeout: 30000,
      })
      .catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

/** Escribe el código y espera a que la pantalla diga qué hay para reportar. */
async function abrirConCodigo(pagina, codigo) {
  await pagina.goto(`${BASE}/reportes-diarios/nuevo`, {
    waitUntil: 'networkidle',
  })
  await pagina.fill('#rd-codigo', codigo.toLowerCase())
  await pagina.locator('#rd-codigo').blur()
  await pagina.waitForFunction((c) => (document.querySelector('[data-opciones]')?.textContent ?? '').includes(c), codigo, { timeout: 20000 })
}

/** Las opciones de «Sobre qué» del trabajo 1, con su detalle. */
async function opcionesDe(pagina) {
  await pagina.getByRole('combobox', { name: 'Trabajo 1: sobre qué' }).click()
  const lista = pagina.getByRole('option')
  await lista.first().waitFor({ timeout: 10000 })
  return (await lista.allTextContents()).map(limpio)
}

// ------------------------------------------------------------ 1 y 2. Acabados, en el monitor
{
  const { pagina, contexto, errores } = await entrar(ACB)
  await abrirConCodigo(pagina, CODIGO)
  const aviso = limpio(await pagina.locator('[data-opciones]').textContent())
  comprobar(/2 cosas para reportar/.test(aviso), `dice cuántas cosas puede reportar (${aviso})`)
  const opciones = await opcionesDe(pagina)
  const deCronograma = opciones.filter((o) => o.includes('Tu cronograma'))
  comprobar(
    deCronograma.length === 2 &&
      deCronograma.some((o) => o.includes(`Arenado ${sello}`)) &&
      deCronograma.some((o) => o.includes(`Pintado de acabado ${sello}`)),
    `«Sobre qué» trae las dos actividades del cronograma (${deCronograma.join(' | ')})`,
  )
  comprobar(
    deCronograma.some((o) => o.startsWith(`Arenado ${sello} · del ${ddmm(plazo.a1)} al ${ddmm(plazo.a2)}`)) &&
      !deCronograma.some((o) => o.includes('Arenado y pintura')),
    'cada actividad dice sus días (la etapa no, porque Acabados tiene una sola en el código)',
  )
  comprobar(!opciones.some((o) => /Plano|P-ACB-PRUEBA/.test(o)), `no ofrece el plano de Acabados (${opciones.length} opciones)`)
  comprobar(
    opciones.some((o) => o.startsWith('Tarea nueva')),
    'sigue la tarea nueva',
  )
  await pagina.screenshot({
    path: join(CAPTURAS, 'acabados-cronograma-sobre-que-1440.png'),
    fullPage: false,
  })

  await pagina.getByRole('option', { name: new RegExp(`Arenado ${sello}`) }).click()
  await pagina.fill('#rd-asunto', `Arenado ${sello}`)
  await pagina.fill('#rd-descripcion', 'Se arenó la carrocería del lado izquierdo.')
  await pagina.fill('#rd-plan-siguiente', 'Terminar el arenado y empezar el fondo.')
  const t1 = pagina.locator('fieldset[data-trabajo="1"]')
  await t1.locator('input[type="number"]').first().fill('40')
  await pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 1' }).click()
  const caja = pagina.locator('input[type="search"]:focus')
  await caja.waitFor({ timeout: 10000 })
  await caja.fill(persona)
  await pagina
    .getByRole('option', { name: new RegExp(persona) })
    .first()
    .click()
  await pagina
    .getByRole('spinbutton', {
      name: 'Personal del trabajo 1: horas de la persona 1',
    })
    .fill('8')
  await pagina.screenshot({
    path: join(CAPTURAS, 'acabados-cronograma-formulario-1440.png'),
    fullPage: true,
  })

  const boton = pagina.getByRole('button', { name: 'Subir reporte' })
  await boton.click()
  await boton.click({ timeout: 500 }).catch(() => {})
  await pagina
    .waitForURL(/\/reportes-diarios\/[0-9a-f-]{36}\?subido=1/, {
      timeout: 30000,
    })
    .catch(() => {})
  await pagina.waitForLoadState('networkidle')
  const idReporte = pagina.url().match(/reportes-diarios\/([0-9a-f-]{36})/)?.[1]
  comprobar(Boolean(idReporte), `al subir, abre el reporte (${pagina.url()})`)
  const alerta = limpio(
    await pagina
      .locator('[role="alert"]')
      .filter({ hasText: /\S/ })
      .first()
      .textContent({ timeout: 1000 })
      .catch(() => ''),
  )
  if (!idReporte && alerta) console.log(`  · la pantalla dice: ${alerta}`)
  const cuerpo = idReporte ? limpio(await pagina.locator('main').textContent()) : ''
  comprobar(cuerpo.includes(`Arenado ${sello} · Arenado y pintura`), 'el reporte muestra la actividad del cronograma con su etapa')
  await pagina.screenshot({
    path: join(CAPTURAS, 'acabados-cronograma-reporte-1440.png'),
    fullPage: true,
  })

  const enBase = JSON.parse(
    sql(`select json_build_object(
      'reportes', (select count(*) from public.reportes_diarios where asunto = 'Arenado ${sello}'),
      'avance', (select max(t.avance) from public.reporte_diario_trabajos t join public.codigo_actividades x on x.id = t.actividad_id where x.etapa_id = '${ids.arenado}'),
      'inicio_real', (select inicio_real from public.codigo_etapas where id = '${ids.arenado}'),
      'fin_real', (select fin_real from public.codigo_etapas where id = '${ids.arenado}'),
      'hoy', (now() at time zone 'America/Lima')::date,
      'del_plano', (select count(*) from public.reporte_diario_trabajos t join public.codigo_actividades x on x.id = t.actividad_id
                     join public.codigo_planos p on p.id = x.plano_id where p.numero = 'P-ACB-PRUEBA'))`),
  )
  comprobar(enBase.reportes === 1, `dos toques dieron un solo reporte (${enBase.reportes})`)
  comprobar(Number(enBase.avance) === 40, `el 40 % quedó en la actividad del cronograma (${enBase.avance})`)
  comprobar(
    enBase.inicio_real === enBase.hoy && enBase.fin_real === null,
    `la actividad empezó hoy y sigue abierta (${enBase.inicio_real}, ${enBase.fin_real})`,
  )
  comprobar(enBase.del_plano === 0, 'nada se reportó sobre el plano')
  comprobar(errores.length === 0, `sin errores en la consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ------------------------------------------------------------ 3. Acabados, en el teléfono
{
  const { pagina, contexto, errores } = await entrar(ACB, {
    width: 390,
    height: 844,
  })
  await abrirConCodigo(pagina, CODIGO)
  const opciones = await opcionesDe(pagina)
  const arenado = opciones.find((o) => o.includes(`Arenado ${sello}`)) ?? ''
  comprobar(/Tu cronograma · va en 40 %/.test(arenado), `en el teléfono la actividad dice cuánto lleva (${arenado})`)
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `nada se sale de costado en 390 (${sobra} px)`)
  await pagina.screenshot({
    path: join(CAPTURAS, 'acabados-cronograma-sobre-que-390.png'),
    fullPage: false,
  })
  await pagina.keyboard.press('Escape')
  await pagina.screenshot({
    path: join(CAPTURAS, 'acabados-cronograma-formulario-390.png'),
    fullPage: true,
  })
  // En un código donde todavía no armó su cronograma, la pantalla le dice dónde armarlo.
  await abrirConCodigo(pagina, 'FUL_CM_N3_10_26/43')
  const guia = pagina.locator('[data-sin-cronograma]')
  const enlace = guia.getByRole('link', { name: 'Planos y etapas' })
  comprobar(
    (await guia.count()) === 1 && (await enlace.getAttribute('href')) === `/planos?q=${encodeURIComponent('FUL_CM_N3_10_26/43')}`,
    `sin cronograma en el código, lo lleva a «Planos y etapas» (${limpio(await guia.textContent().catch(() => ''))})`,
  )
  await pagina.screenshot({ path: join(CAPTURAS, 'acabados-sin-cronograma-390.png'), fullPage: false })
  comprobar(errores.length === 0, `sin errores en la consola del teléfono (${errores.join(' | ')})`)
  await contexto.close()
}

// ------------------------------------------------------------ 3b. Gerencia ve el avance pesado por días
// Arenado va en 40 %, Pintado sin reportar: la etapa vale 40 × días de Arenado /
// (días de Arenado + días de Pintado), y cada actividad dice lo suyo.
{
  const [dArenado, dPintado] = sql(
    `select public.dias_habiles_entre(date '${plazo.a1}' - 1, date '${plazo.a2}') || ',' || public.dias_habiles_entre(date '${plazo.p1}' - 1, date '${plazo.p2}')`,
  )
    .split(',')
    .map(Number)
  // Como en la base: una actividad pesa al menos un día, aunque caiga en feriado (el 08 y el 09/12 lo son).
  const [pA, pP] = [Math.max(dArenado, 1), Math.max(dPintado, 1)]
  const esperado = Math.round((40 * pA) / (pA + pP))
  const { pagina, contexto, errores } = await entrar(GERENCIA)
  await pagina.goto(`${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo: CODIGO, vista: 'avance' })}`, { waitUntil: 'networkidle' })
  const fila = pagina.locator('li[data-etapa="Arenado y pintura"]')
  const vale = Number(await fila.getAttribute('data-vale'))
  const texto = limpio(await fila.textContent())
  comprobar(vale === esperado, `Gerencia ve Arenado y pintura en ${vale} % (a mano: 40 × ${pA} / ${pA + pP} = ${esperado})`)
  comprobar(
    texto.includes('por sus días de taller') && texto.includes(`Arenado ${sello} 40 %`) && texto.includes(`Pintado de acabado ${sello} 0 %`),
    `y dice cuánto lleva cada actividad (${texto.slice(0, 200)})`,
  )
  await pagina.screenshot({ path: join(CAPTURAS, 'acabados-cronograma-avance-gerencia-1440.png'), fullPage: false })
  comprobar(errores.length === 0, `sin errores en la consola de Gerencia (${errores.join(' | ')})`)
  await contexto.close()
}

// ------------------------------------------------------------ 4. Maestranza sigue por planos
{
  const codigoMtz = sql(`select p.codigo_interno from public.codigo_planos p join public.areas a on a.id = p.area_id and a.codigo = 'MTZ'
    where p.anulado_en is null order by p.codigo_interno limit 1`)
  const { pagina, contexto } = await entrar(MTZ)
  await abrirConCodigo(pagina, codigoMtz)
  const opciones = await opcionesDe(pagina)
  comprobar(
    opciones.some((o) => o.includes('Plano de Diseño')),
    `Maestranza ve planos en ${codigoMtz}`,
  )
  comprobar(!opciones.some((o) => o.includes('Tu cronograma')), 'Maestranza no ve actividades de cronograma')
  await contexto.close()
}

await navegador.close()
console.log(fallas.length ? `\n✘ ${fallas.length} falla(s)` : '\n✔ Todo pasa')
process.exit(fallas.length ? 1 : 0)
