/**
 * Renovar un documento que ya venció (migración 20261230700000), con clic real y
 * la cuenta de cada puesto (nunca ADMIN). Hasta el 2026-12-23 la base rechazaba
 * la fecha límite anterior al día en que se presenta, y con el documento vencido
 * eso es siempre así:
 *
 *   1. El Tramitador, en el monitor: registra la renovación de un SOAT que el
 *      sistema no tenía, vencido hace diez días y presentado hoy. La pantalla
 *      avisa junto a la fecha que ya pasó, tres toques dejan un trámite, y sale
 *      «En trámite» y vencido. El año 0026 no entra. Su ficha dice qué sigue y
 *      se cierra con el documento nuevo: ya no está vencido.
 *   2. El Tramitador, en el celular: un SOAT concluido cuyo documento ya venció
 *      sale en «Por renovar» y dice «Venció el…» en la lista y en la ficha; «Renovar ahora» lo dice
 *      igual y abre la renovación con la fecha en que venció; se presenta tarde
 *      con «Actualizar» (lo que antes no entraba) y se cierra. El viejo dice con
 *      cuál se renovó. Nada se desliza de costado.
 *   3. Gerencia lo ve en «Vencidos» y en la ficha, sin botones; y del que nadie
 *      renueva, que falta y de quién es. Del que anuló su renovación, no.
 *   4. Con su tipo fuera de uso no se renueva, y la ficha lleva a activarlo.
 *
 * Deja sus trámites en el banco: un documento numerado no se borra.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const TRAMITADOR = 'tramitador.local@metalwork.test'
const GERENCIA = 'gerencia.local@metalwork.test'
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

/** Lo que hace una cuenta en la base, como ella: con su sesión y el rol `authenticated`, nunca como dueño. */
async function como(correo, hacer) {
  const [u] = await consulta(`select id from public.usuarios where correo = $1`, [correo])
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                             set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [u.id])
    await base.query('set local role authenticated')
    await hacer(u.id)
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await quieta(pagina)
}
async function hasta(leer, cumple, ms = 20000) {
  const fin = Date.now() + ms
  let ultimo = await leer()
  while (!cumple(ultimo) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 300))
    ultimo = await leer()
  }
  return ultimo
}

const sello = Date.now().toString().slice(-6)
const [f] = await consulta(
  `select h::text as hoy, (h - 10)::text as vencio10, (h - 15)::text as vencio15, (h + 365)::text as en1a,
          to_char(h - 10, 'DD/MM/YYYY') as dice10, to_char(h - 15, 'DD/MM/YYYY') as dice15, to_char(h + 365, 'DD/MM/YYYY') as dice1a
     from (select (now() at time zone 'America/Lima')::date as h) x`,
)
const [soat] = await consulta(`select id from public.tramite_tipos where nombre = 'SOAT'`)
const ASUNTO_NUEVO = `Renovación del SOAT que el sistema no tenía (${sello})`
const ASUNTO_VIEJO = `SOAT del camión de reparto (${sello})`

// Lo que el Tramitador concluyó hace un año y ya venció, con su sesión y sus funciones: un SOAT; uno de
// un tipo que después dejó de usarse (siempre el mismo tipo: cada corrida lo prende y lo apaga); y otro
// SOAT cuya renovación se abrió y Gerencia anuló.
const [{ viejo, apartado, vendido, delVendido }] = await consulta(
  `select gen_random_uuid() as viejo, gen_random_uuid() as apartado, gen_random_uuid() as vendido, gen_random_uuid() as "delVendido"`,
)
const TIPO_APARTADO = 'Certificado de prueba fuera de uso'
const [yaEsta] = await consulta(`select id from public.tramite_tipos where nombre = $1`, [TIPO_APARTADO])
await como(TRAMITADOR, async (yo) => {
  const guardarTipo = async (id, activo, alta) =>
    (await base.query(`select tipo from public.tramites_guardar_tipo($1, $2, 'Certificadora', 'EMPRESA', true, '[30, 7]', $3, $4)`, [id, TIPO_APARTADO, activo, alta])).rows[0].tipo
  const tipoApartado = await guardarTipo(yaEsta?.id ?? crypto.randomUUID(), true, !yaEsta)
  for (const [id, tipo, asunto] of [[viejo, soat.id, ASUNTO_VIEJO], [apartado, tipoApartado, 'Certificado del montacargas que ya no se usa'], [vendido, soat.id, 'SOAT de la camioneta que se vendió']]) {
    await base.query(`select * from public.tramites_registrar($1, $2, null, null, $3, 'Aseguradora', null, $4::date - 400, null, null)`, [id, tipo, asunto, f.hoy])
    const { rows } = await base.query(
      `insert into storage.objects (bucket_id, name, owner_id, metadata)
       values ('tramites', $1::text || '/' || gen_random_uuid()::text || '.pdf', $2, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048)) returning name`,
      [id, yo],
    )
    await base.query(`select public.tramites_concluir(gen_random_uuid(), $1, $2, 'el-viejo.pdf', $3::date - 380, $3::date - 15)`, [id, rows[0].name, f.hoy])
  }
  await guardarTipo(tipoApartado, false, false)
  await base.query(`select * from public.tramites_renovar($1, $2)`, [vendido, delVendido])
  await base.query(`select public.tramites_pedir_anulacion($1, 'La camioneta se vendió: ya no se renueva')`, [delVendido])
})
await como(GERENCIA, async () => {
  await base.query(
    `select public.tramites_resolver_anulacion(t.id, true, null, t.anulacion_pedida_en) from public.tramites_visibles($1) t`,
    [delVendido],
  )
})

