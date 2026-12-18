/**
 * Recorre con clic real la persona «por confirmar» (entrega 5A del plan de
 * áreas conectadas, reglas 30 y 11), con la cuenta de cada puesto y nunca ADMIN:
 *
 *   1. Portería, en el teléfono, busca a alguien que no está en Personal y le
 *      marca el ingreso por confirmar. Tres toques dan una marca, y la marca
 *      queda aparte: no entra a `asistencias`.
 *   2. El supervisor de Maestranza, en el teléfono, sube un reporte con una
 *      persona de la lista, la que marcó Portería (por confirmar) y otra que
 *      escribe con «No está en la lista». Solo la de la lista va al tareo.
 *   3. RR. HH. ve las dos en «Por confirmar» de Personal, con su aviso. Le hace
 *      la ficha a la escrita y la confirma: su línea pasa al reporte con su
 *      ficha y su pendiente se cierra. A la de Portería la descarta con motivo.
 *   4. Gerencia abre Personal y consulta la bandeja, sin sus botones.
 *   5. Con la regla en «Frena», Portería ya no ofrece marcar por confirmar.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { codigoSinUsar } from './campo-codigo.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  porteria: process.env.PORTERIA ?? 'porteria.local@metalwork.test',
  mtz: process.env.SUPERVISOR_MTZ ?? 'sup.mtz.local@metalwork.test',
  rrhh: process.env.RRHH ?? 'rrhh.local@metalwork.test',
  gerencia: process.env.GERENCIA ?? 'gerencia.local@metalwork.test',
}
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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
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

/** Elige en un `SeleccionBuscable` cuyo nombre accesible se da. */
async function elegir(pagina, etiqueta, texto) {
  await pagina.getByRole('combobox', { name: etiqueta }).click()
  const caja = pagina.locator('input[type="search"]:focus')
  await caja.waitFor({ timeout: 10000 })
  await caja.fill(texto)
  await pagina.getByRole('option', { name: new RegExp(texto) }).first().click()
}

const sello = Date.now().toString().slice(-5)
// Los nombres por confirmar se comparan sin números (como el papel: «Luis Pérez»
// es el mismo de ayer): cada corrida lleva su sello en letras.
const enLetras = sello.replace(/\d/g, (d) => 'abcdefghij'[Number(d)])
const apellido = `${enLetras[0].toUpperCase()}${enLetras.slice(1)}`
const elmer = { nombres: `Elmer ${apellido}`, apellidos: 'Prueba Portería' }
const fabio = { nombres: `Fabio ${apellido}`, apellidos: 'Prueba Escrito' }
const gina = `Gina ${sello}`
const codigo = await codigoSinUsar(consulta, 'PRB_PC_O4_1_26/', sello)
const asunto = `Reporte con gente por confirmar ${sello}`

// Lo que dejaría RR. HH.: una persona de taller en Maestranza, con su costo.
await consulta(
  `with nueva as (
     insert into trabajadores (nombres, apellidos, dni, cargo, area_id, creado_por, planilla)
     values ($1, 'Prueba Lista', '6' || $2 || '01', 'Soldadora', (select id from areas where codigo = 'MTZ'),
             (select id from usuarios where correo = $3), 'TALLER')
     returning id)
   insert into trabajador_costos (trabajador_id, costo_mensual) select id, 2400 from nueva`,
  [gina, sello, CUENTAS.rrhh],
)
const reglas = await consulta(
  `select codigo, modo from reglas_entre_areas where codigo in ('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO') order by codigo`,
)
comprobar(reglas.length === 2 && reglas.every((r) => r.modo === 'AVISA'), `las reglas 30 y 11 están en «Avisa» (${reglas.map((r) => `${r.codigo} ${r.modo}`).join(', ')})`)

