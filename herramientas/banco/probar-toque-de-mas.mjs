/**
 * Un toque de más no aprueba la compra siguiente (supervisión del 23/12/2026,
 * punto 10). En Aprobación de compras, la tarjeta aprobada se iba sola antes de
 * un segundo, sin decir nada, y la siguiente subía con «Aprobar» debajo del dedo.
 * Con el dedo de verdad (toques por coordenadas, en un teléfono) y la cuenta de
 * Gerencia:
 *
 *   1. Dos toques en el MISMO punto, el segundo a 0,6 s, a 1,2 s y apenas la
 *      pantalla se pone al día: en la base queda aprobada una sola.
 *   2. La aprobada se queda en su sitio, dice cómo quedó y toma el cursor; la
 *      siguiente no se mueve, y su «Aprobar» sirve.
 *   3. Tres seguidas, cada una en su botón, entran las tres.
 *   4. «Rechazar» termina con el cursor en lo que quedó, no perdido en la página,
 *      y la siguiente no se mueve.
 *   5. Logística le sube el precio a una aprobada antes que otras dos: al ponerse al
 *      día, con dos toques en la siguiente, se aprueba una sola, la lista sigue en
 *      el orden que estaba y la que volvió está en su sitio con el monto nuevo y CON
 *      sus botones, y dice que ya se había aprobado. La base la trae al final, y
 *      arrastraba a las ya decididas.
 *      Y si el precio sube con otra aprobación todavía en camino, la pantalla nunca
 *      llega a verla sin esperar: igual vuelve con sus botones. La que además volvió a
 *      aprobar otra persona dice que lo que se ve es de antes.
 *   6. Escribir en otra tarjeta mientras la respuesta llega: ni se pierde una
 *      letra ni salta la página.
 *   7. La OS sin la cuenta del proveedor: aprobada, ya no dice «puedes aprobarla», y
 *      la siguiente no sube aunque se vayan el motivo y sus dos botones. Al girar el
 *      teléfono, ese lugar guardado se suelta.
 *   8. Con el teclado: dos Enter aprueban una y Tab llega a la siguiente.
 *   9. Si la base la rechaza, siguen los botones y el rojo.
 *  10. Aprobada y anulada en la misma pantalla: la tarjeta dice «Anulada», no que
 *      quien la emitió recibe el aviso. Y la que decide otra persona se queda en su
 *      sitio y dice cómo quedó.
 *  11. La última: lo que quedó y, debajo, «Nada espera aprobación». Al volver a
 *      entrar, lo decidido ya no está arriba.
 *  12. Logística anula una OS que espera mientras Gerencia aprueba la de abajo, con la
 *      lista arriba y sin que el navegador sujete la página (como Safari): la anulada
 *      se queda en su sitio y lo dice, y dos toques aprueban una sola. En «Decididas»
 *      sale con quién la anuló y por qué, también la que ya estaba aprobada.
 *  13. Logística le sube el precio a una que todavía espera y la aprueba otra persona:
 *      la tarjeta, que muestra lo de antes, no lo da por aprobado en verde. Lo que otra
 *      persona decidió no le quita el cursor a lo que se acaba de decidir con el teclado.
 *      La que vuelve a esperar no trae la ventana de «Rechazar» que quedó a medias.
 *      Al volver tras un rato en otra aplicación, la lista no se mueve. Logística, que
 *      la mira sin decidir, lee lo mismo.
 *
 * Solo en el banco. Prende la regla de aprobación y la deja como estaba; aparta
 * las compras que otras pruebas dejaron esperando y las devuelve al final.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHO (390 o 1440; y 360: ahí las insignias de cada
 * tarjeta ocupan dos renglones, y al decidirla quedan en uno).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHO = Number(process.env.ANCHO ?? 390)
const TELEFONO = ANCHO <= 480
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const SUFIJO = Date.now().toString(36).toUpperCase().slice(-5)

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]

const fallas = []
const errores = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const correoDe = (puesto) => `${puesto}.local@metalwork.test`
const idDe = async (puesto) => (await uno('select id from public.usuarios where correo = $1', [correoDe(puesto)]))?.id

/** Lo que hace un puesto por la API, con su sesión y el rol `authenticated`, y queda hecho. */
async function comoPuesto(puesto, ...sentencias) {
  const id = await idDe(puesto)
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
    )
    await base.query('set local role authenticated')
    let filas = []
    for (const [sql, valores] of sentencias) filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------ armazón
const regla = await uno('select activa, monto_desde, rol_aprobador_id from public.regla_aprobacion_compras')
const gerente = await uno(`select id from public.roles where codigo = 'GERENTE'`)
await comoPuesto('gerencia', [`select public.fijar_regla_aprobacion_compras(true, 1, $1)`, [gerente.id]])

/**
 * Lo que otras pruebas dejaron esperando, fuera de la bandeja mientras corre esta:
 * sin disparadores y solo su estado, que vuelve al final. La OS no puede quedar
 * «no requerida»: pasa por aprobada.
 */