const tramite = async (id) => (await consulta(`select * from public.tramites where id = $1`, [id]))[0] ?? null
const PDF = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n')
const archivo = (nombre) => ({ name: nombre, mimeType: 'application/pdf', buffer: PDF })

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 1000 }

async function entrar(correo, viewport) {
  const celular = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: celular, hasTouch: celular, deviceScaleFactor: 2, timezoneId: 'America/Lima', locale: 'es-PE' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    const t = m.text()
    if (m.type() === 'error' && !t.includes('_next/hmr') && !t.includes('WebSocket')) errores.push(t.slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  await quieta(pagina)
  return { pagina, contexto, errores }
}

/** La captura, sin el indicador de `next dev`. En el celular, lo que se ve: en la página entera, la barra de abajo sale a media captura. */
async function captura(pagina, nombre, completa = true) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  const entera = completa && (pagina.viewportSize()?.width ?? 0) >= 500
  if (entera) await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: join(CAPTURAS, nombre), fullPage: entera })
}
const tresToques = (boton) => boton.evaluate((b) => (b.click(), b.click(), b.click()))
const ventanaDe = (pagina) => pagina.locator('[role="dialog"]', { has: pagina.locator('form') }).last()
const boton = (pagina, nombre) => pagina.getByRole('button', { name: nombre, exact: true })
const queSigue = async (pagina) => limpio(await pagina.locator('[data-que-sigue]').innerText().catch(() => ''))
const anchoDe = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth)
/** La línea de «ya pasó» de la ventana: se ve solo con una fecha pasada. */
const yaVencio = (v) => v.locator('[data-ya-vencio]').innerText().then(limpio)

/** Cierra el trámite de la ficha abierta con su documento nuevo, que vale un año. */
async function cerrar(pagina, id) {
  await boton(pagina, 'Cerrar con el documento final').click()
  const v = ventanaDe(pagina)
  await v.waitFor({ timeout: 15000 })
  await v.locator('input[name="vigente_hasta"]').fill(f.en1a)
  await v.locator('input[type="file"]').setInputFiles(archivo(`soat-${sello}.pdf`))
  await v.getByRole('button', { name: 'Cerrar el trámite' }).click()
  await v.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  await pagina.locator('[data-concluido]').waitFor({ timeout: 15000 }).catch(() => {})
  return tramite(id)
}