// ------------------------------------------------ 1. Portería marca por confirmar
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.porteria, CELULAR)
  await pagina.goto(`${BASE}/rrhh/asistencia`, { waitUntil: 'networkidle' })
  await pagina.locator('input[type="search"]').first().fill(`${elmer.nombres} ${elmer.apellidos}`)
  const form = pagina.locator('form[data-marcar-por-confirmar]')
  await form.waitFor({ timeout: 10000 }).catch(() => {})
  comprobar((await form.count()) === 1, 'sin nadie que coincida, ofrece marcarla por confirmar')
  const escritos = [await pagina.inputValue('#pc-nombres').catch(() => ''), await pagina.inputValue('#pc-apellidos').catch(() => '')]
  comprobar(escritos.join(' ').includes(apellido), `llena nombres y apellidos con lo buscado (${escritos.join(' | ')})`)
  // El orden del nombre lo decide quien marca: se escribe como en su DNI.
  await pagina.fill('#pc-nombres', elmer.nombres)
  await pagina.fill('#pc-apellidos', elmer.apellidos)
  const explica = limpio(await form.textContent())
  comprobar(explica.includes('no cuenta para su asistencia ni su pago'), 'dice junto al botón que la marca queda aparte')
  await pagina.screenshot({ path: join(CAPTURAS, 'pc-porteria-390-antes.png'), fullPage: true })
  const boton = form.getByRole('button', { name: 'Marcar su ingreso por confirmar' })
  await boton.click()
  await boton.click({ timeout: 400 }).catch(() => {})
  await boton.click({ timeout: 400 }).catch(() => {})
  const tarjeta = pagina.locator('[data-persona-por-confirmar]').filter({ hasText: elmer.nombres })
  await tarjeta.first().waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await tarjeta.count()) === 1, 'su tarjeta «Por confirmar» aparece en la lista')
  const estado = limpio(await pagina.locator('section[data-por-confirmar] [role="status"]').textContent().catch(() => ''))
  comprobar(/Ingreso de .* marcado por confirmar/.test(estado), `lo dice en su región de estado (${estado})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'pc-porteria-390-despues.png'), fullPage: true })
  const [m] = await consulta(
    `select count(*)::int as marcas, (select count(*)::int from personas_por_confirmar where nombres = $1) as personas,
            (select origen from personas_por_confirmar where nombres = $1) as origen,
            (select count(*)::int from asistencias a join trabajadores t on t.id = a.trabajador_id where t.nombres = $1) as en_asistencia
       from asistencias_por_confirmar a join personas_por_confirmar p on p.id = a.persona_id where p.nombres = $1`,
    [elmer.nombres],
  )
  comprobar(m.marcas === 1 && m.personas === 1 && m.origen === 'PORTERIA', `tres toques dieron una marca y una persona (${m.marcas} y ${m.personas}, ${m.origen})`)
  comprobar(m.en_asistencia === 0, 'la marca no entra a la asistencia de la planilla')
  comprobar(errores.length === 0, `sin errores de consola en Portería (${errores.join(' | ')})`)
  await contexto.close()
}

// ------------------------------------ 2. El supervisor la pone en su reporte
let idReporte = null
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, CELULAR)
  await pagina.goto(`${BASE}/reportes-diarios/nuevo`, { waitUntil: 'networkidle' })
  await pagina.fill('#rd-codigo', codigo.toLowerCase())
  await pagina.fill('#rd-asunto', asunto)
  await pagina.fill('#rd-descripcion', 'Armado de la tolva con gente nueva.')
  await pagina.fill('#rd-plan-siguiente', 'Seguir con el armado.')
  const t1 = pagina.locator('fieldset[data-trabajo="1"]')
  await elegir(pagina, 'Trabajo 1: sobre qué', 'Tarea nueva')
  await t1.locator('textarea').fill('Armado de la tolva')
  await t1.locator('input[type="number"]').first().fill('40')
  await elegir(pagina, 'Personal del trabajo 1: persona 1', gina)
  await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' }).fill('8')
  // La que marcó Portería sale en la lista, dicha por confirmar.
  await t1.getByRole('button', { name: 'Agregar persona' }).click()
  await elegir(pagina, 'Personal del trabajo 1: persona 2', elmer.nombres)
  const elegida = limpio(await pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 2' }).textContent())
  comprobar(elegida.includes(elmer.nombres), `elige a la de Portería en la lista (${elegida})`)
  await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 2' }).fill('4')
  // La que no está en ninguna lista se escribe.
  await t1.getByRole('button', { name: 'No está en la lista' }).click()
  await pagina.getByRole('textbox', { name: 'Personal del trabajo 1: nombres de la persona 3, que no está en la lista' }).fill(fabio.nombres)
  await pagina.getByRole('textbox', { name: 'Personal del trabajo 1: apellidos de la persona 3, que no está en la lista' }).fill(fabio.apellidos)
  await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 3' }).fill('6')
  const explica = limpio(await t1.locator('[data-explica-por-confirmar]').textContent().catch(() => ''))
  comprobar(explica.includes('no van a planilla ni a costos'), 'dice junto a la lista que sus horas esperan a RR. HH.')
  const resumen = limpio(await pagina.locator('[data-resumen-personal]').textContent().catch(() => ''))
  comprobar(/3 personas/.test(resumen) && resumen.includes(fabio.nombres), `el resumen del día suma a las tres (${resumen.slice(0, 160)})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'pc-reporte-390-formulario.png'), fullPage: true })
  const subir = pagina.getByRole('button', { name: 'Subir reporte' })
  await subir.click()
  await pagina.waitForURL(/\/reportes-diarios\/[0-9a-f-]{36}\?subido=1/, { timeout: 30000 }).catch(() => {})
  await pagina.waitForLoadState('networkidle')
  idReporte = pagina.url().match(/reportes-diarios\/([0-9a-f-]{36})/)?.[1] ?? null
  comprobar(Boolean(idReporte), `al subir, abre el reporte (${pagina.url()})`)
  const filas = pagina.locator('tr[data-por-confirmar]')
  comprobar((await filas.count()) === 2, `el reporte muestra a las dos por confirmar (${await filas.count()})`)
  const fila = limpio(await filas.first().textContent().catch(() => ''))
  comprobar(fila.includes('Por confirmar por RR. HH.'), `cada una dice que espera a RR. HH. (${fila.slice(0, 120)})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'pc-reporte-390-detalle.png'), fullPage: true })
  if (idReporte) {
    const lineas = await consulta(`select nombre from reporte_diario_personal where reporte_id = $1`, [idReporte])
    const aparte = await consulta(
      `select l.nombre, l.horas::float as horas, p.origen from reporte_diario_por_confirmar l join personas_por_confirmar p on p.id = l.persona_id
        where l.reporte_id = $1 order by l.nombre`,
      [idReporte],
    )
    comprobar(lineas.length === 1 && lineas[0].nombre.startsWith(gina), `al tareo va solo la de la lista (${lineas.map((l) => l.nombre).join(', ')})`)
    comprobar(
      aparte.length === 2 && aparte.some((l) => l.nombre.startsWith(elmer.nombres) && l.origen === 'PORTERIA') && aparte.some((l) => l.nombre.startsWith(fabio.nombres) && l.origen === 'REPORTE_DIARIO'),
      `las dos por confirmar quedan aparte (${aparte.map((l) => `${l.nombre} ${l.horas} ${l.origen}`).join(', ')})`,
    )
  }
  comprobar(errores.length === 0, `sin errores de consola en el reporte (${errores.join(' | ')})`)
  await contexto.close()
}

// La ficha de la escrita, como la haría RR. HH. con «Registrar persona» (esa ventana ya la recorre su prueba).
await consulta(
  `with nueva as (
     insert into trabajadores (nombres, apellidos, dni, cargo, area_id, creado_por, planilla)
     values ($1, $2, '6' || $3 || '02', 'Ayudante', (select id from areas where codigo = 'MTZ'), (select id from usuarios where correo = $4), 'TALLER')
     returning id)
   insert into trabajador_costos (trabajador_id, costo_mensual) select id, 1920 from nueva`,
  [fabio.nombres, fabio.apellidos, sello, CUENTAS.rrhh],
)

// ------------------------------------------------ 3. RR. HH. confirma y descarta
for (const [viewport, nombre] of [
  [CELULAR, '390'],
  [MONITOR, '1440'],
]) {
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, viewport)
  await pagina.goto(`${BASE}/rrhh/personal`, { waitUntil: 'networkidle' })
  const bandeja = pagina.locator('[data-por-confirmar]')
  const titulo = limpio(await bandeja.locator('h2, h3').first().textContent().catch(() => ''))
  comprobar(/Por confirmar \(\d+\)/.test(titulo), `RR. HH. ve la bandeja en ${nombre} (${titulo})`)
  const deFabio = bandeja.locator('tr[data-persona-por-confirmar]').filter({ hasText: fabio.nombres })
  const deElmer = bandeja.locator('tr[data-persona-por-confirmar]').filter({ hasText: elmer.nombres })
  comprobar((await deFabio.count()) === 1 && (await deElmer.count()) === 1, `con las dos personas en ${nombre}`)
  const texto = limpio(await deElmer.textContent().catch(() => ''))
  comprobar(texto.includes('Marcada en Portería') && texto.includes('1 marca') && texto.includes('4 h'), `dice de dónde vino y lo que tiene (${texto.slice(0, 160)})`)
  await pagina.screenshot({ path: join(CAPTURAS, `pc-personal-${nombre}-bandeja.png`), fullPage: true })
  if (nombre === '1440') {
    await deFabio.getByRole('button', { name: `Confirmar a ${fabio.nombres}` }).click()
    const ventana = pagina.getByRole('dialog')
    await ventana.waitFor({ timeout: 10000 })
    const elegida = limpio(await ventana.getByRole('combobox').textContent())
    comprobar(elegida.includes(fabio.nombres), `va elegida la ficha con su mismo nombre (${elegida})`)
    await pagina.screenshot({ path: join(CAPTURAS, 'pc-personal-1440-confirmar.png'), fullPage: false })
    await ventana.getByRole('button', { name: 'Confirmar con esta ficha' }).click()
    await deFabio.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    comprobar((await deFabio.count()) === 0, 'al confirmar, sale de la bandeja')
    const aviso = limpio(await bandeja.locator('[role="status"]').textContent().catch(() => ''))
    comprobar(aviso.includes('Confirmada') && aviso.includes('línea de reporte'), `dice lo que pasó (${aviso})`)
    const [c] = await consulta(
      `select p.trabajador_id is not null as unida,
              (select count(*)::int from reporte_diario_personal r join trabajadores t on t.id = r.trabajador_id where r.reporte_id = $2 and t.nombres = $1) as en_reporte,
              (select count(*)::int from tareos ta join reporte_diario_personal r on r.id = ta.reporte_linea_id join trabajadores t on t.id = r.trabajador_id
                where r.reporte_id = $2 and t.nombres = $1) as en_tareo,
              (select string_agg(estado, ',') from pendientes_entre_areas e where e.documento_id = p.id) as pendientes
         from personas_por_confirmar p where p.nombres = $1`,
      [fabio.nombres, idReporte],
    )
    comprobar(c?.unida && c.en_reporte === 1 && c.en_tareo === 1, `su línea pasó al reporte y al tareo con su ficha (${JSON.stringify(c)})`)
    comprobar(c?.pendientes && !c.pendientes.includes('ABIERTO'), `su pendiente se cerró (${c?.pendientes})`)

    await deElmer.getByRole('button', { name: `Descartar a ${elmer.nombres}` }).click()
    const otra = pagina.getByRole('dialog')
    await otra.waitFor({ timeout: 10000 })
    await otra.locator('textarea').fill('Era un visitante de la prueba, no trabaja en el taller.')
    await otra.getByRole('button', { name: 'Descartar' }).click()
    await deElmer.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    comprobar((await deElmer.count()) === 0, 'al descartar, sale de la bandeja')
    const [d] = await consulta(`select descartada_en is not null as descartada, motivo_descarte from personas_por_confirmar where nombres = $1`, [elmer.nombres])
    comprobar(d?.descartada && d.motivo_descarte.includes('visitante'), 'queda descartada con su motivo, sin borrarse')
    const lineas = await consulta(
      `select l.sin_pasar from reporte_diario_por_confirmar l join personas_por_confirmar p on p.id = l.persona_id where p.nombres = $1`,
      [elmer.nombres],
    )
    comprobar(
      lineas.length === 1 && (lineas[0].sin_pasar ?? '').startsWith('Recursos Humanos la descartó: Era un visitante'),
      `su línea del reporte dice por qué no pasó (${lineas.map((l) => l.sin_pasar).join(' | ')})`,
    )
    await pagina.screenshot({ path: join(CAPTURAS, 'pc-personal-1440-despues.png'), fullPage: true })
  }
  comprobar(errores.length === 0, `sin errores de consola en Personal ${nombre} (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------- 3b. En el monitor: el reporte y la asistencia, como RR. HH.
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, MONITOR)
  if (idReporte) {
    await pagina.goto(`${BASE}/reportes-diarios/${idReporte}`, { waitUntil: 'networkidle' })
    // Fabio ya pasó al personal con su ficha; queda por confirmar Elmer, que se descartó sin pasar.
    const filas = limpio(await pagina.locator('main').textContent())
    comprobar(filas.includes(fabio.nombres) && filas.includes('En el costeo'), 'RR. HH. ve a la confirmada en el costeo del reporte')
    const deElmer = limpio(await pagina.locator('tr[data-por-confirmar]').filter({ hasText: elmer.nombres }).textContent())
    comprobar(
      deElmer.includes('No pasó al personal: Recursos Humanos la descartó') && !deElmer.includes('Por confirmar por RR. HH.'),
      `la descartada ya no dice «por confirmar»: dice por qué no pasó (${deElmer.slice(0, 140)})`,
    )
    await pagina.screenshot({ path: join(CAPTURAS, 'pc-reporte-1440-detalle.png'), fullPage: true })
  }
  // RR. HH. consulta la asistencia, no marca: no se le ofrece marcar por confirmar.
  await pagina.goto(`${BASE}/rrhh/asistencia`, { waitUntil: 'networkidle' })
  await pagina.locator('input[type="search"]').first().fill(`Nadie ${apellido} Prueba`)
  await pagina.waitForTimeout(600)
  comprobar((await pagina.locator('form[data-marcar-por-confirmar]').count()) === 0, 'a RR. HH., que solo consulta la asistencia, no se le ofrece marcar')
  comprobar(errores.length === 0, `sin errores de consola en el monitor (${errores.join(' | ')})`)
  await contexto.close()
}
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.porteria, MONITOR)
  await pagina.goto(`${BASE}/rrhh/asistencia`, { waitUntil: 'networkidle' })
  await pagina.locator('input[type="search"]').first().fill(`Nadie ${apellido} Prueba`)
  await pagina.locator('form[data-marcar-por-confirmar]').waitFor({ timeout: 10000 }).catch(() => {})
  comprobar((await pagina.locator('form[data-marcar-por-confirmar]').count()) === 1, 'Portería en el monitor también puede marcar por confirmar')
  await pagina.screenshot({ path: join(CAPTURAS, 'pc-asistencia-1440.png'), fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola en Portería en el monitor (${errores.join(' | ')})`)
  await contexto.close()
}

{
  // El formulario del reporte en el monitor, con una fila «No está en la lista».
  const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, MONITOR)
  await pagina.goto(`${BASE}/reportes-diarios/nuevo`, { waitUntil: 'networkidle' })
  const t1 = pagina.locator('fieldset[data-trabajo="1"]')
  await t1.getByRole('button', { name: 'No está en la lista' }).click()
  const filas = await t1.locator('[data-persona-nueva]').count()
  const escoger = await t1.getByRole('combobox', { name: /persona 1$/ }).count()
  comprobar(filas === 1 && escoger === 0, `con la única fila vacía, «No está en la lista» la cambia por la nueva (${filas} nueva, ${escoger} por elegir)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'pc-reporte-1440-formulario.png'), fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola en el formulario (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------------------------- 4. Gerencia consulta
{
  // Una persona por confirmar más, para que haya bandeja que mirar.
  await consulta(
    `insert into personas_por_confirmar (nombres, apellidos, origen, registrada_por) values ($1, 'Prueba Gerencia', 'PORTERIA', (select id from usuarios where correo = $2))`,
    [`Hugo ${apellido}`, CUENTAS.porteria],
  )
  const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia, MONITOR)
  const r = await pagina.goto(`${BASE}/rrhh/personal`, { waitUntil: 'networkidle' })
  const entra = r?.ok() && !pagina.url().includes('sin-permiso')
  const bandeja = pagina.locator('[data-por-confirmar]')
  comprobar(
    entra && (await bandeja.count()) === 1 && limpio(await bandeja.textContent()).includes(`Hugo ${apellido}`),
    `Gerencia consulta la bandeja (${pagina.url().replace(BASE, '')})`,
  )
  comprobar((await pagina.getByRole('button', { name: /^(Confirmar|Descartar) a / }).count()) === 0, 'sin sus botones')
  comprobar(errores.length === 0, `sin errores de consola en Gerencia (${errores.join(' | ')})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'pc-personal-1440-gerencia.png'), fullPage: false })
  await contexto.close()
  // No queda suelta en la bandeja del banco: se descarta como lo haría RR. HH.
  await consulta(
    `update personas_por_confirmar set descartada_en = now(), descartada_por = (select id from usuarios where correo = $2),
            motivo_descarte = 'Prueba del banco: solo para mirar la bandeja de Gerencia.' where nombres = $1`,
    [`Hugo ${apellido}`, CUENTAS.rrhh],
  )
}

// -------------------------------------------------- 5. Con «Frena», lo de antes
{
  // Solo la prueba la cambia por debajo, sin historial; el administrador la cambia con su motivo.
  const cambiar = (modo) =>
    base.query(
      `set session_replication_role = replica; update reglas_entre_areas set modo = '${modo}' where codigo = 'PERSONA_REGISTRADA_PARA_LA_ASISTENCIA'; set session_replication_role = origin;`,
    )
  await cambiar('FRENA')
  try {
    const { pagina, contexto } = await entrar(CUENTAS.porteria, CELULAR)
    await pagina.goto(`${BASE}/rrhh/asistencia`, { waitUntil: 'networkidle' })
    await pagina.locator('input[type="search"]').first().fill(`Nadie ${apellido} Inexistente`)
    await pagina.waitForTimeout(800)
    comprobar((await pagina.locator('form[data-marcar-por-confirmar]').count()) === 0, 'con la regla en «Frena», Portería ya no ofrece marcar por confirmar')
    await contexto.close()
  } finally {
    await cambiar('AVISA')
  }
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
