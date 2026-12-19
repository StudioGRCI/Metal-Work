/**
 * Recorre con clic real la entrega 5C del plan de áreas conectadas pero
 * independientes (migración 20261229500000): el vehículo y la avería que ya no
 * esperan a otra área. Con la cuenta de cada puesto, nunca ADMIN, a 1440 y a
 * 390 px:
 *
 *   1. Requerimientos (regla 14): a fabricación entra un vehículo sin código ni
 *      OT, con su placa, «OT por enlazar». La pantalla lo dice junto al botón,
 *      sin ventana aparte. Una placa de una unidad con OT no entra por ahí.
 *      La fila dice «OT por enlazar» y Administración tiene el pendiente.
 *   2. Gerencia ve la fila marcada y ningún botón.
 *   3. Administración lo enlaza con su código: el código entra a la planta, el
 *      ingreso queda con su OT y el pendiente se cierra.
 *   4. Cualquier cuenta (regla 35): reporta una avería de un equipo que no está
 *      en la lista, escrito y con su área: «Equipo por confirmar».
 *      Mantenimiento tiene el pendiente.
 *   5. Gerencia ve el reporte marcado en la lista, sin botones en la ficha.
 *   6. Mantenimiento no ve «Atender» hasta confirmar el equipo; lo confirma
 *      con su padrón, el pendiente se cierra y ya puede atenderlo.
 *
 * Arma, como dueño de la base del banco, nada más que las fotos: los dos
 * códigos que enlaza (REP_… y PLA_…) los deja la demostración con su OT y sin
 * vehículo en la planta; si una vuelta anterior dejó un ingreso suyo adentro,
 * se anula (no se borra).
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHOS = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const DOMINIO = 'local@metalwork.test'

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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

async function hasta(leer, listo, ms = 20000) {
  const limite = Date.now() + ms
  let valor = await leer()
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 250))
    valor = await leer()
  }
  return valor
}

// ------------------------------------------------------------ lo que se usa del banco
const reglas = await consulta(
  `select codigo, modo from public.reglas_entre_areas
    where codigo in ('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA') and gobernada order by numero`,
)
const enOrden = reglas.map((r) => `${r.codigo}:${r.modo}`).join(',')
if (enOrden !== 'OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO:AVISA,EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA:AVISA') {
  throw new Error(`Las reglas 14 y 35 no están como las deja la entrega 5C (${enOrden}): prepara el banco de nuevo.`)
}
// Lo que dejó una corrida anterior se anula como lo haría Requerimientos, con su
// función y su sesión: así su pendiente se cierra igual que en la planta.
const [requerimientos] = await consulta(`select id::text from public.usuarios where correo = $1 and activo`, [`requerimientos.${DOMINIO}`])
const [administracion] = await consulta(`select id::text from public.usuarios where correo = $1 and activo`, [`administracion.${DOMINIO}`])
if (!requerimientos || !administracion) throw new Error('El banco no tiene las cuentas de Requerimientos y Administración: prepara el banco de nuevo.')
async function comoPuesto(usuario, sql, valores = []) {
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                             set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [usuario])
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
const sobrantes = await consulta(
  `select id::text from public.registro_vehiculos where placa like 'BNC%' and salida_en is null and anulado_en is null`,
)
for (const { id } of sobrantes) {
  await comoPuesto(requerimientos.id, `select public.anular_registro_vehiculo($1, 'Lo deja libre la prueba del banco: vuelve a entrar')`, [id])
}
// Un código con su OT de fabricación en el taller, sin vehículo adentro y cuya
// unidad todavía no tiene placa ni chasis (otra placa es otro vehículo, y la base
// no lo enlaza), como se los ofrece la base a Administración. Cada ancho lo
// enlaza y, al terminar, Requerimientos anula ese ingreso para dejarlo libre.
const libres = (
  await comoPuesto(
    administracion.id,
    `select codigo_interno, en_planta, placa, chasis from public.vehiculos_codigos_para_enlazar() order by codigo_interno`,
  )
).filter((c) => !c.en_planta && !c.placa && !c.chasis && !c.codigo_interno.startsWith('AUD'))
if (libres.length === 0) throw new Error('El banco no tiene un código con su OT en el taller y sin placa para enlazar: prepara el banco de nuevo.')
const CODIGOS = Object.fromEntries(ANCHOS.map((ancho) => [ancho, libres[0].codigo_interno]))
const [equipo] = await consulta(
  `select e.id::text, e.codigo, e.descripcion, a.nombre as area from public.equipos e left join public.areas a on a.id = e.area_id
    where e.activo and e.estado <> 'BAJA' order by e.codigo limit 1`,
)
const [area] = await consulta(`select id::text, nombre from public.areas where activo and nombre = 'Producción'`)
if (!equipo || !area) throw new Error('El banco no tiene un equipo en uso o el área de Producción: prepara el banco de nuevo.')
const [conOt] = await consulta(
  `select u.placa from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
    where o.estado not in ('ANULADA','TERMINADA','ENTREGADA','FACTURADA') and u.placa is not null order by u.placa limit 1`,
)

const pendiente = async (regla, documento) =>
  (
    await consulta(
      `select estado, permiso_que_debe from public.pendientes_entre_areas
        where regla_codigo = $1 and documento_id = $2 order by abierto_en desc nulls last limit 1`,
      [regla, documento],
    )
  )[0] ?? null

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
const abiertas = new Map()

// Una foto chica en JPEG, para el ingreso del vehículo.
const foto = join(CAPTURAS, `vehiculo-y-averia-foto-${Date.now()}.jpg`)
{
  const p = await (await navegador.newContext()).newPage()
  const b64 = await p.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 800
    c.height = 600
    const g = c.getContext('2d')
    g.fillStyle = '#3d4a5c'
    g.fillRect(0, 0, 800, 600)
    g.fillStyle = '#fff'
    g.font = '32px sans-serif'
    g.fillText(`Chasis ${Math.random()}`, 30, 80)
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))
    const b = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
    return btoa(s)
  })
  writeFileSync(foto, Buffer.from(b64, 'base64'))
  await p.context().close()
}

async function sesion(puesto, ancho) {
  const llave = `${puesto}:${ancho}`
  if (abiertas.has(llave)) return abiertas.get(llave).pagina
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  const anotar = (texto) => errores.push(`${puesto} (${ancho}): ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.${DOMINIO}`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  await conReact(pagina)
  abiertas.set(llave, { pagina, contexto })
  return pagina
}

async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}

async function capturar(pagina, archivo, en = null) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  if (en) await en.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  else await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: `${CAPTURAS}/${archivo}` })
}

async function sinDesborde(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de la pantalla (sobran ${sobra} px)`)
}

const ventanaDe = (pagina) => pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()

// ------------------------------------------------------------ 1. Requerimientos: entra por enlazar
async function entraPorEnlazar(ancho) {
  const placa = `BNC-${ancho}`
  // La base la guarda normalizada, sin guion.
  const guardada = placa.replace(/[^A-Z0-9]/g, '')
  const req = await sesion('requerimientos', ancho)
  await ir(req, '/vehiculos')
  await req.getByRole('button', { name: 'Registrar ingreso' }).first().click()
  const v = ventanaDe(req)
  await v.waitFor({ timeout: 10000 })
  await v.locator('#veh-motivo').selectOption('FABRICACION')
  const opcion = v.locator('[data-opcion-por-enlazar]')
  comprobar((await opcion.count()) === 1, `[Requerimientos ${ancho}] fabricación pregunta si ya tiene su código`)
  await opcion.click()
  comprobar((await v.locator('#veh-codigo').count()) === 0, `[Requerimientos ${ancho}] sin código, no pide elegirlo`)
  const aviso = limpio(await v.locator('[data-aviso-por-enlazar]').innerText().catch(() => ''))
  comprobar(/Administración/.test(aviso), `[Requerimientos ${ancho}] junto al botón dice de quién es el paso: «${aviso}»`)

  // La placa de una unidad con OT no entra por enlazar: se elige su código.
  if (ancho === ANCHOS[0] && conOt) {
    await v.locator('#veh-placa').fill(conOt.placa)
    await v.locator('#veh-unidad').fill('Volquete del banco')
    await v.locator('#veh-empresa').fill('EMPRESA DEL BANCO S.A.C.')
    await v.locator('input[type="file"]:not([capture])').setInputFiles(foto)
    await v.locator('[data-foto-subida], [data-foto-lista]').first().waitFor({ timeout: 15000 }).catch(() => {})
    await req.waitForTimeout(1500)
    await v.getByRole('button', { name: 'Registrar ingreso' }).click()
    const QUE_ELIJA = /es del vehículo con el código .+ y la OT .+: elígelo en «Código interno»/
    const rechazo = await hasta(() => v.locator('[role="alert"]').allInnerTexts().then((t) => limpio(t.join(' '))), (t) => QUE_ELIJA.test(t), 15000)
    comprobar(QUE_ELIJA.test(rechazo), `[Requerimientos ${ancho}] la placa de una unidad con OT pide su código: «${rechazo.slice(0, 120)}»`)
    // El porqué va junto a la placa, con el cursor ahí, y no se repite abajo del todo.
    const enLaPlaca = await v.locator('#veh-placa').evaluate((el) => ({
      invalido: el.getAttribute('aria-invalid') === 'true',
      cursor: document.activeElement === el,
    }))
    comprobar(enLaPlaca.invalido && enLaPlaca.cursor, `[Requerimientos ${ancho}] el rechazo marca la placa y deja el cursor en ella (${JSON.stringify(enLaPlaca)})`)
    const veces = (await v.locator('[role="alert"]').allInnerTexts()).filter((t) => QUE_ELIJA.test(t)).length
    comprobar(veces === 1, `[Requerimientos ${ancho}] el rechazo se dice una vez (${veces})`)
    await capturar(req, `vehiculo-y-averia-${ancho}-01b-placa-con-ot.png`)
  }

  await v.locator('#veh-placa').fill(placa)
  await v.locator('#veh-unidad').fill('Chasis Volvo FMX nuevo')
  await v.locator('#veh-empresa').fill('EMPRESA DEL BANCO S.A.C.')
  if (!(ancho === ANCHOS[0] && conOt)) {
    await v.locator('input[type="file"]:not([capture])').setInputFiles(foto)
    await req.waitForTimeout(1500)
  }
  await capturar(req, `vehiculo-y-averia-${ancho}-01-ingreso-por-enlazar.png`, v.locator('[data-aviso-por-enlazar]'))
  await v.getByRole('button', { name: 'Registrar ingreso' }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const [fila] = await hasta(
    () => consulta(`select id::text, ot_por_enlazar, orden_id, codigo_interno from public.registro_vehiculos where placa = $1 and anulado_en is null`, [guardada]),
    (f) => f.length > 0,
  )
  comprobar(fila?.ot_por_enlazar === true && !fila?.orden_id, `[Requerimientos ${ancho}] el ingreso entró «OT por enlazar», sin OT`)
  const p = fila ? await pendiente('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', fila.id) : null
  comprobar(p?.estado === 'ABIERTO' && p?.permiso_que_debe === 'ordenes.crear', `[Requerimientos ${ancho}] Administración tiene el pendiente abierto (${p?.estado}, ${p?.permiso_que_debe})`)
  const marca = req.locator(`#vehiculo-${fila?.id} [data-ot-por-enlazar]`).filter({ visible: true })
  await marca.first().waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await marca.count()) >= 1, `[Requerimientos ${ancho}] la fila dice «OT por enlazar»`)
  comprobar((await req.locator(`[data-enlazar-vehiculo="${fila?.id}"]`).count()) === 0, `[Requerimientos ${ancho}] no puede enlazarlo: es de Administración`)
  await capturar(req, `vehiculo-y-averia-${ancho}-02-fila-por-enlazar.png`, req.locator(`#vehiculo-${fila?.id}`))
  await sinDesborde(req, `[Requerimientos ${ancho}] Vehículos`)
  return fila
}

// ------------------------------------------------------------ 2. Gerencia consulta
async function gerenciaVeElVehiculo(ancho, fila) {
  const ger = await sesion('gerencia', ancho)
  await ir(ger, '/vehiculos')
  const marca = ger.locator(`#vehiculo-${fila.id} [data-ot-por-enlazar]`).filter({ visible: true })
  comprobar((await marca.count()) >= 1, `[Gerencia ${ancho}] ve la fila «OT por enlazar»`)
  comprobar((await ger.locator('[data-enlazar-vehiculo]').count()) === 0, `[Gerencia ${ancho}] sin botón para enlazar`)
  comprobar((await ger.getByRole('button', { name: 'Registrar ingreso' }).count()) === 0, `[Gerencia ${ancho}] sin «Registrar ingreso»`)
  // La ficha también lo sabe: su insignia, sin el avance de un código que no tiene y sin botones.
  await ir(ger, `/vehiculos/${fila.id}`)
  comprobar((await ger.locator('[data-ot-por-enlazar]').filter({ visible: true }).count()) === 1, `[Gerencia ${ancho}] la ficha dice «OT por enlazar»`)
  comprobar((await ger.locator('[data-avance-salida]').count()) === 0, `[Gerencia ${ancho}] la ficha no muestra el avance de un código que no tiene`)
  comprobar((await ger.locator('[data-enlazar-vehiculo]').count()) === 0, `[Gerencia ${ancho}] la ficha sin botón para enlazar`)
  const falta = limpio(await ger.locator('[data-bloqueo-salida]').innerText().catch(() => ''))
  comprobar(/Administración/.test(falta), `[Gerencia ${ancho}] la ficha dice quién da el paso: «${falta.slice(0, 90)}»`)
  await capturar(ger, `vehiculo-y-averia-${ancho}-02b-ficha-gerencia.png`)
  await sinDesborde(ger, `[Gerencia ${ancho}] ficha del vehículo`)
}

// ------------------------------------------------------------ 3. Administración lo enlaza
async function administracionEnlaza(ancho, fila) {
  const codigo = CODIGOS[ancho]
  const adm = await sesion('administracion', ancho)
  // En el teléfono enlaza desde la ficha; en el monitor, desde la lista.
  const desdeLaFicha = ancho <= 480
  // En la ficha, Administración tiene el botón arriba y la línea que se lo dice.
  await ir(adm, `/vehiculos/${fila.id}`)
  comprobar(
    (await adm.locator(`[data-enlazar-vehiculo="${fila.id}"]`).filter({ visible: true }).count()) === 1,
    `[Administración ${ancho}] la ficha tiene «Enlazar con su OT»`,
  )
  const suyo = limpio(await adm.locator('[data-espera-su-ot]').innerText().catch(() => ''))
  comprobar(/Enlazar con su OT/.test(suyo), `[Administración ${ancho}] la ficha le dice qué hacer: «${suyo}»`)
  await capturar(adm, `vehiculo-y-averia-${ancho}-03a-ficha-administracion.png`)
  await sinDesborde(adm, `[Administración ${ancho}] ficha del vehículo`)
  if (!desdeLaFicha) {
    await ir(adm, '/vehiculos')
    const linea = limpio(await adm.locator('[data-vehiculos-por-enlazar]').innerText().catch(() => ''))
    comprobar(/enlazar/i.test(linea), `[Administración ${ancho}] arriba de la lista dice cuántos esperan su OT: «${linea}»`)
  }
  const enSuFila = (sel) => (desdeLaFicha ? adm.locator(sel) : adm.locator(`#vehiculo-${fila.id} ${sel}`))
  const boton = adm.locator(`[data-enlazar-vehiculo="${fila.id}"]`).filter({ visible: true }).first()
  await boton.waitFor({ timeout: 15000 })
  await capturar(adm, `vehiculo-y-averia-${ancho}-03-administracion-lo-ve.png`, desdeLaFicha ? undefined : adm.locator(`#vehiculo-${fila.id}`))
  await boton.click()
  const v = ventanaDe(adm)
  await v.waitFor({ timeout: 10000 })
  await v.locator(`#enlazar-${fila.id}`).click()
  const opcion = adm.getByRole('option', { name: new RegExp(codigo.replace(/[/]/g, '\\/')) })
  await opcion.first().waitFor({ timeout: 10000 })
  await opcion.first().click()
  await capturar(adm, `vehiculo-y-averia-${ancho}-04-enlazar.png`)
  await v.getByRole('button', { name: 'Enlazar' }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const dicho = await hasta(() => adm.locator('[data-aviso-enlace]').innerText().catch(() => ''), (t) => /Enlazado/.test(t))
  comprobar(/Enlazado/.test(dicho) && dicho.includes(codigo), `[Administración ${ancho}] lo dice en verde${desdeLaFicha ? ' en la ficha' : ''}: «${limpio(dicho)}»`)
  // Sigue dicho después de que la pantalla se pone al día, con el cursor en él.
  await adm.waitForTimeout(2500)
  const despues = await adm.evaluate(() => {
    const el = document.querySelector('[data-aviso-enlace]')
    return { texto: el?.textContent ?? '', cursor: document.activeElement === el }
  })
  comprobar(/Enlazado/.test(despues.texto) && despues.cursor, `[Administración ${ancho}] el aviso sigue tras ponerse al día y tiene el cursor (${despues.cursor})`)
  const [ahora] = await consulta(
    `select r.ot_por_enlazar, r.codigo_interno, o.numero, r.enlazado_por = (select id from public.usuarios where correo = $2) as por_adm
       from public.registro_vehiculos r left join public.ordenes_trabajo o on o.id = r.orden_id where r.id = $1`,
    [fila.id, `administracion.${DOMINIO}`],
  )
  comprobar(ahora && !ahora.ot_por_enlazar && ahora.codigo_interno === codigo && ahora.numero && ahora.por_adm, `[Administración ${ancho}] el ingreso quedó con ${codigo} y su OT ${ahora?.numero}, enlazado por Administración`)
  const p = await pendiente('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', fila.id)
  comprobar(p?.estado === 'CERRADO', `[Administración ${ancho}] el pendiente se cerró solo (${p?.estado})`)
  await enSuFila('[data-ot-por-enlazar]').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  comprobar((await enSuFila('[data-ot-por-enlazar]').count()) === 0, `[Administración ${ancho}] ${desdeLaFicha ? 'la ficha' : 'la fila'} ya no dice «OT por enlazar»`)
  await capturar(adm, `vehiculo-y-averia-${ancho}-05-enlazado.png`, desdeLaFicha ? undefined : adm.locator(`#vehiculo-${fila.id}`))
  await sinDesborde(adm, `[Administración ${ancho}] ${desdeLaFicha ? 'ficha del vehículo' : 'Vehículos'}`)
  // Deja el código libre para el ancho siguiente, como lo haría Requerimientos.
  await comoPuesto(requerimientos.id, `select public.anular_registro_vehiculo($1, 'Lo deja libre la prueba del banco: vuelve a entrar')`, [fila.id])
}

// ------------------------------------------------------------ 4. Una avería de un equipo que no está en la lista
async function reportaEscrito(ancho) {
  const quien = ancho <= 480 ? 'porteria' : 'calidad'
  const escrito = `Amoladora vieja del patio ${ancho}`
  const pag = await sesion(quien, ancho)
  await ir(pag, '/averias')
  await pag.locator('[data-reportar-averia]').first().click()
  const v = ventanaDe(pag)
  await v.waitFor({ timeout: 10000 })
  await v.locator('[data-no-esta-en-la-lista]').click()
  const cursorEn = () => v.evaluate(() => document.activeElement?.id ?? '')
  comprobar((await hasta(cursorEn, (id) => id === 'averia-escrito', 3000)) === 'averia-escrito', `[${quien} ${ancho}] al tocar «No está en la lista» el cursor va a «Qué equipo es»`)
  await v.locator('#averia-escrito').fill(escrito)
  await v.locator('#averia-area').selectOption(area.id)
  // Ir a la lista y volver no se lleva lo escrito ni el área.
  await v.locator('[data-volver-a-la-lista]').click()
  comprobar((await hasta(cursorEn, (id) => id === 'averia-equipo', 3000)) === 'averia-equipo', `[${quien} ${ancho}] al volver a la lista el cursor va al equipo`)
  await v.locator('[data-no-esta-en-la-lista]').click()
  const sigue = { escrito: await v.locator('#averia-escrito').inputValue(), area: await v.locator('#averia-area').inputValue() }
  comprobar(sigue.escrito === escrito && sigue.area === area.id, `[${quien} ${ancho}] lo escrito y el área siguen al ir y volver (${JSON.stringify(sigue)})`)
  await v.locator('input[name="tipo"][value="AVERIA"]').check()
  await v.getByRole('group', { name: /¿Detiene el trabajo\?/ }).getByLabel('Sí').check()
  await v.getByRole('group', { name: /¿Es un riesgo para las personas\?/ }).getByLabel('No').check()
  await v.locator('#averia-descripcion').fill('No prende y huele a quemado desde la mañana.')
  const aviso = limpio(await v.locator('[data-aviso-por-confirmar]').innerText().catch(() => ''))
  comprobar(/Mantenimiento/.test(aviso), `[${quien} ${ancho}] junto al botón dice quién confirma el equipo: «${aviso}»`)
  await capturar(pag, `vehiculo-y-averia-${ancho}-06-averia-escrita.png`, v.locator('#averia-escrito'))
  await v.getByRole('button', { name: 'Enviar el reporte' }).click()
  const verde = await hasta(() => pag.locator('p[role="status"]').allInnerTexts().then((t) => limpio(t.join(' '))), (t) => /registrado/.test(t), 30000)
  comprobar(/confirm/i.test(verde), `[${quien} ${ancho}] el verde dice que el equipo queda por confirmar: «${verde.slice(0, 200)}»`)
  const [av] = await hasta(
    () => consulta(`select id::text, numero, equipo_id, equipo_por_confirmar, area_id::text from public.averias where equipo_por_confirmar = $1 order by creado_en desc limit 1`, [escrito]),
    (f) => f.length > 0,
  )
  comprobar(av && !av.equipo_id && av.area_id === area.id, `[${quien} ${ancho}] ${av?.numero} entró sin equipo del padrón, con «${escrito}» y su área`)
  const p = av ? await pendiente('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', av.id) : null
  comprobar(p?.estado === 'ABIERTO' && p?.permiso_que_debe === 'averias.atender', `[${quien} ${ancho}] Mantenimiento tiene el pendiente abierto (${p?.estado}, ${p?.permiso_que_debe})`)
  await sinDesborde(pag, `[${quien} ${ancho}] Averías`)
  return av
}

// ------------------------------------------------------------ 5. Gerencia consulta
async function gerenciaVeLaAveria(ancho, av) {
  const ger = await sesion('gerencia', ancho)
  await ir(ger, '/averias')
  const fila = ger.locator(`[data-averia="${av.numero}"]`).first()
  await fila.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await fila.locator('[data-equipo-por-confirmar]').filter({ visible: true }).count()) >= 1, `[Gerencia ${ancho}] la lista dice «Equipo por confirmar» en ${av.numero}`)
  await capturar(ger, `vehiculo-y-averia-${ancho}-07-gerencia-lista.png`, fila)
  await ir(ger, `/averias/${av.id}`)
  const dato = limpio(await ger.locator('[data-equipo-por-confirmar]').innerText().catch(() => ''))
  comprobar(/Por confirmar/.test(dato), `[Gerencia ${ancho}] la ficha dice el equipo escrito y «Por confirmar»: «${dato}»`)
  comprobar((await ger.locator('[data-confirmar-equipo], [data-atender-averia]').count()) === 0, `[Gerencia ${ancho}] sin botones de Mantenimiento`)
  await sinDesborde(ger, `[Gerencia ${ancho}] ficha de la avería`)
}

// ------------------------------------------------------------ 6. Mantenimiento confirma el equipo
async function mantenimientoConfirma(ancho, av) {
  const mnt = await sesion('mantenimiento', ancho)
  await ir(mnt, `/averias/${av.id}`)
  comprobar((await mnt.locator('[data-atender-averia]').count()) === 0, `[Mantenimiento ${ancho}] sin «Atender» mientras el equipo está por confirmar`)
  const lineaArriba = limpio(await mnt.locator('[data-quien-la-tiene]').innerText().catch(() => ''))
  comprobar(/Primero confirma el equipo/.test(lineaArriba), `[Mantenimiento ${ancho}] arriba dice que primero confirme el equipo: «${lineaArriba}»`)
  const boton = mnt.locator('[data-confirmar-equipo]').first()
  comprobar((await boton.count()) === 1, `[Mantenimiento ${ancho}] ofrece «Confirmar el equipo»`)
  await capturar(mnt, `vehiculo-y-averia-${ancho}-08-ficha-por-confirmar.png`)
  await boton.click()
  const v = ventanaDe(mnt)
  await v.waitFor({ timeout: 10000 })
  await v.locator(`#confirmar-equipo-${av.id}`).click()
  const opcion = mnt.getByRole('option', { name: new RegExp(equipo.codigo) })
  await opcion.first().waitFor({ timeout: 10000 })
  await opcion.first().click()
  await capturar(mnt, `vehiculo-y-averia-${ancho}-09-confirmar.png`)
  await v.getByRole('button', { name: 'Confirmar' }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  const verde = await hasta(() => mnt.locator('[role="status"]').allInnerTexts().then((t) => limpio(t.join(' '))), (t) => /Equipo confirmado/.test(t))
  comprobar(verde.includes(equipo.codigo), `[Mantenimiento ${ancho}] dice qué equipo quedó: «${verde.slice(0, 200)}»`)
  const [ahora] = await consulta(
    `select e.codigo, a.equipo_confirmado_por = (select id from public.usuarios where correo = $2) as por_mnt
       from public.averias a left join public.equipos e on e.id = a.equipo_id where a.id = $1`,
    [av.id, `mantenimiento.${DOMINIO}`],
  )
  comprobar(ahora?.codigo === equipo.codigo && ahora?.por_mnt, `[Mantenimiento ${ancho}] ${av.numero} quedó con ${ahora?.codigo}, confirmado por Mantenimiento`)
  const p = await pendiente('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', av.id)
  comprobar(p?.estado === 'CERRADO', `[Mantenimiento ${ancho}] el pendiente se cerró solo (${p?.estado})`)
  await mnt.locator('[data-atender-averia]').first().waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await mnt.locator('[data-atender-averia]').count()) === 1 && (await mnt.locator('[data-confirmar-equipo]').count()) === 0, `[Mantenimiento ${ancho}] ahora ofrece «Atender» y ya no «Confirmar el equipo»`)
  await capturar(mnt, `vehiculo-y-averia-${ancho}-10-confirmado.png`)
  await sinDesborde(mnt, `[Mantenimiento ${ancho}] ficha de la avería`)
}

try {
  for (const ancho of ANCHOS) {
    const fila = await entraPorEnlazar(ancho)
    if (fila) {
      await gerenciaVeElVehiculo(ancho, fila)
      await administracionEnlaza(ancho, fila)
    }
    const av = await reportaEscrito(ancho)
    if (av) {
      await gerenciaVeLaAveria(ancho, av)
      await mantenimientoConfirma(ancho, av)
    }
  }
} finally {
  for (const { contexto } of abiertas.values()) await contexto.close()
  await navegador.close()
  await base.end()
}

comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 5).join(' | ')}` : ''}`)
console.log(fallas.length === 0 ? '\nTODO EN VERDE' : `\n${fallas.length} FALLAS:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
