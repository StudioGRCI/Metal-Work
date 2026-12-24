/**
 * Clic real sobre «Gasto operativo» (plan del gasto operativo, entrega 2), con
 * la cuenta de cada puesto (nunca ADMIN). DKS, 2026-11-27: lo que las áreas
 * piden para trabajar va como gasto operativo; Gerencia y Administración lo ven
 * de todas las áreas, cada supervisor el de la suya.
 *
 *   1. Gerencia y Administración entran desde su menú: el total del mes es lo
 *      que la base suma, «Por área» trae una fila por área y tocar una deja
 *      solo sus líneas.
 *   2. El supervisor de Producción y el de Maestranza ven solo lo de su área,
 *      sin «Por área» ni la mano de obra, y su total es el de su área en la base.
 *   3. Almacén no la abre.
 *
 * El banco recién hecho tiene todo lo de PLANTA «sin área», así que el recorrido
 * siembra primero el gasto de las dos áreas en este mes, con las funciones de la
 * base y la sesión de cada puesto: por área, una OS a PLANTA (Logística la
 * emite, Gerencia la aprueba y Logística da la conformidad) y un RQ del área
 * (el supervisor lo pide, Requerimientos lo valida y Almacén lo entrega).
 * Capturas a 390 y 1440 en CAPTURAS/gasto-operativo.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE, CAPTURAS,
 * BANCO_CHROMIUM, y PGHOST, PGPORT y PGUSER si la base no está donde siempre.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const cuenta = (puesto) => `${puesto}.local@metalwork.test`
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
const carpeta = join(CAPTURAS, 'gasto-operativo')
mkdirSync(carpeta, { recursive: true })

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
/** En céntimos y con su signo: una nota de crédito resta, y el total puede quedar bajo cero. */
const centimos = (t) => Number((t ?? '').replace(/[^\d]/g, '')) * (/[-−]/.test(t ?? '') ? -1 : 1)
/**
 * La red quieta, sin colgarse: con Next 16 una precarga del menú puede quedar
 * «abierta» para siempre en Playwright y `networkidle` no llega nunca.
 */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await quieta(pagina)
}

/** Una sentencia con la sesión de esa cuenta, en su transacción. */
async function como(puesto, sql, valores = []) {
  await base.query('begin')
  try {
    const [u] = await consulta('select id from public.usuarios where correo = $1', [cuenta(puesto)])
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', $2, true)`,
      [u.id, JSON.stringify({ sub: u.id, role: 'authenticated' })],
    )
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------ 0. La siembra: gasto de dos áreas este mes
{
  const [{ hoy }] = await consulta(`select to_char((now() at time zone 'America/Lima')::date, 'YYYY-MM-DD') as hoy`)
  const [proveedor] = await consulta('select id from public.proveedores where activo and de_logistica order by razon_social limit 1')
  if (!proveedor) throw new Error('El banco no tiene un proveedor de Logística: corre primero preparar.sh.')
  // Sin cuenta bancaria Gerencia no aprueba la OS (20261212140000).
  await consulta(
    `insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular)
     select p.id, 'BCP', '1910000557', p.razon_social from public.proveedores p
      where p.id = $1 and not exists (select 1 from public.proveedor_cuentas c where c.proveedor_id = p.id and c.activo)`,
    [proveedor.id],
  )
  const [insumo] = await consulta(
    `select m.id from public.materiales m join public.categorias_material c on c.id = m.categoria_id
      where c.almacen = 'CONSUMIBLES' and m.activo and public.saldo_registrado_material(m.id) >= 10 order by m.codigo limit 1`,
  )
  if (!insumo) throw new Error('El banco no tiene un consumible con saldo: corre primero preparar.sh.')
  const [almacen] = await consulta('select id from public.usuarios where correo = $1', [cuenta('almacen')])
  for (const [supervisor, area, monto, cantidad] of [
    ['sup.mtz', 'MTZ', 480, 2],
    ['sup.prd', 'PRD', 720, 3],
  ]) {
    const [{ id: areaId }] = await consulta('select id from public.areas where codigo = $1', [area])
    const os = randomUUID()
    await como(
      'logistica',
      `select public.emitir_orden_servicio($1, $2, null, $3, 'PLANTA', 'Servicio del banco para el área', null,
                                           $4::date, $4::date, 'PEN', $5, 'CONTADO', 0, '025', null)`,
      [os, proveedor.id, areaId, hoy, monto],
    )
    await como('gerencia', 'select public.aprobar_orden_servicio($1)', [os])
    await como('logistica', `select public.avanzar_orden_servicio($1, 'CONFORME', null)`, [os])
    // Lo que el área pide para trabajar (20261127180000): sale a PLANTA, a nombre de su área.
    const rq = randomUUID()
    await como(supervisor, 'select public.emitir_requerimiento_del_area($1, $2, $3, null, $4::jsonb)', [
      rq,
      areaId,
      'Para el trabajo del área, del banco',
      JSON.stringify([{ material_id: insumo.id, cantidad }]),
    ])
    await como('requerimientos', 'select public.validar_requerimiento($1, null)', [rq])
    await como('almacen', 'select public.rq_revisar_stock($1, $2::jsonb, null)', [rq, JSON.stringify([{ item: 1, en_stock: cantidad }])])
    const [linea] = await consulta('select id from public.requerimiento_lineas where requerimiento_id = $1', [rq])
    const salida = randomUUID()
    // La foto, como dueño de las tablas: el banco no aplica Storage.
    const foto = `${almacen.id}/${salida}.jpg`
    await consulta(
      `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
       values ('evidencias-almacen', $1, $2::uuid, $2::text, '{"mimetype":"image/jpeg","size":100}')`,
      [foto, almacen.id],
    )
    await como('almacen', `select public.registrar_salida_material($1, $2, $3, null, 'PLANTA', 'Para el área', 'Supervisor del área', $4, $5)`, [
      salida,
      insumo.id,
      cantidad,
      foto,
      linea.id,
    ])
  }
}

/** Lo que la base suma en el mes, con la sesión de esa cuenta: lo mismo que lee la pantalla. */
async function totalDe(correo, area = null) {
  await base.query('begin')
  try {
    const [u] = await consulta('select id from public.usuarios where correo = $1', [correo])
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [
      u.id,
      JSON.stringify({ sub: u.id, role: 'authenticated' }),
    ])
    await base.query('set local role authenticated')
    const [f] = await consulta(
      `select coalesce(sum(soles) filter (where suma), 0)::numeric(14,2)::text as soles, count(*)::int as lineas,
              count(*) filter (where grupo = 'MANO_OBRA')::int as mano_obra,
              count(*) filter (where grupo = 'SUBCONTRATOS')::int as subcontratos, count(distinct area)::int as areas
         from public.gasto_operativo(date_trunc('month', now() at time zone 'America/Lima')::date,
                                     (date_trunc('month', now() at time zone 'America/Lima') + interval '1 month - 1 day')::date)
        where $1::text is null or area = $1`,
      [area],
    )
    return f
  } finally {
    await base.query('rollback')
  }
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, ancho = 1440) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 } })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

