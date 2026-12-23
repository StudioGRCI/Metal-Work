/**
 * Los avisos llevan a lo suyo y se cierran con el trabajo (migraciones
 * 20270115500000 y 20270115510000), con la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Un requerimiento de principio a fin: a Almacén se le va «Requerimiento
 *      por revisar» cuando revisa; a Logística, «Requerimiento por comprar»
 *      cuando todo lo que falta va en una OC, no antes; a Gerencia, «Compra por
 *      aprobar» cuando la decide, también al que no la decidió.
 *   2. Gerencia abre «Compra por aprobar» desde la campana, en 390 y 1440: cae
 *      en esa compra, marcada, con el cursor y entera a la vista. Aprueba, y la
 *      marca sigue en su tarjeta, no salta a la fila de «Anular» de esa OC, ni
 *      sale «ya no espera tu aprobación» de lo que acaba de decidir. El aviso de
 *      esa compra, abierto otra vez desde la campana sin salir de la pantalla,
 *      cae en esa tarjeta, que dice «Aprobada»; entrando de nuevo, en
 *      «Decididas», no en «Anular»; y si la compra sigue por aprobar, vuelve a
 *      bajar hasta ella.
 *   3. Una clase de aviso de cada una que tiene el banco, abierta por la cuenta
 *      que la recibió, en 390: la fila marcada y a la vista, o la pantalla dice
 *      que ya no está; sin errores y sin salirse de costado. `SOLO_CIRCUITO=1`
 *      se salta esta parte, que tarda unos dos minutos.
 *
 * Deja capturas en CAPTURAS. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), BANCO_BASE (mw_demo), BANCO_CHROMIUM, CAPTURAS.
 */
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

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
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const correoDe = (puesto) => `${puesto}.local@metalwork.test`

/** Escribe con la sesión de esa cuenta y el rol authenticated, y lo deja guardado. */
async function como(puesto, sql, valores = []) {
  const cuenta = await uno('select id from public.usuarios where correo = $1', [correoDe(puesto)])
  if (!cuenta) throw new Error(`El banco no tiene la cuenta ${correoDe(puesto)}: corre preparar.sh.`)
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [cuenta.id],
    )
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

/** Cómo está el aviso de esa cuenta sobre ese documento. */
async function aviso(puesto, documento, titulo) {
  const [f] = await consulta(
    `select count(*)::int as n, bool_and(n.leida_en is not null) as leido, (array_agg(n.id order by n.creado_en desc))[1] as id
       from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
      where u.correo = $1 and n.origen_id = $2 and n.titulo like $3 || '%'`,
    [correoDe(puesto), documento, titulo],
  )
  return { como: f.n === 0 ? 'no llegó' : f.leido ? 'leído' : 'sin leer', id: f.id }
}
async function tieneQueEstar(puesto, documento, titulo, cual, cuando) {
  const { como: esta } = await aviso(puesto, documento, titulo)
  comprobar(esta === cual, `${cuando}: «${titulo}» de ${puesto} está ${cual}${esta === cual ? '' : ` (está ${esta})`}`)
}

const nav = await chromium.launch({ executablePath: NAVEGADOR })
async function entrar(puesto, ancho) {
  const contexto = await nav.newContext({
    viewport: { width: ancho, height: ancho === 390 ? 844 : 900 },
    ...(ancho === 390 ? { isMobile: true, hasTouch: true } : {}),
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 200)))
  await pagina.goto(`${BASE}/ingresar`)
  await conReact(pagina)
  await pagina.fill('input[type="email"]', correoDe(puesto))
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }),
    pagina.click('button[type="submit"]'),
  ])
  return { contexto, pagina, errores }
}

