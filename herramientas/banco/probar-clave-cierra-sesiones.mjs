// Cambiarle la clave a alguien lo saca de todos sus aparatos (migración
// 20270112120000, supervisión del 2026-12-23), con clic real: Almacén tiene la
// cuenta abierta en el teléfono y en el monitor, el administrador le cambia la
// clave en Personal, y los dos aparatos piden entrar otra vez. La clave de antes
// ya no entra, la nueva sí, y a Logística, que también estaba dentro, no la saca.
// Ventas, a medio registrar un cliente en el teléfono, lee que su sesión se
// cerró, entra en otra pestaña y lo envía sin escribirlo de nuevo. Portería, que
// marca la asistencia, también lo lee en vez de «revisa la señal», y al volver a
// entrar cada marca entra una vez, también la que estaba «Sin confirmar» y la que
// volvió con la tarjeta ya fuera de la vista. Administración, que sube la OC del
// cliente, lo lee en vez de «no tienes permiso», y al volver a entrar no queda un
// archivo suelto; si la anterior quedó sin respuesta, lee que mire si ya está.
// Diseño, con uno de tres DXF ya subido, lee cuál quedó y cuáles faltan sin que la
// pantalla se le vaya, y los que faltan entran en el mismo envío. Y el
// administrador que cambia la suya alcanza a leer que se cambió.
//
// Uso (banco local arriba):
//   BANCO_CLAVE=… node herramientas/banco/probar-clave-cierra-sesiones.mjs
// Al terminar repone las claves que había. Deja dos clientes QA_CLAVE_…, dos OC
// del cliente en una OT en proceso, tres DXF en un código y tres personas
// inventadas del taller, dadas de baja, con su ingreso de hoy.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import pg from 'pg'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ALMACEN = 'almacen.local@metalwork.test'
const LOGISTICA = 'logistica.local@metalwork.test'
const VENTAS = 'ventas.local@metalwork.test'
const PORTERIA = 'porteria.local@metalwork.test'
const RRHH = 'rrhh.local@metalwork.test'
const ADMINISTRACION = 'administracion.local@metalwork.test'
const DISENO = 'diseno.local@metalwork.test'
const NUEVA = `clave-nueva-${Date.now()}`
if (!CLAVE) throw new Error('Falta BANCO_CLAVE')
mkdirSync(CAPTURAS, { recursive: true })

const db = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
const fallas = []
const comprobar = (ok, mensaje) => {
  console.log(`  ${ok ? 'ok' : 'FALLA'} · ${mensaje}`)
  if (!ok) fallas.push(mensaje)
}
const MONITOR = { width: 1440, height: 900 }
const TELEFONO = { width: 390, height: 844 }
const enElIngreso = (pagina) => new URL(pagina.url()).pathname === '/ingresar'
let navegador

async function abrir(viewport) {
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}) })
  return contexto.newPage()
}
/** Escribe la clave y dice si entró. */
async function entrar(pagina, correo, clave) {
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'load' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', clave)
  await pagina.click('button[type="submit"]')
  await Promise.race([
    pagina.waitForURL((u) => u.pathname !== '/ingresar', { timeout: 20000 }),
    pagina.locator('form [role="alert"]').first().waitFor({ timeout: 20000 }),
  ]).catch(() => {})
  return !enElIngreso(pagina)
}

/** El administrador le cambia la clave a alguien desde su fila de Personal. */
async function cambiarLaClave(administrador, correo) {
  await administrador.goto(`${BASE}/personal?q=${encodeURIComponent(correo)}`, { waitUntil: 'networkidle' })
  const fila = administrador.locator('main tr').filter({ hasText: correo }).first()
  await fila.getByRole('button', { name: /contraseña/i }).first().click()
  const ventana = administrador.getByRole('dialog').filter({ hasText: 'Cambiar la contraseña' })
  await ventana.locator('input[name="clave"]').fill(NUEVA)
  return ventana
}
const cambiar = (ventana) => ventana.getByRole('button', { name: 'Cambiar la contraseña' })

