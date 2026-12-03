/**
 * La lista de órdenes de compra y la bandeja de aprobación dejan ver a cada
 * puesto lo mismo que la política de la tabla (migraciones 20261203600000 y
 * 20261203610000), mirando la pantalla con su cuenta (nunca ADMIN):
 *
 *   1. Siembra, sin disparadores, una OC del circuito antiguo de requerimientos
 *      de material (con `requerimiento_id`, referencia COT-RQ-ANTIGUO-544), que
 *      ya no nace desde la pantalla pero puede estar en la base. Espera la
 *      aprobación de Gerencia.
 *   2. Administración (compras.crear para sus RQA, sin requerimientos.ver) abre
 *      Órdenes de compra y Aprobación de compras: no ve esa OC en ninguna.
 *   3. Logística la ve en Órdenes de compra, y Gerencia, que la aprueba, en las dos.
 *   4. Captura cada pantalla en el monitor (1440) y en el teléfono (390), y al
 *      final quita la OC sembrada.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 * Con ANTES=1 solo captura (para la imagen de antes del arreglo) y no comprueba.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const CAPTURAS = process.env.CAPTURAS ?? join(process.cwd(), 'capturas-banco', 'lista-de-oc')
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const ANTES = process.env.ANTES === '1'
const REFERENCIA = 'COT-RQ-ANTIGUO-544'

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

// ── 1. La OC del circuito antiguo ─────────────────────────────────────────────
// Sin disparadores: hoy ninguna función la crea así, y se prueba quién la ve.
await base.query('begin')
await base.query('set local session_replication_role = replica')
const [sembrada] = await consulta(`
  with comprador as (
         select u.id from public.usuarios u join public.roles r on r.id = u.rol_id
          where r.codigo = 'COMPRADOR' and u.activo order by u.creado_en limit 1),
       ot as (select id from public.ordenes_trabajo where estado <> 'ANULADA' order by creado_en limit 1),
       rq as (insert into public.requerimientos_materiales (orden_id, area_destino, solicitado_por)
              select ot.id, 'PRD', comprador.id from ot, comprador returning id),
       p as (select id, razon_social from public.proveedores where activo order by creado_en limit 1),
       c as (insert into public.ordenes_compra_materiales
               (proveedor_id, proveedor, referencia, condicion_pago, dias_credito, moneda, origen,
                requerimiento_id, con_factura, creado_por, aprobacion)
             select p.id, p.razon_social, $1, 'CONTADO', 0, 'PEN', 'REQUERIMIENTO', rq.id, true, comprador.id, 'POR_APROBAR'
               from p, rq, comprador returning id, requerimiento_id)
  select c.id, c.requerimiento_id from c`, [REFERENCIA])
await base.query(
  `insert into public.orden_compra_material_detalles (orden_compra_id, cantidad, precio_unitario, material_id)
   select $1, 4, 85.50, (select id from public.materiales where activo order by codigo limit 1)`,
  [sembrada.id],
)
await base.query('commit')

let navegador

async function mirar(puesto, ancho, ruta, nombre) {
  const viewport = ancho < 500 ? { width: 390, height: 844 } : { width: 1440, height: 900 }
  const contexto = await navegador.newContext({
    viewport, deviceScaleFactor: 2, isMobile: ancho < 500, hasTouch: ancho < 500, timezoneId: 'America/Lima',
  })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await pagina.locator('h1').first().waitFor({ timeout: 30000 })
  const titulo = (await pagina.locator('h1').first().innerText()).trim()
  const texto = await pagina.locator('main').innerText()
  await pagina.screenshot({ path: join(CAPTURAS, `${ANTES ? 'antes' : 'ahora'}-${nombre}-${puesto}-${ancho}.png`), fullPage: false })
  await contexto.close()
  return { titulo, ve: texto.includes(REFERENCIA), errores, url: pagina.url() }
}

try {
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
  const casos = [
    ['administracion', '/compras/ordenes', 'ordenes', false],
    ['administracion', '/compras/aprobacion', 'aprobacion', false],
    ['logistica', '/compras/ordenes', 'ordenes', true],
    ['gerencia', '/compras/ordenes', 'ordenes', true],
    ['gerencia', '/compras/aprobacion', 'aprobacion', true],
  ]
  for (const [puesto, ruta, nombre, debeVer] of casos) {
    for (const ancho of [1440, 390]) {
      const r = await mirar(puesto, ancho, ruta, nombre)
      console.log(`  · ${puesto} ${ruta} ${ancho}: «${r.titulo}», ${r.ve ? 've' : 'no ve'} ${REFERENCIA}`)
      if (ANTES) continue
      comprobar(r.titulo.length > 0 && !r.url.includes('sin-permiso'), `${puesto} (${ancho}) abre ${ruta}`)
      comprobar(r.ve === debeVer, `${puesto} (${ancho}) ${debeVer ? 've' : 'no ve'} en ${ruta} la OC del circuito antiguo de requerimientos`)
      comprobar(r.errores.length === 0, `${puesto} ${ruta} (${ancho}) sin errores de consola${r.errores.length ? ': ' + r.errores[0] : ''}`)
    }
  }
} finally {
  await navegador?.close()
  // Lo sembrado se quita: es solo del banco local.
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query('delete from public.orden_compra_material_detalles where orden_compra_id = $1', [sembrada.id])
  await base.query('delete from public.ordenes_compra_materiales where id = $1', [sembrada.id])
  await base.query('delete from public.requerimientos_materiales where id = $1', [sembrada.requerimiento_id])
  await base.query('commit')
  await base.end()
}

if (fallas.length) {
  console.log(`\n${fallas.length} falla(s).`)
  process.exit(1)
}
console.log(ANTES ? '\nCapturas de antes tomadas.' : '\nTodo en orden.')
