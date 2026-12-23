// A la cuenta dada de baja se le dice que está de baja (migración
// 20270112110000, supervisión del 2026-12-23), con clic real: Almacén está
// trabajando cuando el administrador le da de baja en Personal, y su siguiente
// pantalla se lo dice; al intentar entrar otra vez, también, en el teléfono y en
// el monitor. La cuenta con clave y sin perfil sigue leyendo lo suyo, y al
// reactivar a Almacén vuelve a entrar.
//
// Uso (banco local arriba):
//   BANCO_CLAVE=… node herramientas/banco/probar-cuenta-de-baja.mjs
// Al terminar deja la cuenta de Almacén activa y quita la que creó sin perfil.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import pg from 'pg'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ALMACEN = 'almacen.local@metalwork.test'
const SIN_PERFIL = 'sin-perfil.local@metalwork.test'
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
const DE_BAJA = 'Tu cuenta está dada de baja'
const FALTA_EL_PERFIL = 'todavía no tiene un perfil'
const uno = async (consulta, valores) => (await db.query(consulta, valores)).rows[0]
let navegador
let admin

async function abrir(viewport) {
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}) })
  return contexto.newPage()
}
async function entrar(pagina, correo) {
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await pagina.click('button[type="submit"]')
  await pagina.waitForURL((u) => u.pathname !== '/ingresar' || u.searchParams.has('motivo'), { timeout: 20000 })
}
/** Lo que se lee en el ingreso, o nada si la pantalla es otra. */
const loQueDice = async (pagina) => (new URL(pagina.url()).pathname === '/ingresar' ? await pagina.locator('main').innerText() : '')

try {
  await db.connect()
  admin = await uno("select u.id, u.correo from usuarios u join roles r on r.id = u.rol_id where r.codigo = 'ADMIN' and u.activo order by u.creado_en limit 1")
  // La clave de la cuenta sin perfil es la misma del banco: se copia la de Almacén.
  await db.query('delete from auth.users where email = $1', [SIN_PERFIL])
  await db.query('insert into auth.users (id, email, encrypted_password) select gen_random_uuid(), $1, encrypted_password from auth.users where email = $2', [SIN_PERFIL, ALMACEN])
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
  const [almacen, administrador, monitor, telefono, nueva] = await Promise.all([MONITOR, MONITOR, MONITOR, TELEFONO, TELEFONO].map(abrir))
  await Promise.all([entrar(almacen, ALMACEN), entrar(administrador, admin.correo)])
  comprobar(new URL(almacen.url()).pathname !== '/ingresar', 'Almacén está dentro')

  await administrador.goto(`${BASE}/personal?q=${encodeURIComponent(ALMACEN)}`, { waitUntil: 'networkidle' })
  await administrador.locator('main tr').filter({ hasText: ALMACEN }).first().getByRole('button', { name: /^Dar de baja a/ }).click()
  await administrador.getByRole('dialog').getByRole('button', { name: 'Dar de baja', exact: true }).click()
  // Lo lleva a «Dados de baja», con el botón para deshacerlo a la vista.
  const reactivar = administrador.getByRole('button', { name: /^Reactivar a/ }).first()
  await reactivar.waitFor({ timeout: 20000 })
  comprobar((await uno('select activo from usuarios where correo = $1', [ALMACEN])).activo === false, 'el administrador le da de baja')

  await almacen.goto(`${BASE}/almacen/kardex`, { waitUntil: 'load' })
  await almacen.waitForURL((u) => u.searchParams.has('motivo'), { timeout: 20000 }).catch(() => {})
  await almacen.screenshot({ path: `${CAPTURAS}/cuenta-de-baja-1440.png` })
  comprobar((await loQueDice(almacen)).includes(DE_BAJA), 'estaba trabajando: su siguiente pantalla le dice que está de baja')

  for (const [donde, pagina] of [['teléfono', telefono], ['monitor', monitor]]) {
    await entrar(pagina, ALMACEN)
    const dice = await loQueDice(pagina)
    comprobar(dice.includes(DE_BAJA) && !dice.includes(FALTA_EL_PERFIL), `intenta entrar en el ${donde}: lee que está de baja, no que le falta el perfil`)
  }
  await telefono.screenshot({ path: `${CAPTURAS}/cuenta-de-baja-390.png` })

  await entrar(nueva, SIN_PERFIL)
  const otra = await loQueDice(nueva)
  comprobar(otra.includes(FALTA_EL_PERFIL) && !otra.includes(DE_BAJA), 'la cuenta con clave y sin perfil sigue leyendo que le falta el perfil')

  await reactivar.click()
  await administrador.getByRole('button', { name: /^Dar de baja a/ }).first().waitFor({ timeout: 20000 })
  await telefono.goto(`${BASE}/almacen/kardex`, { waitUntil: 'load' })
  comprobar(new URL(telefono.url()).pathname === '/almacen/kardex', 'reactivada, vuelve a sus pantallas')
} catch (e) {
  fallas.push(e.message)
} finally {
  // Reactivar pide la sesión del administrador también aquí.
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [admin?.id]).catch(() => {})
  await db.query('select public.cambiar_estado_personal(id, true) from public.usuarios where correo = $1 and not activo', [ALMACEN]).catch((e) => fallas.push(`No se reactivó Almacén: ${e.message}`))
  await db.query('delete from auth.users where email = $1', [SIN_PERFIL]).catch((e) => fallas.push(`Quedó la cuenta sin perfil: ${e.message}`))
  await navegador?.close().catch(() => {})
  await db.end().catch(() => {})
}
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
