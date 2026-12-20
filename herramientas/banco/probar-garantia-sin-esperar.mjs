/**
 * Recorre con clic real la entrega 6B del plan de áreas conectadas pero
 * independientes (migración 20261229700000): el reclamo de garantía que ya no
 * espera a otra área. Con la cuenta de cada puesto, nunca ADMIN, a 1440 y a
 * 390 px:
 *
 *   1. Ventas (regla 4): la unidad que vuelve no está en la lista. Registra el
 *      reclamo describiéndola, con su cliente: «Unidad por confirmar». La nota
 *      junto al botón dice que la confirma Diseño. Diseño tiene el pendiente.
 *   2. Administración abre la ficha: todavía no puede abrir su OT (espera a
 *      Diseño) y la ficha se lo dice; sí puede cerrarlo como «No procede».
 *   3. Gerencia ve la bandeja de Unidades sin botones.
 *   4. Diseño ve «Te toca» en el Dashboard, entra a Unidades, confirma la unidad
 *      del cliente; el pendiente se cierra y la fila se va.
 *   5. Administración ya puede abrir su OT; se le enlaza una de garantía.
 *   6. Calidad (regla 5) anota la causa con el taller trabajando: el reclamo
 *      sigue abierto, «Causa anotada», y Administración tiene el pendiente.
 *   7. Administración da por terminada la garantía en su OT: el reclamo se
 *      cierra solo, con la causa que anotó Calidad, y el pendiente se cierra.
 *
 * Arma, como dueño de la base del banco, solo la OT de garantía de la unidad
 * (un número 95NN del año, aprobada), como `probar-garantia-terminada.mjs`.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHOS = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
const CLAVE = process.env.BANCO_CLAVE
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const DOMINIO = 'local@metalwork.test'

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

async function hasta(leer, listo, ms = 20000) {
  const limite = Date.now() + ms
  let valor = await leer()
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 250))
    valor = await leer()
  }
  return valor
}

// ------------------------------------------------------------ lo que se usa del banco
const reglas = await consulta(
  `select codigo, modo from public.reglas_entre_areas
    where codigo in ('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA') and gobernada order by numero`,
)
const enOrden = reglas.map((r) => `${r.codigo}:${r.modo}`).join(',')
if (enOrden !== 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA:AVISA,GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA:AVISA') {
  throw new Error(`Las reglas 4 y 5 no están como las deja la entrega 6B (${enOrden}): prepara el banco de nuevo.`)
}
// Una unidad activa con cliente y con alguna OT (de ahí la sede de la OT de garantía).
const [unidad] = await consulta(
  `select u.id::text, u.placa, u.cliente_id::text, upper(c.razon_social) as cliente,
          (select o.sede_id::text from public.ordenes_trabajo o where o.unidad_id = u.id limit 1) as sede_id
     from public.unidades u join public.clientes c on c.id = u.cliente_id
    where u.activo and c.activo and u.placa is not null
      and exists (select 1 from public.ordenes_trabajo o where o.unidad_id = u.id)
    order by u.placa limit 1`,
)
if (!unidad?.sede_id) throw new Error('El banco no tiene una unidad con cliente y OT: prepara el banco de nuevo.')
const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric' }).format(new Date())

const pendiente = async (regla, documento) =>
  (
    await consulta(
      `select estado, permiso_que_debe from public.pendientes_entre_areas
        where regla_codigo = $1 and documento_id = $2 order by abierto_en desc nulls last limit 1`,
      [regla, documento],
    )
  )[0] ?? null

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const abiertas = new Map()

async function sesion(puesto, ancho) {
  const llave = `${puesto}:${ancho}`
  if (abiertas.has(llave)) return abiertas.get(llave)
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  const anotar = (texto) => errores.push(`${puesto} (${ancho}): ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.${DOMINIO}`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  await conReact(pagina)
  abiertas.set(llave, pagina)
  return pagina
}

async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}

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

const ventanaDe = (pagina) => pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()

// ------------------------------------------------------------ 1. Ventas registra con la unidad por confirmar
async function ventasRegistra(ancho) {
  const escrita = `Volquete blanco del banco ${ancho}-${Date.now() % 100000}, sin placa a la vista`
  const ven = await sesion('ventas', ancho)
  await ir(ven, '/garantias')
  await ven.getByRole('button', { name: 'Registrar reclamo' }).first().click()
  const v = ventanaDe(ven)
  await v.waitFor({ timeout: 10000 })
  const opcion = v.locator('[data-opcion-por-confirmar]')
  comprobar((await opcion.count()) === 1, `[Ventas ${ancho}] la ventana pregunta si la unidad está en la lista`)
  await opcion.click()
  comprobar((await v.locator('#reclamo-unidad').count()) === 0, `[Ventas ${ancho}] por confirmar, no pide elegir la unidad de la lista`)
  const nota = limpio(await v.locator('[data-nota-por-confirmar]').innerText().catch(() => ''))
  comprobar(/Diseño/.test(nota) && /Administración/.test(nota), `[Ventas ${ancho}] junto al botón dice quién sigue: «${nota}»`)

  // Sin cliente no entra: el navegador lo pide antes de enviar, con el cursor ahí.
  await v.locator('#reclamo-unidad-escrita').fill(escrita)
  await v.locator('#reclamo-descripcion').fill('La compuerta trasera no cierra y entra agua a la tolva.')
  await v.locator('#reclamo-trae').fill('El chofer del banco')
  await v.locator('#reclamo-cliente').click()
  await ven.getByRole('option', { name: unidad.cliente }).first().click()
  await capturar(ven, `garantia-sin-esperar-${ancho}-01-ventas-por-confirmar.png`, v.locator('[data-nota-por-confirmar]'))
  const enviar = v.getByRole('button', { name: 'Registrar el reclamo' })
  // Tres toques: entra una sola vez.
  await Promise.all([1, 2, 3].map(() => enviar.click({ force: true, timeout: 2000 }).catch(() => {})))
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const filas = await hasta(
    () => consulta(`select id::text, numero, estado, unidad_id, unidad_por_confirmar from public.garantia_reclamos where unidad_por_confirmar = $1`, [escrita]),
    (f) => f.length > 0,
  )
  comprobar(filas.length === 1, `[Ventas ${ancho}] tres toques, un reclamo (${filas.length})`)
  const r = filas[0]
  comprobar(r?.estado === 'REGISTRADO' && r?.unidad_id === null, `[Ventas ${ancho}] el reclamo entró sin unidad, por confirmar`)
  const p = r ? await pendiente('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', r.id) : null
  comprobar(p?.estado === 'ABIERTO' && p?.permiso_que_debe === 'diseno.unidades', `[Ventas ${ancho}] Diseño tiene el pendiente (${p?.estado}, ${p?.permiso_que_debe})`)
  const verde = limpio(await hasta(() => ven.locator('p[role="status"]', { hasText: r?.numero ?? '¿?' }).first().innerText().catch(() => ''), (t) => t.length > 0))
  comprobar(/por confirmar/.test(verde) && /Diseño/.test(verde), `[Ventas ${ancho}] el verde dice qué sigue: «${verde}»`)
  const fila = ven.locator(`[data-reclamo="${r?.numero}"]`)
  await fila.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await fila.getAttribute('data-situacion')) === 'UNIDAD_POR_CONFIRMAR', `[Ventas ${ancho}] la fila dice «Unidad por confirmar»`)
  const texto = limpio(await fila.innerText().catch(() => ''))
  comprobar(texto.includes('Por confirmar') && texto.includes(escrita), `[Ventas ${ancho}] la fila nombra la unidad como la describió`)
  await capturar(ven, `garantia-sin-esperar-${ancho}-02-ventas-lista.png`, fila)
  await sinDesborde(ven, `[Ventas ${ancho}] Garantías`)
  return r
}

// ------------------------------------------------------------ 2. Administración espera a Diseño
async function administracionEspera(ancho, r) {
  const adm = await sesion('administracion', ancho)
  await ir(adm, `/garantias/${r.id}`)
  comprobar((await adm.locator('[data-abrir-ot]').count()) === 0, `[Administración ${ancho}] todavía no puede abrir su OT`)
  const sigue = limpio(await adm.locator('[data-que-sigue]').innerText().catch(() => ''))
  comprobar(/Diseño la confirma/.test(sigue), `[Administración ${ancho}] la ficha dice a quién espera: «${sigue.slice(0, 120)}»`)
  comprobar((await adm.locator('[data-accion="no-procede"]').count()) === 1, `[Administración ${ancho}] puede cerrarlo como «No procede»`)
  await capturar(adm, `garantia-sin-esperar-${ancho}-03-administracion-espera.png`)
  await sinDesborde(adm, `[Administración ${ancho}] ficha del reclamo`)
}

// ------------------------------------------------------------ 3. Gerencia consulta la bandeja
async function gerenciaConsulta(ancho, r) {
  const ger = await sesion('gerencia', ancho)
  await ir(ger, '/unidades')
  const fila = ger.locator(`#reclamo-${r.id}`)
  comprobar((await fila.count()) === 1, `[Gerencia ${ancho}] ve el reclamo en «Unidades por confirmar»`)
  comprobar((await ger.locator('[data-confirmar-unidad]').count()) === 0, `[Gerencia ${ancho}] sin botón para confirmar`)
  await capturar(ger, `garantia-sin-esperar-${ancho}-04-gerencia-bandeja.png`, ger.locator('#por-confirmar'))
}

// ------------------------------------------------------------ 4. Diseño confirma
async function disenoConfirma(ancho, r) {
  const dis = await sesion('diseno', ancho)
  await ir(dis, '/')
  // Un solo «Te toca» para el pendiente: el de Entre áreas, como en 5B, 5C y 6A
  // (la tarea propia lo contaba dos veces; auditoría de 6B). Desde ahí, al reclamo en Unidades.
  const toca = dis.locator('a[href^="/entre-areas"]').filter({ visible: true })
  comprobar((await toca.count()) >= 1, `[Diseño ${ancho}] «Te toca» lleva a Entre áreas`)
  comprobar((await dis.locator('a[href^="/unidades#por-confirmar"]').count()) === 0, `[Diseño ${ancho}] sin una segunda línea para el mismo pendiente`)
  await ir(dis, '/entre-areas')
  comprobar((await dis.locator(`a[href="/unidades#reclamo-${r.id}"]`).filter({ visible: true }).count()) >= 1,
    `[Diseño ${ancho}] en Entre áreas, el pendiente lleva al reclamo en Unidades`)
  await ir(dis, `/unidades#reclamo-${r.id}`)
  const fila = dis.locator(`#reclamo-${r.id}`)
  comprobar((await fila.count()) === 1, `[Diseño ${ancho}] la bandeja tiene el reclamo`)
  comprobar((await dis.locator(`#reclamo-${r.id} a[href^="/garantias"]`).count()) === 0, `[Diseño ${ancho}] el número no lleva a Garantías, que no abre`)
  await capturar(dis, `garantia-sin-esperar-${ancho}-05-diseno-bandeja.png`, fila)
  await sinDesborde(dis, `[Diseño ${ancho}] Unidades`)
  await fila.locator(`[data-confirmar-unidad="${r.numero}"]`).click()
  const v = ventanaDe(dis)
  await v.waitFor({ timeout: 10000 })
  const escrita = limpio(await v.locator('[data-unidad-escrita]').innerText().catch(() => ''))
  comprobar(escrita.includes(r.unidad_por_confirmar), `[Diseño ${ancho}] la ventana muestra cómo la describió Ventas`)
  const campo = v.locator(`#confirmar-unidad-${r.id}`)
  // Con una sola unidad ya viene elegida; si hay más, se elige la del banco.
  const ya = limpio(await campo.innerText().catch(() => ''))
  if (!ya.includes(unidad.placa)) {
    await campo.click()
    await dis.getByRole('option', { name: new RegExp(unidad.placa) }).first().click()
  }
  await capturar(dis, `garantia-sin-esperar-${ancho}-06-diseno-confirma.png`)
  await v.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [ahora] = await hasta(
    () => consulta(`select unidad_id::text, unidad_confirmada_por is not null as quien from public.garantia_reclamos where id = $1`, [r.id]),
    (f) => f[0]?.unidad_id != null,
  )
  comprobar(ahora?.unidad_id === unidad.id && ahora?.quien, `[Diseño ${ancho}] la unidad quedó confirmada con quién`)
  const p = await pendiente('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', r.id)
  comprobar(p?.estado === 'CERRADO', `[Diseño ${ancho}] el pendiente se cerró solo (${p?.estado})`)
  const verde = limpio(await hasta(() => dis.locator('[data-aviso-por-confirmar]').innerText().catch(() => ''), (t) => t.length > 0))
  comprobar(/Administración/.test(verde), `[Diseño ${ancho}] dice qué sigue: «${verde}»`)
  await fila.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  comprobar((await dis.locator(`#reclamo-${r.id}`).count()) === 0, `[Diseño ${ancho}] la fila se fue de la bandeja`)
  await capturar(dis, `garantia-sin-esperar-${ancho}-07-diseno-confirmada.png`, dis.locator('#por-confirmar'))
}

// ------------------------------------------------------------ 5. Administración ya abre su OT
async function administracionEnlaza(ancho, r) {
  const adm = await sesion('administracion', ancho)
  await ir(adm, `/garantias/${r.id}`)
  comprobar((await adm.locator('[data-abrir-ot]').count()) === 1, `[Administración ${ancho}] ya puede abrir su OT de garantía`)
  const confirmo = limpio(await adm.locator('[data-unidad-confirmada]').innerText().catch(() => ''))
  comprobar(/la confirmó/.test(confirmo), `[Administración ${ancho}] la ficha dice quién confirmó la unidad: «${confirmo}»`)
  // La OT de garantía de la unidad: el armazón (el alta de la OT tiene su propia prueba).
  let numero = null
  for (let n = 9500; n < 9600 && !numero; n++) {
    const [ya] = await consulta(`select 1 from public.ordenes_trabajo where numero = $1`, [`${n}-${anio}`])
    if (!ya) numero = `${n}-${anio}`
  }
  const [orden] = await consulta(
    `insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
     values ($1, $2, $3, $4, 'GARANTIA', 'NORMAL', 'Garantía del banco: compuerta que no cierra', 'APROBADA') returning id::text`,
    [numero, unidad.cliente_id, unidad.id, unidad.sede_id],
  )
  await ir(adm, `/garantias/${r.id}`)
  await adm.locator('[data-accion="enlazar-ot"]').click()
  const v = ventanaDe(adm)
  await v.waitFor({ timeout: 10000 })
  await v.locator(`#enlazar-ot-${r.id}`).selectOption(orden.id)
  await v.getByRole('button', { name: 'Enlazar', exact: true }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [enlazado] = await hasta(() => consulta(`select orden_id::text from public.garantia_reclamos where id = $1`, [r.id]), (f) => f[0]?.orden_id === orden.id)
  comprobar(enlazado?.orden_id === orden.id, `[Administración ${ancho}] enlazó la OT ${numero}`)
  return { id: orden.id, numero }
}

// ------------------------------------------------------------ 6. Calidad anota la causa antes
async function calidadAnotaAntes(ancho, r) {
  const cal = await sesion('calidad', ancho)
  await ir(cal, `/garantias/${r.id}`)
  comprobar((await cal.locator('[data-accion="anotar-causa"]').count()) === 0, `[Calidad ${ancho}] no es «Te toca»: la garantía no está terminada`)
  const boton = cal.locator('[data-accion="anotar-causa-antes"]')
  comprobar((await boton.count()) === 1, `[Calidad ${ancho}] puede anotar la causa antes de terminar`)
  const sigue = limpio(await cal.locator('[data-que-sigue]').innerText().catch(() => ''))
  comprobar(/puedes anotar la causa ahora/.test(sigue), `[Calidad ${ancho}] la ficha se lo dice: «${sigue.slice(0, 120)}»`)
  await boton.click()
  const v = ventanaDe(cal)
  await v.waitFor({ timeout: 10000 })
  const nota = limpio(await v.locator('[data-causa-antes-de-terminar]').innerText().catch(() => ''))
  comprobar(/todavía no está terminada/.test(nota) && /se cierra solo/.test(nota), `[Calidad ${ancho}] junto al botón dice qué pasa: «${nota.slice(0, 120)}»`)
  await v.locator('label', { hasText: 'Fabricación' }).click()
  await v.locator(`#causa-detalle-${r.id}`).fill('La bisagra se soldó con un solo cordón y se abrió con la vibración.')
  await capturar(cal, `garantia-sin-esperar-${ancho}-08-calidad-causa-antes.png`)
  await v.getByRole('button', { name: 'Anotar la causa', exact: true }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [ahora] = await hasta(() => consulta(`select estado, causa, causa_anotada_por is not null as quien from public.garantia_reclamos where id = $1`, [r.id]), (f) => f[0]?.causa != null)
  comprobar(ahora?.estado === 'CON_OT' && ahora?.causa === 'FABRICACION' && ahora?.quien, `[Calidad ${ancho}] la causa quedó anotada y el reclamo sigue abierto (${ahora?.estado})`)
  const p = await pendiente('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', r.id)
  comprobar(p?.estado === 'ABIERTO' && p?.permiso_que_debe === 'garantias.atender', `[Calidad ${ancho}] Administración tiene el pendiente (${p?.estado}, ${p?.permiso_que_debe})`)
  const verde = limpio(await hasta(() => cal.locator('p[role="status"]', { hasText: 'Causa anotada' }).first().innerText().catch(() => ''), (t) => t.length > 0))
  comprobar(/se cierra solo cuando Administración/.test(verde), `[Calidad ${ancho}] el verde dice lo que pasó: «${verde}»`)
  await cal.locator('[data-situacion="CAUSA_ANOTADA"]').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await cal.locator('[data-situacion="CAUSA_ANOTADA"]').count()) === 1, `[Calidad ${ancho}] la ficha dice «Causa anotada»`)
  await capturar(cal, `garantia-sin-esperar-${ancho}-09-calidad-causa-anotada.png`)
  await sinDesborde(cal, `[Calidad ${ancho}] ficha del reclamo`)
}

// ------------------------------------------------------------ 7. Administración termina la garantía
async function administracionTermina(ancho, r, orden) {
  const adm = await sesion('administracion', ancho)
  await ir(adm, `/garantias/${r.id}`)
  const sigue = limpio(await adm.locator('[data-que-sigue]').innerText().catch(() => ''))
  // Le toca, pero cuando el taller termine: lo mismo en la ficha, la lista y su inicio (auditoría de 6B).
  comprobar(/Te toca, cuando el taller termine: da por terminada la garantía/.test(sigue),
    `[Administración ${ancho}] la ficha dice que le toca cuando el taller termine: «${sigue.slice(0, 120)}»`)
  comprobar((await adm.locator('[data-se-cierra-al-terminar]').count()) === 0, `[Administración ${ancho}] la ficha no repite que se cierra solo`)
  await capturar(adm, `garantia-sin-esperar-${ancho}-10-administracion-que-sigue.png`)
  await ir(adm, '/garantias')
  const fila = adm.locator(`[data-reclamo="${r.numero}"]`)
  comprobar((await fila.getAttribute('data-le-toca')) !== null, `[Administración ${ancho}] en la lista, «Te toca», como en su inicio`)
  await ir(adm, '/')
  comprobar((await adm.locator('a[href^="/entre-areas"]').filter({ visible: true }).count()) >= 1, `[Administración ${ancho}] su inicio lo cuenta en «Te toca» (Entre áreas)`)
  await ir(adm, `/ordenes/${orden.id}`)
  await adm.getByRole('button', { name: 'Dar por terminada la garantía' }).click()
  const v = ventanaDe(adm)
  await v.waitFor({ timeout: 10000 })
  await v.getByRole('button', { name: 'Dar por terminada', exact: true }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [ahora] = await hasta(() => consulta(`select estado, cerrado_por is not null as quien from public.garantia_reclamos where id = $1`, [r.id]), (f) => f[0]?.estado === 'CERRADO')
  comprobar(ahora?.estado === 'CERRADO' && ahora?.quien, `[Administración ${ancho}] el reclamo se cerró solo con la causa (${ahora?.estado})`)
  const p = await pendiente('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', r.id)
  comprobar(p?.estado === 'CERRADO', `[Administración ${ancho}] el pendiente se cerró solo (${p?.estado})`)
  await ir(adm, `/garantias/${r.id}`)
  const causa = limpio(await adm.locator('[data-causa]').innerText().catch(() => ''))
  comprobar(/La anotó/.test(causa) && /calidad/i.test(causa) && /se cerró al darse por terminada/.test(causa), `[Administración ${ancho}] la ficha dice quién anotó y cuándo se cerró: «${causa.slice(0, 160)}»`)
  await capturar(adm, `garantia-sin-esperar-${ancho}-11-cerrado.png`, adm.locator('[data-causa]'))
}

for (const ancho of ANCHOS) {
  console.log(`\n== ${ancho} px`)
  const r = await ventasRegistra(ancho)
  if (!r) continue
  await administracionEspera(ancho, r)
  await gerenciaConsulta(ancho, r)
  await disenoConfirma(ancho, r)
  const orden = await administracionEnlaza(ancho, r)
  await calidadAnotaAntes(ancho, r)
  await administracionTermina(ancho, r, orden)
}

await navegador.close()
await base.end()
if (errores.length) {
  console.log('\nErrores de consola:')
  for (const e of errores) console.log(`  ${e}`)
}
console.log(`\n${fallas.length === 0 && errores.length === 0 ? 'Todo pasa.' : `${fallas.length} fallas, ${errores.length} errores de consola.`}`)
process.exit(fallas.length === 0 && errores.length === 0 ? 0 : 1)
