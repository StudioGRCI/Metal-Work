/**
 * La OT sin cotización (garantía, reparación, trabajo directo) se crea en el
 * sistema desde «Nueva orden» (plan de las OT en el sistema, entrega 1, parte
 * 3), con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Administración abre «Nueva orden» en el teléfono (390): viene elegido
 *      «Crearla en el sistema», con el número que sigue en la serie y sin los
 *      campos del papel; «Subir el PDF de su papel» sigue ahí y los devuelve.
 *      Nada se sale de costado.
 *   2. Una reparación con la ficha en blanco: tres toques registran una sola
 *      OT, en borrador, con el número de la serie, la ficha con la descripción
 *      del trabajo, su PDF en Storage (sin precios, «Sin cotización») y ningún
 *      PDF suelto. La serie avanza, Gerencia recibe «por aprobar» y la pantalla
 *      lleva a la OT.
 *   3. Una fabricación: al elegir la carrocería la ficha sale de su plantilla;
 *      tocada, cambiar el tipo de trabajo ya no la cambia. Con un accesorio
 *      agregado, la OT queda con esa ficha y ese accesorio.
 *   4. Gerencia la ve en borrador, con su ficha y sin precios. Mientras espera,
 *      Administración puede corregir la ficha. Ventas no entra a «Nueva orden».
 *   5. «Subir el PDF de su papel» sigue registrando la orden con el número
 *      que se escribe y el PDF que se elige, sin ficha.
 *   6. Desde un reclamo de garantía que espera su OT (el que haya, o uno que
 *      Ventas registra aquí), nace en el sistema y queda enlazada.
 *   7. Con otra sección escrita y la línea de nacimiento vacía, registra igual:
 *      esa línea no sale en la ficha. Corregida en borrador, el aviso va solo
 *      a Gerencia, y la pantalla lo dice así.
 *   8. Si no llega la respuesta y la persona recarga, la pantalla dice que la
 *      OT sí quedó, con su número y su enlace, a la vista y con el cursor, y
 *      no hay dos. Sin recargar, el segundo toque dice «ya había quedado», sin
 *      decir que salió con otro número.
 *   9. Lo mismo desde un reclamo de garantía, que al recargar ya tiene su OT:
 *      la pantalla lo dice y no invita a registrarla otra vez.
 *  10. Desde un reclamo, sin respuesta y sin recargar, el segundo toque con la
 *      descripción cambiada dice que ya había quedado y que eso no se guardó.
 *  11. La OT hecha en el sistema no ofrece «Cambiar el PDF» y la base rechaza
 *      el PDF suelto; la subida en papel lo conserva.
 *
 * Deja las OT en borrador (una OT numerada no se borra) y los reclamos que registra.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_ARCHIVOS (/tmp/banco-archivos).
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ARCHIVOS = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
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

/** Corre `sql` con la sesión de la cuenta y el RLS puesto, y deshace. */
async function comoCuenta(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from public.usuarios where correo = $1', [correo])
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [
      id,
      JSON.stringify({ sub: id, role: 'authenticated' }),
    ])
    await base.query('set local role authenticated')
    return await consulta(sql, valores)
  } finally {
    await base.query('rollback')
  }
}

/**
 * Un reclamo de garantía que espera su OT, registrado por Ventas con su función
 * (queda en el banco, como los que deja probar-garantias.mjs).
 */
async function sembrarReclamo(texto) {
  const [u] = await consulta(
    `select u.id from public.unidades u
      where u.activo and u.cliente_id is not null
        and not exists (select 1 from public.garantia_reclamos r where r.unidad_id = u.id and r.estado in ('REGISTRADO', 'CON_OT'))
      order by u.creado_en limit 1`,
  )
  if (!u) return null
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from public.usuarios where correo = $1', [VENTAS])
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [id, JSON.stringify({ sub: id, role: 'authenticated' })])
    await base.query('set local role authenticated')
    const [{ rg }] = await consulta('select gen_random_uuid() as rg')
    await consulta(`select public.garantias_registrar($1, $2, $3, null, null, '[]'::jsonb)`, [rg, u.id, texto])
    await base.query('commit')
    return (await consulta('select id, numero, unidad_id from public.garantia_reclamos where id = $1', [rg]))[0] ?? null
  } catch (e) {
    await base.query('rollback')
    console.log(`  (no se pudo sembrar un reclamo de garantía: ${e.message})`)
    return null
  }
}

const ADMINISTRACION = 'administracion.local@metalwork.test'
const GERENCIA = 'gerencia.local@metalwork.test'
const VENTAS = 'ventas.local@metalwork.test'

const sello = String(Date.now()).slice(-6)
const [{ ahora: inicio }] = await consulta('select clock_timestamp()::text as ahora')
const [cliente] = await consulta(`select id, razon_social from public.clientes where activo order by razon_social limit 1`)
// Una carrocería con plantilla de ficha, para la fabricación.
const [conPlantilla] = await consulta(
  `select t.id, t.nombre, (select count(*)::int from public.plantilla_ficha_lineas l where l.plantilla_id = p.id) as lineas
     from public.plantillas_ficha p join public.tipos_carroceria t on t.id = p.tipo_carroceria_id
    where p.activa and t.activo
    order by p.predeterminada desc, (t.nombre like 'Ambulancia%'), t.nombre limit 1`,
)
if (!cliente || !conPlantilla) throw new Error('El banco no tiene un cliente activo o una carrocería con plantilla de ficha.')
const numeroQueSigue = async () => (await comoCuenta(ADMINISTRACION, 'select public.numero_de_la_proxima_ot() as n'))[0].n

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

const seSaleDeCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function elegirCliente(pagina) {
  await pagina.locator('#cliente_id').click()
  await pagina.getByRole('searchbox').fill(cliente.razon_social)
  await pagina.locator('[role="option"]').first().click()
}

