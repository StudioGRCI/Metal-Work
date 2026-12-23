/**
 * Clic real sobre Códigos internos (DKS, 2026-12-23: «mejora la visualización de
 * archivos… de códigos internos»), en teléfono y en monitor, con las dos cuentas
 * que los ven —Gerencia y Administración— y nunca ADMIN:
 *
 *   1. La lista en el teléfono: cada ficha sale con el código, la unidad, el
 *      avance y el costo; «Más» abre el resto en el sitio sin salir de la lista,
 *      «Menos» lo guarda, y tocar la ficha en cualquier otra parte abre el
 *      código. Lo que Diseño tiene atrasado se ve sin abrir nada.
 *   2. La lista en el monitor: todo a la vista, sin botones.
 *   3. La pestaña Archivos: los documentos, los DXF y las fotos que la base le da
 *      a cada cuenta (se cuentan con su mismo RLS), ni uno más ni uno menos. Un
 *      plano, un DXF y una foto se abren.
 *   4. Fuera de «Avance» y «Costeo» las cifras van en una línea que se abre.
 *   5. Si un grupo no se puede leer, la pestaña lo nombra y muestra los demás; y
 *      un código sin archivos lo dice. La cotización con una corrección en
 *      revisión abre la versión aprobada y lo dice. Con dos OT van las fichas
 *      técnicas de las dos, lo de la OT anulada lo dice, el PDF del diseño que
 *      subió Trámites está, y un código que solo tiene DXF aparece.
 *   6. Diseño, Logística y Producción no entran.
 *   7. La ficha donde Diseño trabaja cada código: las pestañas arriba, con su
 *      cuenta, y pegadas al bajar; cada una deja su sección a la vista; la OT y
 *      lo que falta en dos renglones, con el salto a la ficha técnica. El
 *      colaborador no entra.
 *
 * Usa la base del banco (`preparar.sh`, `mw_demo`): el código con más DXF.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE, BANCO_CHROMIUM, CAPTURAS.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas/archivos-del-codigo'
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

/** Como quien entra, con el RLS puesto: lo que esa cuenta puede leer. */
async function comoCuenta(puesto, sql, valores = []) {
  const cuenta = await uno('select id from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`])
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [cuenta.id],
    )
    await base.query('set local role authenticated')
    return (await base.query(sql, valores)).rows
  } finally {
    await base.query('rollback')
  }
}

const { codigo: CODIGO } = await uno(
  `select d.codigo_interno codigo from codigo_dxf d
    where d.quitado_en is null and exists (select 1 from codigo_planos p where p.codigo_interno = d.codigo_interno and p.anulado_en is null)
    group by 1 order by count(*) desc limit 1`,
)
// Uno que solo tiene pedidos o compras: nada que abrir todavía.
const VACIO = await uno(
  `select c.codigo from (select codigo_interno codigo from requerimientos union select codigo_interno from ordenes_servicio) c
    where c.codigo is not null and c.codigo not in ('TODOS LOS ACTIVOS', 'OFICINA')
      and not exists (select 1 from unidades u where u.codigo_interno = c.codigo)
      and not exists (select 1 from codigo_planos p where p.codigo_interno = c.codigo)
      and not exists (select 1 from codigo_dxf d where d.codigo_interno = c.codigo)
      and not exists (select 1 from reportes_diarios r where r.codigo_interno = c.codigo)
      and not exists (select 1 from registro_vehiculos r where r.codigo_interno = c.codigo)
      and not exists (select 1 from facturas_venta f where f.codigo_interno = c.codigo)
    limit 1`,
)
comprobar(Boolean(CODIGO) && Boolean(VACIO), `el banco trae un código con planos y DXF (${CODIGO}) y uno sin archivos (${VACIO?.codigo ?? 'no hay'})`)

