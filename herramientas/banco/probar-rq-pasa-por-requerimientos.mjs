/**
 * Clic real sobre el pedido de un área que pasa primero por Requerimientos
 * (DKS, 2026-12-01; migración 20261201100000), con la cuenta de cada puesto
 * (nunca ADMIN):
 *
 *   1. El supervisor de Producción registra un RQ del área: el botón dice
 *      «Registrar y mandar a Requerimientos», el aviso dice que le llegó a
 *      Requerimientos y en la base nace como PEDIDO. Su tarjeta dice «En
 *      Requerimientos» y el paso de ahora es la validación.
 *   2. Almacén lo ve en su bandeja y no lo puede revisar: espera la validación
 *      de Requerimientos, y la fila dice desde qué día puede seguir sin ella (la
 *      regla 15 pasó de frenar a esperar dos días hábiles, migración
 *      20261226100000). Cuando esos días pasan, le ofrece «Revisar sin validar».
 *   3. Requerimientos lo tiene en «Te toca» del inicio y en la lista, con el
 *      aviso «Ver solo esos» que lleva a `?ver=validar`. Cada pedido dice «Por
 *      validar» y trae Validar, Corregir y Rechazar.
 *   4. Valida el del supervisor con una nota (dos toques: entra una vez): sale
 *      de «Por validar», arriba se dice que quedó, y en la base pasa a
 *      POR_ATENDER con quién, cuándo y la nota; a Almacén le llega «por
 *      revisar» y al supervisor, que se validó.
 *   5. Rechaza el pedido de Maestranza de la demostración con su motivo: queda
 *      ANULADO y a quien lo pidió le llega el motivo.
 *   6. Almacén ya lo puede revisar, sin motivo, y el supervisor ve «Por revisar», la
 *      validación hecha y la nota.
 *
 * Capturas a 390 y 1440 en CAPTURAS/rq-pasa-por-requerimientos.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE, CAPTURAS,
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
const cuenta = (puesto) => `${puesto}.local@metalwork.test`
const CUENTAS = { produccion: cuenta('sup.prd'), almacen: cuenta('almacen'), requerimientos: cuenta('requerimientos') }
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
const carpeta = join(CAPTURAS, 'rq-pasa-por-requerimientos')
mkdirSync(carpeta, { recursive: true })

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
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
async function ir(pagina, url) {
  await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina)
}
/** Cambia cuándo se registró el pedido, para que ya hayan pasado (o no) sus días de espera. Solo en el banco. */
async function registradoEn(id, cuando) {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query('update public.requerimientos set creado_en = $2::timestamptz where id = $1', [id, cuando])
  await base.query('commit')
}
/** Una captura que no sale es una falla, no un silencio. */
async function capturar(objetivo, nombre, opciones = {}) {
  try {
    await objetivo.screenshot({ path: join(carpeta, nombre), ...opciones })
  } catch (e) {
    comprobar(false, `captura ${nombre}: ${e.message.split('\n')[0]}`)
  }
}

const [insumo] = await consulta(
  `select v.codigo from public.v_existencias_materiales v join public.materiales m on m.id = v.material_id
    where m.activo and not m.unidad_pendiente and v.disponible >= 2 and v.codigo not like 'AUD-%' and v.codigo not like 'CHK%'
    order by v.disponible desc, v.descripcion limit 1`,
)
if (!insumo) throw new Error('No hay en el banco un insumo con existencia.')
const [usuarios] = await consulta(
  `select (select id::text from public.usuarios where correo = $1) as supervisor,
          (select id::text from public.usuarios where correo = $2) as requerimientos,
          (select id::text from public.usuarios where correo = $3) as almacen`,
  [CUENTAS.produccion, CUENTAS.requerimientos, CUENTAS.almacen],
)
// El pedido de Maestranza que deja la demostración: es el que se rechaza.
const [deMaestranza] = await consulta(
  `select r.id::text, r.numero, r.creado_por::text from public.requerimientos r join public.areas a on a.id = r.area_id
    where r.estado = 'PEDIDO' and a.nombre = 'Maestranza' order by r.numero limit 1`,
)
if (!deMaestranza) throw new Error('La demostración no dejó un pedido de Maestranza por validar: rehaz el banco con preparar.sh.')

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, ancho = 1440) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2 })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

const sello = Date.now().toString().slice(-6)
let numero = ''
let rqId = ''

