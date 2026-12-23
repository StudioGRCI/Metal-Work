/**
 * Las etapas de una OT que no se borran solas y el material comprado con otro
 * (migración 20270111200000), con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Diseño tiene la misma OT abierta en dos pestañas. En una agrega «Corte» y
 *      en la otra, abierta desde antes, «Armado»: la segunda no entra, dice qué se
 *      agregó y ofrece solo «Ver cómo están ahora». Sin conexión lo dice y no se
 *      lleva lo escrito; con ella se ven las dos, lo escrito queda anotado encima
 *      de la lista, el cursor vuelve al botón y «Armado» entra sin quitar «Corte».
 *      En 1440 y en 390. La nota sigue ahí al ir a los planos y volver, al recargar
 *      y al guardar solo una parte: queda lo que falta. Con la sesión cerrada dice
 *      que se entre de nuevo; tras un despliegue recarga y la nota sale igual.
 *   2. La pestaña que se pone al día sola con el formulario abierto sigue sabiendo
 *      qué etapas tenía a la vista: no quita la que llegó mientras se escribía, y
 *      en la OT que no tenía ninguna el formulario sigue ahí con lo escrito.
 *   3. Administración programa, o el taller empieza, una etapa mientras Diseño la
 *      quita: no se quita, y se puede ver cómo están ahora.
 *   4. Se pierde la respuesta de un envío que sí entró: corregirlo y volver a
 *      guardar entra, no dice que otra persona cambió las etapas. Con dos seguidos
 *      sin respuesta, también; y si además otra persona las cambió, dice solo eso.
 *      Si ese envío nunca llegó y otra persona cambió la misma etapa, el aviso lo
 *      dice y la nota guarda lo escrito. Cancelado y vuelto a abrir con la lista de
 *      antes, guardar no deshace lo que sí entró. La nota dice solo lo que falta,
 *      con el lugar de la etapa nueva: sobrevive a recargar y se va cuando ya está
 *      hecho desde otra pestaña.
 *   5. Logística compra otra marca, para todo o para una parte. Diseño y Gerencia
 *      ven lo pedido «Con reemplazo», con lo comprado justo debajo y cuánto es; no
 *      «Sin pedir». El que también está en la lista dice si lo suyo falta, y un
 *      reparto con decimales no lo cambia. En cadena o cruzado (uno cubre a otro y a
 *      él lo cubre un tercero) sigue «Con reemplazo». En 1440 y en 390, con nombres
 *      largos y sin que la tabla se salga del teléfono.
 *
 * Arma sus propios datos ficticios (QA_EDP_…), que se quedan: la OT, el RQ y la
 * OC llevan número y no se borran. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), BANCO_BASE (mw_demo), CAPTURAS, BANCO_CHROMIUM.
 */
import { mkdirSync } from 'node:fs'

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

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]
const nuevoId = async () => (await uno('select gen_random_uuid() as id')).id

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

/** Corre `sql` con la sesión del puesto `quien` y el rol authenticated. */
async function como(quien, sql, valores = []) {
  const { id } = await uno('select id from public.usuarios where correo = $1', [`${quien}.local@metalwork.test`])
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
    )
    await base.query('set local role authenticated')
    const { rows } = await base.query(sql, valores)
    await base.query('commit')
    return rows
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------------------------ armazón
const sello = Date.now().toString().slice(-6)
const area = async (codigo) => (await uno('select id from public.areas where codigo = $1', [codigo])).id
const [dis, mtz, prd] = [await area('DIS'), await area('MTZ'), await area('PRD')]

const cliente = (
  await uno(
    `insert into public.clientes (tipo_documento, numero_documento, razon_social)
     select 'RUC', n::text, 'CLIENTE DE PRUEBA QA ETAPAS S.A.C.' from generate_series(20999711000::bigint, 20999711099::bigint) n where public.ruc_es_valido(n::text) limit 1
     on conflict (tipo_documento, numero_documento) do update set razon_social = excluded.razon_social returning id`,
  )
).id
/** Una OT con etapas propias, todavía sin ninguna. */
const ordenSinEtapas = (prefijo) =>
  uno(
    `insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
     values (gen_random_uuid(), $1, $2, (select id from public.sedes where activo order by creado_en limit 1), 'FABRICACION', 'NORMAL',
             'Prueba del banco: la misma OT en dos pestañas', 'APROBADA') returning id, numero`,
    [`${prefijo}${sello.slice(-4)}-2099`, cliente],
  )
/** La misma, con «Planos de fabricación», de Diseño, al 40 %. */
async function ordenConPlanos(prefijo) {
  const ot = await ordenSinEtapas(prefijo)
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [
    ot.id, JSON.stringify([{ id: await nuevoId(), nombre: 'Planos de fabricación', area_id: dis, peso_pct: 40 }]), '[]',
  ])
  return ot
}
const etapasDe = async (ot) =>
  (await consulta('select nombre, peso_pct::float as peso from public.ot_etapas where orden_id = $1 order by orden_secuencia', [ot.id]))
    .map((e) => `${e.nombre} ${e.peso}`).join(', ')

// ------------------------------------------------------------------ navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(quien, ancho = 1440) {
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2, hasTouch: ancho < 768, timezoneId: 'America/Lima',
  })
  const errores = []
  const abrir = async () => {
    const pagina = await contexto.newPage()
    pagina.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
    })
    pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
    return pagina
  }
  const pagina = await abrir()
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', `${quien}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${quien}`)
  return { pagina, abrir, contexto, errores }
}
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
}
const capturar = (pagina, nombre) => pagina.screenshot({ path: `${CAPTURAS}/${nombre}.png`, fullPage: true, caret: 'initial' })
/** Una tarjeta entera, sin las barras fijas: si es más alta que la pantalla quedaban encima. */
const capturarParte = (parte, nombre) => parte.screenshot({ path: `${CAPTURAS}/${nombre}.png`, style: '.sticky, .fixed { visibility: hidden !important }' })
const desborda = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const formularioDe = (pagina) => pagina.locator('form').filter({ hasText: /Editar o agregar etapas|Definir etapas de esta OT/ })
const lapizDe = (pagina) => pagina.getByRole('button', { name: 'Editar o agregar etapa' })
const conElCursor = (pagina) => pagina.evaluate(() => (document.activeElement?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200))