// ============================================================ 1. El documento que el sistema no tenía
{
  const { pagina, contexto, errores } = await entrar(TRAMITADOR, MONITOR)
  await ir(pagina, '/tramites')
  await boton(pagina, 'Registrar trámite').click()
  const v = ventanaDe(pagina)
  await v.waitFor({ timeout: 15000 })
  await v.locator('#tramite-tipo').selectOption({ label: 'SOAT' })
  await v.locator('#tramite-asunto').fill(ASUNTO_NUEVO)
  await v.locator('#tramite-entidad').fill('Aseguradora')
  await v.locator('#tramite-inicio').fill(f.hoy)
  await v.locator('#tramite-limite').fill(f.en1a)
  comprobar((await yaVencio(v)) === '', '[Tramitador 1440] con la fecha límite por venir, no avisa nada')
  await v.locator('#tramite-limite').fill(f.vencio10)
  const linea = await hasta(() => yaVencio(v), (t) => t !== '', 5000)
  comprobar(/^Ese día pasó hace 10 días: el trámite sale vencido hasta que lo cierres/.test(linea), `[Tramitador 1440] con el día en que venció, lo dice junto al campo: «${linea}»`)
  comprobar(
    ((await v.locator('#tramite-limite').getAttribute('aria-describedby')) ?? '').split(' ').includes('tramite-limite-ya-paso'),
    '[Tramitador 1440] y el campo lo lleva en su descripción, para el lector',
  )
  await captura(pagina, 'renovar-vencido-registrar-1440.png', false)
  // El año a medio teclear, que el navegador da por bueno: la base lo rechaza y lo dice en el campo.
  await v.locator('#tramite-limite').fill('0026-12-12')
  await v.getByRole('button', { name: 'Registrar el trámite' }).click()
  const elAnio = await hasta(() => v.locator('[role="alert"]').allInnerTexts().then((x) => limpio(x.join(' '))), (t) => t !== '', 15000)
  comprobar(
    /revisa el año/.test(elAnio) && (await consulta(`select 1 from public.tramites where asunto = $1`, [ASUNTO_NUEVO])).length === 0,
    `[Tramitador 1440] el año 0026 no entra: «${elAnio}»`,
  )
  // De una fecha que la base no admite, la línea calla: no promete que entra.
  await v.locator('#tramite-limite').fill('2010-01-01')
  comprobar((await yaVencio(v)) === '', '[Tramitador 1440] de una fecha de hace más de diez años no dice que el trámite sale vencido')
  await v.getByRole('button', { name: 'Registrar el trámite' }).click()
  const laDecada = await hasta(() => v.locator('[role="alert"]').allInnerTexts().then((x) => limpio(x.join(' '))), (t) => t !== '', 15000)
  comprobar(
    /revisa el año/.test(laDecada) && (await yaVencio(v)) === '' && (await v.locator('#tramite-limite').getAttribute('aria-invalid')) === 'true',
    `[Tramitador 1440] y el rechazo sale solo, en su campo: «${laDecada}»`,
  )
  await captura(pagina, 'renovar-vencido-rechazo-1440.png', false)
  await v.locator('#tramite-limite').fill(f.vencio10)
  comprobar(
    /hace 10 días/.test(await hasta(() => yaVencio(v), (t) => t !== '', 5000)) && (await v.locator('[role="alert"]').count()) === 0,
    '[Tramitador 1440] corregida la fecha, el rechazo se va y queda el aviso',
  )
  await tresToques(v.getByRole('button', { name: 'Registrar el trámite' }))
  const entraron = await hasta(() => consulta(`select * from public.tramites where asunto = $1`, [ASUNTO_NUEVO]), (r) => r.length > 0)
  await v.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  const t = entraron[0]
  comprobar(
    entraron.length === 1 && t?.estado === 'EN_TRAMITE',
    `[Tramitador 1440] tres toques dejan uno, presentado hoy y vencido hace diez días: ${t ? `${t.numero}, ${t.estado}` : limpio(await v.innerText().catch(() => 'no entró')).slice(-160)}`,
  )
  if (t) {
    await ir(pagina, '/tramites?vista=vencidos')
    comprobar(/Venció hace 10 días/.test(await pagina.locator(`[data-tramite="${t.numero}"]`).innerText().catch(() => '')), '[Tramitador 1440] sale en «Vencidos», con los días que pasaron')
    await captura(pagina, 'renovar-vencido-lista-1440.png')
    await ir(pagina, `/tramites/${t.id}`)
    comprobar(/ya pasó su fecha límite/.test(await queSigue(pagina)) && /ciérralo/.test(await queSigue(pagina)) && !/más plazo/.test(await queSigue(pagina)), `[Tramitador 1440] la ficha dice qué sigue: «${await queSigue(pagina)}»`)
    await captura(pagina, 'renovar-vencido-ficha-1440.png')
    const cerrado = await cerrar(pagina, t.id)
    comprobar(cerrado?.estado === 'CONCLUIDO' && (await pagina.locator('[data-plazo]').count()) === 0, '[Tramitador 1440] se cierra con el documento nuevo y deja de estar vencido')
    comprobar(limpio(await pagina.locator('[data-vigencia]').innerText().catch(() => '')) === `Vale hasta el ${f.dice1a}.`, '[Tramitador 1440] y dice hasta cuándo vale el nuevo')
  }
  comprobar(errores.length === 0, `[Tramitador 1440] sin errores de consola${errores.length ? `: ${errores.slice(0, 2).join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================================ 2. «Renovar ahora» sobre lo vencido, en el celular
let nuevo = null
{
  const { pagina, contexto, errores } = await entrar(TRAMITADOR, CELULAR)
  const elViejo = await tramite(viejo)
  // El concluido que hay que renovar se encuentra sin recorrer los concluidos.
  await ir(pagina, '/tramites')
  await pagina.getByRole('link', { name: /^Por renovar/ }).first().click()
  await pagina.waitForURL(/vista=por-renovar/, { timeout: 15000 }).catch(() => {})
  await pagina.locator(`[data-tramite="${elViejo.numero}"]`).waitFor({ timeout: 15000 }).catch(() => {})
  const enPorRenovar = await pagina.locator('[data-tramite]').evaluateAll((filas) => filas.map((x) => x.getAttribute('data-situacion')))
  comprobar(
    (await pagina.locator(`[data-tramite="${elViejo.numero}"]`).count()) === 1 && enPorRenovar.every((s) => s === 'CONCLUIDO'),
    `[Tramitador 390] «Por renovar» trae el concluido con su documento vencido (${enPorRenovar.length} en la vista)`,
  )
  const elVendido = await tramite(vendido)
  comprobar((await pagina.locator(`[data-tramite="${elVendido.numero}"]`).count()) === 0, '[Tramitador 390] y no el que Gerencia ya dijo que no se renueva')
  comprobar((await anchoDe(pagina)) <= CELULAR.width, `[Tramitador 390] y no se desliza de costado (${await anchoDe(pagina)} px)`)
  await captura(pagina, 'renovar-vencido-por-renovar-390.png')
  await ir(pagina, `/tramites?buscar=${sello}`)
  comprobar((await pagina.locator('[data-tramite]').count()) === 2, '[Tramitador 390] buscar sin vista abre «Concluidos» entera, no solo lo que falta renovar')
  await ir(pagina, `/tramites?vista=concluidos&buscar=${sello}`)
  const cierre = pagina.locator(`[data-tramite="${elViejo.numero}"] [data-cierre]:visible`)
  comprobar(limpio(await cierre.innerText().catch(() => '')) === `Venció el ${f.dice15}`, '[Tramitador 390] en la lista, el concluido dice que su documento venció, no que vale')
  comprobar((await anchoDe(pagina)) <= CELULAR.width, `[Tramitador 390] la lista no se desliza de costado (${await anchoDe(pagina)} px)`)
  await cierre.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await captura(pagina, 'renovar-vencido-lista-390.png')
  await ir(pagina, `/tramites/${viejo}`)
  comprobar(limpio(await pagina.locator('[data-vigencia="vencido"]').innerText().catch(() => '')) === `Venció el ${f.dice15}.`, '[Tramitador 390] la ficha también')
  comprobar(/Te toca: su documento ya venció\. Si todavía no lo renuevas.*«Renovar ahora»/.test(await queSigue(pagina)), `[Tramitador 390] y le dice con qué se renueva: «${await queSigue(pagina)}»`)
  await captura(pagina, 'renovar-vencido-ficha-390.png')
  await boton(pagina, 'Renovar ahora').click()
  let v = ventanaDe(pagina)
  await v.waitFor({ timeout: 15000 })
  const dice = limpio(await v.innerText())
  comprobar(dice.includes(`Su documento venció el ${f.dice15}.`) && !/vale hasta|lo abre el sistema solo/.test(dice), '[Tramitador 390] la ventana dice que venció, y no promete que lo abra el sistema')
  await captura(pagina, 'renovar-vencido-ventana-390.png')
  await tresToques(v.getByRole('button', { name: 'Abrir la renovación' }))
  const abiertas = await hasta(() => consulta(`select * from public.tramites where renueva_a = $1`, [viejo]), (r) => r.length > 0)
  nuevo = abiertas[0] ?? null
  const [{ limite }] = nuevo ? await consulta(`select fecha_limite::text as limite from public.tramites where id = $1`, [nuevo.id]) : [{ limite: null }]
  comprobar(abiertas.length === 1 && nuevo?.estado === 'POR_INICIAR' && limite === f.vencio15, `[Tramitador 390] tres toques abren una renovación, con el día en que venció: ${nuevo?.numero}`)
  await v.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})

  // Presentarla tarde: lo que la base no dejaba.
  await ir(pagina, `/tramites/${nuevo?.id}`)
  comprobar(/el documento que renueva ya venció, y se tramita igual/.test(await queSigue(pagina)), `[Tramitador 390] la renovación dice que se tramita igual: «${await queSigue(pagina)}»`)
  await boton(pagina, 'Actualizar').click()
  v = ventanaDe(pagina)
  await v.waitFor({ timeout: 15000 })
  comprobar(/Ese día pasó hace 15 días/.test(await yaVencio(v)), '[Tramitador 390] «Actualizar» abre diciendo que su fecha límite ya pasó')
  await v.locator('input[name="estado"][value="EN_TRAMITE"]').check()
  comprobar((await v.locator('input[name="fecha_inicio"]').inputValue()) === f.hoy, '[Tramitador 390] al ponerlo «En trámite», propone hoy como el día en que se presentó')
  comprobar((await anchoDe(pagina)) <= CELULAR.width, `[Tramitador 390] la ventana no se desliza de costado (${await anchoDe(pagina)} px)`)
  await v.locator('[data-ya-vencio]').scrollIntoViewIfNeeded()
  await captura(pagina, 'renovar-vencido-actualizar-390.png')
  // El rechazo de la fecha va en su campo, también aquí: al pie quedaba lejos y sin marcar.
  const suLimite = v.locator('input[name="fecha_limite"]')
  await suLimite.fill('2010-01-01')
  await v.getByRole('button', { name: 'Guardar' }).click()
  const enElCampo = await hasta(() => v.locator('[role="alert"]').allInnerTexts().then((x) => x.map(limpio).filter(Boolean)), (x) => x.length > 0, 15000)
  comprobar(
    enElCampo.length === 1 && /revisa el año/.test(enElCampo[0]) && (await suLimite.getAttribute('aria-invalid')) === 'true' && (await suLimite.evaluate((el) => el === document.activeElement)),
    `[Tramitador 390] un año mal puesto al actualizar se rechaza en su campo, una vez, con el cursor ahí: «${enElCampo.join(' | ')}»`,
  )
  await suLimite.fill(f.vencio15)
  await tresToques(v.getByRole('button', { name: 'Guardar' }))
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const presentada = await tramite(nuevo?.id)
  comprobar(
    /el documento que renueva ya venció/.test(await queSigue(pagina)) && !/más plazo/.test(await queSigue(pagina)),
    `[Tramitador 390] presentada, no invita a correr la fecha en que venció: «${await queSigue(pagina)}»`,
  )
  comprobar(presentada?.estado === 'EN_TRAMITE', `[Tramitador 390] y se guarda «En trámite»${presentada?.estado === 'EN_TRAMITE' ? '' : `: ${limpio(await v.locator('[role="alert"]').first().innerText().catch(() => ''))}`}`)
  comprobar(errores.length === 0, `[Tramitador 390] sin errores de consola${errores.length ? `: ${errores.slice(0, 2).join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================================ 3. Gerencia lo consulta
{
  const { pagina, contexto, errores } = await entrar(GERENCIA, MONITOR)
  await ir(pagina, '/tramites?vista=vencidos')
  comprobar(/Venció hace 15 días/.test(await pagina.locator(`[data-tramite="${nuevo?.numero}"]`).innerText().catch(() => '')), '[Gerencia 1440] ve la renovación en «Vencidos»')
  await ir(pagina, `/tramites/${nuevo?.id}`)
  comprobar((await pagina.locator('[data-accion]').count()) === 0, '[Gerencia 1440] sin botones: consulta')
  comprobar(/El documento que renueva ya venció\./.test(await queSigue(pagina)), `[Gerencia 1440] y lee qué renueva: «${await queSigue(pagina)}»`)
  await ir(pagina, `/tramites/${apartado}`)
  comprobar(
    /ya venció y no tiene una renovación abierta: la abre quien lleva los trámites/.test(await queSigue(pagina)) && (await pagina.locator('[data-accion]').count()) === 0,
    `[Gerencia 1440] del que nadie renueva, sabe que falta y de quién es: «${await queSigue(pagina)}»`,
  )
  await ir(pagina, `/tramites/${vendido}`)
  comprobar((await queSigue(pagina)) === 'Su documento ya venció y su renovación se anuló.', `[Gerencia 1440] del que decidió no renovar, no lee que falta: «${await queSigue(pagina)}»`)
  comprobar(errores.length === 0, `[Gerencia 1440] sin errores de consola${errores.length ? `: ${errores.slice(0, 2).join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================================ 4. El Tramitador la cierra y el viejo lo dice
{
  const { pagina, contexto, errores } = await entrar(TRAMITADOR, MONITOR)
  await ir(pagina, `/tramites/${nuevo?.id}`)
  const cerrado = await cerrar(pagina, nuevo?.id)
  comprobar(cerrado?.estado === 'CONCLUIDO', '[Tramitador 1440] la renovación se cierra con su documento')
  await ir(pagina, `/tramites/${viejo}`)
  const dice = limpio(await pagina.locator('[data-renovacion]').innerText().catch(() => ''))
  comprobar(
    (await pagina.locator('[data-vigencia="renovado"]').count()) === 1 && dice.includes(nuevo?.numero) && (await boton(pagina, 'Renovar ahora').count()) === 0 && !/Te toca/.test(await queSigue(pagina)),
    `[Tramitador 1440] el viejo ya no reclama: «${dice}»`,
  )
  await captura(pagina, 'renovar-vencido-renovado-1440.png')
  await ir(pagina, `/tramites?vista=concluidos&buscar=${sello}`)
  const elCierre = pagina.locator(`[data-tramite="${(await tramite(viejo)).numero}"] [data-cierre]:visible`)
  comprobar(limpio(await elCierre.innerText().catch(() => '')) === `Venció el ${f.dice15} · se renueva con el ${nuevo?.numero}`, '[Tramitador 1440] y en la lista dice con cuál se renueva')

  // Con su tipo fuera de uso no hay «Renovar ahora»: la ficha dice por qué y qué hacer.
  await ir(pagina, `/tramites/${apartado}`)
  comprobar(
    (await boton(pagina, 'Renovar ahora').count()) === 0 && /Su tipo está fuera de uso: para renovarlo, actívalo primero en «Tipos de trámite»\.$/.test(await queSigue(pagina)),
    `[Tramitador 1440] con el tipo fuera de uso dice qué hacer: «${await queSigue(pagina)}»`,
  )
  await pagina.locator('[data-ir-al-tipo]').click()
  await pagina.waitForURL(/tipos=ver/, { timeout: 15000 }).catch(() => {})
  await quieta(pagina)
  const suTipo = pagina.locator(`[data-tipo="${TIPO_APARTADO}"]`)
  await suTipo.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(
    await hasta(() => suTipo.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0 }).catch(() => false), Boolean, 5000),
    '[Tramitador 1440] y su enlace lo deja en ese tipo, con el catálogo abierto',
  )

  // Con la renovación anulada puede abrir otra, pero no le toca.
  await ir(pagina, `/tramites/${vendido}`)
  comprobar(
    /su renovación se anuló\. Si todavía hace falta, abre otra con «Renovar ahora»/.test(await queSigue(pagina)) && (await boton(pagina, 'Renovar ahora').count()) === 1,
    `[Tramitador 1440] del que tuvo su renovación anulada: «${await queSigue(pagina)}»`,
  )
  const suNumero = (await tramite(vendido)).numero
  await ir(pagina, `/tramites?vista=concluidos&buscar=${suNumero}`)
  comprobar(
    limpio(await pagina.locator(`[data-tramite="${suNumero}"] [data-cierre]:visible`).innerText().catch(() => '')) === `Venció el ${f.dice15} · su renovación se anuló`,
    '[Tramitador 1440] y en la lista también se lee',
  )
  await ir(pagina, '/tramites?vista=por-renovar')
  await captura(pagina, 'renovar-vencido-por-renovar-1440.png')
  comprobar(errores.length === 0, `[Tramitador 1440] sin errores de consola${errores.length ? `: ${errores.slice(0, 2).join(' | ')}` : ''}`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo en orden.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
