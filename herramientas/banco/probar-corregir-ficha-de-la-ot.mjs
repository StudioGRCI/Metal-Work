/**
 * La ficha de la OT emitida en el sistema se corrige mientras el taller no
 * empiece (plan de las OT en el sistema, entrega 1, parte 2), con clic real y
 * la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Administración ve en el Resumen de la OT «Versión 1» y «Corregir la
 *      ficha»; la pantalla de corrección cabe en el teléfono (390).
 *   2. Sin cambiar nada, «Guardar» no sale y lo dice. Sin motivo, el navegador
 *      lo pide. Con un cambio y su motivo, tres toques seguidos guardan una
 *      sola versión 2: la ficha cambia, la de antes queda en la historia, el
 *      PDF nuevo dice «Versión 2» y su motivo, el de la versión 1 sigue en los
 *      archivos y no queda ningún PDF suelto. Lleva a la OT con el aviso.
 *   3. Gerencia, Diseño y Producción reciben el aviso; quien corrige, no.
 *   4. Diseño ve «Versión 2» y su motivo en la OT, sin «Corregir la ficha».
 *      Ventas no entra a la corrección.
 *
 *      Los archivos de la OT nombran el PDF de cada versión y no los ofrecen
 *      para quitar.
 *
 *   5. Cambiar de plantilla pregunta antes; la tarjeta lista la historia de
 *      versiones y la corrección queda en el Historial; los accesorios de la OT
 *      emitida no se agregan ni se quitan por la ficha de taller.
 *
 * La demostración no trae ninguna OT emitida en el sistema: si no hay una sin
 * corregir y sin avance, la siembra con `sembrar-ot-en-el-sistema.sql`.
 * Deja la versión 2 guardada (la historia de una OT no se borra): para
 * repetirla, rehacer el banco con preparar.sh, o pasar OT=<número> de otra.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_ARCHIVOS (/tmp/banco-archivos).
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { aplicarSiembra } from './aplicar-siembra.mjs'
import { esperarReactAlNavegar } from './con-react.mjs'
import { abrir } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ARCHIVOS = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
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

/** Corre `sql` con la sesión de la cuenta y el RLS puesto, y deshace. */
async function comoCuenta(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from public.usuarios where correo = $1', [correo])
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [
      id,
      JSON.stringify({ sub: id, role: 'authenticated' }),
    ])
    await base.query('set local role authenticated')
    return await consulta(sql, valores)
  } finally {
    await base.query('rollback')
  }
}

const ADMINISTRACION = 'administracion.local@metalwork.test'
const DISENO = 'diseno.local@metalwork.test'
const VENTAS = 'ventas.local@metalwork.test'

// Una OT emitida en el sistema, sin corregir y sin avance (lo dice la base con la cuenta del puesto).
async function unaSinCorregir() {
  const candidatas = await consulta(
    `select o.id, o.numero from public.ot_emitidas_en_sistema e join public.ordenes_trabajo o on o.id = e.orden_id
      where ($1::text = '' or o.numero = $1)
        and not exists (select 1 from public.ot_ficha_correcciones c where c.orden_id = o.id)
      order by e.emitida_en desc, o.numero desc`,
    [process.env.OT ?? ''],
  )
  for (const c of candidatas) {
    const [{ motivo }] = await comoCuenta(ADMINISTRACION, 'select public.la_ot_avanzo($1) as motivo', [c.id])
    if (!motivo) return c
  }
  return null
}
let ot = await unaSinCorregir()
const [{ sembradas }] = await consulta(`select exists (select 1 from public.unidades where codigo_interno = 'BANCO_SISTEMA_26/72') as sembradas`)
if (!ot && !process.env.OT && !sembradas) {
  aplicarSiembra('sembrar-ot-en-el-sistema.sql')
  ot = await unaSinCorregir()
}
if (!ot) throw new Error('El banco no tiene una OT emitida en el sistema sin corregir y sin avance: rehazlo con preparar.sh, o pasa OT=<número> de otra.')
console.log(`OT ${ot.numero}`)
const [{ ahora: inicio }] = await consulta('select clock_timestamp()::text as ahora')
const pdfsAntes = await consulta(`select ruta_storage from public.ot_adjuntos where orden_id = $1 and tipo = 'ORDEN'`, [ot.id])

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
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

const seSaleDeCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const correcciones = async () => consulta('select version, motivo, ficha_anterior, adjunto_id from public.ot_ficha_correcciones where orden_id = $1', [ot.id])

try {
  // 1. En el teléfono: la OT ofrece corregir y la pantalla cabe.
  {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, CELULAR)
    await abrir(pagina, `${BASE}/ordenes/${ot.id}?vista=resumen`)
    const tarjeta = pagina.locator('#ficha-tecnica')
    await tarjeta.locator('> summary').click()
    comprobar((await tarjeta.locator('[data-version-de-la-ficha="1"]').count()) === 1, '[390] la OT dice «Versión 1, la que se emitió.»')
    const boton = tarjeta.locator('a[data-corregir-ficha]')
    comprobar((await boton.count()) === 1, '[390] y ofrece «Corregir la ficha»')
    await tarjeta.screenshot({ path: join(CAPTURAS, 'ficha-con-corregir-390.png') })
    await boton.click()
    await pagina.waitForURL(/\/corregir-ficha$/, { timeout: 30000 })
    await pagina.locator('[data-version-que-sigue]').waitFor({ timeout: 30000 })
    comprobar((await pagina.locator('[data-version-que-sigue]').getAttribute('data-version-que-sigue')) === '2', '[390] la corrección va a ser la versión 2')
    comprobar((await seSaleDeCostado(pagina)) <= 0, `[390] nada se sale de costado (${await seSaleDeCostado(pagina)} px)`)
    await pagina.screenshot({ path: join(CAPTURAS, 'corregir-ficha-390.png'), fullPage: false })
    comprobar(errores.length === 0, `[390] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // 2. En el monitor: corrige y guarda.
  const { pagina, contexto, errores } = await entrar(ADMINISTRACION, MONITOR)
  await abrir(pagina, `${BASE}/ordenes/${ot.id}/corregir-ficha`)
  await pagina.locator('[data-version-que-sigue]').waitFor({ timeout: 30000 })
  const lineas = await pagina.locator('[data-linea-de-ficha]').count()
  const [{ n: enLaBase }] = await consulta('select count(*)::int as n from public.ot_ficha_tecnica where orden_id = $1', [ot.id])
  comprobar(lineas === enLaBase && lineas > 0, `la ficha sale como está en la OT (${lineas} líneas)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'corregir-ficha-1440.png'), fullPage: false })

  // Sin motivo, el navegador lo pide.
  await pagina.locator('[data-guardar-version]').click()
  comprobar(await pagina.evaluate(() => document.activeElement?.id === 'corregir-motivo'), 'sin motivo, el cursor va al motivo')
  // Con motivo y sin cambios, no sale y lo dice.
  await pagina.locator('#corregir-motivo').fill('Prueba del banco: el cliente pidió otra cosa')
  await pagina.locator('[data-guardar-version]').click()
  await pagina.getByRole('alert').filter({ hasText: 'No cambiaste nada' }).waitFor({ timeout: 5000 }).catch(() => {})
  comprobar((await pagina.getByRole('alert').filter({ hasText: 'No cambiaste nada' }).count()) === 1, 'sin cambios no sale y lo dice')
  comprobar((await correcciones()).length === 0, 'y no entró ninguna corrección')

  // Rehacer desde otra plantilla pregunta antes: la ficha que se abre ya es la de la OT.
  const otra = await pagina.locator('#crear-plantilla option').evaluateAll((os, actual) => os.map((o) => o.value).find((v) => v && v !== actual) ?? null, await pagina.locator('#crear-plantilla').inputValue())
  if (otra) {
    await pagina.locator('#crear-plantilla').selectOption(otra)
    comprobar((await pagina.locator('[data-cambiar-plantilla]').count()) === 1, 'cambiar de plantilla pregunta antes de reemplazar la ficha de la OT')
    await pagina.getByRole('button', { name: 'Dejar lo que tengo' }).click()
    comprobar((await pagina.locator('[data-linea-de-ficha]').count()) === lineas, 'y «Dejar lo que tengo» no toca la ficha')
  }

  // Cambia la primera línea y guarda con tres toques en el mismo instante.
  const primera = pagina.locator('details[data-seccion-de-ficha]').first()
  await primera.locator('summary').click()
  const detalle = primera.locator('textarea').first()
  const original = await detalle.inputValue()
  await detalle.fill(`${original} · CORREGIDA EN EL BANCO`)
  await pagina.evaluate(() => {
    const b = document.querySelector('[data-guardar-version]')
    b.click()
    b.click()
    b.click()
  })
  await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?corregida=2/, { timeout: 60000 })
  await pagina.locator('[data-ficha-corregida]').waitFor({ timeout: 30000 })
  comprobar(true, `lleva a la OT y dice «${(await pagina.locator('[data-ficha-corregida]').textContent())?.trim()}»`)
  comprobar(await pagina.evaluate(() => Boolean(document.activeElement?.closest('[role="status"], [tabindex="-1"]')) || document.activeElement?.tagName === 'P'), 'el cursor queda en el aviso')
  const tarjeta = pagina.locator('#ficha-tecnica')
  comprobar(await tarjeta.evaluate((d) => d.open), 'la ficha sale abierta')
  comprobar((await tarjeta.locator('[data-version-de-la-ficha="2"]').count()) === 1, 'y dice «Versión 2» con su motivo')
  comprobar((await tarjeta.innerText()).includes('CORREGIDA EN EL BANCO'), 'con la línea corregida')
  await pagina.screenshot({ path: join(CAPTURAS, 'ficha-corregida-1440.png'), fullPage: false })
  // La historia: todas las versiones en la tarjeta, y el evento en la bitácora de la OT.
  const historia = tarjeta.locator('[data-historia-de-la-ficha]')
  comprobar((await historia.locator('[data-version]').count()) === 2, 'la tarjeta lista la historia: versión 2 y versión 1')
  const [{ n: enBitacora }] = await consulta(
    `select count(*)::int as n from public.ot_bitacora where orden_id = $1 and descripcion like 'Ficha corregida a la versión 2. Motivo: Prueba del banco%'`,
    [ot.id],
  )
  comprobar(enBitacora === 1, 'y la corrección queda en el Historial de la OT')
  // Los PDF de cada versión se nombran con ella y no se ofrecen para quitar.
  comprobar(
    (await pagina.locator('[data-version-del-pdf="1"]').count()) === 1 && (await pagina.locator('[data-version-del-pdf="2"]').count()) === 1,
    'los archivos dicen «versión 1» y «versión 2»',
  )
  const tachos = await pagina.locator('li:has([data-version-del-pdf]) button[aria-label^="Quitar"]').count()
  comprobar(tachos === 0, `sin tacho en los PDF de las versiones (${tachos})`)
  comprobar((await pagina.locator('[data-versiones-se-quedan]').count()) === 1, 'y dice que quedan como historia, sin «Quita el anterior»')

  const hechas = await correcciones()
  comprobar(hechas.length === 1 && hechas[0].version === 2, `tres toques, una versión 2 (${hechas.length})`)
  comprobar(JSON.stringify(hechas[0]?.ficha_anterior ?? []).includes(original.slice(0, 20)), 'la historia guarda la línea de antes')
  const pdfs = await consulta(
    `select a.id, a.ruta_storage, a.nombre_archivo, exists (select 1 from storage.objects s where s.bucket_id = 'adjuntos-ot' and s.name = a.ruta_storage) as en_storage
       from public.ot_adjuntos a where a.orden_id = $1 and a.tipo = 'ORDEN' order by a.creado_en`,
    [ot.id],
  )
  const nuevo = pdfs.find((p) => p.id === hechas[0]?.adjunto_id)
  comprobar(pdfs.length === pdfsAntes.length + 1 && nuevo?.en_storage, `el PDF de la versión 2 quedó anotado y en Storage (${nuevo?.nombre_archivo})`)
  comprobar(pdfsAntes.every((p) => pdfs.some((q) => q.ruta_storage === p.ruta_storage)), 'el de la versión 1 sigue en los archivos')
  comprobar(pdfs.at(-1)?.id === nuevo?.id, 'y el nuevo es el último, el que vale')
  if (nuevo) {
    const texto = execFileSync('pdftotext', ['-layout', join(ARCHIVOS, 'adjuntos-ot', nuevo.ruta_storage), '-']).toString()
    comprobar(/Versi[oó]n 2/.test(texto) && texto.includes('Prueba del banco: el cliente pidió otra cosa'), 'el PDF dice «Versión 2» y su motivo')
    comprobar(texto.includes('CORREGIDA EN EL BANCO') && !/(^|\s)(S\/|US\$)\s?\d/m.test(texto), 'con la ficha corregida y sin precios')
  }
  const sueltos = await consulta(
    `select s.name from storage.objects s where s.bucket_id = 'adjuntos-ot' and s.name like $1 and not exists (select 1 from public.ot_adjuntos a where a.ruta_storage = s.name)`,
    [`ot/${ot.id}/%`],
  )
  comprobar(sueltos.length === 0, `ningún PDF suelto en su carpeta (${sueltos.length})`)
  // Los accesorios de la OT emitida no se arman por la ficha de taller: ni en la pantalla ni en la base.
  const [{ codigo: codigoDeLaOt }] = await consulta('select u.codigo_interno as codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = $1', [ot.id])
  await abrir(pagina, `${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo: codigoDeLaOt, vista: 'ficha' })}`)
  const tarjetaAccesorios = pagina.getByRole('heading', { name: 'Accesorios', exact: true }).locator('xpath=ancestor::div[3]')
  const accesoriosEnLaBase = await consulta('select descripcion from public.ot_accesorios where orden_id = $1', [ot.id])
  comprobar((await pagina.getByRole('heading', { name: 'Accesorios', exact: true }).count()) === 1, 'la ficha de taller del código muestra sus accesorios')
  comprobar((await tarjetaAccesorios.getByRole('button', { name: 'Agregar', exact: true }).count()) === 0, 'sin «Agregar» en los accesorios de la OT emitida')
  let quitables = 0
  for (const a of accesoriosEnLaBase) quitables += await pagina.getByRole('button', { name: `Quitar ${a.descripcion}`, exact: true }).count()
  comprobar(quitables === 0, `y sin «Quitar» en ninguno (${quitables} de ${accesoriosEnLaBase.length})`)
  const rechazo = await comoCuenta(
    ADMINISTRACION,
    `insert into public.ot_accesorios (orden_id, orden, cantidad, unidad, descripcion) values ($1, 99, 1, 'unid', 'Por fuera de la ficha') returning id`,
    [ot.id],
  ).then(() => null, (e) => e.message)
  comprobar(/se cambian en la OT, con «Corregir la ficha»/.test(rechazo ?? ''), `la base tampoco lo acepta con la cuenta de Administración (${rechazo ?? 'entró'})`)
  comprobar(errores.length === 0, `[1440] sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()

  // 3. Los avisos.
  const avisos = await consulta(
    `select distinct r.codigo from public.notificaciones n join public.usuarios u on u.id = n.usuario_id join public.roles r on r.id = u.rol_id
      where n.origen_id = $1 and n.titulo like 'Ficha corregida%' and n.creado_en >= $2::timestamptz`,
    [ot.id, inicio],
  )
  const codigos = avisos.map((a) => a.codigo)
  comprobar(['GERENTE', 'DISENO'].every((c) => codigos.includes(c)), `Gerencia y Diseño reciben el aviso (${codigos.join(', ')})`)
  comprobar(!codigos.includes('ADMINISTRACION'), 'quien corrige no se avisa a sí misma')

  // 4. Diseño ve la versión y no corrige; Ventas no entra.
  {
    const d = await entrar(DISENO, CELULAR)
    // Llega por el aviso de la campana: la ficha abierta y a la vista, sin el
    // verde que es para quien corrigió.
    const [aviso] = await consulta(
      `select n.ruta from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
        where n.origen_id = $1 and n.titulo like 'Ficha corregida%' and n.creado_en >= $2::timestamptz and u.correo = $3 limit 1`,
      [ot.id, inicio, DISENO],
    )
    comprobar(aviso?.ruta === `/ordenes/${ot.id}?version=2#ficha-tecnica`, `[Diseño] el aviso lleva a la ficha (${aviso?.ruta})`)
    // Por la campana y desde otra pantalla, como llega de verdad: la ida de
    // Next sola abría la ficha pero dejaba la página arriba de la OT.
    await abrir(d.pagina, `${BASE}/`)
    await d.pagina.locator('button[aria-label^="Avisos"]').first().click()
    await d.pagina.locator('#panel-avisos li button', { hasText: `Ficha corregida: OT ${ot.numero}` }).first().click()
    await d.pagina.waitForURL(/version=2/, { timeout: 30000 })
    const t = d.pagina.locator('#ficha-tecnica')
    await t.waitFor({ timeout: 30000 })
    await d.pagina.waitForTimeout(1500)
    comprobar(await t.evaluate((e) => e.open === true), '[Diseño 390] por la campana desde el Dashboard, la ficha sale abierta')
    const arriba = await t.evaluate((e) => e.getBoundingClientRect().top)
    comprobar(arriba >= 0 && arriba < 500, `[Diseño 390] y a la vista (a ${Math.round(arriba)} px del borde)`)
    // Y con la carga completa de esa dirección (el aviso del celular, recargar).
    for (let n = 1; n <= 3; n++) {
      await abrir(d.pagina, `${BASE}${aviso?.ruta ?? `/ordenes/${ot.id}`}`)
      await d.pagina.waitForTimeout(800)
      const y = await t.evaluate((e) => e.getBoundingClientRect().top)
      comprobar(y >= 0 && y < 500, `[Diseño 390] carga completa ${n}: la ficha a la vista (a ${Math.round(y)} px)`)
    }
    comprobar((await d.pagina.locator('[data-ficha-corregida]').count()) === 0, '[Diseño] sin el aviso verde de quien corrigió')
    await abrir(d.pagina, `${BASE}/ordenes/${ot.id}?corregida=2`)
    comprobar((await d.pagina.locator('[data-ficha-corregida]').count()) === 0, '[Diseño] tampoco con la dirección de quien corrigió')
    comprobar((await t.locator('[data-version-de-la-ficha="2"]').count()) === 1, '[Diseño 390] ve «Versión 2» y su motivo')
    comprobar((await t.locator('a[data-corregir-ficha]').count()) === 0, '[Diseño] sin «Corregir la ficha»')
    comprobar((await seSaleDeCostado(d.pagina)) <= 0, '[Diseño 390] nada se sale de costado')
    await t.screenshot({ path: join(CAPTURAS, 'ficha-version-2-390.png') })
    await abrir(d.pagina, `${BASE}/ordenes/${ot.id}/corregir-ficha`)
    comprobar(!(await d.pagina.locator('[data-corregir-ficha-form]').count()), `[Diseño] no entra a la corrección (${new URL(d.pagina.url()).pathname})`)
    comprobar(d.errores.length === 0, `[Diseño] sin errores de consola (${d.errores.join(' | ')})`)
    await d.contexto.close()
  }
  const v = await entrar(VENTAS, MONITOR)
  await abrir(v.pagina, `${BASE}/ordenes/${ot.id}/corregir-ficha`)
  comprobar(!(await v.pagina.locator('[data-corregir-ficha-form]').count()), `[Ventas] no entra a la corrección (${new URL(v.pagina.url()).pathname})`)
  await v.contexto.close()
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} FALLAS` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
