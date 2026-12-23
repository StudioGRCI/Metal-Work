/**
 * Recorre con clic real «el código interno que ya lleva trabajo no se cambia»
 * (migración 20270103100000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Administración abre «Editar OT» en la OT de la demostración con más cosas
 *      registradas: el código está para leer, con el motivo en su caja antes de
 *      escribir nada y la lista entera en su pliegue, en el teléfono y en el
 *      monitor, claro y oscuro. Escribir en él no hace nada, y la descripción se
 *      corrige igual.
 *   2. En la que nadie usó, el código se corrige: tres toques, un solo cambio. A
 *      Diseño, que ya había leído su aviso, le llega el código nuevo con su enlace;
 *      el que tenía pintado o el que ya salió al celular también llevan al nuevo.
 *   3. Si se registra algo con la ventana ya abierta, la base lo rechaza: el
 *      motivo sale en el campo, con el cursor ahí y lo escrito todavía puesto.
 *      «Volver a …» repone el código, y al cerrar y abrir ya está para leer.
 *   4. A la OT sin código se le da el suyo, llegando con `?editar=codigo`. El que
 *      ya tiene algo registrado y no es de ninguna unidad se confirma antes.
 *   5. La unidad con otra OT, aunque esté anulada, dice cuál y no deja tocarlo.
 *   6. Si no se pudo preguntar qué lleva, el código queda para leer y lo dice, y
 *      lo demás se guarda. En una base sin la migración se corrige como antes.
 *   7. Diseño y Ventas, que escriben la unidad por la API, tampoco lo cambian.
 *   8. Gerencia, que consulta, no tiene «Editar OT».
 *
 * Siembra sus cinco unidades con su OT, con códigos PRB_COD…; se quedan en el
 * banco: nada numerado se borra. La OT del paso 1 es la 0001 de `preparar.sh`,
 * y su descripción vuelve a como estaba.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_URL
 * (http://127.0.0.1:5599), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const API = process.env.BANCO_URL ?? 'http://127.0.0.1:5599'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const TELEFONO = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }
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
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]
const codigoDe = async (unidad) => (await uno('select codigo_interno from public.unidades where id = $1', [unidad])).codigo_interno

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(correo, viewport, tema = 'light') {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, colorScheme: tema, timezoneId: 'America/Lima' })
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
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
/** Abre «Editar OT» y devuelve la ventana, el campo del código y lo que dice debajo. */
async function editar(pagina, orden) {
  await pagina.goto(`${BASE}/ordenes/${orden}`, { waitUntil: 'networkidle' })
  await pagina.getByRole('button', { name: 'Editar OT', exact: true }).click()
  return laVentana(pagina)
}
async function laVentana(pagina) {
  const v = pagina.locator(VENTANA)
  await v.waitFor({ timeout: 15000 })
  const campo = v.locator('#editar-codigo')
  return { v, campo }
}
/** El texto atado al campo: lo que se lee debajo y lo que dice el lector de pantalla. */
const loQueDice = async (campo) => limpio(await campo.evaluate((el) =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.innerText ?? '').join(' ')))
const seSale = (v) => v.evaluate((el) => Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth))
const captura = async (pagina, nombre) => {
  await pagina.waitForTimeout(250)
  await pagina.screenshot({ path: `${CAPTURAS}/${nombre}.png` })
}

// ------------------------------------------------------------ armazón
const sello = Date.now().toString().slice(-6)
const { id: cliente } = await uno(`select id from public.clientes where activo order by creado_en limit 1`)
const { id: sede } = await uno(`select id from public.sedes order by creado_en limit 1`)
const sembrar = async (codigo, que) => {
  const u = await uno(`insert into public.unidades (cliente_id, codigo_interno, marca) values ($1, $2, 'Prueba') returning id`, [cliente, codigo])
  const o = await uno(
    `insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
     values ($1, $2, true, $3, $4, public.sumar_dias_habiles(current_date, 30)) returning id, numero`,
    [cliente, u.id, sede, `Prueba ${sello} · ${que}`],
  )
  return { unidad: u.id, orden: o.id, numero: o.numero }
}
const libre = await sembrar(`PRB_COD${sello}_04`, 'código mal escrito')
const enVivo = await sembrar(`PRB_COD${sello}_VIVO`, 'se registra con la ventana abierta')
const sinCodigo = await sembrar(null, 'sin código')
const adelantada = await sembrar(null, 'su código ya tiene un registro')
const compartida = await sembrar(`PRB_COD${sello}_DOS`, 'la unidad tiene otra OT')
// Lo que ya estaba con ese código antes de su OT, y la OT anulada de la misma unidad: a mano, sin sus disparadores.
// Un número libre de cuatro cifras: uno más largo adelantaría la serie, y «Crear la OT» ya no emitiría en este banco.
const { numero: numeroAnulada } = await uno(`select n || '-2026' as numero from generate_series(9100, 9999) n
  where not exists (select 1 from public.ordenes_trabajo o where o.numero = n || '-2026') order by random() limit 1`)
