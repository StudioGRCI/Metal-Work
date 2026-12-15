/**
 * La OT se crea en el sistema desde la cotización aprobada (plan de las OT en
 * el sistema, entrega 1; StudioGRCI, 14/12/2026), con clic real y la cuenta de
 * cada puesto (nunca ADMIN):
 *
 *   1. Administración ve en la tarjeta de la cotización «Crear la OT» y, al
 *      lado, «Subir el PDF de la OT» por si pasa algo.
 *   2. «Crear la OT» abre la pantalla con el número que da la serie (el mismo
 *      que la base dice para su puesto), el código sugerido y la ficha de la
 *      plantilla de la carrocería ya puesta. En el teléfono (390) nada se sale
 *      de costado.
 *   3. Ajusta la ficha: corrige una línea, agrega otra, deja un accesorio en
 *      «No incluye». Con una línea vacía, «Emitir» no sale: lo dice y lleva el
 *      cursor a esa línea.
 *   4. Emitir con tres toques seguidos registra una sola OT, aprobada, con su
 *      PDF, la ficha y los accesorios tal como quedaron, y lleva a la OT con
 *      «OT emitida…». Gerencia recibe el aviso.
 *   5. Planta (Supervisión) y Diseño ven la ficha técnica en el Resumen de la
 *      OT, sin precios. Ventas no entra a «Crear la OT».
 *
 * Deja la OT creada (un documento numerado no se borra): para repetirla,
 * rehacer el banco con preparar.sh.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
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
const SUPERVISION = 'sup.prd.local@metalwork.test'
const DISENO = 'diseno.local@metalwork.test'
const VENTAS = 'ventas.local@metalwork.test'

const [cot] = await consulta(
  `select v.id, v.numero, v.cantidad_unidades, v.ordenes_faltantes
     from public.v_cotizaciones_pdf v
    where v.estado = 'APROBADA' and v.archivada_en is null and v.ordenes_faltantes > 0
      and ($1::text = '' or v.numero = $1)
      and exists (select 1 from public.plantillas_ficha p where p.tipo_carroceria_id = v.tipo_carroceria_id and p.activa)
    order by v.creado_en limit 1`,
  // COT=<número> elige la cotización: sin ella toma la más antigua, que puede ser
  // la que otro está mirando en el mismo banco.
  [process.env.COT ?? ''],
)
if (!cot) throw new Error('El banco no tiene una cotización aprobada que espere su OT y tenga plantilla: rehazlo con preparar.sh.')
const [{ n: numeroEsperado }] = await comoCuenta(ADMINISTRACION, 'select public.numero_de_la_proxima_ot() as n')
const [{ ahora: inicio }] = await consulta('select clock_timestamp()::text as ahora')
const otsAntes = Number((await consulta('select count(*)::int as n from public.ordenes_trabajo where cotizacion_pdf_id = $1', [cot.id]))[0].n)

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

const seSaleDeCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

try {
  // 1 y 2. En el teléfono: la tarjeta ofrece las dos, y la pantalla cabe.
  {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, CELULAR)
    await pagina.goto(`${BASE}/cotizaciones/pdf?q=${encodeURIComponent(cot.numero)}`, { waitUntil: 'networkidle' })
    const tarjeta = pagina.locator(`li[id="${cot.id}"]`)
    const crear = tarjeta.locator('a[data-crear-la-ot]')
    comprobar((await crear.count()) === 1, `la tarjeta ofrece «${(await crear.textContent())?.trim()}»`)
    comprobar((await tarjeta.getByRole('button', { name: /^Subir el PDF de la OT/ }).count()) === 1, 'y deja «Subir el PDF de la OT» por si pasa algo')
    await crear.click()
    await pagina.waitForURL(/\/ordenes\/crear\?/, { timeout: 30000 })
    await pagina.locator('[data-numero-de-la-ot]').waitFor({ timeout: 30000 })
    comprobar((await pagina.locator('[data-numero-de-la-ot]').textContent())?.trim() === numeroEsperado, `[390] sale con el número ${numeroEsperado}`)
    comprobar((await seSaleDeCostado(pagina)) <= 0, `[390] nada se sale de costado (${await seSaleDeCostado(pagina)} px)`)
    await pagina.screenshot({ path: join(CAPTURAS, 'crear-ot-390.png'), fullPage: false })
    await pagina.locator('details[data-seccion-de-ficha]').first().evaluate((d) => d.setAttribute('open', ''))
    comprobar((await seSaleDeCostado(pagina)) <= 0, '[390] con una sección abierta tampoco')
    await pagina.locator('details[data-seccion-de-ficha]').first().screenshot({ path: join(CAPTURAS, 'crear-ot-390-seccion.png') })
    comprobar(errores.length === 0, `[390] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // 3 y 4. En el monitor: ajusta la ficha y emite.
  const { pagina, contexto, errores } = await entrar(ADMINISTRACION, MONITOR)
  await pagina.goto(`${BASE}/cotizaciones/pdf?q=${encodeURIComponent(cot.numero)}`, { waitUntil: 'networkidle' })
  await pagina.locator(`li[id="${cot.id}"] a[data-crear-la-ot]`).click()
  await pagina.waitForURL(/\/ordenes\/crear\?/, { timeout: 30000 })
  await pagina.locator('[data-numero-de-la-ot]').waitFor({ timeout: 30000 })
  const secciones = await pagina.locator('details[data-seccion-de-ficha]').count()
  const lineasAlAbrir = await pagina.locator('[data-linea-de-ficha]').count()
  const accesoriosAlAbrir = await pagina.locator('[data-accesorio]').count()
  comprobar(secciones > 0 && lineasAlAbrir > 0, `la ficha nace de la plantilla: ${lineasAlAbrir} líneas en ${secciones} secciones, ${accesoriosAlAbrir} accesorios`)
  const sugerido = await pagina.locator('#crear-codigo-sugerido').getAttribute('data-codigo-sugerido')
  const codigo = await pagina.locator('#crear-codigo').inputValue()
  comprobar(!sugerido || codigo === sugerido, `el código nace con el sugerido (${codigo || 'vacío'})`)
  if (!codigo) await pagina.locator('#crear-codigo').fill('TVO_SR_O4_6_26/90')
  // El tipo, si la carrocería no lo propone: sin él el navegador no deja emitir.
  if (!(await pagina.locator('#crear-tipo').inputValue())) await pagina.locator('#crear-tipo').selectOption('SEMIRREMOLQUE')
  await pagina.screenshot({ path: join(CAPTURAS, 'crear-ot-1440.png'), fullPage: false })

  // «Abrir todas» abre las secciones de una vez y «Plegar todas» las cierra.
  if (secciones > 1) {
    await pagina.locator('[data-abrir-todas]').click()
    comprobar((await pagina.locator('details[data-seccion-de-ficha][open]').count()) === secciones, `«Abrir todas» abre las ${secciones} secciones`)
    await pagina.locator('[data-abrir-todas]').click()
    comprobar((await pagina.locator('details[data-seccion-de-ficha][open]').count()) === 0, '«Plegar todas» las cierra')
  }
  // Quitar una sección se deshace con un toque.
  const ultima = pagina.locator('details[data-seccion-de-ficha]').last()
  await ultima.locator('summary').click()
  await ultima.getByRole('button', { name: 'Quitar la sección' }).click()
  comprobar((await pagina.locator('[data-linea-de-ficha]').count()) < lineasAlAbrir, 'quitar la sección se lleva sus líneas')
  await pagina.locator('[data-deshacer] button').click()
  comprobar((await pagina.locator('[data-linea-de-ficha]').count()) === lineasAlAbrir, '«Deshacer» las devuelve')
  await pagina.waitForFunction(() => document.activeElement?.id?.startsWith('ficha-detalle-'), null, { timeout: 3000 }).catch(() => {})
  comprobar(
    await pagina.evaluate(() => {
      const a = document.activeElement
      return Boolean(a?.id?.startsWith('ficha-detalle-') && a.closest('details')?.open)
    }),
    'tras «Deshacer», el cursor va a la sección devuelta, abierta (no a la página)',
  )
  // Escribir después de quitar apaga «Deshacer»: si no, devolvía la foto de antes y se llevaba lo escrito.
  // Una sección de al menos dos líneas, que sigue ahí después de quitar una.
  const conVarias = await pagina.locator('details[data-seccion-de-ficha]').evaluateAll((ds) => ds.findIndex((d, i) => i > 0 && d.querySelectorAll('[data-linea-de-ficha]').length > 1))
  comprobar(conVarias > 0, 'la plantilla trae otra sección con más de una línea para renombrar')
  const segunda = pagina.locator('details[data-seccion-de-ficha]').nth(conVarias)
  await segunda.locator('summary').click()
  await segunda.locator('[data-linea-de-ficha]').first().getByRole('button', { name: /^Quitar/ }).click()
  comprobar(await pagina.evaluate(() => document.activeElement?.closest('[data-deshacer]') !== null), 'tras la ✕, el cursor va a su «Deshacer»')
  // Con el teclado: Enter en «Deshacer» devuelve la línea y deja el cursor en ella.
  const quitadaId = await segunda.locator('[data-linea-de-ficha]').count()
  await pagina.keyboard.press('Enter')
  await pagina.waitForFunction(() => document.activeElement?.id?.startsWith('ficha-detalle-'), null, { timeout: 3000 }).catch(() => {})
  comprobar(
    (await segunda.locator('[data-linea-de-ficha]').count()) === quitadaId + 1 &&
      (await pagina.evaluate(() => document.activeElement?.id?.startsWith('ficha-detalle-'))),
    'Enter en «Deshacer» devuelve la línea con el cursor en ella',
  )
  await segunda.locator('[data-linea-de-ficha]').first().getByRole('button', { name: /^Quitar/ }).click()
  await segunda.locator('textarea').first().fill('ESCRITO DESPUÉS DE QUITAR')
  comprobar((await pagina.locator('[data-deshacer]').count()) === 0, 'escribir después apaga «Deshacer» y no se pierde lo escrito')
  // Renombrar una sección no la pliega ni pierde el cursor.
  const titulo = segunda.locator('input[id^="ficha-seccion-"]')
  await titulo.fill('SECCIÓN RENOMBRADA')
  await titulo.press('Tab')
  comprobar(await pagina.evaluate(() => document.activeElement !== document.body), 'al renombrar una sección el cursor sigue en ella')
  comprobar(await pagina.locator('details[data-seccion-de-ficha="SECCIÓN RENOMBRADA"]').evaluate((d) => d.open), 'y la sección sigue abierta')
  await segunda.locator('summary').click().catch(() => {})

  // Corrige la primera línea, deja un accesorio fuera y agrega una línea vacía.
  const primera = pagina.locator('details[data-seccion-de-ficha]').first()
  await primera.locator('summary').click()
  const detalle = primera.locator('textarea').first()
  const original = await detalle.inputValue()
  await detalle.fill(`${original} · PRUEBA BANCO`)
  if (accesoriosAlAbrir > 0) await pagina.locator('[data-accesorio]').first().getByLabel('Incluye').uncheck()
  const antesDeAgregar = await pagina.locator('[data-linea-de-ficha]').count()
  await primera.getByRole('button', { name: 'Agregar una línea' }).click()
  const lineasConLaNueva = await pagina.locator('[data-linea-de-ficha]').count()
  comprobar(lineasConLaNueva === antesDeAgregar + 1, 'agregar una línea suma una')
  // La sección de la línea nueva, plegada: el navegador solo no la encontraría.
  await primera.locator('summary').click()
  await pagina.locator('[data-emitir-ot]').click()
  await pagina.waitForFunction(() => document.activeElement?.id?.startsWith('ficha-detalle-'), null, { timeout: 5000 }).catch(() => {})
  const enfocado = await pagina.evaluate(() => document.activeElement?.id ?? '')
  comprobar(enfocado.startsWith('ficha-detalle-'), `con una línea vacía no sale y el cursor va a esa línea (${enfocado})`)
  const motivo = pagina.locator(`#${enfocado}-falta`)
  comprobar((await motivo.textContent())?.trim() === 'Escribe el detalle o quita la línea.', 'la línea dice qué le falta, junto a ella')
  comprobar((await pagina.locator(`#${enfocado}`).getAttribute('aria-describedby')) === `${enfocado}-falta`, 'y el lector lo lee al llegar')
  comprobar(await motivo.isVisible() && (await motivo.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })), 'el motivo queda a la vista')
  comprobar(Number((await consulta('select count(*)::int as n from public.ordenes_trabajo where cotizacion_pdf_id = $1', [cot.id]))[0].n) === otsAntes, 'no entró ninguna OT')
  await pagina.locator(`#${enfocado}`).fill('Línea agregada en la prueba del banco.')

  // Tres toques en el mismo instante, antes de que el botón alcance a apagarse: una sola OT.
  await pagina.evaluate(() => {
    const b = document.querySelector('[data-emitir-ot]')
    b.click()
    b.click()
    b.click()
  })
  await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?creada=1/, { timeout: 60000 })
  await pagina.locator('[data-ot-emitida]').waitFor({ timeout: 30000 })
  comprobar(true, `lleva a la OT y dice «${(await pagina.locator('[data-ot-emitida]').textContent())?.trim()}»`)
  const id = pagina.url().match(/ordenes\/([0-9a-f-]{36})/)[1]

  const ots = await consulta(
    `select o.id, o.numero, o.estado, u.codigo_interno from public.ordenes_trabajo o left join public.unidades u on u.id = o.unidad_id
      where o.cotizacion_pdf_id = $1 and o.creado_en >= $2::timestamptz`,
    [cot.id, inicio],
  )
  comprobar(ots.length === 1, `tres toques, una OT (${ots.length})`)
  const ot = ots[0]
  comprobar(ot?.id === id && ot.numero === numeroEsperado && ot.estado === 'APROBADA', `la OT ${ot?.numero} está aprobada con el número de la serie`)
  const [ficha] = await consulta(
    `select count(*)::int as n, bool_or(detalle like '%PRUEBA BANCO') as corregida, bool_or(detalle = 'Línea agregada en la prueba del banco.') as agregada, bool_or(seccion = 'SECCIÓN RENOMBRADA' and detalle = 'ESCRITO DESPUÉS DE QUITAR') as renombrada
       from public.ot_ficha_tecnica where orden_id = $1`,
    [id],
  )
  comprobar(ficha.n === lineasConLaNueva && ficha.corregida && ficha.agregada && ficha.renombrada, `la ficha quedó como se ajustó (${ficha.n} líneas, corregida, agregada y la sección renombrada)`)
  const [acc] = await consulta('select count(*)::int as n, count(*) filter (where not incluye_el_accesorio)::int as fuera from public.ot_accesorios where orden_id = $1', [id])
  comprobar(acc.n === accesoriosAlAbrir && acc.fuera === (accesoriosAlAbrir > 0 ? 1 : 0), `los accesorios: ${acc.n}, ${acc.fuera} en «No incluye»`)
  const pdf = await consulta(
    `select a.ruta_storage, exists (select 1 from storage.objects s where s.bucket_id = 'adjuntos-ot' and s.name = a.ruta_storage) as en_storage
       from public.ot_adjuntos a where a.orden_id = $1 and a.tipo = 'ORDEN'`,
    [id],
  )
  comprobar(pdf.length === 1 && pdf[0].en_storage, 'su PDF quedó anotado y está en Storage')
  const sueltos = await consulta(
    `select s.name from storage.objects s where s.bucket_id = 'adjuntos-ot' and s.name like $1 and not exists (select 1 from public.ot_adjuntos a where a.ruta_storage = s.name)`,
    [`ot/${id}/%`],
  )
  comprobar(sueltos.length === 0, `ningún PDF suelto en su carpeta (${sueltos.length})`)
  comprobar((await consulta('select 1 from public.ot_emitidas_en_sistema where orden_id = $1', [id])).length === 1, 'queda anotada como emitida en el sistema')
  const avisos = await consulta(
    `select r.codigo from public.notificaciones n join public.usuarios u on u.id = n.usuario_id join public.roles r on r.id = u.rol_id
      where n.origen_id = $1 and n.titulo like '%emitida en el sistema'`,
    [id],
  )
  comprobar(avisos.some((a) => a.codigo === 'GERENTE') && avisos.every((a) => ['GERENTE', 'ADMIN'].includes(a.codigo)), `Gerencia (y el administrador) reciben el aviso (${avisos.map((a) => a.codigo).join(', ')})`)
  comprobar(errores.length === 0, `[1440] sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()

  // 5. Planta y Diseño ven la ficha, sin precios; Ventas no entra.
  for (const [correo, puesto, tam] of [[SUPERVISION, 'Supervisión', MONITOR], [DISENO, 'Diseño', CELULAR]]) {
    const s = await entrar(correo, tam)
    await s.pagina.goto(`${BASE}/ordenes/${id}?vista=resumen`, { waitUntil: 'networkidle' })
    const tarjeta = s.pagina.locator('#ficha-tecnica')
    comprobar((await tarjeta.count()) === 1, `[${puesto}] ve la ficha técnica en el Resumen`)
    if (await tarjeta.count()) {
      await tarjeta.locator('summary').click()
      const texto = await tarjeta.innerText()
      comprobar(texto.includes('PRUEBA BANCO') && !/S\/\s?\d|US\$\s?\d/.test(texto), `[${puesto}] con lo ajustado y sin precios`)
      comprobar((await seSaleDeCostado(s.pagina)) <= 0, `[${puesto} ${tam.width}] nada se sale de costado`)
      await tarjeta.screenshot({ path: join(CAPTURAS, `ficha-en-la-ot-${tam.width}.png`) })
    }
    comprobar(s.errores.length === 0, `[${puesto}] sin errores de consola (${s.errores.join(' | ')})`)
    await s.contexto.close()
  }
  const v = await entrar(VENTAS, MONITOR)
  await v.pagina.goto(`${BASE}/ordenes/crear?cotizacion=${cot.id}`, { waitUntil: 'networkidle' })
  comprobar(!(await v.pagina.locator('[data-crear-ot]').count()), `[Ventas] no entra a «Crear la OT» (${new URL(v.pagina.url()).pathname})`)
  await v.contexto.close()
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} FALLAS` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