async function abrirFormulario(pagina, ot) {
  await ir(pagina, `/ordenes/${ot.id}?vista=etapas`)
  await lapizDe(pagina).click()
  await formularioDe(pagina).waitFor({ timeout: 15000 })
}
/** Suma una etapa al final del formulario abierto. */
async function sumar(pagina, nombre, areaId, peso) {
  const formulario = formularioDe(pagina)
  const n = await formulario.locator('input[id^="nombre-"]').count()
  await formulario.getByRole('button', { name: '+ Agregar etapa' }).click()
  await formulario.locator('input[id^="nombre-"]').nth(n).fill(nombre)
  await formulario.locator('select[id^="area-"]').nth(n).selectOption(areaId)
  await formulario.locator('input[id^="peso-"]').nth(n).fill(String(peso))
}
const nota = (pagina) => pagina.locator('[data-etapas-sin-guardar]')
const verComoEstan = (pagina) => formularioDe(pagina).getByRole('button', { name: 'Ver cómo están ahora' })
/** Las etapas que se leen en la lista, sin la nota de lo que no se guardó. */
const enLaLista = async (pagina) => (await pagina.locator('li[id^="etapa-"]').allInnerTexts()).map(limpio).join(' / ')
const guardar = (pagina) => formularioDe(pagina).getByRole('button', { name: 'Guardar etapas' }).click()
/** Espera a que el formulario se cierre (guardó) o diga por qué no. */
async function desenlace(pagina) {
  await Promise.race([
    formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {}),
    formularioDe(pagina).locator('[role="alert"]').waitFor({ timeout: 20000 }).catch(() => {}),
  ])
  return limpio(await formularioDe(pagina).locator('[role="alert"]').innerText({ timeout: 500 }).catch(() => ''))
}

/** Los campos sueltos otra vez, tras un envío que no volvió. */
const libre = (pagina) => pagina.waitForFunction(() => !document.querySelector('input[id^="peso-"]')?.matches(':disabled'), null, { timeout: 15000 }).catch(() => {})
/** Los próximos envíos de esa OT no traen respuesta: 'entra' llega al servidor, 'no' ni llega. */
async function sinRespuesta(pagina, ot, envios) {
  const quedan = [...envios]
  await pagina.route(`**/ordenes/${ot.id}**`, async (ruta) => {
    if (ruta.request().method() !== 'POST' || quedan.length === 0) return ruta.continue()
    if (quedan.shift() === 'entra') await ruta.fetch()
    return ruta.abort('connectionreset')
  })
}
/** Guarda sin que llegue la respuesta y deja el formulario listo para seguir. */
async function guardarSinRespuesta(pagina) {
  await guardar(pagina)
  const dicho = await desenlace(pagina)
  await libre(pagina)
  return dicho
}
const etapasEnLaBase = (ot) => consulta('select id, nombre, area_id, peso_pct from public.ot_etapas where orden_id = $1 order by orden_secuencia', [ot.id])
/** Otra persona de Diseño guarda lo que `cambio` hace con las etapas de ahora. */
async function cambiaOtra(ot, cambio) {
  const antes = await etapasEnLaBase(ot)
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [ot.id, JSON.stringify(cambio(structuredClone(antes))), JSON.stringify(antes)])
}
async function verLaLista(pagina) {
  await verComoEstan(pagina).click()
  await formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
}
const enLaNota = async (pagina) => limpio(await nota(pagina).innerText({ timeout: 3000 }).catch(() => 'sin nota'))
const campoDe = (pagina, cual, n) => formularioDe(pagina).locator(`[id^="${cual}-"]`).nth(n)

