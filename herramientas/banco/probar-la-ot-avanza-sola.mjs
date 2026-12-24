/**
 * Clic real: la OT avanza sola (plan de áreas conectadas pero independientes,
 * entrega 2; candados 7, 8 y 33; migración 20261221100000). Con la cuenta de
 * cada puesto, nunca ADMIN, en el monitor (1440) y en el teléfono (390), y
 * mirando la base después de cada clic:
 *
 *   1. El inicio. Una OT sin empezar dice «Se inicia sola con el primer registro
 *      del taller» y nadie tiene que cambiarle el estado: Gerencia la ve en
 *      «Entre áreas» esperando a Supervisión. El supervisor sube su reporte
 *      diario del código y la OT pasa sola a «En proceso», con su porqué en la
 *      cabecera y «por lo registrado» en el historial. Si anula el reporte, la
 *      OT vuelve sola a «Aprobada».
 *   2. «Aprobar orden» le dice a Gerencia que después no hace falta iniciarla.
 *   3. El camino de siempre. La OT terminada espera en «Te toca» y en la lista
 *      con «Falta el acta». Mientras falta la liberación de Tesorería, la
 *      cabecera dice que el acta la espera y «Registrar entrega» no se ofrece.
 *      Administración libera y abre el acta. Ese candado se queda, en la base:
 *      con la ventana abierta, la prueba saca la liberación por debajo, la base
 *      rechaza el acta y lo escrito no se pierde; devuelta la liberación, la
 *      misma ventana la registra. Después avisa a portería y deja la
 *      constancia: 4 de 4.
 *   4. El camino nuevo. Requerimientos pide la revisión, Tesorería la responde y
 *      Requerimientos marca la salida del vehículo: la OT queda «Entregada» sin
 *      esperar el acta. Administración lo ve en «Te toca», en la lista (con la
 *      marca «Sin acta») y en la cabecera, que dice que primero va la
 *      liberación de Tesorería y todavía no ofrece el acta, que la base
 *      rechazaría. A Supervisión, que consulta y no tiene paso que dar, no le
 *      sale el aviso ámbar: se lo dice la línea del estado, con quién registra
 *      el acta. Gerencia la ve en «Entre áreas» esperando a Tesorería, y el
 *      expediente dice la salida del vehículo también a quien no ve su registro.
 *      Tesorería libera: el tablero la pasa a Administración, que recién ahí
 *      tiene «Registrar acta». El acta toma la fecha de la salida (en el
 *      teléfono, una salida de ayer) y el circuito se cierra con la
 *      «Constancia de salida», que ya no pide registrar una salida que consta.
 *
 * Usa las OT de la demostración: la 0004-2026, que vuelve a «Terminada» con
 * `herramientas/videos/preparar/salida-de-la-unidad.sql` antes de cada vuelta, y
 * la primera sin empezar. Las deja así: la 0004-2026 entregada con su acta y la
 * otra en «Aprobada», con sus reportes de prueba anulados. Para las capturas de
 * los videos, preparar el banco de nuevo.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo, o
 * cualquier otra base preparada con preparar.sh), PGHOST, PGPORT, PGUSER,
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390), LARGO_DEL_ERROR (400 letras de
 * cada error de consola; más, para leer uno entero).
 */
import { mkdirSync, readFileSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'
import { abrir } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHOS = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
const NUMERO = '0004-2026' // la OT de la demostración que se entrega
const PLACA = 'G9K284' // su vehículo, como lo guarda la base
const PLACA_A_LA_VISTA = 'G9K-284' // y como lo escribe la pantalla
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
const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/** La hora de la base, exacta, para contar solo lo que nace después de un clic. */
const horaDeLaBase = async () => (await consulta('select clock_timestamp()::text as t'))[0].t

/** Espera a que `leer()` cumpla `listo`; devuelve lo último que leyó. */
async function hasta(leer, listo, ms = 20000) {
  const limite = Date.now() + ms
  let valor = await leer()
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 250))
    valor = await leer()
  }
  return valor
}

// ------------------------------------------------------------ fechas, en Lima
const partes = (d) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  )
const dia = (d) => {
  const p = partes(d)
  return `${p.day}/${p.month}/${p.year}`
}
const HOY = dia(new Date())
const AYER_FECHA = new Date(Date.now() - 24 * 60 * 60 * 1000)
const AYER = dia(AYER_FECHA)
/** Ayer a las 16:30, como lo pide un campo de fecha y hora. */
const AYER_A_LAS_1630 = (() => {
  const p = partes(AYER_FECHA)
  return `${p.year}-${p.month}-${p.day}T16:30`
})()

// ------------------------------------------------------------ lo que se usa del banco
const reglas = await consulta(
  `select codigo, modo from public.reglas_entre_areas
    where codigo in ('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD')`,
)
if (reglas.length !== 3 || reglas.some((r) => r.modo !== 'SE_QUITA')) {
  throw new Error(`Las reglas 7, 8 y 33 no están en «Se quita» (${JSON.stringify(reglas)}): esta prueba es de ese estado. Prepara el banco de nuevo.`)
}

const [entregada] = await consulta(
  `select o.id::text, o.numero, h.codigo, v.id::text as registro
     from public.ordenes_trabajo o
     cross join lateral public.ot_lo_registrado(o.id) h
     join public.registro_vehiculos v on v.orden_id = o.id and v.placa = $2
    where o.numero = $1`,
  [NUMERO, PLACA],
)
if (!entregada) throw new Error(`El banco no tiene la OT ${NUMERO} con su vehículo ${PLACA}: corre preparar.sh.`)

const [porIniciar] = await consulta(
  `select o.id::text, o.numero, o.estado::text as estado, h.codigo
     from public.ordenes_trabajo o
     cross join lateral public.ot_lo_registrado(o.id) h
    where o.estado in ('APROBADA', 'PROGRAMADA') and h.clase = 'POR_CODIGO' and not h.empezo
    order by o.numero limit 1`,
)
if (!porIniciar) throw new Error('El banco no tiene ninguna OT aprobada o programada sin empezar, con código: corre preparar.sh.')

const [borrador] = await consulta(`select id::text, numero from public.ordenes_trabajo where estado = 'BORRADOR' order by numero limit 1`)

// La gente del reporte diario es de taller: una persona de Producción, de la demostración.
const [persona] = await consulta(
  `select t.nombres from public.trabajadores t join public.areas a on a.id = t.area_id
    where a.codigo = 'PRD' and t.activo order by t.apellidos, t.nombres limit 1`,
)
if (!persona) throw new Error('El banco no tiene personal de Producción: corre preparar.sh.')

const estadoDe = async (id) =>
  (
    await consulta(
      `select estado::text as estado, estado_segun as segun, estado_segun_detalle as detalle,
              to_char(estado_desde at time zone 'America/Lima', 'DD/MM/YYYY') as desde
         from public.ordenes_trabajo where id = $1`,
      [id],
    )
  )[0]

/** La garantía y el mantenimiento solo cambian de estado: no esperan liberación, acta ni factura. */
const NO_PIDEN_ACTA = `('GARANTIA', 'MANTENIMIENTO')`

/** Las OT que esperan su acta, y cuántas de ellas siguen sin la liberación, como las cuenta la aplicación. */
const loQueEspera = async () =>
  (
    await consulta(
      `with esperan as (
         select o.id, o.estado::text as estado,
                exists (select 1 from public.liberaciones_tesoreria l where l.orden_id = o.id) as liberada
           from public.ordenes_trabajo o
          where o.tipo_trabajo not in ${NO_PIDEN_ACTA}
            and (o.estado = 'TERMINADA'
                 or (o.estado = 'ENTREGADA' and not exists (select 1 from public.ot_entregas e where e.orden_id = o.id))))
       select count(*)::int as todas,
              count(*) filter (where not liberada)::int as sin_liberar,
              count(*) filter (where liberada)::int as liberadas
         from esperan`,
    )
  )[0]

// La OT entregada vuelve a «Terminada», con el vehículo en la planta: el mismo
// escenario de los videos de la salida. Las líneas de psql («\set») no van.
// El archivo solo se deja correr en `mw_demo`, para que nadie lo aplique en
// producción; aquí la base es la de BANCO_BASE, y antes se mira que sea de
// verdad la de un banco: que tenga las cuentas que crea preparar.sh.
const BD = (await consulta('select current_database() as bd'))[0].bd
const [{ n: cuentasDelBanco }] = await consulta(`select count(*)::int as n from public.usuarios where correo like '%.local@metalwork.test'`)
if (cuentasDelBanco < 10) throw new Error(`La base ${BD} no es la de un banco preparado: no tiene las cuentas *.local@metalwork.test.`)
const CANDADO = `if current_database() <> 'mw_demo' then`
const GUION = readFileSync(new URL('../videos/preparar/salida-de-la-unidad.sql', import.meta.url), 'utf8')
if (!GUION.includes(CANDADO)) throw new Error('salida-de-la-unidad.sql ya no comprueba la base como antes: revisa cómo se reabre la OT aquí.')
const ESCENARIO = GUION.replace(CANDADO, `if current_database() <> '${BD}' then`)
  .split('\n')
  .filter((linea) => !linea.startsWith('\\'))
  .join('\n')
async function volverATerminada() {
  await base.query(ESCENARIO)
  const e = await estadoDe(entregada.id)
  if (e.estado !== 'TERMINADA') throw new Error(`El escenario no dejó la OT ${NUMERO} terminada (${JSON.stringify(e)}).`)
}

