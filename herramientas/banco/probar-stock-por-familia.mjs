/**
 * «Stock en almacén» por familia y subfamilia (migración 20261210100000,
 * entrega 1 del inventario por familia), con clic real y la cuenta de cada
 * puesto (nunca ADMIN):
 *
 *   1. Almacén elige una familia: solo quedan materiales de esa familia, y
 *      aparece el grupo de sus subfamilias.
 *   2. Elige una subfamilia: cada fila dice esa subfamilia; «Sin subfamilia»
 *      deja solo las que no tienen.
 *   3. Cambiar de almacén suelta la familia y la subfamilia; cambiar de
 *      familia suelta la subfamilia.
 *   4. El buscador encuentra por el nombre de la subfamilia, también en plural:
 *      «neumáticos» ofrece «Toda la subfamilia: NEUMATICO · SISTEMA DE
 *      SUSPENSION», que lleva a esa familia y subfamilia.
 *   5. La Supervisión de Maestranza (almacen.stock) filtra igual.
 *   6. En 390 la familia es una lista desplegable y nada se sale de costado;
 *      una familia con pocas subfamilias las da en pastillas, con su rótulo.
 *
 * Deja en la base del banco saldos iniciales «PRUEBA-FAMILIA» (3 de cada
 * material sin movimientos de SISTEMA ELECTRICO —o la familia elegida— y de la
 * familia de NEUMATICO): el catálogo del Excel casi no tiene stock en el banco.
 * No se quitan: un movimiento no se borra. Solo en la base del banco.
 *
 * Cada número se compara con la base. Deja capturas en CAPTURAS.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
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
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

// La familia con más subfamilias y algún material sin subfamilia: la que más prueba.
const [familia] = await consulta(`
  select c.id, c.nombre,
         count(distinct m.subfamilia_id) as subfamilias,
         count(*) filter (where m.subfamilia_id is null) as sin_sub
    from public.materiales m join public.categorias_material c on c.id = m.categoria_id
   where m.activo
   group by c.id, c.nombre
  having count(distinct m.subfamilia_id) >= 2 and count(*) filter (where m.subfamilia_id is null) > 0
   order by count(distinct m.subfamilia_id) desc, c.nombre
   limit 1`)
if (!familia) throw new Error('El banco no tiene una familia con dos subfamilias y materiales sin subfamilia: ¿se aplicó la migración 20261210100000?')
// En el banco casi todo el catálogo de la carga del Excel no tiene movimientos
// y no sale en el stock: a los de esta familia se les pone un saldo inicial de
// prueba, una vez (solo en la base del banco).
await base.query(
  `insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock)
   select gen_random_uuid(), 'INGRESO', 3, u.id, m.id, 'SALDO_INICIAL', 'PRUEBA-FAMILIA', 0
     from public.materiales m
     cross join (select id from public.usuarios where correo = 'almacen.local@metalwork.test') u
    where m.activo
      and (m.categoria_id = $1 or m.categoria_id = (select categoria_id from public.subfamilias_material where nombre = 'NEUMATICO' limit 1))
      and not exists (select 1 from public.v_existencias_materiales v where v.material_id = m.id)`,
  [familia.id],
)
const [neumatico] = await consulta(
  `select s.id, s.categoria_id, c.nombre as familia, count(m.id)::int as materiales
     from public.subfamilias_material s join public.categorias_material c on c.id = s.categoria_id
     left join ${'public.materiales m join public.v_existencias_materiales v on v.material_id = m.id'} on m.subfamilia_id = s.id
    where s.nombre = 'NEUMATICO' group by s.id, s.categoria_id, c.nombre`,
)
const enStock = `public.materiales m join public.v_existencias_materiales v on v.material_id = m.id`
const [subfamilia] = await consulta(
  `select s.id, s.nombre, count(*)::int as materiales
     from public.subfamilias_material s join ${enStock} on m.subfamilia_id = s.id
    where s.categoria_id = $1 group by s.id, s.nombre order by count(*) desc, s.nombre limit 1`,
  [familia.id],
)
const [{ sin_sub }] = await consulta(`select count(*)::int as sin_sub from ${enStock} where m.categoria_id = $1 and m.subfamilia_id is null`, [familia.id])
familia.sin_sub = sin_sub
const codigosDeLaFamilia = new Set((await consulta(`select m.codigo from ${enStock} where m.categoria_id = $1`, [familia.id])).map((r) => r.codigo))
console.log(`familia ${familia.nombre} (${familia.subfamilias} subfamilias), subfamilia ${subfamilia.nombre}`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

const filas = (pagina) =>
  pagina.locator('tr[data-material]').evaluateAll((trs) => trs.map((t) => ({ codigo: t.dataset.material, sub: t.dataset.subfamilia })))
const grupo = (pagina, etiqueta) => pagina.locator(`[role="group"][aria-label="${etiqueta}"]`)
const parametros = (pagina) => new URL(pagina.url()).searchParams
async function tocar(pagina, etiqueta, empiezaCon) {
  const antes = pagina.url()
  await grupo(pagina, etiqueta).getByRole('link').filter({ hasText: new RegExp(`^${empiezaCon.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(`) }).first().click()
  await pagina.waitForURL((u) => u.toString() !== antes, { timeout: 15000 })
  await pagina.waitForLoadState('networkidle')
}

// 1 a 4: Almacén en el monitor.
{
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test')
  await pagina.goto(`${BASE}/almacen/stock`, { waitUntil: 'networkidle' })
  comprobar(await grupo(pagina, 'Qué familia mostrar').isVisible(), 'Almacén ve el grupo de familias')
  const rotulos = await pagina.locator('main p').allInnerTexts()
  comprobar(rotulos.includes('Almacén') && rotulos.includes('Familia'), 'en el monitor cada grupo lleva su rótulo')
  comprobar(!(await grupo(pagina, 'Qué subfamilia mostrar').count()), 'sin familia elegida no hay grupo de subfamilias')
  const todas = await filas(pagina)

  await tocar(pagina, 'Qué familia mostrar', familia.nombre)
  const deFamilia = await filas(pagina)
  comprobar(parametros(pagina).get('familia') === familia.id, 'la familia va en la dirección')
  comprobar(deFamilia.length > 0 && deFamilia.every((f) => codigosDeLaFamilia.has(f.codigo)), `quedan solo materiales de ${familia.nombre} (${deFamilia.length} de ${todas.length})`)
  comprobar(deFamilia.length === todas.filter((f) => codigosDeLaFamilia.has(f.codigo)).length, 'no se pierde ninguno de la familia')
  comprobar(await grupo(pagina, 'Qué subfamilia mostrar').isVisible(), 'aparece el grupo de subfamilias')
  await pagina.screenshot({ path: join(CAPTURAS, 'stock-familia-1440.png'), fullPage: false })

  await tocar(pagina, 'Qué subfamilia mostrar', subfamilia.nombre)
  const deSub = await filas(pagina)
  comprobar(deSub.length === subfamilia.materiales, `la subfamilia ${subfamilia.nombre} deja ${deSub.length} filas, como la base (${subfamilia.materiales})`)
  comprobar(deSub.every((f) => f.sub === subfamilia.nombre), 'cada fila dice su subfamilia')
  const linea = await pagina.locator('tr[data-material]').first().locator('td').first().innerText()
  comprobar(linea.includes(`› ${subfamilia.nombre}`), 'la fila dice «familia › subfamilia»')
  await pagina.screenshot({ path: join(CAPTURAS, 'stock-subfamilia-1440.png'), fullPage: false })

  await tocar(pagina, 'Qué subfamilia mostrar', 'Sin subfamilia')
  const sinSub = await filas(pagina)
  comprobar(sinSub.length === Number(familia.sin_sub) && sinSub.every((f) => f.sub === ''), `«Sin subfamilia» deja ${sinSub.length} (base: ${familia.sin_sub})`)

  await tocar(pagina, 'Qué familia mostrar', 'Todas las familias')
  comprobar(!parametros(pagina).has('familia') && !parametros(pagina).has('sub'), 'cambiar de familia suelta la subfamilia')

  await tocar(pagina, 'Qué familia mostrar', familia.nombre)
  await tocar(pagina, 'Qué subfamilia mostrar', subfamilia.nombre)
  const [primerAlmacen] = await pagina.locator('[role="group"][aria-label="Qué almacén mostrar"] a').evaluateAll((as) =>
    as.filter((a) => !a.textContent.startsWith('Todos')).map((a) => a.textContent),
  )
  await tocar(pagina, 'Qué almacén mostrar', primerAlmacen.replace(/ \(.*$/, ''))
  comprobar(parametros(pagina).has('almacen') && !parametros(pagina).has('familia') && !parametros(pagina).has('sub'), 'cambiar de almacén suelta la familia y la subfamilia')

  await pagina.goto(`${BASE}/almacen/stock?q=${encodeURIComponent(subfamilia.nombre)}`, { waitUntil: 'networkidle' })
  const buscadas = await filas(pagina)
  comprobar(buscadas.filter((f) => f.sub === subfamilia.nombre).length === subfamilia.materiales, `buscar «${subfamilia.nombre}» trae todos los de esa subfamilia`)

  if (neumatico) {
    await pagina.goto(`${BASE}/almacen/stock?q=${encodeURIComponent('neumáticos')}`, { waitUntil: 'networkidle' })
    const atajo = pagina.locator('[data-atajos-subfamilia] a', { hasText: `NEUMATICO (${neumatico.materiales}) · ${neumatico.familia}` })
    comprobar((await atajo.count()) === 1, '«neumáticos» ofrece toda la subfamilia NEUMATICO con su familia')
    comprobar((await filas(pagina)).filter((f) => f.sub === 'NEUMATICO').length === neumatico.materiales, `«neumáticos», en plural, trae los ${neumatico.materiales} de NEUMATICO`)
    await Promise.all([pagina.waitForURL((u) => u.searchParams.get('sub') === neumatico.id, { timeout: 15000 }), atajo.click()])
    await pagina.waitForLoadState('networkidle')
    const deNeumatico = await filas(pagina)
    comprobar(
      parametros(pagina).get('familia') === neumatico.categoria_id && !parametros(pagina).has('q') &&
        deNeumatico.length === neumatico.materiales && deNeumatico.every((f) => f.sub === 'NEUMATICO'),
      `el atajo deja la familia y la subfamilia elegidas (${deNeumatico.length} filas)`,
    )
  } else comprobar(false, 'el banco tiene la subfamilia NEUMATICO')

  // El singular vale al empezar la palabra: «aros» no trae los FARO.
  await pagina.goto(`${BASE}/almacen/stock?q=aros`, { waitUntil: 'networkidle' })
  const deAros = await filas(pagina)
  // Los faros que traen la palabra ARO («STOP ARO PLAS», «C/ARO») sí salen; los demás, no.
  const [{ con_aro }] = await consulta(
    `select count(*)::int as con_aro from ${enStock} join public.subfamilias_material s on s.id = m.subfamilia_id
      where s.nombre = 'FARO' and m.descripcion ~* '(^|[^a-z0-9])aro'`,
  )
  const farosConAros = deAros.filter((f) => f.sub === 'FARO').length
  comprobar(farosConAros === con_aro, `«aros» trae solo los ${con_aro} faros que dicen ARO, no los ${subfamilia.nombre === 'FARO' ? subfamilia.materiales : 'demás'} (${farosConAros})`)
  comprobar((await pagina.locator('[data-atajos-subfamilia] a', { hasText: 'FARO' }).count()) === 0, '«aros» no ofrece la subfamilia FARO')

  await pagina.goto(`${BASE}/almacen/stock?familia=${familia.id}&q=zzzz-nada`, { waitUntil: 'networkidle' })
  const vacio = await pagina.locator('main').innerText()
  comprobar(vacio.includes(`Nada con «zzzz-nada» en ${familia.nombre}`), 'sin resultados dice en qué familia buscó')
  comprobar((await pagina.getByRole('link', { name: 'Buscar en todas las familias' }).getAttribute('href')) === '/almacen/stock?q=zzzz-nada', 'y ofrece buscar en todas las familias')
  comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// 5: la Supervisión de Maestranza, que ve el stock con almacen.stock.
{
  const { pagina, contexto, errores } = await entrar('sup.mtz.local@metalwork.test')
  await pagina.goto(`${BASE}/almacen/stock?familia=${familia.id}&sub=${subfamilia.id}`, { waitUntil: 'networkidle' })
  const deSub = await filas(pagina)
  comprobar(deSub.length === subfamilia.materiales && deSub.every((f) => f.sub === subfamilia.nombre), `Supervisión filtra igual (${deSub.length} filas)`)
  comprobar(errores.length === 0, 'Supervisión, sin errores de consola')
  await contexto.close()
}

// 6: en el teléfono.
{
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test', CELULAR)
  await pagina.goto(`${BASE}/almacen/stock?familia=${familia.id}`, { waitUntil: 'networkidle' })
  const desborde = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(desborde <= 0, `en 390 nada se sale de costado (${desborde} px)`)
  comprobar(!(await grupo(pagina, 'Qué familia mostrar').isVisible()), 'en 390 las familias van en una lista desplegable')
  await pagina.screenshot({ path: join(CAPTURAS, 'stock-familia-390.png'), fullPage: false })
  await pagina.goto(`${BASE}/almacen/stock?familia=${familia.id}&sub=${subfamilia.id}`, { waitUntil: 'networkidle' })
  await pagina.screenshot({ path: join(CAPTURAS, 'stock-subfamilia-390.png'), fullPage: false })
  if (neumatico) {
    await pagina.goto(`${BASE}/almacen/stock?familia=${neumatico.categoria_id}`, { waitUntil: 'networkidle' })
    const pastillas = await grupo(pagina, 'Qué subfamilia mostrar').getByRole('link').count()
    if (pastillas > 0 && pastillas < 5) {
      comprobar(await pagina.locator('main p', { hasText: /^Subfamilia$/ }).isVisible(), `en 390 las ${pastillas} pastillas de subfamilia llevan su rótulo`)
    }
    const desborde2 = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    comprobar(desborde2 <= 0, `en 390, ${neumatico.familia} no se sale de costado (${desborde2} px)`)
    await pagina.screenshot({ path: join(CAPTURAS, 'stock-neumaticos-390.png'), fullPage: false })
  }
  // Los atajos con nombres largos parten renglón en vez de correr la página.
  await pagina.goto(`${BASE}/almacen/stock?q=protecciones`, { waitUntil: 'networkidle' })
  const atajos390 = await pagina.locator('[data-atajos-subfamilia] a').count()
  const desborde3 = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(desborde3 <= 0, `en 390, ${atajos390} atajos de «protecciones» no se salen de costado (${desborde3} px)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'stock-atajos-390.png'), fullPage: false })
  // El nombre entero pone su subfamilia primero, aunque otras compartan una palabra.
  const [larga] = await consulta(
    `select s.nombre from public.subfamilias_material s
      where s.nombre like '% %' and exists (select 1 from ${enStock} where m.subfamilia_id = s.id)
        and (select count(*) from public.subfamilias_material o where o.nombre like split_part(s.nombre, ' ', 1) || ' %') > 4
      order by s.nombre desc limit 1`,
  )
  if (larga) {
    await pagina.goto(`${BASE}/almacen/stock?q=${encodeURIComponent(larga.nombre.toLowerCase())}`, { waitUntil: 'networkidle' })
    const primero = await pagina.locator('[data-atajos-subfamilia] a').first().innerText()
    comprobar(primero.startsWith(`${larga.nombre} (`), `buscar «${larga.nombre.toLowerCase()}» ofrece primero esa subfamilia`)
    const vistos = await pagina.locator('[data-atajos-subfamilia] a:visible').count()
    comprobar(vistos <= 2, `en 390 se ven a lo más dos atajos (${vistos})`)
  }
  comprobar(errores.length === 0, 'en 390, sin errores de consola')
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.error(`\n${fallas.length} falla(s).`)
  process.exit(1)
}
console.log('\nTodo bien.')
