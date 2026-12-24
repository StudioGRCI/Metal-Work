/**
 * Almacén revisa el material que Logística dio de alta (migración 20261203110000),
 * con clic real y la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Logística da de alta cuatro materiales; Almacén los ve en «Materiales por
 *      revisar» del kardex, en lectura, y el aviso lleva a esa tarjeta.
 *   2. «Corregir» abre los campos; un código que ya tiene otro material se rechaza con su
 *      motivo, el cursor va al aviso y no cambia nada.
 *   3. Corrige nombre, código y unidad y confirma: la base queda con lo corregido, a su nombre.
 *   4. «Confirmar tal cual» deja el material como estaba y lo saca de la bandeja.
 *   5. Con movimientos en el almacén, la unidad queda fija; el nombre y el código se corrigen.
 *   6. «Ya está en el catálogo» une el material al que ya existía: las órdenes pasan a él
 *      y el provisional queda dado de baja.
 *   7. Al confirmar el último, la tarjeta se queda con «Nada por revisar» y el aviso de que
 *      quedó, con el cursor en él.
 *   8. Logística y Administración no ven la tarjeta ni entran al kardex.
 *   9. En el teléfono (390) la tarjeta cabe y se puede usar.
 *
 * Deja en la base solo lo suyo: antes de empezar da por revisados los que otras corridas
 * dejaron pendientes (es la base del banco, nunca la de producción).
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_CHROMIUM.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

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
await base.query('update public.materiales set revision_almacen_pendiente = false where revision_almacen_pendiente')

const sello = Date.now().toString(36).slice(-5).toUpperCase()
const nombreA = `Electrodo revisión ${sello}`
const nombreB = `Guante revisión ${sello}`
const nombreC = `Cinta revisión ${sello}`
const nombreD = `Esmeril angular revisión ${sello}`

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'], ignoreDefaultArgs: ['--hide-scrollbars'] })

async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 600))
  })
  await pagina.goto(`${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await pagina.click('button[type="submit"]')
  await pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 })
  return { pagina, contexto, errores }
}

/** La red quieta, a lo sumo diez segundos: con Next 16 una precarga abandonada la deja «abierta» para siempre. */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})

// --- 0. Logística da de alta cuatro materiales (con su pantalla, como en la vida real) --
// En la unidad que más materiales con existencias tiene: el paso 6 une uno al que ya existía, y
// solo se une a uno de su misma unidad. La primera de la lista (Caja) no tiene ninguno.
const { rows: [unidadConExistencias] } = await base.query(
  `select m.unidad_medida_id as id from public.materiales m join public.v_existencias_materiales v on v.material_id = m.id
    where m.activo and not m.revision_almacen_pendiente group by 1 order by count(*) desc, 1 limit 1`)
if (!unidadConExistencias) throw new Error('El banco no tiene ningún material con existencias: corre preparar.sh.')
const log = await entrar('logistica.local@metalwork.test')
await log.pagina.goto(`${BASE}/compras/ordenes`)
for (const nombre of [nombreA, nombreB, nombreC, nombreD]) {
  await log.pagina.getByRole('button', { name: 'Nuevo material' }).click()
  const v = log.pagina.getByRole('dialog', { name: 'Material nuevo' })
  await v.waitFor()
  await v.getByLabel('Nombre').fill(nombre)
  await v.getByLabel('Categoría').selectOption({ index: 1 })
  await v.getByLabel('Unidad').selectOption(unidadConExistencias.id)
  await v.getByRole('button', { name: 'Dar de alta el material' }).click()
  await v.waitFor({ state: 'detached', timeout: 15000 })
}
const { rows: creados } = await base.query(
  `select id, descripcion, codigo, unidad_medida_id, revision_almacen_pendiente from public.materiales where descripcion = any($1)`,
  [[nombreA, nombreB, nombreC, nombreD]])
comprobar(creados.length === 4 && creados.every((m) => m.revision_almacen_pendiente), 'Logística dejó cuatro materiales por revisar')
const dato = (nombre) => creados.find((m) => m.descripcion === nombre)
const idA = dato(nombreA).id
const idB = dato(nombreB).id
const idC = dato(nombreC).id
const idD = dato(nombreD).id
const codigoB = dato(nombreB).codigo
const { rows: [{ cuantos: avisosAlmacen }] } = await base.query(
  `select count(*)::int as cuantos from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
    where n.origen_id = $1 and u.correo = 'almacen.local@metalwork.test' and n.ruta like '%#materiales-por-revisar'`, [idA])
