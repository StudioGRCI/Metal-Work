// La cotización aprobada, sin lo comercial, en la pantalla por código de quien
// no abre la OT (migración 20261223100000; plan de las OT en el sistema,
// entrega 2; StudioGRCI, 2026-12-17: «Sí, en su pantalla por código»), con clic
// real a 1440 y a 390:
//   * Almacén y la Gerencia de Producción, en «Seguimiento por código» › Cotización aprobada;
//   * Requerimientos, en «Gasto por código» › Cotización aprobada, tocando la pestaña;
//   * el Tramitador, en el trámite de la unidad;
//   * nadie ve precio, moneda ni forma de pago; Gerencia, en el trámite, no la ve
//     sumada (la ve en la OT);
//   * nada se sale de costado y no hay errores de consola.
// La demostración no trae ninguna OT con ficha: si no hay una nacida de una
// cotización aprobada, la siembra con `sembrar-ot-en-el-sistema.sql`.
// Uso: BANCO_CLAVE=… [CAPTURAS=…] node herramientas/banco/probar-cotizacion-por-codigo.mjs
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { aplicarSiembra } from './aplicar-siembra.mjs'
import { esperarReactAlNavegar } from './con-react.mjs'
import { abrir } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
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
const uno = async (sql, valores = []) => (await base.query(sql, valores)).rows[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const MONITOR = { width: 1440, height: 900 }
const TELEFONO = { width: 390, height: 844 }
const COMERCIAL = /US\$|S\/\s?\d|forma de pago:?\s*\d|adelanto|contra entrega|precio de venta/i

// Un código de unidad con cotización aprobada, ficha y accesorios (el más reciente).
const conFichaYCotizacion = () => uno(
  `select u.codigo_interno as codigo, o.numero as ot, c.numero as cot, c.estado::text as estado
     from public.ordenes_trabajo o
     join public.unidades u on u.id = o.unidad_id
     join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
    where o.estado <> 'ANULADA' and c.estado <> 'ANULADA' and u.codigo_interno is not null
      and (c.numero ~ '^[0-9]+-[0-9]{4}$' or c.numero like 'BANCO-SIS-%')
      and (c.estado = 'APROBADA' or exists (select 1 from public.cotizaciones_pdf_versiones v
                                             where v.cotizacion_id = c.id and v.estado_al_archivar = 'APROBADA'))
      and exists (select 1 from public.ot_ficha_tecnica f where f.orden_id = o.id)
      and exists (select 1 from public.ot_accesorios a where a.orden_id = o.id)
    order by o.creado_en desc, o.numero desc limit 1`,
)
let conFicha = await conFichaYCotizacion()
const { sembradas } = await uno(`select exists (select 1 from public.unidades where codigo_interno = 'BANCO_SISTEMA_26/72') as sembradas`)
if (!conFicha && !sembradas) {
  aplicarSiembra('sembrar-ot-en-el-sistema.sql')
  conFicha = await conFichaYCotizacion()
}
// Un trámite de una unidad cuyo código tiene cotización aprobada.
const tramite = await uno(
  `select t.id, u.codigo_interno as codigo, c.numero as cot
     from public.tramites t
     join public.unidades u on u.id = t.unidad_id
     join public.ordenes_trabajo o on o.unidad_id = u.id and o.estado <> 'ANULADA'
     join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id and c.estado = 'APROBADA'
    where u.codigo_interno is not null and t.estado <> 'ANULADO'
    order by o.creado_en desc limit 1`,
)
if (!conFicha || !tramite) throw new Error('El banco no tiene un código con cotización aprobada y ficha, o un trámite de una unidad así.')
console.log(`Código ${conFicha.codigo} (OT ${conFicha.ot}, cotización ${conFicha.cot}, ${conFicha.estado}); trámite de ${tramite.codigo} (${tramite.cot}).`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, viewport) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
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

// La captura, como la ve la persona: arriba de la pantalla, sin el indicador de next dev.
async function capturar(pagina, nombre) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: `${CAPTURAS}/${nombre}.png` })
}

const seSaleDeCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Mira la cotización pintada: su número, la ficha, los accesorios y que no haya nada comercial. */
async function mirarLaCotizacion(pagina, quien, cot, { conFichaEnLinea }) {
  const tarjeta = pagina.locator(`[data-cotizacion-del-codigo="${cot}"]`)
  await tarjeta.waitFor({ timeout: 20000 })
  const texto = limpio(await tarjeta.innerText())
  comprobar(texto.includes(`Cotización ${cot}`), `[${quien}] ve la cotización ${cot}`)
  comprobar(/Versión \d+, la aprobada · OT /.test(texto), `[${quien}] ve la versión que vale y su OT`)
  comprobar(/Entrega comprometida/i.test(texto), `[${quien}] ve la entrega comprometida`)
  if (conFichaEnLinea) comprobar((await tarjeta.locator('[data-ficha-de-lo-vendido]').count()) === 1, `[${quien}] ve la ficha de lo vendido`)
  comprobar((await tarjeta.locator('[data-accesorios-de-lo-vendido] li').count()) > 0, `[${quien}] ve los accesorios`)
  comprobar(!COMERCIAL.test(limpio(await pagina.locator('main').innerText())), `[${quien}] no ve precio, moneda ni forma de pago en la pantalla`)
  return tarjeta
}

