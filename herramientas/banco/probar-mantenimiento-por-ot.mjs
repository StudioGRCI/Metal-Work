/**
 * Recorre con clic real lo que pidió el área de Requerimientos el 2026-11-20
 * (migración 20261120500000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Requerimientos, en el celular: con el motivo «Mantenimiento» la ventana
 *      del ingreso pide el N.º de la OT de mantenimiento, no un código interno.
 *      La OT del banco no tiene unidad: pide la placa y el vehículo, y el
 *      ingreso queda con el código «OT 9455-AAAA». La salida queda apagada y
 *      dice que espera a Administración, sin hablar del avance.
 *   2. Administración da por terminado el mantenimiento desde la OT: la OT pasa
 *      a «Terminada» sola, porque su estado sale de lo registrado (migración
 *      20261221100000, plan de áreas independientes, entrega 2), y a
 *      Requerimientos le llega el aviso. Si la regla del estado de la OT vuelve
 *      a frenar, la OT no cambia de estado: la sonda lee la regla de hoy.
 *      El mantenimiento solo cambia de estado: terminado, la cabecera dice
 *      que lo entrega la salida de su vehículo, sin acta; no se ofrece
 *      «Registrar entrega», y ni «Te toca», ni la lista con «Falta el acta», ni
 *      la tarjeta «Salida de la unidad» le piden liberación o acta (monitor y
 *      teléfono).
 *   3. Requerimientos ve el mantenimiento terminado, falta Tesorería.
 *   4. Requerimientos, en el monitor, abre un RQ: el buscador de código ofrece
 *      «OT 9455-AAAA» con «Mantenimiento», y en el insumo el grupo «NIPLERÍA»
 *      muestra todos los insumos de niplería del catálogo, y el de «SISTEMA
 *      ELECTRICO», los suyos. El RQ entra con el código de la OT.
 *   5. El vehículo sale y la OT queda «Entregada» sola. Administración no la ve
 *      entre las que esperan el acta ni entre las entregadas sin facturar; en
 *      la lista va sin la marca «Sin acta», y la cabecera no avisa que falte.
 *      Gerencia no la tiene en «Entre áreas». Esa salida se arma como dueño de
 *      la base y se deshace al final: el vehículo vuelve a la planta y la OT a
 *      «Terminada», como las dejaba esta prueba.
 *
 * El visto de Tesorería y la salida los prueba la base en los checks 455 y 581.
 *
 * Arma, como dueño de la base del banco, la OT de mantenimiento 9455-AAAA sin
 * unidad, aprobada, del primer cliente. Si una vuelta anterior la dio por
 * terminada, quita esa marca (sin ella la base devuelve la OT sola a
 * «Aprobada») y anula el ingreso que quedó en la planta (es la base local del
 * banco).
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE, CAPTURAS.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { REGISTRAR_RQ } from './pedido-de-area.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  requerimientos: 'requerimientos.local@metalwork.test',
  administracion: 'administracion.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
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
const sinTildes = (t) => (t ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase()

/**
 * Lo que la aplicación cuenta en «Te toca» de quien atiende la salida: las OT
 * que esperan la liberación, las que esperan el acta y las entregadas sin
 * facturar. La garantía y el mantenimiento no entran en ninguna: su OT solo
 * cambia de estado.
 */
const loQueEsperaElActa = async () =>
  (
    await consulta(
      `with esperan as (
         select exists (select 1 from public.liberaciones_tesoreria l where l.orden_id = o.id) as liberada
           from public.ordenes_trabajo o
          where o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
            and (o.estado = 'TERMINADA'
                 or (o.estado = 'ENTREGADA' and not exists (select 1 from public.ot_entregas e where e.orden_id = o.id))))
       select (select count(*)::int from esperan where not liberada) as sin_liberar,
              (select count(*)::int from esperan where liberada) as liberadas,
              (select count(*)::int from public.ordenes_trabajo o
                where o.estado = 'ENTREGADA' and o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
                  and exists (select 1 from public.ot_entregas e where e.orden_id = o.id)) as por_facturar`,
    )
  )[0]

/** Las filas de «Te toca» del Dashboard: lo que dicen, adónde llevan y cuántas cuentan. */
async function teToca(pagina) {
  await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-te-toca]:visible').waitFor({ timeout: 30000 })
  return pagina.evaluate(() =>
    [...document.querySelectorAll('[data-te-toca] li a')].map((a) => ({
      texto: a.innerText.replace(/\s+/g, ' ').trim(),
      href: a.getAttribute('href'),
      cantidad: Number(a.dataset.cantidad ?? NaN),
    })),
  )
}
const sobra = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const HOY = (() => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  )
  return `${p.day}/${p.month}/${p.year}`
})()
const MONITOR = { width: 1440, height: 900 }

