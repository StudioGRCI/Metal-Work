// «Cambiar de cliente» por intercambio entre dos OT (migración 20261227100000;
// plan de las OT en el sistema, entrega 3, parte 2), con clic real a 1440 y a 390:
//   * Ventas sube dos ventas de la misma carrocería, Gerencia las aprueba y
//     Administración carga sus dos OT, emitidas en el sistema (por SQL, con la
//     cuenta de cada puesto);
//   * Administración abre «Cambiar de cliente» en la OT de A, elige
//     «Intercambiar con otra OT», elige la OT de B y confirma: cada OT conserva
//     su número y su código, pasa al cliente de la otra con su venta y su
//     fecha, y las dos rehacen su PDF;
//   * cada persona recibe un solo aviso; Almacén marca «Enterado» una vez y vale
//     para las dos OT;
//   * Ventas no tiene el botón; la OT con liberación no se ofrece y la ventana
//     dice por qué;
//   * nada se sale de costado y no hay errores de consola.
// Uso: BANCO_CLAVE=… [CAPTURAS=…] node herramientas/banco/probar-intercambio-de-unidades.mjs
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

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
const otA = (await uno('select gen_random_uuid() as id')).id
const otB = (await uno('select gen_random_uuid() as id')).id
const numeroA = `6${n}-2026`
const numeroB = `7${n}-2026`
const codigoA = `TA-26/${n}`
const codigoB = `AJ-26/${n}`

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
for (const [cot, ot, codigo, numero] of [[cotA, otA, codigoA, `5${n}`], [cotB, otB, codigoB, `8${n}`]]) {
  await base.query(`insert into storage.objects (bucket_id, name, owner_id, metadata)
                    values ('adjuntos-ot', 'ot/' || $1::text || '/orden.pdf', $2, '{"mimetype": "application/pdf", "size": 100}')
                    on conflict do nothing`, [ot, oficina])
  await como(oficina,
    `select public.cargar_codigo_y_ot_de_cotizacion($1::uuid, $2::uuid, $3, $4, 'SEMIRREMOLQUE',
            (now() at time zone 'America/Lima')::date + $5::int, 'ot/' || $2::text || '/orden.pdf', 'orden.pdf', 100)`,
    [cot, ot, codigo, numero, ot === otA ? 60 : 20])
  // Como la deja «Crear OT» en el sistema: su PDF lo arma el sistema, y el
  // intercambio tiene que rehacer el de las dos.
  await base.query(`insert into public.ot_ficha_tecnica (orden_id, seccion, orden_seccion, orden_linea, etiqueta, detalle)
                    values ($1::uuid, 'ESTRUCTURA', 0, 0, 'CHASIS', 'Bastidor de acero estructural')`, [ot])
  await base.query(`insert into public.ot_emitidas_en_sistema (orden_id, emitida_por) values ($1::uuid, $2::uuid)`, [ot, oficina])
}
await base.query('commit')
// La lista de cotizaciones lee las 200 más nuevas: las de prueba no tapan a las demás.
await base.query(`set session_replication_role = replica;
                  update public.cotizaciones_pdf set creado_en = creado_en - interval '2 days' where id in ($1, $2);
                  set session_replication_role = origin;`.replace(/\$1/, `'${cotA}'`).replace(/\$2/, `'${cotB}'`))
const ota = await uno(`select numero, fecha_entrega_comprometida::text as fecha from public.ordenes_trabajo where id = $1`, [otA])
const otb = await uno(`select numero, fecha_entrega_comprometida::text as fecha from public.ordenes_trabajo where id = $1`, [otB])
console.log(`OT ${ota.numero} (${codigoA}) de ${clienteA.razon_social} se intercambia con la OT ${otb.numero} (${codigoB}) de ${clienteB.razon_social}.`)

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

