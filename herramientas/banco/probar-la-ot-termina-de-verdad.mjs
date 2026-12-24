/**
 * Clic real: la OT termina cuando de verdad acabó (punto 01 de la supervisión
 * del 2026-12-23, migración 20270101100000). Con la cuenta de cada puesto, nunca
 * ADMIN, en el monitor (1440) y en el teléfono (390), y mirando la base después
 * de cada clic:
 *
 *   1. El código sin etapas. La cabecera de la OT dice que no termina sola. A
 *      Administración se le ofrece «Dar por terminada»: sin nota no sale, con la
 *      nota (tres toques seguidos) entra una sola vez y la OT queda «Terminada»,
 *      con la nota y el avance de ese día a la vista. Gerencia lo lee y no tiene
 *      botones. En «Ingreso y salida de vehículos» el vehículo ya no espera el
 *      avance: falta Tesorería. «Deshacer el término» pide el motivo y la
 *      devuelve a donde dicen sus registros. Mientras está terminada, Recursos
 *      Humanos lee que la primera etapa la vuelve a abrir.
 *   2. El código al 100 % reportado y sin etapas: a Administración se le pide que
 *      la termine; a los demás, no. Ya terminada, el supervisor de Maestranza que
 *      escribe ese código para armar la primera etapa lee que la OT vuelve a
 *      abrirse, y así pasa.
 *   3. El área que la unidad no lleva. Con la etapa de Maestranza y nada más,
 *      Recursos Humanos ve que la OT espera a Producción y a Acabados, marca que
 *      no lleva Acabados con su motivo, la quita y la vuelve a marcar. Gerencia
 *      lo lee sin botones. La cabecera de la OT dice qué falta y de quién es.
 *      Cuando Producción también queda marcada y Maestranza cierra su etapa, la
 *      OT termina sola; si se quita una marca, vuelve a «En proceso», y «Darle
 *      su etapa» se la da desde la misma fila.
 *   4. La OT que Gerencia anula con su vehículo adentro. Tesorería lo lee en
 *      «Por cobrar», con lo cobrado de esa venta, y con su visto el vehículo
 *      puede salir.
 *
 * Usa la OT 0006-2026 de la demostración, que no tiene etapas ni registros, y la
 * deja como estaba: al final saca por debajo lo que creó. Solo para el banco.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHOS = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
const NUMERO = '0006-2026'
const PLACA = 'T6T006'
const PLACA_A_LA_VISTA = 'T6T-006'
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

/** Espera a que `leer()` cumpla `listo`; devuelve lo último que leyó. */
async function hasta(leer, listo, ms = 20000) {
  const limite = Date.now() + ms
  let valor = await leer()
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 150))
    valor = await leer()
  }
  return valor
}

// ------------------------------------------------------------ la OT del banco
const [ot] = await consulta(
  `select o.id::text, o.numero, o.unidad_id::text as unidad, o.estado::text as estado, h.codigo,
          to_jsonb(o) - 'busqueda' as fila
     from public.ordenes_trabajo o cross join lateral public.ot_lo_registrado(o.id) h
    where o.numero = $1`,
  [NUMERO],
)
if (!ot?.codigo) throw new Error(`El banco no tiene la OT ${NUMERO} con su código: corre preparar.sh.`)
const [{ n: conEtapas }] = await consulta('select count(*)::int as n from public.codigo_etapas where codigo_interno = $1 and quitada_en is null', [ot.codigo])
if (conEtapas > 0 || !['APROBADA', 'PROGRAMADA'].includes(ot.estado)) {
  throw new Error(`La OT ${NUMERO} ya no está como la deja la demostración (${ot.estado}, ${conEtapas} etapas): corre preparar.sh.`)
}

/** Los trámites que ya tenía, para no llevarse más que los de la prueba, y los reportes que se suben. */
const TRAMITES = (await consulta('select id::text from public.tramites where orden_id = $1', [ot.id])).map((t) => t.id)
const REPORTE = {}
const EN_UN_MES = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)

const estado = async () =>
  (await consulta('select estado::text as estado, estado_segun as segun, estado_segun_detalle as detalle from public.ordenes_trabajo where id = $1', [ot.id]))[0]
const terminos = async () =>
  consulta(
    `select t.avance, t.nota, t.deshecha_motivo, t.deshecha_en is null as vigente, r.codigo as puesto
       from public.ot_terminada_sin_etapas t join public.usuarios u on u.id = t.terminada_por join public.roles r on r.id = u.rol_id
      where t.orden_id = $1 order by t.creado_en`,
    [ot.id],
  )
const marcas = async () =>
  consulta(
    `select a.codigo as area, m.motivo, m.quitada_en is null as vigente
       from public.codigo_areas_que_no_lleva m join public.areas a on a.id = m.area_id
      where m.codigo_interno = $1 order by m.creado_en`,
    [ot.codigo],
  )