// ------------------------------------------------ 1. La misma OT en dos pestañas
for (const [ancho, prefijo] of [[1440, '5'], [390, '6']]) {
  const ot = await ordenConPlanos(prefijo)
  const { pagina: vieja, abrir, contexto, errores } = await entrar('diseno', ancho)
  await abrirFormulario(vieja, ot)
  const otra = await abrir()
  await abrirFormulario(otra, ot)
  await sumar(otra, 'Corte', mtz, 35)
  await guardar(otra)
  await desenlace(otra)
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 35', `a ${ancho}: la otra pestaña guarda «Corte»`)
  comprobar((await conElCursor(otra)) === 'Editar o agregar etapa', `a ${ancho}: guardado, el cursor vuelve a «Editar o agregar etapa» (${await conElCursor(otra)})`)
  comprobar(
    (await otra.locator('[role="status"]').allInnerTexts()).some((t) => /etapa/i.test(t) && !/necesita/i.test(t)),
    `a ${ancho}: y una región dice que quedó (${(await otra.locator('[role="status"]').allInnerTexts()).map(limpio).filter(Boolean).join(' / ')})`,
  )

  await sumar(vieja, 'Armado', prd, 20)
  await guardar(vieja)
  const rechazo = await desenlace(vieja)
  comprobar(
    rechazo.includes(`Las etapas de la OT ${ot.numero} cambiaron mientras las editabas. Lo tuyo no se guardó. Se agregó «Corte» (35 %).`),
    `a ${ancho}: la pestaña vieja no guarda y dice qué se agregó («${rechazo}»)`,
  )
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 35', `a ${ancho}: «Corte» sigue en la base (${await etapasDe(ot)})`)
  comprobar((await conElCursor(vieja)).startsWith('Las etapas de la OT'), `a ${ancho}: el cursor va al aviso`)
  const formulario = formularioDe(vieja)
  comprobar(
    (await formulario.getByRole('button', { name: 'Guardar etapas' }).count()) === 0 && (await formulario.getByRole('button', { name: 'Cancelar' }).count()) === 0,
    `a ${ancho}: ya no ofrece guardar encima`,
  )
  comprobar(
    (await formulario.locator('input[id^="nombre-"]').nth(1).inputValue()) === 'Armado' && (await formulario.locator('input[id^="nombre-"]').nth(1).isDisabled()),
    `a ${ancho}: lo escrito sigue a la vista, sin poder tocarlo`,
  )
  comprobar((await desborda(vieja)) <= 0, `a ${ancho}: con el aviso la pantalla no se desliza de costado`)
  await capturar(vieja, `1-cambiaron-${ancho}`)
  await capturarParte(formulario, `1-cambiaron-${ancho}-formulario`)

  // Sin conexión no se pide la página: se recargaría entera y se llevaría lo escrito.
  await contexto.setOffline(true)
  await verComoEstan(vieja).click()
  await vieja.getByText('El servidor no contesta.').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(
    (await vieja.getByText('El servidor no contesta. Revisa la conexión').count()) === 1 && (await formulario.locator('input[id^="nombre-"]').nth(1).inputValue()) === 'Armado',
    `a ${ancho}: sin conexión lo dice y lo escrito sigue ahí`,
  )
  if (ancho < 768) {
    // El aviso va debajo del botón: encima, lo empujaba tras la barra de abajo.
    const tapa = await verComoEstan(vieja).evaluate((b) => {
      const c = b.getBoundingClientRect()
      return b.contains(document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2))
    })
    comprobar(tapa, `a ${ancho}: con ese aviso el botón sigue a la vista, sin la barra encima`)
  }
  await contexto.setOffline(false)
  const deLaConexion = errores.splice(0).filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e))
  comprobar(deLaConexion.length === 0, `a ${ancho}: sin otros errores de consola hasta aquí ${deLaConexion.join(' | ')}`)

  await verComoEstan(vieja).click()
  await formulario.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const lista = await enLaLista(vieja)
  comprobar(lista.includes('Corte') && lista.includes('Planos de fabricación') && !lista.includes('Armado'), `a ${ancho}: «Ver cómo están ahora» muestra las dos etapas de la OT (${lista})`)
  const anotado = limpio(await nota(vieja).innerText())
  comprobar(
    anotado.includes('Se agregó «Corte» (35 %).') && /Lo que habías puesto:.*Armado.*20/.test(anotado),
    `a ${ancho}: encima queda anotado qué cambió y lo que se había puesto («${anotado}»)`,
  )
  comprobar((await conElCursor(vieja)) === 'Editar o agregar etapa', `a ${ancho}: y deja el cursor en «Editar o agregar etapa»`)
  comprobar((await desborda(vieja)) <= 0, `a ${ancho}: con la nota la pantalla no se desliza de costado`)
  await capturar(vieja, `1-como-estan-ahora-${ancho}`)
  await capturarParte(nota(vieja).locator('xpath=ancestor::*[.//li[starts-with(@id, "etapa-")]][1]/..'), `1-como-estan-ahora-${ancho}-tarjeta`)
  await lapizDe(vieja).click()
  comprobar((await nota(vieja).count()) === 1, `a ${ancho}: la nota sigue a la vista mientras se repite`)
  comprobar((await conElCursor(vieja)) === 'Editar o agregar etapas', `a ${ancho}: al abrir el formulario el cursor va a su título (${await conElCursor(vieja)})`)
  await sumar(vieja, 'Armado', prd, 20)
  await guardar(vieja)
  comprobar((await desenlace(vieja)) === '', `a ${ancho}: con la pantalla al día, entra`)
  comprobar((await nota(vieja).count()) === 0, `a ${ancho}: y la nota se va`)
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 35, Armado 20', `a ${ancho}: quedan las tres (${await etapasDe(ot)})`)
  comprobar(errores.length === 0, `a ${ancho}: sin errores de consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 1b. La nota no se pierde, y el botón dice por qué no
{
  const ot = await ordenConPlanos('7')
  const { pagina, contexto, errores } = await entrar('diseno', 390)
  const planos = async () => (await consulta('select id, nombre, area_id, peso_pct from public.ot_etapas where orden_id = $1 order by orden_secuencia', [ot.id]))
  /** Otra persona de Diseño agrega una etapa mientras el formulario está abierto. */
  const agregaOtra = async (nombre) => {
    const antes = await planos()
    await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [
      ot.id, JSON.stringify([...antes, { id: await nuevoId(), nombre, area_id: mtz, peso_pct: 5 }]), JSON.stringify(antes),
    ])
  }
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Armado', prd, 20)
  await sumar(pagina, 'Pintura', prd, 10)
  await agregaOtra('Corte')
  await guardar(pagina)
  await desenlace(pagina)

  // La sesión se cerró: lo dice, y no culpa a la conexión.
  const galletas = await contexto.cookies()
  await contexto.clearCookies()
  await verComoEstan(pagina).click()
  await pagina.getByText('Tu sesión se cerró.').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await pagina.getByText('Tu sesión se cerró. Entra de nuevo en otra pestaña').count()) === 1 && (await formularioDe(pagina).count()) === 1, 'sesión cerrada: pide entrar de nuevo y lo escrito sigue ahí')
  comprobar((await conElCursor(pagina)) === 'Ver cómo están ahora', `y el cursor sigue en el botón (${await conElCursor(pagina)})`)
  await capturarParte(formularioDe(pagina), '1b-sesion-cerrada-390')
  await contexto.addCookies(galletas)
  errores.splice(0)

  await verComoEstan(pagina).click()
  await formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const pedidas = async () => limpio(await nota(pagina).innerText({ timeout: 5000 }).catch(() => 'sin nota'))
  comprobar(/Agregabas «Armado», .*20 %\. Agregabas «Pintura», .*10 %\. Qué cambió: Se agregó «Corte» \(5 %\)\./.test(await pedidas()), `la nota dice primero lo suyo y después qué cambió («${await pedidas()}»)`)

  await pagina.getByRole('link', { name: /Planos/ }).first().click()
  await pagina.waitForURL(/\/planos/, { timeout: 15000 })
  await pagina.goBack()
  await lapizDe(pagina).waitFor({ timeout: 15000 })
  comprobar((await pedidas()).includes('«Pintura»'), 'ir a los planos y volver no se la lleva')
  await pagina.reload({ waitUntil: 'load' })
  await nota(pagina).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await pedidas()).includes('«Pintura»'), 'recargar tampoco')

  // Se repite solo una parte: queda anotada la otra.
  await lapizDe(pagina).click()
  await sumar(pagina, 'Armado', prd, 20)
  await guardar(pagina)
  comprobar((await desenlace(pagina)) === '', 'guardada una parte')
  comprobar(/^De lo que habías puesto antes, todavía falta: Agregabas «Pintura», [^«]*10 %\. Quitar esta nota$/.test(await pedidas()), `queda anotado solo lo que falta («${await pedidas()}»)`)
  await capturar(pagina, '1b-falta-una-parte-390')

  // Otro rechazo sin repetir «Pintura»: se suma lo nuevo.
  await lapizDe(pagina).click()
  await sumar(pagina, 'Granallado', mtz, 5)
  await agregaOtra('Doblez')
  await guardar(pagina)
  await desenlace(pagina)

  // Mientras tanto se publicó otra versión: la página se recarga entera y la nota queda.
  await pagina.route('**/auth/sesion?comprobar', (ruta) => ruta.fulfill({ status: 204, headers: { 'x-compilacion': 'otra', 'cache-control': 'no-store' } }))
  const recargo = pagina.waitForEvent('load', { timeout: 20000 }).then(() => true, () => false)
  await verComoEstan(pagina).click()
  comprobar(await recargo, 'tras un despliegue, «Ver cómo están ahora» recarga la pantalla')
  await pagina.unroute('**/auth/sesion?comprobar')
  await nota(pagina).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(
    (await pedidas()).includes('Agregabas «Pintura»') && (await pedidas()).includes('Agregabas «Granallado»') && (await enLaLista(pagina)).includes('Doblez'),
    `con las etapas de ahora y lo de los dos intentos anotado («${await pedidas()}»)`,
  )
  await lapizDe(pagina).click()
  await nota(pagina).getByRole('button', { name: 'Quitar esta nota' }).click()
  await nota(pagina).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  comprobar((await conElCursor(pagina)) === 'Editar o agregar etapas', `quitada con el formulario abierto, el cursor va a su título (${await conElCursor(pagina)})`)
  await pagina.reload({ waitUntil: 'load' })
  await lapizDe(pagina).waitFor({ timeout: 15000 })
  comprobar((await nota(pagina).count()) === 0, 'y no vuelve al recargar')

  // «Volver a cargar», el de la franja de arriba, tampoco se la lleva.
  await lapizDe(pagina).click()
  await sumar(pagina, 'Lijado', prd, 3)
  await agregaOtra('Biselado')
  await guardar(pagina)
  await desenlace(pagina)
  await pagina.route('**/auth/sesion?comprobar', (ruta) => ruta.fulfill({ status: 503 }))
  await verComoEstan(pagina).click()
  await pagina.getByText('El servidor no contesta.').waitFor({ timeout: 15000 }).catch(() => {})
  await pagina.unroute('**/auth/sesion?comprobar')
  comprobar((await formularioDe(pagina).count()) === 1, 'el servidor caído: lo dice y lo escrito sigue ahí')
  comprobar(errores.filter((e) => !/503/.test(e)).length === 0, `la nota: sin errores de consola ${errores.join(' | ')}`)
  await contexto.close()
}

// La primera vez es igual: las dos pestañas con la OT todavía sin etapas.
{
  const ot = await ordenSinEtapas('3')
  const { pagina: vieja, abrir, contexto, errores } = await entrar('diseno', 390)
  const otra = await abrir()
  for (const p of [vieja, otra]) {
    await ir(p, `/ordenes/${ot.id}?vista=etapas`)
    await formularioDe(p).waitFor({ timeout: 15000 })
  }
  await sumar(otra, 'Corte', mtz, 35)
  await guardar(otra)
  await lapizDe(otra).waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await etapasDe(ot)) === 'Corte 35', `sin etapas: la primera que guarda, entra (${await etapasDe(ot)})`)
  comprobar((await conElCursor(otra)) === 'Editar o agregar etapa', `sin etapas: y el cursor va a «Editar o agregar etapa» (${await conElCursor(otra)})`)
  await sumar(vieja, 'Armado', prd, 20)
  await guardar(vieja)
  comprobar((await desenlace(vieja)).includes('Se agregó «Corte» (35 %)'), 'sin etapas: la segunda no guarda encima y dice qué hay')
  comprobar((await etapasDe(ot)) === 'Corte 35', 'sin etapas: «Corte» sigue')
  await verComoEstan(vieja).click()
  await lapizDe(vieja).waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await nota(vieja).innerText()).includes('Armado'), 'sin etapas: lo escrito queda anotado')
  await nota(vieja).getByRole('button', { name: 'Quitar esta nota' }).click()
  await nota(vieja).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  comprobar((await nota(vieja).count()) === 0, 'sin etapas: y se quita con su botón')
  comprobar((await enLaLista(vieja)).includes('Corte') && (await conElCursor(vieja)) === 'Editar o agregar etapa', 'sin etapas: se ve «Corte» y el cursor va al botón')
  comprobar(errores.length === 0, `sin etapas: sin errores de consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. La página se pone al día con el formulario abierto
{
  const ot = await ordenConPlanos('4')
  const vacia = await ordenSinEtapas('2')
  const { pagina, abrir, contexto, errores } = await entrar('diseno')
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Armado', prd, 20)
  const primera = await abrir()
  await ir(primera, `/ordenes/${vacia.id}?vista=etapas`)
  await sumar(primera, 'Armado', prd, 20)
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [
    vacia.id, JSON.stringify([{ id: await nuevoId(), nombre: 'Corte', area_id: mtz, peso_pct: 10 }]), '[]',
  ])
  const planos = (await consulta('select id, nombre, area_id, peso_pct from public.ot_etapas where orden_id = $1', [ot.id]))[0]
  const corte = await nuevoId()
  await como('diseno', 'select public.guardar_etapas_libres($1, $2::jsonb, $3::jsonb, null)', [
    ot.id, JSON.stringify([planos, { id: corte, nombre: 'Corte', area_id: mtz, peso_pct: 10 }]), JSON.stringify([planos]),
  ])
  // Volver a la pestaña tras más de 30 s la pone al día sola (RefrescoAlVolver),
  // salvo con el cursor en un campo: aquí se deja fuera.
  for (const p of [pagina, primera]) {
    await p.evaluate(() => {
      document.activeElement?.blur()
      window.__oculta = true
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__oculta ? 'hidden' : 'visible') })
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }
  await pagina.waitForTimeout(31_000)
  for (const [p, id, n, cual] of [[pagina, ot.id, 1, 'con etapas'], [primera, vacia.id, 0, 'sin ninguna']]) {
    const alDia = p.waitForResponse((r) => r.request().headers()['rsc'] === '1' && r.url().includes(id), { timeout: 15000 }).then(() => true, () => false)
    await p.evaluate(() => { window.__oculta = false; document.dispatchEvent(new Event('visibilitychange')) })
    comprobar(await alDia, `OT ${cual}: al volver a la pestaña, la página se pone al día con el formulario abierto`)
    await p.waitForTimeout(1500)
    comprobar((await formularioDe(p).locator('input[id^="nombre-"]').nth(n).inputValue({ timeout: 5000 }).catch(() => 'nada')) === 'Armado', `OT ${cual}: y no se lleva lo escrito`)
  }
  await guardar(primera)
  comprobar((await desenlace(primera)).includes('Se agregó «Corte» (10 %)'), 'OT sin ninguna: guardar después no pisa «Corte»: lo dice')
  await primera.close()
  await guardar(pagina)
  const rechazo = await desenlace(pagina)
  comprobar(rechazo.includes('Se agregó «Corte» (10 %)'), `guardar después no quita «Corte»: lo dice («${rechazo.slice(0, 120)}»)`)
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 10', `en la base sigue «Corte» (${await etapasDe(ot)})`)
  comprobar(errores.length === 0, `sin errores de consola al ponerse al día ${errores.join(' | ')}`)

  // ------------------------------------------------ 3. Administración programa la que Diseño quita
  await verComoEstan(pagina).click()
  await formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  await lapizDe(pagina).click()
  await como('administracion', 'select public.programar_etapa_administracion($1, current_date + 2, current_date + 9)', [corte])
  await formularioDe(pagina).getByRole('button', { name: /^Quitar/ }).nth(1).click()
  await guardar(pagina)
  const programada = await desenlace(pagina)
  comprobar(programada.includes('Administración programó las fechas de «Corte», que ibas a quitar'), `la etapa recién programada no se quita (${programada.slice(0, 160)})`)
  comprobar((await etapasDe(ot)) === 'Planos de fabricación 40, Corte 10', 'y sigue en la base con sus fechas')

  // Con las fechas a la vista la quita, pero el taller la empezó mientras tanto.
  await verComoEstan(pagina).click()
  await formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  await lapizDe(pagina).click()
  await consulta('update public.ot_etapas set fecha_inicio_real = current_date where id = $1', [corte])
  await formularioDe(pagina).getByRole('button', { name: /^Quitar/ }).nth(1).click()
  await guardar(pagina)
  const empezada = await desenlace(pagina)
  comprobar(empezada.includes('La etapa Corte ya tiene avance o trabajo vinculado'), `la etapa que ya empezó no se quita (${empezada.slice(0, 160)})`)
  await verComoEstan(pagina).click()
  await formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const anotado = limpio(await nota(pagina).innerText())
  comprobar(anotado.includes('ya tiene avance o trabajo vinculado') && anotado.includes('Corte') && (await enLaLista(pagina)).includes('Corte'), `y se ve cómo están ahora, con el motivo anotado («${anotado}»)`)
  await contexto.close()
}

