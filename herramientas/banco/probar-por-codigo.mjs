/**
 * Clic real sobre la migración 20261016110000: Supervisión, Almacén y
 * Requerimientos trabajan por código interno, sin la OT. Con la cuenta de cada
 * puesto (nunca ADMIN):
 *
 *   1. Supervisión general tiene «Seguimiento por código» primero en el menú y
 *      en el teléfono, sin la OT; abre el código y ve sus etapas, la lista de
 *      materiales con el RQ, y los planos de las dos áreas con su PDF, sin botón
 *      para recibirlos. La OT lo manda a Seguimiento.
 *   2. Almacén tiene «Materiales por código» en lo que atiende y abre el código
 *      directo en materiales. La OT lo manda ahí.
 *   3. El supervisor de Maestranza abre «Materiales y pedidos» desde «Planos y
 *      etapas»: ve la lista y el RQ, y solo su plano. No entra a Seguimiento. La
 *      OT la consulta desde la migración 20261202100000, solo para mirar: sin
 *      importes, sin crear, y un enlace viejo a otra pestaña abre el resumen.
 *   4. Requerimientos no puede pedir la revisión con el código a medias; con las
 *      etapas cerradas por sus áreas (100 %) llena la ficha del vehículo, cierra
 *      el ingreso y la salida, la descarga en PDF, adjunta el escaneo firmado (un
 *      archivo que no es PDF no entra) y le pide la revisión a Tesorería. La OT
 *      lo manda a Vehículos.
 *   5. Tesorería tiene el pendiente, ve el pedido con la ficha firmada en
 *      Cuentas por cobrar y lo observa; Requerimientos ve la observación, vuelve
 *      a pedir, y Tesorería la da por revisada.
 *   6. Gerencia ve la ficha y el historial sin poder cambiarlos.
 *   7. Ventas no entra ni al vehículo, ni a su ficha, ni al seguimiento.
 *
 * Va sobre la demostración recién preparada, una vez por base: toma el código
 * con un vehículo en la planta que tenga lista de materiales, un RQ y planos de
 * Maestranza y de Producción. Las etapas que le faltan las cierra el supervisor
 * de cada área con `marcar_etapa_codigo`, y la cuenta de Supervisión General,
 * que no es un puesto del banco, la da de alta el propio recorrido.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * PGHOST, PGPORT, PGUSER, BANCO_CHROMIUM, CAPTURAS, y para otra unidad CODIGO,
 * VEHICULO y PLACA (como la guarda la base: sin guion ni espacios).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { abrir, quieta, recargar } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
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

// ------------------------------------------------------------------ la base: qué unidad y qué tiene
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const correoDe = (puesto) => `${puesto}.local@metalwork.test`

/** Un paso con la función de la base y la sesión del puesto que lo da. */
async function como(puesto, sql, valores = []) {
  const [cuenta] = await consulta('select id from public.usuarios where correo = $1 and activo', [correoDe(puesto)])
  if (!cuenta) throw new Error(`No está la cuenta ${correoDe(puesto)}: corre preparar.sh`)
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [cuenta.id],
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

const [unidad] = await consulta(
  `select v.id, v.placa, v.codigo_interno as codigo
     from public.registro_vehiculos v
    where v.salida_en is null and v.anulado_en is null and public.vehiculo_motivo_exige_codigo(v.motivo)
      and ($1::text is null or v.codigo_interno = $1) and ($2::uuid is null or v.id = $2)
      and not exists (select 1 from public.registro_vehiculo_fichas f where f.registro_id = v.id and f.ingreso_cerrado_en is not null)
      and exists (select 1 from public.codigo_materiales m where m.codigo_interno = v.codigo_interno and m.quitado_en is null)
      and exists (select 1 from public.requerimientos r where r.codigo_interno = v.codigo_interno and r.estado <> 'ANULADO')
      and (select count(distinct a.codigo) from public.codigo_planos p join public.areas a on a.id = p.area_id
            where p.codigo_interno = v.codigo_interno and p.anulado_en is null and a.codigo in ('MTZ', 'PRD')) = 2
    order by v.ingreso_en
    limit 1`,
  [process.env.CODIGO ?? null, process.env.VEHICULO ?? null],
)
if (!unidad) {
  console.error('No hay un vehículo en la planta con la ficha sin llenar y su código con materiales, RQ y planos de las dos áreas: va sobre la base recién preparada (preparar.sh).')
  process.exit(1)
}
const CODIGO = unidad.codigo
const VEHICULO = unidad.id
const PLACA = process.env.PLACA ?? unidad.placa
const materiales = await consulta(
  `select m.codigo from public.codigo_materiales c join public.materiales m on m.id = c.material_id
    where c.codigo_interno = $1 and c.quitado_en is null order by m.codigo`,
  [CODIGO],
)
const MATERIAL = materiales[0].codigo
const etapas = () =>
  consulta(
    `select e.id, e.nombre, a.codigo as area, e.fin_real, e.fin_plan < (now() at time zone 'America/Lima')::date as pasada
       from public.codigo_etapas e left join public.areas a on a.id = e.area_id
      where e.codigo_interno = $1 and e.quitada_en is null and e.padre_id is null order by e.orden`,
    [CODIGO],
  )
const deLaUnidad = await etapas()
const planosDe = async (area) =>
  (await consulta(
    `select count(*)::int as n from public.codigo_planos p join public.areas a on a.id = p.area_id
      where p.codigo_interno = $1 and p.anulado_en is null and a.codigo = $2`,
    [CODIGO, area],
  ))[0].n
const planosMtz = await planosDe('MTZ')
const planosPrd = await planosDe('PRD')
const [orden] = await consulta(
  `select o.id, o.numero from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
    where u.codigo_interno = $1 and o.estado <> 'ANULADA' order by o.creado_en desc limit 1`,
  [CODIGO],
)
/** El avance con que la base decide la salida, leído con la sesión de Requerimientos. */
const avance = async () => (await como('requerimientos', 'select avance from public.vehiculos_estado_de_salida(array[$1::uuid])', [VEHICULO]))[0]?.avance

// Supervisión General no es un puesto del banco: su cuenta la da de alta el script.
{
  const correo = correoDe('sup.general')
  let [cuenta] = await consulta('select id from public.usuarios where correo = $1', [correo])
  if (!cuenta) {
    ;[cuenta] = await consulta('insert into auth.users (id, email) values (gen_random_uuid(), $1) returning id', [correo])
    await consulta(
      `insert into public.usuarios (id, nombres, apellidos, correo, rol_id)
       select $1, 'Supervisión', 'General', $2, r.id from public.roles r where r.codigo = 'SUPERVISOR_GENERAL'`,
      [cuenta.id, correo],
    )
  }
  await consulta(`update auth.users set encrypted_password = crypt($2, gen_salt('bf')) where email = $1`, [correo, CLAVE])
}
console.log(`     código ${CODIGO}, vehículo ${PLACA}, OT ${orden.numero}: ${deLaUnidad.length} etapas, ${materiales.length} materiales`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, ancho = 1280) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 } })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  // Cerrar el ingreso o la salida pide confirmar.
  pagina.on('dialog', (d) => d.accept())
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