/** Un paso de otro puesto que no es lo que se prueba, con su sesión y sus permisos. */
async function comoPuesto(puesto, sql, valores = []) {
  await base.query('begin')
  try {
    const { rows } = await base.query('select id::text from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`])
    if (!rows[0]) throw new Error(`El banco no tiene la cuenta de ${puesto}.`)
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [rows[0].id],
    )
    await base.query('set local role authenticated')
    const dado = (await base.query(sql, valores)).rows
    await base.query('commit')
    return dado
  } catch (e) {
    await base.query('rollback').catch(() => {})
    throw e
  }
}

/** Lo que solo el dueño de la base del banco hace por debajo, sin disparadores. */
async function porDebajo(hacer) {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    const dado = await hacer()
    await base.query('commit')
    return dado
  } catch (e) {
    await base.query('rollback').catch(() => {})
    throw e
  }
}

/** Deja la OT como la demostración: sin término, sin marcas, sin etapas y con su estado de antes. */
async function comoEstaba() {
  await porDebajo(async () => {
    await base.query('delete from public.ot_terminada_sin_etapas where orden_id = $1', [ot.id])
    await base.query('delete from public.codigo_areas_que_no_lleva where codigo_interno = $1', [ot.codigo])
    await base.query('delete from public.codigo_etapas where codigo_interno = $1', [ot.codigo])
    await base.query('delete from public.registro_vehiculo_revisiones where registro_id in (select id from public.registro_vehiculos where placa = $1)', [PLACA])
    await base.query('delete from public.registro_vehiculos where placa = $1', [PLACA])
    await base.query('delete from public.tramites where orden_id = $1 and not (id = any($2::uuid[]))', [ot.id, TRAMITES])
    for (const id of Object.values(REPORTE)) {
      for (const tabla of ['personal', 'por_confirmar', 'planes', 'fotos', 'trabajos']) await base.query(`delete from public.reporte_diario_${tabla} where reporte_id = $1`, [id])
      await base.query('delete from public.reportes_diarios where id = $1', [id])
    }
    await base.query(
      `update public.ordenes_trabajo set estado = ($2::jsonb ->> 'estado')::public.estado_ot, estado_segun = $2::jsonb ->> 'estado_segun',
              estado_segun_detalle = $2::jsonb ->> 'estado_segun_detalle', estado_desde = ($2::jsonb ->> 'estado_desde')::timestamptz,
              motivo_anulacion = $2::jsonb ->> 'motivo_anulacion', fecha_inicio_real = ($2::jsonb ->> 'fecha_inicio_real')::date, fecha_fin_real = ($2::jsonb ->> 'fecha_fin_real')::date
        where id = $1`,
      [ot.id, JSON.stringify(ot.fila)],
    )
  })
}

// ------------------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []

async function sesion(puesto, ancho) {
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  const anotar = (texto) => errores.push(`${puesto} (${ancho}) en ${new URL(pagina.url()).pathname}: ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !/_next\/hmr|WebSocket/.test(m.text())) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  await conReact(pagina)
  return pagina
}
/** «Te toca» de Recursos Humanos lleva a la lista «Sin etapas»: si no cuentan lo mismo, la manda a una vacía. */
async function porRepartir(rrhh, cuando) {
  await ir(rrhh, '/rrhh/tiempos-de-entrega?ver=sin-etapas')
  const enLista = Number(/Sin etapas \((\d+)\)/.exec(limpio(await rrhh.locator('main').innerText()))?.[1] ?? -1)
  await ir(rrhh, '/')
  const teToca = rrhh.locator('[data-te-toca] a[href="/rrhh/tiempos-de-entrega?ver=sin-etapas"]')
  const enTeToca = (await teToca.count()) === 0 ? 0 : Number(/(\d+) códigos? sin etapas/.exec(limpio(await teToca.innerText()))?.[1] ?? -1)
  comprobar(enLista >= 0 && enLista === enTeToca, `${cuando}, «Te toca» y el tablero cuentan lo mismo (${enTeToca} y ${enLista})`)
  return enLista
}
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}
async function capturar(pagina, archivo, en = null) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  if (en) await en.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await pagina.screenshot({ path: `${CAPTURAS}/${archivo}` })
}
async function cabe(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de la pantalla (sobran ${sobra} px)`)
}
/** Lo que se toca mide 44 px en el teléfono. */
async function cabeElDedo(boton, ancho, nombre) {
  if (ancho > 480) return
  const alto = (await boton.boundingBox())?.height ?? 0
  comprobar(alto >= 44, `${nombre} mide ${Math.round(alto)} px en el teléfono`)
}