// ------------------------------------------------ 4. La respuesta que se perdió
{
  const ot = await ordenConPlanos('1')
  const { pagina, contexto } = await entrar('diseno')
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Corte', mtz, 35)
  // El primer envío llega al servidor y entra; su respuesta, no.
  let perdidas = 0
  await pagina.route(`**/ordenes/${ot.id}**`, async (ruta) => {
    if (ruta.request().method() !== 'POST' || perdidas > 0) return ruta.continue()
    perdidas += 1
    await ruta.fetch()
    return ruta.abort('connectionreset')
  })
  await guardar(pagina)
  const enDuda = await desenlace(pagina)
  comprobar(perdidas === 1 && (await etapasDe(ot)) === 'Planos de fabricación 40, Corte 35', `sin respuesta: el envío entró (${await etapasDe(ot)}) y la pantalla no lo sabe («${enDuda.slice(0, 120)}»)`)
  const peso = formularioDe(pagina).locator('input[id^="peso-"]').nth(1)
  await peso.waitFor({ timeout: 15000 })
  await pagina.waitForFunction(() => !document.querySelector('input[id^="peso-"]')?.matches(':disabled'), null, { timeout: 15000 }).catch(() => {})
  await peso.fill('30')
  await guardar(pagina)
  const corregido = await desenlace(pagina)
  comprobar(corregido === '' && (await etapasDe(ot)) === 'Planos de fabricación 40, Corte 30', `corregido y vuelto a guardar, entra (${await etapasDe(ot)}) ${corregido}`)
  await contexto.close()
}