const apartadas = { compras: [], servicios: [] }
async function sinDisparadores(sql, valores) {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    const filas = await consulta(sql, valores)
    await base.query('commit')
    return filas.map((f) => f.id)
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
async function apartarLasAjenas(mias) {
  apartadas.compras = await sinDisparadores(
    `update public.ordenes_compra_materiales set aprobacion = 'NO_REQUERIDA' where aprobacion = 'POR_APROBAR' and id <> all($1::uuid[]) returning id`,
    [mias],
  )
  apartadas.servicios = await sinDisparadores(
    `update public.ordenes_servicio set aprobacion = 'APROBADA', aprobado_por = $2, aprobado_en = now()
      where aprobacion = 'POR_APROBAR' and estado = 'EMITIDA' and id <> all($1::uuid[]) returning id`,
    [mias, await idDe('gerencia')],
  )
}
async function devolverLasAjenas() {
  await sinDisparadores(`update public.ordenes_compra_materiales set aprobacion = 'POR_APROBAR' where id = any($1::uuid[]) returning id`, [apartadas.compras])
  await sinDisparadores(
    `update public.ordenes_servicio set aprobacion = 'POR_APROBAR', aprobado_por = null, aprobado_en = null where id = any($1::uuid[]) returning id`,
    [apartadas.servicios],
  )
}

const ruc = () =>
  uno(
    `select n from (select '205996' || lpad(i::text, 4, '0') || d as n from generate_series(0, 400) i, generate_series(0, 9) d) x
      where public.ruc_es_valido(n) and not exists (select 1 from public.proveedores p where p.numero_documento = n) order by random() limit 1`,
  )
async function proveedorNuevo(nombre, conCuenta) {
  const { n } = await ruc()
  const { id } = await uno(`insert into public.proveedores (numero_documento, razon_social) values ($1, $2) returning id`, [n, nombre])
  if (conCuenta) {
    await consulta(`insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular) values ($1, 'BCP', $2, $3)`, [id, `191${Date.now()}`.slice(0, 13), nombre])
  }
  return id
}
const conCuenta = await proveedorNuevo(`PROVEEDOR DEL TOQUE ${SUFIJO}`, true)
const sinCuenta = await proveedorNuevo(`PROVEEDOR DEL TOQUE SIN CUENTA ${SUFIJO}`, false)
// Un insumo distinto en cada una: con el mismo, cada tarjeta nombraba a las otras y medía 1 500 px.
const materiales = await consulta(`select id from public.materiales where activo and not coalesce(unidad_pendiente, false) order by codigo offset 60 limit 21`)
const area = await uno(`select id from public.areas where codigo = 'ACB'`)

async function compra(ref, material) {
  const { id } = (
    await comoPuesto('logistica', [
      `select public.emitir_compra_directa(gen_random_uuid(), $1, $2, 'Reposición del almacén, prueba del toque de más', $3::jsonb,
                                           current_date + 5, 'CONTADO', 0, 'PEN', true, 'PLANTA') as id`,
      [conCuenta, `COT-${SUFIJO}-${ref}`, JSON.stringify([{ material_id: material, cantidad: 2, precio: '25.00', con_igv: false }])],
    ])
  )[0]
  return { tabla: 'ordenes_compra_materiales', fila: `OC-${id}`, ...(await uno('select id, numero from public.ordenes_compra_materiales where id = $1', [id])) }
}
async function servicio(proveedor, codigo) {
  const { id } = (
    await comoPuesto('logistica', [
      `select public.emitir_orden_servicio(gen_random_uuid(), $1, null, $2, $3, 'Arenado y fondo del chasis completo', null, null, null, 'PEN', 1000,
                                           'CONTADO', 0, 'NO_SUJETA', 'El proveedor no cobra IGV') as id`,
      [proveedor, area.id, codigo],
    ])
  )[0]
  return { tabla: 'ordenes_servicio', fila: `OS-${id}`, ...(await uno('select id, numero from public.ordenes_servicio where id = $1', [id])) }
}
const oc = []
for (let i = 1; i <= 20; i += 1) oc.push(await compra(String(i), materiales[i - 1].id))
const os = await servicio(sinCuenta, `QTM_${SUFIJO}_26/01`)
const ultima = await compra('ULTIMA', materiales[20].id)
console.log(`Sembradas de la ${oc[0].numero} a la ${ultima.numero}, y la ${os.numero} de un proveedor sin cuenta`)

// ------------------------------------------------ navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function abrirNavegador() {
  const contexto = await navegador.newContext({
    viewport: { width: ANCHO, height: TELEFONO ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: TELEFONO,
    isMobile: TELEFONO,
    timezoneId: 'America/Lima',
  })
  const nueva = await contexto.newPage()
  nueva.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  nueva.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
  return nueva
}
const pagina = await abrirNavegador()
async function entrar(enQue, puesto) {
  await enQue.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await enQue.fill('input[type="email"]', correoDe(puesto))
  await enQue.fill('input[type="password"]', CLAVE)
  await Promise.all([enQue.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), enQue.click('button[type="submit"]')])
  if (enQue.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
}

async function abrir() {
  await pagina.goto(`${BASE}/compras/aprobacion`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}
async function hasta(leer, listo, ms = 15000) {
  const limite = Date.now() + ms
  for (;;) {
    const v = await leer()
    if (listo(v) || Date.now() > limite) return v
    await new Promise((r) => setTimeout(r, 100))
  }
}
/** Pasar a otra aplicación y volver a los `ms`, como lo ve la página. */
const fuera = (enQue, ms) =>
  enQue.evaluate((rato) => {
    const poner = (v) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    poner('hidden')
    const deVerdad = Date.now
    Date.now = () => deVerdad() + rato
    poner('visible')
  }, ms)
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
/** Logística le cambia el precio, con su sesión. */
async function precio(o, nuevo) {
  const linea = await uno('select id from public.orden_compra_material_detalles where orden_compra_id = $1', [o.id])
  await comoPuesto('logistica', [
    `select public.corregir_orden_compra(gen_random_uuid(), $1, 'El proveedor cambió el precio', null, null, $2::jsonb)`,
    [o.id, JSON.stringify({ lineas: [{ detalle_id: linea.id, precio_unitario: nuevo }] })],
  ])
}
const estado = async (o) => (await uno(`select aprobacion from public.${o.tabla} where id = $1`, [o.id])).aprobacion
const decidida = (o, cual) => hasta(() => estado(o), (e) => e === cual)
const tarjeta = (o) => pagina.locator(`[id="${o.fila}"]`)
const aprobar = (o) => pagina.locator(`[data-aprobar="${o.numero}"]`)
const loQueQuedo = (o) => pagina.locator(`[data-decidida="${o.numero}"]`)
const punto = (x, y) => (TELEFONO ? pagina.touchscreen.tap(x, y) : pagina.mouse.click(x, y))
const cuantas = async (estadoDe) => {
  let n = 0
  for (const o of [...oc, os, ultima]) if ((await estado(o)) === estadoDe) n += 1
  return n
}
/** El centro de «Aprobar» de esa tarjeta, ya a la vista a media pantalla. */
async function centro(o) {
  await aprobar(o).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await esperar(150)
  const c = await aprobar(o).boundingBox()
  return [c.x + c.width / 2, c.y + c.height / 2]
}
const arribaDe = (o) => tarjeta(o).evaluate((e) => Math.round(e.getBoundingClientRect().top)).catch(() => null)
/** El orden de las tarjetas, como se leen. */
const enPantalla = () => pagina.locator('[id^="OC-"], [id^="OS-"]').evaluateAll((es) => es.map((e) => e.id).join(' '))
/** Dos toques en el mismo punto, el segundo apenas la pantalla se pone al día. */
async function dosToques(o) {
  const [x, y] = await centro(o)
  const habia = await porAprobar()
  await punto(x, y)
  await hasta(porAprobar, (n) => n !== habia)
  await punto(x, y)
  await esperar(3500)
}
const seMovio = (antes, ahora) => antes === null || ahora === null || Math.abs(ahora - antes) > 2
/** A la vista y con el cursor: ni debajo de la barra de arriba ni de la del teléfono. */
const conElCursor = (o) =>
  hasta(
    () =>
      loQueQuedo(o)
        .locator('[role="status"]')
        .evaluate((e) => {
          const c = e.getBoundingClientRect()
          const alli = document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2)
          return e === document.activeElement && (e === alli || e.contains(alli))
        }, null, { timeout: 500 })
        .catch(() => false),
    (v) => v,
    5000,
  )
/** Que la página ya volvió con lo decidido: «Por aprobar (N)» bajó. */
const porAprobar = async () => Number((await pagina.locator('h2', { hasText: 'Por aprobar' }).innerText()).match(/\((\d+)\)/)?.[1])

try {
  await apartarLasAjenas([...oc, os, ultima].map((o) => o.id))
  await entrar(pagina, 'gerencia')

  // ---------------------------------------------- 1 y 2. Dos toques en el mismo punto
  await abrir()
  comprobar((await porAprobar()) === oc.length + 2, `Gerencia ve las ${oc.length + 2} que esperan`)
  for (const [i, pausa] of [[0, 600], [2, 1200], [13, null]]) {
    const [x, y] = await centro(oc[i])
    const antes = [await arribaDe(oc[i]), await arribaDe(oc[i + 1])]
    const habia = [await cuantas('APROBADA'), await porAprobar()]
    await punto(x, y)
    // El peor momento: recién puesta al día la pantalla, con el dedo todavía encima.
    if (pausa === null) await hasta(porAprobar, (n) => n < habia[1])
    else await esperar(pausa)
    await punto(x, y)
    // Lo que tarde el segundo toque en llegar a la base, si llega.
    await esperar(3500)
    const cuando = pausa === null ? 'apenas la pantalla se pone al día' : `a ${pausa / 1000} s`
    const aprobadas = (await cuantas('APROBADA')) - habia[0]
    comprobar(aprobadas === 1, `dos toques en el mismo punto, el segundo ${cuando}: se aprueba una sola (${aprobadas})`)
    const dice = limpio(await loQueQuedo(oc[i]).innerText({ timeout: 2000 }).catch(() => ''))
    comprobar(dice === `${oc[i].numero}: Aprobada. Quien la emitió recibe el aviso.`, `la tarjeta dice cómo quedó («${dice}»)`)
    comprobar(await conElCursor(oc[i]), 'a la vista y con el cursor')
    const ahora = [await arribaDe(oc[i]), await arribaDe(oc[i + 1])]
    comprobar(antes.every((a, k) => a !== null && ahora[k] !== null && Math.abs(ahora[k] - a) <= 2), `y ni ella ni la siguiente se movieron (${antes.join(' y ')} → ${ahora.join(' y ')} px)`)
    if (i === 0) {
      const cabecera = limpio(await tarjeta(oc[i]).innerText({ timeout: 2000 }).catch(() => ''))
      comprobar(/\bAprobada\b/.test(cabecera) && !cabecera.includes('Por aprobar'), 'la cabecera dice «Aprobada» y ya no «Por aprobar»')
      await pagina.screenshot({ path: `${CAPTURAS}/toque-aprobada-${ANCHO}.png` })
    }
  }

  // ---------------------------------------------- 3. Tres seguidas, cada una en su botón
  for (const o of [oc[4], oc[5], oc[6]]) await punto(...(await centro(o)))
  for (const o of [oc[4], oc[5], oc[6]]) comprobar((await decidida(o, 'APROBADA')) === 'APROBADA', `tres seguidas, cada una en su botón: entra la ${o.numero}`)
  comprobar(await hasta(async () => (await loQueQuedo(oc[4]).count()) + (await loQueQuedo(oc[5]).count()) + (await loQueQuedo(oc[6]).count()), (n) => n === 3).then((n) => n === 3), 'y las tres dicen cómo quedaron')
  comprobar(await conElCursor(oc[6]), 'con el cursor en la última')

  // ---------------------------------------------- 4. Rechazar
  await tarjeta(oc[7]).getByRole('button', { name: 'Rechazar', exact: true }).click()
  const bajoLaRechazada = await arribaDe(oc[8])
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.locator('textarea[name="motivo"]').fill('El precio está por encima de la última compra')
  await ventana.getByRole('button', { name: 'Rechazar', exact: true }).click()
  comprobar((await decidida(oc[7], 'RECHAZADA')) === 'RECHAZADA', `la ${oc[7].numero} se rechaza con su motivo`)
  comprobar(await conElCursor(oc[7]), 'y el cursor termina en lo que quedó, no perdido en la página')
  const rechazada = limpio(await tarjeta(oc[7]).innerText())
  comprobar(/\bRechazada\b/.test(rechazada) && rechazada.includes('Quien la emitió recibe el motivo'), 'la tarjeta dice «Rechazada» y que el motivo le llega a quien la emitió')
  await esperar(1500)
  const bajoLaRechazada2 = await arribaDe(oc[8])
  comprobar(!seMovio(bajoLaRechazada, bajoLaRechazada2), `y la siguiente no se movió (${bajoLaRechazada} → ${bajoLaRechazada2} px)`)
  await pagina.screenshot({ path: `${CAPTURAS}/toque-rechazada-${ANCHO}.png` })

  // ---------------------------------------------- 5. Aprobada, y Logística le sube el precio
  // Con otras dos aprobadas detrás: son las que la que vuelve se llevaba al final.
  for (const o of [oc[8], oc[15], oc[16]]) {
    await punto(...(await centro(o)))
    await decidida(o, 'APROBADA')
    await loQueQuedo(o).waitFor({ timeout: 10000 })
  }
  const quedan = await cuantas('POR_APROBAR')
  await hasta(porAprobar, (n) => n === quedan)
  await precio(oc[8], 45)
  comprobar((await estado(oc[8])) === 'POR_APROBAR', 'Logística le sube el precio a la recién aprobada: vuelve a esperar')
  comprobar((await loQueQuedo(oc[8]).count()) === 1, 'la pantalla todavía no se entera, y sigue diciendo cómo quedó')
  // Se pone al día con lo que siga: aprobar otra, con un toque de más.
  const orden = await enPantalla()
  const habiaAprobadas = await cuantas('APROBADA')
  await centro(oc[9])
  const vecinas = [await arribaDe(oc[8]), await arribaDe(oc[10])]
  await dosToques(oc[9])
  comprobar((await estado(oc[9])) === 'APROBADA' && (await cuantas('APROBADA')) === habiaAprobadas + 1, 'dos toques en la siguiente mientras la otra vuelve: se aprueba una sola')
  comprobar((await enPantalla()) === orden, 'la lista sigue en el orden que estaba')
  const vecinas2 = [await arribaDe(oc[8]), await arribaDe(oc[10])]
  comprobar(!seMovio(vecinas[1], vecinas2[1]), `y la de abajo no se movió (${vecinas.join(' y ')} → ${vecinas2.join(' y ')} px)`)
  await aprobar(oc[8]).waitFor({ timeout: 15000 }).catch(() => {})
  const vuelve = limpio(await tarjeta(oc[8]).innerText())
  comprobar(/90[.,]00/.test(vuelve) && vuelve.includes('Por aprobar') && (await aprobar(oc[8]).count()) === 1 && (await loQueQuedo(oc[8]).count()) === 0,
    'al ponerse al día vuelve con el monto nuevo, por aprobar y con sus botones')
  comprobar(vuelve.includes('La aprobaste y después cambió: vuelve a esperar.') && !limpio(await tarjeta(oc[11]).innerText()).includes('La aprobaste'),
    'y dice que la había aprobado y cambió; la que nunca se decidió, no')
  await centro(oc[8])
  await pagina.screenshot({ path: `${CAPTURAS}/toque-vuelve-a-esperar-${ANCHO}.png` })
  await punto(...(await centro(oc[8])))
  comprobar((await decidida(oc[8], 'APROBADA')) === 'APROBADA', 'y se aprueba otra vez')
  await loQueQuedo(oc[8]).waitFor({ timeout: 10000 })

  // Lo mismo con la siguiente aprobación todavía en camino: la pantalla pasa de la lista
  // vieja a la nueva sin haber visto ninguna donde esa compra no esperara.
  {
    let soltar = () => {}
    let retener = null
    const esAccion = (q) => q.method() === 'POST' && Boolean(q.headers()['next-action'])
    await pagina.route('**/compras/aprobacion*', async (ruta) => {
      if (retener && esAccion(ruta.request())) {
        retener = null
        await new Promise((listo) => (soltar = listo))
      }
      await ruta.continue().catch(() => {})
    })
    await punto(...(await centro(oc[17])))
    await loQueQuedo(oc[17]).waitFor({ timeout: 10000 })
    const b = await centro(oc[18])
    retener = true
    await punto(...b)
    await hasta(() => retener === null, (v) => v, 5000)
    await precio(oc[17], 60)
    comprobar((await estado(oc[17])) === 'POR_APROBAR' && (await loQueQuedo(oc[17]).count()) === 1, 'el precio de la recién aprobada sube con la siguiente en camino')
    soltar()
    await decidida(oc[18], 'APROBADA')
    await loQueQuedo(oc[18]).waitFor({ timeout: 10000 })
    await aprobar(oc[17]).waitFor({ timeout: 10000 }).catch(() => {})
    const dice = limpio(await tarjeta(oc[17]).innerText())
    comprobar(/120[.,]00/.test(dice) && dice.includes('Por aprobar') && (await aprobar(oc[17]).count()) === 1 && (await loQueQuedo(oc[17]).count()) === 0,
      'y vuelve con el monto nuevo y sus botones, sin recargar')
    // La que recupera sus botones no toma toques por un segundo: el que ya venía no la aprueba con otro monto.
    await esperar(1100)
    await punto(...(await centro(oc[17])))
    comprobar((await decidida(oc[17], 'APROBADA')) === 'APROBADA', 'y se aprueba por lo que ahora vale')
    await loQueQuedo(oc[17]).waitFor({ timeout: 10000 })
    // Sube otra vez y la aprueba otra persona de Gerencia: esta pantalla no vio ese monto.
    await hasta(porAprobar, async (n) => n === (await cuantas('POR_APROBAR')))
    await precio(oc[17], 90)
    await comoPuesto('gerencia', [`select public.aprobar_compra($1)`, [oc[17].id]])
    const c = await centro(oc[19])
    const bajoLaQueCambio = await arribaDe(oc[19])
    await punto(...c)
    await decidida(oc[19], 'APROBADA')
    const ajena = await hasta(async () => limpio(await tarjeta(oc[17]).innerText()), (t) => t.includes('cambió y'))
    comprobar(ajena.includes(`${oc[17].numero}: cambió y ahora está aprobada. Mira cómo quedó en «Decididas».`), 'la que cambió y aprobó otra persona dice que lo que se ve es de antes')
    const bajoLaQueCambio2 = await arribaDe(oc[19])
    comprobar(!seMovio(bajoLaQueCambio, bajoLaQueCambio2), `y ninguna se movió (${bajoLaQueCambio} → ${bajoLaQueCambio2} px)`)
    await tarjeta(oc[17]).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await pagina.screenshot({ path: `${CAPTURAS}/toque-cambio-despues-${ANCHO}.png` })
    await pagina.unroute('**/compras/aprobacion*')
  }

  // ---------------------------------------------- 6 y 7. Escribir en otra tarjeta mientras responde, y la OS sin cuenta
  await abrir()
  const motivo = tarjeta(os).locator('input[name="motivo_para_seguir"]')
  await punto(...(await centro(oc[10])))
  await motivo.evaluate((e) => e.focus({ preventScroll: true }))
  // Con la primera letra el navegador trae el campo a la vista: se mide desde ahí.
  await motivo.pressSequentially('E')
  const y0 = await pagina.evaluate(() => scrollY)
  await motivo.pressSequentially('l servicio es urgente y la cuenta llega hoy', { delay: 45 })
  await decidida(oc[10], 'APROBADA')
  await loQueQuedo(oc[10]).waitFor({ timeout: 10000 })
  await esperar(1500)
  comprobar((await motivo.inputValue()) === 'El servicio es urgente y la cuenta llega hoy', 'escribir en otra tarjeta mientras la respuesta llega no pierde una letra')
  comprobar(await motivo.evaluate((e) => e === document.activeElement), 'ni el cursor')
  const y1 = await pagina.evaluate(() => scrollY)
  comprobar(Math.abs(y1 - y0) <= 2, `ni salta la página (${y0} → ${y1})`)
  comprobar((await tarjeta(os).innerText()).includes('puedes aprobarla igual con un motivo'), 'la OS sin cuenta dice que se puede aprobar igual')
  {
    const [x, y] = await centro(os)
    const bajoLaOs = await arribaDe(ultima)
    await punto(x, y)
    await esperar(1200)
    await punto(x, y)
    await decidida(os, 'APROBADA')
    await loQueQuedo(os).waitFor({ timeout: 10000 })
    await esperar(2000)
    comprobar((await estado(os)) === 'APROBADA' && (await estado(ultima)) === 'POR_APROBAR', `la ${os.numero} se aprueba sin la cuenta, y el segundo toque no aprueba la de abajo`)
    const dice = limpio(await tarjeta(os).innerText())
    const bajoLaOs2 = await arribaDe(ultima)
    comprobar(!seMovio(bajoLaOs, bajoLaOs2), `ni la de abajo se movió (${bajoLaOs} → ${bajoLaOs2} px)`)
    comprobar(dice.includes('Aprobada sin la cuenta del proveedor') && !dice.includes('puedes aprobarla') && dice.includes('solo para la detracción).'), 'y ya no dice que se puede aprobar')
    await pagina.screenshot({ path: `${CAPTURAS}/toque-os-sin-cuenta-${ANCHO}.png` })
    const guardado = () => tarjeta(os).evaluate((e) => e.parentElement.style.minHeight)
    const antes = await guardado()
    const vista = pagina.viewportSize()
    await pagina.setViewportSize(TELEFONO ? { width: vista.height, height: vista.width } : { width: 1024, height: vista.height })
    const girado = await hasta(guardado, (g) => g === '', 3000)
    comprobar(antes !== '' && girado === '', `al cambiar el ancho suelta el alto que guardaba («${antes}» → «${girado}»)`)
    await pagina.setViewportSize(vista)
  }

  // ---------------------------------------------- 8. Con el teclado
  {
    const antes = await cuantas('APROBADA')
    await aprobar(oc[11]).focus()
    await pagina.keyboard.press('Enter')
    await esperar(1200)
    await pagina.keyboard.press('Enter')
    await decidida(oc[11], 'APROBADA')
    await loQueQuedo(oc[11]).waitFor({ timeout: 10000 })
    await esperar(1500)
    comprobar((await cuantas('APROBADA')) === antes + 1, 'con el teclado, dos Enter aprueban una')
    comprobar(await conElCursor(oc[11]), 'y el cursor queda en lo que quedó')
    await pagina.keyboard.press('Tab')
    comprobar(await aprobar(oc[12]).evaluate((e) => e === document.activeElement), 'desde ahí, Tab llega a «Aprobar» de la siguiente')
  }

  // ---------------------------------------------- 9. La base la rechaza
  await comoPuesto('logistica', [`select public.fijar_condicion_pago_compra($1, 'CREDITO', 30, 'PEN')`, [oc[12].id]])
  await punto(...(await centro(oc[12])))
  const alerta = tarjeta(oc[12]).locator('[role="alert"]').filter({ hasText: /./ }).first()
  await alerta.waitFor({ timeout: 15000 }).catch(() => {})
  // El aviso sale antes que la pantalla puesta al día, y hasta entonces el botón gira.
  const conBotones = await hasta(() => aprobar(oc[12]).isEnabled().catch(() => false), (si) => si, 5000)
  comprobar(limpio(await alerta.innerText().catch(() => '')).includes('cambió mientras la mirabas') && conBotones && (await loQueQuedo(oc[12]).count()) === 0,
    'la que la base no deja aprobar sigue con sus botones y lo dice en rojo')

  // ---------------------------------------------- 10. Lo que da la base manda sobre lo que se dijo
  await abrir()
  await punto(...(await centro(oc[1])))
  await decidida(oc[1], 'APROBADA')
  await loQueQuedo(oc[1]).waitFor({ timeout: 10000 })
  await pagina.locator(`[data-anulable="${oc[1].numero}"]`).getByRole('button', { name: /Anular/ }).click()
  await ventana.locator('textarea[name="motivo"]').fill('Se aprobó por error: era la de otro proveedor')
  // Mientras tanto otra persona de Gerencia aprueba la de abajo.
  await comoPuesto('gerencia', [`select public.aprobar_compra($1)`, [oc[14].id]])
  await ventana.getByRole('button', { name: 'Anular la compra' }).click()
  comprobar((await decidida(oc[1], 'ANULADA')) === 'ANULADA', `la ${oc[1].numero} se aprueba y se anula en la misma pantalla`)
  const anulada = await hasta(async () => limpio(await tarjeta(oc[1]).innerText()), (t) => /\bAnulada\b/.test(t))
  comprobar(/\bAnulada\b/.test(anulada) && anulada.includes(`${oc[1].numero}: ahora está anulada.`) && !/\bAprobada\b|recibe el aviso/.test(anulada), 'y la tarjeta dice «Anulada», ya no que quien la emitió recibe el aviso')
  await tarjeta(oc[1]).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await pagina.screenshot({ path: `${CAPTURAS}/toque-anulada-${ANCHO}.png` })
  const ajena = limpio(await tarjeta(oc[14]).innerText({ timeout: 5000 }).catch(() => ''))
  comprobar(/\bAprobada\b/.test(ajena) && ajena.includes(`${oc[14].numero}: ahora está aprobada.`) && (await aprobar(oc[14]).count()) === 0, 'la que aprobó otra persona sigue en su sitio y dice cómo quedó, sin botones')

  // ---------------------------------------------- 11. La última
  await comoPuesto('gerencia', [`select public.fijar_regla_aprobacion_compras(true, 1, $1)`, [gerente.id]])
  await abrir()
  for (const o of [oc[1], oc[3], oc[12], oc[14]]) {
    if ((await estado(o)) !== 'POR_APROBAR') continue
    await punto(...(await centro(o)))
    await decidida(o, 'APROBADA')
    await loQueQuedo(o).waitFor({ timeout: 10000 }).catch(() => {})
  }
  await punto(...(await centro(ultima)))
  await decidida(ultima, 'APROBADA')
  const nada = pagina.getByText('Nada espera aprobación')
  await nada.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await loQueQuedo(ultima).count()) === 1 && (await nada.count()) === 1 && (await porAprobar()) === 0, 'la última dice cómo quedó y, debajo, «Nada espera aprobación»')
  comprobar(await conElCursor(ultima), 'con el cursor en lo que quedó')
  await pagina.screenshot({ path: `${CAPTURAS}/toque-la-ultima-${ANCHO}.png` })
  await abrir()
  comprobar((await pagina.locator('[data-decidida]').count()) === 0 && (await tarjeta(ultima).count()) === 0, 'al volver a entrar, lo decidido ya no está arriba')
  comprobar((await pagina.locator('tr', { hasText: ultima.numero }).count()) >= 1, 'sino en «Decididas en los últimos 30 días»')

  // ---------------------------------------------- 12. Logística anula una que espera
  {
    const s = []
    for (let i = 0; i < 4; i += 1) s.push(await servicio(conCuenta, `QTM_${SUFIJO}_26/1${i}`))
    // Lo que Logística hace desde su pantalla, con su sesión.
    const anular = (o) => comoPuesto('logistica', [`select public.avanzar_orden_servicio($1, 'ANULADA', 'El proveedor ya no puede hacerlo a tiempo')`, [o.id]])
    await abrir()
    await pagina.addStyleTag({ content: '* { overflow-anchor: none !important }' })
    const [x, y] = await centro(s[1])
    const habia = [await arribaDe(s[0]), await arribaDe(s[2])]
    const habiaN = await porAprobar()
    await anular(s[0])
    await punto(x, y)
    await hasta(porAprobar, (n) => n !== habiaN)
    await punto(x, y)
    await esperar(3500)
    comprobar((await estado(s[1])) === 'APROBADA' && (await estado(s[2])) === 'POR_APROBAR' && (await estado(s[3])) === 'POR_APROBAR',
      'Logística anula la de arriba mientras Gerencia aprueba: dos toques aprueban una sola')
    const hay = [await arribaDe(s[0]), await arribaDe(s[2])]
    comprobar(!seMovio(habia[0], hay[0]) && !seMovio(habia[1], hay[1]), `y nada se movió (${habia.join(' y ')} → ${hay.join(' y ')} px)`)
    const dice = limpio(await tarjeta(s[0]).innerText({ timeout: 2000 }).catch(() => ''))
    comprobar(/\bAnulada\b/.test(dice) && dice.includes(`${s[0].numero}: ahora está anulada.`) && (await aprobar(s[0]).count()) === 0, 'la anulada sigue en su sitio, lo dice y ya no se decide')
    await tarjeta(s[0]).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await pagina.screenshot({ path: `${CAPTURAS}/toque-os-anulada-${ANCHO}.png` })
    // La ya aprobada, anulada después: la tarjeta deja de decir que el trabajo se puede encargar.
    await anular(s[1])
    await punto(...(await centro(s[2])))
    await decidida(s[2], 'APROBADA')
    const despues = await hasta(async () => limpio(await tarjeta(s[1]).innerText()), (t) => /\bAnulada\b/.test(t))
    comprobar(/\bAnulada\b/.test(despues) && !/\bAprobada\b|puede encargar/.test(despues), 'la aprobada y después anulada deja de decir que se puede encargar')
    await abrir()
    // La lista va plegada: se abre como la abre Gerencia.
    await pagina.locator('summary', { hasText: 'Decididas en los últimos 30 días' }).click()
    const fila = limpio(await pagina.locator('tr', { hasText: s[1].numero }).first().innerText())
    comprobar(/\bAnulada\b/.test(fila) && fila.includes('El proveedor ya no puede hacerlo a tiempo') && !fila.includes('Gerente'), `y en «Decididas» dice quién la anuló y por qué («${fila}»)`)
    await comoPuesto('gerencia', [`select public.aprobar_orden_servicio($1)`, [s[3].id]])
  }

  // ---------------------------------------------- 13. Lo que hace otra persona mientras se decide, y volver después de un rato
  {
    const c = []
    for (let i = 0; i < 7; i += 1) c.push(await compra(`OTRA${i}`, materiales[i].id))
    const suya = await servicio(conCuenta, `QTM_${SUFIJO}_26/21`)
    await abrir()
    await precio(c[1], 900)
    await comoPuesto('logistica', [`select public.corregir_orden_servicio($1, 'OFICINA', null, null)`, [suya.id]])
    await comoPuesto('gerencia', [`select public.aprobar_orden_servicio($1)`, [suya.id]])
    await comoPuesto('gerencia', [`select public.aprobar_compra($1)`, [c[1].id]])
    await comoPuesto('gerencia', [`select public.rechazar_compra($1, 'Se compra a otro proveedor')`, [c[3].id]])
    comprobar((await estado(c[1])) === 'APROBADA' && (await estado(c[3])) === 'RECHAZADA', 'otra persona aprueba una que subió de precio y rechaza otra; esta pantalla no lo sabe')
    await aprobar(c[0]).focus()
    await pagina.keyboard.press('Enter')
    await decidida(c[0], 'APROBADA')
    await loQueQuedo(c[3]).waitFor({ timeout: 15000 }).catch(() => {})
    const dice = limpio(await tarjeta(c[1]).innerText())
    comprobar(/\b50[.,]00\b/.test(dice) && dice.includes(`${c[1].numero}: cambió y ahora está aprobada. Mira cómo quedó en «Decididas».`),
      'la que subió de precio antes de aprobarse muestra el monto de antes, y dice que cambió')
    const servicioAjeno = limpio(await tarjeta(suya).innerText())
    comprobar(servicioAjeno.includes(`QTM_${SUFIJO}_26/21`) && servicioAjeno.includes(`${suya.numero}: cambió y ahora está aprobada.`), 'y la de servicio que pasó a otro código, también')
    const verdes = await Promise.all([c[0], c[1]].map((o) => loQueQuedo(o).locator('[role="status"]').evaluate((e) => getComputedStyle(e).color).catch(() => null)))
    comprobar(verdes[0] !== null && verdes[1] !== null && verdes[0] !== verdes[1], `y no lo dice en verde (${verdes.join(' y ')})`)
    comprobar(limpio(await loQueQuedo(c[3]).innerText().catch(() => '')) === `${c[3].numero}: ahora está rechazada.`, 'la que rechazó otra persona dice que está rechazada')
    comprobar(await conElCursor(c[0]), 'el cursor sigue en la que se acaba de aprobar con el teclado')
    await pagina.keyboard.press('Tab')
    comprobar(await aprobar(c[2]).evaluate((e) => e === document.activeElement), 'y Tab llega a «Aprobar» de la siguiente que espera')
    await tarjeta(c[1]).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await pagina.screenshot({ path: `${CAPTURAS}/toque-cambio-antes-${ANCHO}.png` })

    // «Rechazar» a medio escribir en una que entretanto aprueba otra persona y Logística cambia: vuelve sin la ventana.
    let soltar = () => {}
    let retener = true
    await pagina.route('**/compras/aprobacion*', async (ruta) => {
      if (retener && ruta.request().method() === 'POST' && ruta.request().headers()['next-action']) {
        retener = false
        await new Promise((listo) => (soltar = listo))
      }
      await ruta.continue().catch(() => {})
    })
    await punto(...(await centro(c[5])))
    await hasta(() => !retener, (v) => v, 5000)
    await tarjeta(c[4]).getByRole('button', { name: 'Rechazar', exact: true }).click()
    await ventana.locator('textarea[name="motivo"]').fill('Está cara frente a la última compra')
    await comoPuesto('gerencia', [`select public.aprobar_compra($1)`, [c[4].id]])
    soltar()
    await loQueQuedo(c[4]).waitFor({ timeout: 15000 }).catch(() => {})
    comprobar((await ventana.count()) === 0 && (await loQueQuedo(c[4]).count()) === 1, 'la que se estaba rechazando y aprobó otra persona dice cómo quedó')
    await precio(c[4], 70)
    await punto(...(await centro(c[6])))
    await aprobar(c[4]).waitFor({ timeout: 15000 }).catch(() => {})
    await esperar(2500)
    comprobar((await aprobar(c[4]).count()) === 1 && (await ventana.count()) === 0, 'y al volver a esperar no se abre sola la ventana de «Rechazar» que quedó a medias')
    await pagina.unroute('**/compras/aprobacion*')

    // Pasar a otra aplicación y volver tras un rato: la pantalla se pone al día sola y nada se mueve.
    const habia = await pagina.locator('[data-decidida]').count()
    const [x, y] = await centro(c[2])
    await punto(x, y)
    await decidida(c[2], 'APROBADA')
    await loQueQuedo(c[2]).waitFor({ timeout: 15000 }).catch(() => {})
    await esperar(1500)
    const sitio = await arribaDe(c[2])
    const nueva = await compra('NUEVA', materiales[7].id)
    await fuera(pagina, 60 * 60 * 1000)
    await aprobar(nueva).waitFor({ timeout: 15000 }).catch(() => {})
    await esperar(1000)
    const alVolver = await arribaDe(c[2])
    comprobar(habia === 6 && (await pagina.locator('[data-decidida]').count()) === 7 && !seMovio(sitio, alVolver) && (await enPantalla()).endsWith(nueva.fila),
      `al volver tras un rato, lo decidido sigue en su sitio (${sitio} y ${alVolver} px) y la nueva entra al final`)
    await punto(x, y)
    await esperar(2500)
    comprobar((await estado(c[4])) === 'POR_APROBAR' && (await estado(nueva)) === 'POR_APROBAR', 'y un toque donde se aprobó la última no decide otra')

    // Logística mira la misma pantalla sin decidir: también se entera de que la suya cambió antes de aprobarse.
    const suPagina = await abrirNavegador()
    await entrar(suPagina, 'logistica')
    await suPagina.goto(`${BASE}/compras/aprobacion`, { waitUntil: 'networkidle' })
    await conReact(suPagina)
    const enLaSuya = suPagina.locator(`[id="${c[4].fila}"]`)
    const mirando = limpio(await enLaSuya.innerText().catch(() => ''))
    await precio(c[4], 900)
    await comoPuesto('gerencia', [`select public.aprobar_compra($1)`, [c[4].id]])
    await fuera(suPagina, 60 * 60 * 1000)
    await suPagina.locator(`[data-sin-decidirla="${c[4].numero}"]`, { hasText: 'ahora está' }).waitFor({ timeout: 15000 }).catch(() => {})
    const leLogistica = limpio(await enLaSuya.innerText().catch(() => ''))
    comprobar(mirando.includes('La decide quien aprueba las compras') && /\b140[.,]00\b/.test(leLogistica) && leLogistica.includes(`${c[4].numero}: cambió y ahora está aprobada. Mira cómo quedó en «Decididas».`),
      'Logística, que la mira sin decidirla, lee que cambió y ahora está aprobada')
    const tonos = await Promise.all([[pagina, c[0]], [suPagina, c[4]]].map(([p, o]) =>
      p.locator(`[id="${o.fila}"] [data-nombra-la-fila]`).first().evaluate((e) => getComputedStyle(e).color).catch(() => null)))
    comprobar(tonos[0] !== null && tonos[1] !== null && tonos[0] !== tonos[1], `y su «Aprobada» no va en verde junto al monto de antes (${tonos.join(' y ')})`)
    await enLaSuya.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })).catch(() => {})
    await suPagina.screenshot({ path: `${CAPTURAS}/toque-logistica-${ANCHO}.png` })
    await comoPuesto('gerencia', [`select public.aprobar_compra($1)`, [nueva.id]])
  }

  const distintos = [...new Set(errores)]
  comprobar(distintos.length === 0, `sin errores en la consola del navegador${distintos.length ? `: ${distintos.join(' | ')}` : ''}`)
} catch (e) {
  console.error(`\nLa prueba se cortó: ${e.stack ?? e}`)
  fallas.push(`se cortó: ${String(e).split('\n')[0]}`)
} finally {
  // Lo que esperaba y la regla, como estaban.
  await devolverLasAjenas().catch((e) => console.error(`No se pudieron devolver las compras apartadas: ${e.message}`))
  await comoPuesto('gerencia', [`select public.fijar_regla_aprobacion_compras($1, $2, $3)`, [regla.activa, regla.monto_desde, regla.rol_aprobador_id]]).catch((e) =>
    console.error(`No se pudo devolver la regla: ${e.message}`),
  )
  await navegador.close()
  await base.end()
}
console.log(fallas.length ? `\n${fallas.length} falla(s).` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