const RUTA_OT = `/ordenes/${ot.id}`
const RUTA_CODIGO = `/rrhh/tiempos-de-entrega/codigo?codigo=${encodeURIComponent(ot.codigo)}`
const linea = async (p) => limpio(await p.locator('[data-estado-de-la-ot]').innerText().catch(() => ''))
const dar = (p) => p.locator('[data-dar-por-terminada]')
const deshacer = (p) => p.locator('[data-deshacer-el-termino]')
const ventana = (p) => p.getByRole('dialog')
/** Lo que la pantalla dice de cómo quedó, y si el cursor está ahí: el botón que se tocó ya no existe. */
const comoQuedo = async (p) => {
  const region = p.locator('[data-como-quedo]').first()
  await hasta(async () => limpio(await region.innerText().catch(() => '')), (x) => x !== '')
  return { texto: limpio(await region.innerText()), cursor: await p.evaluate(() => document.activeElement?.hasAttribute('data-como-quedo') ?? false) }
}

async function vuelta(ancho) {
  console.log(`\n— ${ancho} px`)
  await comoEstaba()
  const [adm, ger, req, rrhh] = await Promise.all(['administracion', 'gerencia', 'requerimientos', 'rrhh'].map((p) => sesion(p, ancho)))
  // Su vehículo está en la planta desde antes: se pone por debajo, sin la ficha ni las fotos que aquí no se prueban.
  await porDebajo(() =>
    base.query(
      `insert into public.registro_vehiculos (placa, codigo_interno, unidad, empresa, motivo, ingreso_en, ingreso_por, unidad_id, orden_id)
       select $1, $2, 'SEMIRREMOLQUE', 'CLIENTE DE PRUEBA', 'FABRICACION', now() - interval '3 days', u.id, $3, $4
         from public.usuarios u where u.correo = 'requerimientos.local@metalwork.test'`,
      [PLACA, ot.codigo, ot.unidad, ot.id],
    ),
  )
  const fila = () => req.locator('li, tr').filter({ hasText: PLACA_A_LA_VISTA }).locator('visible=true').first()

  // ---------------------------------------------------------- 1. sin etapas
  await Promise.all([ir(adm, RUTA_OT), ir(ger, RUTA_OT), ir(req, '/vehiculos')])
  comprobar((await dar(adm).count()) === 1 && (await deshacer(adm).count()) === 0, 'Administración ve «Dar por terminada» en la OT del código sin etapas')
  comprobar((await dar(ger).count()) === 0, 'Gerencia no la ve: consulta')
  comprobar((await adm.locator('[data-por-terminar]').count()) === 0, 'con 0 % reportado no se le pide que la termine')
  const antes = limpio(await fila().innerText())
  comprobar(antes.includes('Avance 0 %') && !antes.includes('Puede salir'), `el vehículo espera el avance: «${antes.slice(0, 200)}»`)
  await cabeElDedo(dar(adm), ancho, '«Dar por terminada»')
  await capturar(adm, `ot-termina-${ancho}-01-sin-etapas.png`)

  const sinRepartir = await porRepartir(rrhh, 'antes de terminar la OT')

  await dar(adm).click()
  await ventana(adm).waitFor()
  comprobar(limpio(await ventana(adm).innerText()).includes(`El taller lleva reportado el 0 % del código ${ot.codigo}. La OT pasa a «Terminada».`),
    'la ventana dice cuánto reportó el taller y qué le pasa a la OT')
  const confirmar = ventana(adm).getByRole('button', { name: 'Dar por terminada' })
  await confirmar.click()
  comprobar((await terminos()).length === 0 && (await ventana(adm).isVisible()), 'sin nota no sale')
  const NOTA = 'El taller la terminó y no reportó los últimos días'
  await ventana(adm).locator('textarea').fill(NOTA)
  await capturar(adm, `ot-termina-${ancho}-02-ventana.png`)
  // Tres toques seguidos: un solo envío.
  await confirmar.evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  let e = await hasta(estado, (x) => x.estado === 'TERMINADA')
  const t = await terminos()
  comprobar(e.estado === 'TERMINADA' && e.segun === 'TRABAJO_TERMINADO', `la OT quedó «Terminada» (${e.estado}, ${e.segun})`)
  comprobar(t.length === 1 && t[0].avance === 0 && t[0].nota === NOTA && t[0].puesto === 'ADMINISTRACION', `una sola vez, con el avance y la nota (${JSON.stringify(t)})`)
  await adm.locator('[data-nota-del-termino]').waitFor({ timeout: 20000 })
  await ventana(adm).waitFor({ state: 'detached', timeout: 20000 })
  let quedo = await comoQuedo(adm)
  comprobar(quedo.texto === 'La OT quedó terminada.' && quedo.cursor, `la pantalla dice cómo quedó y el cursor va ahí (${JSON.stringify(quedo)})`)
  comprobar(limpio(await adm.locator('[data-nota-del-termino]').innerText()) === `Administración la dio por terminada con el 0 % reportado: ${NOTA}`, 'la nota queda a la vista en la OT')
  comprobar((await linea(adm)).includes(`El código ${ot.codigo} no tiene etapas: Administración dio por terminada la OT`), `la línea del estado dice por qué: «${await linea(adm)}»`)
  comprobar((await dar(adm).count()) === 0 && (await deshacer(adm).count()) === 1, 'ahora se ofrece deshacerlo')
  await cabe(adm, 'OT dada por terminada')
  await capturar(adm, `ot-termina-${ancho}-03-terminada.png`)

  await Promise.all([ir(ger, RUTA_OT), ir(req, '/vehiculos'), ir(rrhh, RUTA_CODIGO)])
  const reabre = rrhh.locator('[data-vuelve-a-abrir]')
  comprobar(limpio(await reabre.innerText().catch(() => '')) === `Administración ya dio por terminada la OT ${NUMERO}: con la primera etapa vuelve a abrirse hasta que Maestranza, Producción y Acabados cierren la suya.`,
    'Recursos Humanos lee que la primera etapa la vuelve a abrir')
  await capturar(rrhh, `ot-termina-${ancho}-12-primera-etapa.png`, reabre)
  comprobar((await ger.locator('[data-nota-del-termino]').count()) === 1 && (await deshacer(ger).count()) === 0, 'Gerencia lee la nota y no la deshace')
  // Terminada sin etapas, ya no cuenta entre los códigos por repartir ni se promete que se repartirá.
  const enElTablero = (p) => p.locator(`[data-codigo="${ot.codigo}"]`)
  await ir(rrhh, `/rrhh/tiempos-de-entrega?ver=sin-etapas&q=${encodeURIComponent(ot.codigo)}`)
  comprobar((await enElTablero(rrhh).count()) === 0, 'Recursos Humanos ya no la tiene entre los códigos sin etapas')
  await ir(rrhh, `/rrhh/tiempos-de-entrega?q=${encodeURIComponent(ot.codigo)}`)
  comprobar(limpio(await enElTablero(rrhh).innerText()).includes('Sin etapas: su OT ya está terminada'), 'y su fila del tablero dice por qué')
  comprobar((await porRepartir(rrhh, 'con la OT terminada')) === sinRepartir - 1, 'y es uno menos que antes de terminarla')
  await ir(ger, `/codigos-internos/detalle?codigo=${encodeURIComponent(ot.codigo)}&vista=etapas`)
  comprobar(limpio(await ger.locator('main').innerText()).includes(`Administración dio por terminada la OT ${NUMERO} sin ellas.`), 'el código interno lo dice en sus etapas')
  const despues = limpio(await fila().innerText())
  comprobar(despues.includes(`OT ${NUMERO} · terminada por Administración Falta Tesorería`) && !despues.includes('Garantía'), `el vehículo ya no espera el avance: «${despues.slice(0, 220)}»`)
  await cabe(req, 'lista de vehículos')
  await capturar(req, `ot-termina-${ancho}-04-vehiculo.png`, fila())
  const [{ id: registro }] = await consulta('select id::text from public.registro_vehiculos where placa = $1', [PLACA])
  await ir(req, `/vehiculos/${registro}`)
  const ficha = limpio(await req.locator('main').innerText())
  comprobar(/OT\s+0006-2026 · terminada por Administración/i.test(ficha) && !ficha.includes('OT de garantía'), 'la ficha del vehículo lo dice igual')

  // Deshacer pide el motivo.
  await deshacer(adm).click()
  await ventana(adm).waitFor()
  const quitar = ventana(adm).getByRole('button', { name: 'Deshacer el término' })
  await quitar.click()
  comprobar((await terminos())[0].vigente, 'sin motivo no se deshace')
  await ventana(adm).locator('textarea').fill('Falta el pintado del lateral derecho')
  await capturar(adm, `ot-termina-${ancho}-05-deshacer.png`)
  await quitar.click()
  e = await hasta(estado, (x) => x.estado !== 'TERMINADA')
  comprobar(e.estado === 'APROBADA' && e.detalle === 'Administración deshizo el término de la OT: Falta el pintado del lateral derecho. El taller todavía no registra nada.',
    `deshecho, la OT vuelve a donde dicen sus registros y dice por qué (${JSON.stringify(e)})`)
  await dar(adm).waitFor({ timeout: 20000 })
  comprobar((await adm.locator('[data-nota-del-termino]').count()) === 0, 'la nota ya no se muestra')
  const historia = await consulta("select descripcion from public.ot_bitacora where orden_id = $1 and datos ->> 'segun' = 'TRABAJO_TERMINADO' order by creado_en desc limit 1", [ot.id])
  comprobar(historia[0]?.descripcion.endsWith(`El taller llevaba reportado el 0 %. Nota: ${NOTA}`), `y el historial la conserva: «${historia[0]?.descripcion}»`)
  quedo = await comoQuedo(adm)
  comprobar(quedo.texto === 'Término deshecho.' && quedo.cursor, `y la pantalla lo dice (${JSON.stringify(quedo)})`)

  // ---------------------------------------------------------- 3. el área que no lleva
  const [mtz] = await consulta("select id::text from public.areas where codigo = 'MTZ'")
  const [{ id: etapa }] = await comoPuesto('rrhh', "select public.guardar_etapa_codigo(null, $1, 'Corte y armado', $2, current_date - 2, current_date + 10)::text as id", [ot.codigo, mtz.id])
  await Promise.all([ir(rrhh, RUTA_CODIGO), ir(ger, RUTA_CODIGO)])
  const bloque = (p) => p.locator('[data-areas-de-la-unidad]')
  comprobar(limpio(await bloque(rrhh).locator('[data-la-ot-espera]').innerText()) === 'La OT no termina hasta que Producción y Acabados tengan su etapa, o marques que esta unidad no las lleva.',
    'Recursos Humanos lee a quién espera la OT')
  comprobar(limpio(await bloque(ger).locator('[data-la-ot-espera]').innerText()) === 'La OT no termina hasta que Producción y Acabados tengan su etapa, o Recursos Humanos marque que esta unidad no las lleva.'
    && (await bloque(ger).getByRole('button').count()) === 0, 'Gerencia lo lee sin botones')
  await cabeElDedo(rrhh.locator('[data-no-la-lleva="Acabados"]'), ancho, '«Marcar que no la lleva»')
  await cabe(rrhh, 'tiempos de entrega del código')
  await capturar(rrhh, `ot-termina-${ancho}-06-areas-sin-etapa.png`, bloque(rrhh))

  const marcar = async (area, motivo) => {
    await rrhh.locator(`[data-no-la-lleva="${area}"]`).click()
    await ventana(rrhh).waitFor()
    await ventana(rrhh).locator('textarea').fill(motivo)
    if (area === 'Acabados') await capturar(rrhh, `ot-termina-${ancho}-07-no-la-lleva.png`)
    await ventana(rrhh).getByRole('button', { name: 'Marcar que no la lleva' }).click()
    await rrhh.locator(`[data-si-la-lleva="${area}"]`).waitFor({ timeout: 20000 })
    await ventana(rrhh).waitFor({ state: 'detached', timeout: 20000 })
  }
  const desmarcar = async (area) => {
    await rrhh.locator(`[data-si-la-lleva="${area}"]`).click()
    await ventana(rrhh).waitFor()
    await ventana(rrhh).getByRole('button', { name: 'Quitar la marca' }).click()
    await rrhh.locator(`[data-no-la-lleva="${area}"]`).waitFor({ timeout: 20000 })
    await ventana(rrhh).waitFor({ state: 'detached', timeout: 20000 })
  }
  await marcar('Acabados', 'El cliente la pinta por su cuenta')
  let m = await marcas()
  comprobar(m.length === 1 && m[0].area === 'ACB' && m[0].vigente && m[0].motivo === 'El cliente la pinta por su cuenta', `Acabados queda marcada con su motivo (${JSON.stringify(m)})`)
  comprobar(limpio(await rrhh.locator('[data-lo-que-paso]').innerText()) === 'Marcada: la OT ya no espera a Acabados para terminar.'
    && (await rrhh.evaluate(() => document.activeElement?.hasAttribute('data-lo-que-paso'))), 'la pantalla dice lo que pasó y el cursor queda ahí')
  comprobar(limpio(await bloque(rrhh).innerText()).includes('El cliente la pinta por su cuenta · Recursos Humanos,'), 'y la fila dice el motivo, el puesto y la fecha')
  await desmarcar('Acabados')
  m = await marcas()
  comprobar(m.length === 1 && !m[0].vigente, '«Quitar la marca» la quita y la deja guardada')
  await marcar('Acabados', 'El cliente la pinta por su cuenta')

  await comoPuesto('sup.mtz', "select public.marcar_etapa_codigo($1::uuid, 'INICIO', current_date - 1, null)", [etapa])
  await ir(adm, RUTA_OT)
  const dice = await linea(adm)
  comprobar(dice.includes('No termina todavía: ') && dice.includes('Maestranza') && dice.includes('Producción') && !dice.includes('le dé su etapa a Acabados'),
    `la cabecera dice qué falta y de quién es: «${dice}»`)
  comprobar((await dar(adm).count()) === 0, 'con etapas ya no se ofrece «Dar por terminada»')
  await cabe(adm, 'OT con lo que falta cerrar')
  await capturar(adm, `ot-termina-${ancho}-08-que-falta.png`)

  await marcar('Producción', 'Solo lleva estructura')
  await comoPuesto('sup.mtz', "select public.marcar_etapa_codigo($1::uuid, 'FIN', current_date, null)", [etapa])
  e = await hasta(estado, (x) => x.estado === 'TERMINADA')
  comprobar(e.estado === 'TERMINADA' && e.segun === 'AVANCE_COMPLETO', `Maestranza cierra su etapa y la OT termina sola (${JSON.stringify(e)})`)
  await ir(adm, RUTA_OT)
  comprobar((await deshacer(adm).count()) === 0 && (await adm.locator('[data-nota-del-termino]').count()) === 0, 'la que terminaron sus áreas no se deshace con ese botón')
  await ir(rrhh, RUTA_CODIGO)
  comprobar((await rrhh.locator('[data-la-ot-espera]').count()) === 0 && (await rrhh.locator('[data-si-la-lleva]').count()) === 2, 'nada espera: quedan a la vista las dos marcas')
  await capturar(rrhh, `ot-termina-${ancho}-09-areas-marcadas.png`, bloque(rrhh))
  await desmarcar('Acabados')
  e = await hasta(estado, (x) => x.estado !== 'TERMINADA')
  comprobar(e.estado === 'EN_PROCESO' && e.detalle.includes('Acabados'), `si la unidad sí lleva Acabados, la OT vuelve a «En proceso» y dice por qué (${JSON.stringify(e)})`)

  // La etapa que falta se da desde la fila de su área, con esa área puesta.
  // Otra pestaña se quedó abierta desde antes: no le tiene que dar una segunda.
  const vieja = await rrhh.context().newPage()
  await ir(vieja, RUTA_CODIGO)
  const darle = rrhh.locator('[data-darle-su-etapa="Acabados"]')
  await cabeElDedo(darle, ancho, '«Darle su etapa»')
  await darle.click()
  await ventana(rrhh).waitFor()
  comprobar((await ventana(rrhh).locator('select[name="area"]').count()) === 0 && limpio(await ventana(rrhh).innerText()).includes('La etapa de Acabados')
    && (await ventana(rrhh).getByRole('button', { name: 'Cancelar' }).count()) === 1, 'la ventana es de su área, no pregunta cuál, y se puede cancelar')
  await ventana(rrhh).locator('input[name="nombre"]').fill('Pintura')
  const largo = (await ventana(rrhh).locator('input[name="nombre"]').boundingBox())?.width ?? 0
  comprobar(largo >= 180, `el nombre de la etapa se lee al escribirlo (${Math.round(largo)} px)`)
  await capturar(rrhh, `ot-termina-${ancho}-13-darle-su-etapa.png`)
  await ventana(rrhh).getByRole('button', { name: 'Agregar etapa' }).evaluate((b) => {
    b.click()
    b.click()
  })
  await ventana(rrhh).waitFor({ state: 'detached', timeout: 20000 })
  const suyas = await consulta(
    "select e.nombre from public.codigo_etapas e join public.areas a on a.id = e.area_id where e.codigo_interno = $1 and a.codigo = 'ACB' and e.quitada_en is null", [ot.codigo])
  comprobar(suyas.length === 1 && suyas[0].nombre === 'Pintura', `Acabados recibe su etapa una sola vez (${JSON.stringify(suyas)})`)
  await vieja.bringToFront()
  await vieja.locator('[data-darle-su-etapa="Acabados"]').click()
  await ventana(vieja).locator('input[name="nombre"]').fill('Pintura otra vez')
  await ventana(vieja).getByRole('button', { name: 'Agregar etapa' }).click()
  const rechazo = limpio(await ventana(vieja).locator('[role="alert"]').filter({ hasText: /./ }).first().innerText())
  const cuantas = (await consulta(
    "select count(*)::int as n from public.codigo_etapas e join public.areas a on a.id = e.area_id where e.codigo_interno = $1 and a.codigo = 'ACB' and e.quitada_en is null", [ot.codigo]))[0].n
  comprobar(cuantas === 1 && rechazo.includes('Acabados ya tiene su etapa en este código'), `desde una pestaña vieja no le da una segunda (${cuantas}: «${rechazo}»)`)
  await vieja.close()
  await rrhh.bringToFront()
  comprobar((await darle.count()) === 0 && limpio(await rrhh.locator('[data-lo-que-paso]').innerText()) === 'Etapa agregada al final. Al área le llegó el aviso.'
    && (await rrhh.evaluate(() => document.activeElement?.hasAttribute('data-lo-que-paso'))), 'su fila ya no la pide, y la pantalla dice lo que pasó')

  await Promise.all([adm, ger, req, rrhh].map((p) => p.context().close()))
}