// Dos seguidos sin respuesta: entró el primero y el segundo no llegó.
{
  const ot = await ordenConPlanos('8')
  const { pagina, contexto } = await entrar('diseno')
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Corte', mtz, 35)
  let perdidas = 0
  await pagina.route(`**/ordenes/${ot.id}**`, async (ruta) => {
    if (ruta.request().method() !== 'POST' || perdidas > 1) return ruta.continue()
    perdidas += 1
    if (perdidas === 1) await ruta.fetch()
    return ruta.abort('connectionreset')
  })
  const peso = formularioDe(pagina).locator('input[id^="peso-"]').nth(1)
  const conPeso = async (valor) => {
    await pagina.waitForFunction(() => !document.querySelector('input[id^="peso-"]')?.matches(':disabled'), null, { timeout: 15000 }).catch(() => {})
    await peso.fill(valor)
    await guardar(pagina)
    return desenlace(pagina)
  }
  await guardar(pagina)
  await desenlace(pagina)
  await conPeso('30')
  comprobar(perdidas === 2 && (await etapasDe(ot)) === 'Planos de fabricación 40, Corte 35', `dos sin respuesta: entró solo el primero (${await etapasDe(ot)})`)

  // Administración programa «Corte» entretanto, y Diseño la quita: el aviso dice eso, no «Se agregó «Corte»».
  const { id: corte } = await uno(`select id from public.ot_etapas where orden_id = $1 and nombre = 'Corte'`, [ot.id])
  await como('administracion', 'select public.programar_etapa_administracion($1, current_date + 2, current_date + 9)', [corte])
  await pagina.waitForFunction(() => !document.querySelector('input[id^="peso-"]')?.matches(':disabled'), null, { timeout: 15000 }).catch(() => {})
  await formularioDe(pagina).getByRole('button', { name: /^Quitar/ }).nth(1).click()
  await guardar(pagina)
  const ajeno = await desenlace(pagina)
  comprobar(ajeno.includes('Administración programó las fechas de «Corte», que ibas a quitar') && !ajeno.includes('Se agregó'), `lo propio no se cuenta como ajeno («${ajeno.slice(0, 200)}»)`)
  await verComoEstan(pagina).click()
  await formularioDe(pagina).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const anotado = limpio(await nota(pagina).innerText())
  comprobar(anotado.includes('Lo que habías puesto: Quitabas «Corte».') && !anotado.includes('Agregabas'), `y la nota dice lo que de verdad falta («${anotado}»)`)
  await contexto.close()
}
{
  const ot = await ordenConPlanos('9')
  const { pagina, contexto } = await entrar('diseno')
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Corte', mtz, 35)
  let perdidas = 0
  await pagina.route(`**/ordenes/${ot.id}**`, async (ruta) => {
    if (ruta.request().method() !== 'POST' || perdidas > 1) return ruta.continue()
    perdidas += 1
    if (perdidas === 1) await ruta.fetch()
    return ruta.abort('connectionreset')
  })
  const peso = formularioDe(pagina).locator('input[id^="peso-"]').nth(1)
  let ultimo = ''
  for (const valor of ['35', '30', '25']) {
    await pagina.waitForFunction(() => !document.querySelector('input[id^="peso-"]')?.matches(':disabled'), null, { timeout: 15000 }).catch(() => {})
    await peso.fill(valor)
    await guardar(pagina)
    ultimo = await desenlace(pagina)
  }
  comprobar(ultimo === '' && (await etapasDe(ot)) === 'Planos de fabricación 40, Corte 25', `dos sin respuesta y el tercero entra, sin culpar a nadie (${await etapasDe(ot)}) ${ultimo}`)
  await contexto.close()
}