/** Lo que quedó de la OT en la base. */
async function loQueQuedo(id) {
  const [ot] = await consulta(
    `select o.id, o.numero, o.estado::text, o.tipo_trabajo::text, o.cotizacion_pdf_id,
            exists (select 1 from public.ot_emitidas_en_sistema e where e.orden_id = o.id) as emitida
       from public.ordenes_trabajo o where o.id = $1`,
    [id],
  )
  const ficha = await consulta('select seccion, etiqueta, detalle from public.ot_ficha_tecnica where orden_id = $1 order by orden_seccion, orden_linea', [id])
  const accesorios = await consulta('select descripcion, cantidad::text, incluye_el_accesorio from public.ot_accesorios where orden_id = $1 order by orden', [id])
  const pdf = await consulta(
    `select a.ruta_storage, a.nombre_archivo, exists (select 1 from storage.objects s where s.bucket_id = 'adjuntos-ot' and s.name = a.ruta_storage) as en_storage
       from public.ot_adjuntos a where a.orden_id = $1 and a.tipo = 'ORDEN'`,
    [id],
  )
  const sueltos = await consulta(
    `select s.name from storage.objects s where s.bucket_id = 'adjuntos-ot' and s.name like $1 and not exists (select 1 from public.ot_adjuntos a where a.ruta_storage = s.name)`,
    [`ot/${id}/%`],
  )
  return { ot, ficha, accesorios, pdf, sueltos }
}
/** Un PDF de una página con texto, para el papel que se sube. */
function pdfConTexto(lineas) {
  const texto = lineas.map((l, i) => `BT /F1 11 Tf 50 ${780 - i * 18} Td (${l.replace(/[()\\]/g, '')}) Tj ET`).join('\n')
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(texto, 'latin1')} >>\nstream\n${texto}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]
  let pdf = '%PDF-1.4\n'
  const posiciones = []
  objetos.forEach((o, i) => {
    posiciones.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  pdf += posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}
const textoDelPdf = (ruta) => execFileSync('pdftotext', ['-layout', join(ARCHIVOS, 'adjuntos-ot', ruta), '-']).toString()

try {
  // 1. En el teléfono: cómo nace la pantalla y que el papel sigue ahí.
  {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, CELULAR)
    await pagina.goto(`${BASE}/ordenes/nueva`, { waitUntil: 'networkidle' })
    const esperado = await numeroQueSigue()
    comprobar(await pagina.locator('input[name="modo"][value="sistema"]').isChecked(), '[390] viene elegido «Crearla en el sistema»')
    comprobar((await pagina.locator('[data-numero-de-la-ot]').innerText()).trim() === esperado, `[390] con el número que sigue en la serie (${esperado})`)
    comprobar((await pagina.locator('#numero').count()) === 0 && (await pagina.locator('#pdf_orden').count()) === 0, '[390] sin el número ni el PDF del papel')
    comprobar((await pagina.locator('[data-ficha-en-blanco]').count()) === 1, '[390] la ficha dice qué lleva si queda en blanco')
    comprobar((await pagina.locator('[data-registrar-orden]').innerText()).trim() === `Registrar la OT ${esperado}`, '[390] el botón dice el número con que se registra')
    comprobar((await seSaleDeCostado(pagina)) <= 0, `[390] nada se sale de costado (${await seSaleDeCostado(pagina)} px)`)
    await pagina.locator('[data-modo-de-la-ot]').scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, 'nueva-orden-en-el-sistema-390.png'), fullPage: true })

    await pagina.locator('input[name="modo"][value="papel"]').check()
    comprobar((await pagina.locator('#numero').count()) === 1 && (await pagina.locator('#pdf_orden').count()) === 1, '[390] «Subir el PDF de su papel» devuelve el número y el PDF')
    comprobar((await pagina.locator('#crear-plantilla').count()) === 0 && (await pagina.locator('[data-numero-de-la-ot]').count()) === 0, '[390] y esconde la ficha y el número de la serie')
    comprobar((await pagina.locator('[data-registrar-orden]').innerText()).trim() === 'Registrar orden', '[390] con el botón de siempre')
    comprobar((await seSaleDeCostado(pagina)) <= 0, `[390] tampoco se sale de costado con el papel (${await seSaleDeCostado(pagina)} px)`)
    await pagina.screenshot({ path: join(CAPTURAS, 'nueva-orden-con-papel-390.png'), fullPage: true })
    await pagina.locator('input[name="modo"][value="sistema"]').check()
    comprobar((await pagina.locator('[data-numero-de-la-ot]').count()) === 1, '[390] y se vuelve al sistema')
    comprobar(errores.length === 0, `[390] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // 2. Una reparación con la ficha en blanco.
  const { pagina, contexto, errores } = await entrar(ADMINISTRACION, MONITOR)
  let idReparacion = null
  {
    await pagina.goto(`${BASE}/ordenes/nueva`, { waitUntil: 'networkidle' })
    const esperado = await numeroQueSigue()
    const [{ correlativo: antes }] = await consulta(`select correlativo_actual as correlativo from public.series_documentarias where tipo = 'ORDEN_TRABAJO' and activo`)
    const descripcion = `Reparación de compuerta posterior, prueba del banco ${sello}`
    // Sin cliente, el navegador lo pide y no sale nada.
    await pagina.locator('#descripcion').fill(descripcion)
    await pagina.locator('[data-registrar-orden]').click()
    comprobar((await consulta('select 1 from public.ordenes_trabajo where descripcion = $1', [descripcion])).length === 0, 'sin cliente no se registra')
    await elegirCliente(pagina)
    await pagina.locator('#tipo_trabajo').selectOption('REPARACION')
    await pagina.locator('#especificaciones_tecnicas').fill('Cambio de bisagras y refuerzo del marco.')
    await pagina.screenshot({ path: join(CAPTURAS, 'nueva-orden-en-el-sistema-1440.png'), fullPage: true })
    await pagina.evaluate(() => {
      const b = document.querySelector('[data-registrar-orden]')
      b.click()
      b.click()
      b.click()
    })
    await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?creada=1/, { timeout: 60000 })
    await pagina.locator('[data-orden-registrada]').waitFor({ timeout: 30000 })
    comprobar(true, `lleva a la OT y dice «${(await pagina.locator('[data-orden-registrada]').textContent())?.trim()}»`)
    idReparacion = pagina.url().match(/ordenes\/([0-9a-f-]{36})/)[1]

    const creadas = await consulta('select id from public.ordenes_trabajo where descripcion = $1 and creado_en >= $2::timestamptz', [descripcion, inicio])
    comprobar(creadas.length === 1 && creadas[0].id === idReparacion, `tres toques, una OT (${creadas.length})`)
    const q = await loQueQuedo(idReparacion)
    comprobar(q.ot.numero === esperado && q.ot.estado === 'BORRADOR' && q.ot.tipo_trabajo === 'REPARACION' && q.ot.cotizacion_pdf_id === null,
      `la OT ${q.ot.numero} nace en borrador con el número de la serie, sin cotización`)
    comprobar(q.ot.emitida, 'queda anotada como hecha en el sistema')
    comprobar(q.ficha.length === 1 && q.ficha[0].seccion === 'DESCRIPCIÓN DEL TRABAJO' && q.ficha[0].detalle === descripcion,
      `la ficha en blanco lleva la descripción del trabajo (${q.ficha.length} línea)`)
    comprobar(q.pdf.length === 1 && q.pdf[0].en_storage && q.pdf[0].nombre_archivo === `MW-OT-${esperado}.pdf`, `su PDF quedó anotado y está en Storage (${q.pdf[0]?.nombre_archivo})`)
    comprobar(q.sueltos.length === 0, `ningún PDF suelto en su carpeta (${q.sueltos.length})`)
    if (q.pdf[0]?.en_storage) {
      const texto = textoDelPdf(q.pdf[0].ruta_storage)
      comprobar(texto.includes('ORDEN DE TRABAJO') && texto.includes(esperado) && texto.includes('Sin cotización'), 'el PDF es la orden de trabajo, con su número y «Sin cotización»')
      comprobar(texto.includes(cliente.razon_social.toLocaleUpperCase('es-PE')) && texto.includes('REPARACIÓN') && texto.includes('Cambio de bisagras'),
        'con el cliente en mayúsculas, el tipo de trabajo y lo que se pidió')
      comprobar(!/S\/\s?\d|US\$\s?\d|precio|forma de pago/i.test(texto), 'sin precios ni forma de pago')
      comprobar((texto.match(new RegExp(descripcion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) ?? []).length === 1, 'y la descripción una sola vez')
    }
    const [{ correlativo: despues }] = await consulta(`select correlativo_actual as correlativo from public.series_documentarias where tipo = 'ORDEN_TRABAJO' and activo`)
    comprobar(Number(despues) === Number(antes) + 1 || Number(despues) >= Number(esperado.split('-')[0]), `la serie avanzó (${antes} → ${despues})`)
    comprobar((await numeroQueSigue()) !== esperado, 'y el número que sigue ya es otro')
    const avisos = await consulta(
      `select r.codigo from public.notificaciones n join public.usuarios u on u.id = n.usuario_id join public.roles r on r.id = u.rol_id
        where n.origen_id = $1 and n.titulo like '%por aprobar'`,
      [idReparacion],
    )
    comprobar(avisos.some((a) => a.codigo === 'GERENTE'), `Gerencia recibe «por aprobar» (${avisos.map((a) => a.codigo).join(', ')})`)
  }

  // 3. Una fabricación: la ficha sale de la plantilla de la carrocería.
  let idFabricacion = null
  {
    await pagina.goto(`${BASE}/ordenes/nueva`, { waitUntil: 'networkidle' })
    const esperado = await numeroQueSigue()
    const descripcion = `Fabricación directa, prueba del banco ${sello}`
    await elegirCliente(pagina)
    await pagina.locator('#descripcion').fill(descripcion)
    await pagina.locator('#tipo_carroceria_id').click()
    await pagina.getByRole('searchbox').fill(conPlantilla.nombre)
    await pagina.locator('[role="option"]').filter({ hasText: conPlantilla.nombre }).first().click()
    await pagina.locator('[data-linea-de-ficha]').nth(1).waitFor({ state: 'attached', timeout: 30000 }).catch(() => {})
    const lineas = await pagina.locator('[data-linea-de-ficha]').count()
    comprobar(lineas > 1 && (await pagina.locator('#crear-plantilla').inputValue()) !== '', `al elegir ${conPlantilla.nombre}, la ficha sale de su plantilla (${lineas} líneas)`)
    comprobar((await pagina.locator('[data-ficha-en-blanco]').count()) === 0, 'y ya no dice lo de la ficha en blanco')

    // Tocada, cambiar el tipo de trabajo ya no la cambia.
    const primera = pagina.locator('details[data-seccion-de-ficha]').first()
    if (!(await primera.evaluate((d) => d.open))) await primera.locator('summary').click()
    const detalle = primera.locator('textarea').first()
    const original = await detalle.inputValue()
    await detalle.fill(`${original} · AJUSTADA EN EL BANCO`)
    await pagina.locator('#tipo_trabajo').selectOption('REPOTENCIACION')
    await pagina.waitForTimeout(600)
    comprobar((await pagina.locator('[data-linea-de-ficha]').count()) === lineas, 'tocada, cambiar el tipo de trabajo no le quita la ficha')
    await pagina.locator('#tipo_trabajo').selectOption('FABRICACION')

    await pagina.getByRole('button', { name: 'Agregar un accesorio' }).click()
    const filaNueva = pagina.locator('[data-accesorio]').last()
    await filaNueva.locator('[id^="acc-descripcion-"]').fill(`Caja de herramientas ${sello}`)
    const accesoriosEnPantalla = await pagina.locator('[data-accesorio]').count()
    await pagina.locator('[data-registrar-orden]').click()
    await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?creada=1/, { timeout: 60000 })
    idFabricacion = pagina.url().match(/ordenes\/([0-9a-f-]{36})/)[1]
    const q = await loQueQuedo(idFabricacion)
    comprobar(q.ot.numero === esperado && q.ot.estado === 'BORRADOR' && q.ot.tipo_trabajo === 'FABRICACION', `la OT ${q.ot.numero} nace en borrador con el número que seguía`)
    comprobar(q.ficha.length === lineas && q.ficha.some((l) => l.detalle.endsWith('AJUSTADA EN EL BANCO')), `con la ficha como se ajustó (${q.ficha.length} líneas)`)
    comprobar(q.accesorios.length === accesoriosEnPantalla && q.accesorios.some((a) => a.descripcion.includes(sello)), `y sus accesorios (${q.accesorios.length})`)
    comprobar(q.pdf.length === 1 && q.pdf[0].en_storage && q.sueltos.length === 0, 'su PDF está en Storage y no hay ninguno suelto')
    if (q.pdf[0]?.en_storage) {
      const texto = textoDelPdf(q.pdf[0].ruta_storage)
      comprobar(texto.includes('AJUSTADA EN EL BANCO') && texto.includes(`CAJA DE HERRAMIENTAS ${sello}`) && texto.includes(conPlantilla.nombre.toLocaleUpperCase('es-PE')),
        'el PDF lleva la ficha ajustada, el accesorio y la carrocería')
    }

    // La OT, tal como la ve quien la registró: su ficha y «Corregir la ficha» mientras espera a Gerencia.
    await pagina.goto(`${BASE}/ordenes/${idFabricacion}?vista=resumen`, { waitUntil: 'networkidle' })
    const tarjeta = pagina.locator('#ficha-tecnica')
    comprobar((await tarjeta.count()) === 1, 'la OT muestra su ficha técnica en el Resumen')
    if (await tarjeta.count()) {
      if (!(await tarjeta.evaluate((d) => d.open))) await tarjeta.locator('> summary').click()
      comprobar((await tarjeta.locator('a[data-corregir-ficha]').count()) === 1, 'en borrador, Administración puede «Corregir la ficha»')
      await tarjeta.screenshot({ path: join(CAPTURAS, 'ot-sin-cotizacion-ficha-1440.png') })
    }
    const [{ motivo }] = await comoCuenta(ADMINISTRACION, 'select public.la_ot_avanzo($1) as motivo', [idFabricacion])
    comprobar(motivo === null, `y la base dice que todavía se corrige (${motivo ?? 'sin motivo'})`)
    await pagina.goto(`${BASE}/ordenes/${idFabricacion}/corregir-ficha`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-linea-de-ficha]').count()) === lineas, 'la corrección abre con la ficha de la OT')
  }
  comprobar(errores.length === 0, `[1440] sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()

  // 4. Gerencia la ve por aprobar, con su ficha; Ventas no entra a «Nueva orden».
  {
    const g = await entrar(GERENCIA, CELULAR)
    await g.pagina.goto(`${BASE}/ordenes/${idReparacion}?vista=resumen`, { waitUntil: 'networkidle' })
    const principal = await g.pagina.locator('main').innerText()
    comprobar(/Borrador|Por aprobar/i.test(principal), '[Gerencia 390] ve la OT en borrador')
    const tarjeta = g.pagina.locator('#ficha-tecnica')
    comprobar((await tarjeta.count()) === 1, '[Gerencia 390] con su ficha técnica')
    comprobar((await g.pagina.locator('[data-revisa-la-ficha] a[href="#ficha-tecnica"]').count()) === 1, '[Gerencia 390] arriba se le dice dónde está lo que aprueba, con su enlace')
    if (await tarjeta.count()) {
      comprobar(await tarjeta.evaluate((d) => d.open), '[Gerencia 390] la ficha ya viene abierta: es lo que mira antes de aprobar')
      if (!(await tarjeta.evaluate((d) => d.open))) await tarjeta.locator('> summary').click()
      const texto = await tarjeta.innerText()
      comprobar(texto.includes(sello) && !/S\/\s?\d|US\$\s?\d/.test(texto), '[Gerencia 390] que dice el trabajo, sin precios')
      comprobar((await tarjeta.locator('a[data-corregir-ficha]').count()) === 0, '[Gerencia 390] y sin «Corregir la ficha», que es de Administración')
    }
    comprobar((await seSaleDeCostado(g.pagina)) <= 0, `[Gerencia 390] nada se sale de costado (${await seSaleDeCostado(g.pagina)} px)`)
    await g.pagina.screenshot({ path: join(CAPTURAS, 'ot-sin-cotizacion-gerencia-390.png'), fullPage: false })
    comprobar(g.errores.length === 0, `[Gerencia] sin errores de consola (${g.errores.join(' | ')})`)
    await g.contexto.close()

    const v = await entrar(VENTAS, MONITOR)
    await v.pagina.goto(`${BASE}/ordenes/nueva`, { waitUntil: 'networkidle' })
    comprobar((await v.pagina.locator('[data-registrar-orden]').count()) === 0, `[Ventas] no entra a «Nueva orden» (${new URL(v.pagina.url()).pathname})`)
    await v.contexto.close()
  }

  // 5. «Subir el PDF de su papel» sigue registrando la orden, con el número del papel.
  {
    const a = await entrar(ADMINISTRACION, MONITOR)
    await a.pagina.goto(`${BASE}/ordenes/nueva`, { waitUntil: 'networkidle' })
    const descripcion = `Trabajo con el PDF de su papel, prueba del banco ${sello}`
    let libre = null
    for (let n = 0; n < 50 && !libre; n++) {
      const candidato = String(700000 + Math.floor(Math.random() * 99999))
      if ((await consulta('select 1 from public.ordenes_trabajo where numero like $1', [`${candidato}-%`])).length === 0) libre = candidato
    }
    const serieAntes = await numeroQueSigue()
    await elegirCliente(a.pagina)
    await a.pagina.locator('#tipo_trabajo').selectOption('MANTENIMIENTO')
    await a.pagina.locator('#descripcion').fill(descripcion)
    await a.pagina.locator('input[name="modo"][value="papel"]').check()
    await a.pagina.locator('#numero').fill(libre)
    await a.pagina.locator('#pdf_orden').setInputFiles({ name: `OT-papel-${sello}.pdf`, mimeType: 'application/pdf', buffer: pdfConTexto([`ORDEN DE TRABAJO ${libre}`, 'Mantenimiento']) })
    await a.pagina.getByText(`OT-papel-${sello}.pdf`).waitFor({ timeout: 10000 })
    await a.pagina.locator('[data-registrar-orden]').click()
    await a.pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?creada=1/, { timeout: 60000 })
    const id = a.pagina.url().match(/ordenes\/([0-9a-f-]{36})/)[1]
    const q = await loQueQuedo(id)
    comprobar(q.ot.numero.startsWith(`${libre}-`) && q.ot.estado === 'BORRADOR', `con el papel, la orden ${q.ot.numero} se registra con el número que se escribió`)
    comprobar(!q.ot.emitida && q.ficha.length === 0, 'no queda como hecha en el sistema ni lleva ficha')
    comprobar(q.pdf.length === 1 && q.pdf[0].en_storage && q.pdf[0].nombre_archivo === `OT-papel-${sello}.pdf` && q.sueltos.length === 0, 'con el PDF que se eligió, y ninguno suelto')
    comprobar((await numeroQueSigue()) !== null && Number((await numeroQueSigue()).split('-')[0]) >= Number(serieAntes.split('-')[0]), 'y la serie del sistema sigue por encima')
    comprobar(a.errores.length === 0, `[papel] sin errores de consola (${a.errores.join(' | ')})`)
    await a.contexto.close()
  }

  // 6. Desde un reclamo de garantía que espera su OT: nace en el sistema y queda enlazada.
  {
    const [espera] = await consulta(`select id, numero, unidad_id from public.garantia_reclamos where estado = 'REGISTRADO' and orden_id is null and unidad_id is not null order by creado_en limit 1`)
    const rg = espera ?? (await sembrarReclamo(`Fuga en el sello de la compuerta, prueba del banco ${sello}`))
    if (!rg) {
      console.log('  (sin reclamo de garantía que espere su OT ni unidad libre para sembrarlo: el paso 6 no corrió)')
    } else {
      const a = await entrar(ADMINISTRACION, MONITOR)
      await a.pagina.goto(`${BASE}/ordenes/nueva?reclamo=${rg.id}`, { waitUntil: 'networkidle' })
      const desde = (await a.pagina.locator('[data-desde-el-reclamo]').count()) === 1
      comprobar(desde, `[reclamo] la orden nueva dice que atiende el reclamo ${rg.numero}`)
      if (desde) {
        const esperado = await numeroQueSigue()
        comprobar(await a.pagina.locator('input[name="modo"][value="sistema"]').isChecked(), '[reclamo] también nace «en el sistema»')
        await a.pagina.locator('[data-registrar-orden]').click()
        await a.pagina.waitForURL((u) => u.pathname === `/garantias/${rg.id}`, { timeout: 60000 })
        const [r] = await consulta('select orden_id, estado::text from public.garantia_reclamos where id = $1', [rg.id])
        const q = r?.orden_id ? await loQueQuedo(r.orden_id) : null
        comprobar(q?.ot.numero === esperado && q.ot.tipo_trabajo === 'GARANTIA' && q.ot.emitida && r.estado === 'CON_OT',
          `[reclamo] la OT ${q?.ot.numero} de garantía quedó enlazada al reclamo, que ya tiene su OT (${r?.estado})`)
        comprobar(q?.ficha.length === 1 && q.ficha[0].detalle.startsWith(`Garantía del reclamo ${rg.numero}`), '[reclamo] con lo que reclama en su ficha')
        comprobar(q?.pdf.length === 1 && q.pdf[0].en_storage && q.sueltos.length === 0, '[reclamo] y su PDF en Storage, sin ninguno suelto')
        if (q?.pdf[0]?.en_storage) comprobar(textoDelPdf(q.pdf[0].ruta_storage).includes('GARANTÍA'), '[reclamo] el PDF dice que es de garantía, con la placa de la unidad')
      }
      comprobar(a.errores.length === 0, `[reclamo] sin errores de consola (${a.errores.join(' | ')})`)
      await a.contexto.close()
    }
  }

  // 7. Otra sección escrita y la línea de nacimiento vacía: registra, y esa línea no sale.
  {
    const a = await entrar(ADMINISTRACION, CELULAR)
    await a.pagina.goto(`${BASE}/ordenes/nueva`, { waitUntil: 'networkidle' })
    const descripcion = `Pintado de la tolva, prueba del banco ${sello}`
    await elegirCliente(a.pagina)
    await a.pagina.locator('#tipo_trabajo').selectOption('REPARACION')
    await a.pagina.locator('#descripcion').fill(descripcion)
    comprobar((await a.pagina.locator('main').innerText()).includes('Sin escribir: lleva la descripción del trabajo'), '[390] la ficha sin escribir no cuenta «1 línea»: dice qué lleva')
    await a.pagina.locator('#crear-nueva-seccion').fill('Pintura')
    await a.pagina.locator('#crear-nueva-seccion').press('Enter')
    const pintura = a.pagina.locator('details[data-seccion-de-ficha="PINTURA"]')
    await pintura.waitFor({ timeout: 10000 })
    if (!(await pintura.evaluate((d) => d.open))) await pintura.locator('summary').click()
    await pintura.locator('textarea').first().fill(`Base anticorrosiva y dos manos de esmalte ${sello}`)
    comprobar((await a.pagina.locator('[data-ficha-linea-que-sobra]').count()) === 1, '[390] dice que la línea vacía de «Descripción del trabajo» no sale en la ficha')
    await a.pagina.locator('[data-registrar-orden]').click()
    const fue = await a.pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?creada=1/, { timeout: 60000 }).then(() => true, () => false)
    comprobar(fue, '[390] con otra sección escrita y esa línea vacía, registra sin trabarse')
    if (fue) {
      const id = a.pagina.url().match(/ordenes\/([0-9a-f-]{36})/)[1]
      const q = await loQueQuedo(id)
      comprobar(q.ficha.length === 1 && q.ficha[0].seccion === 'PINTURA', `la ficha lleva solo lo escrito (${q.ficha.map((l) => l.seccion).join(', ')})`)
      if (q.pdf[0]?.en_storage) {
        const texto = textoDelPdf(q.pdf[0].ruta_storage)
        comprobar(texto.includes(descripcion) && texto.includes('PINTURA') && texto.includes('Base anticorrosiva'), 'el PDF lleva la descripción del trabajo y la sección escrita')
      }

      // Corregida en borrador: se entera solo quien la aprueba.
      await a.pagina.goto(`${BASE}/ordenes/${id}/corregir-ficha`, { waitUntil: 'networkidle' })
      comprobar((await a.pagina.locator('main').innerText()).includes('avisa a Gerencia, que la tiene por aprobar'), '[390] al corregir en borrador, dice que avisa a Gerencia')
      const seccion = a.pagina.locator('details[data-seccion-de-ficha]').first()
      if (!(await seccion.evaluate((d) => d.open))) await seccion.locator('summary').click()
      await seccion.locator('textarea').first().fill(`Base anticorrosiva y tres manos de esmalte ${sello}`)
      await a.pagina.locator('#corregir-motivo').fill('Prueba del banco: una mano más de esmalte')
      await a.pagina.locator('[data-guardar-version]').click()
      const guardo = await a.pagina.waitForURL(/\?corregida=2/, { timeout: 60000 }).then(() => true, () => false)
      comprobar(guardo, '[390] la corrección en borrador se guarda como versión 2')
      if (guardo) {
        await a.pagina.locator('[data-ficha-corregida]').waitFor({ timeout: 30000 })
        comprobar((await a.pagina.locator('[data-ficha-corregida]').innerText()).includes('Gerencia, que la tiene por aprobar, recibió el aviso'), '[390] y la OT dice que se enteró Gerencia')
        const avisos = await consulta(
          `select distinct r.codigo from public.notificaciones n join public.usuarios u on u.id = n.usuario_id join public.roles r on r.id = u.rol_id
            where n.origen_id = $1 and n.titulo like 'Ficha corregida%'`,
          [id],
        )
        const quienes = avisos.map((x) => x.codigo)
        comprobar(quienes.includes('GERENTE') && !quienes.includes('DISENO') && !quienes.includes('SUPERVISOR'), `«Ficha corregida» en borrador llega a quien aprueba, no a Diseño ni al taller (${quienes.join(', ')})`)
      }
    }
    comprobar((await seSaleDeCostado(a.pagina)) <= 0, `[390] nada se sale de costado (${await seSaleDeCostado(a.pagina)} px)`)
    comprobar(a.errores.length === 0, `[otra sección] sin errores de consola (${a.errores.join(' | ')})`)
    await a.contexto.close()
  }

  // 8. No llega la respuesta y la persona recarga: la pantalla dice que la OT sí quedó, y no hay dos.
  {
    const a = await entrar(ADMINISTRACION, MONITOR)
    await a.pagina.goto(`${BASE}/ordenes/nueva`, { waitUntil: 'networkidle' })
    const descripcion = `Respuesta perdida, prueba del banco ${sello}`
    const esperado = await numeroQueSigue()
    await elegirCliente(a.pagina)
    await a.pagina.locator('#tipo_trabajo').selectOption('REPARACION')
    await a.pagina.locator('#descripcion').fill(descripcion)
    // El servidor la registra, y la respuesta no llega al navegador.
    let cortadas = 0
    await a.pagina.route('**/ordenes/nueva**', async (ruta) => {
      const pedido = ruta.request()
      if (pedido.method() !== 'POST' || !pedido.headers()['next-action'] || cortadas > 0) return ruta.continue()
      cortadas++
      await ruta.fetch().catch(() => null)
      await ruta.abort('failed')
    })
    await a.pagina.locator('[data-registrar-orden]').click()
    await a.pagina.getByText(/No llegó la respuesta/).first().waitFor({ timeout: 60000 })
    const [quedo] = await consulta('select id, numero from public.ordenes_trabajo where descripcion = $1', [descripcion])
    comprobar(cortadas === 1 && quedo?.numero === esperado, `sin respuesta, la OT ${quedo?.numero} sí quedó en la base`)
    await a.pagina.unroute('**/ordenes/nueva**')
    // El navegador recarga con la página donde estaba: abajo, junto al botón.
    await a.pagina.locator('[data-registrar-orden]').scrollIntoViewIfNeeded()
    await a.pagina.reload({ waitUntil: 'networkidle' })
    const aviso = a.pagina.locator('[data-envio-anterior]')
    const dicho = await aviso.waitFor({ timeout: 30000 }).then(() => true, () => false)
    comprobar(dicho, 'al recargar, la pantalla dice que la OT que se envió antes sí quedó')
    if (dicho) {
      const texto = await aviso.innerText()
      comprobar(texto.includes(esperado), `con su número («${texto.trim()}»)`)
      comprobar((await aviso.locator(`a[href="/ordenes/${quedo.id}"]`).count()) === 1, 'y el enlace a esa orden')
      const donde = await aviso.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return { arriba: Math.round(r.top), abajo: Math.round(r.bottom), alto: window.innerHeight, conCursor: e.contains(document.activeElement) }
      })
      comprobar(donde.arriba >= 56 && donde.abajo <= donde.alto, `el aviso queda a la vista, bajo la barra (de ${donde.arriba} a ${donde.abajo} px de ${donde.alto})`)
      comprobar(donde.conCursor, 'y se lleva el cursor, para que se lea')
    }
    comprobar((await a.pagina.locator('[data-numero-de-la-ot]').innerText()).trim() !== esperado, 'el número que se muestra ya es el siguiente')
    comprobar((await consulta('select 1 from public.ordenes_trabajo where descripcion = $1', [descripcion])).length === 1, 'y en la base hay una sola')
    // Sin recargar: otra respuesta perdida y volver a pulsar dice «ya quedó», sin otra OT.
    const otra = `Respuesta perdida y otro toque, prueba del banco ${sello}`
    await elegirCliente(a.pagina)
    await a.pagina.locator('#tipo_trabajo').selectOption('REPARACION')
    await a.pagina.locator('#descripcion').fill(otra)
    cortadas = 0
    await a.pagina.route('**/ordenes/nueva**', async (ruta) => {
      const pedido = ruta.request()
      if (pedido.method() !== 'POST' || !pedido.headers()['next-action'] || cortadas > 0) return ruta.continue()
      cortadas++
      await ruta.fetch().catch(() => null)
      await ruta.abort('failed')
    })
    await a.pagina.locator('[data-registrar-orden]').click()
    await a.pagina.getByText(/No llegó la respuesta/).first().waitFor({ timeout: 60000 })
    await a.pagina.unroute('**/ordenes/nueva**')
    await a.pagina.locator('[data-registrar-orden]').click()
    await a.pagina.locator('[data-ya-quedo]').waitFor({ timeout: 60000 })
    const yaQuedo = await a.pagina.locator('[data-ya-quedo]').innerText()
    comprobar(yaQuedo.includes('ya había quedado registrada la primera vez'), 'sin recargar, el segundo toque dice que ya había quedado')
    comprobar(!/Salió con el número/.test(yaQuedo), `y no dice que salió con otro número: salió con el suyo («${yaQuedo.trim()}»)`)
    comprobar((await consulta('select 1 from public.ordenes_trabajo where descripcion = $1', [otra])).length === 1, 'y tampoco hay dos')
    comprobar(a.errores.filter((e) => !/Failed to fetch|ERR_FAILED|Failed to load resource/i.test(e)).length === 0, `[respuesta perdida] sin otros errores de consola (${a.errores.join(' | ')})`)
    await a.contexto.close()
  }

  // 9. Lo mismo desde un reclamo de garantía: registrada la OT, el reclamo ya no la espera, y la
  // pantalla recargada no invita a registrarla otra vez.
  {
    const rg = await sembrarReclamo(`Rajadura en la bisagra de la compuerta, prueba del banco ${sello}`)
    if (!rg) {
      console.log('  (sin unidad libre para sembrar un reclamo: el paso 9 no corrió)')
    } else {
      const a = await entrar(ADMINISTRACION, MONITOR)
      await a.pagina.goto(`${BASE}/ordenes/nueva?reclamo=${rg.id}`, { waitUntil: 'networkidle' })
      await a.pagina.locator('[data-desde-el-reclamo]').waitFor({ timeout: 30000 })
      const esperado = await numeroQueSigue()
      let cortadas = 0
      await a.pagina.route('**/ordenes/nueva**', async (ruta) => {
        const pedido = ruta.request()
        if (pedido.method() !== 'POST' || !pedido.headers()['next-action'] || cortadas > 0) return ruta.continue()
        cortadas++
        await ruta.fetch().catch(() => null)
        await ruta.abort('failed')
      })
      await a.pagina.locator('[data-registrar-orden]').click()
      await a.pagina.getByText(/No llegó la respuesta/).first().waitFor({ timeout: 60000 })
      await a.pagina.unroute('**/ordenes/nueva**')
      const [r] = await consulta('select orden_id, estado::text from public.garantia_reclamos where id = $1', [rg.id])
      comprobar(cortadas === 1 && r?.estado === 'CON_OT' && Boolean(r.orden_id), `[reclamo, sin respuesta] la OT sí quedó y el reclamo ${rg.numero} ya la tiene (${r?.estado})`)
      // Aquí la base contesta tarde y la persona ya escribe: el aviso no le quita el cursor.
      await a.pagina.route('**/ordenes/nueva**', async (ruta) => {
        const pedido = ruta.request()
        if (pedido.method() === 'POST' && pedido.headers()['next-action']) await new Promise((listo) => setTimeout(listo, 5000))
        return ruta.continue()
      })
      await a.pagina.reload({ waitUntil: 'load' })
      await a.pagina.locator('#descripcion').click()
      await a.pagina.locator('#descripcion').pressSequentially('sigo escribiendo', { delay: 60 })
      const aviso = a.pagina.locator('[data-envio-anterior]')
      const dicho = await aviso.waitFor({ timeout: 30000 }).then(() => true, () => false)
      await a.pagina.unroute('**/ordenes/nueva**')
      comprobar(dicho, '[reclamo, sin respuesta] al recargar, la pantalla dice que la OT que se envió antes sí quedó')
      if (dicho) {
        const texto = await aviso.innerText()
        comprobar(texto.includes(esperado) && (await aviso.locator(`a[href="/ordenes/${r.orden_id}"]`).count()) === 1, `[reclamo, sin respuesta] con su número y su enlace («${texto.trim()}»)`)
        const donde = await aviso.evaluate((e) => {
          const c = e.getBoundingClientRect()
          return { arriba: Math.round(c.top), abajo: Math.round(c.bottom), alto: window.innerHeight, cursor: document.activeElement?.id ?? '' }
        })
        comprobar(donde.cursor === 'descripcion', `[reclamo, sin respuesta] a quien ya escribía no le quita el cursor (está en «${donde.cursor}»)`)
        comprobar(donde.arriba >= 56 && donde.abajo <= donde.alto, `[reclamo, sin respuesta] y el aviso queda a la vista (de ${donde.arriba} a ${donde.abajo} px de ${donde.alto})`)
      }
      comprobar((await a.pagina.locator('[data-reclamo-sin-efecto]').count()) === 0, '[reclamo, sin respuesta] y no dice «esta orden nace sin él», que invitaba a registrarla otra vez')
      const deEseReclamo = await consulta(
        `select o.numero from public.ordenes_trabajo o where o.tipo_trabajo = 'GARANTIA' and o.unidad_id = $1 and o.creado_en >= $2::timestamptz`,
        [rg.unidad_id, inicio],
      )
      comprobar(deEseReclamo.length === 1, `[reclamo, sin respuesta] hay una sola OT de garantía de esa unidad (${deEseReclamo.map((x) => x.numero).join(', ')})`)
      comprobar(a.errores.filter((e) => !/Failed to fetch|ERR_FAILED|Failed to load resource/i.test(e)).length === 0, `[reclamo, sin respuesta] sin otros errores de consola (${a.errores.join(' | ')})`)
      await a.contexto.close()
    }
  }

  // 10. Desde un reclamo, sin respuesta y sin recargar: se cambia la descripción y se vuelve a
  // tocar. Dice que ya había quedado y que lo cambiado no se guardó.
  {
    const rg = await sembrarReclamo(`Gotea el sello del cilindro de levante, prueba del banco ${sello}`)
    if (!rg) {
      console.log('  (sin unidad libre para sembrar un reclamo: el paso 10 no corrió)')
    } else {
      const a = await entrar(ADMINISTRACION, MONITOR)
      await a.pagina.goto(`${BASE}/ordenes/nueva?reclamo=${rg.id}`, { waitUntil: 'networkidle' })
      await a.pagina.locator('[data-desde-el-reclamo]').waitFor({ timeout: 30000 })
      let cortadas = 0
      await a.pagina.route('**/ordenes/nueva**', async (ruta) => {
        const pedido = ruta.request()
        if (pedido.method() !== 'POST' || !pedido.headers()['next-action'] || cortadas > 0) return ruta.continue()
        cortadas++
        await ruta.fetch().catch(() => null)
        await ruta.abort('failed')
      })
      await a.pagina.locator('[data-registrar-orden]').click()
      await a.pagina.getByText(/No llegó la respuesta/).first().waitFor({ timeout: 60000 })
      await a.pagina.unroute('**/ordenes/nueva**')
      const [antes] = await consulta('select o.id, o.numero, o.descripcion from public.garantia_reclamos r join public.ordenes_trabajo o on o.id = r.orden_id where r.id = $1', [rg.id])
      await a.pagina.locator('#descripcion').fill(`${antes?.descripcion ?? ''} CAMBIADA DESPUÉS ${sello}`)
      await a.pagina.locator('[data-registrar-orden]').click()
      await a.pagina.locator('[data-ya-quedo]').waitFor({ timeout: 60000 })
      const dicho = (await a.pagina.locator('[data-ya-quedo]').innerText()).trim()
      comprobar(
        dicho.includes(`La OT ${antes?.numero} ya había quedado registrada la primera vez`) && dicho.includes(rg.numero) && dicho.includes('si cambiaste algo después, no se guardó'),
        `[reclamo, otro toque] dice que ya había quedado, enlazada al reclamo, y que lo cambiado no se guardó («${dicho}»)`,
      )
      const [despues] = await consulta('select descripcion from public.ordenes_trabajo where id = $1', [antes?.id])
      const deEseReclamo = await consulta(`select 1 from public.ordenes_trabajo o where o.tipo_trabajo = 'GARANTIA' and o.unidad_id = $1 and o.creado_en >= $2::timestamptz`, [rg.unidad_id, inicio])
      comprobar(deEseReclamo.length === 1 && despues?.descripcion === antes?.descripcion, '[reclamo, otro toque] y es cierto: una sola OT, con la descripción de la primera vez')
      await a.contexto.close()
    }
  }

  // 11. El PDF de la OT hecha en el sistema cambia solo con «Corregir la ficha»; la subida en
  // papel conserva «Cambiar el PDF».
  {
    const [delSistema] = await consulta(
      `select o.id, o.numero from public.ordenes_trabajo o join public.ot_emitidas_en_sistema e on e.orden_id = o.id
        where o.cotizacion_pdf_id is null and o.estado = 'BORRADOR' and o.creado_en >= $1::timestamptz order by o.creado_en limit 1`,
      [inicio],
    )
    const [enPapel] = await consulta(
      `select o.id, o.numero from public.ordenes_trabajo o
        where o.cotizacion_pdf_id is null and o.estado = 'BORRADOR' and o.creado_en >= $1::timestamptz
          and not exists (select 1 from public.ot_emitidas_en_sistema e where e.orden_id = o.id)
          and exists (select 1 from public.ot_adjuntos a where a.orden_id = o.id and a.tipo = 'ORDEN') order by o.creado_en limit 1`,
      [inicio],
    )
    const a = await entrar(ADMINISTRACION, MONITOR)
    const cambiar = a.pagina.getByRole('button', { name: 'Cambiar el PDF' })
    if (delSistema) {
      await a.pagina.goto(`${BASE}/ordenes/${delSistema.id}`, { waitUntil: 'networkidle' })
      await a.pagina.getByText(`MW-OT-${delSistema.numero}.pdf`).first().waitFor({ timeout: 30000 })
      comprobar((await cambiar.count()) === 0, `[PDF] la OT ${delSistema.numero}, hecha en el sistema, no ofrece «Cambiar el PDF»`)
      comprobar((await a.pagina.locator('a[href$="/corregir-ficha"]').count()) >= 1, '[PDF] y sí «Corregir la ficha»')
      // Por fuera de la pantalla tampoco entra: lo rechaza la base, con la sesión de Administración.
      const rechazo = await comoCuenta(
        ADMINISTRACION,
        `insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
         select $1, 'ORDEN', 'otro-papel.pdf', a.ruta_storage, 'application/pdf', 2048, public.usuario_actual()
           from public.ot_adjuntos a where a.orden_id = $1 and a.tipo = 'ORDEN' limit 1 returning id`,
        [delSistema.id],
      ).then((filas) => `entró (${filas.length} fila)`, (e) => e.message)
      comprobar(/lo arma el sistema con su ficha/.test(rechazo), `[PDF] y la base rechaza el PDF suelto: ${rechazo}`)
    } else comprobar(false, '[PDF] no quedó ninguna OT hecha en el sistema para mirar')
    if (enPapel) {
      await a.pagina.goto(`${BASE}/ordenes/${enPapel.id}`, { waitUntil: 'networkidle' })
      const sigue = await cambiar.first().waitFor({ timeout: 30000 }).then(() => true, () => false)
      comprobar(sigue, `[PDF] la OT ${enPapel.numero}, subida en papel, conserva «Cambiar el PDF»`)
    } else comprobar(false, '[PDF] no quedó ninguna OT subida en papel para mirar')
    comprobar(a.errores.length === 0, `[PDF] sin errores de consola (${a.errores.join(' | ')})`)
    await a.contexto.close()
  }
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} FALLAS` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