let anteriores = []
const sello = Date.now().toString().slice(-6)
const gente = ['Ana', 'Beto', 'Caro'].map((nombre, i) => ({ id: crypto.randomUUID(), nombres: `${nombre} ${sello}`, apellidos: 'Prueba Clave', dni: `7${sello}${i}` }))
const [ana, beto, caro] = gente
/** RR. HH. los registra, y al terminar los da de baja. */
async function comoRrhh(hacer) {
  await db.query('begin')
  await db.query("select set_config('request.jwt.claim.sub', id::text, true), set_config('request.jwt.claim.role', 'authenticated', true) from public.usuarios where correo = $1", [RRHH])
  await db.query('set local role authenticated')
  await hacer().then(() => db.query('commit'), async (e) => {
    await db.query('rollback')
    throw e
  })
}
try {
  await db.connect()
  const uno = async (consulta, valores) => (await db.query(consulta, valores)).rows[0]
  const admin = await uno("select u.correo from usuarios u join roles r on r.id = u.rol_id where r.codigo = 'ADMIN' and u.activo order by u.creado_en limit 1")
  anteriores = (await db.query('select id, encrypted_password from auth.users where lower(email) = any($1)', [[ALMACEN, VENTAS, PORTERIA, admin.correo.toLowerCase()]])).rows
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

  const [telefono, monitor, logistica, administrador] = await Promise.all([TELEFONO, MONITOR, MONITOR, MONITOR].map(abrir))
  const entraron = await Promise.all([
    entrar(telefono, ALMACEN, CLAVE),
    entrar(monitor, ALMACEN, CLAVE),
    entrar(logistica, LOGISTICA, CLAVE),
    entrar(administrador, admin.correo, CLAVE),
  ])
  if (entraron.includes(false)) throw new Error('No entraron las cuatro cuentas: revisa BANCO_CLAVE')

  const ventana = await cambiarLaClave(administrador, ALMACEN)
  comprobar(/sale de todos sus aparatos/.test(await ventana.innerText()), 'la ventana dice que la persona sale de todos sus aparatos')
  await ventana.screenshot({ path: `${CAPTURAS}/clave-ventana.png` })
  await administrador.screenshot({ path: `${CAPTURAS}/clave-ventana-1440.png` })
  await administrador.setViewportSize(TELEFONO)
  await administrador.screenshot({ path: `${CAPTURAS}/clave-ventana-390.png` })
  await administrador.setViewportSize(MONITOR)
  await cambiar(ventana).click()
  await ventana.getByText('Contraseña cambiada').waitFor({ timeout: 15000 })
  comprobar((await cambiar(ventana).count()) === 0, 'el administrador le cambió la clave a Almacén, y el botón se va')
  const guardada = async () => (await uno('select encrypted_password from auth.users where lower(email) = $1', [ALMACEN])).encrypted_password
  const recien = await guardada()
  await ventana.locator('input[name="clave"]').press('Enter')
  await administrador.waitForTimeout(1500)
  comprobar((await guardada()) === recien, 'y Enter no la vuelve a cambiar')
  await ventana.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await administrador.locator('main tr').filter({ hasText: ALMACEN }).first().getByRole('button', { name: /contraseña/i }).first().click()
  comprobar((await cambiar(ventana).count()) === 1 && !(await ventana.getByText('Contraseña cambiada').isVisible()), 'al abrirla otra vez se puede volver a cambiar')

  // Una pantalla que existe: la sesión cerrada la ve la pantalla al preguntar quién es, no el proxy.
  for (const [aparato, pagina] of [['teléfono', telefono], ['monitor', monitor]]) {
    await pagina.goto(`${BASE}/almacen/inventario`, { waitUntil: 'load' })
    comprobar(enElIngreso(pagina), `Almacén salió en el ${aparato}`)
  }
  await logistica.goto(`${BASE}/adquisiciones`, { waitUntil: 'load' })
  comprobar(!enElIngreso(logistica), 'Logística sigue dentro')
  await administrador.goto(`${BASE}/personal`, { waitUntil: 'load' })
  comprobar(!enElIngreso(administrador), 'y el administrador también')
  comprobar(!(await entrar(telefono, ALMACEN, CLAVE)), 'la clave de antes ya no entra')
  comprobar(await entrar(telefono, ALMACEN, NUEVA), 'la nueva sí')

  // A medio formulario.
  const ventas = await abrir(TELEFONO)
  if (!(await entrar(ventas, VENTAS, CLAVE))) throw new Error('No entró Ventas')
  const cliente = `QA_CLAVE_${Date.now()}`
  await ventas.goto(`${BASE}/clientes/nuevo`, { waitUntil: 'networkidle' })
  await ventas.fill('input[name="razon_social"]', cliente)
  await ventas.selectOption('select[name="tipo_documento"]', 'DNI').catch(() => {})
  await ventas.fill('input[name="numero_documento"]', String(Date.now()).slice(-8))
  const deVentas = await cambiarLaClave(administrador, VENTAS)
  await cambiar(deVentas).click()
  await deVentas.getByText('Contraseña cambiada').waitFor({ timeout: 15000 })
  const enviar = ventas.locator('main form button[type="submit"]').last()
  await enviar.click()
  const aviso = ventas.getByText('tu sesión se cerró').first()
  await aviso.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(await aviso.isVisible(), 'a medio formulario, la pantalla dice que la sesión se cerró')
  await aviso.scrollIntoViewIfNeeded().catch(() => {})
  await ventas.screenshot({ path: `${CAPTURAS}/clave-a-medio-formulario-390.png` })
  comprobar((await ventas.inputValue('input[name="razon_social"]').catch(() => '')) === cliente, 'y lo escrito sigue')
  const cuantos = async () => (await uno('select count(*)::int as n from clientes where razon_social = $1', [cliente])).n
  comprobar((await cuantos()) === 0, 'sin haber entrado')
  const otraPestana = await ventas.context().newPage()
  comprobar(await entrar(otraPestana, VENTAS, NUEVA), 'Ventas entra con la nueva en otra pestaña')
  await ventas.bringToFront()
  await enviar.click()
  await ventas.waitForURL((u) => !u.pathname.endsWith('/nuevo'), { timeout: 15000 }).catch(() => {})
  comprobar((await cuantos()) === 1, 'y el mismo formulario entra una vez, sin escribirlo de nuevo')

  // Otro cliente entra sin que llegue la respuesta, y al repetirlo la sesión ya se cerró.
  const cerrarSesion = (correo) => db.query('delete from auth.sessions where user_id = (select id from usuarios where correo = $1)', [correo])
  /** Las próximas `veces` acciones de esa pantalla corren, y su respuesta se pierde. */
  const perderLaRespuesta = async (pagina, ruta, veces = 1) => {
    await pagina.route(ruta, async (r) => {
      if (veces === 0 || r.request().method() !== 'POST' || !r.request().headers()['next-action']) return r.fallback()
      veces--
      await r.fetch({ maxRedirects: 0 }).catch(() => {})
      await r.abort('connectionreset')
    })
  }
  await ventas.goto(`${BASE}/clientes/nuevo`, { waitUntil: 'networkidle' })
  await ventas.fill('input[name="razon_social"]', `${cliente}_B`)
  await ventas.selectOption('select[name="tipo_documento"]', 'DNI').catch(() => {})
  await ventas.fill('input[name="numero_documento"]', String(Date.now()).slice(-8))
  await perderLaRespuesta(ventas, '**/clientes/nuevo*')
  await enviar.click()
  await ventas.getByText('No llegó la respuesta').first().waitFor({ timeout: 15000 }).catch(() => {})
  await cerrarSesion(VENTAS)
  await enviar.click()
  const enDudaYSinSesion = ventas.getByText('del envío anterior no se sabe si quedó').first()
  await enDudaYSinSesion.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(await enDudaYSinSesion.isVisible(), 'si el envío anterior quedó sin respuesta, no le pide repetirlo: le pide mirar si ya está')

  // Portería, marcando en el teléfono.
  await comoRrhh(async () => {
    for (const p of gente) {
      await db.query("select public.rrhh_guardar_trabajador($1, $2, $3, $4, 'Soldador', null, '23:58', '23:59', 'Banco de Pruebas', 'AHORROS', $5, null)", [p.id, p.nombres, p.apellidos, p.dni, `191-${p.dni}`])
    }
  })
  const porteria = await abrir(TELEFONO)
  if (!(await entrar(porteria, PORTERIA, CLAVE))) throw new Error('No entró Portería')
  await porteria.goto(`${BASE}/rrhh/asistencia`, { waitUntil: 'networkidle' })
  const marcas = async (p) => (await uno('select count(*)::int as n from asistencias where trabajador_id = $1', [p.id])).n
  const tarjeta = (p) => porteria.locator('main li:not([data-pendiente-de])').filter({ hasText: p.nombres }).first()
  const marcar = async (p) => {
    await porteria.getByRole('searchbox').fill(p.nombres)
    await tarjeta(p).getByRole('button', { name: /Marcar el ingreso/ }).click()
  }
  const entro = (p) => porteria.locator('[data-confirmacion-de-marca]').filter({ hasText: p.nombres }).getByText('Ingreso marcado').waitFor({ timeout: 15000 }).then(() => true, () => false)
  const volverAEntrar = async () => {
    const otra = await porteria.context().newPage()
    const dentro = await entrar(otra, PORTERIA, NUEVA)
    await otra.close()
    await porteria.bringToFront()
    return dentro
  }

  const dePorteria = await cambiarLaClave(administrador, PORTERIA)
  await cambiar(dePorteria).click()
  await dePorteria.getByText('Contraseña cambiada').waitFor({ timeout: 15000 })
  await marcar(ana)
  await tarjeta(ana).getByText('tu sesión se cerró').waitFor({ timeout: 15000 }).catch(() => {})
  await porteria.screenshot({ path: `${CAPTURAS}/clave-porteria-390.png` })
  comprobar((await tarjeta(ana).getByText('tu sesión se cerró').count()) === 1, 'a Portería, al marcar, la tarjeta le dice que su sesión se cerró')
  comprobar((await porteria.locator('[data-pendiente-de]').count()) === 0 && (await marcas(ana)) === 0, 'sin dejarla «Sin confirmar»: no salió')
  comprobar(await volverAEntrar(), 'Portería entra con la nueva en otra pestaña')
  await marcar(ana)
  comprobar((await entro(ana)) && (await marcas(ana)) === 1, 'y la misma tarjeta marca, una vez')

  // La respuesta de esta se pierde: entró y la pantalla no lo sabe.
  await perderLaRespuesta(porteria, '**/rrhh/asistencia*')
  await marcar(beto)
  const enDuda = porteria.locator(`[data-pendiente-de="${beto.id}"]`)
  await enDuda.waitFor({ timeout: 20000 })
  await cerrarSesion(PORTERIA)
  await enDuda.getByRole('button', { name: /^Reintentar/ }).click()
  await enDuda.getByText('Tu sesión se cerró').waitFor({ timeout: 15000 }).catch(() => {})
  await porteria.screenshot({ path: `${CAPTURAS}/clave-porteria-sin-confirmar-390.png` })
  comprobar(
    (await enDuda.getByText('Tu sesión se cerró').count()) === 1 && (await enDuda.getByRole('button', { name: /^Reintentar/ }).count()) === 1,
    'la que estaba «Sin confirmar» también lo dice, y sigue ahí con su «Reintentar»',
  )
  comprobar(await volverAEntrar(), 'Portería vuelve a entrar')
  await enDuda.getByRole('button', { name: /^Reintentar/ }).click()
  comprobar((await entro(beto)) && (await marcas(beto)) === 1, 'y al reintentar sigue siendo una sola marca')

  // A esta le toca con la sesión cerrada, y mientras va se busca a otra persona.
  await cerrarSesion(PORTERIA)
  await porteria.route('**/rrhh/asistencia*', async (r) => {
    if (r.request().method() === 'POST') await new Promise((listo) => setTimeout(listo, 1500))
    await r.fallback()
  })
  await marcar(caro)
  await porteria.getByRole('searchbox').fill(ana.nombres)
  const sinTarjeta = porteria.locator(`[data-pendiente-de="${caro.id}"]`)
  await sinTarjeta.getByText('Tu sesión se cerró').waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await sinTarjeta.getByText('Tu sesión se cerró').count()) === 1 && (await marcas(caro)) === 0, 'la que volvió con su tarjeta fuera de la vista también lo dice')
  const arriba = (await porteria.locator('[data-sin-confirmar]').innerText()).replace(/\s+/g, ' ')
  await porteria.getByRole('searchbox').fill(caro.nombres)
  const suTarjeta = (await tarjeta(caro).innerText()).replace(/\s+/g, ' ')
  await porteria.screenshot({ path: `${CAPTURAS}/clave-porteria-sin-enviar-390.png` })
  comprobar(
    /Lo que no se envió/.test(arriba) && !/No llegó la respuesta/.test(arriba) && /Ingreso sin enviar/.test(suTarjeta) && !/No se sabe/.test(suTarjeta),
    'como que no se envió, sin ponerlo en duda, arriba y en su tarjeta',
  )
  comprobar(await volverAEntrar(), 'Portería vuelve a entrar otra vez')
  await sinTarjeta.getByRole('button', { name: /^Reintentar/ }).click()
  comprobar((await entro(caro)) && (await marcas(caro)) === 1, 'y su «Reintentar» la marca, una vez')

  // Con un archivo: Storage lo recibe y la acción que lo anota ya no corre.
  const ot = await uno("select id from ordenes_trabajo where estado = 'EN_PROCESO' order by numero limit 1")
  const administracion = await abrir(TELEFONO)
  if (!(await entrar(administracion, ADMINISTRACION, CLAVE))) throw new Error('No entró Administración')
  await administracion.goto(`${BASE}/ordenes/${ot.id}?tab=documentos`, { waitUntil: 'networkidle' })
  const tarjetaOc = administracion.locator('[data-oc-del-cliente]')
  const deAntes = Number(await tarjetaOc.getAttribute('data-oc-del-cliente'))
  if (deAntes > 0) await tarjetaOc.getByRole('button', { name: 'Subir otra' }).click()
  const elegirLaOc = () => tarjetaOc.locator('input[type="file"]').setInputFiles({ name: 'oc.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') })
  const ocs = () =>
    uno(
      `select count(*)::int as archivos, count(a.id)::int as anotadas from storage.objects o left join ot_adjuntos a on a.ruta_storage = o.name
        where o.bucket_id = 'adjuntos-ot' and o.name like 'ot/' || $1 || '/oc-cliente-%'`,
      [ot.id],
    )
  /** Las que hay de más en Storage y en la orden, sobre las de antes. */
  const alEmpezar = await ocs()
  const deMas = async () => {
    const o = await ocs()
    return `${o.archivos - alEmpezar.archivos} en Storage, ${o.anotadas - alEmpezar.anotadas} en la orden`
  }
  await cerrarSesion(ADMINISTRACION)
  await elegirLaOc()
  await tarjetaOc.getByText('tu sesión se cerró').waitFor({ timeout: 20000 }).catch(() => {})
  await tarjetaOc.screenshot({ path: `${CAPTURAS}/clave-con-archivo-390.png` })
  comprobar((await tarjetaOc.getByText('tu sesión se cerró').count()) === 1, 'al subir un archivo, la tarjeta le dice a Administración que su sesión se cerró')
  comprobar((await deMas()) === '1 en Storage, 0 en la orden', 'el archivo llegó a Storage, sin anotarse')
  const deVuelta = await administracion.context().newPage()
  comprobar(await entrar(deVuelta, ADMINISTRACION, CLAVE), 'Administración entra en otra pestaña')
  await administracion.bringToFront()
  const seQuitaElSuelto = async (quedan) => {
    for (let i = 0; i < 40 && (await deMas()) !== quedan; i++) await administracion.waitForTimeout(250)
    return (await deMas()) === quedan
  }
  comprobar(await seQuitaElSuelto('0 en Storage, 0 en la orden'), 'y el que quedó suelto se quita solo')
  await elegirLaOc()
  await administracion.waitForFunction((n) => Number(document.querySelector('[data-oc-del-cliente]')?.getAttribute('data-oc-del-cliente')) === n, deAntes + 1, { timeout: 20000 }).catch(() => {})
  comprobar((await deMas()) === '1 en Storage, 1 en la orden', 'al elegirlo otra vez queda uno, anotado')

  // Otra entra, pero se pierden las dos respuestas; y al elegirla de nuevo la sesión ya se cerró.
  await tarjetaOc.getByRole('button', { name: 'Subir otra' }).click()
  await perderLaRespuesta(administracion, `**/ordenes/${ot.id}*`, 2)
  await elegirLaOc()
  await tarjetaOc.getByText('mira si el archivo quedó').waitFor({ timeout: 20000 }).catch(() => {})
  await cerrarSesion(ADMINISTRACION)
  await elegirLaOc()
  await tarjetaOc.getByText('del envío anterior no se sabe si quedó').waitFor({ timeout: 20000 }).catch(() => {})
  comprobar(
    (await tarjetaOc.getByText('del envío anterior no se sabe si quedó').count()) === 1 && /2 en la orden/.test(await deMas()),
    'si la anterior quedó sin respuesta (y entró), le pide mirar si ya está, no repetirla',
  )
  await entrar(deVuelta, ADMINISTRACION, CLAVE)
  await administracion.bringToFront()
  comprobar(await seQuitaElSuelto('2 en Storage, 2 en la orden'), 'y al volver a entrar quedan esas dos, sin otra suelta')

  // Una cadena a medias: con uno de tres DXF ya anotado, la sesión se cierra.
  const { codigo } = await uno('select codigo_interno as codigo from codigo_dxf order by 1 limit 1')
  const envio = `QA clave ${Date.now()}`
  const dxf = (n) => ({ name: `qa-clave-${n}.dxf`, mimeType: 'application/dxf', buffer: Buffer.from(`  0\r\nSECTION\r\n  2\r\nENTITIES\r\n  0\r\nLINE\r\n  8\r\nCORTE\r\n 10\r\n${n}.0\r\n 20\r\n0.0\r\n  0\r\nENDSEC\r\n  0\r\nEOF\r\n`) })
  const cargados = async () => (await db.query('select envio from codigo_dxf where descripcion = $1 and quitado_en is null', [envio])).rows
  const diseno = await abrir(TELEFONO)
  if (!(await entrar(diseno, DISENO, CLAVE))) throw new Error('No entró Diseño')
  const enSuVista = `/diseno/codigo?${new URLSearchParams({ codigo, vista: 'dxf' })}`
  await diseno.goto(`${BASE}${enSuVista}`, { waitUntil: 'networkidle' })
  await diseno.fill('#dxf-descripcion', envio)
  await diseno.setInputFiles('#dxf-archivos', [dxf(1), dxf(2), dxf(3)])
  let subidas = 0
  await diseno.route('**/storage/v1/object/dxf-codigo/**', async (r) => {
    if (r.request().method() === 'POST' && ++subidas === 2) await cerrarSesion(DISENO)
    await r.fallback()
  })
  const cargar = diseno.getByRole('button', { name: 'Cargar DXF', exact: true })
  await cargar.click()
  const aMedias = diseno.getByText('Quedó 1 de 3').first()
  await aMedias.waitFor({ timeout: 20000 }).catch(() => {})
  await diseno.waitForTimeout(2500)
  const seLee = (await aMedias.isVisible()) ? (await aMedias.innerText()).replace(/\s+/g, ' ') : ''
  comprobar(/Tu sesión se cerró/.test(seLee) && !enElIngreso(diseno) && (await cargados()).length === 1, 'Diseño, con uno de tres DXF ya cargado, lee qué quedó y la pantalla no se le va')
  await aMedias.scrollIntoViewIfNeeded().catch(() => {})
  await diseno.screenshot({ path: `${CAPTURAS}/clave-dxf-a-medias-390.png` })
  const otraDeDiseno = await diseno.context().newPage()
  comprobar(await entrar(otraDeDiseno, DISENO, CLAVE), 'Diseño entra en otra pestaña')
  await diseno.bringToFront()
  await cargar.click()
  await diseno.getByText('3 archivos cargados').waitFor({ timeout: 20000 }).catch(() => {})
  const losTres = await cargados()
  comprobar(losTres.length === 3 && new Set(losTres.map((f) => f.envio)).size === 1, 'y sin volver a elegirlos entran los que faltaban, en el mismo envío')

  // La suya.
  const propia = await cambiarLaClave(administrador, admin.correo)
  comprobar(/también de este/.test(await propia.innerText()), 'al administrador, su ventana le dice que también sale de este aparato')
  await cambiar(propia).click()
  await propia.getByText('Contraseña cambiada').waitFor({ timeout: 15000 })
  await administrador.waitForTimeout(3000)
  comprobar(await propia.getByText('Contraseña cambiada').isVisible(), 'y alcanza a leer que se cambió')
  await administrador.goto(`${BASE}/personal`, { waitUntil: 'load' })
  comprobar(enElIngreso(administrador), 'después este aparato le pide la nueva')
  comprobar(await entrar(administrador, admin.correo, NUEVA), 'y con ella entra')
} catch (e) {
  fallas.push(String(e?.message ?? e))
  console.error(e)
} finally {
  await comoRrhh(async () => {
    for (const p of gente) await db.query("select public.rrhh_dar_de_baja_trabajador(id, (now() at time zone 'America/Lima')::date) from public.trabajadores where id = $1 and activo", [p.id])
  }).catch((e) => fallas.push(`No se dio de baja a los inventados: ${e.message}`))
  for (const { id, encrypted_password } of anteriores) {
    await db.query('update auth.users set encrypted_password = $1 where id = $2', [encrypted_password, id]).catch((e) => fallas.push(`No se repuso una clave: ${e.message}`))
  }
  await navegador?.close().catch(() => {})
  await db.end().catch(() => {})
}
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
