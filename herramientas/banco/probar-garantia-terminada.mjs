/**
 * Recorre con clic real la salida del vehículo de garantía (migración
 * 20261021120000), con la cuenta de cada puesto (nunca ADMIN). DKS lo decidió
 * el 2026-10-21: «Administración la marca terminada cuando el taller avisa, y
 * con el visto de Tesorería el vehículo sale».
 *
 *   1. Requerimientos, en el celular: con el motivo «Garantía» la ventana del
 *      ingreso pide el N.º de la OT de garantía, no el código de la unidad
 *      (migración 20261120500000), y muestra su unidad. El ingreso queda atado
 *      a ella con el código «OT 9443-AAAA»; la salida queda apagada y dice que
 *      espera a Administración, sin hablar del avance del código.
 *   2. Gerencia abre la OT de garantía: dice que está por terminar, sin botón.
 *   3. Administración la da por terminada desde la OT, con una nota: la OT pasa
 *      a «Terminada» sola, porque su estado sale de lo registrado (migración
 *      20261221100000, plan de áreas independientes, entrega 2), y a
 *      Requerimientos le llega el aviso. Si la regla del estado de la OT vuelve
 *      a frenar, la OT no cambia de estado: la sonda lee la regla de hoy y
 *      espera lo que corresponde. La garantía solo cambia de estado: terminada,
 *      la cabecera dice que la entrega la salida de su vehículo, sin acta; no
 *      se ofrece «Registrar entrega», y la tarjeta «Salida de la unidad» dice
 *      que no necesita acta.
 *   4. Requerimientos ve la garantía terminada en la lista y en el detalle, y
 *      el detalle ya no dice que espera el avance.
 *
 * El visto de Tesorería y la salida los prueba la base en el check 416.
 *
 * Arma, como dueño de la base del banco, el código de la unidad F3P-772 (el que
 * le dio su OT en la demostración; BANCO_GAR_26/43 si no tiene) y su OT de
 * garantía 9443-AAAA aprobada. Si una vuelta anterior la dio
 * por terminada, quita esa marca (es la base local del banco): sin la marca, la
 * base devuelve la OT sola a «Aprobada».
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE, CAPTURAS.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
// El de la unidad F3P-772: el que le dio su OT en la demostración o, si no
// tiene, este.
let CODIGO = 'BANCO_GAR_26/43'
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

// ------------------------------------------------------------ armazón
const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric' }).format(new Date())
const NUMERO = `9443-${anio}`
await consulta(`update public.unidades set codigo_interno = $1 where placa = 'F3P-772' and codigo_interno is null`, [CODIGO])
CODIGO = (await consulta(`select codigo_interno from public.unidades where placa = 'F3P-772'`))[0]?.codigo_interno ?? CODIGO
const [unidad] = await consulta(
  `select u.id, u.cliente_id, c.razon_social, (select o.sede_id from public.ordenes_trabajo o where o.unidad_id = u.id limit 1) as sede_id
     from public.unidades u join public.clientes c on c.id = u.cliente_id where u.codigo_interno = $1`,
  [CODIGO],
)
if (!unidad?.sede_id) throw new Error('El banco no tiene la unidad F3P-772 con su OT: rehaz la base con preparar.sh.')
let [orden] = await consulta(`select id, estado from public.ordenes_trabajo where numero = $1`, [NUMERO])
if (!orden) {
  ;[orden] = await consulta(
    `insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
     values ($1, $2, $3, $4, 'GARANTIA', 'NORMAL', 'Garantía del banco: compuerta que no cierra', 'APROBADA') returning id, estado`,
    [NUMERO, unidad.cliente_id, unidad.id, unidad.sede_id],
  )
}
await consulta(`delete from public.ot_garantia_terminada where orden_id = $1`, [orden.id])
// Desde que el estado sale de lo registrado, la marca también termina la OT, y
// quitarla la devuelve sola a «Aprobada»: se vuelve a leer cómo quedó.
;[orden] = await consulta(`select id, estado from public.ordenes_trabajo where id = $1`, [orden.id])
if (['TERMINADA', 'ENTREGADA', 'FACTURADA', 'ANULADA'].includes(orden.estado)) {
  throw new Error(`La OT de garantía ${NUMERO} quedó ${orden.estado} de una vuelta anterior y no volvió sola: rehaz la base con preparar.sh.`)
}
// Con la regla del estado de la OT quitada (n.º 7 de «Entre áreas»), dar por
// terminada la garantía pasa la OT a «Terminada»; si frena, no la mueve.
const [reglaDelEstado] = await consulta(`select modo from public.reglas_entre_areas where codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT'`)
const SOLA = reglaDelEstado?.modo === 'SE_QUITA'
// Si una vuelta anterior lo dejó en la planta, se anula ese ingreso (no se borra).
await consulta(
  `update public.registro_vehiculos set anulado_en = now(), anulado_por = ingreso_por, motivo_anulacion = 'Vuelta anterior del banco'
    where (codigo_interno = $1 or orden_id = $2 or unidad_id = $3) and salida_en is null and anulado_en is null`,
  [CODIGO, orden.id, unidad.id],
)
const CODIGO_OT = `OT ${NUMERO}`
const [req] = await consulta(`select id from public.usuarios where correo = $1`, [CUENTAS.requerimientos])
const [adm] = await consulta(`select id from public.usuarios where correo = $1`, [CUENTAS.administracion])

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
const fotos = join(CAPTURAS, 'fotos-garantia')
mkdirSync(fotos, { recursive: true })
{
  const p = await (await navegador.newContext()).newPage()
  const datos = await p.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 480
    const g = c.getContext('2d')
    g.fillStyle = '#a87'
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

// ---------------------------------------- 1. Requerimientos, en el celular
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos, CELULAR)
  await pagina.goto(`${BASE}/vehiculos`, { waitUntil: 'networkidle' })
  await pagina.getByRole('button', { name: 'Registrar ingreso' }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('#veh-motivo').selectOption('GARANTIA')
  comprobar((await v.locator('#veh-codigo').count()) === 0, 'por garantía ya no se pide el código interno')
  const sinLista = limpio(await v.locator('#veh-orden').innerText())
  let porGarantia = []
  if (!sinLista.includes('No hay OT')) {
    await v.locator('#veh-orden').click()
    await v.getByRole('listbox').getByRole('option').first().waitFor({ timeout: 10000 }).catch(() => {})
    // Las opciones de la lista de OT, no las del motivo (que también son `option`).
    porGarantia = (await v.getByRole('listbox').getByRole('option').allInnerTexts()).map(limpio)
  }
  const nuestro = porGarantia.find((o) => o.includes(NUMERO))
  comprobar(Boolean(nuestro) && nuestro.includes('F3P-772'), `por garantía se ofrece su OT por el número, con la placa («${nuestro}»)`)
  await v.getByRole('option', { name: new RegExp(NUMERO) }).click()
  const resumen = limpio(await v.locator(`[data-ot-elegida="${NUMERO}"]`).innerText())
  comprobar(resumen.includes(CODIGO_OT) && resumen.includes(unidad.razon_social), `el elegido dice cómo se costea y de quién es: «${resumen}»`)
  comprobar((await v.locator('#veh-placa').inputValue()).includes('F3P'), 'y trae la placa de su unidad')
  await v.locator('#veh-obs').fill('Vuelve por la compuerta')
  await v.locator('input[type="file"]:not([capture])').setInputFiles(join(fotos, 'entra.jpg'))
  await pagina.waitForFunction(() => !document.body.innerText.includes('subiendo…'), null, { timeout: 60000 })
  await v.getByRole('button', { name: 'Registrar ingreso' }).click()
  // La fila y el formulario tienen su región de estado montada y vacía: se espera la que dice algo.
  await pagina.locator('[role="status"]').filter({ hasText: /\S/ }).first().waitFor({ timeout: 20000 })

  const [reg] = await consulta(
    `select id, codigo_interno from public.registro_vehiculos where orden_id = $1 and salida_en is null and anulado_en is null`,
    [orden.id],
  )
  registroId = reg?.id ?? null
  comprobar(reg?.codigo_interno === CODIGO_OT, `en la base: el ingreso queda atado a la OT de garantía, con el código ${reg?.codigo_interno}`)

  await pagina.reload({ waitUntil: 'networkidle' })
  const fila = pagina.locator('tbody tr', { hasText: CODIGO_OT })
  await fila.first().waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(await fila.getByRole('button', { name: 'Marcar salida' }).isDisabled(), 'en la lista, «Marcar salida» queda apagado')
  const porque = limpio(await fila.locator('[data-bloqueo-salida]:visible').innerText().catch(() => ''))
  comprobar(porque.includes('Administración todavía no da por terminada la garantía') && !porque.includes('%'),
    `y dice que espera a Administración, sin hablar del avance: «${porque}»`)
  const situacion = limpio(await fila.locator('[data-garantia-salida]:visible').first().innerText().catch(() => ''))
  comprobar(situacion.includes(NUMERO) && situacion.includes('por terminar') && (await fila.locator('[data-avance-salida]').count()) === 0,
    `la fila muestra la garantía en vez del avance: «${situacion}»`)
  await pagina.screenshot({ path: join(CAPTURAS, 'garantia-1-lista-por-terminar.png'), fullPage: true })

  await pagina.goto(`${BASE}/vehiculos/${registroId}`, { waitUntil: 'networkidle' })
  const dato = limpio(await pagina.locator('[data-garantia-salida]').innerText().catch(() => ''))
  comprobar(dato.includes(NUMERO) && dato.includes('· por terminar'), `el detalle dice «${dato}»`)
  comprobar((await pagina.locator('[data-avance-salida]').count()) === 0, 'y no muestra el avance del código')
  comprobar(errores.length === 0, `Requerimientos sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------- 2. Gerencia mira, sin botón
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia)
  await pagina.goto(`${BASE}/ordenes/${orden.id}`, { waitUntil: 'networkidle' })
  const insignia = await pagina.locator('h1').getByText('Garantía por terminar', { exact: true }).count()
  comprobar(insignia === 1, 'el título lleva la insignia «Garantía por terminar» junto al estado')
  const aviso = limpio(await pagina.getByText('Garantía por terminar.').locator('..').innerText().catch(() => ''))
  comprobar(aviso.includes('Administración la da por terminada'), `Gerencia ve que la garantía está por terminar: «${aviso}»`)
  comprobar((await pagina.getByRole('button', { name: 'Dar por terminada la garantía' }).count()) === 0, 'y no tiene el botón')
  comprobar(errores.length === 0, `Gerencia sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------- 3. Administración la da por terminada
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.administracion)
  await pagina.goto(`${BASE}/ordenes/${orden.id}`, { waitUntil: 'networkidle' })
  const boton = pagina.getByRole('button', { name: 'Dar por terminada la garantía' })
  comprobar((await boton.count()) === 1, 'Administración ve el botón «Dar por terminada la garantía»')
  await pagina.screenshot({ path: join(CAPTURAS, 'garantia-2-ot-por-terminar.png'), fullPage: true })
  await boton.click()
  const v = pagina.locator('[role="dialog"]')
  comprobar(
    limpio(await v.innerText()).includes(SOLA ? 'La OT pasa a «Terminada».' : 'La OT no cambia de estado.'),
    `la ventana dice qué pasa antes de confirmar: ${SOLA ? 'la OT pasa a «Terminada»' : 'la OT no cambia de estado'}`,
  )
  await v.locator('#nota_garantia').fill('  Compuerta   cambiada, avisó Maestranza ')
  // Tres toques: entra una sola vez.
  const confirmar = v.getByRole('button', { name: 'Dar por terminada', exact: true })
  await Promise.all([1, 2, 3].map(() => confirmar.click({ force: true, timeout: 2000 }).catch(() => {})))
  await pagina.getByText('Garantía terminada', { exact: false }).first().waitFor({ timeout: 20000 })
  const hecho = limpio(await pagina.locator('p[role="status"]', { hasText: 'Garantía terminada' }).innerText().catch(() => ''))
  comprobar(hecho.includes('Compuerta cambiada, avisó Maestranza') && hecho.includes('sale con el visto de Tesorería'), `la OT dice «${hecho}»`)
  comprobar((await pagina.getByRole('button', { name: 'Dar por terminada la garantía' }).count()) === 0, 'y el botón ya no está')
  if (SOLA) {
    // El estado ya lo dice: la insignia de la garantía deja de hacer falta junto a «Terminada».
    comprobar(
      (await pagina.locator('h1').getByText('Terminada', { exact: true }).count()) === 1 &&
        (await pagina.locator('h1').getByText(/^Garantía (terminada|por terminar)$/).count()) === 0,
      'y el título dice «Terminada», sin repetirlo con la insignia de la garantía',
    )
    const linea = limpio(await pagina.locator('[data-estado-de-la-ot="TERMINADA"]').first().innerText().catch(() => ''))
    comprobar(
      // La cabecera no repite el día: está terminada desde el mismo día de la marca.
      linea.includes('Terminada desde el') && linea.includes('Administración dio por terminada la garantía ese día.'),
      `y debajo, desde cuándo y por qué: «${linea}»`,
    )
    // La garantía solo cambia de estado: la entrega la salida de su vehículo y
    // no se le pide el acta, así que tampoco se ofrece registrarla.
    comprobar(
      linea.includes('Pasa a «Entregada» sola cuando se registra la salida de su vehículo; no necesita acta de conformidad, salvo que el cliente la pida.') &&
        (await pagina.getByRole('button', { name: 'Registrar entrega', exact: true }).count()) === 0,
      'la cabecera dice que la entrega la salida de su vehículo, sin acta, y no ofrece «Registrar entrega»',
    )
  } else {
    comprobar((await pagina.locator('h1').getByText('Garantía terminada', { exact: true }).count()) === 1, 'y el título dice «Garantía terminada»')
  }
  await pagina.screenshot({ path: join(CAPTURAS, 'garantia-3-ot-terminada.png'), fullPage: true })

  const marcas = await consulta(`select terminada_por, nota from public.ot_garantia_terminada where orden_id = $1`, [orden.id])
  comprobar(marcas.length === 1 && marcas[0].terminada_por === adm.id && marcas[0].nota === 'Compuerta cambiada, avisó Maestranza',
    `en la base: una marca, de Administración, con su nota (${marcas.length})`)
  const [despues] = await consulta(`select estado, estado_segun, estado_segun_detalle from public.ordenes_trabajo where id = $1`, [orden.id])
  if (SOLA) {
    comprobar(
      despues.estado === 'TERMINADA' && despues.estado_segun === 'TRABAJO_TERMINADO' &&
        (despues.estado_segun_detalle ?? '').startsWith('Administración dio por terminada la garantía el '),
      `la OT pasó sola de ${orden.estado} a «Terminada», y la base dejó escrito por qué (${despues.estado} · ${despues.estado_segun} · «${despues.estado_segun_detalle}»)`,
    )
  } else {
    comprobar(despues.estado === orden.estado, `la OT sigue ${despues.estado}`)
  }
  const avisos = await consulta(
    `select ruta from public.notificaciones where usuario_id = $1 and origen_id = $2 and titulo = $3`,
    [req.id, registroId, `La garantía de la OT ${NUMERO} está terminada`],
  )
  comprobar(avisos.length === 1 && avisos[0].ruta === `/vehiculos/${registroId}`, 'a Requerimientos le llega el aviso, con el enlace al vehículo')
  if (SOLA) {
    await pagina.goto(`${BASE}/ordenes/${orden.id}?vista=entrega`, { waitUntil: 'networkidle' })
    const tarjeta = pagina.locator('#salida-de-la-unidad')
    await tarjeta.waitFor({ timeout: 30000 }).catch(() => {})
    const dice = limpio(await tarjeta.innerText().catch(() => ''))
    comprobar(
      (await tarjeta.locator('[data-siguiente-de-la-salida="sin-obligacion"]').count()) === 1 && dice.includes('Esta garantía no necesita acta') &&
        !dice.includes('de 4 pasos registrados'),
      `la tarjeta «Salida de la unidad» dice que la garantía no necesita acta, sin «0 de 4»: «${dice.slice(0, 200)}»`,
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
      `los pasos del acta van plegados bajo «Si el cliente pide el acta de conformidad»${(await liberar.count()) ? ', con «Liberar salida» en segundo plano' : ''}: «${adentro.slice(0, 120)}»`)
    if ((await pliegue.count()) === 1) await pliegue.locator('summary').click()
    await pagina.screenshot({ path: join(CAPTURAS, 'garantia-3b-salida-de-la-unidad.png') })
  }
  comprobar(errores.length === 0, `Administración sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ---------------------------------------- 4. Requerimientos la ve terminada
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos, CELULAR)
  await pagina.goto(`${BASE}/vehiculos`, { waitUntil: 'networkidle' })
  const fila = pagina.locator('tbody tr', { hasText: CODIGO_OT })
  await fila.first().waitFor({ timeout: 15000 }).catch(() => {})
  const situacion = limpio(await fila.locator('[data-garantia-salida]:visible').first().innerText().catch(() => ''))
  // Lo que detiene la salida con el trabajo hecho va aparte, en la insignia ámbar.
  const detiene = limpio(await fila.locator('[data-falta-para-salir]:visible').first().innerText().catch(() => ''))
  comprobar(situacion.endsWith('· terminada') && detiene === 'Falta Tesorería', `la fila dice «${situacion}» y «${detiene}»`)
  comprobar(await fila.getByRole('button', { name: 'Marcar salida' }).isDisabled(), 'sin el visto de Tesorería sigue sin salir')
  await pagina.goto(`${BASE}/vehiculos/${registroId}`, { waitUntil: 'networkidle' })
  const dato = limpio(await pagina.locator('[data-garantia-salida]').innerText().catch(() => ''))
  comprobar(dato.includes('· terminada'), `el detalle dice «${dato}»`)
  const revision = limpio(await pagina.locator('#revision-salida').innerText().catch(() => ''))
  comprobar(!revision.includes('100 %') && !revision.includes('dé por terminada'),
    `la revisión de Tesorería ya no espera el avance ni la garantía: «${revision.slice(0, 160)}»`)
  await pagina.screenshot({ path: join(CAPTURAS, 'garantia-4-detalle-terminada.png'), fullPage: true })
  comprobar(errores.length === 0, `Requerimientos sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo pasa.' : `\n${fallas.length} fallan:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