// ------------------------------------------------------------ armazón
const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric' }).format(new Date())
const NUMERO = `9455-${anio}`
const CODIGO_OT = `OT ${NUMERO}`
const PLACA = 'BMT-455'
const [cliente] = await consulta(
  `select c.id, c.razon_social, (select o.sede_id from public.ordenes_trabajo o limit 1) as sede_id
     from public.clientes c order by c.creado_en limit 1`,
)
if (!cliente?.sede_id) throw new Error('El banco no tiene clientes ni órdenes: rehaz la base con preparar.sh.')
let [orden] = await consulta(`select id, estado from public.ordenes_trabajo where numero = $1`, [NUMERO])
if (!orden) {
  ;[orden] = await consulta(
    `insert into public.ordenes_trabajo (numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
     values ($1, $2, $3, 'MANTENIMIENTO', 'NORMAL', 'Mantenimiento del banco: frenos y luces', 'APROBADA') returning id, estado`,
    [NUMERO, cliente.id, cliente.sede_id],
  )
}
/**
 * El vehículo del mantenimiento vuelve a la planta: se le quita la salida que
 * esta prueba arma en su paso 5. Como dueño de la base y sin disparadores,
 * porque una salida registrada no se corrige; después la OT se pone al día.
 */
async function volverALaPlanta() {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    await base.query(
      `update public.registro_vehiculos set salida_en = null, salida_por = null, observacion_salida = null
        where orden_id = $1 and salida_en is not null and anulado_en is null`,
      [orden.id],
    )
    await base.query('commit')
  } catch (e) {
    await base.query('rollback').catch(() => {})
    throw e
  }
  await consulta(`select * from public.ot_poner_al_dia_y_anotar($1)`, [orden.id])
}
// Si una vuelta anterior se cortó con el vehículo afuera, primero vuelve.
await volverALaPlanta()
await consulta(`delete from public.ot_garantia_terminada where orden_id = $1`, [orden.id])
// Desde que el estado sale de lo registrado, la marca también termina la OT, y
// quitarla la devuelve sola a «Aprobada»: se vuelve a leer cómo quedó.
;[orden] = await consulta(`select id, estado from public.ordenes_trabajo where id = $1`, [orden.id])
if (['TERMINADA', 'ENTREGADA', 'FACTURADA', 'ANULADA'].includes(orden.estado)) {
  throw new Error(`La OT de mantenimiento ${NUMERO} quedó ${orden.estado} de una vuelta anterior y no volvió sola: rehaz la base con preparar.sh.`)
}
// Con la regla del estado de la OT quitada (n.º 7 de «Entre áreas»), dar por
// terminado el mantenimiento pasa la OT a «Terminada»; si frena, no la mueve.
const [reglaDelEstado] = await consulta(`select modo from public.reglas_entre_areas where codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT'`)
const SOLA = reglaDelEstado?.modo === 'SE_QUITA'
await consulta(
  `update public.registro_vehiculos set anulado_en = now(), anulado_por = ingreso_por, motivo_anulacion = 'Vuelta anterior del banco'
    where (orden_id = $1 or placa = $2) and salida_en is null and anulado_en is null`,
  [orden.id, PLACA.replace('-', '')],
)
const [req] = await consulta(`select id from public.usuarios where correo = $1`, [CUENTAS.requerimientos])
// Lo de esta corrida, aunque otra haya dejado un RQ igual hace un minuto.
const [{ inicio }] = await consulta(`select now() as inicio`)
const [adm] = await consulta(`select id from public.usuarios where correo = $1`, [CUENTAS.administracion])
const [{ niples }] = await consulta(
  `select count(*)::int as niples from public.materiales m join public.categorias_material c on c.id = m.categoria_id
    where m.activo and c.activo and c.codigo like 'ALM\\_%' and (split_part(m.codigo, '-', 2) = 'NI' or m.descripcion ~* '^\\s*NIPLES?\\M')`,
)
const [{ electricos }] = await consulta(
  `select count(*)::int as electricos from public.materiales m join public.categorias_material c on c.id = m.categoria_id
    where m.activo and c.activo and upper(public.unaccent(c.nombre)) = 'SISTEMA ELECTRICO'`,
)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }

async function entrar(correo, viewport = { width: 1280, height: 900 }) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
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

// Una foto chica basta: aquí no se prueba el achicado.
const fotos = join(CAPTURAS, 'fotos-mantenimiento')
mkdirSync(fotos, { recursive: true })
{
  const p = await (await navegador.newContext()).newPage()
  const datos = await p.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 480
    const g = c.getContext('2d')
    g.fillStyle = '#7a8'
    g.fillRect(0, 0, 640, 480)
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))
    const b = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
    return btoa(s)
  })
  writeFileSync(join(fotos, 'entra.jpg'), Buffer.from(datos, 'base64'))
  await p.context().close()
}

let registroId = null