await base.query('begin')
await base.query('set local session_replication_role = replica')
await base.query(`insert into public.codigo_etapas (codigo_interno, orden, nombre, creado_por)
                  select $1, 1, 'Habilitado', id from public.usuarios where correo = 'rrhh.local@metalwork.test'`, [`PRB_COD${sello}_ANTES`])
await base.query(`insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, descripcion, estado, motivo_anulacion)
                  values ($1, $2, $3, $4, $5, 'ANULADA', 'Prueba: se anuló')`, [numeroAnulada, cliente, compartida.unidad, sede, `Prueba ${sello} · la anulada`])
await base.query('commit')
// Diseño ya leyó el aviso de la OT con el código mal escrito; Ventas todavía no. A
// Diseño le queda otro sin leer: el de su lista ya pintada y el que salió al celular.
const { id: aDiseno } = await uno(`select id from public.usuarios where correo = 'diseno.local@metalwork.test'`)
const { id: aVentas } = await uno(`select id from public.usuarios where correo = 'ventas.local@metalwork.test'`)
for (const [usuario, leida] of [[aDiseno, 'now()'], [aVentas, 'null']]) {
  await base.query(`insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, leida_en)
                    values ($1, 'Código nuevo con su OT', $2, $3, 'ordenes_trabajo', $4, ${leida})`,
  [usuario, `OT ${libre.numero} · código PRB_COD${sello}_04. Sube sus planos.`, `/diseno/codigo?codigo=PRB_COD${sello}_04`, libre.orden])
}
const { id: enElCelular } = await uno(`insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  values ($1, 'Código nuevo en el taller', $2, $3, 'ordenes_trabajo', $4) returning id`,
[aDiseno, `OT ${libre.numero} · código PRB_COD${sello}_04.`, `/diseno/codigo?codigo=PRB_COD${sello}_04`, libre.orden])
const usada = await uno(
  `select o.id as orden, o.numero, o.descripcion, u.id as unidad, u.codigo_interno as codigo,
          public.traba_del_codigo(u.codigo_interno) as traba, public.lo_que_lleva_el_codigo(u.codigo_interno) as lleva
     from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.numero = '0001-2026'`,
)
if (!usada?.traba) throw new Error('La OT 0001-2026 de la demostración no lleva trabajo: rehaz mw_demo con preparar.sh.')
console.log(`     con trabajo: ${usada.numero} (${usada.codigo}); sembradas ${[libre, enVivo, sinCodigo, adelantada, compartida].map((o) => o.numero).join(', ')}`)