/** Algo que solo el dueño de la base del banco hace por debajo, sin disparadores: en una transacción. */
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
/**
 * Saca la liberación de una OT y la devuelve tal cual. Desde la aplicación no
 * se puede —una liberación no se borra—: es la única forma de ver con clic real
 * el candado que se queda, que sin la liberación la base rechaza el acta.
 */
const sacarLaLiberacion = (orden) =>
  porDebajo(async () => {
    const { rows } = await base.query(
      'delete from public.liberaciones_tesoreria l where l.orden_id = $1 returning to_jsonb(l.*) as fila',
      [orden],
    )
    if (rows.length !== 1) throw new Error(`La OT tenía ${rows.length} liberaciones y se esperaba una.`)
    return rows[0].fila
  })
const devolverLaLiberacion = (fila) =>
  porDebajo(() =>
    base.query(
      'insert into public.liberaciones_tesoreria select * from jsonb_populate_record(null::public.liberaciones_tesoreria, $1::jsonb)',
      [JSON.stringify(fila)],
    ),
  )

// ------------------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const LARGO_DEL_ERROR = Number(process.env.LARGO_DEL_ERROR ?? 400)
const abiertas = new Map()
/** Mientras la prueba corta una respuesta a propósito, el navegador dice que la red falló: ese error no cuenta. */
let cortando = false

/** La sesión de un puesto en este ancho: se abre una vez y se reusa. */
async function sesion(puesto, ancho) {
  const llave = `${puesto}:${ancho}`
  if (abiertas.has(llave)) return abiertas.get(llave).pagina
  const correo = `${puesto}.local@metalwork.test`
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  // Cada error, con la pantalla donde salió: sin eso no se sabe cuál mirar.
  const anotar = (texto) => {
    let donde = ''
    try {
      const u = new URL(pagina.url())
      donde = u.pathname + u.search
    } catch {}
    errores.push(`${puesto} (${ancho}) en ${donde}: ${limpio(texto).slice(0, LARGO_DEL_ERROR)}`)
  }
  pagina.on('console', (m) => {
    if (cortando && /net::ERR_FAILED|Failed to fetch/.test(m.text())) return
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  await conReact(pagina)
  abiertas.set(llave, { pagina, contexto })
  return pagina
}

async function cerrarSesiones() {
  for (const { contexto } of abiertas.values()) await contexto.close()
  abiertas.clear()
}

async function ir(pagina, ruta) {
  await abrir(pagina, `${BASE}${ruta}`)
  await conReact(pagina)
}

/** La captura de lo que se ve: arriba de la página, o con `en` al centro. */
async function capturar(pagina, archivo, en = null) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  if (en) await en.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  else await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: `${CAPTURAS}/${archivo}` })
}

