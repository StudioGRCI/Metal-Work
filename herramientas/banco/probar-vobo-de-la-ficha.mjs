/**
 * El V°B° de los pasos de verificación de la ficha y quién observó el reporte
 * (migración 20261129100000), con la cuenta de cada puesto, en 1440 y 390:
 *
 *   1. sup.prd ve en Planos y etapas la bandeja «Esperan tu V°B°» con el código
 *      y sus pasos, y «Verificación (N por marcar)» en la tarjeta del código (y
 *      no en la de un código sin pasos), y la pestaña «Verificación» en el
 *      seguimiento; sus casillas de Producción se tocan, y de las de Maestranza
 *      lee si faltan. Un toque pone el V°B° en la base, con su cuenta como
 *      autor, y la casilla lo nombra por su puesto.
 *   2. sup.mtz ve en «Te toca» los pasos que esperan su V°B° y marca la
 *      columna de Maestranza del mismo paso; el visto de Producción lo lee bajo
 *      el paso. En un código sin pasos, la pestaña lo dice sin contradecirse.
 *   3. sup.acb no tiene la pestaña ni el botón, y por su dirección le sale
 *      «Etapas».
 *   4. Gerencia ve los dos V°B° en Códigos internos › Ficha, sin casillas que
 *      tocar.
 *   5. Un trabajo sin orden que observó Gerencia: la ventana «Corregir» de
 *      Producción dice «Gerencia pidió:», no «Administración pidió:».
 *   6. En ninguna, errores en la consola ni desborde de costado.
 *
 * Siembra el trabajo sin orden QA-VB1 (placa) y lo reusa al volver a correrlo.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE, BANCO_CHROMIUM,
 * CAPTURAS (carpeta donde guardar las capturas).
 */
import { existsSync, mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/capturas-vobo'
const NAVEGADOR =
  process.env.BANCO_CHROMIUM ??
  ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium'].find((r) => existsSync(r))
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
const uno = async (sql, valores = []) => (await base.query(sql, valores)).rows[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

const cuenta = async (puesto) =>
  (await uno('select id from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`]))?.id

// --------------------------------------------------------------- preparación
const ficha = await uno(`
  select u.codigo_interno as codigo, o.id as orden, v.id as paso, v.numero
    from public.ot_verificaciones v
    join public.ordenes_trabajo o on o.id = v.orden_id
    join public.unidades u on u.id = o.unidad_id
   where o.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA') and o.cotizacion_pdf_id is not null
     and not v.avance_1 and not v.avance_2
   order by o.numero, v.numero
   limit 1`)
if (!ficha) {
  console.error('El banco no tiene una OT abierta con pasos sin V°B°: corre preparar.sh.')
  process.exit(1)
}
console.log(`→ código ${ficha.codigo}, paso ${ficha.numero}`)

// Un código con OT abierta y sin pasos, para el vacío y para ver que no lleva botón.
const sinPasos = (await uno(`
  select u.codigo_interno as codigo
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
   where o.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA') and o.cotizacion_pdf_id is not null
     and not exists (select 1 from public.ot_verificaciones v where v.orden_id = o.id)
   limit 1`))?.codigo
const supPrd = await cuenta('sup.prd')
const gerencia = await cuenta('gerencia')

// El trabajo sin orden que Gerencia observó, como en la pantalla: con el RLS de cada puesto.
let flota = (await uno(`select id from public.flota_unidades where placa = 'QA-VB1'`))?.id
if (!flota) {
  await base.query('begin')
  await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [supPrd])
  await base.query('set local role authenticated')
  flota = (await base.query(`
    insert into public.flota_unidades (placa, cliente, trajo, trabajo, sede_id, registrado_por)
    values ('QA-VB1', 'QA TRANSPORTES VOBO', 'Su conductor', 'Cambio de bisagras de la compuerta',
            (select sede_id from public.usuarios where id = $1), $1)
    returning id`, [supPrd])).rows[0].id
  await base.query(`
    insert into public.flota_avances (flota_id, area_id, fecha, descripcion, avance_porcentaje, registrado_por)
    values ($1, (select id from public.areas where codigo = 'PRD'), (now() at time zone 'America/Lima')::date - 1,
            'Se soldaron las bisagras nuevas.', 80, $2)`, [flota, supPrd])
  await base.query('reset role')
  await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [gerencia])
  await base.query('set local role authenticated')
  const r = await base.query(`
    update public.flota_avances set revision = 'OBSERVADO', observacion = 'Falta la foto de la compuerta montada.'
     where flota_id = $1`, [flota])
  await base.query('reset role')
  if (r.rowCount !== 1) {
    await base.query('rollback')
    console.error(`Gerencia no pudo observar el trabajo sin orden (${r.rowCount} filas).`)
    process.exit(1)
  }
  await base.query('commit')
}

// ------------------------------------------------------------------ navegador
const VISTAS = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } }
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(puesto, ancho) {
  const viewport = VISTAS[ancho]
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({
    viewport, isMobile: movil, hasTouch: movil, timezoneId: 'America/Lima', deviceScaleFactor: 2,
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(`pageerror ${e.message.slice(0, 300)}`))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  return { pagina, contexto, errores }
}

async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle', timeout: 120000 })
  await pagina.waitForSelector('main h1', { timeout: 60000 })
}

