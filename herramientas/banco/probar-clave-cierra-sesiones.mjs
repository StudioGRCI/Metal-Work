// Cambiarle la clave a alguien lo saca de todos sus aparatos (migración
// 20270112100000, supervisión del 2026-12-23), con clic real: Almacén tiene la
// cuenta abierta en el teléfono y en el monitor, el administrador le cambia la
// clave en Personal, y los dos aparatos piden entrar otra vez. La clave de antes
// ya no entra, la nueva sí, y a Logística, que también estaba dentro, no la saca.
//
// Uso (banco local arriba):
//   BANCO_CLAVE=… node herramientas/banco/probar-clave-cierra-sesiones.mjs
// Al terminar le repone a Almacén la clave que tenía.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import pg from 'pg'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ALMACEN = 'almacen.local@metalwork.test'
const LOGISTICA = 'logistica.local@metalwork.test'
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

let anterior
try {
  await db.connect()
  const uno = async (consulta, valores) => (await db.query(consulta, valores)).rows[0]
  const persona = await uno('select id, nombres, apellidos from usuarios where correo = $1', [ALMACEN])
  const admin = await uno("select u.correo from usuarios u join roles r on r.id = u.rol_id where r.codigo = 'ADMIN' and u.activo order by u.creado_en limit 1")
  anterior = (await uno('select encrypted_password from auth.users where id = $1', [persona.id])).encrypted_password
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

  const [telefono, monitor, logistica, administrador] = await Promise.all([TELEFONO, MONITOR, MONITOR, MONITOR].map(abrir))
  const entraron = await Promise.all([
    entrar(telefono, ALMACEN, CLAVE),
    entrar(monitor, ALMACEN, CLAVE),
    entrar(logistica, LOGISTICA, CLAVE),
    entrar(administrador, admin.correo, CLAVE),
  ])
  if (entraron.includes(false)) throw new Error('No entraron las cuatro cuentas: revisa BANCO_CLAVE')

  // El administrador le cambia la clave, desde la ficha de la persona.
  await administrador.goto(`${BASE}/personal`, { waitUntil: 'networkidle' })
  const fila = administrador.locator('main tr, main li, main article').filter({ hasText: ALMACEN }).first()
  await fila.getByRole('button', { name: /contraseña/i }).first().click()
  const ventana = administrador.getByRole('dialog').filter({ hasText: 'Cambiar la contraseña' })
  await ventana.locator('input[name="clave"]').fill(NUEVA)
  comprobar(/sale de todos sus aparatos/.test(await ventana.innerText()), 'la ventana dice que la persona sale de todos sus aparatos')
  await ventana.screenshot({ path: `${CAPTURAS}/clave-ventana.png` })
  await administrador.screenshot({ path: `${CAPTURAS}/clave-ventana-1440.png` })
  await administrador.setViewportSize(TELEFONO)
  await administrador.screenshot({ path: `${CAPTURAS}/clave-ventana-390.png` })
  await administrador.setViewportSize(MONITOR)
  await ventana.getByRole('button', { name: 'Cambiar la contraseña' }).click()
  await ventana.getByText('Contraseña cambiada').waitFor({ timeout: 15000 })
  comprobar(true, 'el administrador le cambió la clave a Almacén')

  for (const [aparato, pagina] of [['teléfono', telefono], ['monitor', monitor]]) {
    await pagina.goto(`${BASE}/almacen`, { waitUntil: 'load' })
    comprobar(enElIngreso(pagina), `Almacén salió en el ${aparato}`)
  }
  await logistica.goto(`${BASE}/logistica`, { waitUntil: 'load' })
  comprobar(!enElIngreso(logistica), 'Logística sigue dentro')
  await administrador.goto(`${BASE}/personal`, { waitUntil: 'load' })
  comprobar(!enElIngreso(administrador), 'y el administrador también')
  comprobar(!(await entrar(telefono, ALMACEN, CLAVE)), 'la clave de antes ya no entra')
  comprobar(await entrar(telefono, ALMACEN, NUEVA), 'la nueva sí')
} catch (e) {
  fallas.push(String(e?.message ?? e))
  console.error(e)
} finally {
  if (anterior) await db.query('update auth.users set encrypted_password = $1 where lower(email) = $2', [anterior, ALMACEN]).catch((e) => fallas.push(`No se repuso la clave: ${e.message}`))
  await navegador?.close().catch(() => {})
  await db.end().catch(() => {})
}
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