// El globo de lo pendiente va dentro del enlace: el nombre es el de la entrada, sin su número.
const SIN_GLOBO = ', (contando lo pendiente|\\d+ pendientes?|un pendiente no se pudo comprobar)$'
async function menu(pagina) {
  return pagina.locator('nav[aria-label="Menú principal"] > div').evaluateAll((divs, globo) =>
    divs.map((d) => ({
      grupo: d.dataset.grupo,
      items: [...d.querySelectorAll('a')].map((a) => (a.getAttribute('aria-label') ?? a.textContent ?? '').replace(new RegExp(globo), '').trim()),
    })), SIN_GLOBO)
}
async function pestanas(pagina) {
  return pagina.locator('nav[aria-label="Secciones"] a').evaluateAll((as, globo) =>
    as.map((a) => (a.getAttribute('aria-label') ?? a.textContent ?? '').replace(new RegExp(globo), '').trim()), SIN_GLOBO)
}
/** Lo que cuenta el globo de una entrada del menú, con la cuenta que la mira; 0 si no lleva. */
async function globo(pagina, ruta) {
  await abrir(pagina, `${BASE}/`)
  const nombre = (await pagina.locator(`nav a[href="${ruta}"]`).first().getAttribute('aria-label')) ?? ''
  return Number(/, (\d+) pendientes?$/.exec(nombre)?.[1] ?? 0)
}