// ---------------------------------------- 1. Requerimientos registra el ingreso por la OT
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos, CELULAR)
  await pagina.goto(`${BASE}/vehiculos`, { waitUntil: 'networkidle' })
  await pagina.getByRole('button', { name: 'Registrar ingreso' }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('#veh-motivo').selectOption('MANTENIMIENTO')
  comprobar((await v.locator('#veh-codigo').count()) === 0, 'por mantenimiento no se pide el código interno')
  await v.locator('#veh-orden').click()
  await v.getByRole('listbox').getByRole('option').first().waitFor({ timeout: 10000 }).catch(() => {})
  const ofrecidas = (await v.getByRole('listbox').getByRole('option').allInnerTexts()).map(limpio)
  const nuestra = ofrecidas.find((o) => o.includes(NUMERO))
  comprobar(Boolean(nuestra) && nuestra.includes(cliente.razon_social), `se ofrece la OT por su número, con su cliente («${nuestra}»)`)
  await v.getByRole('option', { name: new RegExp(NUMERO) }).click()
  const resumen = limpio(await v.locator(`[data-ot-elegida="${NUMERO}"]`).innerText())
  comprobar(resumen.includes('no tiene su unidad registrada') && resumen.includes(CODIGO_OT), `la OT sin unidad lo dice: «${resumen}»`)
  await pagina.screenshot({ path: join(CAPTURAS, 'mantenimiento-1-ventana.png'), fullPage: true })
  // Sin la placa ni el chasis la base no lo deja entrar: se anota.
  await v.locator('#veh-placa').fill(PLACA)
  await v.locator('#veh-unidad').fill('Camioneta Toyota Hilux')
  await v.locator('#veh-obs').fill('Llega por frenos')
  await v.locator('input[type="file"]:not([capture])').setInputFiles(join(fotos, 'entra.jpg'))
  await pagina.waitForFunction(() => !document.body.innerText.includes('subiendo…'), null, { timeout: 60000 })
  await v.getByRole('button', { name: 'Registrar ingreso' }).click()
  await pagina.locator('[role="status"]').filter({ hasText: /\S/ }).first().waitFor({ timeout: 20000 })

  const [reg] = await consulta(
    `select id, codigo_interno, placa, unidad, empresa, unidad_id from public.registro_vehiculos
      where orden_id = $1 and salida_en is null and anulado_en is null`,
    [orden.id],
  )
  registroId = reg?.id ?? null
  comprobar(reg?.codigo_interno === CODIGO_OT && reg?.placa === PLACA.replace('-', '') && reg?.unidad === 'Camioneta Toyota Hilux'
    && reg?.empresa === cliente.razon_social && reg?.unidad_id === null,
    `en la base: con el código de la OT, la placa, el vehículo y el cliente de la OT (${JSON.stringify(reg)})`)

  await pagina.reload({ waitUntil: 'networkidle' })
  const fila = pagina.locator('tbody tr', { hasText: CODIGO_OT })
  await fila.first().waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(await fila.getByRole('button', { name: 'Marcar salida' }).isDisabled(), 'en la lista, «Marcar salida» queda apagado')
  const porque = limpio(await fila.locator('[data-bloqueo-salida]:visible').innerText().catch(() => ''))
  comprobar(porque.includes('Administración todavía no da por terminado el mantenimiento') && !porque.includes('%'),
    `y dice que espera a Administración, sin hablar del avance: «${porque}»`)
  const situacion = limpio(await fila.locator('[data-garantia-salida]:visible').first().innerText().catch(() => ''))
  comprobar(situacion.includes(`Mantenimiento OT ${NUMERO}`) && situacion.includes('por terminar') && (await fila.locator('[data-avance-salida]').count()) === 0,
    `la fila muestra el mantenimiento en vez del avance: «${situacion}»`)
  await pagina.screenshot({ path: join(CAPTURAS, 'mantenimiento-2-lista.png'), fullPage: true })

  // Otra vez la ventana: la OT que ya está en la planta no se ofrece.
  await pagina.getByRole('button', { name: 'Registrar ingreso' }).click()
  await v.locator('#veh-motivo').selectOption('MANTENIMIENTO')
  const otra = limpio(await v.locator('#veh-orden').innerText().catch(() => ''))
  let siguen = []
  if (!otra.includes('No hay OT')) {
    await v.locator('#veh-orden').click()
    siguen = (await v.getByRole('listbox').getByRole('option').allInnerTexts()).map(limpio)
  }
  comprobar(!siguen.some((o) => o.includes(NUMERO)), `con su vehículo adentro la OT ya no se ofrece («${otra || siguen.join(' | ')}»)`)
  await pagina.keyboard.press('Escape')

  await pagina.goto(`${BASE}/vehiculos/${registroId}`, { waitUntil: 'networkidle' })
  const dato = limpio(await pagina.locator('[data-garantia-salida]').innerText().catch(() => ''))
  comprobar(dato.includes(NUMERO) && dato.includes('· por terminar'), `el detalle dice «${dato}»`)
  const revision = limpio(await pagina.locator('#revision-salida').innerText().catch(() => ''))
  comprobar(revision.includes('dé por terminado el mantenimiento'), `la revisión de Tesorería espera el mantenimiento: «${revision.slice(0, 160)}»`)
  comprobar(errores.length === 0, `Requerimientos sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------- 2. Administración lo da por terminado
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.administracion)
  await pagina.goto(`${BASE}/ordenes/${orden.id}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('h1').getByText('Mantenimiento por terminar', { exact: true }).count()) === 1,
    'el título lleva la insignia «Mantenimiento por terminar»')
  const boton = pagina.getByRole('button', { name: 'Dar por terminado el mantenimiento' })
  comprobar((await boton.count()) === 1, 'Administración ve el botón «Dar por terminado el mantenimiento»')
  await pagina.screenshot({ path: join(CAPTURAS, 'mantenimiento-3-ot-por-terminar.png'), fullPage: true })
  await boton.click()
  const v = pagina.locator('[role="dialog"]')
  comprobar(limpio(await v.innerText()).includes('Terminar el mantenimiento'), 'la ventana dice que termina el mantenimiento')
  comprobar(
    limpio(await v.innerText()).includes(SOLA ? 'La OT pasa a «Terminada».' : 'La OT no cambia de estado.'),
    `y qué le pasa al estado: ${SOLA ? 'la OT pasa a «Terminada»' : 'la OT no cambia de estado'}`,
  )
  await v.locator('#nota_garantia').fill('Frenos cambiados, avisó Producción')
  const confirmar = v.getByRole('button', { name: 'Dar por terminado', exact: true })
  await Promise.all([1, 2, 3].map(() => confirmar.click({ force: true, timeout: 2000 }).catch(() => {})))
  await pagina.locator('p[role="status"]', { hasText: 'Mantenimiento terminado' }).first().waitFor({ timeout: 20000 })
  const hecho = limpio(await pagina.locator('p[role="status"]', { hasText: 'Mantenimiento terminado' }).innerText().catch(() => ''))
  comprobar(hecho.includes('Frenos cambiados, avisó Producción') && hecho.includes('sale con el visto de Tesorería'), `la OT dice «${hecho}»`)
  comprobar((await pagina.getByRole('button', { name: 'Dar por terminado el mantenimiento' }).count()) === 0, 'y el botón ya no está')
  await pagina.screenshot({ path: join(CAPTURAS, 'mantenimiento-4-ot-terminada.png'), fullPage: true })

  const marcas = await consulta(`select terminada_por, nota from public.ot_garantia_terminada where orden_id = $1`, [orden.id])
  comprobar(marcas.length === 1 && marcas[0].terminada_por === adm.id, `en la base: una marca, de Administración (${marcas.length})`)
  const [despues] = await consulta(`select estado, estado_segun, estado_segun_detalle from public.ordenes_trabajo where id = $1`, [orden.id])
  if (SOLA) {
    comprobar(
      despues.estado === 'TERMINADA' && despues.estado_segun === 'TRABAJO_TERMINADO' &&
        (despues.estado_segun_detalle ?? '').startsWith('Administración dio por terminado el mantenimiento el '),
      `la OT pasó sola de ${orden.estado} a «Terminada», y la base dejó escrito por qué (${despues.estado} · ${despues.estado_segun} · «${despues.estado_segun_detalle}»)`,
    )
    comprobar(
      (await pagina.locator('h1').getByText('Terminada', { exact: true }).count()) === 1 &&
        (await pagina.locator('h1').getByText(/^Mantenimiento (terminado|por terminar)$/).count()) === 0,
      'y el título dice «Terminada», sin repetirlo con la insignia del mantenimiento',
    )
    // El mantenimiento solo cambia de estado: lo entrega la salida de su
    // vehículo y no se le pide el acta, así que tampoco se ofrece registrarla.
    const linea = limpio(await pagina.locator('[data-estado-de-la-ot="TERMINADA"]').first().innerText().catch(() => ''))
    comprobar(
      linea.includes('Pasa a «Entregada» sola cuando se registra la salida de su vehículo; no necesita acta de conformidad, salvo que el cliente la pida.'),
      `la cabecera dice qué la entrega, sin pedir acta: «${linea}»`,
    )
    comprobar((await pagina.getByRole('button', { name: 'Registrar entrega', exact: true }).count()) === 0, 'y no ofrece «Registrar entrega»')
    const deLaOt = await consulta(
      `select titulo from public.notificaciones where origen_tabla = 'ordenes_trabajo' and origen_id = $1 and creado_en > $2`,
      [orden.id, inicio],
    )
    comprobar(deLaOt.length === 0, `la OT no le pide a nadie la liberación ni el acta (${deLaOt.length} avisos de la OT${deLaOt.length ? `: ${deLaOt.map((a) => a.titulo).join(' | ')}` : ''})`)
  } else {
    comprobar(despues.estado === orden.estado, `la OT sigue ${despues.estado}`)
  }
  const avisos = await consulta(
    `select ruta from public.notificaciones where usuario_id = $1 and origen_id = $2 and titulo = $3`,
    [req.id, registroId, `El mantenimiento de la OT ${NUMERO} está terminado`],
  )
  comprobar(avisos.length === 1 && avisos[0].ruta === `/vehiculos/${registroId}`, 'a Requerimientos le llega el aviso, con el enlace al vehículo')
  comprobar(errores.length === 0, `Administración sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------- 2b. Terminado: nadie le pide liberación ni acta
if (SOLA) {
  for (const pantalla of [MONITOR, CELULAR]) {
    const ancho = pantalla.width
    const { pagina, contexto, errores } = await entrar(CUENTAS.administracion, pantalla)
    const cuentas = await loQueEsperaElActa()
    const filas = await teToca(pagina)
    const porLiberar = filas.find((f) => f.texto.includes('liberación de Tesorería'))
    comprobar((porLiberar?.cantidad ?? 0) === cuentas.sin_liberar,
      `${ancho} · «Te toca» de Administración no cuenta el mantenimiento entre las que esperan la liberación (${porLiberar?.cantidad ?? 0}, y en la base sin él ${cuentas.sin_liberar})`)
    await pagina.goto(`${BASE}/ordenes?acta=falta`, { waitUntil: 'networkidle' })
    comprobar(await pagina.getByLabel('Falta el acta').isChecked().catch(() => false) && (await pagina.locator(`a[href^="/ordenes/${orden.id}"]`).count()) === 0,
      `${ancho} · y la lista con «Falta el acta» no lo trae`)
    await pagina.goto(`${BASE}/ordenes/${orden.id}?vista=entrega`, { waitUntil: 'networkidle' })
    const tarjeta = pagina.locator('#salida-de-la-unidad')
    await tarjeta.waitFor({ timeout: 30000 })
    const dice = limpio(await tarjeta.innerText())
    comprobar(
      (await tarjeta.locator('[data-siguiente-de-la-salida="sin-obligacion"]').count()) === 1 && dice.includes('Este mantenimiento no necesita acta') &&
        dice.includes('La OT pasa a «Entregada» sola cuando se registra la salida de su vehículo. Si el cliente pide el acta de conformidad, sus pasos empiezan con la liberación de Tesorería.') &&
        !dice.includes('de 4 pasos registrados'),
      `${ancho} · la tarjeta «Salida de la unidad» dice que el mantenimiento no necesita acta, sin «0 de 4»: «${dice.slice(0, 230)}»`,
    )
    // Los cuatro pasos van plegados: no son obligatorios, y abiertos, con
    // «Liberar salida» como botón principal, invitaban a liberar para que el
    // vehículo saliera. Abierto el pliegue, el botón va en segundo plano.
    const pliegue = tarjeta.locator('details[data-pasos-del-acta="plegados"]')
    const plegado = (await pliegue.count()) === 1 && !(await pliegue.evaluate((el) => el.open))
    if ((await pliegue.count()) === 1) await pliegue.locator('summary').click()
    const adentro = (await pliegue.count()) === 1 ? limpio(await pliegue.innerText()) : ''
    const liberar = pliegue.getByRole('button', { name: 'Liberar salida', exact: true })
    const enSegundoPlano = (await liberar.count()) === 0 || (await liberar.getAttribute('class')).includes('bg-superficie-2')
    comprobar(plegado && adentro.includes('Si el cliente pide el acta de conformidad') && adentro.includes('Solo hace falta para registrar el acta de conformidad.') && enSegundoPlano,
      `${ancho} · los pasos del acta van plegados bajo «Si el cliente pide el acta de conformidad»${(await liberar.count()) ? ', con «Liberar salida» en segundo plano' : ''}: «${adentro.slice(0, 120)}»`)
    if ((await pliegue.count()) === 1) await pliegue.locator('summary').click()
    comprobar((await sobra(pagina)) <= 0, `${ancho} · nada se sale de la pantalla`)
    await tarjeta.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await pagina.screenshot({ path: join(CAPTURAS, `mantenimiento-6-${ancho}-terminado-no-necesita-acta.png`) })
    comprobar(errores.length === 0, `${ancho} · Administración sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }
}