/** Dónde quedó la marca: qué fila, si es la que tiene el cursor y si se ve entera. */
const marcaDe = (pagina) =>
  pagina.evaluate(() => {
    const fila = document.querySelector('[data-del-aviso]')
    const falta = document.querySelector('[data-aviso-sin-su-fila]')
    const caja = fila?.getBoundingClientRect()
    return {
      marcadas: document.querySelectorAll('[data-del-aviso]').length,
      documento: fila?.getAttribute('data-fila-de') ?? fila?.id ?? null,
      rol: fila?.getAttribute('role') ?? fila?.tagName.toLowerCase() ?? null,
      nombre: (fila?.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.innerText ?? '').join(' ').replace(/\s+/g, ' ').trim(),
      anular: Boolean(fila?.hasAttribute('data-anulable')),
      conElCursor: Boolean(fila && fila === document.activeElement),
      // Entera, o llevada arriba si no cabe o si la página ya no baja más.
      aLaVista: Boolean(caja && caja.top >= 0 && (caja.bottom <= innerHeight || caja.top < innerHeight / 2 || scrollY + innerHeight >= document.documentElement.scrollHeight - 2)),
      // Planos busca el código del aviso: sin nada en la lista, la lista vacía dice dónde está.
      dice: falta?.textContent ?? /\S+ está en «[^»]+»/.exec(document.querySelector('main')?.innerText ?? '')?.[0] ?? null,
      desborda: document.documentElement.scrollWidth > innerWidth + 1,
    }
  })

// ---------------------------------------------------------------- 1. El requerimiento de principio a fin
const SUFIJO = String(Date.now()).slice(-6)
const proveedor = randomUUID()
let ruc
while (!ruc) {
  const prefijo = `20${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
  ruc = await uno(
    `select n from (select $1 || d as n from generate_series(0, 9) d) x
      where public.ruc_es_valido(n) and not exists (select 1 from proveedores p where p.numero_documento = n) limit 1`,
    [prefijo],
  )
}
await consulta(`insert into proveedores (id, numero_documento, razon_social, direccion, telefono) values ($1, $2, $3, 'Av. Argentina 596, Lima', '999 596 596')`, [
  proveedor,
  ruc.n,
  `PROVEEDOR AVISOS ${SUFIJO}`,
])
const { id: area } = await uno(`select id from areas where codigo = 'MTZ'`)
const { id: und } = await uno(`select id from unidades_medida where codigo = 'UND'`)
const { id: cat } = await uno(`select id from categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)
const material = randomUUID()
await consulta(`insert into materiales (id, codigo, descripcion, categoria_id, unidad_medida_id) values ($1, $2, $3, $4, $5)`, [
  material,
  `AVISOS-${SUFIJO}`,
  `Plancha LAF 3 mm 4x8 (avisos ${SUFIJO})`,
  cat,
  und,
])
const { codigo } = await uno(
  `select e.codigo_interno as codigo from codigo_etapas e where e.quitada_en is null
    and exists (select 1 from unidades u join ordenes_trabajo o on o.unidad_id = u.id
                 where normalizar_codigo_interno(u.codigo_interno) = e.codigo_interno and o.estado::text in ('PROGRAMADA', 'EN_PROCESO', 'APROBADA'))
    order by 1 limit 1`,
)
const rq = randomUUID()
await como(
  'requerimientos',
  `select public.emitir_requerimiento($1, $2, $3, $4, null,
     (select jsonb_agg(jsonb_build_object('descripcion', 'Insumo ' || n, 'cantidad', 3, 'unidad_medida_id', $5::text, 'categoria_id', $6::text))
        from generate_series(1, 2) n))`,
  [rq, area, codigo, `Prueba de los avisos ${SUFIJO}`, und, cat],
)
await tieneQueEstar('almacen', rq, 'Requerimiento por revisar', 'sin leer', 'emitido el RQ')
await como('almacen', `select public.rq_marcar_sin_stock($1, 'No hay nada de esto')`, [rq])
await tieneQueEstar('almacen', rq, 'Requerimiento por revisar', 'leído', 'Almacén lo revisó')
await tieneQueEstar('logistica', rq, 'Requerimiento por comprar', 'sin leer', 'Almacén lo revisó')

const oc = [randomUUID(), randomUUID()]
const comprar = (n) =>
  como(
    'logistica',
    `select public.emitir_compra_de_requerimientos($1,
       (select jsonb_build_array(jsonb_build_object('material_id', $5::text, 'cantidad', 3, 'precio', 120.50, 'insumos', jsonb_build_array(l.id)))
          from requerimiento_lineas l where l.requerimiento_id = $2 and l.item = $3),
       $4, null, null, 'CONTADO', 0, 'PEN', false)`,
    [oc[n], rq, n + 1, proveedor, material],
  )