const texto = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const PDF = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n')
const NO_PDF = Buffer.from('esto no es un pdf')
const seguimiento = (vista) => `${BASE}/seguimiento/codigo?${new URLSearchParams({ codigo: CODIGO, ...(vista ? { vista } : {}) })}`
const vehiculo = `${BASE}/vehiculos/${VEHICULO}`
const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
const sinErrores = (quien, errores) =>
  comprobar(errores.length === 0, `${quien} sin errores de consola${errores.length ? `: ${errores.join(' / ')}` : ''}`)

/** La OT, por la lista y por un enlace viejo, lo manda a lo que la reemplaza para su puesto. */
async function sinOt(pagina, quien, destino) {
  await abrir(pagina, `${BASE}/ordenes`)
  const lista = new URL(pagina.url())
  await abrir(pagina, `${BASE}/ordenes/00000000-0000-4000-8000-000000000001?vista=entrega`)
  const una = new URL(pagina.url())
  comprobar(
    `${lista.pathname}${lista.search}` === destino && `${una.pathname}${una.search}` === destino,
    `${quien}: la OT lo manda a ${destino} (${lista.pathname}${lista.search} y ${una.pathname}${una.search})`,
  )
}

/** Abre las categorías de la ficha y marca cada punto de una fase. */
async function marcarPuntos(pagina, fase, observado) {
  const cerrada = pagina.locator('details[data-categoria]:not([open]) > summary')
  while ((await cerrada.count()) > 0) await cerrada.first().click()
  const puntos = await pagina.locator(`select[name^="${fase}_"]`).all()
  for (const [i, s] of puntos.entries()) await s.selectOption(i === 0 && observado ? 'OBSERVADO' : 'CONFORME')
  return puntos.length
}