/** Lo que cada cuenta tendría que ver, contado con su RLS y no con el código de la pantalla. */
async function esperado(puesto) {
  const nombrados = await comoCuenta(puesto, `select tipo, id::text from public.codigo_interno_documentos($1)`, [CODIGO])
  const ids = (t) => nombrados.filter((n) => n.tipo === t).map((n) => n.id)
  const cuenta = async (sql, v) => (await comoCuenta(puesto, `select count(*)::int n from (${sql}) x`, [v]))[0].n
  return {
    planos: await cuenta(`select 1 from codigo_planos p where p.codigo_interno = $1 and p.anulado_en is null and exists (select 1 from codigo_plano_revisiones r where r.plano_id = p.id)`, CODIGO),
    // La que arma el sistema, una por OT, y las que se subieron y esa cuenta puede ver.
    ot: ids('OT').length + (await cuenta(`select 1 from ot_adjuntos where orden_id = any($1::uuid[]) and tipo in ('ORDEN', 'OC_CLIENTE', 'CRONOGRAMA')`, ids('OT'))),
    unidad: await cuenta(`select 1 from unidad_documentos where unidad_id = any($1::uuid[]) and retirado_en is null`, ids('UNIDAD')),
    tramites: await cuenta(
      `select 1 from tramite_archivos a join tramites t on t.id = a.tramite_id where t.unidad_id = any($1::uuid[]) and t.anulado_en is null and a.retirado_en is null`,
      ids('UNIDAD'),
    ),
    dxf: await cuenta(`select 1 from codigo_dxf where codigo_interno = $1 and quitado_en is null`, CODIGO),
    fotos:
      (await cuenta(`select 1 from reporte_diario_fotos f join reportes_diarios r on r.id = f.reporte_id where r.codigo_interno = $1 and r.anulado_en is null`, CODIGO)) +
      (await cuenta(`select 1 from registro_vehiculo_fotos where registro_id = any($1::uuid[])`, ids('VEHICULO'))),
  }
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const TELEFONO = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const MONITOR = { viewport: { width: 1440, height: 900 } }
async function entrar(puesto, ancho = 1440) {
  const contexto = await navegador.newContext({ ...(ancho === 390 ? TELEFONO : MONITOR), reducedMotion: 'reduce' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('pageerror', (e) => errores.push(e.message.slice(0, 300)))
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !/_next\/hmr|WebSocket|Failed to load resource/.test(m.text())) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  return { pagina, contexto, errores }
}
const ir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle', timeout: 90000 })
const enlace = (codigo, vista) => `/codigos-internos/detalle?${new URLSearchParams({ codigo, ...(vista ? { vista } : {}) })}`
const deCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const visor = (pagina) => pagina.locator('[data-visor-de-archivos]')
const cerrar = async (pagina) => {
  await pagina.keyboard.press('Escape')
  await visor(pagina).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
}

// ------------------------------------------------ 1. La lista en el teléfono
for (const puesto of ['gerencia', 'administracion']) {
  const { pagina, contexto, errores } = await entrar(puesto, 390)
  const donde = `[${puesto} 390]`
  await ir(pagina, `/codigos-internos?${new URLSearchParams({ q: CODIGO })}`)
  const ficha = pagina.locator(`article[data-codigo="${CODIGO}"]`)
  await ficha.waitFor({ timeout: 15000 }).catch(() => {})
  const partes = ficha.locator('[data-costo-parte]')
  const boton = ficha.getByRole('button', { name: `Más de ${CODIGO}` })
  const alto = async () => Math.round((await ficha.boundingBox()).height)
  comprobar((await ficha.getByRole('progressbar').isVisible()) && (await ficha.getByText('Avance', { exact: true }).isVisible()) && (await ficha.getByText('Costo hasta hoy').isVisible()),
    `${donde} la ficha sale con el avance y el costo, cada uno con su nombre`)
  comprobar((await partes.count()) > 0 && !(await partes.first().isVisible()), `${donde} en qué se fue el costo espera a «Más»`)
  const toque = await boton.boundingBox()
  comprobar(toque && toque.width >= 44 && toque.height >= 44, `${donde} «Más» mide lo de un dedo (${Math.round(toque?.width)} × ${Math.round(toque?.height)} px)`)
  const cerrada = await alto()
  await pagina.screenshot({ path: `${CAPTURAS}/390-${puesto}-lista.png` })
  await boton.tap()
  const menos = ficha.getByRole('button', { name: `Menos de ${CODIGO}` })
  comprobar(
    (await menos.getAttribute('aria-expanded').catch(() => null)) === 'true' && (await partes.first().isVisible()) && new URL(pagina.url()).pathname === '/codigos-internos',
    `${donde} «Más» abre el resto ahí mismo, sin salir de la lista (${cerrada} → ${await alto()} px)`,
  )
  comprobar((await deCostado(pagina)) <= 0, `${donde} abierta, nada se sale de costado`)
  await pagina.screenshot({ path: `${CAPTURAS}/390-${puesto}-lista-mas.png` })
  await menos.tap()
  comprobar((await alto()) === cerrada && !(await partes.first().isVisible()), `${donde} «Menos» la deja como estaba`)
  // Tocar la barra de avance, lejos del código: la ficha entera es el enlace.
  const barra = await ficha.getByRole('progressbar').boundingBox()
  await pagina.touchscreen.tap(barra.x + 20, barra.y + barra.height / 2)
  await pagina.waitForURL((u) => u.pathname === '/codigos-internos/detalle', { timeout: 15000 }).catch(() => {})
  comprobar(new URL(pagina.url()).searchParams.get('codigo') === CODIGO, `${donde} tocar la ficha en otra parte abre el código`)

  // Con etapas vencidas o planos sin recibir, la línea de Diseño no espera a «Más».
  await ir(pagina, '/codigos-internos')
  const fichas = await pagina.locator('article[data-codigo]').evaluateAll((as) =>
    as.map((a) => {
      const aLaVista = (e) => Boolean(e && e.getClientRects().length)
      const atraso = /vencida|sin recibir|vencido hace/.test(a.textContent)
      return { atraso, seVe: aLaVista(a.querySelector('[data-lo-que-debe-diseno]')) }
    }),
  )
  const atrasadas = fichas.filter((f) => f.atraso)
  comprobar(atrasadas.length > 0 && atrasadas.every((f) => f.seVe), `${donde} lo atrasado de Diseño se ve sin abrir nada (${atrasadas.length} códigos)`)
  comprobar((await deCostado(pagina)) <= 0, `${donde} la lista entera no se sale de costado`)
  comprobar(errores.length === 0, `${donde} sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. La lista en el monitor
{
  const { pagina, contexto, errores } = await entrar('gerencia')
  for (const ancho of [1440, 1024, 700]) {
    await pagina.setViewportSize({ width: ancho, height: 900 })
    await ir(pagina, '/codigos-internos')
    const r = await pagina.locator('article[data-codigo]').evaluateAll((as) => ({
      fichas: as.length,
      botones: as.filter((a) => a.querySelector('button')?.getClientRects().length).length,
      escondido: as.filter((a) => [...a.querySelectorAll('[data-costo-parte], [data-lo-que-debe-diseno]')].some((e) => !e.getClientRects().length)).length,
      afuera: as.filter((a) => a.scrollWidth > a.clientWidth).length,
    }))
    comprobar(r.fichas > 0 && r.botones === 0 && r.escondido === 0, `[gerencia ${ancho}] ${r.fichas} códigos con todo a la vista, sin botón`)
    comprobar(r.afuera === 0 && (await deCostado(pagina)) <= 0, `[gerencia ${ancho}] ninguna ficha se sale de costado`)
  }
  await pagina.setViewportSize({ width: 1440, height: 900 })
  await ir(pagina, '/codigos-internos')
  await pagina.screenshot({ path: `${CAPTURAS}/1440-lista.png` })
  // El enlace cubre la fila entera, también la insignia del plano vencido: su fecha va escrita al lado.
  const vencidos = pagina.locator('article[data-codigo] [data-compromiso]')
  const insignias = await vencidos.evaluateAll((es) =>
    es.map((e) => {
      e.scrollIntoView({ block: 'center' })
      const c = e.getBoundingClientRect()
      return { texto: e.textContent.replace(/\s+/g, ' ').trim(), abre: Boolean(document.elementFromPoint(c.x + 20, c.y + c.height / 2)?.closest('a[href*="/codigos-internos/detalle"]')) }
    }),
  )
  comprobar(insignias.length > 0 && insignias.every((i) => i.abre && /lo necesita el \d{2}\/\d{2}\/\d{4}$/.test(i.texto)),
    `[gerencia 1440] el plano vencido dice su día y tocarlo abre el código (${insignias.map((i) => i.texto).join(' | ')})`)
  await pagina.evaluate(() => window.scrollTo(0, 0))
  // Con el teclado: el enlace se llama como el código, sin leer la ficha entera.
  const nombre = await pagina.locator(`article[data-codigo="${CODIGO}"] a`).first().innerText()
  comprobar(limpio(nombre) === CODIGO, `[gerencia 1440] el enlace de la ficha se llama «${limpio(nombre)}»`)
  comprobar(errores.length === 0, `[gerencia] sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 3. La pestaña Archivos
for (const [puesto, ancho] of [
  ['gerencia', 1440],
  ['gerencia', 390],
  ['administracion', 1440],
]) {
  const { pagina, contexto, errores } = await entrar(puesto, ancho)
  const donde = `[${puesto} ${ancho}]`
  const e = await esperado(puesto)
  await ir(pagina, enlace(CODIGO))
  await pagina.getByRole('link', { name: 'Archivos', exact: true }).first().click()
  await pagina.waitForURL((u) => u.searchParams.get('vista') === 'archivos', { timeout: 30000 })
  await pagina.locator('#archivos-documentos').waitFor({ timeout: 30000 }).catch(() => {})
  const documentos = pagina.locator('#archivos-documentos a[data-documento-del-visor]')
  const deGrupo = (g) => pagina.locator('#archivos-documentos nav > div', { has: pagina.getByText(g, { exact: true }) }).locator('li').count()
  const visto = {
    planos: await deGrupo('Planos'),
    ot: await deGrupo('Orden de trabajo'),
    tramites: await deGrupo('Trámites y documentos de la unidad'),
    dxf: await pagina.locator('#archivos-dxf a[data-visor]').count(),
    fotos: await pagina.locator('#archivos-fotos [data-fotos-de] li').count(),
  }
  comprobar(
    visto.planos === e.planos && visto.ot === e.ot && visto.tramites === e.unidad + e.tramites && visto.dxf === e.dxf && visto.fotos === e.fotos,
    `${donde} lo que la base le da: ${visto.planos} planos, ${visto.ot} de la OT, ${visto.tramites} de trámites, ${visto.dxf} DXF y ${visto.fotos} fotos (base ${JSON.stringify(e)})`,
  )
  comprobar((await pagina.locator('[data-archivos-sin-leer]').count()) === 0, `${donde} y todo se pudo leer`)
  comprobar((await deCostado(pagina)) <= 0, `${donde} nada se sale de costado`)
  await pagina.screenshot({ path: `${CAPTURAS}/${ancho}-${puesto}-archivos.png`, fullPage: true })

  // Un plano: al lado en el monitor, de frente en el teléfono.
  if (ancho === 1440) {
    const hoja = await pagina.locator('[data-vista-previa] canvas').first().waitFor({ state: 'visible', timeout: 60000 }).then(() => true, () => false)
    comprobar(hoja, `${donde} el primer documento sale dibujado al lado de la lista`)
  } else {
    await documentos.first().tap()
    const hoja = await visor(pagina).locator('[data-hoja][data-estado="lista"]').first().waitFor({ timeout: 30000 }).then(() => true, () => false)
    comprobar(hoja, `${donde} tocar un plano lo abre de frente`)
    await pagina.screenshot({ path: `${CAPTURAS}/390-${puesto}-archivos-plano.png` })
    await cerrar(pagina)
  }
  const deLaOt = documentos.filter({ hasText: /^Orden de trabajo / }).first()
  if (ancho === 1440) {
    await deLaOt.click()
    await pagina.locator('[data-ampliar]').click()
  } else await deLaOt.tap()
  comprobar(await visor(pagina).locator('[data-hoja][data-estado="lista"]').first().waitFor({ timeout: 40000 }).then(() => true, () => false), `${donde} la OT que arma el sistema se abre entera`)
  await cerrar(pagina)
  // Los DXF son de Diseño, Gerencia y los que cortan: a Administración la base no le da ninguno.
  if (e.dxf > 0) {
    const pieza = pagina.locator('#archivos-dxf a[data-visor]').first()
    await pieza.scrollIntoViewIfNeeded()
    await pieza.click()
    comprobar(await visor(pagina).locator('svg[role="img"]').waitFor({ timeout: 15000 }).then(() => true, () => false), `${donde} un DXF se abre dibujado`)
    await cerrar(pagina)
  }
  if (e.fotos > 0) {
    const foto = pagina.locator('#archivos-fotos [data-fotos-de] a[target="_blank"]').first()
    await foto.scrollIntoViewIfNeeded()
    await foto.click()
    const abierta = await visor(pagina).locator('img').first().waitFor({ timeout: 15000 }).then(() => true, () => false)
    comprobar(abierta, `${donde} una foto se abre en grande`)
    await cerrar(pagina)
  }

  // ---------------------------------------------- 4. Las cifras, en una línea que se abre
  const cifras = pagina.locator('[data-como-va]')
  comprobar((await cifras.count()) === 1 && !(await cifras.locator('[data-costo]').first().isVisible()), `${donde} en Archivos las cifras van plegadas: «${limpio(await cifras.locator('summary').first().innerText())}»`)
  await cifras.locator('summary').first().click()
  comprobar(await cifras.locator('[data-costo]').first().isVisible(), `${donde} y se abren al tocarla`)
  await ir(pagina, enlace(CODIGO, 'costeo'))
  comprobar((await pagina.locator('[data-como-va]').count()) === 0 && (await pagina.locator('[data-costo]').first().isVisible()), `${donde} en Costeo van enteras`)
  comprobar(errores.length === 0, `${donde} sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 5. Un grupo que no se lee, y un código sin archivos
{
  const { pagina, contexto } = await entrar('gerencia')
  await base.query('revoke select on public.tramite_archivos from authenticated')
  try {
    await ir(pagina, enlace(CODIGO, 'archivos'))
    const aviso = limpio(await pagina.locator('[data-archivos-sin-leer]').innerText().catch(() => ''))
    comprobar(aviso.startsWith('Esta vez no se pudo leer: los trámites.'), `si los trámites no se leen, lo dice: «${aviso}»`)
    comprobar((await pagina.locator('#archivos-dxf a[data-visor]').count()) > 0 && (await pagina.locator('#archivos-documentos').count()) === 1, 'y lo demás sale igual')
  } finally {
    await base.query('grant select on public.tramite_archivos to authenticated')
  }
  await ir(pagina, enlace(VACIO.codigo, 'archivos'))
  comprobar((await pagina.getByText('Este código no tiene archivos que tu puesto pueda abrir').count()) === 1, `${VACIO.codigo}, sin nada subido, lo dice y explica qué se junta ahí`)

  // PLANTA no es una unidad: sus cifras van plegadas con el nombre de lo que son.
  await ir(pagina, enlace('PLANTA', 'archivos'))
  const planta = limpio(await pagina.locator('[data-como-va] summary').first().innerText().catch(() => ''))
  comprobar(!planta || (planta.startsWith('Costo hasta hoy') && !planta.includes('Avance')), `PLANTA no dice «la unidad» («${planta || 'sin cifras'}»)`)
  await contexto.close()
}

// ------------------------------------------------ 5b. La cotización con una corrección en revisión
// Ventas subió otra versión y Gerencia no la aprobó: Archivos abre la aprobada y lo dice, no la nueva
// rotulada «Aprobada por Gerencia» (auditoría de realización, 2026-12-23).
{
  const cot = await uno(`
    select c.id, c.numero, c.ruta_storage, c.version, public.codigo_interno_de_cotizacion(c.id) codigo
      from public.cotizaciones_pdf c join storage.objects o on o.bucket_id = 'cotizaciones-pdf' and o.name = c.ruta_storage
     where c.estado = 'APROBADA' and c.archivada_en is null and public.codigo_interno_de_cotizacion(c.id) is not null
       and exists (select 1 from public.ordenes_trabajo t where t.cotizacion_pdf_id = c.id and t.estado <> 'ANULADA')
     order by c.numero limit 1`)
  const NUEVA = `cot/${cot.id}/correccion-de-la-sonda.pdf`
  const sinDisparadores = async (sql, valores) => {
    await base.query('begin')
    await base.query('set local session_replication_role = replica')
    await base.query(sql, valores)
    await base.query('commit')
  }
  for (const puesto of ['gerencia', 'administracion']) {
    const { pagina, contexto } = await entrar(puesto)
    const deLaCotizacion = async () => {
      await ir(pagina, enlace(cot.codigo, 'archivos'))
      const doc = pagina.locator('#archivos-documentos a[data-documento-del-visor]').filter({ hasText: `Cotización ${cot.numero}` })
      return { texto: limpio(await doc.innerText().catch(() => '')), href: decodeURIComponent((await doc.getAttribute('href').catch(() => '')) ?? '') }
    }
    const antes = await deLaCotizacion()
    comprobar(antes.texto.includes('Aprobada por Gerencia') && antes.href.includes(cot.ruta_storage), `[${puesto}] la cotización ${cot.numero} abre la versión aprobada («${antes.texto}»)`)
    try {
      await sinDisparadores(
        `insert into public.cotizaciones_pdf_versiones (cotizacion_id, version, nombre_archivo, ruta_storage, mime_type, subido_en, observacion, estado_al_archivar)
         select id, 900, nombre_archivo, ruta_storage, mime_type, now(), 'Sonda', 'APROBADA' from public.cotizaciones_pdf where id = $1`, [cot.id])
      await sinDisparadores(`update public.cotizaciones_pdf set estado = 'POR_REVISAR', ruta_storage = $2 where id = $1`, [cot.id, NUEVA])
      const con = await deLaCotizacion()
      comprobar(con.texto.includes('Versión aprobada: hay una corrección sin aprobar') && con.href.includes(cot.ruta_storage) && !con.href.includes(NUEVA),
        `[${puesto}] con una corrección sin aprobar sigue abriendo la aprobada, y lo dice («${con.texto}»)`)
    } finally {
      await sinDisparadores(`update public.cotizaciones_pdf set estado = 'APROBADA', ruta_storage = $2 where id = $1`, [cot.id, cot.ruta_storage])
      await sinDisparadores('delete from public.cotizaciones_pdf_versiones where cotizacion_id = $1 and version = 900', [cot.id])
    }
    await contexto.close()
  }
}

// ------------------------------------------------ 5c. Lo que faltaba sin decirlo (auditoría de funcionamiento, 2026-12-23)
{
  const { pagina, contexto, errores } = await entrar('gerencia')
  const mudar = async (...cambios) => {
    await base.query('begin')
    await base.query('set local session_replication_role = replica')
    for (const [sql, valores] of cambios) await base.query(sql, valores)
    await base.query('commit')
  }
  const deOt = (numero) => uno('select id, unidad_id, estado, motivo_anulacion from public.ordenes_trabajo where numero = $1', [numero])
  const [primera, entregada, otra] = [await deOt('0001-2026'), await deOt('0004-2026'), await deOt('0002-2026')]
  const { codigo } = await uno('select codigo_interno codigo from public.unidades where id = $1', [primera.unidad_id])
  const pone = 'update public.ordenes_trabajo set unidad_id = $2, estado = $3, motivo_anulacion = $4 where id = $1'
  const nuevoId = async () => (await uno('select gen_random_uuid() id')).id
  const cronograma = await nuevoId()
  // Las medidas en una OT y las vistas en la otra: así `ficha_tecnica_de_unidades`, que elige una, dejaba la mitad fuera.
  const [medidas, vistas] = [await nuevoId(), await nuevoId()]
  const pondraFicha = (id, orden, parte) => [
    `insert into public.ot_adjuntos (id, orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type) values ($1, $2, 'FICHA_VEHICULO', $3, $4, $5, 'application/pdf')`,
    [id, orden, parte, `${parte.toLowerCase()}.pdf`, `ot/${orden}/${id}.pdf`],
  ]
  await mudar(
    pondraFicha(medidas, primera.id, 'MEDIDAS'),
    pondraFicha(vistas, entregada.id, 'VISTAS'),
    [pone, [entregada.id, primera.unidad_id, entregada.estado, entregada.motivo_anulacion]],
    [pone, [otra.id, primera.unidad_id, 'ANULADA', 'Prueba del banco']],
    [`insert into public.ot_adjuntos (id, orden_id, tipo, nombre_archivo, ruta_storage, mime_type) values ($1, $2, 'CRONOGRAMA', 'cronograma.xlsx', $3, 'application/octet-stream')`, [cronograma, otra.id, `ot/${otra.id}/${cronograma}.xlsx`]],
  )
  try {
    const { n } = await uno(`select count(*)::int n from public.ot_adjuntos where tipo = 'FICHA_VEHICULO' and orden_id = any($1::uuid[])`, [[primera.id, entregada.id]])
    await ir(pagina, enlace(codigo, 'archivos'))
    const fichas = pagina.locator('#archivos-documentos nav > div', { has: pagina.getByText('Ficha técnica', { exact: true }) }).locator('li')
    const textos = (await fichas.allInnerTexts()).map(limpio)
    comprobar(textos.length === n && ['0001-2026', '0004-2026'].every((o) => textos.some((t) => t.includes(o))), `con dos OT salen las ${n} fichas técnicas, cada una con su OT: ${textos.join(' | ')}`)
    const anulado = limpio(await pagina.locator('#archivos-documentos li', { hasText: 'Cronograma · OT 0002-2026' }).innerText().catch(() => ''))
    comprobar(anulado.includes('OT 0002-2026 (anulada)'), `lo de la OT anulada lo dice: «${anulado}»`)
  } finally {
    await mudar(
      ['delete from public.ot_adjuntos where id = any($1::uuid[])', [[cronograma, medidas, vistas]]],
      ...[entregada, otra].map((o) => [pone, [o.id, o.unidad_id, o.estado, o.motivo_anulacion]]),
    )
  }

  // Un DXF que Diseño cargó antes de que el código apareciera en ningún documento.
  const SOLO_DXF = 'PRUEBA_SOLO_DXF/1'
  const { id: dxf } = await uno('select id from public.codigo_dxf where codigo_interno = $1 and quitado_en is null order by id limit 1', [CODIGO])
  const alCodigo = 'update public.codigo_dxf set codigo_interno = $2 where id = $1'
  await mudar([alCodigo, [dxf, SOLO_DXF]])
  try {
    await ir(pagina, enlace(SOLO_DXF, 'archivos'))
    comprobar((await pagina.getByText('Este código no aparece en el sistema').count()) === 0 && (await pagina.locator('#archivos-dxf a[data-visor], #archivos-dxf [data-dxf]').count()) >= 1, 'un código que solo tiene DXF abre con su archivo')
    await ir(pagina, `/codigos-internos?q=${encodeURIComponent(SOLO_DXF)}`)
    const suFicha = limpio(await pagina.locator(`article[data-codigo="${SOLO_DXF}"]`).innerText().catch(() => ''))
    comprobar(suFicha.includes('archivos DXF') && !suFicha.includes('anulados'), `y sale en la lista, que dice de dónde: «${suFicha.slice(0, 80)}»`)
    await mudar([alCodigo, [dxf, 'OFICINA']])
    const { pagina: deDiseno, contexto: suyo } = await entrar('diseno')
    await ir(deDiseno, '/diseno/codigo?codigo=OFICINA&vista=dxf')
    const { n } = await uno(`select count(*)::int n from public.codigo_dxf where codigo_interno = 'OFICINA' and quitado_en is null`)
    const pestana = limpio(await deDiseno.locator('nav a[aria-current="page"]', { hasText: 'DXF' }).first().innerText().catch(() => ''))
    comprobar(pestana === `DXF ${n}`, `[diseno] OFICINA también cuenta sus DXF en la pestaña: «${pestana}»`)
    await suyo.close()
  } finally {
    await mudar([alCodigo, [dxf, CODIGO]])
  }

  // El PDF completo del diseño que subió Trámites.
  const conPdf = await uno('select id, codigo_interno codigo from public.codigo_imagenes where quitada_en is null and pdf_ruta is not null limit 1')
  if (conPdf) {
    await ir(pagina, enlace(conPdf.codigo, 'archivos'))
    comprobar((await pagina.locator(`#archivos-documentos a[href="/codigos-internos/imagen/${conPdf.id}/pdf"]`).count()) === 1, `${conPdf.codigo}: el diseño completo en PDF está entre los documentos`)
  } else console.log('  -- · la base no trae un diseño con PDF (lo deja probar-imagen-de-codigos)')
  comprobar(errores.length === 0, `[gerencia] sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 6. Quien no ve Códigos internos
for (const puesto of ['diseno', 'logistica', 'sup.prd']) {
  const { pagina, contexto } = await entrar(puesto)
  await ir(pagina, enlace(CODIGO, 'archivos'))
  comprobar(new URL(pagina.url()).pathname === '/sin-permiso' && (await pagina.locator('#archivos-documentos, #archivos-dxf').count()) === 0, `${puesto} no entra a los archivos del código (${new URL(pagina.url()).pathname})`)
  await contexto.close()
}

// ------------------------------------------------ 7. La ficha del código, donde trabaja Diseño
for (const ancho of [390, 1440]) {
  const { pagina, contexto, errores } = await entrar('diseno', ancho)
  const donde = `diseno a ${ancho}:`
  await ir(pagina, `/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}`)
  const fila = pagina.locator('nav[aria-label^="Secciones del código"]')
  const y = async (l) => Math.round((await l.boundingBox())?.y ?? -1)
  comprobar((await fila.count()) === 1 && (await y(fila)) < 260, `${donde} las pestañas van arriba (${await y(fila)} px)`)
  const [n] = await comoCuenta('diseno', `select planos::int, materiales::int, etapas::int, etapas_terminadas::int from public.codigos_internos_de_diseno() where codigo = $1`, [CODIGO])
  const [{ n: dxf }] = await comoCuenta('diseno', 'select count(*)::int n from public.codigo_dxf where codigo_interno = $1 and quitado_en is null', [CODIGO])
  const nombres = (await fila.locator('a').allInnerTexts()).map(limpio)
  // Sin nada cargado no va el cero: lo dice «Falta cargar».
  const con = (nombre, cuantos, texto = cuantos) => (cuantos ? `${nombre} ${texto}` : nombre)
  const esperados = [con('Planos', n.planos), con('Materiales', n.materiales), con('Etapas', n.etapas, `${n.etapas_terminadas} de ${n.etapas}`), con('DXF', dxf)]
  comprobar(nombres.join() === esperados.join(), `${donde} con la cuenta de cada una (${nombres.join(', ')})`)
  const unidad = pagina.locator('[data-la-unidad]')
  comprobar(/OT \d+-\d{4}/.test(limpio(await unidad.innerText())) && (await unidad.getByRole('link', { name: 'Abrir el PDF de la OT' }).or(unidad.getByText('Sin PDF')).count()) >= 1,
    `${donde} la OT y lo que falta, juntos («${limpio(await unidad.innerText())}»)`)
  for (const [nombre, marca] of [['Materiales', 'Lista de materiales'], ['Etapas', 'Etapas de la unidad'], ['DXF', 'DXF del código'], ['Planos', 'Planos del código']]) {
    await fila.getByRole('link', { name: new RegExp(`^${nombre}`) }).click()
    await fila.locator('a[aria-current="page"]', { hasText: nombre }).waitFor({ timeout: 20000 })
    const seccion = pagina.locator('[data-seccion]')
    await seccion.getByRole('heading', { name: marca }).waitFor({ timeout: 20000 })
    await pagina.waitForTimeout(600)
    const [arriba, altoFila] = [await y(seccion), await fila.evaluate((e) => e.getBoundingClientRect().bottom)]
    comprobar(arriba >= altoFila - 1 && arriba < pagina.viewportSize().height - 160 && (await y(pagina.locator('main h1').first())) > 0,
      `${donde} «${nombre}» deja a la vista el código, su OT y la sección (empieza a ${arriba} px)`)
  }
  await pagina.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await pagina.waitForTimeout(300)
  comprobar((await y(fila)) >= 40 && (await y(fila)) <= 70, `${donde} y al bajar se quedan pegadas (${await y(fila)} px)`)
  await pagina.evaluate(() => window.scrollTo(0, 0))
  const salto = unidad.getByRole('link', { name: 'Ir a la ficha técnica' })
  if ((await salto.count()) === 1) {
    await salto.click()
    await pagina.waitForTimeout(600)
    const boton = pagina.locator('#ficha-tecnica').getByRole('button', { name: 'Adjuntar ficha técnica' })
    const alto = pagina.viewportSize().height
    comprobar((await y(boton)) > 100 && (await y(boton)) < alto - 80, `${donde} «Ir a la ficha técnica» deja «Adjuntar ficha técnica» a la vista (${await y(boton)} px)`)
  }
  comprobar((await deCostado(pagina)) <= 0, `${donde} nada se sale de costado`)
  await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: `${CAPTURAS}/ficha-del-codigo-${ancho}.png` })
  comprobar(errores.length === 0, `${donde} sin errores en la consola ${errores.join(' | ')}`)
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar('colaborador')
  await ir(pagina, `/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}`)
  comprobar(new URL(pagina.url()).pathname === '/sin-permiso', `el colaborador de Diseño no entra a la ficha del código (${new URL(pagina.url()).pathname})`)
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length > 0) {
  console.error(`\n${fallas.length} cosa(s) no cuadran:\n${fallas.map((f) => ` - ${f}`).join('\n')}`)
  process.exit(1)
}
console.log('\nTodo en orden.')