// ------------------------------------------------ 1. El supervisor de Producción registra
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.produccion)
  await ir(pagina, `${BASE}/requerimientos`)
  await pagina.getByRole('button', { name: 'Nuevo requerimiento', exact: true }).click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.locator('input[name="rq-destino"]').first().waitFor({ timeout: 15000 })
  comprobar(limpio(await ventana.innerText()).includes('le llega primero a Requerimientos, que lo valida y lo pasa a Almacén'),
    'la ventana dice que le llega primero a Requerimientos')
  await ventana.locator('input[name="rq-destino"][value="AREA"]').check()
  await ventana.locator('#rq-justificacion').fill(`Para el área de Producción: pedido del banco (${sello}).`)
  await ventana.locator('[id^="rq-mat-"]').first().click()
  await pagina.keyboard.type(insumo.codigo)
  await pagina.getByRole('option').filter({ hasText: insumo.codigo }).first().click()
  await ventana.locator('[id^="rq-cant-"]').first().fill('2')
  const enviar = ventana.getByRole('button', { name: 'Registrar y mandar a Requerimientos' })
  comprobar((await enviar.count()) === 1, 'el botón dice «Registrar y mandar a Requerimientos»')
  await capturar(pagina, 'formulario-supervisor-1440.png')
  await enviar.click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  const aviso = pagina.locator('p[role="status"]', { hasText: /RQ-\d{4}-\d{4}/ }).first()
  await aviso.waitFor({ timeout: 20000 })
  const texto = limpio(await aviso.innerText())
  numero = (texto.match(/RQ-\d{4}-\d{4}/) ?? [''])[0]
  comprobar(texto.includes('Le llegó a Requerimientos para validarlo'), `el aviso dice a quién le llegó: «${texto}»`)
  const [fila] = await consulta(`select id::text, estado, validado_en from public.requerimientos where numero = $1`, [numero])
  rqId = fila?.id ?? ''
  comprobar(fila?.estado === 'PEDIDO' && fila.validado_en === null, `en la base nace como pedido (${JSON.stringify(fila)})`)
  const avisos = await consulta(
    `select n.titulo from public.notificaciones n where n.origen_id = $1 and n.usuario_id = $2`,
    [rqId, usuarios.requerimientos],
  )
  comprobar(avisos.some((a) => a.titulo === `Pedido por validar: ${numero}`), `a Requerimientos le llegó «Pedido por validar» (${avisos.map((a) => a.titulo).join(' | ')})`)
  const aAlmacen = await consulta(`select count(*)::int as n from public.notificaciones where origen_id = $1 and usuario_id = $2`, [rqId, usuarios.almacen])
  comprobar(aAlmacen[0].n === 0, `a Almacén todavía no le llega nada (${aAlmacen[0].n})`)
  comprobar(errores.length === 0, `sin errores de consola como Producción ${errores.join(' | ')}`)
  await contexto.close()
}
if (!rqId) throw new Error('No se registró el pedido: lo demás no tiene qué mirar.')

for (const ancho of [390, 1440]) {
  const { pagina, contexto } = await entrar(CUENTAS.produccion, ancho)
  await ir(pagina, `${BASE}/requerimientos`)
  const tarjeta = pagina.locator(`[data-rq="${numero}"]`)
  await tarjeta.waitFor({ timeout: 15000 })
  comprobar(limpio(await tarjeta.innerText()).includes('En Requerimientos'), `su tarjeta dice «En Requerimientos» (${ancho})`)
  comprobar((await tarjeta.locator('[data-paso="VALIDACION"][aria-current="step"]').count()) === 1, `el paso de ahora es la validación (${ancho})`)
  comprobar((await tarjeta.getByRole('button', { name: /^Validar/ }).count()) === 0, `el supervisor no ve «Validar» (${ancho})`)
  await capturar(tarjeta, `tarjeta-supervisor-pedido-${ancho}.png`)
  await contexto.close()
}

