/**
 * Las funciones (MOF) y los objetivos mensuales de cada área (informes
 * mensuales, entrega 1, migración 20261201200000), con la cuenta de cada puesto,
 * en monitor y en teléfono:
 *
 *  - RR. HH. lo encuentra en su menú, ve las áreas con su responsable y su
 *    estado, entra a Almacén, registra un objetivo con tres toques (queda uno),
 *    otro que completa el 100 % y una función; el resumen dice «Listo»; corrige
 *    la meta y retira la función desde este mes («nunca rigió»), que pasa a
 *    «Retirados» con su motivo.
 *  - Gerencia lo ve en su consulta, con todo y sin botones.
 *  - El administrador lo ve sin botones.
 *  - Almacén (aunque sea el jefe del área) y Ventas no entran: su informe llega
 *    en la entrega 2.
 *  - En el teléfono nada se desliza de costado.
 *
 * Pone como responsables de Almacén y Logística a sus cuentas del banco (lo que
 * el administrador hace en Configuración). Lo registrado se queda: no se borra.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE, BANCO_CHROMIUM y BANCO_CORREO,
 * la cuenta del administrador; si no se pone, la toma de la base (la de rol ADMIN que entra con BANCO_CLAVE).
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  rrhh: 'rrhh.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
  almacen: 'almacen.local@metalwork.test',
  logistica: 'logistica.local@metalwork.test',
  ventas: 'ventas.local@metalwork.test',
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
// La cuenta del administrador que preparó el banco. Su correo no se escribe en el registro.
const ADMIN =
  process.env.BANCO_CORREO ??
  (
    await consulta(
      `select u.correo from public.usuarios u join public.roles r on r.id = u.rol_id join auth.users a on a.id = u.id
        where r.codigo = 'ADMIN' and u.activo and a.encrypted_password = crypt($1, a.encrypted_password)
        order by u.creado_en limit 1`,
      [CLAVE],
    )
  )[0]?.correo
if (!ADMIN) {
  console.error('El banco no tiene una cuenta ADMIN que entre con BANCO_CLAVE: ponla en BANCO_CORREO o corre preparar.sh.')
  process.exit(1)
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, url) {
  await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina)
}
async function hasta(leer, cumple, ms = 20000) {
  const fin = Date.now() + ms
  let ultimo = await leer()
  while (!cumple(ultimo) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 300))
    ultimo = await leer()
  }
  return ultimo
}

// Los responsables, como en Configuración.
await consulta(
  `update public.areas a set jefe_id = u.id from public.usuarios u
    where (a.codigo, u.correo) in (('ALM', $1), ('LOG', $2))`,
  [CUENTAS.almacen, CUENTAS.logistica],
)
const [alm] = await consulta(`select id from public.areas where codigo = 'ALM'`)
// Almacén empieza sin objetivos que rijan: lo que dejó una vuelta anterior se
// retira (solo en el banco; la base no deja borrar), para que los pesos cuadren.
await consulta(
  `update public.area_objetivos o
      set retirado_desde = o.vigente_desde, motivo_retiro = 'Vuelta anterior de la prueba del banco',
          retirado_por = (select id from public.usuarios where correo = $2), retirado_en = now()
    where o.area_id = $1 and o.retirado_desde is null`,
  [alm.id, CUENTAS.rrhh],
)
const [{ mes }] = await consulta(`select public.mes_en_curso_lima()::text as mes`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 1000 }

async function entrar(correo, viewport = MONITOR) {
  const celular = viewport.width < 500
  const contexto = await navegador.newContext({
    viewport,
    isMobile: celular,
    hasTouch: celular,
    deviceScaleFactor: 2,
    timezoneId: 'America/Lima',
    locale: 'es-PE',
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    const t = m.text()
    if (m.type() === 'error' && !t.includes('_next/hmr') && !t.includes('WebSocket')) errores.push(t.slice(0, 300))
  })
  const acciones = { n: 0 }
  pagina.on('request', (r) => {
    if (r.method() === 'POST' && r.headers()['next-action'] && /descripcion/.test(r.postData() ?? '')) acciones.n++
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo === ADMIN ? 'el administrador' : correo}`)
  await quieta(pagina)
  return { pagina, contexto, errores, acciones }
}

async function captura(pagina, nombre) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  const entera = (pagina.viewportSize()?.width ?? 0) >= 500
  if (entera) await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: join(CAPTURAS, nombre), fullPage: entera })
}
const ventanaDe = (pagina) => pagina.locator('[role="dialog"]', { has: pagina.locator('form') }).last()
const anchoDe = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth)
const textoDe = async (pagina) => limpio(await pagina.locator('main').innerText().catch(() => ''))
/** La pantalla se pone al día sola tras el envío; se espera a verlo, como lo esperaría la persona. */
const aparece = (pagina, cumple) => hasta(() => textoDe(pagina), cumple)
const renglones = (texto) => consulta(`select * from public.area_objetivos where area_id = $1 and descripcion = $2`, [alm.id, texto])