comprobar(avisosAlmacen === 1, 'el aviso a Almacén lleva a la tarjeta «Materiales por revisar»')

// C ya se movió en el almacén (un saldo inicial); D se une a un material del catálogo de su misma unidad,
// que está en la vista del kardex, y está en una orden de compra viva de Logística.
await base.query(
  `insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock)
   select gen_random_uuid(), 'INGRESO', 2, u.id, $1, 'SALDO_INICIAL', 'PRUEBA-REV', 0 from public.usuarios u where u.correo = 'almacen.local@metalwork.test'`, [idC])
const { rows: [{ codigo: codigoAjeno }] } = await base.query(
  `select codigo from public.materiales where not revision_almacen_pendiente and codigo not like 'PROV-%' limit 1`)
const { rows: [existente] } = await base.query(
  `select m.id, m.descripcion, m.codigo from public.materiales m join public.v_existencias_materiales v on v.material_id = m.id
    where m.activo and not m.revision_almacen_pendiente and m.unidad_medida_id = $1 and m.id <> $2 limit 1`, [dato(nombreD).unidad_medida_id, idD])
comprobar(Boolean(existente), 'hay un material del catálogo en la misma unidad para unir')
const ocPrueba = (await base.query(
  `insert into public.ordenes_compra_materiales (proveedor, referencia, origen, motivo, creado_por, numero)
   select 'Proveedor prueba', 'REF-' || $1::text, 'DIRECTA', 'Compra directa de la prueba de revisión', u.id, 'OC-9' || $1::text || '-MW'
     from public.usuarios u where u.correo = 'logistica.local@metalwork.test' returning id`, [sello])).rows[0].id
await base.query(`insert into public.orden_compra_material_detalles (orden_compra_id, cantidad, material_id) values ($1, 3, $2)`, [ocPrueba, idD])
await log.contexto.close()

// --- 1. Almacén ve la tarjeta, en lectura -----------------------------------------------
const alm = await entrar('almacen.local@metalwork.test')
await alm.pagina.goto(`${BASE}/almacen/kardex#materiales-por-revisar`)
const tarjeta = alm.pagina.locator('#materiales-por-revisar')
await tarjeta.waitFor()
// La captura de Playwright escribe un estilo en los campos (caret-color); si cae antes de que React termine de hidratar, lo ve como un cambio.
await quieta(alm.pagina)
const bloque = (nombre) => tarjeta.locator('section', { has: alm.pagina.getByRole('heading', { name: nombre, exact: true }) })
comprobar((await bloque(nombreA).count()) === 1 && (await bloque(nombreD).count()) === 1, 'Almacén ve los materiales que Logística dio de alta, cada uno en su bloque')
comprobar((await bloque(nombreA).getByRole('textbox').count()) === 0 && (await bloque(nombreA).getByRole('button', { name: 'Confirmar tal cual' }).count()) === 1,
  'cada uno se ve en lectura, con «Confirmar tal cual», «Corregir» y «Ya está en el catálogo»')
await tarjeta.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 76))
await alm.pagina.screenshot({ path: join(CAPTURAS, 'almacen-materiales-por-revisar-1440.png') })

// --- 2. Un código ajeno se rechaza, y el cursor va al aviso -----------------------------------
const bA = bloque(nombreA)
await bA.getByRole('button', { name: 'Corregir' }).click()
comprobar((await bA.getByLabel('Nombre').inputValue()) === nombreA, '«Corregir» abre los campos con el nombre escrito')
await bA.getByRole('textbox', { name: /^Código/ }).fill(codigoAjeno)
await bA.getByRole('button', { name: 'Guardar y confirmar' }).click()
await bA.getByRole('alert').filter({ hasText: 'ya lo tiene otro material' }).waitFor({ timeout: 15000 })
comprobar(await bA.getByRole('alert').evaluate((el) => el === document.activeElement), 'tras el rechazo el cursor queda en el aviso')
const { rows: [antes] } = await base.query('select codigo, revision_almacen_pendiente from public.materiales where id = $1', [idA])
comprobar(antes.codigo.startsWith('PROV-') && antes.revision_almacen_pendiente, 'el rechazo no cambió nada en la base')
comprobar((await bA.getByRole('textbox', { name: /^Código/ }).inputValue()) === codigoAjeno, 'lo escrito se queda en el campo tras el rechazo')

