// «Cambiar de cliente» con aviso a todas las áreas (migración 20261226200000;
// plan de las OT en el sistema, entrega 3, parte 1), con clic real a 1440 y a 390:
//   * Ventas sube dos ventas de la misma carrocería, Gerencia las aprueba y
//     Administración carga la OT de la primera (por SQL, con la cuenta de cada puesto);
//   * Administración abre «Cambiar de cliente» en la OT, elige la venta del otro
//     cliente, pone la fecha y el motivo, y confirma: la OT conserva su número y
//     su código, pasa al cliente nuevo y la franja sale en la cabecera;
//   * «Editar OT» ya no cambia el cliente;
//   * Almacén (Seguimiento por código), Requerimientos (Gasto por código) y el
//     Tramitador (la página del aviso) ven la franja y marcan «Enterado»;
//   * Administración ve quién se alineó y quién falta; Portería no abre el aviso;
//   * de Ventas se alinea quien vendió (su nombre en la lista);
//   * si la unidad vuelve a cambiar, el aviso viejo ya no pide «Enterado» y
//     lleva al cambio vigente, y la franja pide el del nuevo;
//   * lo que traba el cambio (la unidad en otra OT viva, o ya facturada hasta que
//     Contabilidad anula la factura) se dice al abrir la
//     ventana, y la OT sin carrocería no ofrece el botón;
//   * nada se sale de costado y no hay errores de consola.
// Uso: BANCO_CLAVE=… [CAPTURAS=…] node herramientas/banco/probar-cambio-de-cliente.mjs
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
const uno = async (sql, valores = []) => (await base.query(sql, valores)).rows[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const MONITOR = { width: 1440, height: 900 }
const TELEFONO = { width: 390, height: 844 }

// 0. Las dos ventas y la OT de la primera, cada paso con la cuenta de su puesto --
const idDe = async (correo) => (await uno('select id from public.usuarios where correo = $1', [correo])).id
const ventas = await idDe('ventas.local@metalwork.test')
const gerencia = await idDe('gerencia.local@metalwork.test')
const oficina = await idDe('administracion.local@metalwork.test')
const clienteA = await uno(`select id, razon_social from public.clientes where razon_social = 'TRANSPORTES ANDINOS S.A.C.'`)
const clienteB = await uno(`select id, razon_social from public.clientes where razon_social = 'AGROINDUSTRIAS LA JOYA S.A.'`)
const carroceria = (await uno(`select id from public.tipos_carroceria where activo order by orden_secuencia, id limit 1`)).id
if (!clienteA || !clienteB) throw new Error('El banco no tiene los clientes de la demostración.')

const n = String(Date.now()).slice(-3)
const cotA = (await uno('select gen_random_uuid() as id')).id
const cotB = (await uno('select gen_random_uuid() as id')).id
const ot = (await uno('select gen_random_uuid() as id')).id
const numeroA = `6${n}-2026`
const numeroB = `7${n}-2026`
const numeroOt = `5${n}`
const codigo = `TA-26/${n}`

async function como(usuario, sql, valores = []) {
  await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                           set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [usuario])
  await base.query('set local role authenticated')
  const r = await base.query(sql, valores)
  await base.query('reset role')
  return r.rows
}

await base.query('begin')
await como(ventas,
  `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type,
                                        tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
   values ($1::uuid, $2, $3::uuid, $4::uuid, 'cotizacion.pdf', 'cot/' || $1::text || '/cotizacion.pdf', 'application/pdf', 120, $5::uuid, 98000, 'PEN', 1),
          ($6::uuid, $7, $8::uuid, $4::uuid, 'cotizacion.pdf', 'cot/' || $6::text || '/cotizacion.pdf', 'application/pdf', 120, $5::uuid, 99500, 'PEN', 1)`,
  [cotA, numeroA, clienteA.id, carroceria, ventas, cotB, numeroB, clienteB.id])
await como(gerencia, `update public.cotizaciones_pdf set estado = 'APROBADA' where id in ($1, $2)`, [cotA, cotB])
await base.query(`insert into storage.objects (bucket_id, name, owner_id, metadata)
                  values ('adjuntos-ot', 'ot/' || $1::text || '/orden.pdf', $2, '{"mimetype": "application/pdf", "size": 100}')
                  on conflict do nothing`, [ot, oficina])