// ---------------------------------------------------------- 2. al 100 % reportado y sin etapas
async function alCien(ancho) {
  console.log(`\n— ${ancho} px, con el 100 % reportado`)
  await comoEstaba()
  const [persona] = await consulta(
    "select t.id::text from public.trabajadores t join public.areas a on a.id = t.area_id where a.codigo = 'PRD' and t.activo order by t.nombres limit 1",
  )
  await comoPuesto('sup.prd', "select public.registrar_reporte_diario($1::uuid, (now() at time zone 'America/Lima')::date, $2, 'Unidad terminada', 'Se terminó la unidad.', $3::jsonb, null, null)", [
    REPORTE[ancho] ??= randomUUID(),
    ot.codigo,
    JSON.stringify([{ descripcion: 'Armado y acabado de la unidad', avance: 100, personal: [{ trabajador_id: persona.id, horas: 1 }] }]),
  ])
  let e = await estado()
  comprobar(e.estado === 'EN_PROCESO', `con el 100 % reportado y sin etapas la OT no termina sola (${JSON.stringify(e)})`)
  const [adm, ger, sup] = await Promise.all(['administracion', 'gerencia', 'sup.prd'].map((p) => sesion(p, ancho)))
  await Promise.all([adm, ger, sup].map((p) => ir(p, RUTA_OT)))
  const franja = adm.locator('[data-por-terminar]')
  comprobar((await franja.count()) === 1, `a Administración se le pide que la termine: «${limpio(await franja.innerText().catch(() => ''))}»`)
  comprobar((await ger.locator('[data-por-terminar]').count()) === 0 && (await sup.locator('[data-por-terminar]').count()) === 0
    && (await dar(ger).count()) === 0 && (await dar(sup).count()) === 0, 'a Gerencia y a Supervisión no: no les toca')
  await cabe(adm, 'OT con el 100 % reportado')
  await capturar(adm, `ot-termina-${ancho}-10-al-cien.png`)
  // La pantalla del supervisor, abierta desde antes de que Administración la termine.
  const mtz = await sesion('sup.mtz', ancho)
  const deAntes = await mtz.context().newPage()
  await ir(deAntes, '/planos')
  await dar(adm).first().click()
  await ventana(adm).waitFor()
  await capturar(adm, `ot-termina-${ancho}-11-ventana-al-cien.png`)
  await ventana(adm).getByRole('button', { name: 'Dar por terminada' }).click()
  e = await hasta(estado, (x) => x.estado === 'TERMINADA')
  const t = await terminos()
  comprobar(e.estado === 'TERMINADA' && t.length === 1 && t[0].avance === 100 && t[0].nota === null, `con el 100 % la nota es opcional (${JSON.stringify(t)})`)

  // El supervisor que arma la primera etapa la vuelve a abrir: lo lee al escribir el código, antes de enviar.
  await mtz.bringToFront()
  await ir(mtz, '/planos')
  await mtz.locator('main').getByRole('button', { name: 'Armar la etapa de mi área' }).first().click()
  await ventana(mtz).waitFor()
  const aviso = ventana(mtz).locator('[data-vuelve-a-abrir]')
  comprobar((await aviso.count()) === 1 && limpio(await aviso.innerText()) === '', 'sin código escrito, la ventana no dice nada')
  await ventana(mtz).locator('input[name="codigo"]').pressSequentially(ot.codigo.toLowerCase())
  comprobar(limpio(await aviso.innerText()) === `Administración ya dio por terminada la OT ${NUMERO}: con la primera etapa vuelve a abrirse hasta que Maestranza, Producción y Acabados cierren la suya.`,
    'al escribirlo, el supervisor lee qué OT vuelve a abrirse')
  await cabe(mtz, 'ventana del supervisor')
  await capturar(mtz, `ot-termina-${ancho}-16-supervisor-la-reabre.png`)
  // La de antes no lo sabe al escribir, pero lo que contesta sale de la base.
  await deAntes.bringToFront()
  await deAntes.locator('main').getByRole('button', { name: 'Armar la etapa de mi área' }).first().click()
  await ventana(deAntes).waitFor()
  await ventana(deAntes).locator('input[name="codigo"]').fill(ot.codigo)
  await ventana(deAntes).locator('input[name="nombre"]').fill('Corte y armado')
  for (const f of await ventana(deAntes).locator('input[type="date"]').all()) await f.fill(EN_UN_MES)
  await ventana(deAntes).getByRole('button', { name: /^Armar/ }).click()
  e = await hasta(estado, (x) => x.estado !== 'TERMINADA')
  comprobar(e.estado === 'EN_PROCESO' && e.detalle.includes('ya tiene etapas'), `y así pasa (${JSON.stringify(e)})`)
  const dicho = deAntes.getByText(`La OT ${NUMERO} volvió a abrirse.`)
  await dicho.waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await dicho.count()) === 1, 'y la pantalla del código le dice que la OT volvió a abrirse, aunque la tuviera abierta desde antes')
  await capturar(deAntes, `ot-termina-${ancho}-17-supervisor-lo-lee.png`)
  await Promise.all([adm, ger, sup, mtz].map((p) => p.context().close()))
}