// 1. Almacén, en Seguimiento por código ----------------------------------------
const rutaSeguimiento = `/seguimiento/codigo?${new URLSearchParams({ codigo: conFicha.codigo, vista: 'cotizacion' })}`
for (const [viewport, nombre] of [[MONITOR, '1440'], [TELEFONO, '390']]) {
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test', viewport)
  await abrir(pagina, `${BASE}/seguimiento/codigo?${new URLSearchParams({ codigo: conFicha.codigo })}`)
  // Llega por la pestaña, tocándola.
  await pagina.getByRole('link', { name: 'Cotización aprobada', exact: true }).click()
  await pagina.waitForURL((u) => u.searchParams.get('vista') === 'cotizacion', { timeout: 15000 })
  await mirarLaCotizacion(pagina, `Almacén ${nombre}`, conFicha.cot, { conFichaEnLinea: true })
  if (conFicha.estado === 'RECHAZADA')
    comprobar((await pagina.locator('[data-correccion-rechazada]').count()) === 1, `[Almacén ${nombre}] dice que Gerencia rechazó la corrección`)
  comprobar((await seSaleDeCostado(pagina)) <= 1, `[Almacén ${nombre}] nada se sale de costado`)
  await capturar(pagina, `por-codigo-almacen-${nombre}`)
  comprobar(errores.length === 0, `[Almacén ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 2. Gerencia de Producción, la misma sección ----------------------------------
{
  const { pagina, contexto, errores } = await entrar('gerencia.produccion.local@metalwork.test', MONITOR)
  await abrir(pagina, `${BASE}${rutaSeguimiento}`)
  await mirarLaCotizacion(pagina, 'Gerencia de Producción', conFicha.cot, { conFichaEnLinea: true })
  comprobar(errores.length === 0, `[Gerencia de Producción] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 3. Requerimientos, en Gasto por código ---------------------------------------
for (const [viewport, nombre] of [[MONITOR, '1440'], [TELEFONO, '390']]) {
  const { pagina, contexto, errores } = await entrar('requerimientos.local@metalwork.test', viewport)
  await abrir(pagina, `${BASE}/requerimientos/gasto-por-codigo/detalle?${new URLSearchParams({ codigo: conFicha.codigo })}`)
  comprobar((await pagina.getByRole('link', { name: 'Gasto', exact: true }).count()) === 1, `[Requerimientos ${nombre}] la pantalla abre en «Gasto»`)
  await pagina.getByRole('link', { name: 'Cotización aprobada', exact: true }).click()
  await pagina.waitForURL((u) => u.searchParams.get('vista') === 'cotizacion', { timeout: 15000 })
  await mirarLaCotizacion(pagina, `Requerimientos ${nombre}`, conFicha.cot, { conFichaEnLinea: true })
  comprobar((await seSaleDeCostado(pagina)) <= 1, `[Requerimientos ${nombre}] nada se sale de costado`)
  await capturar(pagina, `por-codigo-requerimientos-${nombre}`)
  // Vuelve a su gasto.
  await pagina.getByRole('link', { name: 'Gasto', exact: true }).click()
  await pagina.waitForURL((u) => !u.searchParams.has('vista'), { timeout: 15000 })
  comprobar((await pagina.locator('[data-cotizacion-del-codigo]').count()) === 0, `[Requerimientos ${nombre}] «Gasto» ya no pinta la cotización`)
  comprobar(errores.length === 0, `[Requerimientos ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 4. El Tramitador, en el trámite de la unidad ---------------------------------
for (const [viewport, nombre] of [[MONITOR, '1440'], [TELEFONO, '390']]) {
  const { pagina, contexto, errores } = await entrar('tramitador.local@metalwork.test', viewport)
  await abrir(pagina, `${BASE}/tramites/${tramite.id}`)
  await mirarLaCotizacion(pagina, `Tramitador ${nombre}`, tramite.cot, { conFichaEnLinea: false })
  comprobar((await seSaleDeCostado(pagina)) <= 1, `[Tramitador ${nombre}] nada se sale de costado`)
  // En el trámite la cotización va abajo, después de la ficha: la captura la trae a la vista.
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await pagina.locator('#cotizacion').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80))
  await pagina.screenshot({ path: `${CAPTURAS}/por-codigo-tramitador-${nombre}.png` })
  comprobar(errores.length === 0, `[Tramitador ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 5. Gerencia abre el mismo trámite: no se le suma (la ve en la OT) -------------
{
  const { pagina, contexto } = await entrar('gerencia.local@metalwork.test', MONITOR)
  await abrir(pagina, `${BASE}/tramites/${tramite.id}`)
  comprobar((await pagina.locator('main').count()) === 1 && (await pagina.locator('[data-cotizacion-del-codigo]').count()) === 0,
    '[Gerencia] en el trámite no se le suma la cotización (la ve en la OT)')
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.log(`\n${fallas.length} fallan.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