await como(oficina,
  `select public.cargar_codigo_y_ot_de_cotizacion($1::uuid, $2::uuid, $3, $4, 'SEMIRREMOLQUE',
          (now() at time zone 'America/Lima')::date + 30, 'ot/' || $2::text || '/orden.pdf', 'orden.pdf', 100)`,
  [cotA, ot, codigo, numeroOt])
// Como la deja «Crear OT» en el sistema (su ficha y su marca de emitida): su
// PDF lo arma el sistema, y el cambio de cliente tiene que rehacerlo. La
// emisión de verdad la prueban sus propios recorridos.
await base.query(`insert into public.ot_ficha_tecnica (orden_id, seccion, orden_seccion, orden_linea, etiqueta, detalle)
                  values ($1::uuid, 'ESTRUCTURA', 0, 0, 'CHASIS', 'Bastidor de acero estructural')`, [ot])
await base.query(`insert into public.ot_emitidas_en_sistema (orden_id, emitida_por) values ($1::uuid, $2::uuid)`, [ot, oficina])
await base.query('commit')
const laOt = await uno(`select numero from public.ordenes_trabajo where id = $1`, [ot])
console.log(`OT ${laOt.numero} (${codigo}) de ${clienteA.razon_social}, venta ${numeroA}; pasa a ${clienteB.razon_social}, venta ${numeroB}.`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, viewport) {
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
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => {})
  return { pagina, contexto, errores }
}

async function capturar(pagina, nombre, selector = null) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  if (selector) {
    await pagina.locator(selector).first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90))
  } else {
    await pagina.evaluate(() => window.scrollTo(0, 0))
  }
  await pagina.waitForTimeout(250)
  await pagina.screenshot({ path: `${CAPTURAS}/${nombre}.png` })
}

const seSaleDeCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