// --- 3. Corrige nombre, código y unidad, y confirma ---------------------------------------
const codigoNuevo = `MP-REV-${sello}`
await bA.getByLabel('Nombre').fill(`${nombreA} corregido`)
await bA.getByRole('textbox', { name: /^Código/ }).fill(codigoNuevo.toLowerCase())
const unidadOpciones = await bA.getByRole('combobox', { name: /^Unidad/ }).locator('option').evaluateAll((os) => os.map((o) => o.value))
const unidadActual = await bA.getByRole('combobox', { name: /^Unidad/ }).inputValue()
const otraUnidad = unidadOpciones.find((v) => v && v !== unidadActual)
await bA.getByRole('combobox', { name: /^Unidad/ }).selectOption(otraUnidad)
await bA.getByRole('button', { name: 'Guardar y confirmar' }).click()
const estado = alm.pagina.getByRole('status').filter({ hasText: 'quedó confirmado' })
await estado.waitFor({ timeout: 15000 })
comprobar((await estado.innerText()).includes(`código ${codigoNuevo}`), 'dice que quedó confirmado, con el código en mayúsculas')
const { rows: [despues] } = await base.query(
  `select m.descripcion, m.codigo, m.unidad_medida_id, m.revision_almacen_pendiente, u.correo
     from public.materiales m left join public.usuarios u on u.id = m.revisado_por where m.id = $1`, [idA])
comprobar(despues.descripcion === `${nombreA} corregido` && despues.codigo === codigoNuevo && despues.unidad_medida_id === otraUnidad,
  'la base quedó con el nombre, el código (en mayúsculas) y la unidad corregidos')
comprobar(despues.correo === 'almacen.local@metalwork.test' && !despues.revision_almacen_pendiente, 'quedó revisado a nombre de Almacén')
comprobar((await bloque(`${nombreA} corregido`).count()) === 0, 'el bloque se fue de la bandeja')

// --- 4. Confirmar tal cual ------------------------------------------------------------------------
await bloque(nombreB).getByRole('button', { name: 'Confirmar tal cual' }).click()
await alm.pagina.getByRole('status').filter({ hasText: `código ${codigoB}` }).waitFor({ timeout: 15000 })
const { rows: [tal] } = await base.query('select codigo, revision_almacen_pendiente from public.materiales where id = $1', [idB])
comprobar(tal.codigo === codigoB && !tal.revision_almacen_pendiente, 'confirmado tal cual: conserva su código y sale de la bandeja')

// --- 5. Con movimientos, la unidad queda; el nombre y el código se corrigen ---------------------
const bC = bloque(nombreC)
await bC.waitFor()
await bC.getByRole('button', { name: 'Corregir' }).click()
comprobar(await bC.getByRole('combobox', { name: /^Unidad/ }).isDisabled() && !(await bC.getByLabel('Nombre').isDisabled()) && !(await bC.getByRole('textbox', { name: /^Código/ }).isDisabled()),
  'con movimientos, la unidad no se toca y el nombre y el código sí')
await quieta(alm.pagina)
await bC.screenshot({ path: join(CAPTURAS, 'almacen-material-ya-movido-1440.png') })
await bC.getByRole('textbox', { name: /^Código/ }).fill(`MP-MOV-${sello}`)
await bC.getByRole('button', { name: 'Guardar y confirmar' }).click()
await alm.pagina.getByRole('status').filter({ hasText: `código MP-MOV-${sello}` }).waitFor({ timeout: 15000 })
const { rows: [movido] } = await base.query('select codigo, unidad_medida_id from public.materiales where id = $1', [idC])
comprobar(movido.codigo === `MP-MOV-${sello}` && movido.unidad_medida_id === dato(nombreC).unidad_medida_id, 'con movimientos cambió el código y la unidad quedó')