await comprar(0)
await tieneQueEstar('logistica', rq, 'Requerimiento por comprar', 'sin leer', 'con una parte en su OC')
await comprar(1)
await tieneQueEstar('logistica', rq, 'Requerimiento por comprar', 'leído', 'con todo en su OC')
await tieneQueEstar('gerencia', oc[0], 'Compra por aprobar', 'sin leer', 'emitida la OC')

// ---------------------------------------------------------------- 2. Gerencia la abre y la aprueba
for (const [n, ancho] of [[0, 390], [1, 1440]]) {
  const { contexto, pagina, errores } = await entrar('gerencia', ancho)
  const { id } = await aviso('gerencia', oc[n], 'Compra por aprobar')
  await conReact(pagina)
  const numero = (await uno('select numero from ordenes_compra_materiales where id = $1', [oc[n]])).numero
  // Desde la campana, como la persona: la ida va sin recargar.
  const desdeLaCampana = async () => {
    await pagina.locator('button[aria-label^="Avisos"]').first().click()
    await pagina.locator('#panel-avisos li', { hasText: `Compra por aprobar: ${numero}` }).locator('button').first().click()
    await pagina.waitForURL((u) => u.pathname === '/compras/aprobacion')
    // La segunda vez la fila ya está marcada: se espera a que reciba el cursor, no un rato fijo.
    await pagina.waitForFunction(() => document.activeElement?.hasAttribute('data-del-aviso'), null, { timeout: 15000 }).catch(() => {})
    await pagina.waitForTimeout(600)
    return marcaDe(pagina)
  }
  const llega = await desdeLaCampana()
  comprobar(
    llega.marcadas === 1 && llega.documento?.includes(oc[n]) && !llega.anular && llega.conElCursor && llega.aLaVista,
    `[Gerencia ${ancho}] el aviso cae en su compra, marcada, con el cursor y a la vista ${JSON.stringify(llega)}`,
  )
  comprobar(llega.nombre.includes(numero), `[Gerencia ${ancho}] el lector de pantalla dice en cuál cayó: «${llega.nombre}» (${llega.rol})`)
  await pagina.screenshot({ path: `${CAPTURAS}/aviso-gerencia-llega-${ancho}.png` })
  await pagina.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); document.activeElement?.blur() })
  const otraVez = await desdeLaCampana()
  comprobar(otraVez.documento?.includes(oc[n]) && otraVez.conElCursor && otraVez.aLaVista, `[Gerencia ${ancho}] con la vista en otra parte, el mismo aviso vuelve a llevarla ${JSON.stringify(otraVez)}`)

  await pagina.locator('[data-del-aviso]').getByRole('button', { name: 'Aprobar', exact: true }).click()
  const ventana = pagina.locator('dialog[open], [role="dialog"]')
  if (await ventana.count()) await ventana.getByRole('button', { name: /^Aprobar/ }).last().click()
  for (let i = 0; i < 60; i++) {
    const { aprobacion } = await uno('select aprobacion from ordenes_compra_materiales where id = $1', [oc[n]])
    if (aprobacion === 'APROBADA') break
    await pagina.waitForTimeout(250)
  }
  await pagina.locator(`[data-anulable="${numero}"]`).waitFor({ state: 'attached', timeout: 15000 })
  await pagina.waitForTimeout(1200)
  const despues = await marcaDe(pagina)
  comprobar(
    !despues.anular && despues.marcadas === 1 && despues.documento?.includes(oc[n]) && /Aprobada/.test(despues.nombre),
    `[Gerencia ${ancho}] aprobada, la marca sigue en su tarjeta y no salta a otra fila ${JSON.stringify(despues)}`,
  )
  comprobar(despues.dice === null, `[Gerencia ${ancho}] ni dice «ya no está» de lo que acaba de decidir: «${despues.dice ?? ''}»`)
  await pagina.screenshot({ path: `${CAPTURAS}/aviso-gerencia-aprobo-${ancho}.png` })

  const reabierto = await desdeLaCampana()
  comprobar(
    !reabierto.anular && reabierto.documento?.includes(oc[n]) && reabierto.conElCursor && reabierto.aLaVista,
    `[Gerencia ${ancho}] ya aprobada y sin salir de la pantalla, el mismo aviso cae en su tarjeta, no en «Anular» ${JSON.stringify(reabierto)}`,
  )
  comprobar(/Aprobada/.test(reabierto.nombre), `[Gerencia ${ancho}] y el lector de pantalla dice qué se decidió: «${reabierto.nombre}»`)

  await pagina.goto(`${BASE}/avisos/abrir/${id}`, { waitUntil: 'load' })
  await pagina.locator('[data-del-aviso]').waitFor({ timeout: 15000 })
  const vuelve = await marcaDe(pagina)
  comprobar(!vuelve.anular && vuelve.documento?.includes(oc[n]), `[Gerencia ${ancho}] abierto después, cae en «Decididas» y no en «Anular» ${JSON.stringify(vuelve)}`)
  comprobar(errores.length === 0, `[Gerencia ${ancho}] sin errores en la pantalla: ${errores.join(' · ') || 'ninguno'}`)
  await contexto.close()
}
for (const o of oc)
  for (const quien of ['gerencia', 'gerencia.produccion'])
    if ((await aviso(quien, o, 'Compra por aprobar')).como !== 'no llegó') await tieneQueEstar(quien, o, 'Compra por aprobar', 'leído', 'aprobada la OC')