// ------------------------------------------------------------------ 1. Supervisión general
{
  const { pagina, contexto, errores } = await entrar(correoDe('sup.general'))
  const m = await menu(pagina)
  const propio = m.find((g) => g.grupo === 'Supervisión general')
  comprobar(propio?.items[0] === 'Seguimiento por código', `su primer grupo empieza por el seguimiento: ${propio?.items.join(' | ')}`)
  comprobar(!m.flatMap((g) => g.items).includes('Órdenes de trabajo'), 'sin «Órdenes de trabajo» en el menú')

  await abrir(pagina, `${BASE}/seguimiento`)
  const fila = pagina.locator(`a[data-codigo="${CODIGO}"]`)
  comprobar((await fila.count()) === 1 && (await texto(fila)).includes(`${deLaUnidad.filter((e) => e.fin_real).length} de ${deLaUnidad.length} terminada`),
    `el código sale en Seguimiento con sus etapas: ${await texto(fila)}`,
  )
  await fila.click()
  await pagina.waitForURL((u) => u.pathname === '/seguimiento/codigo', { timeout: 30000 })
  await quieta(pagina)
  // Las reparte Recursos Humanos desde la migración 20261201300000; las del cronograma del área van debajo de la suya.
  const enPantalla = await pagina.locator('[data-etapa]:not([data-subetapa])').evaluateAll((es) => es.map((e) => e.dataset.etapa))
  comprobar(enPantalla.join(' | ') === deLaUnidad.map((e) => e.nombre).join(' | '), `abre el código en Etapas, con las suyas: ${enPantalla.join(' | ')}`)

  await abrir(pagina, seguimiento('materiales'))
  comprobar((await pagina.locator(`[data-material="${MATERIAL}"]`).count()) === 1, 've la lista de Diseño contra lo comprado y lo salido')
  comprobar((await texto(pagina.locator('main'))).includes('RQ-'), 've el RQ que pidió Maestranza')

  await abrir(pagina, seguimiento('planos'))
  comprobar(
    (await pagina.locator('section[data-area="Maestranza"] [data-plano]').count()) === planosMtz &&
      (await pagina.locator('section[data-area="Producción"] [data-plano]').count()) === planosPrd,
    've los planos de Maestranza y de Producción',
  )
  comprobar((await pagina.getByRole('button', { name: /Marcar recibido/ }).count()) === 0, 'sin botón para recibirlos')
  const href = await pagina.getByRole('link', { name: /Abrir PDF/ }).first().getAttribute('href')
  const r = await contexto.request.get(`${BASE}${href}`, { maxRedirects: 5 })
  comprobar(r.status() === 200 && (await r.body()).subarray(0, 5).toString() === '%PDF-', 'abre el PDF del plano')
  await pagina.screenshot({ path: `${CAPTURAS}/363-sg-planos.png`, fullPage: true })
  await sinOt(pagina, 'Supervisión general', '/seguimiento')
  sinErrores('Supervisión general', errores)

  const telefono = await entrar(correoDe('sup.general'), 390)
  const tabs = await pestanas(telefono.pagina)
  comprobar(tabs[0] === 'Seguimiento' && !tabs.includes('Órdenes'), `en el teléfono: ${tabs.join(' | ')}`)
  await telefono.contexto.close()
}

// ------------------------------------------------------------------ 2. Almacén
{
  const { pagina, errores } = await entrar(correoDe('almacen'))
  const m = await menu(pagina)
  const atender = m.find((g) => g.grupo === 'Por atender')
  comprobar(atender?.items.join(' | ') === 'Atención de requerimiento | Materiales por código', `lo que atiende: ${atender?.items.join(' | ')}`)
  comprobar(!m.flatMap((g) => g.items).includes('Órdenes de trabajo'), 'sin «Órdenes de trabajo» en el menú')
  await pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Materiales por código' }).click()
  await pagina.waitForURL((u) => u.pathname === '/seguimiento', { timeout: 30000 })
  await quieta(pagina)
  const fila = pagina.locator(`a[data-codigo="${CODIGO}"]`)
  comprobar((await texto(fila)).includes(`${materiales.length} ${materiales.length === 1 ? 'material' : 'materiales'} en la lista`), `la lista dice cuántos materiales lleva el código (${materiales.length})`)
  await fila.click()
  await pagina.waitForURL((u) => u.pathname === '/seguimiento/codigo' && u.searchParams.get('vista') === 'materiales', { timeout: 30000 })
  await quieta(pagina)
  comprobar((await pagina.locator(`[data-material="${MATERIAL}"]`).count()) === 1, 'y lo abre directo en Materiales')
  await sinOt(pagina, 'Almacén', '/seguimiento?vista=materiales')
  sinErrores('Almacén', errores)

  const telefono = await entrar(correoDe('almacen'), 390)
  const tabs = await pestanas(telefono.pagina)
  // La entrada que era «Tablero» se llama «Dashboard» en todo el menú (`navegacion.ts`).
  comprobar(tabs.join(' | ') === 'Atención | Materiales | Kardex | Dashboard', `en el teléfono: ${tabs.join(' | ')}`)
  await telefono.contexto.close()
}