// Las dos preguntas de «Editar OT»: sin permiso no contestan; sin su nombre, es una base de antes de la migración.
const PREGUNTAS = [['traba_del_cambio_de_codigo', 'uuid'], ['lo_que_ya_tiene_el_codigo_nuevo', 'uuid, text']]
let como = null
async function esconder(modo) {
  como = modo
  for (const [f, args] of PREGUNTAS) {
    await base.query(modo === 'revoke' ? `revoke execute on function public.${f}(${args}) from authenticated` : `alter function public.${f}(${args}) rename to ${f}_escondida`)
  }
}
async function reponer() {
  for (const [f, args] of como ? PREGUNTAS : []) {
    await base.query(como === 'revoke' ? `grant execute on function public.${f}(${args}) to authenticated` : `alter function public.${f}_escondida(${args}) rename to ${f}`)
  }
  como = null
}
try {
  // -------------------------------------------- 1. El código con trabajo, para leer
  for (const [nombre, tamano, tema] of [['390', TELEFONO], ['1440', MONITOR], ['390-oscuro', TELEFONO, 'dark']]) {
    const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', tamano, tema)
    const { v, campo } = await editar(pagina, usada.orden)
    comprobar((await campo.inputValue()) === usada.codigo && !(await campo.isEditable()), `[Administración ${nombre}] el código de la OT con trabajo está para leer`)
    const dice = await loQueDice(campo)
    comprobar(dice === limpio(usada.traba), `[Administración ${nombre}] y debajo dice por qué y qué lleva («${dice.slice(0, 120)}…»)`)
    comprobar((await v.locator('[data-traba-del-codigo]').isVisible()) && !(await v.innerText()).includes('Puedes corregirlo'),
      `[Administración ${nombre}] el motivo va en su caja, y no dice que se puede`)
    const pliegue = v.locator('[data-todo-lo-registrado]')
    comprobar((await pliegue.count()) === (usada.lleva.length > 5 ? 1 : 0), `[Administración ${nombre}] ${usada.lleva.length} clases de registro: ${usada.lleva.length > 5 ? 'con' : 'sin'} pliegue`)
    await v.locator('[data-traba-del-codigo]').scrollIntoViewIfNeeded()
    await captura(pagina, `codigo-con-trabajo-${nombre}`)
    if (await pliegue.count()) {
      await pliegue.locator('summary').click()
      const todo = (await pliegue.locator('li').allInnerTexts()).map(limpio)
      comprobar(JSON.stringify(todo) === JSON.stringify(usada.lleva), `[Administración ${nombre}] el pliegue lo dice todo (${todo.join(' · ')})`)
      comprobar((await seSale(v)) <= 1, `[Administración ${nombre}] abierto, nada se sale de costado`)
      await pliegue.scrollIntoViewIfNeeded()
      await captura(pagina, `todo-lo-registrado-${nombre}`)
    }
    comprobar((await seSale(v)) <= 1, `[Administración ${nombre}] nada se sale de costado`)
    if (nombre === '1440') {
      await campo.click()
      await pagina.keyboard.type('XX')
      comprobar((await campo.inputValue()) === usada.codigo, '[Administración] escribir en él no hace nada')
      await v.locator('#editar-descripcion').fill(`${usada.descripcion} (corregida ${sello})`)
      await v.locator('#editar-motivo').fill('Prueba: solo la descripción')
      await v.getByRole('button', { name: 'Guardar con historial' }).click()
      await v.waitFor({ state: 'hidden', timeout: 20000 })
      const despues = await uno('select descripcion from public.ordenes_trabajo where id = $1', [usada.orden])
      comprobar(despues.descripcion.endsWith(`(corregida ${sello})`) && (await codigoDe(usada.unidad)) === usada.codigo,
        '[Administración] lo demás de esa OT se corrige, y el código sigue igual')
    }
    comprobar(errores.length === 0, `[Administración ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }

  // -------------------------------------------- 2. El que nadie usó se corrige
  {
    const diseno = await entrar('diseno.local@metalwork.test', MONITOR)
    await diseno.pagina.goto(`${BASE}/avisos`, { waitUntil: 'networkidle' })
    const pintado = diseno.pagina.getByText(`OT ${libre.numero} · código PRB_COD${sello}_04.`, { exact: true }).first()
    await pintado.waitFor({ timeout: 15000 })

    const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', TELEFONO)
    const { v, campo } = await editar(pagina, libre.orden)
    comprobar(await campo.isEditable(), '[Administración 390] el código que nadie usó se puede escribir')
    comprobar((await loQueDice(campo)) === 'Puedes corregirlo mientras no tenga nada registrado.', `[Administración 390] y dice hasta cuándo («${await loQueDice(campo)}»)`)
    await campo.scrollIntoViewIfNeeded()
    await captura(pagina, 'codigo-sin-usar-390')
    await campo.fill(`prb_cod${sello}_o4`)
    await v.locator('#editar-motivo').fill('Decía 04 con cero, y es O4')
    await v.getByRole('button', { name: 'Guardar con historial' }).evaluate((b) => { b.click(); b.click(); b.click() })
    await v.waitFor({ state: 'hidden', timeout: 20000 })
    comprobar((await codigoDe(libre.unidad)) === `PRB_COD${sello}_O4`, `[Administración 390] queda corregido (${await codigoDe(libre.unidad)})`)
    const { n } = await uno(`select count(*)::int as n from public.audit_log where tabla = 'unidades' and registro_id = $1 and accion = 'UPDATE'`, [libre.unidad])
    comprobar(n === 1, `[Administración 390] tres toques, un solo cambio (${n})`)
    const avisos = await consulta(`select usuario_id, titulo, cuerpo, ruta, leida_en is null as sin_leer from public.notificaciones where origen_id = $1`, [libre.orden])
    const nuevoDeDiseno = avisos.find((a) => a.usuario_id === aDiseno && a.sin_leer && a.titulo.startsWith('El código'))
    comprobar(nuevoDeDiseno?.titulo === `El código PRB_COD${sello}_04 ahora es PRB_COD${sello}_O4` && nuevoDeDiseno.ruta === `/diseno/codigo?codigo=PRB_COD${sello}_O4`,
      `[Avisos] a Diseño, que ya había leído el de antes, le llega el nuevo («${nuevoDeDiseno?.titulo}»)`)
    const deVentas = avisos.filter((a) => a.usuario_id === aVentas)
    comprobar(deVentas.length === 1 && deVentas[0].cuerpo.includes(`PRB_COD${sello}_O4.`) && deVentas[0].ruta.endsWith(`_O4`), '[Avisos] el que Ventas no había leído pasa al código nuevo, sin otro más')
    comprobar(errores.length === 0, `[Administración 390] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()

    // Con la cuenta de Diseño, que tenía su lista abierta desde antes: el aviso pintado
    // con el código viejo lleva al nuevo, y el mismo, tocado en el celular, también.
    const llega = async (que) => {
      await diseno.pagina.waitForURL((u) => u.pathname === '/diseno/codigo', { timeout: 20000 }).catch(() => {})
      const url = new URL(diseno.pagina.url())
      comprobar(url.pathname === '/diseno/codigo' && url.searchParams.get('codigo') === `PRB_COD${sello}_O4`, `[Avisos] ${que}, Diseño llega al código nuevo (${url.pathname}${url.search})`)
    }
    await pintado.click()
    await llega('al tocar el que ya estaba pintado con el de antes')
    await base.query('update public.notificaciones set leida_en = null where id = $1', [enElCelular])
    await diseno.pagina.goto(`${BASE}/avisos`, { waitUntil: 'networkidle' })
    await diseno.pagina.evaluate((m) => {
      const canal = new MessageChannel()
      navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: m, ports: [canal.port2] }))
    }, { tipo: 'metal-work:abrir-aviso', id: enElCelular, usuario: aDiseno, ruta: `/diseno/codigo?codigo=PRB_COD${sello}_04`, origen: libre.orden })
    await llega('al tocar el que ya había salido al celular')
    await diseno.pagina.goto(`${BASE}/avisos`, { waitUntil: 'networkidle' })
    await diseno.pagina.getByText(`El código PRB_COD${sello}_04 ahora es PRB_COD${sello}_O4`).first().click()
    await llega('al tocar el que dice el cambio')
    await diseno.contexto.close()
  }

  // -------------------------------------------- 3. Se registra algo con la ventana abierta
  for (const [nombre, tamano] of [['390', TELEFONO], ['1440', MONITOR]]) {
    const { pagina, contexto } = await entrar('administracion.local@metalwork.test', tamano)
    if (nombre === '1440') await base.query(`update public.codigo_etapas set quitada_en = now(), quitada_por = creado_por where codigo_interno = $1`, [`PRB_COD${sello}_VIVO`])
    const { v, campo } = await editar(pagina, enVivo.orden)
    comprobar(await campo.isEditable(), `[En vivo ${nombre}] al abrir, el código está libre`)
    await base.query(`insert into public.codigo_etapas (codigo_interno, orden, nombre, creado_por)
                      select $1, 1, $2, id from public.usuarios where correo = 'rrhh.local@metalwork.test'`, [`PRB_COD${sello}_VIVO`, `Ensamblaje ${nombre}`])
    await campo.fill(`PRB_COD${sello}_OTRO`)
    await v.locator('#editar-motivo').fill('Corrijo el código en vivo')
    await v.getByRole('button', { name: 'Guardar con historial' }).click()
    await v.locator('[role="alert"]').waitFor({ timeout: 20000 })
    const dice = await loQueDice(campo)
    comprobar(dice === `El código PRB_COD${sello}_VIVO ya no se cambia porque tiene trabajo registrado: 1 etapa. Con otro código, ese trabajo quedaría en el anterior y la unidad saldría vacía.`,
      `[En vivo ${nombre}] el rechazo se dice en el campo («${dice}»)`)
    comprobar((await v.locator('[role="alert"]').count()) === 1, `[En vivo ${nombre}] y una sola vez`)
    await pagina.waitForFunction(() => document.activeElement?.id === 'editar-codigo', null, { timeout: 5000 }).catch(() => {})
    comprobar((await pagina.evaluate(() => document.activeElement?.id)) === 'editar-codigo', `[En vivo ${nombre}] el cursor vuelve al código`)
    comprobar((await campo.inputValue()) === `PRB_COD${sello}_OTRO` && (await v.locator('#editar-motivo').inputValue()) === 'Corrijo el código en vivo',
      `[En vivo ${nombre}] lo escrito sigue ahí`)
    comprobar((await codigoDe(enVivo.unidad)) === `PRB_COD${sello}_VIVO`, `[En vivo ${nombre}] y la unidad conserva su código`)
    comprobar((await seSale(v)) <= 1, `[En vivo ${nombre}] nada se sale de costado`)
    await v.locator('[data-codigo-de-antes]').scrollIntoViewIfNeeded()
    await captura(pagina, `codigo-rechazado-${nombre}`)
    await v.getByRole('button', { name: `Volver a PRB_COD${sello}_VIVO` }).click()
    comprobar((await campo.inputValue()) === `PRB_COD${sello}_VIVO` && (await v.locator('[role="alert"]').count()) === 0
        && (await pagina.evaluate(() => document.activeElement?.id)) === 'editar-codigo' && (await v.locator('#editar-motivo').inputValue()) !== '',
      `[En vivo ${nombre}] «Volver a …» repone el código, quita el rechazo y deja lo demás`)
    comprobar(!(await v.innerText()).includes('Puedes corregirlo'), `[En vivo ${nombre}] y ya no dice que se puede corregir`)
    await v.getByRole('button', { name: 'Cancelar' }).click()
    await v.waitFor({ state: 'hidden', timeout: 5000 })
    await pagina.waitForLoadState('networkidle')
    await pagina.waitForTimeout(1500)
    await pagina.getByRole('button', { name: 'Editar OT', exact: true }).click()
    const otraVez = await laVentana(pagina)
    comprobar(!(await otraVez.campo.isEditable()) && (await loQueDice(otraVez.campo)).includes('tiene trabajo registrado: 1 etapa.'),
      `[En vivo ${nombre}] al cerrar se puso al día: abierta otra vez, el código está para leer`)
    await contexto.close()
  }

  // -------------------------------------------- 4. La OT sin código recibe el suyo
  {
    const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', MONITOR)
    await pagina.goto(`${BASE}/ordenes/${sinCodigo.orden}?editar=codigo`, { waitUntil: 'networkidle' })
    const { v, campo } = await laVentana(pagina)
    await pagina.waitForFunction(() => document.activeElement?.id === 'editar-codigo', null, { timeout: 5000 }).catch(() => {})
    comprobar((await pagina.evaluate(() => document.activeElement?.id)) === 'editar-codigo' && (await campo.isEditable()), '[Sin código] la ventana se abre con el cursor en el código')
    comprobar((await loQueDice(campo)) === '', '[Sin código] y no dice nada de más')
    await campo.fill(`PRB_COD${sello}_NUEVO`)
    await v.locator('#editar-motivo').fill('Se le da su código')
    await v.getByRole('button', { name: 'Guardar con historial' }).click()
    await v.waitFor({ state: 'hidden', timeout: 20000 })
    comprobar((await codigoDe(sinCodigo.unidad)) === `PRB_COD${sello}_NUEVO`, '[Sin código] queda con el suyo')
    comprobar(errores.length === 0, `[Sin código] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)

    // La ventana vuelta a abrir en la OT con trabajo por `?editar=codigo`: el cursor no va a un campo que no se escribe.
    await pagina.goto(`${BASE}/ordenes/${usada.orden}?editar=codigo`, { waitUntil: 'networkidle' })
    await laVentana(pagina)
    await pagina.waitForTimeout(400)
    comprobar((await pagina.evaluate(() => document.activeElement?.id)) !== 'editar-codigo', '[Con trabajo] «?editar=codigo» no deja el cursor en el código que no se escribe')
    await contexto.close()
  }

  for (const [nombre, tamano] of [['390', TELEFONO], ['1440', MONITOR]]) {
    const codigo = `PRB_COD${sello}_ANTES`
    const { pagina, contexto, errores } = await entrar('administracion.local@metalwork.test', tamano)
    if (nombre === '1440') await base.query('update public.codigo_etapas set quitada_en = now(), quitada_por = creado_por where codigo_interno = $1', [codigo])
    if (nombre === '1440') await base.query('update public.unidades set codigo_interno = null where id = $1', [adelantada.unidad])
    if (nombre === '1440') await base.query('update public.codigo_etapas set quitada_en = null, quitada_por = null where codigo_interno = $1', [codigo])
    const { v, campo } = await editar(pagina, adelantada.orden)
    await campo.fill(codigo.toLowerCase())
    await v.locator('#editar-motivo').fill('Se le da su código')
    await v.getByRole('button', { name: 'Guardar con historial' }).click()
    const casilla = v.locator('#editar-codigo-confirmado')
    await casilla.waitFor({ timeout: 20000 })
    comprobar(limpio(await v.locator('[data-codigo-por-confirmar] p').innerText())
        === `El código ${codigo} todavía no es de ninguna unidad y ya tiene registrado: 1 etapa. Si se lo das a esta, después ya no se cambia.`
        && (await codigoDe(adelantada.unidad)) === null, `[Por confirmar ${nombre}] el código que ya tiene algo se pregunta antes, y no se guardó nada`)
    await pagina.waitForFunction(() => document.activeElement?.id === 'editar-codigo-confirmado', null, { timeout: 5000 }).catch(() => {})
    comprobar((await pagina.evaluate(() => document.activeElement?.id)) === 'editar-codigo-confirmado', `[Por confirmar ${nombre}] el cursor va a la casilla`)
    comprobar((await seSale(v)) <= 1 && (await v.locator('[role="alert"]').count()) === 0, `[Por confirmar ${nombre}] sin rojo, y nada se sale de costado`)
    await casilla.scrollIntoViewIfNeeded()
    await captura(pagina, `codigo-por-confirmar-${nombre}`)
    if (nombre === '390') {
      await v.getByRole('button', { name: 'Guardar con historial' }).click()
      await pagina.waitForTimeout(1200)
      comprobar((await codigoDe(adelantada.unidad)) === null && (await casilla.isVisible()), '[Por confirmar] sin marcarla, no se guarda')
      await campo.fill(`${codigo}X`)
      comprobar((await casilla.count()) === 0, '[Por confirmar] al escribir otro código, la pregunta se va')
      await campo.fill(codigo)
      await v.getByRole('button', { name: 'Guardar con historial' }).click()
      await casilla.waitFor({ timeout: 20000 })
    }
    await casilla.check()
    await v.getByRole('button', { name: 'Guardar con historial' }).click()
    await v.waitFor({ state: 'hidden', timeout: 20000 })
    comprobar((await codigoDe(adelantada.unidad)) === codigo, `[Por confirmar ${nombre}] marcada, la unidad queda con su código`)
    comprobar(errores.length === 0, `[Por confirmar ${nombre}] sin errores de consola${errores.length ? ': ' + errores[0] : ''}`)
    await contexto.close()
  }

  // -------------------------------------------- 5. La unidad con otra OT
  {
    const { pagina, contexto } = await entrar('administracion.local@metalwork.test', TELEFONO)
    const { v, campo } = await editar(pagina, compartida.orden)
    comprobar(!(await campo.isEditable()) && (await loQueDice(campo))
        === `Esta unidad también tiene la OT ${numeroAnulada} (anulada). El código es de la unidad: no se pone ni se cambia desde una sola OT.`,
      `[Otra OT] lo dice al abrirse y el código queda para leer («${await loQueDice(campo)}»)`)
    await v.locator('[data-traba-del-codigo]').scrollIntoViewIfNeeded()
    await captura(pagina, 'unidad-con-otra-ot-390')
    await contexto.close()
  }

  // -------------------------------------------- 6. No se pudo preguntar, y la base sin la migración
  {
    await esconder('revoke')
    const { pagina, contexto } = await entrar('administracion.local@metalwork.test', TELEFONO)
    const { v, campo } = await editar(pagina, libre.orden)
    comprobar(!(await campo.isEditable()) && (await loQueDice(campo)).startsWith('No se pudo comprobar si el código interno se puede cambiar'),
      `[Sin respuesta] el código queda para leer y lo dice («${await loQueDice(campo)}»)`)
    await v.locator('#editar-descripcion').fill(`Prueba ${sello} · lo demás se guarda`)
    await v.locator('#editar-motivo').fill('Solo la descripción')
    await v.getByRole('button', { name: 'Guardar con historial' }).click()
    await v.waitFor({ state: 'hidden', timeout: 20000 })
    comprobar((await uno('select descripcion from public.ordenes_trabajo where id = $1', [libre.orden])).descripcion === `Prueba ${sello} · lo demás se guarda`,
      '[Sin respuesta] y lo demás se guarda')
    await reponer()

    await esconder('rename')
    const sinMigrar = await editar(pagina, libre.orden)
    comprobar(await sinMigrar.campo.isEditable(), '[Sin la migración] el código se escribe como antes')
    await sinMigrar.campo.fill(`PRB_COD${sello}_FIN`)
    await sinMigrar.v.locator('#editar-motivo').fill('Se corrige el código')
    await sinMigrar.v.getByRole('button', { name: 'Guardar con historial' }).click()
    await sinMigrar.v.waitFor({ state: 'hidden', timeout: 20000 })
    comprobar((await codigoDe(libre.unidad)) === `PRB_COD${sello}_FIN`, '[Sin la migración] y se guarda')
    await contexto.close()
    await reponer()
  }

  // -------------------------------------------- 7. Por la API, Diseño y Ventas
  for (const correo of ['diseno.local@metalwork.test', 'ventas.local@metalwork.test']) {
    const sesion = await fetch(`${API}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: correo, password: CLAVE }),
    }).then((r) => r.json())
    const cambiar = (unidad, codigo) => fetch(`${API}/rest/v1/unidades?id=eq.${unidad}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${sesion.access_token}`, prefer: 'return=representation' },
      body: JSON.stringify({ codigo_interno: codigo }),
    }).then(async (r) => ({ estado: r.status, cuerpo: await r.json().catch(() => null) }))
    const puesto = correo.split('.')[0]
    const bueno = await cambiar(libre.unidad, `PRB_COD${sello}_${puesto.toUpperCase()}`)
    comprobar(bueno.estado === 200 && bueno.cuerpo?.length === 1, `[API ${puesto}] corrige el código que nadie usó (${bueno.estado})`)
    const malo = await cambiar(usada.unidad, `PRB_COD${sello}_API`)
    comprobar(malo.estado >= 400 && /ya no se cambia/.test(malo.cuerpo?.message ?? '') && (await codigoDe(usada.unidad)) === usada.codigo,
      `[API ${puesto}] no cambia el que lleva trabajo (${malo.estado}: ${(malo.cuerpo?.message ?? '').slice(0, 60)}…)`)
  }

  // -------------------------------------------- 8. Gerencia consulta
  {
    const { pagina, contexto } = await entrar('gerencia.local@metalwork.test', MONITOR)
    await pagina.goto(`${BASE}/ordenes/${usada.orden}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('h1').count()) > 0 && (await pagina.getByRole('button', { name: 'Editar OT', exact: true }).count()) === 0,
      '[Gerencia] ve la OT y no tiene «Editar OT»')
    await contexto.close()
  }
} finally {
  await navegador.close()
  await reponer()
  await base.query('update public.ordenes_trabajo set descripcion = $2 where id = $1', [usada.orden, usada.descripcion])
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} falla(s):\n- ${fallas.join('\n- ')}` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