const sello = Date.now().toString().slice(-5)
const OBJ1 = `Atender a tiempo los requerimientos de las áreas (${sello})`
const OBJ2 = `Mantener el inventario cuadrado con el sistema (${sello})`
const FUN1 = `Recibir, guardar y entregar los materiales con su documento (${sello})`
const FUN2 = `Llevar el kardex de cada material al día (${sello})`

// ============================================================ 1. RR. HH. registra
{
  const { pagina, contexto, errores, acciones } = await entrar(CUENTAS.rrhh)
  const menu = limpio(await pagina.locator('nav').first().innerText().catch(() => ''))
  comprobar(/Planillas, costeo e informes/.test(menu), `[RR. HH. 1440] su menú trae «Planillas, costeo e informes»`)
  await ir(pagina, `${BASE}/rrhh/objetivos`)
  const lista = limpio(await pagina.locator('main').innerText())
  comprobar(/Almacén/.test(lista) && !/Gerencia General/.test(lista) && !/TI \/ Soporte/.test(lista) && !/Servicios de apoyo/.test(lista),
    '[RR. HH.] la lista trae Almacén y no Gerencia General, TI / Soporte ni Servicios de apoyo')
  comprobar(/Calidad/.test(lista) && /Sin cuenta responsable/.test(lista), '[RR. HH.] un área sin jefe se lista igual, «Sin cuenta responsable»')
  comprobar(/Almacenero|Almacén/.test(lista), '[RR. HH.] la lista nombra al responsable por su puesto')
  await captura(pagina, 'objetivos-rrhh-lista-antes-1440.png')

  await pagina.getByRole('link', { name: /^Almacén/ }).first().click()
  await pagina.waitForURL(/area=ALM/)
  await quieta(pagina)

  // Objetivo 1, con tres toques: un solo renglón.
  await pagina.getByRole('button', { name: 'Agregar objetivo' }).click()
  let v = ventanaDe(pagina)
  await v.getByLabel('Objetivo').fill(OBJ1)
  await v.getByLabel(/Cómo se mide/).fill('RQ atendidos en 48 horas entre RQ recibidos')
  await v.getByLabel('Se mide en').selectOption('PORCENTAJE')
  await v.getByLabel('Meta del mes').fill('95')
  await v.getByLabel(/Peso en el área/).fill('60')
  const antes = acciones.n
  await v.getByRole('button', { name: 'Registrar' }).evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  await hasta(() => v.isVisible(), (x) => !x)
  const r1 = await hasta(() => renglones(OBJ1), (x) => x.length > 0)
  comprobar(r1.length === 1 && Number(r1[0].meta) === 95 && r1[0].unidad === 'PORCENTAJE' && r1[0].vigente_desde.toISOString?.().slice(0, 7) !== undefined,
    `[RR. HH.] tres toques dejan un objetivo (${r1.length}) con su meta`)
  comprobar(acciones.n - antes === 1, `[RR. HH.] un solo envío (${acciones.n - antes})`)
  comprobar((await aparece(pagina, (t) => t.includes(OBJ1))).includes(OBJ1), '[RR. HH.] el objetivo aparece en la pantalla')

  // Objetivo 2: el peso sugerido es lo que queda (40).
  await pagina.getByRole('button', { name: 'Agregar objetivo' }).click()
  v = ventanaDe(pagina)
  const sugerido = await v.getByLabel(/Peso en el área/).inputValue()
  comprobar(sugerido === '40', `[RR. HH.] el peso que propone es lo que falta para 100 (${sugerido})`)
  await v.getByLabel('Objetivo').fill(OBJ2)
  await v.getByLabel(/Cómo se mide/).fill('Diferencias del conteo físico')
  await v.getByLabel('Se busca').selectOption('MENOS')
  await v.getByLabel('Se mide en').selectOption('UNIDADES')
  await v.getByLabel('Meta del mes').fill('3')
  await v.getByRole('button', { name: 'Registrar' }).click()
  await hasta(() => v.isVisible(), (x) => !x)
  await hasta(() => renglones(OBJ2), (x) => x.length > 0)
  await aparece(pagina, (t) => t.includes(OBJ2))

  // Una función.
  await pagina.getByRole('button', { name: 'Agregar función' }).click()
  v = ventanaDe(pagina)
  comprobar(!(await v.getByLabel(/Meta del mes/).count()), '[RR. HH.] la función no pide meta')
  // Puros espacios: el rechazo se dice junto al campo y el cursor va ahí.
  await v.getByLabel('Función').fill('          ')
  await v.getByRole('button', { name: 'Registrar' }).click()
  const enElCampo = await hasta(
    () => v.getByLabel('Función').evaluate((e) => ({ invalido: e.getAttribute('aria-invalid'), foco: document.activeElement === e })),
    (x) => x.invalido === 'true' && x.foco,
    8000,
  )
  comprobar(enElCampo.invalido === 'true' && enElCampo.foco, `[RR. HH.] el rechazo se dice en su campo, con el cursor ahí (${JSON.stringify(enElCampo)})`)
  await v.getByLabel('Función').fill(FUN1)
  await v.getByRole('button', { name: 'Registrar' }).click()
  await hasta(() => v.isVisible(), (x) => !x)
  const f1 = await hasta(() => renglones(FUN1), (x) => x.length > 0)
  comprobar(f1.length === 1 && f1[0].meta === null, '[RR. HH.] la función queda sin medida')
  await aparece(pagina, (t) => t.includes(FUN1))
  await pagina.getByRole('button', { name: 'Agregar función' }).click()
  v = ventanaDe(pagina)
  await v.getByLabel('Función').fill(FUN2)
  await v.getByRole('button', { name: 'Registrar' }).click()
  await hasta(() => v.isVisible(), (x) => !x)
  const detalle = await aparece(pagina, (t) => t.includes(FUN2))
  comprobar(/Al menos 95 %/.test(detalle) && /Como máximo 3 unidades/.test(detalle), '[RR. HH.] las metas se leen con su sentido')
  comprobar(/suman 100 %\./.test(detalle), '[RR. HH.] los pesos suman 100 %')
  await captura(pagina, 'objetivos-rrhh-almacen-1440.png')

  // Corregir la meta.
  const fila = pagina.locator('tr', { hasText: OBJ1 })
  await fila.getByRole('button', { name: /Corregir/ }).click()
  v = ventanaDe(pagina)
  await v.getByLabel('Meta del mes').fill('90')
  await v.getByRole('button', { name: 'Guardar' }).click()
  await hasta(() => v.isVisible(), (x) => !x)
  const c1 = await hasta(() => renglones(OBJ1), (x) => Number(x[0]?.meta) === 90)
  comprobar(Number(c1[0]?.meta) === 90, '[RR. HH.] corrige la meta')
  comprobar(/Al menos 90 %/.test(await aparece(pagina, (t) => /Al menos 90 %/.test(t))), '[RR. HH.] la pantalla dice la meta corregida')

  // Retirar la función desde este mes: nunca rigió.
  await pagina.locator('tr', { hasText: FUN1 }).getByRole('button', { name: /Retirar/ }).click()
  v = ventanaDe(pagina)
  await v.getByLabel('Motivo').fill('Se registró en el área equivocada, va en Logística')
  await v.getByRole('button', { name: 'Retirar' }).click()
  await hasta(() => v.isVisible(), (x) => !x)
  const f2 = await hasta(() => renglones(FUN1), (x) => x[0]?.retirado_desde !== null)
  comprobar(f2[0]?.retirado_desde !== null, '[RR. HH.] retira la función')
  const conRetirados = await aparece(pagina, (t) => /Retirados \(\d+\)/.test(t) && !t.includes(FUN1))
  comprobar(/Retirados \(\d+\)/.test(conRetirados) && !conRetirados.includes(FUN1), '[RR. HH.] lo retirado deja la tabla y pasa a «Retirados»')

  await ir(pagina, `${BASE}/rrhh/objetivos?area=SAP`)
  comprobar(/no existe|no se encontr|404/i.test(await textoDe(pagina)) || (await pagina.title()).includes('404') || /no encontr|404/i.test(limpio(await pagina.locator('body').innerText())),
    '[RR. HH.] un área que no lleva objetivos no cae callada en la lista')
  await ir(pagina, `${BASE}/rrhh/objetivos`)
  const fila2 = limpio(await pagina.locator('tr', { hasText: 'Almacén' }).first().innerText())
  comprobar(/Listo/.test(fila2), `[RR. HH.] Almacén sale «Listo» en la lista: «${fila2}»`)
  await captura(pagina, 'objetivos-rrhh-lista-1440.png')
  comprobar(errores.length === 0, `[RR. HH. 1440] sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ------------------------------------------------------------ RR. HH. en el teléfono
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, CELULAR)
  await ir(pagina, `${BASE}/rrhh/objetivos`)
  comprobar((await anchoDe(pagina)) <= 390, `[RR. HH. 390] la lista no se desliza de costado (${await anchoDe(pagina)})`)
  await captura(pagina, 'objetivos-rrhh-lista-390.png')
  await ir(pagina, `${BASE}/rrhh/objetivos?area=ALM`)
  comprobar((await anchoDe(pagina)) <= 390, `[RR. HH. 390] el área no se desliza de costado (${await anchoDe(pagina)})`)
  await captura(pagina, 'objetivos-rrhh-almacen-390.png')
  await pagina.getByRole('button', { name: 'Agregar objetivo' }).click()
  await captura(pagina, 'objetivos-rrhh-agregar-390.png')
  comprobar(errores.length === 0, `[RR. HH. 390] sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ============================================================ 2. Gerencia consulta
for (const vista of [MONITOR, CELULAR]) {
  const ancho = vista.width
  const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia, vista)
  await ir(pagina, `${BASE}/rrhh/objetivos?area=ALM`)
  const texto = limpio(await pagina.locator('main').innerText())
  comprobar(texto.includes(OBJ1), `[Gerencia ${ancho}] ve los objetivos de Almacén`)
  comprobar((await pagina.getByRole('button', { name: /Agregar|Corregir|Retirar/ }).count()) === 0, `[Gerencia ${ancho}] sin botones`)
  if (ancho < 500) comprobar((await anchoDe(pagina)) <= 390, `[Gerencia 390] no se desliza de costado`)
  await captura(pagina, `objetivos-gerencia-almacen-${ancho}.png`)
  comprobar(errores.length === 0, `[Gerencia ${ancho}] sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ============================================================ 3. El administrador mira
{
  const { pagina, contexto } = await entrar(ADMIN)
  await ir(pagina, `${BASE}/rrhh/objetivos?area=ALM`)
  const texto = limpio(await pagina.locator('main').innerText())
  comprobar(texto.includes(OBJ1), '[Administrador] ve los objetivos')
  comprobar((await pagina.getByRole('button', { name: /Agregar|Corregir|Retirar/ }).count()) === 0, '[Administrador] sin botones')
  await contexto.close()
}

// ============================================================ 4. Quien no debe, no entra
for (const correo of [CUENTAS.almacen, CUENTAS.ventas]) {
  const { pagina, contexto } = await entrar(correo)
  await ir(pagina, `${BASE}/rrhh/objetivos?area=ALM`)
  comprobar(pagina.url().includes('/sin-permiso'), `[${correo.split('.')[0]}] no entra a Funciones y objetivos`)
  await contexto.close()
}

console.log(`\nMes en curso: ${mes}. Capturas en ${CAPTURAS}`)
await navegador.close()
await base.end()
if (fallas.length) {
  console.log(`\n${fallas.length} fallas`)
  process.exit(1)
}
console.log('\nTodo pasa.')