// ------------------------------------------------------------------ 3. Supervisor de Maestranza
{
  const { pagina, errores } = await entrar(correoDe('sup.mtz'), 390)
  await abrir(pagina, `${BASE}/planos`)
  const tarjeta = pagina.locator(`li[data-codigo="${CODIGO}"]`)
  await tarjeta.getByRole('link', { name: 'Materiales y pedidos' }).click()
  await pagina.waitForURL((u) => u.pathname === '/seguimiento/codigo', { timeout: 30000 })
  await pagina.locator(`[data-material="${MATERIAL}"]`).waitFor({ timeout: 30000 }).catch(() => {})
  comprobar(
    (await pagina.locator(`[data-material="${MATERIAL}"]`).count()) === 1 && (await texto(pagina.locator('main'))).includes('RQ-'),
    'desde «Planos y etapas» ve los materiales y el RQ del código',
  )
  comprobar((await texto(pagina.locator('nav[aria-label="Ruta de navegación"]'))).includes('Planos y etapas'), 'y vuelve a «Planos y etapas»')
  await abrir(pagina, seguimiento('planos'))
  comprobar(
    (await pagina.locator('[data-plano]').count()) === planosMtz && (await pagina.locator('section[data-area="Producción"]').count()) === 0,
    'en Planos ve solo el de su área',
  )
  await abrir(pagina, `${BASE}/seguimiento`)
  comprobar(pagina.url().includes('/sin-permiso'), 'no entra a Seguimiento por código')
  // La OT la consulta desde la migración 20261202100000 (la pidió Producción, y el puesto es uno solo), sin importes.
  const sinImportes = async () => !/S\/\s?\d|US\$\s?\d/.test(await texto(pagina.locator('main')))
  await abrir(pagina, `${BASE}/ordenes`)
  comprobar(
    new URL(pagina.url()).pathname === '/ordenes' && (await texto(pagina.locator('main'))).includes(orden.numero) && (await sinImportes()),
    `la lista de OT la consulta, con la ${orden.numero} y sin importes (${new URL(pagina.url()).pathname})`,
  )
  comprobar((await pagina.locator('main a[href^="/ordenes/nueva"]').count()) === 0, 'sin crear una')
  await abrir(pagina, `${BASE}/ordenes/${orden.id}?vista=entrega`)
  const una = new URL(pagina.url())
  comprobar(
    una.pathname === `/ordenes/${orden.id}` && una.search === '' && (await texto(pagina.locator('main'))).includes(orden.numero) && (await sinImportes()),
    `un enlace viejo a la entrega le abre el resumen de la OT, sin importes (${una.pathname === `/ordenes/${orden.id}` ? 'la OT' : una.pathname}${una.search})`,
  )
  const tabs = await pestanas(pagina)
  comprobar(!tabs.includes('Órdenes'), `en el teléfono: ${tabs.join(' | ')}`)
  sinErrores('Maestranza', errores)
}