// ------------------------------------------------ 2. Almacén lo ve y todavía no lo revisa
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen)
  await ir(pagina, `${BASE}/requerimientos/atencion`)
  await pagina.locator('h1').first().waitFor({ timeout: 15000 })
  // Con la regla 15 en espera (migración 20261226100000), Almacén ve el pedido desde que se registra: dice de quién
  // espera y desde qué día sigue sin ella. Antes no salía en su bandeja hasta que Requerimientos lo validaba.
  const [regla] = await consulta(`select modo, dias_de_espera from public.reglas_entre_areas where codigo = 'PEDIDO_VALIDADO_PARA_ALMACEN'`)
  comprobar(regla?.modo === 'ESPERA' && regla.dias_de_espera > 0, `en la base, Almacén espera a Requerimientos unos días, no para siempre (${JSON.stringify(regla)})`)
  const fila = pagina.locator('tbody tr', { hasText: numero })
  const espera = limpio(await fila.locator('[data-espera-validacion]').innerText().catch(() => ''))
  comprobar(espera.includes('Espera la validación de Requerimientos') && /desde el \d{2}\/\d{2}\/\d{4} puedes revisarlo sin esperar/.test(espera),
    `Almacén ve el ${numero} esperando a Requerimientos: «${espera}»`)
  comprobar((await fila.count()) === 1 && (await fila.getByRole('button', { name: /Revisar/ }).count()) === 0, 'y todavía no lo puede revisar')
  // En «Historial» (?vista=todos), igual: se ve y no se revisa.
  await ir(pagina, `${BASE}/requerimientos/atencion?vista=todos`)
  await pagina.locator('h1').first().waitFor({ timeout: 15000 })
  comprobar((await fila.count()) === 1 && (await fila.getByRole('button', { name: /Revisar/ }).count()) === 0, 'ni en «Historial» (?vista=todos)')
  // Pasados sus días, y solo entonces, se ofrece seguir sin la validación. Después queda como estaba, para validarlo.
  const [{ creado_en: registrado }] = await consulta('select creado_en::text from public.requerimientos where id = $1', [rqId])
  const [{ hace }] = await consulta(`select (now() - interval '10 days')::text as hace`)
  await registradoEn(rqId, hace)
  await ir(pagina, `${BASE}/requerimientos/atencion`)
  comprobar((await fila.getByRole('button', { name: 'Revisar sin validar' }).count()) === 1 && (await fila.locator('[data-espera-validacion]').count()) === 0,
    'cuando pasan sus días hábiles, Almacén tiene «Revisar sin validar»')
  await registradoEn(rqId, registrado)
  comprobar(errores.length === 0, `sin errores de consola como Almacén ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 3. Requerimientos lo tiene
for (const ancho of [390, 1440]) {
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos, ancho)
  await ir(pagina, `${BASE}/`)
  const main = limpio(await pagina.locator('main').innerText())
  comprobar(/pedidos de las áreas esperan que los valides/.test(main), `«Te toca» dice los pedidos por validar (${ancho})`)
  await capturar(pagina, `inicio-requerimientos-${ancho}.png`)

  await ir(pagina, `${BASE}/requerimientos`)
  const banda = pagina.locator('[data-pedidos-por-validar]')
  await banda.waitFor({ timeout: 15000 })
  comprobar(limpio(await banda.innerText()).includes('esperan que los valides'), `la lista avisa los pedidos: «${limpio(await banda.innerText())}» (${ancho})`)
  await banda.getByRole('link').click()
  await pagina.waitForURL(/ver=validar/, { timeout: 15000 })
  await quieta(pagina)
  const tarjetas = pagina.locator('[data-rq]')
  await tarjetas.first().waitFor({ timeout: 15000 })
  const numeros = await tarjetas.evaluateAll((ts) => ts.map((t) => t.getAttribute('data-rq')))
  comprobar(numeros.includes(numero) && numeros.includes(deMaestranza.numero), `«Por validar» trae los dos pedidos (${numeros.join(', ')}) (${ancho})`)
  // Lo que espera va primero: la primera tarjeta se ve al entrar, sin las cifras de todos los RQ encima.
  const arriba = (await tarjetas.first().boundingBox())?.y ?? 9999
  comprobar(arriba < (ancho === 390 ? 700 : 600), `la primera tarjeta empieza a la vista (${Math.round(arriba)} px) (${ancho})`)
  const suya = pagina.locator(`[data-rq="${numero}"]`)
  const textoSuyo = limpio(await suya.innerText())
  comprobar(textoSuyo.includes('Por validar'), `la tarjeta dice «Por validar» (${ancho})`)
  for (const boton of [/^Validar el pedido/, /^Corregir el requerimiento/, /^Rechazar el pedido/]) {
    comprobar((await suya.getByRole('button', { name: boton }).count()) === 1, `trae el botón ${boton} (${ancho})`)
  }
  await capturar(pagina, `por-validar-${ancho}.png`, { fullPage: ancho === 390 })
  comprobar(errores.length === 0, `sin errores de consola como Requerimientos (${ancho}) ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 4 y 5. Valida uno y rechaza el otro
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos)
  await ir(pagina, `${BASE}/requerimientos?ver=validar`)
  const suya = pagina.locator(`[data-rq="${numero}"]`)
  await suya.waitFor({ timeout: 15000 })
  await suya.getByRole('button', { name: /^Validar el pedido/ }).click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.waitFor({ timeout: 10000 })
  await ventana.locator('textarea[name="nota"]').fill(`Revisar primero el almacén de consumibles (${sello}).`)
  await capturar(ventana, 'ventana-validar-1440.png')
  const validar = ventana.getByRole('button', { name: 'Validar y pasar a Almacén' })
  await validar.click()
  await validar.click({ timeout: 800 }).catch(() => {})
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  await suya.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  comprobar((await suya.count()) === 0, `el ${numero} sale de «Por validar»`)
  const aviso = pagina.locator('[data-aviso-del-pedido]')
  const textoAviso = limpio(await aviso.innerText())
  comprobar(textoAviso.includes(`Pedido ${numero} validado`), `arriba dice que quedó: «${textoAviso}»`)
  const [fila] = await consulta(
    `select estado, validado_por::text, nota_validacion, validado_en is not null as con_fecha from public.requerimientos where id = $1`,
    [rqId],
  )
  comprobar(fila.estado === 'POR_ATENDER' && fila.validado_por === usuarios.requerimientos && fila.con_fecha && fila.nota_validacion?.includes(sello),
    `en la base pasa a Almacén con quién, cuándo y la nota (${JSON.stringify(fila)})`)
  const avisos = await consulta(`select usuario_id::text, titulo from public.notificaciones where origen_id = $1 order by creado_en`, [rqId])
  comprobar(avisos.filter((a) => a.titulo === `Requerimiento por revisar: ${numero}` && a.usuario_id === usuarios.almacen).length === 1,
    'a Almacén le llegó «Requerimiento por revisar» una vez')
  comprobar(avisos.filter((a) => a.titulo === `Pedido validado: ${numero}` && a.usuario_id === usuarios.supervisor).length === 1,
    'al supervisor le llegó «Pedido validado» una vez')

  // El de Maestranza se rechaza con su motivo.
  const otra = pagina.locator(`[data-rq="${deMaestranza.numero}"]`)
  await otra.getByRole('button', { name: /^Rechazar el pedido/ }).click()
  await ventana.waitFor({ timeout: 10000 })
  await ventana.locator('textarea[name="motivo"]').fill(`Ya se pidió en otro RQ del banco (${sello}).`)
  await capturar(ventana, 'ventana-rechazar-1440.png')
  await ventana.getByRole('button', { name: 'Rechazar', exact: true }).click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  // El rechazo corrige lo que se ve: al cerrarse la ventana, la tarjeta ya no está en «Por validar».
  comprobar((await otra.count()) === 0, `al cerrarse la ventana el ${deMaestranza.numero} ya salió de la lista`)
  comprobar(limpio(await aviso.innerText()).includes(`Pedido ${deMaestranza.numero} rechazado`), `arriba dice que se rechazó: «${limpio(await aviso.innerText())}»`)
  const [rechazado] = await consulta(`select estado, motivo_anulacion, anulado_por::text from public.requerimientos where id = $1`, [deMaestranza.id])
  comprobar(rechazado.estado === 'ANULADO' && rechazado.motivo_anulacion.includes(sello) && rechazado.anulado_por === usuarios.requerimientos,
    `el de Maestranza queda anulado con su motivo (${JSON.stringify(rechazado)})`)
  const [alAutor] = await consulta(
    `select count(*)::int as n from public.notificaciones where origen_id = $1 and usuario_id = $2 and titulo = $3`,
    [deMaestranza.id, deMaestranza.creado_por, `Pedido rechazado: ${deMaestranza.numero}`],
  )
  comprobar(alAutor.n === 1, 'a quien lo pidió le llegó «Pedido rechazado»')
  await capturar(pagina, 'por-validar-vacio-1440.png')
  comprobar(errores.length === 0, `sin errores de consola al validar y rechazar ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 6. Almacén ya lo tiene; el supervisor lo ve validado
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen)
  await ir(pagina, `${BASE}/requerimientos/atencion`)
  const fila = pagina.locator('[data-rq], tbody tr', { hasText: numero }).first()
  await fila.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await fila.getByRole('button', { name: 'Revisar stock', exact: true }).count()) === 1 && (await fila.locator('[data-espera-validacion]').count()) === 0,
    `Almacén ya puede revisar el ${numero}, sin esperar a nadie`)
  comprobar(errores.length === 0, `sin errores de consola como Almacén ${errores.join(' | ')}`)
  await contexto.close()
}
for (const ancho of [390, 1440]) {
  const { pagina, contexto } = await entrar(CUENTAS.produccion, ancho)
  await ir(pagina, `${BASE}/requerimientos`)
  const tarjeta = pagina.locator(`[data-rq="${numero}"]`)
  await tarjeta.waitFor({ timeout: 15000 })
  const texto = limpio(await tarjeta.innerText())
  comprobar(texto.includes('Por revisar'), `su tarjeta dice «Por revisar» (${ancho})`)
  comprobar((await tarjeta.locator('[data-paso="REVISION"][aria-current="step"]').count()) === 1, `el paso de ahora es la revisión de Almacén (${ancho})`)
  comprobar((await tarjeta.locator('[data-nota-validacion]').count()) === 1, `la nota de Requerimientos se ve (${ancho})`)
  await capturar(tarjeta, `tarjeta-supervisor-validado-${ancho}.png`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
