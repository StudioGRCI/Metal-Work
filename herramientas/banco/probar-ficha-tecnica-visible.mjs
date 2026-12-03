/**
 * Recorre con clic real quién ve la ficha técnica de la unidad (migración
 * 20261203300000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Diseño adjunta la ficha desde el código interno, como siempre: a una
 *      unidad las medidas generales y las vistas, y a otra las medidas solas.
 *      Si ya están de una corrida anterior, no las repite.
 *   2. El Tramitador abre el trámite de la primera unidad y ve la tarjeta
 *      «Ficha técnica de la unidad» con las dos partes; abre un archivo; no
 *      tiene cómo adjuntar ni quitar; la OT sigue sin abrirla. El trámite de la
 *      empresa no lleva esa tarjeta.
 *   3. Los supervisores de Acabados y de Producción ven en «Planos y etapas»,
 *      con cada código, la ficha de su unidad: completa en una, y en la otra
 *      las medidas y «Diseño todavía no las adjunta» en las vistas. Abren el
 *      archivo.
 *   3b. La Gerencia de Producción abre un código en «Seguimiento por código»,
 *      toca la sección «Ficha técnica» y ve la ficha de su unidad; abre el
 *      archivo; la OT sigue sin abrirla.
 *   4. El supervisor de Maestranza, que desde el 2026-12-02 consulta la OT como
 *      los otros dos, ve la ficha con el código y abre el archivo; tampoco
 *      tiene cómo adjuntar ni quitar.
 *   5. Almacén, que sigue los códigos como la Gerencia de Producción, no tiene
 *      la sección «Ficha técnica», y no entra al enlace del archivo.
 *   6. En el teléfono (390) las dos pantallas entran sin desbordarse.
 *   7. Nadie de los que consultan cambió nada: las filas son las de Diseño.
 *
 * Necesita en la base del banco las cuentas `*.local@metalwork.test` de Diseño,
 * Tramitador, los tres supervisores, la Gerencia de Producción y Almacén, un trámite de una unidad con su OT
 * y otro código con etapas de Acabados y de Producción (los datos de demostración).
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTA = (puesto) => `${puesto}.local@metalwork.test`
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const archivo = (nombre) => {
  const ruta = join(CAPTURAS, nombre)
  writeFileSync(ruta, PNG)
  return ruta
}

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

// La unidad con trámite y OT (completa) y otro código con etapas abiertas de Acabados y de Producción (a medias).
const [tramite] = await consulta(
  `select t.id, t.numero, t.unidad_id, u.codigo_interno as codigo
     from public.tramites t
     join public.unidades u on u.id = t.unidad_id
    where t.ambito = 'UNIDAD' and t.estado <> 'ANULADO' and u.codigo_interno is not null
      and exists (select 1 from public.ordenes_trabajo o where o.id = t.orden_id and o.unidad_id = u.id and o.estado <> 'ANULADA')
    order by t.numero limit 1`,
)
const [deEmpresa] = await consulta(`select id, numero from public.tramites where ambito = 'EMPRESA' order by numero limit 1`)
const [aMedias] = await consulta(
  `select e.codigo_interno as codigo
     from public.codigo_etapas e
     join public.areas a on a.id = e.area_id
    where e.fin_real is null and e.codigo_interno <> $1
      and exists (select 1 from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id and o.estado <> 'ANULADA'
                   where public.normalizar_codigo_interno(u.codigo_interno) = e.codigo_interno)
    group by e.codigo_interno
   having count(distinct a.codigo) filter (where a.codigo in ('ACB', 'PRD')) = 2
    order by e.codigo_interno limit 1`,
  [tramite?.codigo ?? ''],
)
if (!tramite || !deEmpresa || !aMedias) {
  console.error('Faltan datos de demostración: un trámite de una unidad con OT, uno de la empresa y un código con etapas abiertas de Acabados y de Producción.')
  process.exit(1)
}
const COMPLETA = tramite.codigo
const A_MEDIAS = aMedias.codigo
console.log(`Unidad con la ficha completa: ${COMPLETA} (trámite ${tramite.numero}). Con las medidas solas: ${A_MEDIAS}.`)

const fichas = (codigo) =>
  consulta(
    `select a.id, a.parte, a.nombre_archivo, a.subido_por, a.creado_en
       from public.ot_adjuntos a
       join public.ordenes_trabajo o on o.id = a.orden_id and o.estado <> 'ANULADA'
       join public.unidades u on u.id = o.unidad_id
      where a.tipo = 'FICHA_VEHICULO' and public.normalizar_codigo_interno(u.codigo_interno) = public.normalizar_codigo_interno($1)
      order by a.parte, a.creado_en`,
    [codigo],
  )
const huella = async () => JSON.stringify([await fichas(COMPLETA), await fichas(A_MEDIAS)])

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(puesto, ancho = 1440, alto = 900) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
  const pagina = await contexto.newPage()
  pagina.on('pageerror', (e) => fallas.push(`error en la página (${puesto}): ${e.message}`))
  await pagina.goto(`${BASE}/ingresar`)
  await pagina.fill('input[type=email]', CUENTA(puesto))
  await pagina.fill('input[type=password]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }), pagina.keyboard.press('Enter')])
  return { contexto, pagina }
}
const sinDesborde = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
// La pantalla entera de una vez: la ventana se estira al alto de la página, para
// que la barra de abajo del teléfono salga al pie y no a media captura.
const captura = async (pagina, nombre) => {
  const ventana = pagina.viewportSize()
  await pagina.evaluate(() => window.scrollTo(0, 0))
  const alto = await pagina.evaluate(() => document.documentElement.scrollHeight)
  await pagina.setViewportSize({ width: ventana.width, height: Math.max(ventana.height, alto) })
  await pagina.screenshot({ path: join(CAPTURAS, nombre) })
  await pagina.setViewportSize(ventana)
}
/** Lo que dice la ficha de una tarjeta, parte por parte. */
async function partes(seccion) {
  const filas = seccion.locator('[data-parte-de-ficha]')
  const salida = {}
  for (let i = 0; i < (await filas.count()); i++) {
    const fila = filas.nth(i)
    salida[await fila.getAttribute('data-parte-de-ficha')] = {
      archivos: await fila.locator('[data-ficha]').evaluateAll((l) => l.map((x) => x.getAttribute('data-ficha'))),
      falta: (await fila.locator('[data-falta]').count()) > 0 ? (await fila.locator('[data-falta]').innerText()).trim() : null,
    }
  }
  return salida
}
/** Abre el archivo con la sesión de quien mira: el enlace firma en el momento y redirige. */
async function abre(pagina, href) {
  const r = await pagina.request.get(new URL(href, BASE).toString())
  return { estado: r.status(), tipo: r.headers()['content-type'] ?? '', texto: r.status() === 200 ? '' : (await r.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), url: r.url() }
}