// 1. Administración, en el teléfono: la ventana del intercambio llena, sin enviarla --
{
  const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', TELEFONO)
  await pagina.goto(`${BASE}/ordenes/${otA}`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-cambiar-cliente]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor({ timeout: 15000 })
  comprobar((await ventana.locator('[data-camino]').count()) === 2, '[Administración 390] la ventana ofrece los dos caminos')
  await ventana.locator('[data-camino="intercambio"]').check()
  const opciones = limpio(await ventana.locator('#cambio-otra').innerText())
  comprobar(opciones.includes(`${otb.numero} · ${clienteB.razon_social} · código ${codigoB}`), '[Administración 390] la OT del otro cliente está para elegir, con su código')
  comprobar(!opciones.includes(ota.numero), '[Administración 390] la misma OT no se ofrece')
  await ventana.locator('#cambio-otra').selectOption(otB)
  comprobar(await ventana.locator('#cambio-fecha').inputValue() === otb.fecha && await ventana.locator('#cambio-fecha-otra').inputValue() === ota.fecha,
    '[Administración 390] cada fecha arranca con la que tenía la otra OT')
  // En el teléfono la lista corta el código y el avance: van en la ficha de la OT elegida.
  const ficha = limpio(await ventana.locator('[data-ot-elegida]').innerText().catch(() => ''))
  comprobar(ficha.includes(clienteB.razon_social) && ficha.includes(codigoB) && /AVANCE/i.test(ficha) && /Esta OT/.test(ficha),
    `[Administración 390] la ficha de la OT elegida dice cliente, código y el avance de las dos: «${ficha.slice(0, 160)}»`)
  await ventana.locator('#cambio-motivo').fill('Agroindustrias la necesita antes; Transportes Andinos acepta la que va más atrás.')
  comprobar((await ventana.getByText(/[Ss]e mueven juntas o ninguna/).count()) === 1, '[Administración 390] la confirmación dice que se mueven juntas o ninguna')
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await pagina.screenshot({ path: `${CAPTURAS}/intercambio-ventana-390.png` })
  comprobar((await seSaleDeCostado(pagina)) <= 1, '[Administración 390] nada se sale de costado')
  comprobar(errores.length === 0, `[Administración 390] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 2. Administración, en el monitor: intercambia -------------------------------------
let cambioA
let cambioB
{
  const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', MONITOR)
  await pagina.goto(`${BASE}/ordenes/${otA}`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-cambiar-cliente]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor({ timeout: 15000 })
  await ventana.locator('[data-camino="intercambio"]').check()
  await ventana.locator('#cambio-otra').selectOption(otB)
  await ventana.locator('#cambio-motivo').fill('Agroindustrias la necesita antes; Transportes Andinos acepta la que va más atrás.')
  await ventana.locator('input[name="confirmar"]').check()
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await pagina.screenshot({ path: `${CAPTURAS}/intercambio-ventana-1440.png` })
  await ventana.getByRole('button', { name: 'Intercambiar y avisar' }).click()
  await pagina.getByText(/Unidades intercambiadas/).waitFor({ timeout: 60000 }).catch(() => {})
  const dice = limpio(await pagina.locator('[role="status"]').filter({ hasText: 'intercambiadas' }).first().innerText().catch(() => ''))
  comprobar(dice.startsWith('Unidades intercambiadas. Todas las áreas recibieron el aviso.'), `[Administración] el intercambio entra y lo dice: «${dice}»`)

  const a = await uno(`select o.cliente_id, o.cotizacion_pdf_id, o.numero, o.fecha_entrega_comprometida::text as fecha, u.codigo_interno, u.cliente_id as de_unidad
                         from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = $1`, [otA])
  const b = await uno(`select o.cliente_id, o.cotizacion_pdf_id, o.numero, o.fecha_entrega_comprometida::text as fecha, u.codigo_interno, u.cliente_id as de_unidad
                         from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = $1`, [otB])
  comprobar(a.cliente_id === clienteB.id && a.de_unidad === clienteB.id && a.cotizacion_pdf_id === cotB && a.numero === ota.numero && a.codigo_interno === codigoA
    && a.fecha === otb.fecha, `[base] la OT ${ota.numero} es ahora de ${clienteB.razon_social}, con su venta, su mismo número y su código`)
  comprobar(b.cliente_id === clienteA.id && b.de_unidad === clienteA.id && b.cotizacion_pdf_id === cotA && b.numero === otb.numero && b.codigo_interno === codigoB
    && b.fecha === ota.fecha, `[base] la OT ${otb.numero} es ahora de ${clienteA.razon_social}, con su venta, su mismo número y su código`)
  cambioA = await uno(`select id, pareja_id, pdf_adjunto_id from public.ot_cambios_de_cliente where orden_id = $1 and tipo = 'INTERCAMBIO'`, [otA])
  cambioB = await uno(`select id, pareja_id, pdf_adjunto_id from public.ot_cambios_de_cliente where orden_id = $1 and tipo = 'INTERCAMBIO'`, [otB])
  comprobar(Boolean(cambioA && cambioB && cambioA.pareja_id === cambioB.id && cambioB.pareja_id === cambioA.id), '[base] quedan los dos cambios del intercambio, uno con el otro')
  comprobar(Boolean(cambioA?.pdf_adjunto_id && cambioB?.pdf_adjunto_id), '[base] las dos OT emitidas en el sistema rehicieron su PDF con el cliente nuevo')
  const avisos = await uno(`select count(*)::int as n, count(distinct usuario_id)::int as personas,
                                   count(*) filter (where origen_id = $2)::int as de_b
                              from public.notificaciones where origen_tabla = 'ot_cambios_de_cliente' and origen_id in ($1, $2)`, [cambioA?.id, cambioB?.id])
  comprobar(avisos.n > 0 && avisos.n === avisos.personas && avisos.de_b === 0, `[base] un solo aviso por persona (${avisos.n} personas)`)

  await pagina.goto(`${BASE}/ordenes/${otA}`, { waitUntil: 'networkidle' })
  const franja = limpio(await pagina.locator('[data-franja-cambio-de-cliente]').first().innerText().catch(() => ''))
  comprobar(franja.includes(`intercambio con la OT ${otb.numero}`) && franja.includes(clienteB.razon_social) && franja.includes(clienteA.razon_social), `[Administración] la franja de la OT ${ota.numero} dice el intercambio: «${franja.slice(0, 160)}»`)
  await capturar(pagina, 'intercambio-ot-1440', '[data-franja-cambio-de-cliente]')
  comprobar((await seSaleDeCostado(pagina)) <= 1, '[Administración] nada se sale de costado')
  comprobar(errores.length === 0, `[Administración] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 3. Almacén marca «Enterado» una vez y vale para las dos OT -------------------------
{
  const { pagina, contexto, errores } = await entrar('almacen.local@metalwork.test', TELEFONO)
  await pagina.goto(`${BASE}/avisos/cambio-de-cliente/${cambioA.id}`, { waitUntil: 'networkidle' })
  const titulo = limpio(await pagina.locator('h1').first().innerText())
  comprobar(titulo === `Las OT ${ota.numero} y ${otb.numero} intercambiaron sus unidades`, `[Almacén 390] el aviso dice que es un intercambio: «${titulo}»`)
  const aviso = limpio(await pagina.locator('[data-aviso-del-cambio]').first().innerText())
  comprobar(aviso.includes(`intercambió las unidades de las OT ${ota.numero}`) && aviso.includes(otb.numero), '[Almacén 390] el aviso nombra las dos OT')
  comprobar((await pagina.getByRole('link', { name: `Ver el de la OT ${otb.numero}` }).count()) === 1,
    '[Almacén 390] desde el cambio de una OT se llega al de la otra')
  await capturar(pagina, 'intercambio-aviso-390')
  await pagina.locator('[data-marcar-enterado]').first().click()
  await pagina.locator('[data-enterado]').first().waitFor({ timeout: 30000 }).catch(() => {})
  const marcadas = await uno(`select count(*)::int as n from public.ot_cambio_de_cliente_frentes f
                               join public.usuarios u on u.id = f.enterado_por
                              where f.cambio_id in ($1, $2) and u.correo = 'almacen.local@metalwork.test'`, [cambioA.id, cambioB.id])
  comprobar(marcadas.n === 2, '[base] el «Enterado» de Almacén quedó en las dos OT')
  await pagina.goto(`${BASE}/avisos/cambio-de-cliente/${cambioB.id}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-marcar-enterado]').count()) === 0, `[Almacén 390] la OT ${otb.numero} ya no le pide «Enterado»`)
  comprobar((await seSaleDeCostado(pagina)) <= 1, '[Almacén 390] nada se sale de costado')
  comprobar(errores.length === 0, `[Almacén 390] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
  await contexto.close()
}

// 4. Ventas no cambia el cliente ------------------------------------------------------
{
  const { pagina, contexto } = await entrar('ventas.local@metalwork.test', MONITOR)
  await pagina.goto(`${BASE}/ordenes/${otB}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-cambiar-cliente]').count()) === 0, '[Ventas] no tiene «Cambiar de cliente»')
  await contexto.close()
}

// 5. Lo que traba la otra OT se dice en la lista, con su porqué ------------------------
{
  // La OT de B (ahora de A) con una liberación de Tesorería: no se ofrece para otro intercambio.
  await base.query(`set session_replication_role = replica`)
  await base.query(`insert into public.liberaciones_tesoreria (id, orden_id, liberado_por) values (gen_random_uuid(), $1, $2)`, [otB, oficina])
  await base.query(`set session_replication_role = origin`)
  const { pagina, contexto } = await entrar('administracion.local@metalwork.test', MONITOR)
  await pagina.goto(`${BASE}/ordenes/${otA}`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-cambiar-cliente]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor({ timeout: 15000 })
  await ventana.locator('[data-camino="intercambio"]').check()
  const libres = (await ventana.locator('#cambio-otra option').allInnerTexts()).map(limpio)
  comprobar(!libres.some((t) => t.startsWith(otb.numero)), `[Administración] la OT ${otb.numero}, con liberación, no se ofrece`)
  const trabadas = ventana.locator('[data-ots-trabadas]')
  if (await trabadas.locator('summary').count()) await trabadas.locator('summary').click()
  const porque = limpio(await trabadas.innerText().catch(() => ''))
  comprobar(porque.includes(otb.numero) && porque.includes('liberación'), '[Administración] la ventana dice por qué no se ofrece')
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await pagina.screenshot({ path: `${CAPTURAS}/intercambio-trabada-1440.png` })
  await contexto.close()
  await base.query(`set session_replication_role = replica`)
  await base.query(`delete from public.liberaciones_tesoreria where orden_id = $1`, [otB])
  await base.query(`set session_replication_role = origin`)
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.log(`\n${fallas.length} fallan.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