// ------------------------------------------------------------------ 4. Requerimientos: la ficha
let antesTesoreria = 0
let antesVehiculos = 0
{
  const { pagina, contexto, errores } = await entrar(correoDe('requerimientos'))
  comprobar(!(await menu(pagina)).flatMap((g) => g.items).includes('Órdenes de trabajo'), 'Requerimientos sin «Órdenes de trabajo» en el menú')
  await sinOt(pagina, 'Requerimientos', '/vehiculos')

  // Con el código a medias no se pide la revisión (migraciones 20261020166000 y 20270101100000).
  const revision = pagina.locator('#revision-salida')
  const antesDeCerrar = await avance()
  await abrir(pagina, vehiculo)
  comprobar(
    antesDeCerrar < 100 &&
      (await texto(revision)).includes('Se pide cuando el código esté terminado') &&
      (await texto(pagina.locator('[data-bloqueo-salida]'))).includes(`va en ${antesDeCerrar} %`) &&
      (await pagina.getByRole('button', { name: 'Pedir revisión a Tesorería' }).count()) === 0,
    `con el código en ${antesDeCerrar} %, la revisión no se pide todavía y dice por qué`,
  )
  // Cada área cierra lo suyo, con la función de la base y la sesión de su supervisor.
  for (const e of await etapas()) {
    if (e.fin_real) continue
    await como(`sup.${e.area.toLowerCase()}`, 'select public.marcar_etapa_codigo($1, $2, $3, $4)',
      [e.id, 'FIN', hoy, e.pasada ? 'Banco: terminada después de lo comprometido' : null])
  }
  await recargar(pagina)
  comprobar(
    (await avance()) === 100 && (await pagina.locator('[data-avance-salida="100"]').count()) === 1,
    `con las etapas cerradas por sus áreas, el código llega al 100 % (${await avance()} %)`,
  )
  comprobar((await texto(revision)).includes('cierra la salida de la ficha'), 'sin ficha cerrada, la revisión dice qué falta')

  // Cerrar el ingreso sin conductor no pasa.
  await pagina.fill('#fv-fi', hoy)
  await marcarPuntos(pagina, 'ingreso')
  await pagina.getByRole('button', { name: 'Cerrar ingreso' }).click()
  await pagina.locator('#ficha [role="alert"]').waitFor({ timeout: 30000 })
  comprobar((await texto(pagina.locator('#ficha [role="alert"]'))).includes('faltan el conductor'), 'cerrar el ingreso sin conductor no pasa')

  await pagina.fill('#fv-marca', 'Volvo')
  await pagina.fill('#fv-ci', 'Conductor de prueba')
  await pagina.fill('#fv-di', '00000000')
  await pagina.fill('#fv-combi', '1/2')
  await pagina.getByRole('button', { name: 'Cerrar ingreso' }).click()
  await pagina.locator('#ficha [role="status"]').filter({ hasText: 'Ingreso cerrado' }).waitFor({ timeout: 30000 })
  await recargar(pagina)
  comprobar((await texto(pagina.locator('#ficha'))).includes('Ingreso cerrado el'), 'el ingreso queda cerrado')
  comprobar(await pagina.locator('select[name^="ingreso_"]').first().isDisabled(), 'y sus puntos ya no se cambian')

  await pagina.fill('#fv-cs', 'Conductor de prueba')
  await pagina.fill('#fv-fs', hoy)
  await pagina.fill('#fv-tr', 'Fabricación del cajón')
  const puntos = await marcarPuntos(pagina, 'salida', true)
  await pagina.getByRole('button', { name: 'Cerrar salida' }).click()
  await pagina.locator('#ficha [role="status"]').filter({ hasText: 'Salida cerrada' }).waitFor({ timeout: 30000 })
  await recargar(pagina)
  comprobar(
    (await texto(pagina.locator('#ficha'))).includes('Hoja de salida cerrada el') && (await pagina.getByRole('button', { name: 'Guardar avance' }).count()) === 0,
    `la salida queda cerrada, con sus ${puntos} puntos, y la ficha ya no se edita`,
  )

  const pdf = await contexto.request.get(`${BASE}/vehiculos/${VEHICULO}/ficha/pdf`)
  comprobar(
    pdf.status() === 200 &&
      (await pdf.body()).subarray(0, 5).toString() === '%PDF-' &&
      (pdf.headers()['content-disposition'] ?? '').includes('attachment'),
    'la ficha se descarga en PDF',
  )

  await pagina.setInputFiles('#fv-escaneo', { name: 'ficha.txt', mimeType: 'application/pdf', buffer: NO_PDF })
  await pagina.getByRole('button', { name: 'Adjuntar escaneo' }).click()
  await pagina.locator('#ficha [role="alert"]').waitFor({ timeout: 15000 })
  comprobar((await texto(pagina.locator('#ficha [role="alert"]'))).includes('en PDF'), 'un escaneo que no es PDF no entra')
  await pagina.setInputFiles('#fv-escaneo', { name: 'ficha-firmada.pdf', mimeType: 'application/pdf', buffer: PDF })
  await pagina.getByRole('button', { name: 'Adjuntar escaneo' }).click()
  // Al anotarse, el formulario de escaneo se va y queda el enlace: esa es la confirmación.
  await pagina.getByRole('link', { name: 'Ver escaneo firmado' }).waitFor({ timeout: 30000 })
  await recargar(pagina)
  const escaneo = await pagina.getByRole('link', { name: 'Ver escaneo firmado' }).getAttribute('href')
  const r = escaneo ? await contexto.request.get(escaneo) : null
  comprobar(r?.status() === 200 && (await r.body()).subarray(0, 5).toString() === '%PDF-', 'el escaneo firmado queda adjunto y se abre')
  comprobar((await pagina.locator('#fv-escaneo').count()) === 0, 'y ya no se vuelve a adjuntar')

  // Lo que cada uno tenía esperando antes de pedirla.
  antesVehiculos = await globo(pagina, '/vehiculos')
  {
    const tesoreria = await entrar(correoDe('tesoreria'))
    antesTesoreria = await globo(tesoreria.pagina, '/tesoreria/por-cobrar')
    await tesoreria.contexto.close()
  }
  await abrir(pagina, vehiculo)
  await pagina.fill('#fv-concepto', 'Revisar si el cliente pagó el saldo antes de entregarle la unidad')
  await pagina.getByRole('button', { name: 'Pedir revisión a Tesorería' }).click()
  await pagina.locator('#revision-salida').getByText('Pedido enviado: Tesorería tiene el aviso').waitFor({ timeout: 30000 })
  await recargar(pagina)
  comprobar(
    (await texto(pagina.locator('#revision-salida'))).includes('Esperando a Tesorería') && (await pagina.locator('#fv-concepto').count()) === 0,
    'el pedido queda esperando a Tesorería, sin pedir otro',
  )
  await pagina.screenshot({ path: `${CAPTURAS}/363-requerimientos-ficha.png`, fullPage: true })
  sinErrores('Requerimientos', errores)
  await contexto.close()
}