async function sinDesborde(pagina, quien) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  comprobar(sobra <= 0, `${quien}: la página no se sale de costado (${sobra} px)`)
}

// ------------------------------------------------ 1. Gerencia y Administración
for (const puesto of ['gerencia', 'administracion']) {
  const correo = cuenta(puesto)
  const esperado = await totalDe(correo)
  for (const ancho of [390, 1440]) {
    const { pagina, contexto, errores } = await entrar(correo, ancho)
    const quien = `${puesto} a ${ancho}`
    await ir(pagina, '/')
    // Desde su menú: en el monitor la barra lateral; en el teléfono, «Más».
    const enlace = pagina.locator('a[href="/gasto-operativo"]').first()
    if (ancho === 390) {
      const mas = pagina.getByRole('button', { name: /Más/ }).first()
      if (await mas.isVisible().catch(() => false)) await mas.click()
    } else {
      // El grupo que contiene el enlace (hoy «Contabilidad» para Gerencia), no su nombre.
      const lista = await pagina
        .locator('nav[aria-label="Menú principal"] ul[id]', { has: pagina.locator('a[href="/gasto-operativo"]') })
        .first()
        .getAttribute('id')
        .catch(() => null)
      const grupo = pagina.locator(`nav[aria-label="Menú principal"] button[aria-controls="${lista}"]`)
      for (let i = 0; i < 20 && (await grupo.getAttribute('aria-expanded').catch(() => null)) === 'false'; i++) {
        await grupo.click()
        await pagina.waitForTimeout(300)
      }
      comprobar(await enlace.isVisible().catch(() => false), `${quien}: «Gasto operativo» se ve en su menú`)
    }
    comprobar((await enlace.count()) > 0, `${quien}: «Gasto operativo» está en su menú`)
    await ir(pagina, '/gasto-operativo')
    const total = limpio(await pagina.locator('[data-total]').innerText())
    comprobar(centimos(total) === centimos(esperado.soles), `${quien}: el total del mes (${total}) es lo que suma la base (S/ ${esperado.soles})`)
    const filas = pagina.locator('[data-por-area] tbody tr')
    comprobar((await filas.count()) === esperado.areas, `${quien}: «Por área» trae ${esperado.areas} áreas (${await filas.count()})`)
    comprobar((await pagina.locator('[data-lineas-gasto-operativo] tbody tr').count()) === esperado.lineas, `${quien}: una fila por línea (${esperado.lineas})`)
    await sinDesborde(pagina, quien)
    await pagina.screenshot({ path: join(carpeta, `${puesto}-${ancho}.png`), fullPage: true })

    // Tocar Maestranza deja solo lo suyo.
    const mtz = await totalDe(correo, 'Maestranza')
    comprobar(centimos(mtz.soles) > 0 && mtz.lineas >= 2 && mtz.lineas < esperado.lineas, `${quien}: Maestranza tiene gasto suyo y no es todo (${mtz.lineas} de ${esperado.lineas} líneas)`)
    await Promise.all([pagina.waitForURL(/area=/), pagina.locator('[data-por-area] tbody a', { hasText: 'Maestranza' }).click()])
    await quieta(pagina)
    const deMtz = limpio(await pagina.locator('[data-total]').innerText())
    comprobar(centimos(deMtz) === centimos(mtz.soles), `${quien}: con Maestranza el total es el suyo (${deMtz} = S/ ${mtz.soles})`)
    comprobar((await pagina.locator('[data-lineas-gasto-operativo] tbody tr').count()) === mtz.lineas, `${quien}: y solo sus ${mtz.lineas} líneas`)
    if (ancho === 1440 && puesto === 'gerencia') await pagina.screenshot({ path: join(carpeta, `${puesto}-maestranza-${ancho}.png`), fullPage: true })
    // El área elegida sigue al cambiar de mes, aunque ese mes no tenga gasto.
    const antes = new URL(pagina.url()).searchParams.get('mes')
    await pagina.getByRole('link', { name: 'Mes anterior' }).click()
    await pagina.waitForURL((u) => u.searchParams.get('mes') !== antes && u.searchParams.has('mes'))
    await quieta(pagina)
    comprobar(new URL(pagina.url()).searchParams.has('area'), `${quien}: el mes anterior sigue con Maestranza`)
    comprobar(limpio(await pagina.locator('[data-cifras-gasto-operativo] dt').first().innerText()) === 'Gasto de Maestranza', `${quien}: y lo dice`)
    comprobar(errores.length === 0, `${quien}: sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
    await contexto.close()
  }
}

// ------------------------------------------------ 2. Cada supervisor, su área
for (const [puesto, area] of [
  ['sup.prd', 'Producción'],
  ['sup.mtz', 'Maestranza'],
]) {
  const correo = cuenta(puesto)
  const esperado = await totalDe(correo)
  comprobar(centimos(esperado.soles) > 0 && esperado.lineas >= 2 && esperado.areas === 1, `${puesto}: la base le da el gasto de un área, la suya (${esperado.lineas} líneas)`)
  comprobar(esperado.mano_obra === 0, `${puesto}: la base no le da mano de obra`)
  comprobar(esperado.subcontratos === 0, `${puesto}: ni subcontratos`)
  for (const ancho of [390, 1440]) {
    const { pagina, contexto, errores } = await entrar(correo, ancho)
    const quien = `${puesto} a ${ancho}`
    await ir(pagina, '/gasto-operativo')
    const total = limpio(await pagina.locator('[data-total]').innerText())
    comprobar(centimos(total) === centimos(esperado.soles), `${quien}: su total (${total}) es el de ${area} en la base (S/ ${esperado.soles})`)
    comprobar((await pagina.locator('[data-por-area]').count()) === 0, `${quien}: no ve «Por área»`)
    comprobar((await pagina.locator('[data-grupo="MANO_OBRA"]').count()) === 0, `${quien}: ni la mano de obra`)
    comprobar((await pagina.locator('[data-linea^="SUBCONTRATOS"]').count()) === 0, `${quien}: ni los subcontratos`)
    comprobar((await pagina.locator('[data-lineas-gasto-operativo] tbody tr').count()) === Math.max(esperado.lineas, 1), `${quien}: sus ${esperado.lineas} líneas`)
    // Pedir otra área por la dirección no cambia nada.
    await ir(pagina, '/gasto-operativo?area=sin-area')
    comprobar(centimos(await pagina.locator('[data-total]').innerText()) === centimos(esperado.soles), `${quien}: ?area= no le abre otra área`)
    await sinDesborde(pagina, quien)
    await ir(pagina, '/gasto-operativo')
    await pagina.screenshot({ path: join(carpeta, `${puesto}-${ancho}.png`), fullPage: true })
    comprobar(errores.length === 0, `${quien}: sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
    await contexto.close()
  }
}

// ------------------------------------------------ 3. Almacén no la abre
{
  const { pagina, contexto } = await entrar(cuenta('almacen'), 1440)
  await ir(pagina, '/gasto-operativo')
  comprobar((await pagina.locator('[data-total]').count()) === 0, 'almacén: no ve el gasto operativo')
  comprobar((await pagina.locator('a[href="/gasto-operativo"]').count()) === 0, 'almacén: ni lo tiene en su menú')
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallan` : '\nTodo pasa')
process.exit(fallas.length ? 1 : 0)