// Ni la página ni la tabla de pasos se salen de costado (a 390 la tabla se salía de su tarjeta).
const sinDesborde = (pagina) =>
  pagina.evaluate(() => {
    const tabla = document.querySelector('main table')
    const caja = tabla?.parentElement
    return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!caja || caja.scrollWidth <= caja.clientWidth + 1)
  })
const rutaVerificacion = `/seguimiento/codigo?${new URLSearchParams({ codigo: ficha.codigo, vista: 'verificacion' })}`
const casilla = (pagina, area) =>
  pagina.getByRole('button', { name: `Visto bueno de Supervisión de ${area}, paso ${ficha.numero}`, exact: true })
/** La fila del paso, tal como se lee: lo que está escondido a ese ancho no cuenta. */
const filaDelPaso = async (pagina) =>
  ((await pagina.locator('main tr', { has: pagina.getByRole('cell', { name: String(ficha.numero), exact: true }) }).first().innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ')
/** Lo que dice de este código la bandeja «Esperan tu V°B°» de Planos y etapas, y adónde lleva su botón. */
const enLaBandeja = async (pagina, codigo) => {
  const fila = pagina.locator(`[data-por-verificar] [data-codigo-por-verificar="${codigo}"]`)
  if ((await fila.count()) !== 1) return null
  return { texto: (await fila.innerText()).replace(/\s+/g, ' '), va: await fila.getByRole('link', { name: /Marcar los pasos/ }).getAttribute('href') }
}

// 1. Producción
for (const ancho of [1440, 390]) {
  const { pagina, contexto, errores } = await entrar('sup.prd', ancho)
  const faltanPrd = Number((await uno(
    `select count(*) filter (where not avance_1) as n from public.ot_verificaciones where orden_id = $1`, [ficha.orden])).n)
  await ir(pagina, '/planos')
  const arriba = await enLaBandeja(pagina, ficha.codigo)
  comprobar(arriba?.texto.includes(`${faltanPrd} ${faltanPrd === 1 ? 'paso' : 'pasos'} por marcar`) && arriba.va === `${rutaVerificacion}#seccion-elegida`,
    `${ancho} · «Esperan tu V°B°» lo dice arriba y lleva a sus pasos (${JSON.stringify(arriba)})`)
  const antesDeLaLista = await pagina.evaluate(() => {
    const y = (s) => document.querySelector(s)?.getBoundingClientRect().top ?? NaN
    return y('[data-por-verificar]') < y('main [data-codigo]')
  })
  comprobar(antesDeLaLista, `${ancho} · la bandeja va antes de la lista de códigos`)
  await ir(pagina, `/planos?q=${encodeURIComponent(ficha.codigo)}`)
  comprobar((await pagina.locator('[data-por-verificar]').count()) === 0, `${ancho} · con búsqueda no sale la bandeja`)
  const boton = pagina.locator(`[data-codigo="${ficha.codigo}"]`).getByRole('link', { name: `Verificación (${faltanPrd} por marcar)` })
  comprobar((await boton.count()) === 1, `${ancho} · sup.prd ve «Verificación (${faltanPrd} por marcar)» en la tarjeta del código`)
  if (sinPasos) {
    await ir(pagina, `/planos?q=${encodeURIComponent(sinPasos)}`)
    const otro = pagina.locator(`[data-codigo="${sinPasos}"]`)
    comprobar((await otro.count()) === 0 || (await otro.getByRole('link', { name: /^Verificación/ }).count()) === 0,
      `${ancho} · el código sin pasos (${sinPasos}) no lleva el botón`)
  }
  await ir(pagina, rutaVerificacion)
  comprobar((await pagina.getByRole('link', { name: 'Verificación' }).count()) >= 1, `${ancho} · la pestaña «Verificación» está en el seguimiento del código`)
  comprobar(await casilla(pagina, 'Producción').isEnabled(), `${ancho} · su casilla de Producción se puede tocar`)
  comprobar((await casilla(pagina, 'Maestranza').count()) === 0 && /falta/i.test(await filaDelPaso(pagina)), `${ancho} · la de Maestranza no sale: se lee que falta («${await filaDelPaso(pagina)}»)`)
  comprobar(await sinDesborde(pagina), `${ancho} · nada se sale de costado`)
  await pagina.screenshot({ path: `${CAPTURAS}/verificacion-produccion-${ancho}-antes.png`, fullPage: true })
  if (ancho === 1440) {
    await casilla(pagina, 'Producción').click()
    await pagina.waitForFunction(
      (nombre) => document.querySelector(`button[aria-label="${nombre}"]`)?.getAttribute('aria-pressed') === 'true',
      `Visto bueno de Supervisión de Producción, paso ${ficha.numero}`,
      { timeout: 30000 },
    ).catch(() => {})
    const fila = await uno('select avance_1, avance_1_por from public.ot_verificaciones where id = $1', [ficha.paso])
    comprobar(fila.avance_1 === true && fila.avance_1_por === supPrd, '1440 · el toque pone el V°B° en la base, con sup.prd como autor')
    comprobar((await pagina.getByText('Supervisor de producción ·').count()) >= 1, '1440 · la casilla lo nombra por su puesto')
    await pagina.screenshot({ path: `${CAPTURAS}/verificacion-produccion-1440-marcado.png`, fullPage: true })
  }
  comprobar(errores.length === 0, `${ancho} · sup.prd sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// 2. Maestranza
{
  const { pagina, contexto, errores } = await entrar('sup.mtz', 390)
  // Lo que la base le cuenta a sup.mtz, con su sesión (la misma regla que «Te toca»).
  await base.query('begin')
  await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [await cuenta('sup.mtz')])
  await base.query('set local role authenticated')
  const faltanMtz = Number((await uno('select coalesce(sum(por_marcar), 0) as n from public.verificacion_por_marcar()')).n)
  await base.query('rollback')
  await ir(pagina, '/')
  const teToca = faltanMtz === 1 ? '1 paso de verificación espera tu V°B°' : `${faltanMtz} pasos de verificación esperan tu V°B°`
  comprobar((await pagina.getByText(teToca).count()) >= 1, `390 · «Te toca» de sup.mtz dice «${teToca}»`)
  await pagina.screenshot({ path: `${CAPTURAS}/te-toca-maestranza-390.png`, fullPage: true })
  if (sinPasos) {
    await ir(pagina, `/seguimiento/codigo?${new URLSearchParams({ codigo: sinPasos, vista: 'verificacion' })}`)
    comprobar((await pagina.getByText('Todavía no hay pasos de verificación').count()) === 1
      && (await pagina.getByText('Marca tu V°B°').count()) === 0, '390 · el código sin pasos lo dice una vez, sin pedir que marque')
  }
  // Con dos códigos por marcar, «Te toca» lleva a Planos y etapas, y los dos
  // están en «Por hacer» con su botón (aunque el trabajo del área ya terminó).
  if (sinPasos) {
    const otraOt = (await uno(`
      select o.id from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
       where u.codigo_interno = $1 and o.cotizacion_pdf_id is not null and o.estado <> 'ANULADA'
       order by o.fecha_registro desc, o.numero desc limit 1`, [sinPasos])).id
    const comoAdministracion = async (sql, valores) => {
      await base.query('begin')
      await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [await cuenta('administracion')])
      await base.query('set local role authenticated')
      const r = await base.query(sql, valores)
      await base.query('commit')
      return r.rowCount
    }
    await comoAdministracion(`insert into public.ot_verificaciones (orden_id, numero, descripcion) values ($1, 1, 'QA PASO DE OTRO CÓDIGO')`, [otraOt])
    try {
      await ir(pagina, '/')
      await pagina.getByRole('link', { name: /pasos de verificación esperan tu V°B°/ }).first().click()
      await pagina.waitForURL((u) => u.pathname === '/planos', { timeout: 30000 })
      await pagina.waitForSelector('main h1')
      for (const codigo of [ficha.codigo, sinPasos]) {
        comprobar(Boolean(await enLaBandeja(pagina, codigo)), `390 · ${codigo} está en «Esperan tu V°B°»`)
        const enLista = pagina.locator(`[data-codigo="${codigo}"]`).getByRole('link', { name: /^Verificación \(\d+ por marcar\)$/ })
        comprobar((await enLista.count()) === 1, `390 · con dos códigos, «Te toca» lleva a Planos y ${codigo} está en «Por hacer» con su botón`)
      }
      await pagina.screenshot({ path: `${CAPTURAS}/planos-dos-codigos-maestranza-390.png`, fullPage: true })
    } finally {
      const quitados = await comoAdministracion(`delete from public.ot_verificaciones where orden_id = $1 and descripcion = 'QA PASO DE OTRO CÓDIGO'`, [otraOt])
      if (quitados !== 1) console.error(`No se quitó el paso de prueba de ${sinPasos} (${quitados}).`)
    }
  }

  await ir(pagina, rutaVerificacion)
  comprobar((await casilla(pagina, 'Producción').count()) === 0 && (await filaDelPaso(pagina)).includes('Producción: Supervisor de producción ·'),
    `390 · sup.mtz lee el visto de Producción bajo el paso, sin su casilla («${await filaDelPaso(pagina)}»)`)
  await casilla(pagina, 'Maestranza').click()
  await pagina.waitForFunction(
    (nombre) => document.querySelector(`button[aria-label="${nombre}"]`)?.getAttribute('aria-pressed') === 'true',
    `Visto bueno de Supervisión de Maestranza, paso ${ficha.numero}`,
    { timeout: 30000 },
  ).catch(() => {})
  const fila = await uno('select avance_2, avance_2_por from public.ot_verificaciones where id = $1', [ficha.paso])
  comprobar(fila.avance_2 === true && fila.avance_2_por === (await cuenta('sup.mtz')), '390 · sup.mtz pone su V°B° en la base')
  comprobar(await sinDesborde(pagina), '390 · sup.mtz, nada se sale de costado')
  await pagina.screenshot({ path: `${CAPTURAS}/verificacion-maestranza-390-marcado.png`, fullPage: true })
  comprobar(errores.length === 0, `390 · sup.mtz sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// 3. Acabados
{
  const { pagina, contexto, errores } = await entrar('sup.acb', 1440)
  await ir(pagina, rutaVerificacion)
  comprobar((await pagina.getByRole('link', { name: 'Verificación' }).count()) === 0, '1440 · sup.acb no tiene la pestaña «Verificación»')
  comprobar((await pagina.getByRole('button', { name: /Visto bueno de Supervisión/ }).count()) === 0, '1440 · sup.acb no ve casillas por la dirección')
  await ir(pagina, '/planos')
  comprobar((await pagina.getByRole('link', { name: 'Verificación', exact: true }).count()) === 0, '1440 · sup.acb no tiene «Verificación» en Planos y etapas')
  comprobar(errores.length === 0, `1440 · sup.acb sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// 4. Gerencia, en la ficha del código interno
{
  const { pagina, contexto, errores } = await entrar('gerencia', 1440)
  await ir(pagina, `/codigos-internos/detalle?${new URLSearchParams({ codigo: ficha.codigo, vista: 'ficha' })}`)
  const loQueLee = await filaDelPaso(pagina)
  comprobar(loQueLee.includes('Supervisor de producción ·') && loQueLee.includes('Supervisor de maestranza ·'),
    `1440 · Gerencia ve los dos V°B° del paso ${ficha.numero} por su puesto`)
  comprobar((await pagina.getByRole('button', { name: /Visto bueno de Supervisión/ }).count()) === 0, '1440 · a Gerencia no le sale ninguna casilla')
  await pagina.getByText('Verificación y funcionamiento').first().scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: `${CAPTURAS}/verificacion-gerencia-1440.png`, fullPage: true })
  comprobar(errores.length === 0, `1440 · Gerencia sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// 5. La observación de Gerencia en un trabajo sin orden
for (const ancho of [390, 1440]) {
  const { pagina, contexto, errores } = await entrar('sup.prd', ancho)
  await ir(pagina, `/avance/trabajos/${flota}`)
  comprobar((await pagina.getByText('Gerencia pidió corregir:').count()) >= 1, `${ancho} · la línea del reporte dice «Gerencia pidió corregir:»`)
  await pagina.getByRole('button', { name: 'Corregir' }).first().click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor({ timeout: 15000 })
  comprobar((await ventana.getByText('Gerencia pidió:').count()) === 1, `${ancho} · la ventana «Corregir» dice «Gerencia pidió:»`)
  comprobar((await ventana.getByText('Administración pidió').count()) === 0, `${ancho} · y no «Administración pidió»`)
  await pagina.screenshot({ path: `${CAPTURAS}/corregir-observado-por-gerencia-${ancho}.png` })
  comprobar(errores.length === 0, `${ancho} · sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