// ---------------------------------------------------------- 4. la OT anulada con su vehículo adentro
async function anulada(ancho) {
  console.log(`\n— ${ancho} px, la OT anulada con su vehículo adentro`)
  await comoEstaba()
  const [{ id: registro }] = await porDebajo(async () =>
    (await base.query(
      `insert into public.registro_vehiculos (placa, codigo_interno, unidad, empresa, motivo, ingreso_en, ingreso_por, unidad_id, orden_id)
       select $1, $2, 'SEMIRREMOLQUE', 'CLIENTE DE PRUEBA', 'FABRICACION', now() - interval '3 days', u.id, $3, $4
         from public.usuarios u where u.correo = 'requerimientos.local@metalwork.test' returning id::text`,
      [PLACA, ot.codigo, ot.unidad, ot.id],
    )).rows,
  )
  await comoPuesto('gerencia', "update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'El cliente cambió de unidad' where id = $1", [ot.id])
  comprobar((await estado()).estado === 'ANULADA', 'Gerencia anula la OT')
  const [req, tes] = await Promise.all(['requerimientos', 'tesoreria'].map((p) => sesion(p, ancho)))
  await ir(req, '/vehiculos')
  const fila = req.locator('li, tr').filter({ hasText: PLACA_A_LA_VISTA }).locator('visible=true').first()
  const pide = limpio(await fila.innerText())
  comprobar(/anulad/i.test(pide) && !pide.includes('Avance 0 %'), `el vehículo no espera un avance que nadie va a reportar: «${pide.slice(0, 220)}»`)
  await capturar(req, `ot-termina-${ancho}-14-vehiculo-de-anulada.png`, fila)
  // La ficha de salida firmada, que se pide antes, no es lo que se prueba: la revisión se pone por debajo.
  await porDebajo(() =>
    base.query(
      `insert into public.registro_vehiculo_revisiones (registro_id, concepto, solicitado_por)
       select $1, 'Revisar si el cliente pagó', u.id from public.usuarios u where u.correo = 'requerimientos.local@metalwork.test'`,
      [registro],
    ),
  )

  await ir(tes, '/tesoreria/por-cobrar')
  const [{ id: revision }] = await consulta('select id::text from public.registro_vehiculo_revisiones where registro_id = $1', [registro])
  const tarjeta = tes.locator(`[data-revision="${revision}"]`)
  await tarjeta.waitFor({ timeout: 20000 })
  comprobar(limpio(await tarjeta.locator('[data-ot-anulada]').innerText().catch(() => '')) === `Gerencia anuló su OT ${NUMERO}: el vehículo sale sin esperar el avance, solo con esta revisión.`,
    'Tesorería lee que la OT se anuló y qué decide su respuesta')
  const cobro = limpio(await tarjeta.innerText())
  comprobar(!cobro.includes('no tiene cotización aprobada'), `y ve lo cobrado de esa venta: «${cobro.slice(0, 420)}»`)
  await cabe(tes, 'por cobrar con la OT anulada')
  await capturar(tes, `ot-termina-${ancho}-15-tesoreria-anulada.png`, tarjeta)
  await tarjeta.locator('select[name="estado"]').selectOption('ATENDIDA')
  await tarjeta.locator('textarea[name="respuesta"]').fill('Sin saldo por cobrar: puede salir')
  await tarjeta.getByRole('button', { name: 'Responder' }).evaluate((b) => {
    b.click()
    b.click()
  })
  const visto = await hasta(
    async () => (await consulta('select estado::text as estado from public.registro_vehiculo_revisiones where registro_id = $1', [registro])),
    (x) => x.some((r) => r.estado === 'ATENDIDA'),
  )
  comprobar(visto.length === 1 && visto[0].estado === 'ATENDIDA', `el visto queda una sola vez (${JSON.stringify(visto)})`)
  await ir(req, '/vehiculos')
  const [sale] = await comoPuesto('requerimientos', 'select tesoreria, falta_para_pedir, falta_para_salir from public.vehiculos_estado_de_salida(array[$1::uuid])', [registro]).catch((x) => [{ error: String(x) }])
  comprobar(Boolean(sale) && sale.falta_para_salir === null && sale.falta_para_pedir === null, `con el visto de Tesorería el vehículo puede salir (${JSON.stringify(sale)})`)
  await Promise.all([req, tes].map((p) => p.context().close()))
}

const falla = { error: null }
try {
  for (const ancho of ANCHOS) {
    await vuelta(ancho)
    await alCien(ancho)
    await anulada(ancho)
  }
} catch (e) {
  falla.error = e
  for (const [i, p] of navegador.contexts().flatMap((c) => c.pages()).entries()) {
    await p.screenshot({ path: `${CAPTURAS}/ot-termina-falla-${i}.png` }).catch(() => {})
  }
} finally {
  await comoEstaba()
  await navegador.close()
  await base.end()
}
if (falla.error) {
  console.log(falla.error)
  fallas.push(`se detuvo: ${limpio(String(falla.error)).slice(0, 200)}`)
}
if (errores.length) {
  console.log('\nErrores del navegador:')
  for (const e of errores) console.log('  ', e)
  fallas.push(`${errores.length} errores en el navegador`)
}
console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