// ------------------------------------------------ 4b. Un envío que nunca llegó, y otra persona cambia la misma etapa
{
  const { pagina, contexto, errores } = await entrar('diseno')
  let n = 0
  for (const [cual, escribe, anotado] of [
    ['peso y peso', () => campoDe(pagina, 'peso', 1).fill('45'), /En «Corte» ponías peso 45 %/],
    ['nombre y peso', () => campoDe(pagina, 'nombre', 1).fill('Corte láser'), /En «Corte» ponías nombre «Corte láser»/],
    ['quitarla y peso', () => formularioDe(pagina).getByRole('button', { name: /^Quitar/ }).nth(1).click(), /Quitabas «Corte»/],
  ]) {
    const ot = await ordenConPlanos(`1${++n}`)
    await cambiaOtra(ot, (e) => [...e, { id: crypto.randomUUID(), nombre: 'Corte', area_id: mtz, peso_pct: 35 }])
    await abrirFormulario(pagina, ot)
    await escribe()
    await sinRespuesta(pagina, ot, ['no'])
    await guardarSinRespuesta(pagina)
    await cambiaOtra(ot, ([planos, corte]) => [planos, { ...corte, peso_pct: 50 }])
    await guardar(pagina)
    const dicho = await desenlace(pagina)
    comprobar(dicho.includes('«Corte» pasó de 35 a 50 %') && dicho.split('«Corte»').length === 2, `sin llegar, ${cual}: el aviso cuenta solo lo de la otra persona («${dicho}»)`)
    await verLaLista(pagina)
    comprobar(anotado.test(await enLaNota(pagina)), `sin llegar, ${cual}: la nota guarda lo escrito («${await enLaNota(pagina)}»)`)
  }
  comprobar(errores.filter((e) => !/ERR_CONNECTION_RESET|Failed to fetch/.test(e)).length === 0, `sin llegar: sin otros errores de consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 4c. La nota dice solo lo que de verdad falta
{
  const { pagina, contexto } = await entrar('diseno')
  const agrega = (ot, nombre) => cambiaOtra(ot, (e) => [...e, { id: crypto.randomUUID(), nombre, area_id: mtz, peso_pct: 5 }])

  // Recargar con el rechazo todavía a la vista no se lleva lo escrito.
  let ot = await ordenConPlanos('21')
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Armado', prd, 20)
  await agrega(ot, 'Corte')
  await guardar(pagina)
  await desenlace(pagina)
  await pagina.reload({ waitUntil: 'load' })
  await nota(pagina).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await enLaNota(pagina)).includes('Agregabas «Armado»'), `recargar antes de tocar el botón conserva lo escrito («${await enLaNota(pagina)}»)`)

  // Lo que faltaba se hizo desde otra pestaña: al ponerse al día, la nota se va sola.
  await cambiaOtra(ot, (e) => [...e, { id: crypto.randomUUID(), nombre: 'armado', area_id: prd, peso_pct: 20 }])
  await pagina.reload({ waitUntil: 'load' })
  await lapizDe(pagina).waitFor({ timeout: 15000 })
  comprobar((await nota(pagina).count()) === 0, `hecho desde otra pestaña, la nota se va (${await enLaNota(pagina)})`)

  // El orden que se cambió también queda anotado, y sigue ahí si se guarda otra cosa.
  ot = await ordenConPlanos('22')
  await agrega(ot, 'Corte')
  await agrega(ot, 'Doblez')
  await abrirFormulario(pagina, ot)
  await formularioDe(pagina).getByRole('button', { name: /^Subir/ }).nth(2).click()
  await sumar(pagina, 'Armado', prd, 20)
  await agrega(ot, 'Biselado')
  await guardar(pagina)
  await desenlace(pagina)
  await verLaLista(pagina)
  comprobar((await enLaNota(pagina)).includes('Cambiabas el orden: «Planos de fabricación», «Doblez», «Corte».'), `el orden queda anotado («${await enLaNota(pagina)}»)`)
  await lapizDe(pagina).click()
  await sumar(pagina, 'Armado', prd, 20)
  await formularioDe(pagina).getByRole('button', { name: /^Subir/ }).nth(4).click()
  await guardar(pagina)
  await desenlace(pagina)
  comprobar(/todavía falta: Cambiabas el orden: «Planos de fabricación», «Doblez», «Corte»\. Quitar/.test(await enLaNota(pagina)), `guardada una parte, con la nueva en medio, falta solo el orden («${await enLaNota(pagina)}»)`)

  // Quitada mientras se guarda, no vuelve con la respuesta.
  await lapizDe(pagina).click()
  await campoDe(pagina, 'peso', 0).fill('30')
  await pagina.route(`**/ordenes/${ot.id}**`, async (ruta) => {
    if (ruta.request().method() === 'POST') await new Promise((listo) => setTimeout(listo, 1500))
    return ruta.continue()
  })
  await guardar(pagina)
  await nota(pagina).getByRole('button', { name: 'Quitar esta nota' }).click()
  comprobar((await desenlace(pagina)) === '' && (await nota(pagina).count()) === 0, 'quitada mientras se guardaba, la nota no vuelve')

  // La etapa nueva puesta entre otras dice su lugar, y sigue faltando si se repite al final.
  ot = await ordenConPlanos('24')
  await agrega(ot, 'Doblez')
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Armado', prd, 20)
  await formularioDe(pagina).getByRole('button', { name: /^Subir/ }).nth(2).click()
  await agrega(ot, 'Biselado')
  await guardar(pagina)
  await desenlace(pagina)
  await verLaLista(pagina)
  comprobar(/Agregabas «Armado», .*Ponías «Armado» antes de «Doblez»\./.test(await enLaNota(pagina)), `la etapa nueva en medio dice su lugar («${await enLaNota(pagina)}»)`)
  await lapizDe(pagina).click()
  await sumar(pagina, 'Armado', prd, 20)
  await guardar(pagina)
  await desenlace(pagina)
  comprobar(/todavía falta: Ponías «Armado» antes de «Doblez»\. Quitar/.test(await enLaNota(pagina)), `repetida al final, falta su lugar («${await enLaNota(pagina)}»)`)
  await lapizDe(pagina).click()
  for (const n of [3, 2]) await formularioDe(pagina).getByRole('button', { name: /^Subir/ }).nth(n).click()
  await guardar(pagina)
  comprobar((await desenlace(pagina)) === '' && (await nota(pagina).count()) === 0, `puesta en su lugar, la nota se va (${await etapasDe(ot)})`)

  // Guardar sin haber cambiado nada: el aviso no promete una nota que no sale.
  await lapizDe(pagina).click()
  await agrega(ot, 'Lijado')
  await guardar(pagina)
  const sinCambios = await desenlace(pagina)
  await verLaLista(pagina)
  comprobar(sinCambios.endsWith('Se agregó «Lijado» (5 %). Mira cómo están ahora.') && (await nota(pagina).count()) === 0, `sin nada propio que repetir, no se promete («${sinCambios}»)`)

  // Sin respuesta y sin señal, cancelar deja la lista de antes: guardar desde ahí no
  // deshace lo que sí entró, sea la misma etapa, otra o una que no está a la vista.
  for (const [cual, prefijo, escribe, despues, quedan, cambio] of [
    ['el mismo peso', '31', () => campoDe(pagina, 'peso', 0).fill('45'), () => campoDe(pagina, 'peso', 0).fill('48'), 'Planos de fabricación 45', '«Planos de fabricación» pasó de 40 a 45 %'],
    ['otra etapa', '32', () => campoDe(pagina, 'peso', 0).fill('45'), () => sumar(pagina, 'Pintura', prd, 10), 'Planos de fabricación 45', '«Planos de fabricación» pasó de 40 a 45 %'],
    ['una que no se ve', '33', () => sumar(pagina, 'Corte', mtz, 35), () => campoDe(pagina, 'peso', 0).fill('45'), 'Planos de fabricación 40, Corte 35', 'Se agregó «Corte» (35 %)'],
  ]) {
    ot = await ordenConPlanos(prefijo)
    await abrirFormulario(pagina, ot)
    await escribe()
    await sinRespuesta(pagina, ot, ['entra'])
    await pagina.route('**/auth/sesion?comprobar', (ruta) => ruta.fulfill({ status: 503 }))
    await guardarSinRespuesta(pagina)
    await formularioDe(pagina).getByRole('button', { name: 'Cancelar' }).click()
    await lapizDe(pagina).click()
    await formularioDe(pagina).waitFor({ timeout: 15000 })
    const antes = `${await campoDe(pagina, 'peso', 0).inputValue()} con ${await formularioDe(pagina).locator('input[id^="nombre-"]').count()}`
    await despues()
    await guardar(pagina)
    const dicho = await desenlace(pagina)
    await pagina.unroute('**/auth/sesion?comprobar')
    comprobar(antes === '40 con 1' && dicho.includes(cambio) && (await etapasDe(ot)) === quedan, `cancelado sin señal y corregido ${cual}: no deshace lo que entró (${await etapasDe(ot)}; se abrió con ${antes}; «${dicho}»)`)
  }

  // Con señal, cancelar pone la lista al día.
  ot = await ordenConPlanos('34')
  await abrirFormulario(pagina, ot)
  await sumar(pagina, 'Corte', mtz, 35)
  await sinRespuesta(pagina, ot, ['entra'])
  await pagina.route('**/auth/sesion?comprobar', (ruta) => ruta.fulfill({ status: 503 }))
  await guardarSinRespuesta(pagina)
  await pagina.unroute('**/auth/sesion?comprobar')
  await formularioDe(pagina).getByRole('button', { name: 'Cancelar' }).click()
  await pagina.locator('li[id^="etapa-"]').filter({ hasText: 'Corte' }).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await enLaLista(pagina)).includes('Corte'), `cancelado con señal, la lista ya trae lo que entró (${await enLaLista(pagina)})`)
  await contexto.close()
}

// ------------------------------------------------ 5. Otra marca
const codigo = `QA_EDP_${sello}`
const und = (await uno(`select id from public.unidades_medida where codigo = 'UND'`)).id
const cat = (await uno(`select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)).id
const material = {}
for (const [clave, nombre] of [['plancha', `Plancha LAF 2 mm QA ${sello}`], ['otra', `Plancha LAF 2 mm importada QA ${sello}`], ['disco', `Disco de corte QA ${sello}`], ['pintura', `Pintura base QA ${sello}`], ['gris', `Pintura base gris QA ${sello}`]]) {
  material[clave] = await uno(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo)
     values ($1, $2, $3, $4, false, true) returning id, codigo, descripcion`,
    [`QA-EDP-${sello}-${clave.slice(0, 2).toUpperCase()}`, nombre, cat, und],
  )
}
await como('diseno', 'select public.guardar_material_codigo(null, $1, $2, 7, null, null)', [codigo, material.plancha.id])
await como('diseno', 'select public.guardar_material_codigo(null, $1, $2, 2, null, null)', [codigo, material.disco.id])
await como('diseno', 'select public.guardar_material_codigo(null, $1, $2, 6, null, null)', [codigo, material.pintura.id])
const rq = await nuevoId()
await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Trabajo de prueba del banco', null, $4::jsonb)`, [
  rq, mtz, codigo, JSON.stringify([{ material_id: material.plancha.id, cantidad: 7 }, { material_id: material.pintura.id, cantidad: 6 }]),
])
await como('almacen', 'select public.rq_revisar_stock($1, $2::jsonb, null)', [rq, JSON.stringify([{ item: 1, en_stock: 0 }, { item: 2, en_stock: 0 }])])
const proveedor = (
  await uno(
    `insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
     select n::text, 'PROVEEDOR DE PRUEBA QA ETAPAS', 'Av. Argentina 457, Lima', '999 333 447'
       from generate_series(20999712000::bigint, 20999712099::bigint) n where public.ruc_es_valido(n::text) limit 1
     on conflict (tipo_documento, numero_documento) do update set activo = true returning id`,
  )
).id
const oc = await nuevoId()
const insumos = (await consulta('select id from public.requerimiento_lineas where requerimiento_id = $1 order by item', [rq])).map((i) => i.id)
await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, null, null, 'CONTADO', 0, 'PEN', true)`, [
  oc,
  JSON.stringify([
    { material_id: material.otra.id, cantidad: 7, precio: 10, insumos: [insumos[0]] },
    { material_id: material.gris.id, cantidad: 2, precio: 10, insumos: [insumos[1]] },
  ]),
  proveedor,
])

// El reemplazo que también está en la lista de Diseño: el tubo va todo por el codo, el
// perfil es suyo y del ángulo, y el sellador se reparte con decimales entre dos códigos.
const conDecimales = `${codigo}_B`
const deOtroCodigo = `${codigo}_C`
for (const [clave, nombre] of [['tubo', 'Tubo redondo'], ['codo', 'Codo de tubo'], ['perfil', 'Perfil en C'], ['zeta', 'Ángulo en L'], ['lamina', 'Lámina de jebe'], ['remache', 'Remache pop'], ['sellador', 'Sellador gris']]) {
  material[clave] = await uno(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo)
     values ($1, $2, $3, $4, false, true) returning id, codigo, descripcion`,
    [`QA-EDP-${sello}-${clave.slice(0, 3).toUpperCase()}`, `${nombre} QA ${sello}`, cat, und],
  )
}
async function pedir(suCodigo, lista, pide) {
  for (const [clave, n] of Object.entries(lista)) await como('diseno', 'select public.guardar_material_codigo(null, $1, $2, $3, null, null)', [suCodigo, material[clave].id, n])
  const suRq = await nuevoId()
  await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Trabajo de prueba del banco', null, $4::jsonb)`, [
    suRq, mtz, suCodigo, JSON.stringify(pide.map((clave) => ({ material_id: material[clave].id, cantidad: lista[clave] }))),
  ])
  await como('almacen', 'select public.rq_revisar_stock($1, $2::jsonb, null)', [suRq, JSON.stringify(pide.map((_, i) => ({ item: i + 1, en_stock: 0 })))])
  const lineas = (await consulta('select id from public.requerimiento_lineas where requerimiento_id = $1 order by item', [suRq])).map((l) => l.id)
  return Object.fromEntries(pide.map((clave, i) => [clave, lineas[i]]))
}
const enB = await pedir(conDecimales, { tubo: 4, codo: 3, perfil: 5, zeta: 2, lamina: 1, remache: 1 }, ['codo', 'perfil', 'zeta', 'lamina', 'remache'])
const enC = await pedir(deOtroCodigo, { lamina: 2, remache: 2 }, ['lamina', 'remache'])
for (const compra of [
  [['tubo', 3, [enB.codo]], ['perfil', 7, [enB.perfil, enB.zeta]], ['sellador', 10, [enB.lamina, enC.lamina]]],
  [['sellador', 10, [enB.remache, enC.remache]]],
]) {
  await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, null, null, 'CONTADO', 0, 'PEN', true)`, [
    await nuevoId(), JSON.stringify(compra.map(([clave, n, de]) => ({ material_id: material[clave].id, cantidad: n, precio: 10, insumos: de }))), proveedor,
  ])
}

// En cadena y cruzados: lo que se pidió ya está cubierto por otro, aunque a la vez cubra a un
// tercero. Con un nombre largo sin espacios, como llegan del proveedor.
const enCadena = `${codigo}_D`
for (const [clave, nombre] of [['cable', 'Cable 14 AWG'], ['cable12', 'Cable 12 AWG'], ['cable10', 'Cable 10 AWG'], ['faro', 'Faro LED'], ['halogeno', 'Faro halógeno'], ['esmeril', 'Esmeril/Amoladora-Angular-1500W-11000RPM-DWF4314-B2'], ['esmeril2', 'Esmeril/Amoladora-Angular-1400W-GWS14-125-Profesional']]) {
  material[clave] = await uno(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo)
     values ($1, $2, $3, $4, false, true) returning id, codigo, descripcion`,
    [`QA-EDP-${sello}-${clave.toUpperCase()}`, `${nombre} QA ${sello}`, cat, und],
  )
}
const enD = await pedir(enCadena, { cable: 4, cable12: 3, faro: 2, halogeno: 2, esmeril: 1 }, ['cable', 'cable12', 'faro', 'halogeno', 'esmeril'])
await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, null, null, 'CONTADO', 0, 'PEN', true)`, [
  await nuevoId(),
  JSON.stringify([['cable12', 4, 'cable'], ['cable10', 3, 'cable12'], ['halogeno', 2, 'faro'], ['faro', 2, 'halogeno'], ['esmeril2', 1, 'esmeril']]
    .map(([clave, n, por]) => ({ material_id: material[clave].id, cantidad: n, precio: 10, insumos: [enD[por]] }))),
  proveedor,
])

/** Las filas de la comparación, en su orden: el código del material y su texto. */
const filas = (pagina) =>
  pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((tr) => ({ material: tr.dataset.material, texto: tr.innerText.replace(/\s+/g, ' ').trim() })))
const PANTALLAS = [['diseno', '/diseno/codigo'], ['gerencia', '/codigos-internos/detalle']]
const enMateriales = (ruta, suCodigo = codigo) => `${ruta}?${new URLSearchParams({ codigo: suCodigo, vista: 'materiales' })}`
/** Cuánto se sale la tabla de su caja. */
const seSale = (pagina) => pagina.locator('table').filter({ has: pagina.locator('tr[data-material]') }).evaluate((t) => t.parentElement.scrollWidth - t.parentElement.clientWidth)
for (const ancho of [1440, 390]) {
  await Promise.all(PANTALLAS.map(async ([quien, ruta]) => {
    const { pagina, contexto, errores } = await entrar(quien, ancho)
    await ir(pagina, enMateriales(ruta))
    const lista = await filas(pagina)
    const i = lista.findIndex((f) => f.material === material.plancha.codigo)
    const pedida = lista[i]?.texto ?? ''
    const puesta = lista[i + 1]
    comprobar(pedida.includes('Con reemplazo') && !pedida.includes('Sin pedir'), `${quien} a ${ancho}: lo pedido dice «Con reemplazo», no «Sin pedir» (${pedida})`)
    comprobar(pedida.includes(`En su lugar: 7 UND de «${material.otra.descripcion}».`), `${quien} a ${ancho}: y dice qué se compró en su lugar y cuánto`)
    comprobar(
      puesta?.material === material.otra.codigo && puesta.texto.includes('Reemplazo') && !puesta.texto.includes('Fuera de la lista'),
      `${quien} a ${ancho}: justo debajo, la otra marca, «Reemplazo» (${puesta?.texto})`,
    )
    // En el teléfono la fila de arriba ya lo nombra: no se repite.
    comprobar((puesta?.texto ?? '').includes(`En lugar de «${material.plancha.descripcion}».`) === (ancho >= 640), `${quien} a ${ancho}: «En lugar de…» va ${ancho >= 640 ? 'en su fila' : 'solo una vez'}`)
    const pintura = lista.find((f) => f.material === material.pintura.codigo)?.texto ?? ''
    comprobar(pintura.includes('Con reemplazo') && pintura.includes(`En su lugar: 2 UND de «${material.gris.descripcion}».`), `${quien} a ${ancho}: el reemplazo que no alcanza dice cuánto es: 2 de 6 (${pintura})`)
    comprobar(/\b7\b/.test(puesta?.texto.replace(material.otra.descripcion, '').replace(material.plancha.descripcion, '') ?? ''), `${quien} a ${ancho}: con sus 7 compradas`)
    comprobar(lista.find((f) => f.material === material.disco.codigo)?.texto.includes('Sin pedir'), `${quien} a ${ancho}: lo que nadie pidió sigue «Sin pedir»`)
    comprobar((await desborda(pagina)) <= 0, `${quien} a ${ancho}: la pantalla no se desliza de costado`)
    comprobar(errores.length === 0, `sin errores de consola como ${quien} a ${ancho} ${errores.join(' | ')}`)
    await capturar(pagina, `4-otra-marca-${quien}-${ancho}`)
    const tarjeta = pagina.locator('div').filter({ has: pagina.locator('tr[data-material]') }).filter({ hasText: 'contra lo comprado y lo salido' }).last()
    await capturarParte(tarjeta, `4-otra-marca-${quien}-${ancho}-tarjeta`)

    await ir(pagina, enMateriales(ruta, conDecimales))
    const suyas = await filas(pagina)
    const de = (clave) => suyas.find((f) => f.material === material[clave].codigo)?.texto ?? ''
    comprobar(
      de('tubo').includes('Solo reemplazo') && de('tubo').includes(`En lugar de «${material.codo.descripcion}». Lo que Diseño puso de este todavía no se compra.`) && de('tubo').includes('0 %'),
      `${quien} a ${ancho}: el de la lista comprado solo por otro dice que lo suyo falta (${de('tubo')})`,
    )
    comprobar(de('perfil').includes('También reemplaza') && de('perfil').includes(`2 UND van en lugar de «${material.zeta.descripcion}».`) && de('perfil').includes('100 %'), `${quien} a ${ancho}: el comprado para los dos dice cuánto va por el otro (${de('perfil')})`)
    comprobar(
      de('sellador').includes('Reemplazo') && !de('sellador').includes('Fuera de la lista') && de('sellador').includes('En lugar de «') && de('sellador').includes('6.667'),
      `${quien} a ${ancho}: repartido con decimales, sigue siendo «Reemplazo» (${de('sellador')})`,
    )
    comprobar((await seSale(pagina)) <= 0, `${quien} a ${ancho}: la tabla cabe entera, con «Salió» a la vista (se sale ${await seSale(pagina)} px)`)
    comprobar(errores.length === 0, `sin errores de consola como ${quien} a ${ancho} en el segundo código ${errores.join(' | ')}`)
    await capturarParte(tarjeta, `4-solo-reemplazo-${quien}-${ancho}-tarjeta`)

    await ir(pagina, enMateriales(ruta, enCadena))
    const enlazadas = await filas(pagina)
    for (const clave of ['cable', 'cable12', 'faro', 'halogeno', 'esmeril']) {
      const texto = enlazadas.find((f) => f.material === material[clave].codigo)?.texto ?? ''
      comprobar(texto.includes('Con reemplazo') && !texto.includes('todavía no se compra') && !texto.includes('Sin pedir'), `${quien} a ${ancho}: en cadena o cruzado, lo pedido está cubierto (${texto})`)
    }
    comprobar((await seSale(pagina)) <= 0, `${quien} a ${ancho}: con nombres largos la tabla cabe entera (se sale ${await seSale(pagina)} px)`)
    await capturarParte(tarjeta, `4-en-cadena-${quien}-${ancho}-tarjeta`)
    await contexto.close()
  }))
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} falla(s):\n - ${fallas.join('\n - ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