// 1. Administración, en el teléfono: la ventana llena, sin enviarla ------------
{
  const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', TELEFONO)
  await pagina.goto(`${BASE}/ordenes/${ot}`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-cambiar-cliente]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor({ timeout: 15000 })
  const opciones = limpio(await ventana.locator('#cambio-venta').innerText())
  comprobar(opciones.includes(`${numeroB} · ${clienteB.razon_social}`), '[Administración 390] la venta del otro cliente está para elegir')
  comprobar(!opciones.includes(numeroA), '[Administración 390] su propia venta no se ofrece')
  await ventana.locator('#cambio-venta').selectOption(cotB)
  await ventana.locator('#cambio-motivo').fill('Agroindustrias la necesita antes; Transportes Andinos acepta esperar la siguiente.')
  comprobar((await ventana.getByText(/sigue vigente y espera su nueva OT/).count()) === 1, '[Administración 390] la confirmación dice que la venta de antes sigue viva')
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await pagina.screenshot({ path: `${CAPTURAS}/cambio-cliente-ventana-390.png` })
  comprobar((await seSaleDeCostado(pagina)) <= 1, '[Administración 390] nada se sale de costado')
  comprobar(errores.length === 0, `[Administración 390] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 2. Administración, en el monitor: cambia de cliente ---------------------------
let cambio
{
  const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', MONITOR)
  await pagina.goto(`${BASE}/ordenes/${ot}`, { waitUntil: 'networkidle' })
  // «Editar OT» ya no cambia el cliente.
  await pagina.getByRole('button', { name: 'Editar OT', exact: true }).click()
  await pagina.getByRole('dialog').waitFor({ timeout: 15000 })
  comprobar((await pagina.locator('#editar-cotizacion').count()) === 0, '[Administración] «Editar OT» ya no cambia el cliente')
  await pagina.keyboard.press('Escape')
  await pagina.getByRole('dialog').waitFor({ state: 'detached', timeout: 10000 })

  await pagina.locator('[data-cambiar-cliente]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor({ timeout: 15000 })
  await ventana.locator('#cambio-venta').selectOption(cotB)
  const fecha = (await uno(`select to_char((now() at time zone 'America/Lima')::date + 12, 'YYYY-MM-DD') as f`)).f
  await ventana.locator('#cambio-fecha').fill(fecha)
  await ventana.locator('#cambio-motivo').fill('Agroindustrias la necesita antes; Transportes Andinos acepta esperar la siguiente.')
  await ventana.locator('input[name="confirmar"]').check()
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await pagina.screenshot({ path: `${CAPTURAS}/cambio-cliente-ventana-1440.png` })
  await ventana.getByRole('button', { name: 'Cambiar de cliente y avisar' }).click()
  await pagina.locator('[data-franja-cambio-de-cliente="pendiente"]').waitFor({ timeout: 30000 })
  await ventana.waitFor({ state: 'detached', timeout: 15000 })

  const o = await uno(`select o.numero, o.cliente_id, o.cotizacion_pdf_id, o.fecha_entrega_comprometida::text as fecha, u.codigo_interno
                         from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = $1`, [ot])
  comprobar(o.numero === laOt.numero && o.codigo_interno === codigo, '[base] la OT conserva su número y su código')
  comprobar(o.cliente_id === clienteB.id && o.cotizacion_pdf_id === cotB && o.fecha === fecha, '[base] la OT pasó al cliente nuevo, con su venta y su fecha')
  cambio = await uno(`select id, aviso from public.ot_cambios_de_cliente where orden_id = $1 order by creado_en desc limit 1`, [ot])
  comprobar(Boolean(cambio), '[base] el cambio quedó anotado')
  const avisos = await uno(`select count(*)::int as n from public.notificaciones where origen_id = $1`, [cambio.id])
  comprobar(avisos.n >= 8, `[base] el aviso llegó a ${avisos.n} personas`)
  const franja = limpio(await pagina.locator('[data-franja-cambio-de-cliente]').innerText())
  comprobar(franja.includes(`la unidad es de ${clienteB.razon_social} (antes, ${clienteA.razon_social})`) && /0 de \d+ áreas se alinearon/.test(franja)
    && (await pagina.locator('[data-franja-cambio-de-cliente] [data-aviso-del-cambio]').count()) === 0,
    `[Administración] a quien avisó, la franja corta: el cambio y cuántas se alinearon («${franja}»)`)
  // El PDF de la OT emitida en el sistema sale con el cliente y la fecha nuevos.
  const pdf = await uno(`select a.ruta_storage, c.pdf_adjunto_id, f.version
                           from public.ot_cambios_de_cliente c
                           left join public.ot_adjuntos a on a.id = c.pdf_adjunto_id
                           left join public.ot_ficha_correcciones f on f.adjunto_id = c.pdf_adjunto_id
                          where c.orden_id = $1 order by c.creado_en desc limit 1`, [ot])
  comprobar(Boolean(pdf?.pdf_adjunto_id) && pdf.version === 2, `[base] el PDF de la OT quedó como su versión 2 (${pdf?.version})`)
  let textoPdf = ''
  try { textoPdf = execFileSync('pdftotext', ['-layout', join(ARCHIVOS, 'adjuntos-ot', pdf.ruta_storage), '-']).toString() } catch { textoPdf = '' }
  const [aa, mm, dd] = fecha.split('-')
  comprobar(textoPdf.includes(clienteB.razon_social) && !textoPdf.includes(clienteA.razon_social) && textoPdf.includes(`${dd}/${mm}/${aa}`),
    '[PDF] dice el cliente nuevo y su fecha de entrega, no el de antes')
  comprobar((await pagina.locator('[data-pdf-del-cambio-pendiente]').count()) === 0, '[Administración] la franja no pide rehacer el PDF')
  comprobar((await pagina.locator('[data-marcar-enterado]').count()) === 0, '[Administración] no marca «Enterado»: es quien avisó')
  await capturar(pagina, 'cambio-cliente-ot-1440')
  comprobar((await seSaleDeCostado(pagina)) <= 1, '[Administración 1440] nada se sale de costado')
  comprobar(errores.length === 0, `[Administración 1440] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}
{
  const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', TELEFONO)
  await pagina.goto(`${BASE}/ordenes/${ot}`, { waitUntil: 'networkidle' })
  await capturar(pagina, 'cambio-cliente-ot-390', '[data-franja-cambio-de-cliente]')
  comprobar((await seSaleDeCostado(pagina)) <= 1, '[Administración 390] la OT con su franja no se sale de costado')
  comprobar(errores.length === 0, `[Administración 390] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 3. Cada área marca «Enterado» desde su pantalla -------------------------------
const frenteDe = async (f) => uno(`select enterado_en from public.ot_cambio_de_cliente_frentes where cambio_id = $1 and frente = $2`, [cambio.id, f])
const pantallas = [
  { quien: 'Almacén', correo: 'almacen.local@metalwork.test', frente: 'ALMACEN', ruta: `/seguimiento/codigo?${new URLSearchParams({ codigo })}`, nombre: 'almacen' },
  { quien: 'Requerimientos', correo: 'requerimientos.local@metalwork.test', frente: 'REQUERIMIENTOS', ruta: `/requerimientos/gasto-por-codigo/detalle?${new URLSearchParams({ codigo })}`, nombre: 'requerimientos' },
  { quien: 'Trámites', correo: 'tramitador.local@metalwork.test', frente: 'TRAMITES', ruta: `/avisos/cambio-de-cliente/${cambio.id}`, nombre: 'tramitador' },
]
{
  // «Te toca»: el «Enterado» que falta sale en la portada, con su enlace al cambio.
  const { pagina, contexto } = await entrar('almacen.local@metalwork.test', MONITOR)
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  // El enlace lleva al más antiguo que le falta (en el banco puede haber otros de corridas anteriores).
  const fila = pagina.locator('a[href^="/avisos/cambio-de-cliente/"]', { hasText: '«Enterado» de tu área' })
  comprobar((await fila.count()) === 1, '[Almacén] «Te toca» le recuerda el «Enterado», con su enlace al cambio')
  await capturar(pagina, 'cambio-cliente-te-toca-almacen-1440')
  await contexto.close()
}
for (const p of pantallas) {
  for (const [viewport, tam] of [[TELEFONO, '390'], [MONITOR, '1440']]) {
    const { pagina, contexto, errores } = await entrar(p.correo, viewport)
    await pagina.goto(`${BASE}${p.ruta}`, { waitUntil: 'networkidle' })
    const boton = pagina.locator('[data-marcar-enterado]')
    await boton.waitFor({ timeout: 20000 })
    const texto = limpio(await pagina.locator('main').innerText())
    comprobar(texto.toLowerCase().includes(`de ${clienteA.razon_social} a ${clienteB.razon_social}`.toLowerCase()), `[${p.quien} ${tam}] ve el aviso del cambio`)
    comprobar(!/S\/\s?\d|US\$/.test(texto), `[${p.quien} ${tam}] no ve montos`)
    await capturar(pagina, `cambio-cliente-${p.nombre}-${tam}`, p.ruta.startsWith('/avisos') ? null : '[data-franja-cambio-de-cliente]')
    comprobar((await seSaleDeCostado(pagina)) <= 1, `[${p.quien} ${tam}] nada se sale de costado`)
    if (tam === '1440') {
      await boton.click()
      await boton.waitFor({ state: 'detached', timeout: 20000 })
      comprobar(Boolean((await frenteDe(p.frente))?.enterado_en), `[${p.quien}] su «Enterado» quedó en la base`)
      // Lo dice ahí mismo, con el cursor encima: el botón ya no está.
      const dice = pagina.locator('[data-enterado]')
      await dice.waitFor({ timeout: 10000 }).catch(() => {})
      const conCursor = await pagina.evaluate(() => Boolean(document.activeElement?.closest('[role="status"]')?.querySelector('[data-enterado]')))
      const dijo = limpio(await dice.innerText().catch(() => ''))
      const enUnRenglon = await dice.evaluate((e) => e.getClientRects().length === 1 && e.getBoundingClientRect().height < 30).catch(() => false)
      comprobar(dijo === `Enterado: ${p.quien}.` && conCursor && enUnRenglon,
        `[${p.quien}] dice «${dijo}», en un renglón y con el cursor ahí`)
      if (!p.ruta.startsWith('/avisos')) {
        comprobar((await pagina.locator('[data-franja-cambio-de-cliente] [data-aviso-del-cambio]').count()) === 0,
          `[${p.quien}] ya enterado, la franja queda corta`)
      }
    }
    comprobar(errores.length === 0, `[${p.quien} ${tam}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }
}

// 4. Administración ve quién se alineó y quién falta ------------------------------
for (const [viewport, tam] of [[MONITOR, '1440'], [TELEFONO, '390']]) {
  const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', viewport)
  await pagina.goto(`${BASE}/avisos/cambio-de-cliente/${cambio.id}`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-frentes]').waitFor({ timeout: 20000 })
  for (const f of ['ALMACEN', 'REQUERIMIENTOS', 'TRAMITES'])
    comprobar(limpio(await pagina.locator(`[data-frente="${f}"]`).innerText()).includes('Enterado'), `[Administración ${tam}] ve a ${f} enterado`)
  comprobar(limpio(await pagina.locator('[data-frente="CALIDAD"]').innerText()).includes('Falta'), `[Administración ${tam}] ve que Calidad falta`)
  await capturar(pagina, `cambio-cliente-quien-falta-${tam}`)
  comprobar((await seSaleDeCostado(pagina)) <= 1, `[Administración ${tam}] nada se sale de costado`)
  comprobar(errores.length === 0, `[Administración ${tam}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 5. Portería no abre el aviso ---------------------------------------------------
{
  const { pagina, contexto } = await entrar('porteria.local@metalwork.test', MONITOR)
  await pagina.goto(`${BASE}/avisos/cambio-de-cliente/${cambio.id}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-aviso-del-cambio]').count()) === 0, '[Portería] no abre el aviso del cambio')
  await contexto.close()
}

// 6. De Ventas se alinea quien vendió las dos ventas ----------------------------
{
  const frentes = (await base.query(`select frente, nombre from public.ot_cambio_de_cliente_frentes where cambio_id = $1 and frente like 'VENTAS:%'`, [cambio.id])).rows
  comprobar(frentes.length === 1 && frentes[0].frente === `VENTAS:${ventas}` && frentes[0].nombre.startsWith('Ventas, '),
    `[base] de Ventas se alinea quien vendió (${frentes.map((f) => f.nombre).join(', ')})`)
}

// 7. La unidad vuelve a cambiar: el aviso viejo ya no pide «Enterado» ------------
const cotC = (await uno('select gen_random_uuid() as id')).id
const numeroC = `8${n}-2026`
await base.query('begin')
await como(ventas,
  `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type,
                                        tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
   values ($1::uuid, $2, $3::uuid, $4::uuid, 'cotizacion.pdf', 'cot/' || $1::text || '/cotizacion.pdf', 'application/pdf', 120, $5::uuid, 97000, 'PEN', 1)`,
  [cotC, numeroC, clienteA.id, carroceria, ventas])
await como(gerencia, `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [cotC])
const [segundo] = await como(oficina, `select public.cambiar_cliente_de_la_ot($1, now(), $2, (now() at time zone 'America/Lima')::date + 50,
                                         'Vuelve al primer comprador (banco)') as id`, [ot, cotC])
await base.query('commit')
comprobar(Boolean(segundo?.id), '[base] Administración vuelve a cambiar la unidad de cliente')
for (const [viewport, tam] of [[MONITOR, '1440'], [TELEFONO, '390']]) {
  const { pagina, contexto, errores } = await entrar('calidad.local@metalwork.test', viewport)
  await pagina.goto(`${BASE}/avisos/cambio-de-cliente/${cambio.id}`, { waitUntil: 'networkidle' })
  const yaNo = pagina.locator('[data-cambio-ya-no-vale]')
  await yaNo.waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await yaNo.count()) === 1 && (await pagina.locator('[data-marcar-enterado]').count()) === 0
    && (await yaNo.locator(`a[href="/avisos/cambio-de-cliente/${segundo.id}"]`).count()) === 1,
  `[Calidad ${tam}] el aviso viejo dice que ya no vale, sin «Enterado», y lleva al vigente`)
  comprobar((await pagina.locator('[data-parte="Pasó a"]').count()) === 1 && (await pagina.locator('[data-parte="Cliente ahora"]').count()) === 0, `[Calidad ${tam}] el aviso viejo dice «Pasó a», no «Cliente ahora»`)
  await capturar(pagina, `cambio-cliente-aviso-viejo-${tam}`)
  comprobar((await seSaleDeCostado(pagina)) <= 1, `[Calidad ${tam}] nada se sale de costado`)
  if (tam === '1440') {
    await pagina.locator(`[data-cambio-ya-no-vale] a`).click()
    await pagina.waitForURL((u) => u.pathname.endsWith(segundo.id), { timeout: 20000 }).catch(() => {})
    const boton = pagina.locator('[data-marcar-enterado]')
    await boton.waitFor({ timeout: 20000 }).catch(() => {})
    comprobar((await boton.count()) === 1 && (await pagina.locator('[data-cambio-ya-no-vale]').count()) === 0,
      '[Calidad] el cambio vigente sí pide su «Enterado»')
    await boton.click()
    await boton.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const marcado = await uno(`select enterado_en from public.ot_cambio_de_cliente_frentes where cambio_id = $1 and frente = 'CALIDAD'`, [segundo.id])
    const viejo = await uno(`select enterado_en from public.ot_cambio_de_cliente_frentes where cambio_id = $1 and frente = 'CALIDAD'`, [cambio.id])
    comprobar(Boolean(marcado?.enterado_en) && !viejo?.enterado_en, '[base] Calidad quedó enterada del vigente; el viejo queda como estaba')
  }
  comprobar(errores.length === 0, `[Calidad ${tam}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}
{
  // Almacén, en su pantalla por código: la franja pide el «Enterado» del cambio nuevo.
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test', TELEFONO)
  await pagina.goto(`${BASE}/seguimiento/codigo?${new URLSearchParams({ codigo })}`, { waitUntil: 'networkidle' })
  const franja = pagina.locator('[data-franja-cambio-de-cliente][data-me-toca]')
  await franja.waitFor({ timeout: 20000 }).catch(() => {})
  const texto = limpio(await franja.innerText().catch(() => ''))
  comprobar(texto.includes(`De ${clienteB.razon_social} a ${clienteA.razon_social}`) && !texto.includes('..') && texto.includes('Motivo: Vuelve al primer comprador (banco).')
    && (await franja.locator('[data-marcar-enterado]').count()) === 1,
  `[Almacén 390] la franja pide el «Enterado» del cambio nuevo («${texto.slice(0, 160)}»)`)
  const alto = await franja.evaluate((e) => e.getBoundingClientRect().height).catch(() => 999)
  comprobar(alto <= 250, `[Almacén 390] la franja ámbar mide ${Math.round(alto)} px (antes, 318)`)
  await capturar(pagina, 'cambio-cliente-segundo-almacen-390', '[data-franja-cambio-de-cliente]')
  comprobar(errores.length === 0, `[Almacén 390] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 8. Lo que traba el cambio se dice al abrir la ventana, y la OT sin carrocería no lo ofrece
{
  // La unidad de esta OT también en otra OT viva (una garantía en borrador): el
  // cliente es de la unidad y cambiaría para las dos. Se arma aquí, como la
  // deja el taller, para no depender de lo que dejaron otras corridas.
  const otra = { id: (await uno('select gen_random_uuid() as id')).id, numero: `59${n}-${new Date().getFullYear()}` }
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(`insert into public.ordenes_trabajo
                    select (jsonb_populate_record(null::public.ordenes_trabajo, to_jsonb(o) || jsonb_build_object(
                             'id', $2::uuid, 'numero', $3::text, 'estado', 'BORRADOR', 'cotizacion_pdf_id', null))).*
                      from public.ordenes_trabajo o where o.id = $1`, [ot, otra.id, otra.numero])
  await base.query('commit')
  const conOtra = { id: ot, numero: laOt.numero, otras: otra.numero }
  for (const [viewport, tam] of [[MONITOR, '1440'], [TELEFONO, '390']]) {
    const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', viewport)
    await pagina.goto(`${BASE}/ordenes/${conOtra.id}`, { waitUntil: 'networkidle' })
    await pagina.locator('[data-cambiar-cliente]').click()
    const ventana = pagina.getByRole('dialog')
    await ventana.waitFor({ timeout: 15000 })
    const traba = limpio(await ventana.locator('[data-traba-del-cambio]').innerText().catch(() => ''))
    comprobar(traba.includes(`también está en la OT ${conOtra.otras}`)
      && (await ventana.locator('#cambio-venta, #cambio-motivo').count()) === 0
      && await ventana.getByRole('button', { name: 'Cambiar de cliente y avisar' }).isDisabled(),
    `[Administración ${tam}] la ventana de la OT ${conOtra.numero} dice al abrirse que la unidad está en otra OT, sin campos y sin enviar («${traba.slice(0, 120)}»)`)
    await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
    await pagina.screenshot({ path: `${CAPTURAS}/cambio-cliente-traba-${tam}.png` })
    comprobar((await seSaleDeCostado(pagina)) <= 1, `[Administración ${tam}] nada se sale de costado`)
    comprobar(errores.length === 0, `[Administración ${tam}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }
  // La garantía de prueba se anula, no se borra: es un documento numerado.
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(`update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'OT de prueba del banco (cambio de cliente)'
                     where id = $1`, [otra.id])
  await base.query('commit')

  // Con la unidad ya facturada (DKS, 18/12/2026: «No, Contabilidad anula
  // primero»): Contabilidad registra un adelanto con su cuenta, la ventana lo
  // dice al abrirse; Contabilidad lo anula y la ventana vuelve a pedir los datos.
  const contabilidad = await idDe('contabilidad.local@metalwork.test')
  const factura = { id: (await uno('select gen_random_uuid() as id')).id, numero: `E576-${n}` }
  const rutaFactura = `${factura.id}/${factura.id}.pdf`
  await base.query('begin')
  await base.query(`insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
                    values ('facturas-venta', $1, $2::uuid, $2::text, '{"mimetype": "application/pdf", "size": 100}')`, [rutaFactura, contabilidad])
  await como(contabilidad, `select public.registrar_factura_venta($1, $2, $3, (now() at time zone 'America/Lima')::date,
                              (now() at time zone 'America/Lima')::date + 30, 'PEN', 9000, 'Adelanto 10 %', $4, 'factura.pdf')`,
  [factura.id, cotC, factura.numero, rutaFactura])
  await base.query('commit')
  // El número como lo guardó la base (normaliza el correlativo: «E576-072» queda «E576-72»).
  factura.numero = (await uno('select numero from public.facturas_venta where id = $1', [factura.id])).numero
  const ventanaDeLaOt = async (viewport) => {
    const s = await entrar('administracion.local@metalwork.test', viewport)
    await s.pagina.goto(`${BASE}/ordenes/${ot}`, { waitUntil: 'networkidle' })
    await s.pagina.locator('[data-cambiar-cliente]').click()
    const ventana = s.pagina.getByRole('dialog')
    await ventana.waitFor({ timeout: 15000 })
    return { ...s, ventana }
  }
  for (const [viewport, tam] of [[MONITOR, '1440'], [TELEFONO, '390']]) {
    const { pagina, contexto, errores, ventana } = await ventanaDeLaOt(viewport)
    const traba = limpio(await ventana.locator('[data-traba-del-cambio]').innerText().catch(() => ''))
    comprobar(traba.includes(`facturada a su cliente de ahora (${factura.numero}). Contabilidad anula primero esa factura`)
      && (await ventana.locator('#cambio-venta, #cambio-motivo').count()) === 0
      && await ventana.getByRole('button', { name: 'Cambiar de cliente y avisar' }).isDisabled(),
    `[Administración ${tam}] con la unidad facturada, la ventana lo dice al abrirse y no deja enviar («${traba.slice(0, 130)}»)`)
    await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
    await pagina.screenshot({ path: `${CAPTURAS}/cambio-cliente-factura-${tam}.png` })
    comprobar(errores.length === 0, `[Administración ${tam}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }
  await base.query('begin')
  await como(contabilidad, `select public.anular_factura_venta($1, 'Se anula para pasar la unidad a otro cliente (banco)')`, [factura.id])
  await base.query('commit')
  {
    const { contexto, ventana } = await ventanaDeLaOt(MONITOR)
    comprobar((await ventana.locator('[data-traba-del-cambio]').count()) === 0 && (await ventana.locator('#cambio-motivo, [data-sin-ventas]').count()) >= 1,
      '[Administración] con la factura anulada por Contabilidad, la ventana vuelve a pedir los datos del cambio')
    await contexto.close()
  }

  const sinCarroceria = await uno(`select id, numero from public.ordenes_trabajo
                                    where tipo_carroceria_id is null and cliente_id is not null
                                      and estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA') order by numero limit 1`)
  if (sinCarroceria) {
    const { pagina, contexto } = await entrar('administracion.local@metalwork.test', MONITOR)
    await pagina.goto(`${BASE}/ordenes/${sinCarroceria.id}`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Editar OT', exact: true }).waitFor({ timeout: 20000 }).catch(() => {})
    comprobar((await pagina.getByRole('button', { name: 'Editar OT', exact: true }).count()) === 1
      && (await pagina.locator('[data-cambiar-cliente]').count()) === 0,
    `[Administración] la OT ${sinCarroceria.numero}, sin carrocería, no ofrece «Cambiar de cliente»`)
    await contexto.close()
  }
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.log(`\n${fallas.length} fallan.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