async function sinDesborde(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de la pantalla (sobran ${sobra} px)`)
}
/** El ancho de cada tabla se mide en su caja, no en la página: lo que sobra se desliza de costado. */
async function sinDesbordeEnLaTabla(pagina, donde) {
  const sobra = await pagina.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.tabla-con-corte')].map((caja) => caja.scrollWidth - caja.clientWidth)))
  comprobar(sobra <= 0, `${donde}: la tabla cabe en su tarjeta (sobran ${sobra} px)`)
}

/** La marca «Sin acta» de una OT en la lista de órdenes: la de su ficha en el teléfono o la de su fila en el monitor, la que se ve. */
const marcaSinActa = (pagina, id) =>
  pagina.locator('li, tr').filter({ has: pagina.locator(`a[href^="/ordenes/${id}"]`) }).locator('[data-sin-acta]').locator('visible=true')

/** Cuántas entregadas siguen sin su acta: las que la lista marca. */
const entregadasSinActa = async () =>
  (
    await consulta(
      `select count(*)::int as n from public.ordenes_trabajo o
        where o.estado = 'ENTREGADA' and o.tipo_trabajo not in ${NO_PIDEN_ACTA}
          and not exists (select 1 from public.ot_entregas e where e.orden_id = o.id)`,
    )
  )[0].n

/** El dato «Salida de planta» del expediente y la fecha de ese paso en su línea de tiempo. */
async function salidaEnElExpediente(pagina) {
  const dato = pagina.locator('div', { has: pagina.locator('dt', { hasText: /^Salida de planta$/ }) }).last()
  await dato.waitFor({ timeout: 30000 }).catch(() => {})
  const hito = pagina.locator('ol > li', { hasText: 'Salida de planta' }).locator('span.tabular').locator('visible=true')
  return {
    dato,
    dice: (await dato.count()) ? limpio(await dato.locator('dd').innerText()) : '',
    hito: (await hito.count()) ? limpio(await hito.first().innerText()) : '',
  }
}

const boton = (pagina, texto) => pagina.getByRole('button', { name: texto, exact: true }).locator('visible=true')

/** La línea de la cabecera de la OT: su estado, de dónde salió y lo que dice. */
async function lineaDelEstado(pagina) {
  const linea = pagina.locator('[data-estado-de-la-ot]').first()
  if ((await linea.count()) === 0) return { estado: null, segun: null, texto: '' }
  return {
    estado: await linea.getAttribute('data-estado-de-la-ot'),
    segun: await linea.getAttribute('data-estado-segun'),
    texto: limpio(await linea.innerText()),
  }
}

/** Las filas de «Te toca» del Dashboard: lo que dicen, adónde llevan y cuántas cuentan. */
async function teToca(pagina) {
  await ir(pagina, '/')
  await pagina.locator('[data-te-toca]:visible').waitFor({ timeout: 30000 })
  return pagina.evaluate(() =>
    [...document.querySelectorAll('[data-te-toca] li a')].map((a) => ({
      texto: a.innerText.replace(/\s+/g, ' ').trim(),
      href: a.getAttribute('href'),
      cantidad: Number(a.dataset.cantidad ?? NaN),
    })),
  )
}

/** Elige una opción de un `SeleccionBuscable` por su nombre accesible. */
async function elegir(pagina, etiqueta, texto) {
  await pagina.getByRole('combobox', { name: etiqueta }).click()
  // Se escribe cuando la caja de búsqueda ya tiene el foco: si no, las primeras letras se pierden.
  const caja = pagina.locator('input[type="search"]:focus')
  await caja.waitFor({ timeout: 10000 })
  await caja.fill(texto)
  await pagina.getByRole('option', { name: new RegExp(escapar(texto)) }).first().click()
}

/** Una foto de prueba dibujada aquí, nunca una foto real. */
async function fotoDePrueba() {
  const pagina = await (await navegador.newContext()).newPage()
  const datos = await pagina.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 480
    const g = c.getContext('2d')
    g.fillStyle = '#c4dcee'
    g.fillRect(0, 0, 640, 300)
    g.fillStyle = '#787c80'
    g.fillRect(0, 300, 640, 180)
    g.fillStyle = '#d6dade'
    g.fillRect(70, 150, 360, 170)
    g.fillStyle = '#1b4f9e'
    g.fillRect(440, 200, 130, 120)
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))
    const b = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
    return btoa(s)
  })
  await pagina.context().close()
  return Buffer.from(datos, 'base64')
}
const FOTO = await fotoDePrueba()

/** El acta de conformidad, en su ventana: quién recibe (un nombre inventado) y enviar. */
async function llenarActa(pagina, quien) {
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor({ timeout: 15000 })
  await ventana.locator('#recibe_nombre').fill(quien)
  await ventana.locator('#recibe_cargo').fill('Conductor del cliente')
  await ventana.locator('#obs_entrega').fill('Entrega de prueba del banco local.')
  return ventana
}

// ============================================================ 1. El inicio
async function elInicio(ancho) {
  console.log(`\n${ancho} · 1. El primer registro del taller inicia la OT ${porIniciar.numero} (código ${porIniciar.codigo})`)
  const sello = `${ancho} ${Date.now().toString(36).slice(-4)}`
  const antes = await estadoDe(porIniciar.id)
  comprobar(['APROBADA', 'PROGRAMADA'].includes(antes.estado), `la OT está sin empezar (${antes.estado})`)

  // Administración: la cabecera dice qué la mueve, y no hay botón que tocar.
  const adm = await sesion('administracion', ancho)
  await ir(adm, `/ordenes/${porIniciar.id}`)
  let linea = await lineaDelEstado(adm)
  comprobar(linea.estado === antes.estado && linea.texto.includes('Se inicia sola con el primer registro del taller.'), `Administración lee en la cabecera qué la inicia: «${linea.texto}»`)
  comprobar((await boton(adm, 'Iniciar trabajo').count()) === 0 && (await boton(adm, 'Programar').count()) === 0, 'y no tiene un botón para iniciarla: no le toca')
  const ayuda = adm.getByRole('button', { name: 'Cómo cambia el estado de la OT' })
  comprobar((await ayuda.count()) === 1, 'la «i» de la cabecera se anuncia «Cómo cambia el estado de la OT»')
  await ayuda.click()
  const regla = adm.getByText('El estado de la OT sale de lo que cada área registra', { exact: false })
  await regla.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {})
  comprobar(await regla.isVisible().catch(() => false), 'y al tocarla explica la regla, en su lugar')
  await sinDesborde(adm, `${ancho}, OT sin empezar con la regla abierta`)
  await capturar(adm, `ot-avanza-${ancho}-01-sin-empezar.png`)

  // Gerencia: en «Entre áreas» espera a Supervisión, no a quien cambia el estado.
  const ger = await sesion('gerencia', ancho)
  await ir(ger, '/entre-areas')
  const enSupervision = ger.locator(`[data-area-entre-areas="Supervisión"] tr[data-entre-areas="orden:${porIniciar.id}"]`)
  comprobar((await enSupervision.count()) === 1, `Gerencia ve la OT ${porIniciar.numero} en «Entre áreas», en la tarjeta de Supervisión`)
  const loQueEsperaLaFila = (await enSupervision.count()) ? limpio(await enSupervision.first().innerText()) : ''
  comprobar(loQueEsperaLaFila.includes(`OT ${porIniciar.numero}`) && loQueEsperaLaFila.includes('Registra su primer avance: con eso la OT se inicia sola.'), `y dice qué espera: «${loQueEsperaLaFila.slice(0, 160)}»`)
  if (await enSupervision.count()) await capturar(ger, `ot-avanza-${ancho}-02-entre-areas-supervision.png`, enSupervision.first())

  // El supervisor de Producción sube su reporte diario del código.
  const sup = await sesion('sup.prd', ancho)
  await ir(sup, '/reportes-diarios/nuevo')
  await sup.fill('#rd-codigo', porIniciar.codigo)
  await sup.fill('#rd-asunto', `Habilitado de la unidad (prueba ${sello})`)
  await sup.fill('#rd-descripcion', 'Se habilitó el material de la unidad; mañana se arma.')
  await sup.fill('#rd-plan-siguiente', 'Seguir con el armado.')
  const trabajo = sup.locator('fieldset[data-trabajo="1"]')
  await elegir(sup, 'Trabajo 1: sobre qué', 'Tarea nueva')
  await trabajo.locator('textarea').fill(`Habilitado de vigas (prueba ${sello})`)
  await trabajo.locator('input[type="number"]').first().fill('10')
  await elegir(sup, 'Personal del trabajo 1: persona 1', persona.nombres)
  await sup.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' }).fill('1')
  await sinDesborde(sup, `${ancho}, reporte diario por subir`)
  const antesDelReporte = await horaDeLaBase()
  await sup.getByRole('button', { name: 'Subir reporte' }).click()
  await sup.waitForURL(/\/reportes-diarios\/[0-9a-f-]{36}\?subido=1/, { timeout: 30000 }).catch(() => {})
  const reporte = sup.url().match(/reportes-diarios\/([0-9a-f-]{36})/)?.[1] ?? null
  comprobar(Boolean(reporte), `el supervisor de Producción sube su reporte diario del código (${new URL(sup.url()).pathname})`)

  // La base: la OT pasó sola a «En proceso», con su porqué.
  const iniciada = await hasta(() => estadoDe(porIniciar.id), (e) => e.estado === 'EN_PROCESO')
  const frase = `El taller registró su primer reporte diario del código ${porIniciar.codigo} el ${HOY}.`
  comprobar(iniciada.estado === 'EN_PROCESO' && iniciada.segun === 'PRIMER_REGISTRO' && iniciada.detalle === frase && iniciada.desde === HOY,
    `la base pasó la OT sola a «En proceso», con su porqué (${JSON.stringify(iniciada)})`)
  const [paso] = await consulta(
    `select count(*)::int as n from public.ot_bitacora
      where orden_id = $1 and creado_en >= $3::timestamptz and datos ->> 'automatico' = 'true'
        and descripcion = 'El estado salió de lo registrado. ' || $2`,
    [porIniciar.id, frase, antesDelReporte],
  )
  comprobar(paso.n === 1, `y el historial guarda una vez que el estado salió de lo registrado (${paso.n})`)

  // Administración lo lee sin haber tocado nada.
  await ir(adm, `/ordenes/${porIniciar.id}`)
  linea = await lineaDelEstado(adm)
  // La cabecera no repite el día: la OT está en proceso desde el mismo día del
  // reporte, así que la frase termina en «ese día». La base guarda la fecha.
  const fraseArriba = `El taller registró su primer reporte diario del código ${porIniciar.codigo} ese día.`
  comprobar(linea.estado === 'EN_PROCESO' && linea.segun === 'PRIMER_REGISTRO' && linea.texto.startsWith(`En proceso desde el ${HOY}`) && linea.texto.includes(fraseArriba) && linea.texto.includes('No termina sola, porque su código no tiene etapas: la da por terminada Administración.'),
    `la cabecera dice desde cuándo, por qué y qué la termina: «${linea.texto}»`)
  comprobar(linea.texto.split(HOY).length - 1 === 1, `y dice el día una sola vez (${linea.texto.split(HOY).length - 1})`)
  await sinDesborde(adm, `${ancho}, OT iniciada por el reporte`)
  await capturar(adm, `ot-avanza-${ancho}-03-iniciada-por-el-reporte.png`)
  await ir(adm, `/ordenes/${porIniciar.id}?vista=bitacora`)
  const porLoRegistrado = adm.locator('li', { has: adm.locator('[data-por-lo-registrado]') }).filter({ hasText: frase })
  comprobar((await porLoRegistrado.count()) >= 1, 'el historial lo cuenta «por lo registrado», con la frase del reporte')
  const fila = (await porLoRegistrado.count()) ? limpio(await porLoRegistrado.first().innerText()) : ''
  comprobar(fila.includes('En proceso') && !/EN_PROCESO|PROGRAMADA|APROBADA/.test(fila), `con los estados por su nombre: «${fila.slice(0, 200)}»`)
  if (await porLoRegistrado.count()) await capturar(adm, `ot-avanza-${ancho}-04-historial-por-lo-registrado.png`, porLoRegistrado.first())

  // El supervisor consulta la OT: lee lo mismo.
  await ir(sup, `/ordenes/${porIniciar.id}`)
  linea = await lineaDelEstado(sup)
  comprobar(linea.estado === 'EN_PROCESO' && linea.texto.includes(fraseArriba), `el supervisor, que consulta la OT, lee lo mismo: «${linea.texto.slice(0, 140)}»`)

  // Y de vuelta: anulado el reporte, la OT vuelve sola a «Aprobada».
  await ir(sup, `/reportes-diarios/${reporte}`)
  await sup.getByRole('button', { name: 'Anular' }).click()
  const ventana = sup.getByRole('dialog')
  await ventana.locator('textarea[name="motivo"]').fill('Prueba del banco: el reporte era de otra unidad.')
  await ventana.getByRole('button', { name: 'Anular' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
  const devuelta = await hasta(() => estadoDe(porIniciar.id), (e) => e.estado === 'APROBADA')
  comprobar(devuelta.estado === 'APROBADA' && devuelta.segun === 'SIN_REGISTROS' && devuelta.detalle === 'Ya no hay registros del taller: se anuló el que la había iniciado.',
    `anulado el reporte, la base devuelve la OT a «Aprobada» y dice por qué (${JSON.stringify(devuelta)})`)
  await ir(adm, `/ordenes/${porIniciar.id}`)
  linea = await lineaDelEstado(adm)
  comprobar(linea.estado === 'APROBADA' && linea.texto.includes('Ya no hay registros del taller') && linea.texto.includes('Se inicia sola con el primer registro del taller.'),
    `y la cabecera lo dice: «${linea.texto}»`)
  await capturar(adm, `ot-avanza-${ancho}-05-vuelve-a-aprobada.png`)
}

// ============================================================ 2. Aprobar
async function aprobar(ancho) {
  if (!borrador) {
    console.log(`\n${ancho} · 2. No hay ninguna OT en borrador: no se mira «Aprobar orden».`)
    return
  }
  console.log(`\n${ancho} · 2. «Aprobar orden» dice qué sigue (OT ${borrador.numero})`)
  const ger = await sesion('gerencia', ancho)
  await ir(ger, `/ordenes/${borrador.id}`)
  comprobar((await boton(ger, 'Aprobar orden').count()) === 1, 'Gerencia ve «Aprobar orden» en la OT en borrador')
  await boton(ger, 'Aprobar orden').click()
  const ventana = ger.getByRole('dialog')
  await ventana.waitFor({ timeout: 15000 })
  const dice = limpio(await ventana.innerText())
  comprobar(dice.includes('Tras aprobarla no hace falta iniciarla: pasa a «En proceso» sola con el primer registro del taller.'), `la ventana dice que después no hace falta iniciarla: «${dice.slice(0, 200)}»`)
  await capturar(ger, `ot-avanza-${ancho}-06-aprobar-orden.png`)
  await ventana.getByRole('button', { name: 'Cancelar' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})
  comprobar((await estadoDe(borrador.id)).estado === 'BORRADOR', 'cancelada, la OT sigue en borrador')
}

// ============================================================ 3. El camino de siempre
async function elCaminoDeSiempre(ancho) {
  console.log(`\n${ancho} · 3. El camino de siempre: liberación, acta, aviso y constancia (OT ${NUMERO})`)
  await volverATerminada()
  const adm = await sesion('administracion', ancho)

  // «Te toca» y la lista con «Falta el acta».
  let espera = await loQueEspera()
  let filas = await teToca(adm)
  let porLiberar = filas.find((f) => f.texto.includes('liberación de Tesorería'))
  comprobar(Boolean(porLiberar) && porLiberar.cantidad === espera.sin_liberar && porLiberar.href === '/ordenes?acta=falta',
    `«Te toca» de Administración: «${porLiberar?.texto}» (${porLiberar?.cantidad}, y en la base ${espera.sin_liberar}), a ${porLiberar?.href}`)
  await adm.locator('[data-te-toca] a[href="/ordenes?acta=falta"]').first().click()
  await adm.waitForURL(/\/ordenes\?acta=falta/, { timeout: 30000 })
  await conReact(adm)
  const enlace = adm.locator(`a[href="/ordenes/${entregada.id}?vista=entrega"]`).locator('visible=true')
  await enlace.first().waitFor({ timeout: 30000 }).catch(() => {})
  comprobar(await adm.getByLabel('Falta el acta').isChecked().catch(() => false), 'la lista abre con «Falta el acta» marcado')
  const listadas = await adm.evaluate(() => new Set([...document.querySelectorAll('a[href*="vista=entrega"]')].map((a) => a.getAttribute('href'))).size)
  comprobar((await enlace.count()) >= 1 && listadas === espera.todas, `y lista las que esperan su acta, con la OT ${NUMERO} (${listadas}, y en la base ${espera.todas})`)
  const marcadas = await adm.locator('[data-sin-acta]').locator('visible=true').count()
  comprobar((await marcaSinActa(adm, entregada.id).count()) === 0 && marcadas === (await entregadasSinActa()),
    `la terminada no lleva la marca «Sin acta», que es de la entregada que salió sin su acta (${marcadas} en la lista)`)
  await sinDesbordeEnLaTabla(adm, `${ancho}, lista con «Falta el acta»`)
  await sinDesborde(adm, `${ancho}, lista con «Falta el acta»`)
  await capturar(adm, `ot-avanza-${ancho}-07-lista-falta-el-acta.png`)
  await enlace.first().click()
  await adm.waitForURL(new RegExp(`/ordenes/${entregada.id}\\?vista=entrega`), { timeout: 30000 })
  await conReact(adm)

  // La OT terminada: qué la entrega, y la tarjeta en 0 de 4.
  const tarjeta = adm.locator('#salida-de-la-unidad')
  await tarjeta.waitFor({ timeout: 30000 })
  let linea = await lineaDelEstado(adm)
  comprobar(linea.estado === 'TERMINADA' && linea.segun === 'AVANCE_COMPLETO' && linea.texto.includes(`El código ${entregada.codigo} completó su avance y sus áreas cerraron sus etapas`)
    && linea.texto.includes('Se entrega con el acta de conformidad, que espera la liberación de Tesorería, o sola cuando se registra la salida del vehículo.'),
    `la cabecera de la terminada dice por qué, qué la entrega y que el acta espera la liberación: «${linea.texto}»`)
  const alEmpezar = limpio(await tarjeta.innerText())
  comprobar((await tarjeta.getAttribute('data-ya-salio')) === 'no' && alEmpezar.includes('0 de 4 pasos registrados') && alEmpezar.includes('Siguiente: Tesorería libera la salida.')
    && alEmpezar.includes('Liberación de Tesorería') && alEmpezar.includes('El cliente tiene que estar al día antes de que la unidad salga.'),
    'la tarjeta «Salida de la unidad» va en 0 de 4, dice que sigue la liberación de Tesorería y la pide antes de que la unidad salga')
  // Mientras falte la liberación el acta no se ofrece: la base la rechazaría.
  comprobar((await boton(adm, 'Registrar entrega').count()) === 0 && (await boton(adm, 'Liberar salida').count()) === 1,
    'sin la liberación no se ofrece «Registrar entrega»; lo que hay es «Liberar salida»')
  await sinDesborde(adm, `${ancho}, OT terminada sin liberar`)
  await capturar(adm, `ot-avanza-${ancho}-08-terminada.png`)

  // Administración libera la salida.
  await adm.locator('#observacion-liberacion').fill('Cobrada al contado; el cliente está al día.')
  await boton(adm, 'Liberar salida').click()
  await adm.getByText('1 de 4 pasos registrados').waitFor({ timeout: 30000 }).catch(() => {})
  const [liberacion] = await consulta(
    `select count(*)::int as n, min(u.correo) as quien from public.liberaciones_tesoreria l join public.usuarios u on u.id = l.liberado_por where l.orden_id = $1`,
    [entregada.id],
  )
  comprobar(liberacion.n === 1 && liberacion.quien === 'administracion.local@metalwork.test', `la base guarda la liberación, a nombre de Administración (${liberacion.n})`)
  espera = await loQueEspera()
  filas = await teToca(adm)
  const porActa = filas.find((f) => f.texto.includes('espera el acta de entrega') || f.texto.includes('esperan el acta de entrega'))
  comprobar(Boolean(porActa) && porActa.cantidad === espera.liberadas && !filas.some((f) => f.texto.includes('liberación de Tesorería') && espera.sin_liberar === 0),
    `«Te toca» pasa a «${porActa?.texto}» (${porActa?.cantidad}, y en la base ${espera.liberadas})`)

  // El acta. Liberada, ya se ofrece.
  await ir(adm, `/ordenes/${entregada.id}?vista=entrega`)
  linea = await lineaDelEstado(adm)
  comprobar((await boton(adm, 'Registrar entrega').count()) === 1
    && linea.texto.includes('Se entrega con el acta de conformidad, o sola cuando se registra la salida del vehículo.') && !linea.texto.includes('espera la liberación'),
    `liberada, Administración ya tiene «Registrar entrega» y la cabecera deja de decir que el acta espera: «${linea.texto}»`)
  await boton(adm, 'Registrar entrega').click()
  const ventana = await llenarActa(adm, 'Persona de Prueba')
  await capturar(adm, `ot-avanza-${ancho}-09-acta-de-conformidad.png`)

  // El candado que se queda está en la base: si la liberación no está cuando
  // llega el acta, la rechaza y lo escrito sigue ahí. Con la ventana abierta se
  // saca la liberación por debajo, y después se devuelve igual.
  const liberacionGuardada = await sacarLaLiberacion(entregada.id)
  await ventana.getByRole('button', { name: 'Registrar entrega' }).click()
  const rechazo = ventana.getByRole('alert')
  await rechazo.first().waitFor({ timeout: 20000 }).catch(() => {})
  const motivo = (await rechazo.count()) ? limpio(await rechazo.first().innerText()) : ''
  comprobar(/tesorer/i.test(motivo), `sin la liberación la base no deja registrar el acta: «${motivo}»`)
  comprobar((await ventana.locator('#recibe_nombre').inputValue()) === 'Persona de Prueba', 'y lo escrito se queda en la ventana')
  const [{ n: actasAntes }] = await consulta('select count(*)::int as n from public.ot_entregas where orden_id = $1', [entregada.id])
  comprobar(actasAntes === 0, `no quedó ningún acta (${actasAntes})`)
  await devolverLaLiberacion(liberacionGuardada)
  const [{ n: devueltas }] = await consulta('select count(*)::int as n from public.liberaciones_tesoreria where id = $1', [liberacionGuardada.id])
  comprobar(devueltas === 1, `la liberación vuelve a estar, la misma (${devueltas})`)

  // Con la liberación, la misma ventana registra el acta: con ella queda entregada.
  await ventana.getByRole('button', { name: 'Registrar entrega' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {})
  await adm.getByText('2 de 4 pasos registrados').waitFor({ timeout: 30000 }).catch(() => {})
  const [acta] = await consulta(`select numero, to_char(fecha_entrega, 'DD/MM/YYYY') as fecha, recibe_nombre from public.ot_entregas where orden_id = $1`, [entregada.id])
  const conActa = await hasta(() => estadoDe(entregada.id), (e) => e.estado === 'ENTREGADA')
  comprobar(Boolean(acta) && conActa.estado === 'ENTREGADA' && conActa.segun === 'ACTA' && conActa.detalle === `Acta de conformidad ${acta?.numero} del ${acta?.fecha}.`,
    `con el acta ${acta?.numero} la base deja la OT entregada (${JSON.stringify(conActa)})`)
  await ir(adm, `/ordenes/${entregada.id}?vista=entrega`)
  linea = await lineaDelEstado(adm)
  comprobar(linea.estado === 'ENTREGADA' && linea.segun === 'ACTA' && linea.texto.includes(`Acta de conformidad ${acta?.numero}`), `la cabecera: «${linea.texto}»`)
  comprobar((await adm.locator('[data-entregada-sin-acta]').count()) === 0, 'sin el aviso «Entregada sin acta»')
  comprobar((await boton(adm, 'Marcar facturada').count()) === 1, 'y con «Marcar facturada», como siempre')
  comprobar(limpio(await adm.locator('#salida-de-la-unidad').innerText()).includes(`${acta?.numero} del ${acta?.fecha}`), `la tarjeta nombra el acta con su número y su fecha (${acta?.numero} del ${acta?.fecha})`)

  // El aviso a portería y la constancia de la salida.
  comprobar(limpio(await adm.locator('#salida-de-la-unidad').innerText()).includes('falta avisar a portería que la unidad puede cruzar'), 'el paso 3 pide avisar a portería que la unidad puede cruzar')
  await boton(adm, 'Avisar a portería').click()
  await adm.getByText('3 de 4 pasos registrados').waitFor({ timeout: 30000 }).catch(() => {})
  const [aviso] = await consulta('select salida_confirmada_en is not null as dado from public.ot_entregas where orden_id = $1', [entregada.id])
  comprobar(aviso?.dado === true, 'la base guarda el aviso a portería')
  const cuarto = limpio(await adm.locator('#salida-de-la-unidad').innerText())
  // El campo se busca por su etiqueta y no con getByLabel: su ayuda va en la «i»,
  // que se llama «Qué es «Constancia de salida»» y también contaría.
  // La etiqueta trae el asterisco de campo obligatorio: se compara sin él.
  const etiquetaDeSiempre = limpio(await adm.locator('label[for="constancia-salida"]').innerText().catch(() => '')).replace(/\s*\*$/, '')
  comprobar(cuarto.includes('Salida física del vehículo') && cuarto.includes('Confirmo que observé la salida del vehículo de esta orden.')
    && etiquetaDeSiempre === 'Constancia de salida' && (await boton(adm, 'Registrar salida física').count()) === 1,
    `en el camino de siempre el cuarto paso se sigue llamando «Salida física del vehículo», con su campo «${etiquetaDeSiempre}» y «Registrar salida física»`)
  await adm.locator('#constancia-salida').fill('Retiró la unidad el conductor del cliente; se vio salir por la puerta.')
  await adm.locator('input[name="confirmada"]').check()
  await boton(adm, 'Registrar salida física').click()
  await adm.getByText('4 de 4 pasos registrados').waitFor({ timeout: 30000 }).catch(() => {})
  const [{ n: fisicas }] = await consulta('select count(*)::int as n from public.ot_salidas s join public.ot_entregas e on e.id = s.entrega_id where e.orden_id = $1', [entregada.id])
  const completo = limpio(await adm.locator('#salida-de-la-unidad').innerText())
  comprobar(fisicas === 1 && completo.includes('4 de 4 pasos registrados') && completo.includes('El circuito de entrega está completo.'), `la base guarda la constancia y la tarjeta queda en 4 de 4 (${fisicas})`)
  await sinDesborde(adm, `${ancho}, circuito completo`)
  await capturar(adm, `ot-avanza-${ancho}-10-circuito-completo.png`, adm.locator('#salida-de-la-unidad'))
}

// ============================================================ 4. El camino nuevo
async function elCaminoNuevo(ancho) {
  // En el teléfono, la salida es de ayer: el acta tiene que tomar esa fecha, no la de hoy.
  const deAyer = ancho <= 480
  const SALIO = deAyer ? AYER : HOY
  const frase = `El vehículo salió de la planta el ${SALIO}.`
  // La cabecera no repite el día: si la OT está entregada desde ese mismo día, dice «ese día».
  const fraseEnLaCabecera = deAyer ? frase : 'El vehículo salió de la planta ese día.'
  console.log(`\n${ancho} · 4. El camino nuevo: el vehículo sale ${deAyer ? 'ayer' : 'hoy'} y la OT ${NUMERO} queda entregada sin esperar el acta`)
  await volverATerminada()

  // Requerimientos pide la revisión de la salida.
  const req = await sesion('requerimientos', ancho)
  await ir(req, '/vehiculos')
  await req.getByRole('link', { name: PLACA_A_LA_VISTA }).locator('visible=true').first().click()
  await req.waitForURL(/vehiculos\/[0-9a-f-]{36}/, { timeout: 30000 })
  await conReact(req)
  const PEDIDO = 'Sale la plataforma entregada: revisar que la factura esté cobrada.'
  await req.locator('textarea[name=concepto]').fill(PEDIDO)
  // La respuesta del primero no llega al navegador; se cambia el texto y se vuelve a pulsar.
  let cortes = 1
  cortando = true
  await req.route('**/*', async (r) => {
    const q = r.request()
    if (q.method() !== 'POST' || !q.headers()['next-action'] || !(q.postData() ?? '').includes(PEDIDO) || cortes <= 0) return r.continue()
    cortes--
    await r.fetch().catch(() => {})
    return r.abort('failed')
  })
  await boton(req, 'Pedir revisión a Tesorería').click()
  await req.getByRole('alert').filter({ hasText: 'No llegó la respuesta' }).waitFor({ timeout: 30000 }).catch(() => {})
  cortando = false
  await req.locator('textarea[name=concepto]').fill('Revisar además si pagó el flete.')
  await boton(req, 'Pedir revisión a Tesorería').click()
  await req.locator('[data-ya-entro]').waitFor({ timeout: 30000 }).catch(() => {})
  const yaQuedo = limpio(await req.locator('[data-ya-entro]').innerText().catch(() => ''))
  comprobar(yaQuedo.includes('ya quedó registrado la primera vez') && (await boton(req, 'Pedir revisión a Tesorería').count()) === 0,
    `reenviado con otro texto, dice que el primero ya quedó y no ofrece enviarlo otra vez («${yaQuedo}»)`)
  await capturar(req, `ot-avanza-${ancho}-11-pedido-ya-quedo.png`, req.locator('#revision-salida'))
  await req.waitForTimeout(1500)
  comprobar((await req.locator('[data-ya-entro]').count()) === 1, 'y el aviso se queda hasta que se pide ver cómo quedó')
  await boton(req, 'Ver cómo quedó').click()
  await req.getByText('Pedido enviado').first().waitFor({ timeout: 30000 }).catch(() => {})
  comprobar((await req.getByText(PEDIDO).count()) >= 1 && (await req.locator('[data-ya-entro]').count()) === 0, 'la pantalla queda al día, con lo que se escribió la primera vez')
  const pedida = await hasta(
    async () => (await consulta(`select id::text, estado from public.registro_vehiculo_revisiones where registro_id = $1 order by creado_en desc limit 1`, [entregada.registro]))[0],
    (r) => r?.estado === 'PENDIENTE',
  )
  comprobar(pedida?.estado === 'PENDIENTE', `Requerimientos pide la revisión de la salida y la base la guarda pendiente (${pedida?.estado})`)

  // Tesorería la responde: puede salir.
  const tes = await sesion('tesoreria', ancho)
  await ir(tes, '/tesoreria/por-cobrar')
  const revision = tes.locator(`article[data-revision="${pedida?.id}"]`)
  await revision.waitFor({ timeout: 30000 }).catch(() => {})
  comprobar((await revision.count()) === 1, 'Tesorería ve la salida por revisar en Cuentas por cobrar')
  await revision.locator('select[id^="salida-estado-"]').selectOption({ label: 'Revisada: puede salir' })
  await revision.locator('textarea').first().fill('Cobrada por completo; puede salir.')
  await revision.getByRole('button', { name: 'Responder' }).click()
  await revision.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  const respondida = await hasta(async () => (await consulta('select estado from public.registro_vehiculo_revisiones where id = $1', [pedida?.id]))[0], (r) => r?.estado === 'ATENDIDA')
  comprobar(respondida?.estado === 'ATENDIDA', `Tesorería responde «puede salir» y la base lo guarda (${respondida?.estado})`)

  // Requerimientos marca la salida, con su foto.
  await ir(req, '/vehiculos')
  const fila = req.locator('tr', { hasText: PLACA_A_LA_VISTA })
  await fila.waitFor({ timeout: 30000 })
  comprobar((await fila.getByText('Puede salir', { exact: true }).locator('visible=true').count()) >= 1, 'el vehículo figura «Puede salir»')
  await fila.getByRole('button', { name: 'Marcar salida' }).locator('visible=true').click()
  const salida = req.getByRole('dialog')
  await salida.waitFor({ timeout: 15000 })
  if (deAyer) await salida.locator('input[name="salida_en"]').fill(AYER_A_LAS_1630)
  await salida.locator('textarea').fill('Sale entregado a su conductor. Se toman las fotos en la puerta.')
  const galeria = salida.locator('input[type="file"]:not([capture])')
  await ((await galeria.count()) ? galeria.first() : salida.locator('input[type="file"]').first()).setInputFiles({ name: 'salida-de-prueba.jpg', mimeType: 'image/jpeg', buffer: FOTO })
  const registrar = salida.getByRole('button', { name: 'Registrar salida' })
  await req.waitForFunction(() => !document.body.innerText.includes('subiendo…'), null, { timeout: 60000 }).catch(() => {})
  await hasta(() => registrar.isEnabled().catch(() => false), Boolean, 60000)
  await sinDesborde(req, `${ancho}, ventana de la salida del vehículo`)
  await capturar(req, `ot-avanza-${ancho}-11-salida-del-vehiculo.png`)
  const antesDeLaSalida = await horaDeLaBase()
  await registrar.click()
  await salida.waitFor({ state: 'hidden', timeout: 60000 }).catch(() => {})
  await fila.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})

  // La base: el vehículo salió y la OT quedó entregada, sola y sin acta.
  const [vehiculo] = await consulta(
    `select to_char(salida_en at time zone 'America/Lima', 'DD/MM/YYYY') as salio,
            (select count(*)::int from public.registro_vehiculo_fotos f where f.registro_id = v.id and f.momento = 'SALIDA') as fotos
       from public.registro_vehiculos v where v.id = $1`,
    [entregada.registro],
  )
  comprobar(vehiculo.salio === SALIO && vehiculo.fotos === 1, `la base guarda la salida del vehículo del ${vehiculo.salio}, con su foto (${vehiculo.fotos})`)
  const sinActa = await hasta(() => estadoDe(entregada.id), (e) => e.estado === 'ENTREGADA')
  comprobar(sinActa.estado === 'ENTREGADA' && sinActa.segun === 'SALIDA_DEL_VEHICULO' && sinActa.detalle === frase && sinActa.desde === HOY,
    `y pasó la OT sola a «Entregada», sin esperar el acta (${JSON.stringify(sinActa)})`)
  const [rastro] = await consulta(
    `select (select count(*)::int from public.ot_entregas e where e.orden_id = $1) as actas,
            (select count(*)::int from public.ot_bitacora b
              where b.orden_id = $1 and b.creado_en >= $3::timestamptz and b.datos ->> 'automatico' = 'true'
                and b.descripcion = 'El estado salió de lo registrado. ' || $2) as pasos`,
    [entregada.id, frase, antesDeLaSalida],
  )
  comprobar(rastro.actas === 0 && rastro.pasos === 1, `sin acta (${rastro.actas}) y con el paso anotado una vez en el historial (${rastro.pasos})`)

  // Administración: «Te toca», la lista, la cabecera y la tarjeta.
  const adm = await sesion('administracion', ancho)
  let espera = await loQueEspera()
  let filas = await teToca(adm)
  const porLiberar = filas.find((f) => f.texto.includes('liberación de Tesorería'))
  comprobar(Boolean(porLiberar) && porLiberar.cantidad === espera.sin_liberar && /ya sali/.test(porLiberar.texto) && porLiberar.href === '/ordenes?acta=falta',
    `«Te toca» de Administración dice que ya salió: «${porLiberar?.texto}» (${porLiberar?.cantidad}, y en la base ${espera.sin_liberar})`)
  const [{ n: entregadasConActa }] = await consulta(
    `select count(*)::int as n from public.ordenes_trabajo o
      where o.estado = 'ENTREGADA' and o.tipo_trabajo not in ${NO_PIDEN_ACTA} and exists (select 1 from public.ot_entregas e where e.orden_id = o.id)`,
  )
  const porFacturar = filas.find((f) => f.texto.includes('sin facturar') && f.href?.startsWith('/ordenes'))
  comprobar((porFacturar?.cantidad ?? 0) === entregadasConActa, `y no la cuenta entre las entregadas sin facturar (${porFacturar?.cantidad ?? 0}, y con acta en la base ${entregadasConActa})`)
  await capturar(adm, `ot-avanza-${ancho}-12-te-toca-ya-salio.png`)
  await ir(adm, '/ordenes?acta=falta')
  const enlace = adm.locator(`a[href="/ordenes/${entregada.id}?vista=entrega"]`).locator('visible=true')
  await enlace.first().waitFor({ timeout: 30000 }).catch(() => {})
  comprobar((await enlace.count()) >= 1, `la lista con «Falta el acta» trae la OT ${NUMERO}, ya entregada`)
  // Entregada y sin acta: la excepción entre las entregadas lleva su marca.
  const marca = marcaSinActa(adm, entregada.id)
  comprobar((await marca.count()) === 1 && limpio(await marca.first().innerText().catch(() => '')) === 'Sin acta'
    && (await adm.locator('[data-sin-acta]').locator('visible=true').count()) === (await entregadasSinActa()),
    `y le pone la marca «Sin acta», que solo lleva la entregada que salió sin su acta (${await marca.count()})`)
  await sinDesborde(adm, `${ancho}, lista con una entregada sin acta`)
  await sinDesbordeEnLaTabla(adm, `${ancho}, lista con una entregada sin acta`)
  await capturar(adm, `ot-avanza-${ancho}-13-lista-ya-salio.png`)

  await ir(adm, `/ordenes/${entregada.id}`)
  let linea = await lineaDelEstado(adm)
  // El día se dice una vez: si la OT está entregada desde el mismo día en que
  // salió el vehículo, la frase termina en «ese día».
  comprobar(linea.estado === 'ENTREGADA' && linea.segun === 'SALIDA_DEL_VEHICULO' && linea.texto.startsWith(`Entregada desde el ${HOY}`) && linea.texto.includes(fraseEnLaCabecera)
    && linea.texto.split(HOY).length - 1 === 1,
    `la cabecera dice por qué está entregada, con el día de hoy una sola vez: «${linea.texto}»`)
  const sinSuActa = adm.locator('[data-entregada-sin-acta]')
  const avisoSinActa = (await sinSuActa.count()) ? limpio(await sinSuActa.first().innerText()) : ''
  comprobar((await sinSuActa.getAttribute('data-entregada-sin-acta').catch(() => null)) === 'la-registra' && (await sinSuActa.getAttribute('data-falta-primero').catch(() => null)) === 'liberacion'
    && avisoSinActa.includes('Entregada sin acta de conformidad. Primero falta la liberación de Tesorería: libera la salida y después registra el acta con «Registrar acta». Sin acta la OT no se marca facturada.'),
    `y el aviso le dice a Administración que primero va la liberación: «${avisoSinActa}»`)
  comprobar((await boton(adm, 'Registrar acta').count()) === 0 && (await boton(adm, 'Marcar facturada').count()) === 0 && (await boton(adm, 'Registrar entrega').count()) === 0,
    'todavía no ofrece «Registrar acta», que la base rechazaría sin la liberación, ni «Marcar facturada»')
  const irALaSalida = adm.locator('[data-ir-a-la-salida]')
  comprobar(limpio(await irALaSalida.innerText().catch(() => '')) === 'Ir a liberar la salida', 'el enlace del aviso se llama «Ir a liberar la salida»')
  await sinDesborde(adm, `${ancho}, OT entregada sin acta`)
  await capturar(adm, `ot-avanza-${ancho}-14-entregada-sin-acta.png`)
  await irALaSalida.click()
  await adm.waitForURL(/vista=entrega#salida-de-la-unidad/, { timeout: 30000 }).catch(() => {})
  await conReact(adm)
  const tarjeta = adm.locator('#salida-de-la-unidad')
  await tarjeta.waitFor({ timeout: 30000 })
  let pasos = limpio(await tarjeta.innerText())
  comprobar(adm.url().includes('vista=entrega#salida-de-la-unidad') && (await tarjeta.getAttribute('data-ya-salio')) === 'si'
    && pasos.includes('0 de 4 pasos registrados') && pasos.includes(`${frase} Siguiente: Tesorería libera la salida.`),
    `«Ir a liberar la salida» baja a la tarjeta, que dice que ya salió y qué sigue: «${pasos.slice(0, 220)}»`)
  comprobar((await boton(adm, 'Liberar salida').count()) === 1, 'y ahí está «Liberar salida», que es lo que el aviso pide')
  comprobar(pasos.includes('Falta confirmar que el cliente está al día: sin eso el acta no se registra.') && !pasos.includes('antes de que la unidad salga'),
    'y el paso de la liberación ya no habla de «antes de que la unidad salga»: dice que sin ella el acta no se registra')
  await capturar(adm, `ot-avanza-${ancho}-15-salida-de-la-unidad-ya-salio.png`, tarjeta)

  // El candado que se queda vale igual con la unidad afuera: mientras falte la
  // liberación el acta no se ofrece —la base la rechazaría, y lo prueba el check
  // 581—, y su paso dice qué va primero.
  const [{ n: actas }] = await consulta('select count(*)::int as n from public.ot_entregas where orden_id = $1', [entregada.id])
  comprobar(pasos.includes('Primero se necesita la liberación de Tesorería.') && (await boton(adm, 'Registrar acta').count()) === 0 && actas === 0,
    `el paso del acta dice que primero va la liberación, y no hay botón que lleve a un rechazo (actas: ${actas})`)

  // Quien consulta y no tiene paso que dar (Supervisión) no recibe el aviso
  // ámbar: se lo dice la línea del estado, sin color, con lo que va primero
  // (la liberación) y quién registra el acta, como «Entre áreas».
  const sup = await sesion('sup.prd', ancho)
  await ir(sup, `/ordenes/${entregada.id}`)
  const deSup = await lineaDelEstado(sup)
  comprobar(deSup.estado === 'ENTREGADA' && (await sup.locator('[data-estado-de-la-ot][data-le-falta-el-acta]').count()) === 1
    && deSup.texto.includes(fraseEnLaCabecera)
    && deSup.texto.endsWith('Le falta su acta de conformidad: primero espera la liberación de Tesorería, y después la registra Administración.'),
    `a Supervisión, que consulta, se lo dice la línea del estado: «${deSup.texto}»`)
  comprobar((await sup.locator('[data-entregada-sin-acta]').count()) === 0 && (await boton(sup, 'Registrar acta').count()) === 0 && (await boton(sup, 'Liberar salida').count()) === 0,
    'sin el aviso ámbar ni botones: no tiene paso que dar')
  comprobar((await adm.locator('[data-estado-de-la-ot][data-le-falta-el-acta]').count()) === 0, 'y a Administración, que ya lo lee en su aviso, la línea no se lo repite')
  await sinDesborde(sup, `${ancho}, OT entregada sin acta vista por Supervisión`)
  await capturar(sup, `ot-avanza-${ancho}-14b-entregada-sin-acta-quien-consulta.png`)

  // Gerencia consulta: el tablero, la cabecera sin botón del acta y el expediente.
  const ger = await sesion('gerencia', ancho)
  await ir(ger, '/entre-areas')
  const enTesoreria = ger.locator(`[data-area-entre-areas="Tesorería"] tr[data-entre-areas="orden:${entregada.id}"]`)
  const loQueDice = (await enTesoreria.count()) ? limpio(await enTesoreria.first().innerText()) : ''
  comprobar((await enTesoreria.count()) === 1 && loQueDice.includes(`OT ${NUMERO}`)
    && loQueDice.includes('Libera la salida: la unidad ya salió de la planta, y sin la liberación el acta de conformidad no se registra.')
    && (await ger.locator(`[data-area-entre-areas="Administración"] tr[data-entre-areas="orden:${entregada.id}"]`).count()) === 0,
    `Gerencia la ve en «Entre áreas» esperando primero a Tesorería: «${loQueDice.slice(0, 190)}»`)
  await sinDesborde(ger, `${ancho}, «Entre áreas»`)
  if (await enTesoreria.count()) await capturar(ger, `ot-avanza-${ancho}-16-entre-areas-espera-la-liberacion.png`, enTesoreria.first())
  await ir(ger, `/ordenes/${entregada.id}`)
  const paraGerencia = ger.locator('[data-entregada-sin-acta]')
  const avisoDeGerencia = (await paraGerencia.count()) ? limpio(await paraGerencia.first().innerText()) : ''
  comprobar((await paraGerencia.getAttribute('data-entregada-sin-acta').catch(() => null)) === 'la-espera' && (await paraGerencia.getAttribute('data-falta-primero').catch(() => null)) === 'liberacion'
    && avisoDeGerencia.includes('Primero falta la liberación de Tesorería: libera la salida para que Administración registre el acta.'),
    `a Gerencia el aviso le dice que primero va la liberación y quién registra el acta: «${avisoDeGerencia}»`)
  comprobar((await boton(ger, 'Registrar acta').count()) === 0 && (await boton(ger, 'Marcar facturada').count()) === 0, 'y Gerencia no tiene «Registrar acta» ni «Marcar facturada»: consulta')
  await sinDesborde(ger, `${ancho}, OT entregada sin acta vista por Gerencia`)
  await ir(ger, `/ordenes/${entregada.id}/expediente`)
  const deGer = await salidaEnElExpediente(ger)
  comprobar(deGer.dice.startsWith(SALIO) && deGer.hito.startsWith(SALIO),
    `el expediente dice una sola salida de planta, la del vehículo: «${deGer.dice}», y en la línea de tiempo «${deGer.hito}»`)
  if (await deGer.dato.count()) await capturar(ger, `ot-avanza-${ancho}-17-expediente-salida-de-planta.png`, deGer.dato)

  // Tesorería: su expediente dice la misma salida aunque no vea el registro de
  // vehículos, y la cabecera le dice que su paso es el primero.
  await ir(tes, `/ordenes/${entregada.id}/expediente`)
  const deTes = await salidaEnElExpediente(tes)
  comprobar(deTes.dice.startsWith(SALIO) && deTes.hito.startsWith(SALIO),
    `a Tesorería, que no ve el registro de vehículos, el expediente le dice la misma salida: «${deTes.dice}», y en la línea de tiempo «${deTes.hito}»`)
  await ir(tes, `/ordenes/${entregada.id}?vista=entrega`)
  linea = await lineaDelEstado(tes)
  comprobar(linea.estado === 'ENTREGADA' && linea.texto.includes(fraseEnLaCabecera), `Tesorería abre la OT y lee que la unidad ya salió: «${linea.texto.slice(0, 140)}»`)
  const paraTes = tes.locator('[data-entregada-sin-acta]')
  const avisoDeTes = (await paraTes.count()) ? limpio(await paraTes.first().innerText()) : ''
  comprobar((await paraTes.getAttribute('data-entregada-sin-acta').catch(() => null)) === 'la-espera' && (await paraTes.getAttribute('data-falta-primero').catch(() => null)) === 'liberacion'
    && avisoDeTes.includes('Primero falta la liberación de Tesorería: libera la salida para que Administración registre el acta. Sin acta la OT no se marca facturada.')
    && limpio(await tes.locator('[data-ir-a-la-salida]').innerText().catch(() => '')) === 'Ir a liberar la salida',
    `y el aviso le dice a Tesorería que su liberación va primero: «${avisoDeTes}»`)
  comprobar((await boton(tes, 'Registrar acta').count()) === 0, 'sin «Registrar acta»: no es su paso')
  await sinDesborde(tes, `${ancho}, OT entregada sin acta vista por Tesorería`)
  await tes.locator('#observacion-liberacion').fill('Cobrada por completo; el cliente está al día.')
  await boton(tes, 'Liberar salida').click()
  await tes.getByText('1 de 4 pasos registrados').waitFor({ timeout: 30000 }).catch(() => {})
  const [liberacion] = await consulta(
    `select count(*)::int as n, min(u.correo) as quien from public.liberaciones_tesoreria l join public.usuarios u on u.id = l.liberado_por where l.orden_id = $1`,
    [entregada.id],
  )
  comprobar(liberacion.n === 1 && liberacion.quien === 'tesoreria.local@metalwork.test', `Tesorería libera la salida y la base la guarda a su nombre (${liberacion.n})`)
  await sinDesborde(tes, `${ancho}, OT liberada vista por Tesorería`)
  // Ya liberada, a Tesorería no le queda paso: el aviso ámbar se va y lo dice
  // la línea del estado, sin color, con quién registra el acta.
  await tes.locator('[data-estado-de-la-ot][data-le-falta-el-acta]').waitFor({ timeout: 30000 }).catch(() => {})
  const deTesLiberada = await lineaDelEstado(tes)
  comprobar((await tes.locator('[data-entregada-sin-acta]').count()) === 0
    && deTesLiberada.texto.endsWith('Le falta su acta de conformidad: la registra Administración.'),
    `liberada, Tesorería ya no tiene paso: sin aviso ámbar, y la línea dice quién registra el acta: «${deTesLiberada.texto.slice(-120)}»`)
  await ir(ger, '/entre-areas')
  const enAdministracion = ger.locator(`[data-area-entre-areas="Administración"] tr[data-entre-areas="orden:${entregada.id}"]`)
  const loQueDiceAhora = (await enAdministracion.count()) ? limpio(await enAdministracion.first().innerText()) : ''
  comprobar((await enAdministracion.count()) === 1 && loQueDiceAhora.includes('Registra el acta de conformidad: la unidad ya salió de la planta.')
    && (await ger.locator(`[data-area-entre-areas="Tesorería"] tr[data-entre-areas="orden:${entregada.id}"]`).count()) === 0,
    `liberada, en «Entre áreas» pasa de Tesorería a Administración: «${loQueDiceAhora.slice(0, 170)}»`)
  if (await enAdministracion.count()) await capturar(ger, `ot-avanza-${ancho}-18-entre-areas-espera-el-acta.png`, enAdministracion.first())

  // Administración registra el acta: toma la fecha de la salida.
  espera = await loQueEspera()
  filas = await teToca(adm)
  const porActa = filas.find((f) => /esperan? el acta de entrega/.test(f.texto))
  comprobar(Boolean(porActa) && porActa.cantidad === espera.liberadas && /ya sali/.test(porActa.texto),
    `«Te toca» de Administración pasa al acta, y dice que ya salió: «${porActa?.texto}» (${porActa?.cantidad}, y en la base ${espera.liberadas})`)
  await ir(adm, `/ordenes/${entregada.id}?vista=entrega`)
  const yaLiberada = adm.locator('[data-entregada-sin-acta]')
  const avisoYaLiberada = (await yaLiberada.count()) ? limpio(await yaLiberada.first().innerText()) : ''
  comprobar((await yaLiberada.getAttribute('data-entregada-sin-acta').catch(() => null)) === 'la-registra' && (await yaLiberada.getAttribute('data-falta-primero').catch(() => null)) === 'acta'
    && avisoYaLiberada.includes('Entregada sin acta de conformidad. Regístrala con «Registrar acta»: sin ella la OT no se marca facturada.') && !avisoYaLiberada.includes('Primero falta'),
    `liberada, el aviso de Administración pasa al acta: «${avisoYaLiberada}»`)
  comprobar((await boton(adm, 'Registrar acta').count()) === 1 && (await boton(adm, 'Marcar facturada').count()) === 0 && (await boton(adm, 'Registrar entrega').count()) === 0,
    'y recién ahora ofrece «Registrar acta»; todavía no «Marcar facturada»')
  const pasoDelActa = limpio(await adm.locator('#salida-de-la-unidad').innerText())
  comprobar(pasoDelActa.includes('Salida liberada. Usa «Registrar acta» en la cabecera para guardar la conformidad del cliente.'), 'la tarjeta manda al mismo botón, «Registrar acta»')
  await capturar(adm, `ot-avanza-${ancho}-19-liberada-falta-el-acta.png`)
  await boton(adm, 'Registrar acta').click()
  const ventana = await llenarActa(adm, 'Persona de Prueba')
  const dice = limpio(await ventana.innerText())
  comprobar(dice.includes(`${frase} El acta lleva esa fecha y la garantía corre desde ese día.`),
    `la ventana del acta dice de qué fecha queda: «${dice.slice(0, 230)}»`)
  // Ya liberada, la ventana no vuelve a pedir la liberación de Tesorería.
  comprobar(!dice.includes('liberada por Tesorería'), 'y, con la salida ya liberada, no vuelve a pedir la liberación')
  comprobar((await ventana.locator('#garantia_meses').inputValue()) === '12', 'y propone los 12 meses de garantía de una carrocería')
  await sinDesborde(adm, `${ancho}, ventana del acta`)
  await capturar(adm, `ot-avanza-${ancho}-20-acta-con-la-fecha-de-la-salida.png`)
  await ventana.getByRole('button', { name: 'Registrar acta' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {})
  await adm.getByText('2 de 4 pasos registrados').waitFor({ timeout: 30000 }).catch(() => {})
  const [acta] = await consulta(
    `select numero, to_char(fecha_entrega, 'DD/MM/YYYY') as fecha, to_char(garantia_vence, 'DD/MM/YYYY') as vence, garantia_meses as meses,
            to_char((fecha_entrega + make_interval(months => garantia_meses))::date, 'DD/MM/YYYY') as debe_vencer
       from public.ot_entregas where orden_id = $1`,
    [entregada.id],
  )
  comprobar(acta?.fecha === SALIO && acta?.vence === acta?.debe_vencer, `el acta ${acta?.numero} queda con la fecha de la salida (${acta?.fecha}) y la garantía corre desde ese día (vence el ${acta?.vence})`)
  const conActa = await hasta(() => estadoDe(entregada.id), (e) => e.segun === 'ACTA')
  comprobar(conActa.estado === 'ENTREGADA' && conActa.segun === 'ACTA' && conActa.detalle === `Acta de conformidad ${acta?.numero} del ${SALIO}.`,
    `y la base deja dicho que la respalda su acta (${JSON.stringify(conActa)})`)
  await ir(adm, `/ordenes/${entregada.id}?vista=entrega`)
  linea = await lineaDelEstado(adm)
  comprobar(linea.segun === 'ACTA' && linea.texto.includes(`Acta de conformidad ${acta?.numero} del ${SALIO}.`), `la cabecera: «${linea.texto}»`)
  comprobar((await adm.locator('[data-entregada-sin-acta]').count()) === 0 && (await boton(adm, 'Registrar acta').count()) === 0 && (await boton(adm, 'Marcar facturada').count()) === 1,
    'se va el aviso y el botón del acta, y ya ofrece «Marcar facturada»')
  // Quien no ve el registro de vehículos lee lo mismo que Administración: la
  // unidad ya salió. Antes, con el acta registrada, su tarjeta volvía a pedir
  // «avisar que la unidad puede cruzar».
  await ir(tes, `/ordenes/${entregada.id}?vista=entrega`)
  const deTesoreria = tes.locator('#salida-de-la-unidad')
  await deTesoreria.waitFor({ timeout: 30000 })
  const paraTesoreria = limpio(await deTesoreria.innerText())
  comprobar((await deTesoreria.getAttribute('data-ya-salio')) === 'si' && paraTesoreria.includes(`${frase} Siguiente: quien coordina la entrega confirma el aviso a portería.`)
    && paraTesoreria.includes('La unidad ya cruzó la puerta: confirmar el aviso deja el circuito completo.') && !paraTesoreria.includes('puede cruzar'),
    `con el acta registrada, a Tesorería la tarjeta le sigue diciendo que la unidad ya salió: «${paraTesoreria.slice(0, 170)}»`)

  // Lo que falta del circuito, dicho para una unidad que ya cruzó la puerta.
  pasos = limpio(await adm.locator('#salida-de-la-unidad').innerText())
  comprobar(pasos.includes('2 de 4 pasos registrados') && pasos.includes(`${frase} Siguiente: quien coordina la entrega confirma el aviso a portería.`)
    && pasos.includes('La unidad ya cruzó la puerta: confirmar el aviso deja el circuito completo.'),
    `el paso 3 no pide avisar que «puede cruzar»: «${pasos.slice(0, 200)}»`)
  comprobar(pasos.includes(`${acta?.numero} del ${SALIO}`) && !pasos.includes('Registrada el'), `y el paso del acta la nombra con su número y la fecha de la salida (${acta?.numero} del ${SALIO})`)
  await boton(adm, 'Avisar a portería').click()
  await adm.getByText('3 de 4 pasos registrados').waitFor({ timeout: 30000 }).catch(() => {})
  pasos = limpio(await adm.locator('#salida-de-la-unidad').innerText())
  comprobar(pasos.includes('La unidad ya salió. Falta la constancia de quien entregó.') && !pasos.includes('quien entregó: quién retiró'),
    'el paso 4 pide solo la constancia de quien entregó, sin repetir lo que pregunta su campo')
  // El paso no vuelve a registrar una salida que ya consta: se llama «Constancia
  // de salida», su campo pregunta quién retiró la unidad y su botón la registra.
  const laConstancia = adm.locator('[data-registrar-constancia]').locator('visible=true')
  comprobar(pasos.includes('Constancia de salida') && !pasos.includes('Salida física del vehículo')
    && (await adm.getByLabel('Quién retiró la unidad').locator('visible=true').count()) === 1
    && pasos.includes('Confirmo que la unidad de esta orden ya salió de la planta.')
    && (await laConstancia.getAttribute('data-registrar-constancia').catch(() => null)) === 'ya-salio'
    && limpio(await laConstancia.innerText().catch(() => '')) === 'Registrar constancia' && (await boton(adm, 'Registrar salida física').count()) === 0,
    'y se llama «Constancia de salida», con «Quién retiró la unidad» y el botón «Registrar constancia»')
  await sinDesborde(adm, `${ancho}, falta la constancia`)
  await capturar(adm, `ot-avanza-${ancho}-21-falta-la-constancia.png`, adm.locator('#salida-de-la-unidad'))
  await adm.locator('#constancia-salida').fill('Retiró la unidad el conductor del cliente, con su documento a la vista.')
  await adm.locator('input[name="confirmada"]').check()
  await laConstancia.click()
  await adm.getByText('4 de 4 pasos registrados').waitFor({ timeout: 30000 }).catch(() => {})
  const [cierre] = await consulta(
    `select e.salida_confirmada_en is not null as avisada, (select count(*)::int from public.ot_salidas s where s.entrega_id = e.id) as fisicas
       from public.ot_entregas e where e.orden_id = $1`,
    [entregada.id],
  )
  pasos = limpio(await adm.locator('#salida-de-la-unidad').innerText())
  comprobar(cierre?.avisada === true && cierre?.fisicas === 1 && pasos.includes('4 de 4 pasos registrados')
    && pasos.includes('Constancia de salida registrada. El circuito de entrega está completo.') && !pasos.includes('Salida física'),
    `la base guarda el aviso y la constancia: 4 de 4, dicho como constancia (${JSON.stringify(cierre)})`)
  await sinDesborde(adm, `${ancho}, circuito completo con la unidad afuera`)

  // Con el acta y la constancia registradas hoy, la salida de planta sigue
  // siendo la del vehículo, también para quien no ve su registro.
  await ir(tes, `/ordenes/${entregada.id}/expediente`)
  const alFinal = await salidaEnElExpediente(tes)
  comprobar(alFinal.dice.startsWith(SALIO) && alFinal.hito.startsWith(SALIO),
    `con todo registrado, el expediente de Tesorería sigue diciendo que salió el ${SALIO}: «${alFinal.dice}», y en la línea de tiempo «${alFinal.hito}»`)

  // Ya con su acta, en la lista es una entregada más: sin la marca.
  await ir(adm, '/ordenes?estado=ENTREGADA')
  const yaConActa = adm.locator(`a[href^="/ordenes/${entregada.id}"]`).locator('visible=true')
  await yaConActa.first().waitFor({ timeout: 30000 }).catch(() => {})
  comprobar((await yaConActa.count()) >= 1 && (await marcaSinActa(adm, entregada.id).count()) === 0
    && (await adm.locator('[data-sin-acta]').locator('visible=true').count()) === (await entregadasSinActa()),
    `con su acta, la lista de entregadas trae la OT ${NUMERO} sin la marca «Sin acta»`)
  // El historial cuenta el paso que dio el sistema, una vez.
  await ir(adm, `/ordenes/${entregada.id}?vista=bitacora`)
  const porLoRegistrado = adm.locator('li', { has: adm.locator('[data-por-lo-registrado]') }).filter({ hasText: frase })
  const enElHistorial = (await porLoRegistrado.count()) ? limpio(await porLoRegistrado.first().innerText()) : ''
  comprobar((await porLoRegistrado.count()) >= 1 && enElHistorial.includes('Entregada') && !/ENTREGADA|TERMINADA/.test(enElHistorial), `el historial lo cuenta «por lo registrado»: «${enElHistorial.slice(0, 220)}»`)
  if (await porLoRegistrado.count()) await capturar(adm, `ot-avanza-${ancho}-22-historial-salida.png`, porLoRegistrado.first())
}

// ============================================================ el recorrido
try {
  for (const ancho of ANCHOS) {
    await elInicio(ancho)
    await aprobar(ancho)
    await elCaminoDeSiempre(ancho)
    await elCaminoNuevo(ancho)
    await cerrarSesiones()
  }
  console.log('')
  const distintos = [...new Set(errores)]
  comprobar(distintos.length === 0, `sin errores en la consola del navegador (${distintos.length})`)
  for (const e of distintos.slice(0, 8)) console.log(`      · ${e}`)
} catch (e) {
  console.error(`\nLa prueba se cortó: ${e.stack ?? e}`)
  fallas.push(`se cortó: ${String(e).split('\n')[0]}`)
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} comprobaciones fallaron:\n${fallas.map((f) => `  · ${f}`).join('\n')}` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
