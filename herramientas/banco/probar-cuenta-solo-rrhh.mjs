// La cuenta bancaria la lee solo RR. HH. (migración 20261126620000), con clic real:
// RR. HH. la ve en Personal y en la hoja de la persona; el administrador ve el
// sueldo, pero ni la cuenta ni un «Sin cuenta» que no es cierto; Gerencia, nada.
//
// El administrador es la cuenta ADMIN del banco (la que siembra preparar.sh, con su
// misma BANCO_CLAVE); `BANCO_CORREO=<correo>` pone otra. Uso (banco local arriba):
//   BANCO_CLAVE=… BASE=http://localhost:3114 node herramientas/banco/probar-cuenta-solo-rrhh.mjs
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import pg from 'pg'

import { abrir } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
if (!CLAVE) throw new Error('Falta BANCO_CLAVE')
mkdirSync(CAPTURAS, { recursive: true })

const CUENTAS = {
  rrhh: 'rrhh.local@metalwork.test',
  admin: process.env.BANCO_CORREO,
  gerencia: 'gerencia.local@metalwork.test',
}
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
const limpio = (s) => s.replace(/\s+/g, ' ').trim()
let navegador

async function entrar(quien, correo, viewport) {
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}) })
  const pagina = await contexto.newPage()
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${quien}`)
  return { pagina, contexto }
}

try {
  await db.connect()
  // La cuenta ADMIN que entra con BANCO_CLAVE. Su correo no se escribe en el registro.
  CUENTAS.admin ??= (
    await db.query(
      `select u.correo from public.usuarios u join public.roles r on r.id = u.rol_id join auth.users a on a.id = u.id
        where r.codigo = 'ADMIN' and u.activo and a.encrypted_password = crypt($1, a.encrypted_password)
        order by u.creado_en limit 1`,
      [CLAVE],
    )
  ).rows[0]?.correo
  if (!CUENTAS.admin) throw new Error('El banco no tiene una cuenta ADMIN con BANCO_CLAVE: corre preparar.sh o pasa BANCO_CORREO=<correo>.')
  // Una persona activa con cuenta en un banco (no en efectivo, que no tiene número): el número es inventado.
  const { rows } = await db.query(
    `select t.id, t.apellidos, t.nombres, c.numero_cuenta from trabajadores t join trabajador_cuentas c on c.trabajador_id = t.id
      where t.activo and c.tipo_cuenta <> 'EFECTIVO' order by t.creado_en desc limit 1`,
  )
  if (rows.length === 0) throw new Error('El banco no tiene a nadie activo con cuenta: corre antes probar-hoja-de-la-persona.mjs')
  const p = rows[0]
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

  for (const [quien, correo] of Object.entries(CUENTAS)) {
    const { pagina, contexto } = await entrar(quien, correo, { width: 1440, height: 900 })
    await abrir(pagina, `${BASE}/rrhh/personal`)
    const lista = limpio(await pagina.locator('main').innerText())
    const html = await pagina.content()
    await abrir(pagina, `${BASE}/rrhh/personal/${p.id}`)
    const hoja = limpio(await pagina.locator('main').innerText().catch(() => ''))
    const htmlHoja = await pagina.content()
    // Antes que las negativas: que las dos pantallas cargaron a esta persona. Si no,
    // «no ve la cuenta» pasaría con una pantalla en blanco o un error.
    comprobar(lista.includes(p.apellidos), `${quien}: Personal carga y nombra a ${p.apellidos}`)
    comprobar(hoja.includes(p.apellidos), `${quien}: la hoja de la persona carga y la nombra`)
    if (quien === 'rrhh') {
      comprobar(lista.includes(p.numero_cuenta), 'RR. HH. ve la cuenta en Personal')
      comprobar(hoja.includes(p.numero_cuenta), 'RR. HH. ve la cuenta en la hoja de la persona')
    } else {
      comprobar(!html.includes(p.numero_cuenta) && !htmlHoja.includes(p.numero_cuenta), `${quien}: el número de cuenta no llega ni en el HTML`)
      comprobar(!lista.includes('Sin cuenta') && !hoja.includes('Sin cuenta'), `${quien}: no se le dice «Sin cuenta» a quien no puede leerla`)
    }
    if (quien === 'admin') {
      comprobar(/Gana /.test(lista), 'el administrador sigue viendo el sueldo en Personal')
      await pagina.screenshot({ path: `${CAPTURAS}/cuentas-admin-hoja-1440.png`, fullPage: true })
    }
    await contexto.close()
  }
} catch (e) {
  fallas.push(String(e?.message ?? e))
  console.error(e)
} finally {
  await navegador?.close().catch(() => {})
  await db.end().catch(() => {})
}
console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