// ------------------------------------------------------------------ 5. Tesorería y la vuelta
// La demostración ya trae cobros por hacer y otras salidas observadas: el pedido suma uno a los que había.
async function responder(estado, respuesta, mensaje) {
  const { pagina, contexto, errores } = await entrar(correoDe('tesoreria'))
  // El globo del menú cuenta lo que espera (en Cuentas por cobrar suma cobros y
  // salidas; que sea la salida lo prueba #salidas-por-revisar, justo abajo).
  // «Te toca», en el Dashboard, cuenta lo mismo.
  const pendientes = await globo(pagina, '/tesoreria/por-cobrar')
  comprobar(pendientes === antesTesoreria + 1, `Tesorería tiene el pendiente en su menú: ${pendientes}, uno más que antes de pedirla (${antesTesoreria})`)
  await abrir(pagina, `${BASE}/tesoreria/por-cobrar`)
  const pedido = pagina.locator('#salidas-por-revisar [data-revision]')
  comprobar(
    (await pedido.count()) === 1 && (await texto(pedido)).includes(PLACA) && (await texto(pedido)).includes(CODIGO),
    'en Cuentas por cobrar ve el pedido con la placa y el código',
  )
  const firmada = await pedido.getByRole('link', { name: 'Ver ficha firmada' }).getAttribute('href')
  const r = firmada ? await contexto.request.get(firmada) : null
  comprobar(r?.status() === 200 && (await r.body()).subarray(0, 5).toString() === '%PDF-', 'y abre la ficha firmada')
  await pedido.locator('select[name="estado"]').selectOption(estado)
  await pedido.locator('textarea[name="respuesta"]').fill(respuesta)
  await pedido.getByRole('button', { name: 'Responder' }).click()
  // Respondido, el pedido sale de la lista (y su aviso con él, si el refresco llega antes de leerlo).
  await Promise.race([
    pagina.locator('[role="status"]').filter({ hasText: mensaje }).waitFor({ timeout: 30000 }),
    pedido.waitFor({ state: 'detached', timeout: 30000 }),
  ])
  await recargar(pagina)
  comprobar((await pagina.locator('#salidas-por-revisar').count()) === 0, `respondido (${estado}), sale de su lista`)
  const quedan = await globo(pagina, '/tesoreria/por-cobrar')
  comprobar(quedan === antesTesoreria, `y de su menú, que vuelve a ${antesTesoreria} (${quedan})`)
  if (estado === 'ATENDIDA') await pagina.screenshot({ path: `${CAPTURAS}/363-tesoreria.png`, fullPage: true })
  sinErrores('Tesorería', errores)
  await contexto.close()
}