// ---------------------------------------------------------------- 3. Una de cada clase
if (process.env.SOLO_CIRCUITO !== '1') {
  const clases = await consulta(`
    select distinct on (u.correo, n.origen_tabla, n.forma, n.clase) n.id, u.correo, n.titulo, n.ruta
      from (select *, regexp_replace(ruta, '[0-9a-f]{8}-[0-9a-f-]{27}', '<id>', 'g') as forma,
                   left(regexp_replace(titulo, '\\d+', '#', 'g'), 28) as clase from public.notificaciones) n
      join public.usuarios u on u.id = n.usuario_id
     where u.correo like '%.local@metalwork.test' and u.activo and n.ruta is not null
     order by u.correo, n.origen_tabla, n.forma, n.clase, n.creado_en desc`)
  const cuenta = { fila: 0, dice: 0, propia: 0 }
  const cola = [...Map.groupBy(clases, (c) => c.correo)]
  const recorrer = async ([correo, avisos]) => {
    const { contexto, pagina, errores } = await entrar(correo.replace('.local@metalwork.test', ''), 390)
    for (const a of avisos) {
      errores.length = 0
      const respuesta = await pagina.goto(`${BASE}/avisos/abrir/${a.id}`, { waitUntil: 'load' })
      // La página del documento mismo (su ficha, su semana, su código, ese RQ solo) no tiene fila que marcar.
      const { pathname, search, hash } = new URL(pagina.url())
      const uuid = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
      const esSuPagina = uuid.test(pathname) || /[?&](semana|codigo|rq)=/.test(search)
      const nombraDocumento = uuid.test(hash) && !esSuPagina
      if (nombraDocumento) await pagina.locator('[data-del-aviso], [data-aviso-sin-su-fila]').first().waitFor({ timeout: 8000 }).catch(() => {})
      await pagina.waitForTimeout(250)
      const m = await marcaDe(pagina)
      if (m.marcadas) cuenta.fila++
      else if (m.dice) cuenta.dice++
      else cuenta.propia++
      const problemas = [
        respuesta?.status() !== 200 && `contestó ${respuesta?.status()}`,
        nombraDocumento && !m.marcadas && m.dice === null && 'ni marca su fila ni dice que ya no está',
        m.marcadas > 0 && !m.aLaVista && 'la fila queda fuera de la vista',
        m.desborda && 'se sale de costado',
        errores.length > 0 && errores.join(' · '),
      ].filter(Boolean)
      if (problemas.length) comprobar(false, `[${correo.split('.local')[0]}] «${a.titulo}» → ${a.ruta}: ${problemas.join('; ')}`)
    }
    await contexto.close()
  }
  await Promise.all(Array.from({ length: 4 }, async () => { while (cola.length) await recorrer(cola.shift()) }))
  comprobar(cuenta.fila > 0, `${clases.length} clases de aviso abiertas: ${cuenta.fila} en su fila, ${cuenta.dice} dicen que ya no está, ${cuenta.propia} en la página del documento o en una lista sin él`)
}

await nav.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo bien')
process.exit(fallas.length ? 1 : 0)