// --- 6. «Ya está en el catálogo»: se une al que ya existía --------------------------------------------------
const bD = bloque(nombreD)
await bD.getByRole('button', { name: 'Ya está en el catálogo' }).click()
await bD.getByRole('combobox').click()
await bD.getByRole('searchbox').fill(existente.descripcion.slice(0, 12))
await bD.getByRole('option').filter({ hasText: existente.codigo }).first().click()
await bD.getByRole('button', { name: 'Unir al del catálogo' }).click()
await alm.pagina.getByRole('status').filter({ hasText: `Quedó unido a «${existente.descripcion}»` }).waitFor({ timeout: 15000 })
const { rows: [unido] } = await base.query('select activo, revision_almacen_pendiente from public.materiales where id = $1', [idD])
const { rows: [linea] } = await base.query(`select material_id from public.orden_compra_material_detalles where orden_compra_id = $1`, [ocPrueba])
comprobar(!unido.activo && !unido.revision_almacen_pendiente, 'el provisional quedó dado de baja')
comprobar(linea.material_id === existente.id, 'la línea de la orden de compra ahora apunta al material del catálogo')
const { rows: [aviso] } = await base.query(
  `select count(*)::int as cuantos from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
    where n.origen_id = $1 and u.correo = 'logistica.local@metalwork.test' and n.titulo like 'Almacén unió%'`, [idD])
comprobar(aviso.cuantos === 1, 'quien hizo la orden de compra recibió el aviso')

// --- 7. Al confirmar el último, el aviso se queda ------------------------------------------------------
await alm.pagina.getByText('Nada por revisar', { exact: true }).waitFor({ timeout: 15000 }).then(
  () => comprobar(true, 'sin pendientes, la tarjeta sigue puesta con «Nada por revisar»'),
  () => comprobar(false, 'sin pendientes, la tarjeta sigue puesta con «Nada por revisar»'),
)
comprobar(await alm.pagina.getByRole('status').filter({ hasText: 'Quedó unido' }).evaluate((el) => el === document.activeElement),
  'el aviso de que quedó tiene el cursor: el bloque que se fue no lo deja en la página')
comprobar(alm.errores.length === 0, `sin errores de consola (${alm.errores.join(' | ').slice(0, 300)})`)
await alm.contexto.close()

// --- 8. Quien no es de Almacén no la ve ----------------------------------------------------------------------
for (const [correo, texto] of [['logistica.local@metalwork.test', 'Logística'], ['administracion.local@metalwork.test', 'Administración']]) {
  const otro = await entrar(correo)
  await otro.pagina.goto(`${BASE}/almacen/kardex`).catch(() => {})
  await quieta(otro.pagina)
  comprobar((await otro.pagina.locator('#materiales-por-revisar').count()) === 0 && otro.pagina.url().includes('/sin-permiso'),
    `${texto} no entra al kardex ni ve «Materiales por revisar»`)
  await otro.contexto.close()
}

// --- 9. En el teléfono -----------------------------------------------------------------------------------------
await base.query('update public.materiales set revision_almacen_pendiente = true, revisado_por = null, revisado_en = null where id = $1', [idB])
const tel = await entrar('almacen.local@metalwork.test', { width: 390, height: 844 })
await tel.pagina.goto(`${BASE}/almacen/kardex#materiales-por-revisar`)
const t = tel.pagina.locator('#materiales-por-revisar')
await t.waitFor()
await quieta(tel.pagina)
const cabecera = await t.getByRole('heading', { name: /Materiales por revisar/ }).boundingBox()
comprobar(cabecera !== null && cabecera.y > 50, `al llegar por el aviso, el título de la tarjeta no queda tapado por la barra (a ${Math.round(cabecera?.y ?? 0)} px)`)
await tel.pagina.screenshot({ path: join(CAPTURAS, 'almacen-materiales-por-revisar-390.png') })
const caja = await t.boundingBox()
comprobar(caja.width <= 390 && caja.x >= 0, `la tarjeta cabe en 390 px (${Math.round(caja.width)} px)`)
const ancho = await tel.pagina.evaluate(() => document.documentElement.scrollWidth)
comprobar(ancho <= 390, `la pantalla no se sale de costado (${ancho} px)`)
await tel.contexto.close()
// Lo que la corrida dejó pendiente se da por revisado: la próxima parte de cero.
await base.query('update public.materiales set revision_almacen_pendiente = false where revision_almacen_pendiente')

await base.end()
await navegador.close()
if (fallas.length) {
  console.error(`\n${fallas.length} comprobación(es) fallaron.`)
  process.exit(1)
}
console.log('\nTodo bien.')