await responder('OBSERVADA', 'Falta el saldo de la factura', 'Salida observada')
{
  const { pagina, contexto, errores } = await entrar(correoDe('requerimientos'))
  const pendientes = await globo(pagina, '/vehiculos')
  comprobar(pendientes === antesVehiculos + 1, `Requerimientos tiene la observación en su menú: ${pendientes}, uno más que antes (${antesVehiculos})`)
  await abrir(pagina, vehiculo)
  const revision = pagina.locator('#revision-salida')
  comprobar(
    (await texto(revision)).includes('Observada') && (await texto(revision)).includes('Falta el saldo de la factura'),
    've la observación con la respuesta de Tesorería',
  )
  await pagina.fill('#fv-concepto', 'El cliente ya pagó el saldo')
  await pagina.getByRole('button', { name: 'Pedir revisión a Tesorería' }).click()
  await pagina.locator('#revision-salida').getByText('Pedido enviado: Tesorería tiene el aviso').waitFor({ timeout: 30000 })
  sinErrores('Requerimientos', errores)
  await contexto.close()
}
await responder('ATENDIDA', 'Pagado: voucher del 15/10', 'Salida revisada')
{
  const { pagina, contexto } = await entrar(correoDe('requerimientos'))
  await abrir(pagina, vehiculo)
  const revision = pagina.locator('#revision-salida')
  const estados = await revision.locator('li[data-estado]').evaluateAll((li) => li.map((l) => l.getAttribute('data-estado')))
  comprobar(
    (await texto(revision)).includes('Revisada: puede salir') && estados.join(' | ') === 'ATENDIDA | OBSERVADA',
    `Requerimientos la ve revisada, con los dos pedidos en el historial (${estados.join(' | ')})`,
  )
  comprobar((await pagina.locator('#fv-concepto').count()) === 0, 'revisada, ya no se pide otra')
  await contexto.close()
}

// ------------------------------------------------------------------ 6. Gerencia
{
  const { pagina, errores } = await entrar(correoDe('gerencia'))
  await abrir(pagina, vehiculo)
  comprobar(
    (await pagina.locator('#ficha fieldset[disabled]').count()) === 1 &&
      // Las «i» de ayuda de cada cabecera no cambian nada.
      (await pagina.locator('#ficha button:not([data-ayuda]), #revision-salida button:not([data-ayuda])').count()) === 0,
    'Gerencia ve la ficha sin poder cambiarla',
  )
  comprobar(
    (await pagina.getByRole('link', { name: 'Ver escaneo firmado' }).count()) === 1 &&
      (await pagina.locator('#revision-salida li[data-estado]').count()) === 2,
    'y el escaneo y el historial de revisiones',
  )
  sinErrores('Gerencia', errores)
}

// ------------------------------------------------------------------ 7. Ventas
{
  const { pagina, contexto } = await entrar(correoDe('ventas'))
  for (const ruta of [`/vehiculos/${VEHICULO}`, '/seguimiento', `/seguimiento/codigo?codigo=${encodeURIComponent(CODIGO)}`]) {
    await abrir(pagina, `${BASE}${ruta}`)
    comprobar(pagina.url().includes('/sin-permiso'), `Ventas no entra a ${ruta}`)
  }
  const r = await contexto.request.get(`${BASE}/vehiculos/${VEHICULO}/ficha/pdf`, { maxRedirects: 0 })
  comprobar(r.status() !== 200, `ni a la ficha en PDF por su dirección (${r.status()})`)
}

await navegador.close()
await base.end()
if (fallas.length > 0) {
  console.error(`\n${fallas.length} falla(s).`)
  process.exit(1)
}
console.log('\nTodo pasa.')
