/**
 * El inicio de cada puesto, entrega 3 del plan de orden y diseño (2026-11-25):
 * «Te toca» arriba, con el enlace a cada pendiente; las cifras después, en
 * filas llenas; «Tus módulos» al final en el teléfono.
 *
 *   1. Con la cuenta de cada puesto, a 1440 × 900: «Te toca» es lo primero
 *      bajo el encabezado; cada fila es de una pantalla de su menú (la de su
 *      cuenta, aunque el enlace afine adónde ir); lo que suman sus filas es lo
 *      que dice arriba y lo que cuentan los globos del menú; las cifras van en
 *      filas llenas; nada se sale por el costado. Salvo «Entre áreas», que es
 *      de todos y solo está en el menú de Gerencia: su fila va sin globo y la
 *      cabecera dice que va fuera del menú (con un pendiente entre áreas lo
 *      prueba `probar-entre-areas.mjs`).
 *   2. Con la misma cuenta, a 390: «Te toca» empieza en la primera pantalla,
 *      cada fila mide 44 px para el dedo, «Tus módulos» va al final y nada se
 *      sale por el costado.
 *   3. Con el rol de Gerencia, Contabilidad, Diseño y el Tramitador, seis
 *      cuentas son las de la base (y el monto de las compras por aprobar, «sin
 *      IGV»), y tocar su fila abre su pantalla; la de Diseño, con la pastilla
 *      que dice la misma cifra.
 *  3b. «Te toca» cuenta lo mismo que la pantalla adonde lleva: Tesorería no ve
 *      la factura trabada por su OC (se traba una y se destraba al terminar),
 *      Logística ve lo observado que abre su pastilla (también lo que llegó
 *      entero y con una nota) y quien da un visto cae en su bandeja.
 *   4. Una cuenta que no se puede leer (una política que le da error a la
 *      cuenta de RR. HH., y se quita al terminar) sale como «No se pudo
 *      contar», nunca como «Nada te espera».
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_CHROMIUM.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR =
  process.env.BANCO_CHROMIUM ??
  ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium'].find((r) => existsSync(r))
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const PUESTOS = [
  'gerencia', 'gerencia.comercial', 'gerencia.produccion', 'administracion', 'almacen', 'logistica', 'mantenimiento',
  'conductor', 'contabilidad', 'diseno', 'colaborador', 'porteria', 'rrhh', 'requerimientos',
  'sup.prd', 'sup.mtz', 'sup.acb', 'tesoreria', 'tramitador', 'ventas',
]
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

try {
const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(puesto, viewport) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, timezoneId: 'America/Lima' })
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
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await pagina.waitForSelector('main h1')
  return { pagina, contexto, errores }
}

/** Lo que dice «Te toca»: sus filas (texto, enlace, cantidad, monto, alto) y su cabecera. */
const leerTeToca = (pagina) =>
  pagina.evaluate(() => {
    const tarjeta = document.querySelector('[data-te-toca]')
    if (!tarjeta) return null
    const bloques = [...tarjeta.parentElement.children]
    // `data-cantidad`: no toda fila empieza con su número («Tu reporte diario de hoy…»).
    const filas = [...tarjeta.querySelectorAll('li a')].map((a) => {
      const caja = a.getBoundingClientRect()
      const texto = a.innerText.replace(/\s+/g, ' ').trim()
      return {
        texto,
        href: a.getAttribute('href'),
        // La pantalla de su cuenta, que lleva su globo en el menú: el enlace puede afinar adónde ir.
        pantalla: a.dataset.pantalla ?? a.getAttribute('href').split(/[?#]/)[0],
        cantidad: Number(a.dataset.cantidad ?? NaN),
        monto: a.querySelector('[data-monto]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
        alto: caja.height,
      }
    })
    // La cabecera de la tarjeta: «Te toca» y, debajo, «En M pantallas de tu menú · N sin comprobar».
    const cabecera = tarjeta.firstElementChild?.innerText.replace(/\s+/g, ' ').trim() ?? ''
    return {
      primero: bloques[0] === tarjeta,
      arriba: Math.round(tarjeta.getBoundingClientRect().top + window.scrollY),
      filas,
      cabecera,
      sinComprobar: [...tarjeta.querySelectorAll('li a')].filter((a) => a.innerText.includes('No se pudo contar')).length,
      vacio: Boolean(tarjeta.querySelector('[data-sin-datos]')),
    }
  })

// ---------------------------------------------------------------- 1. monitor
console.log('1. Cada puesto, a 1440 × 900')
for (const puesto of PUESTOS) {
  const { pagina, contexto, errores } = await entrar(puesto, { width: 1440, height: 900 })
  const te = await leerTeToca(pagina)
  const menu = await pagina.evaluate(() => {
    const base = (r) => r.split(/[?#]/)[0]
    const nav = document.querySelector('aside nav[aria-label="Menú principal"]')
    const rutas = new Set([...nav.querySelectorAll('a[href]')].map((a) => base(a.getAttribute('href'))))
    // Un globo por ruta: la misma pantalla en dos grupos lleva el mismo número.
    const globos = new Map()
    for (const a of nav.querySelectorAll('a[aria-label]')) {
      const n = a.getAttribute('aria-label').match(/, (\d+) pendientes?$/)
      if (n) globos.set(base(a.getAttribute('href')), Number(n[1]))
    }
    return { rutas: [...rutas], globos: [...globos.values()].reduce((s, n) => s + n, 0) }
  })
  // Por cada rejilla de cifras, sus renglones: cuántas tarjetas y si el último llega al borde.
  const cifras = await pagina.evaluate(() => {
    const renglones = new Map()
    for (const r of document.querySelectorAll('main section .rotulo-indicador')) {
      const tarjeta = r.closest('a, div.grid > *')
      const grid = tarjeta?.parentElement
      if (!grid) continue
      const g = grid.getBoundingClientRect()
      const t = tarjeta.getBoundingClientRect()
      const clave = `${Math.round(g.top)}|${Math.round(t.top)}`
      const fila = renglones.get(clave) ?? { n: 0, derecha: 0, borde: g.right }
      renglones.set(clave, { ...fila, n: fila.n + 1, derecha: Math.max(fila.derecha, t.right) })
    }
    const porRejilla = new Map()
    for (const [clave, fila] of renglones) {
      const g = clave.split('|')[0]
      porRejilla.set(g, [...(porRejilla.get(g) ?? []), fila])
    }
    return [...porRejilla.values()].map((filas) => ({ cuantas: filas.map((f) => f.n), llenas: filas.every((f) => f.borde - f.derecha < 2) }))
  })
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  if (!te) {
    comprobar(menu.globos === 0, `${puesto}: sin cuentas que llevar, no hay «Te toca» ni globos en el menú`)
  } else {
    comprobar(te.primero, `${puesto}: «Te toca» es lo primero bajo el encabezado`)
    // Cada fila es de una pantalla del menú del puesto: la de su cuenta, que
    // lleva su globo, aunque el enlace afine adónde ir (el código que espera el
    // V°B° de Supervisión). «Entre áreas» es de todos y solo está en el menú de
    // Gerencia: lo que otra área espera del puesto, o lo que el puesto hizo
    // seguir, va en su fila sin globo. Cualquier otra fuera del menú es un descuido.
    const delMenu = te.filas.filter((f) => menu.rutas.includes(f.pantalla))
    const entreAreas = te.filas.filter((f) => !menu.rutas.includes(f.pantalla) && f.pantalla === '/entre-areas')
    const fuera = te.filas.filter((f) => !menu.rutas.includes(f.pantalla) && f.pantalla !== '/entre-areas')
    comprobar(fuera.length === 0, `${puesto}: cada fila es de una pantalla de su menú${entreAreas.length ? ' o de «Entre áreas»' : ''}${fuera.length ? ` (no: ${fuera.map((f) => f.href).join(', ')})` : ''}`)
    const suma = delMenu.reduce((n, f) => n + (Number.isNaN(f.cantidad) ? 0 : f.cantidad), 0)
    comprobar(te.vacio ? te.filas.length === 0 && menu.globos === 0 : suma === menu.globos,
      `${puesto}: ${te.vacio ? 'dice «Nada te espera» y el menú no tiene globos' : `${delMenu.length} filas de su menú suman ${suma}, lo que cuentan sus globos (${menu.globos})`}`)
    // Por la pantalla de cada cuenta, no por su enlace: dos filas de la misma pantalla cuentan una vez.
    const pantallas = new Set(te.filas.filter((f) => !Number.isNaN(f.cantidad)).map((f) => f.pantalla)).size
    comprobar(pantallas > 1 ? te.cabecera.includes(`En ${pantallas} pantallas`) : !/pantallas/.test(te.cabecera),
      `${puesto}: la cabecera dice en cuántas pantallas espera algo (${te.cabecera})`)
    comprobar(entreAreas.length > 0 && pantallas > 1 ? te.cabecera.includes('1 fuera de tu menú') : !/fuera de tu menú/.test(te.cabecera),
      `${puesto}: y dice «fuera de tu menú» solo si una fila lleva a «Entre áreas»`)
  }
  const disparejas = cifras.filter((r) => !r.llenas || r.cuantas.some((n) => n !== r.cuantas[0]))
  comprobar(disparejas.length === 0, `${puesto}: las cifras van en filas llenas (${cifras.map((r) => r.cuantas.join('+') + (r.llenas ? '' : ' con hueco')).join(' · ') || 'sin cifras'})`)
  comprobar(ancho <= 1440, `${puesto}: nada se sale por el costado (${ancho} px)`)
  comprobar(errores.length === 0, `${puesto}: sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  if (puesto === 'administracion') await pagina.screenshot({ path: join(CAPTURAS, 'te-toca-administracion-1440.png') })
  await contexto.close()
}

// ---------------------------------------------------------------- 2. teléfono
console.log('2. Cada puesto, a 390')
for (const puesto of PUESTOS) {
  const { pagina, contexto, errores } = await entrar(puesto, { width: 390, height: 844 })
  const te = await leerTeToca(pagina)
  const orden = await pagina.evaluate(() => {
    const bloques = [...(document.querySelector('[data-te-toca]')?.parentElement ?? document.querySelector('main section')?.parentElement ?? document.body).children]
    // Las cifras y lo que sigue llegan en su propia caja (`SiNoLlega`): el último es el último de adentro.
    let ultimo = bloques.at(-1)
    while (ultimo?.tagName === 'DIV' && !ultimo.hasAttribute('aria-label') && ultimo.lastElementChild) ultimo = ultimo.lastElementChild
    return { ultimo: ultimo?.getAttribute('aria-label') ?? null, ancho: document.documentElement.scrollWidth }
  })
  if (te) {
    comprobar(te.arriba < 400, `${puesto}: «Te toca» empieza en la primera pantalla (${te.arriba} px)`)
    const bajas = te.filas.filter((f) => f.alto < 44)
    comprobar(bajas.length === 0, `${puesto}: cada fila mide 44 px o más para el dedo${bajas.length ? ` (${bajas.map((f) => Math.round(f.alto)).join(', ')})` : ''}`)
  }
  comprobar(orden.ultimo === 'Tus módulos', `${puesto}: «Tus módulos» va al final (${orden.ultimo})`)
  comprobar(orden.ancho <= 390, `${puesto}: nada se sale por el costado (${orden.ancho} px)`)
  comprobar(errores.length === 0, `${puesto}: sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  if (puesto === 'tesoreria') await pagina.screenshot({ path: join(CAPTURAS, 'te-toca-tesoreria-390.png'), fullPage: true })
  await contexto.close()
}

// ---------------------------------------------------------------- 3. contra la base, con el rol de cada puesto
console.log('3. Las cuentas son las de la base con el rol de cada puesto, y cada fila lleva a su pantalla')
/** Una lectura con la sesión de la cuenta, como la hace la pantalla: RLS y funciones con su `auth.uid()`. */
async function conSuRol(puesto, sql) {
  const { rows: [u] } = await base.query('select id from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`])
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [u.id])
    await base.query('set local role authenticated')
    return (await base.query(sql)).rows
  } finally {
    await base.query('rollback')
  }
}
const CRUCES = [
  {
    puesto: 'gerencia', fila: /trabajos? sin orden por aprobar/,
    sql: `select count(*)::int as n, null::numeric as pen from public.v_flota_avance_diario where revision = 'PENDIENTE'`,
  },
  {
    // Lo que vale va sin IGV, en soles, como en Aprobación de compras.
    puesto: 'gerencia', fila: /compras? (o|y) servicios? por aprobar/, rotulo: 'sin IGV',
    // En soles lo que está en soles o ya tiene su cambio, como la cuenta.
    sql: `select count(*)::int as n, sum(case when monto_pen is not null or moneda is distinct from 'USD' then coalesce(monto_pen, monto) end) as pen
            from public.documentos_por_aprobar() where aprobacion = 'POR_APROBAR'`,
  },
  {
    // Los planos van por código interno; los de la OT histórica (`ot_planos`) también valen.
    puesto: 'diseno', fila: /OT abiertas? sin planos/,
    sql: `select count(distinct upper(u.codigo_interno))::int as n, null::numeric as pen
            from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
           where o.estado in ('APROBADA','PROGRAMADA','EN_PROCESO','PAUSADA','CONTROL_CALIDAD') and u.codigo_interno is not null
             and not exists (select 1 from public.codigos_internos_de_diseno() c where c.codigo = upper(u.codigo_interno) and c.planos > 0)
             and not exists (select 1 from public.v_cumplimiento_ot v where v.orden_id = o.id and v.planos > 0)`,
  },
  {
    puesto: 'diseno', fila: /códigos? con un plano vencido/,
    sql: `select count(distinct d.codigo)::int as n, null::numeric as pen
            from public.lo_que_debe_diseno(array(
              select upper(u.codigo_interno) from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
               where o.estado in ('APROBADA','PROGRAMADA','EN_PROCESO','PAUSADA','CONTROL_CALIDAD') and u.codigo_interno is not null)) d
           where d.situacion = 'VENCIDO'`,
  },
  {
    // El observado que además está por vencer va solo en los observados.
    puesto: 'tramitador', fila: /trámites? por vencer/,
    sql: `select count(*)::int as n, null::numeric as pen from public.tramites_visibles(null)
           where puede_actualizar and por_vencer and not vencido and estado <> 'OBSERVADO'`,
  },
  {
    puesto: 'contabilidad', fila: /sin factura/,
    sql: `select count(*)::int as n, null::numeric as pen from public.compras_sin_factura()`,
  },
]
for (const cruce of CRUCES) {
  const [{ n, pen }] = await conSuRol(cruce.puesto, cruce.sql)
  const { pagina, contexto, errores } = await entrar(cruce.puesto, { width: 1440, height: 900 })
  const te = await leerTeToca(pagina)
  const fila = te?.filas.find((f) => cruce.fila.test(f.texto))
  comprobar(n === 0 ? !fila : fila?.cantidad === n, `${cruce.puesto}: «${cruce.fila.source}» dice ${fila?.cantidad ?? 0} y la base, con su rol, ${n}`)
  if (fila && cruce.rotulo) {
    const esperado = `S/ ${Number(pen).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cruce.rotulo}`
    comprobar(fila.monto === esperado, `${cruce.puesto}: su monto dice «${fila.monto}» (la base: «${esperado}»)`)
  }
  if (fila) {
    await pagina.locator(`[data-te-toca] a[href="${fila.href}"]`).click()
    await pagina.waitForURL((u) => u.pathname === fila.href.split(/[?#]/)[0], { timeout: 30000 }).catch(() => {})
    comprobar(new URL(pagina.url()).pathname === fila.href.split(/[?#]/)[0], `${cruce.puesto}: tocar la fila abre ${fila.href}`)
    if (cruce.puesto === 'diseno') {
      const puesta = pagina.locator('[aria-label="Qué códigos mostrar"] a[aria-current="page"]')
      await puesta.filter({ hasText: `(${n})` }).waitFor({ timeout: 15000 }).catch(() => {})
      const dice = (await puesta.innerText().catch(() => '')).trim()
      const filas = await pagina.locator('main [data-codigo]').count()
      comprobar(dice.endsWith(`(${n})`) && filas === Math.min(n, 50), `diseno: la pastilla puesta es «${dice}» y la lista trae ${filas}`)
    }
  }
  comprobar(errores.length === 0, `${cruce.puesto}: sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ---------------------------------------------------------------- 3b. la misma cuenta que la pantalla
console.log('3b. Lo que «Te toca» pide es lo que su pantalla deja hacer')
{
  const siembra = async (sql, valores) => {
    await base.query('begin')
    await base.query('set local session_replication_role = replica')
    const { rows } = await base.query(sql, valores)
    await base.query('commit')
    return rows
  }
  const suma = (te, patron) => (te?.filas ?? []).filter((f) => patron.test(f.texto)).reduce((n, f) => n + f.cantidad, 0)

  // Tesorería: la factura trabada por una OC sin aprobar espera a Gerencia, no a Tesorería.
  const [trabada] = (await base.query(`
    select c.id, c.aprobacion, v.id as factura from public.v_cuentas_pagar v
      join public.adquisiciones_ordenes_compra a on a.adquisicion_id = v.id and a.quitada_en is null
      join public.ordenes_compra_materiales c on c.id = a.orden_compra_id
     where v.saldo > 0 and c.aprobacion in ('APROBADA','NO_REQUERIDA') order by v.fecha_vencimiento limit 1`)).rows
  if (trabada) await siembra(`update public.ordenes_compra_materiales set aprobacion = 'POR_APROBAR', aprobacion_pedida_en = now() where id = $1`, [trabada.id])
  try {
    const [{ n, trabadas }] = await conSuRol('tesoreria', `
      with f as (select id from public.v_cuentas_pagar where saldo > 0),
           t as (select adquisicion_id from public.ocs_que_traban_las_facturas(array(select id from f)))
      select count(*) filter (where f.id not in (select adquisicion_id from t)
                                and f.id not in (select adquisicion_id from public.facturas_en_espera()))::int as n,
             (select count(*) from t)::int as trabadas from f`)
    comprobar(trabadas > 0, `tesoreria: hay una factura trabada con que probar (${trabadas})`)
    const { pagina, contexto } = await entrar('tesoreria', { width: 1440, height: 900 })
    const dice = suma(await leerTeToca(pagina), /facturas? de compra (vencidas? )?por pagar/)
    comprobar(dice === n, `tesoreria: «Te toca» pide pagar ${dice} facturas y se pueden pagar ${n}: la trabada por su OC no se pide`)
    await contexto.close()
  } finally {
    if (trabada) await siembra(`update public.ordenes_compra_materiales set aprobacion = $2, aprobacion_pedida_en = null where id = $1`, [trabada.id, trabada.aprobacion])
  }

  // Logística: lo observado por Almacén, también lo que llegó entero y con una nota, es lo que abre su pastilla.
  const [observada] = (await base.query(`select id, cantidad_validada from public.ingresos_pendientes_almacen where estado = 'OBSERVADO' order by id limit 1`)).rows
  if (observada) await siembra(`update public.ingresos_pendientes_almacen set cantidad_validada = cantidad where id = $1`, [observada.id])
  try {
    const { pagina, contexto } = await entrar('logistica', { width: 1440, height: 900 })
    const fila = (await leerTeToca(pagina))?.filas.find((f) => /compras? observadas? por Almacén/.test(f.texto))
    comprobar(Boolean(fila), 'logistica: «Te toca» avisa lo que observó Almacén')
    if (fila) {
      await pagina.locator(`[data-te-toca] a[href="${fila.href}"]`).click()
      const puesta = pagina.locator('a[aria-current="page"]', { hasText: 'Observadas por Almacén' })
      await puesta.waitFor({ timeout: 30000 }).catch(() => {})
      const dice = (await puesta.innerText().catch(() => '')).trim()
      comprobar(dice.endsWith(`(${fila.cantidad})`), `logistica: «Te toca» dice ${fila.cantidad} y su pastilla, «${dice}»`)
    }
    await contexto.close()
  } finally {
    if (observada) await siembra(`update public.ingresos_pendientes_almacen set cantidad_validada = $2 where id = $1`, [observada.id, observada.cantidad_validada])
  }

  // Gerencia y Recursos Humanos: la fila abre la bandeja de lo que espera su visto, de cualquier mes.
  for (const puesto of ['gerencia', 'gerencia.produccion', 'rrhh']) {
    const { pagina, contexto } = await entrar(puesto, { width: 1440, height: 900 })
    const fila = (await leerTeToca(pagina))?.filas.find((f) => /reportes? diarios? esperan? tu visto/.test(f.texto))
    if (fila) {
      await pagina.locator(`[data-te-toca] a[href="${fila.href}"]`).click()
      const bandeja = pagina.locator('[data-esperan-tu-visto]')
      await bandeja.waitFor({ timeout: 30000 }).catch(() => {})
      const dice = Number(await bandeja.getAttribute('data-esperan-tu-visto').catch(() => NaN))
      comprobar(dice === fila.cantidad, `${puesto}: «Te toca» dice ${fila.cantidad} y la bandeja de arriba trae ${dice}`)
    }
    await contexto.close()
  }
}

// ---------------------------------------------------------------- 4. una cuenta que falla
console.log('4. Una cuenta que no se puede leer no sale como «nada»')
{
  // Solo para la cuenta de RR. HH.: leer los reportes diarios le da error.
  const { rows: [u] } = await base.query(`select id from public.usuarios where correo = 'rrhh.local@metalwork.test'`)
  // Si una corrida anterior se cortó con la política puesta, se quita antes.
  await base.query('drop policy if exists prb_te_toca_falla on public.reportes_diarios')
  await base.query(`create policy prb_te_toca_falla on public.reportes_diarios as restrictive for select to authenticated
    using (auth.uid() is distinct from '${u.id}'::uuid or (auth.uid()::text || 'x')::int = 0)`)
  // El error sale solo al evaluarse con esa cuenta: un \`1 / 0\` lo calcula
  // Postgres al planear la consulta y fallaba para todas.
  try {
    const { pagina, contexto } = await entrar('rrhh', { width: 1440, height: 900 })
    const te = await leerTeToca(pagina)
    comprobar(te && !te.vacio, 'no dice «Nada te espera por ahora»')
    comprobar(te?.sinComprobar === 1, 'una fila dice «No se pudo contar lo que te espera»')
    comprobar(/1 sin comprobar/.test(te?.cabecera ?? ''), `la cabecera dice que falta comprobar una (${te?.cabecera})`)
    await pagina.screenshot({ path: join(CAPTURAS, 'te-toca-sin-comprobar-1440.png') })
    // Con esa pantalla abierta, su entrada lleva «!» y la cabecera del menú dice qué es, y se lee.
    const falla = te?.filas.find((f) => f.texto.includes('No se pudo contar'))
    await pagina.goto(`${BASE}${falla?.pantalla ?? '/'}`, { waitUntil: 'networkidle' })
    const linea = await pagina.evaluate(() => {
      const menu = document.querySelector('aside nav[aria-label="Menú principal"]')
      const aviso = menu?.querySelector('[data-aviso-cuentas]')
      if (!aviso?.checkVisibility()) return null
      const fondoDe = (e) => {
        const color = getComputedStyle(e).backgroundColor
        return e.parentElement && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(color) ? fondoDe(e.parentElement) : color
      }
      const luz = (color) => {
        const [r, g, b] = color.match(/[\d.]+/g).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const [a, b] = [luz(getComputedStyle(aviso).color), luz(fondoDe(aviso))].sort((x, y) => y - x)
      const enlace = menu.querySelector('a[aria-current="page"]')
      return { texto: aviso.textContent, contraste: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100, enSuEntrada: enlace?.innerText.replace(/\s+/g, ' ') }
    })
    comprobar(linea?.contraste >= 4.5 && /no se pudo contar/.test(linea.texto) && /!$/.test(linea.enSuEntrada ?? ''), `en su pantalla, el menú dice «${linea?.texto}» y se lee (contraste ${linea?.contraste}), y su entrada lleva «${linea?.enSuEntrada}»`)
    await pagina.screenshot({ path: join(CAPTURAS, 'menu-sin-contar-1440.png') })
    await contexto.close()
    // Otra cuenta que también lee los reportes diarios no se entera.
    const otra = await entrar('sup.prd', { width: 1440, height: 900 })
    const suya = await leerTeToca(otra.pagina)
    comprobar(suya && suya.sinComprobar === 0, 'la falla es solo de RR. HH.: Supervisión de Producción cuenta sus reportes sin problema')
    await otra.contexto.close()
  } finally {
    await base.query('drop policy if exists prb_te_toca_falla on public.reportes_diarios')
  }
}

await navegador.close()
if (fallas.length) {
  console.log(`\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
  process.exitCode = 1
} else console.log('\nTodo pasa.')
} finally {
  await base.end()
}