// ───────────────────────────────────────────── 1. Diseño adjunta, como siempre
console.log('\n1) Diseño adjunta la ficha desde el código')
{
  const { contexto, pagina } = await entrar('diseno')
  const adjuntar = async (codigo, porParte) => {
    const tiene = new Set((await fichas(codigo)).map((f) => f.parte))
    const faltan = Object.keys(porParte).filter((p) => !tiene.has(p))
    if (faltan.length === 0) return console.log(`     ${codigo}: ya tenía ${[...tiene].join(' y ')}`)
    await pagina.goto(`${BASE}/diseno/codigo?codigo=${encodeURIComponent(codigo)}`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Adjuntar ficha técnica' }).first().click()
    const ventana = pagina.locator('[role="dialog"]')
    for (const parte of faltan) await ventana.locator(`input[type="file"][name="${parte}"]`).setInputFiles(archivo(porParte[parte]))
    await ventana.getByRole('button', { name: 'Adjuntar', exact: true }).click()
    await ventana.waitFor({ state: 'detached', timeout: 30000 })
  }
  await adjuntar(COMPLETA, { MEDIDAS: 'medidas-generales.png', VISTAS: 'vistas-de-la-unidad.png' })
  await adjuntar(A_MEDIAS, { MEDIDAS: 'medidas-generales.png' })
  const completa = (await fichas(COMPLETA)).map((f) => f.parte)
  const aMediasPartes = (await fichas(A_MEDIAS)).map((f) => f.parte)
  comprobar(completa.includes('MEDIDAS') && completa.includes('VISTAS'), `${COMPLETA} queda con medidas y vistas (${completa.join(', ')})`)
  comprobar(aMediasPartes.includes('MEDIDAS') && !aMediasPartes.includes('VISTAS'), `${A_MEDIAS} queda con las medidas solas (${aMediasPartes.join(', ')})`)
  await contexto.close()
}
const [{ numero: ordenDelTramite }] = await consulta(`select o.numero from public.tramites t join public.ordenes_trabajo o on o.id = t.orden_id where t.id = $1`, [tramite.id])
const antes = await huella()
const unArchivo = (await fichas(COMPLETA))[0]

// ───────────────────────────────────────────── 2. El Tramitador
console.log('\n2) El Tramitador, en el trámite de la unidad')
for (const ancho of [1440, 390]) {
  const { contexto, pagina } = await entrar('tramitador', ancho, ancho < 500 ? 844 : 900)
  await pagina.goto(`${BASE}/tramites/${tramite.id}`, { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator('[data-ficha-de-la-unidad]')
  comprobar((await tarjeta.count()) === 1, `a ${ancho}: el trámite ${tramite.numero} lleva la tarjeta «Ficha técnica de la unidad»`)
  const texto = (await tarjeta.innerText()).replace(/\n+/g, ' | ')
  console.log(`     ${texto}`)
  comprobar(/Medidas generales y vistas adjuntas/.test(texto), `a ${ancho}: dice que están las medidas generales y las vistas`)
  comprobar(new RegExp(`De la OT ${ordenDelTramite}`).test(texto) && (await tarjeta.locator('[data-ficha-de-otra-ot]').count()) === 0, `a ${ancho}: y que es la de la OT del trámite (${ordenDelTramite})`)
  const p = await partes(tarjeta)
  comprobar(p.MEDIDAS?.archivos.length >= 1 && p.VISTAS?.archivos.length >= 1, `a ${ancho}: lista los archivos de cada parte (${JSON.stringify(p)})`)
  comprobar((await tarjeta.getByRole('button').filter({ hasText: /Adjuntar|Quitar/ }).count()) === 0 && (await tarjeta.locator('input[type="file"]').count()) === 0,
    `a ${ancho}: sin botón de adjuntar ni de quitar: solo se consulta`)
  comprobar(await sinDesborde(pagina), `a ${ancho}: la pantalla entra sin desbordarse`)
  await captura(pagina, `tramite-${ancho}.png`)
  if (ancho === 1440) {
    const href = await tarjeta.locator('[data-ficha] a').first().getAttribute('href')
    const r = await abre(pagina, href)
    comprobar(r.estado === 200 && /image\/png/.test(r.tipo), `abre el archivo (${href} → ${r.estado} ${r.tipo})`)
    await pagina.goto(`${BASE}/tramites/${deEmpresa.id}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-ficha-de-la-unidad]').count()) === 0, `el trámite de la empresa ${deEmpresa.numero} no lleva la tarjeta`)
    const [orden] = await consulta(`select o.id from public.ordenes_trabajo o where o.unidad_id = $1 limit 1`, [tramite.unidad_id])
    await pagina.goto(`${BASE}/ordenes/${orden.id}`, { waitUntil: 'networkidle' })
    comprobar(!new URL(pagina.url()).pathname.startsWith('/ordenes/'), `la OT sigue sin abrirla (lo lleva a ${new URL(pagina.url()).pathname})`)
  }
  await contexto.close()
}

// ───────────────────────────────────────────── 3. Acabados y Producción
for (const [puesto, nombre] of [['sup.acb', 'Acabados'], ['sup.prd', 'Producción']]) {
  console.log(`\n3) El supervisor de ${nombre}, en «Planos y etapas»`)
  for (const ancho of [1440, 390]) {
    const { contexto, pagina } = await entrar(puesto, ancho, ancho < 500 ? 844 : 900)
    await pagina.goto(`${BASE}/planos?q=${encodeURIComponent(A_MEDIAS)}`, { waitUntil: 'networkidle' })
    const tarjeta = pagina.locator(`[data-codigo="${A_MEDIAS}"]`)
    comprobar((await tarjeta.count()) === 1, `a ${ancho}: ve el código ${A_MEDIAS}`)
    const seccion = tarjeta.locator('[data-ficha-de-la-unidad]')
    comprobar((await seccion.count()) === 1, `a ${ancho}: con su «Ficha técnica de la unidad»`)
    const p = (await seccion.count()) === 1 ? await partes(seccion) : {}
    console.log(`     ${JSON.stringify(p)}`)
    comprobar(p.MEDIDAS?.archivos.length >= 1, `a ${ancho}: lista las medidas generales`)
    comprobar(p.VISTAS?.archivos.length === 0 && /Diseño todavía no las adjunta/.test(p.VISTAS?.falta ?? ''), `a ${ancho}: y dice que las vistas todavía no están`)
    comprobar((await seccion.getByRole('button').count()) === 0 && (await seccion.locator('input[type="file"]').count()) === 0, `a ${ancho}: sin botones: solo se consulta`)
    comprobar(await sinDesborde(pagina), `a ${ancho}: la pantalla entra sin desbordarse`)
    await captura(pagina, `planos-${puesto.replace('.', '-')}-${ancho}.png`)
    if (ancho === 1440) {
      const href = await seccion.locator('[data-ficha] a').first().getAttribute('href')
      const r = await abre(pagina, href)
      comprobar(r.estado === 200 && /image\/png/.test(r.tipo), `abre el archivo (${href} → ${r.estado} ${r.tipo})`)
      // La unidad con la ficha completa, esté donde esté su código para esta área.
      for (const ver of ['', 'terminados']) {
        await pagina.goto(`${BASE}/planos?${new URLSearchParams({ q: COMPLETA, ...(ver ? { ver } : {}) })}`, { waitUntil: 'networkidle' })
        if ((await pagina.locator(`[data-codigo="${COMPLETA}"]`).count()) === 1) break
      }
      const otra = pagina.locator(`[data-codigo="${COMPLETA}"] [data-ficha-de-la-unidad]`)
      const q = (await otra.count()) === 1 ? await partes(otra) : {}
      comprobar(q.MEDIDAS?.archivos.length >= 1 && q.VISTAS?.archivos.length >= 1, `en ${COMPLETA} ve las dos partes (${JSON.stringify(q)})`)
    }
    await contexto.close()
  }
}

// ───────────────────────────────────────────── 3b. La Gerencia de Producción
console.log('\n3b) La Gerencia de Producción, en «Seguimiento por código»')
const enSeguimiento = (codigo, vista) => `${BASE}/seguimiento/codigo?${new URLSearchParams({ codigo, ...(vista ? { vista } : {}) })}`
const seccionFicha = (pagina) => pagina.locator('nav[aria-label^="Secciones del código"]').getByRole('link', { name: 'Ficha técnica', exact: true })
for (const ancho of [1440, 390]) {
  const { contexto, pagina } = await entrar('gerencia.produccion', ancho, ancho < 500 ? 844 : 900)
  // Entra como llega desde la lista: a «Etapas». La sección tiene que estar a la vista para tocarla.
  await pagina.goto(enSeguimiento(COMPLETA), { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator('[data-ficha-de-la-unidad]')
  comprobar((await seccionFicha(pagina).count()) === 1 && (await tarjeta.count()) === 0, `a ${ancho}: al abrir ${COMPLETA} ve la sección «Ficha técnica» junto a Etapas, Materiales y Planos`)
  const caja = await seccionFicha(pagina).boundingBox()
  comprobar(caja !== null && caja.y + caja.height <= (pagina.viewportSize()?.height ?? 0), `a ${ancho}: la sección está en la primera pantalla, sin deslizar (a ${Math.round(caja?.y ?? -1)} px)`)
  // De costado la fila de secciones se desliza: en el teléfono la última puede asomar cortada, pero su nombre tiene que leerse.
  const aLaVista = caja === null ? 0 : (Math.min(caja.x + caja.width, ancho) - Math.max(caja.x, 0)) / caja.width
  comprobar(aLaVista >= 0.8, `a ${ancho}: y se lee sin deslizar de costado (${Math.round(aLaVista * 100)} % a la vista)`)
  await seccionFicha(pagina).click()
  await pagina.waitForURL((u) => u.searchParams.get('vista') === 'ficha', { timeout: 30000 })
  await tarjeta.waitFor({ timeout: 30000 })
  comprobar((await seccionFicha(pagina).getAttribute('aria-current')) === 'page', `a ${ancho}: al tocarla queda marcada`)
  const p = (await tarjeta.count()) === 1 ? await partes(tarjeta) : {}
  console.log(`     ${JSON.stringify(p)}`)
  comprobar(p.MEDIDAS?.archivos.length >= 1 && p.VISTAS?.archivos.length >= 1, `a ${ancho}: lista los archivos de cada parte`)
  comprobar(/Medidas generales y vistas adjuntas/.test(await tarjeta.innerText().catch(() => '')), `a ${ancho}: y dice que están las dos partes`)
  comprobar((await tarjeta.getByRole('button').filter({ hasText: /Adjuntar|Quitar/ }).count()) === 0 && (await tarjeta.locator('input[type="file"]').count()) === 0,
    `a ${ancho}: sin botón de adjuntar ni de quitar: solo se consulta`)
  comprobar(await sinDesborde(pagina), `a ${ancho}: la pantalla entra sin desbordarse`)
  await captura(pagina, `seguimiento-gerencia-produccion-${ancho}.png`)
  if (ancho === 1440) {
    const href = await tarjeta.locator('[data-ficha] a').first().getAttribute('href')
    const r = await abre(pagina, href)
    comprobar(r.estado === 200 && /image\/png/.test(r.tipo), `abre el archivo (${href} → ${r.estado} ${r.tipo})`)
    await pagina.goto(enSeguimiento(A_MEDIAS, 'ficha'), { waitUntil: 'networkidle' })
    const q = (await tarjeta.count()) === 1 ? await partes(tarjeta) : {}
    comprobar(q.MEDIDAS?.archivos.length >= 1 && q.VISTAS?.archivos.length === 0 && /Faltan las vistas/.test(await tarjeta.innerText().catch(() => '')),
      `en ${A_MEDIAS} ve las medidas y que faltan las vistas (${JSON.stringify(q)})`)
    await pagina.goto(enSeguimiento(COMPLETA, 'planos'), { waitUntil: 'networkidle' })
    comprobar((await pagina.getByRole('heading', { name: 'Planos', exact: true }).count()) >= 1 && (await tarjeta.count()) === 0, 'en «Planos» siguen los planos, y la ficha ya no va repetida ahí')
    const [orden] = await consulta(`select o.id from public.ordenes_trabajo o where o.unidad_id = $1 limit 1`, [tramite.unidad_id])
    await pagina.goto(`${BASE}/ordenes/${orden.id}`, { waitUntil: 'networkidle' })
    comprobar(!new URL(pagina.url()).pathname.startsWith('/ordenes/'), `la OT sigue sin abrirla (lo lleva a ${new URL(pagina.url()).pathname})`)
  }
  await contexto.close()
}

// ───────────────────────────────────────────── 4. Maestranza, que consulta la OT
console.log('\n4) El supervisor de Maestranza')
{
  const { contexto, pagina } = await entrar('sup.mtz')
  let vio = false
  for (const codigo of [A_MEDIAS, COMPLETA]) {
    for (const ver of ['', 'terminados']) {
      await pagina.goto(`${BASE}/planos?${new URLSearchParams({ q: codigo, ...(ver ? { ver } : {}) })}`, { waitUntil: 'networkidle' })
      const tarjeta = pagina.locator(`[data-codigo="${codigo}"]`)
      if ((await tarjeta.count()) !== 1) continue
      vio = true
      const seccion = tarjeta.locator('[data-ficha-de-la-unidad]')
      comprobar((await seccion.count()) === 1, `ve el código ${codigo} con la ficha técnica: consulta la OT, como Acabados y Producción`)
      comprobar((await seccion.getByRole('button').count()) === 0 && (await seccion.locator('input[type="file"]').count()) === 0, 'sin botones: solo se consulta')
      break
    }
  }
  comprobar(vio, 'alguno de los dos códigos está en su lista (si no, no se probó nada)')
  comprobar((await pagina.locator('[data-ficha-sin-leer]').count()) === 0, 'y no le sale ningún aviso de la ficha')
  const r = await abre(pagina, `/ficha-tecnica/${unArchivo.id}`)
  comprobar(r.estado === 200 && /image\/png/.test(r.tipo), `abre el archivo (${r.estado} ${r.tipo})`)
  await contexto.close()
}

// ───────────────────────────────────────────── 5. Almacén no
console.log('\n5) Almacén')
{
  const { contexto, pagina } = await entrar('almacen')
  await pagina.goto(enSeguimiento(COMPLETA, 'planos'), { waitUntil: 'networkidle' })
  comprobar(new URL(pagina.url()).pathname === '/seguimiento/codigo' && (await pagina.getByRole('heading', { name: 'Planos', exact: true }).count()) >= 1,
    `sigue el código ${COMPLETA} y ve sus planos`)
  comprobar((await seccionFicha(pagina).count()) === 0, 'sin la sección «Ficha técnica»')
  // Escribiendo la dirección de la sección cae en «Etapas», como con cualquier sección que no existe.
  await pagina.goto(enSeguimiento(COMPLETA, 'ficha'), { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-ficha-de-la-unidad]').count()) === 0 && (await pagina.locator('[data-ficha-sin-leer]').count()) === 0,
    'y por su dirección tampoco: ni la ficha ni ningún aviso de ella')
  const r = await abre(pagina, `/ficha-tecnica/${unArchivo.id}`)
  comprobar(/\/sin-permiso/.test(r.url) || r.estado === 404, `el enlace directo del archivo no le abre (${r.estado}, ${new URL(r.url).pathname})`)
  await contexto.close()
}

// ───────────────────────────────────────────── 7. Nadie cambió nada
comprobar((await huella()) === antes, '\nlas filas de la ficha son las mismas que dejó Diseño: quien consulta no cambió nada')

await navegador.close()
await base.end()
if (fallas.length > 0) {
  console.error(`\n${fallas.length} falla(s):\n- ${fallas.join('\n- ')}`)
  process.exit(1)
}
console.log('\nTODO OK')