// ---------------------------------------- 3 y 4. Requerimientos: la salida y el RQ
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos)
  await pagina.goto(`${BASE}/vehiculos`, { waitUntil: 'networkidle' })
  const fila = pagina.locator('tbody tr', { hasText: CODIGO_OT })
  await fila.first().waitFor({ timeout: 15000 }).catch(() => {})
  const situacion = limpio(await fila.locator('[data-garantia-salida]:visible').first().innerText().catch(() => ''))
  // Lo que detiene la salida con el trabajo hecho va aparte, en la insignia ámbar.
  const detiene = limpio(await fila.locator('[data-falta-para-salir]:visible').first().innerText().catch(() => ''))
  comprobar(situacion.endsWith('· terminado') && detiene === 'Falta Tesorería', `la fila dice «${situacion}» y «${detiene}»`)

  await pagina.goto(`${BASE}/requerimientos`, { waitUntil: 'networkidle' })
  await pagina.getByRole('button', { name: 'Nuevo requerimiento', exact: true }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('#rq-area').selectOption({ index: 1 })
  const codigo = v.locator('#rq-codigo')
  // Una OT que no existe no se ofrece como código nuevo: el costo iría a un código suelto.
  await codigo.fill('OT 9999-2026')
  await v.getByRole('listbox').waitFor({ timeout: 10000 }).catch(() => {})
  const lista = limpio(await v.getByRole('listbox').innerText().catch(() => ''))
  comprobar(lista.includes('No hay OT abierta de mantenimiento ni de garantía con ese número') && !lista.includes('como código nuevo'),
    `«OT 9999-2026» dice que no hay esa OT y no se ofrece como código nuevo («${lista.slice(0, 120)}»)`)
  // El número solo, como viene en el papel, tampoco: ni el que no existe ni el de la OT que sí.
  await codigo.fill('9999-2026')
  await v.getByRole('listbox').waitFor({ timeout: 10000 }).catch(() => {})
  const sola = limpio(await v.getByRole('listbox').innerText().catch(() => ''))
  comprobar(sola.includes('No hay OT abierta de mantenimiento ni de garantía con ese número') && !sola.includes('como código nuevo'),
    `«9999-2026» tampoco se ofrece como código nuevo («${sola.slice(0, 120)}»)`)
  await codigo.fill(NUMERO)
  await v.getByRole('listbox').getByRole('option', { name: new RegExp(NUMERO) }).first().waitFor({ timeout: 10000 }).catch(() => {})
  const conNumero = limpio(await v.getByRole('listbox').innerText().catch(() => ''))
  comprobar(conNumero.includes(CODIGO_OT) && !conNumero.includes('como código nuevo'),
    `«${NUMERO}» ofrece la OT y no un código nuevo («${conNumero.slice(0, 120)}»)`)
  await codigo.fill(`ot ${NUMERO.split('-')[0]}`)
  const opcion = v.getByRole('listbox').getByRole('option', { name: new RegExp(NUMERO) })
  await opcion.first().waitFor({ timeout: 10000 }).catch(() => {})
  const textoOpcion = limpio(await opcion.first().innerText().catch(() => ''))
  comprobar(textoOpcion.includes(CODIGO_OT) && textoOpcion.includes('Mantenimiento'), `el buscador de código ofrece la OT de mantenimiento: «${textoOpcion}»`)
  await opcion.first().click()
  comprobar((await codigo.inputValue()) === CODIGO_OT, `y queda elegido ${await codigo.inputValue()}`)
  await v.locator('#rq-justificacion').fill('Cambio de conexiones del mantenimiento')

  // El grupo: NIPLERÍA muestra toda la niplería del catálogo.
  const grupo = v.locator('[id^="rq-grupo-"]').first()
  const grupos = (await grupo.locator('option').allInnerTexts()).map(limpio)
  comprobar(grupos.includes(`NIPLERÍA (${niples})`) && grupos.includes(`SISTEMA ELECTRICO (${electricos})`),
    `el insumo ofrece los grupos con su cuenta (${grupos.filter((g) => /NIPLER|ELECTRICO|NEUMATICO/.test(g)).join(', ')})`)
  await grupo.selectOption({ label: `NIPLERÍA (${niples})` })
  const insumo = v.locator('[id^="rq-mat-"]').first()
  await insumo.click()
  await v.getByRole('listbox').getByRole('option').first().waitFor({ timeout: 10000 }).catch(() => {})
  const deNipleria = (await v.getByRole('listbox').getByRole('option').allInnerTexts()).map(limpio)
  comprobar(deNipleria.length === niples && deNipleria.every((o) => o.includes('NIPLERÍA')),
    `con NIPLERÍA salen sus ${niples} insumos y solo ellos (${deNipleria.length})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'mantenimiento-5-rq-nipleria.png'), fullPage: true })
  const elegido = deNipleria[0]
  await v.getByRole('listbox').getByRole('option').first().click()
  await grupo.selectOption({ label: `SISTEMA ELECTRICO (${electricos})` })
  const tras = limpio(await insumo.innerText())
  comprobar(tras.includes('Elige del grupo') && !tras.includes(elegido.split(' ')[0] + ' ' + (elegido.split(' ')[1] ?? '')),
    `al cambiar de grupo, el niple elegido se suelta («${tras}»)`)
  const soltado = limpio(await v.locator('[role="status"]').filter({ hasText: 'no es de este grupo' }).first().innerText().catch(() => ''))
  comprobar(soltado.includes('elige el insumo otra vez'), `y lo dice debajo del insumo («${soltado}»)`)
  await insumo.click()
  await v.getByRole('listbox').getByRole('option').first().waitFor({ timeout: 10000 }).catch(() => {})
  const electricas = (await v.getByRole('listbox').getByRole('option').allInnerTexts()).map(limpio)
  // «SISTEMA ELECTRICO» y «Sistema eléctrico» son un solo grupo: salen los de las dos.
  comprobar(electricas.length === electricos && electricas.every((o) => sinTildes(o).includes('SISTEMA ELECTRICO')),
    `con SISTEMA ELECTRICO salen sus ${electricos} insumos, también los de «Sistema eléctrico» (${electricas.length})`)
  await v.getByRole('listbox').getByRole('option').first().click()
  await v.locator('[id^="rq-cant-"]').first().fill('2')
  await v.getByRole('button', { name: REGISTRAR_RQ }).click()
  await pagina.locator('[role="status"]').filter({ hasText: /RQ/ }).first().waitFor({ timeout: 20000 }).catch(() => {})
  const rqs = await consulta(
    `select r.numero, r.codigo_interno, c.nombre as categoria from public.requerimientos r
       join public.requerimiento_lineas l on l.requerimiento_id = r.id
       join public.materiales m on m.id = l.material_id join public.categorias_material c on c.id = m.categoria_id
      where r.creado_por = $1 and r.codigo_interno = $2 and r.creado_en > $3`,
    [req.id, CODIGO_OT, inicio],
  )
  comprobar(rqs.length === 1 && sinTildes(rqs[0].categoria) === 'SISTEMA ELECTRICO', `en la base: el RQ entra con ${CODIGO_OT} y el insumo eléctrico (${JSON.stringify(rqs)})`)
  comprobar(errores.length === 0, `Requerimientos sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------- 5. El vehículo sale: la OT queda «Entregada» y nadie le pide acta
// La salida se arma como dueño de la base: su circuito (la ficha firmada, el
// visto de Tesorería y la salida que marca Requerimientos) lo prueban los
// checks 455 y 581. La OT sí pasa sola, por el disparador de siempre.
if (SOLA && registroId) {
  await consulta(
    `update public.registro_vehiculos set salida_en = now(), salida_por = $2, observacion_salida = 'Sale con su mantenimiento terminado (banco)' where id = $1`,
    [registroId, req.id],
  )
  try {
    const [salio] = await consulta(
      `select o.estado, o.estado_segun, o.estado_segun_detalle,
              (select count(*)::int from public.ot_entregas e where e.orden_id = o.id) as actas,
              (select count(*)::int from public.liberaciones_tesoreria l where l.orden_id = o.id) as liberaciones
         from public.ordenes_trabajo o where o.id = $1`,
      [orden.id],
    )
    comprobar(
      salio.estado === 'ENTREGADA' && salio.estado_segun === 'SALIDA_DEL_VEHICULO' && salio.estado_segun_detalle === `El vehículo salió de la planta el ${HOY}.` &&
        salio.actas === 0 && salio.liberaciones === 0,
      `con la salida del vehículo la OT pasa sola a «Entregada», sin acta ni liberación (${JSON.stringify(salio)})`,
    )
    const deLaOt = await consulta(
      `select titulo from public.notificaciones where origen_tabla = 'ordenes_trabajo' and origen_id = $1 and creado_en > $2`,
      [orden.id, inicio],
    )
    comprobar(deLaOt.length === 0, `y la base no le pide a nadie el acta ni la factura (${deLaOt.length} avisos de la OT${deLaOt.length ? `: ${deLaOt.map((a) => a.titulo).join(' | ')}` : ''})`)

    for (const pantalla of [MONITOR, CELULAR]) {
      const ancho = pantalla.width
      const { pagina, contexto, errores } = await entrar(CUENTAS.administracion, pantalla)
      const cuentas = await loQueEsperaElActa()
      const filas = await teToca(pagina)
      const porLiberar = filas.find((f) => f.texto.includes('liberación de Tesorería'))
      const porActa = filas.find((f) => /esperan? el acta de entrega/.test(f.texto))
      const sinFacturar = filas.find((f) => f.texto.includes('sin facturar') && f.href?.startsWith('/ordenes'))
      comprobar(
        (porLiberar?.cantidad ?? 0) === cuentas.sin_liberar && (porActa?.cantidad ?? 0) === cuentas.liberadas && (sinFacturar?.cantidad ?? 0) === cuentas.por_facturar,
        `${ancho} · «Te toca» no lo cuenta: esperan la liberación ${porLiberar?.cantidad ?? 0} (en la base sin él ${cuentas.sin_liberar}), el acta ${porActa?.cantidad ?? 0} (${cuentas.liberadas}) y la factura ${sinFacturar?.cantidad ?? 0} (${cuentas.por_facturar})`,
      )
      await pagina.goto(`${BASE}/ordenes?acta=falta`, { waitUntil: 'networkidle' })
      comprobar(await pagina.getByLabel('Falta el acta').isChecked().catch(() => false) && (await pagina.locator(`a[href^="/ordenes/${orden.id}"]`).count()) === 0,
        `${ancho} · la lista con «Falta el acta» no lo trae`)
      await pagina.goto(`${BASE}/ordenes?estado=ENTREGADA`, { waitUntil: 'networkidle' })
      const enLaLista = pagina.locator('li, tr').filter({ has: pagina.locator(`a[href^="/ordenes/${orden.id}"]`) }).locator('visible=true')
      await enLaLista.first().waitFor({ timeout: 30000 }).catch(() => {})
      comprobar((await enLaLista.count()) >= 1 && (await enLaLista.locator('[data-sin-acta]').count()) === 0,
        `${ancho} · la lista de entregadas lo trae, sin la marca «Sin acta» (${await enLaLista.count()})`)
      await pagina.goto(`${BASE}/ordenes/${orden.id}`, { waitUntil: 'networkidle' })
      const estado = pagina.locator('[data-estado-de-la-ot="ENTREGADA"]').first()
      const linea = limpio(await estado.innerText().catch(() => ''))
      comprobar(
        linea.startsWith(`Entregada desde el ${HOY}`) && linea.includes('El vehículo salió de la planta ese día.') &&
          (await pagina.locator('[data-le-falta-el-acta]').count()) === 0 && (await pagina.locator('[data-entregada-sin-acta]').count()) === 0,
        `${ancho} · la cabecera dice que la entregó la salida del vehículo, sin avisar que le falte el acta: «${linea}»`,
      )
      comprobar(
        (await pagina.getByRole('button', { name: 'Registrar acta', exact: true }).count()) === 0 &&
          (await pagina.getByRole('button', { name: 'Marcar facturada', exact: true }).count()) === 0,
        `${ancho} · sin «Registrar acta» ni «Marcar facturada»: no le falta nada`,
      )
      await pagina.screenshot({ path: join(CAPTURAS, `mantenimiento-7-${ancho}-entregado-sin-aviso.png`) })
      await pagina.goto(`${BASE}/ordenes/${orden.id}?vista=entrega`, { waitUntil: 'networkidle' })
      const tarjeta = pagina.locator('#salida-de-la-unidad')
      await tarjeta.waitFor({ timeout: 30000 })
      const nota = limpio(await tarjeta.locator('[data-siguiente-de-la-salida="sin-obligacion"]').innerText().catch(() => ''))
      comprobar(
        (await tarjeta.getAttribute('data-ya-salio')) === 'si' && limpio(await tarjeta.innerText()).includes('Este mantenimiento no necesita acta') &&
          nota === `El vehículo salió de la planta el ${HOY}. Si el cliente pide el acta de conformidad, sus pasos empiezan con la liberación de Tesorería.`,
        `${ancho} · la tarjeta «Salida de la unidad» dice que ya salió y que no necesita acta: «${nota}»`,
      )
      comprobar((await sobra(pagina)) <= 0, `${ancho} · nada se sale de la pantalla`)
      await tarjeta.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await pagina.screenshot({ path: join(CAPTURAS, `mantenimiento-8-${ancho}-entregado-salida-de-la-unidad.png`) })
      comprobar(errores.length === 0, `${ancho} · Administración sin errores de consola (${errores.join(' | ')})`)
      await contexto.close()
    }

    // Gerencia: en «Entre áreas» no espera a nadie.
    const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia, MONITOR)
    await pagina.goto(`${BASE}/entre-areas`, { waitUntil: 'networkidle' })
    await pagina.locator('h1').first().waitFor({ timeout: 30000 })
    comprobar((await pagina.locator(`tr[data-entre-areas="orden:${orden.id}"]`).count()) === 0,
      `Gerencia no tiene el mantenimiento entregado en «Entre áreas» (${limpio(await pagina.locator('h1').first().innerText())})`)
    comprobar(errores.length === 0, `Gerencia sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  } finally {
    // El vehículo vuelve a la planta, y la OT a «Terminada»: como las dejaba esta prueba.
    await volverALaPlanta()
  }
  const [alFinal] = await consulta(
    `select o.estado, (select count(*)::int from public.registro_vehiculos v where v.orden_id = o.id and v.salida_en is null and v.anulado_en is null) as en_planta
       from public.ordenes_trabajo o where o.id = $1`,
    [orden.id],
  )
  comprobar(alFinal.estado === 'TERMINADA' && alFinal.en_planta === 1, `al final el vehículo queda en la planta y la OT terminada (${JSON.stringify(alFinal)})`)
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo pasa.' : `\n${fallas.length} fallan:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
