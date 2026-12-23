// A dónde lleva el ingreso después de escribir la clave (auditoría del
// 2026-12-23): `?redirigir=` lo elige quien arma el enlace, y ninguno saca a la
// persona del sistema. Entra de verdad con la cuenta de Almacén en cada caso;
// ningún pedido sale a otro sitio: el navegador los corta y el recorrido los cuenta.
//
// Uso (banco local arriba):
//   BANCO_CLAVE=… node herramientas/banco/probar-destino-del-ingreso.mjs
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CORREO = 'almacen.local@metalwork.test'
if (!CLAVE) throw new Error('Falta BANCO_CLAVE')

const { origin: CASA, host, hostname, protocol } = new URL(BASE)
const FUERA = [
  'https://otro.test/a',
  '//otro.test/a',
  '///otro.test/a',
  '/\\otro.test/a',
  '\\\\otro.test/a',
  '/x/..//otro.test/a',
  '/%2e//otro.test/a',
  '/./\\otro.test/a',
  '/\t/otro.test/a',
  '/.\n//otro.test/a',
  ' //otro.test/a',
  'http:otro.test/a',
  `${CASA}@otro.test/a`,
  `${CASA}//otro.test/a`,
  `https://${hostname}.otro.test/a`,
  'javascript:alert(1)',
  'data:text/html,hola',
  'https://[otro',
]
const DENTRO = [
  // Lo que es de la casa y no es una pantalla va al inicio.
  ['/.//otro.test/a', '/'],
  [`blob:${CASA}/a`, '/'],
  ['/auth/salir', '/'],
  ['/auth/sesion', '/'],
  ['/ingresar?motivo=inactivo', '/'],
  ['/almacen/inventario?q=perno&vista=todos#lista', '/almacen/inventario?q=perno&vista=todos#lista'],
  ['/almacen/kardex', '/almacen/kardex'],
  ['almacen/kardex', '/almacen/kardex'],
  [`${protocol}//alguien:algo@${host}/almacen/kardex`, '/almacen/kardex'],
  ['', '/'],
]
const fallas = []
const comprobar = (ok, mensaje) => {
  console.log(`  ${ok ? 'ok' : 'FALLA'} · ${mensaje}`)
  if (!ok) fallas.push(mensaje)
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
/** Entra con ese `redirigir` y dice dónde quedó y qué quiso abrir fuera. */
async function entrar(redirigir) {
  const contexto = await navegador.newContext()
  const fuera = []
  let quisoSalir
  const salio = new Promise((listo) => (quisoSalir = listo))
  await contexto.route((u) => u.origin !== CASA && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => {
    fuera.push(r.request().url())
    quisoSalir()
    return r.abort()
  })
  const pagina = await contexto.newPage()
  pagina.on('dialog', (d) => (fuera.push(`diálogo: ${d.message()}`), d.dismiss()))
  await pagina.goto(`${BASE}/ingresar?redirigir=${encodeURIComponent(redirigir)}`, { waitUntil: 'load' })
  await pagina.fill('input[type="email"]', CORREO)
  await pagina.fill('input[type="password"]', CLAVE)
  await pagina.click('button[type="submit"]')
  await Promise.race([salio, pagina.waitForURL((u) => u.pathname !== '/ingresar', { timeout: 20000 }).catch(() => {})])
  const donde = pagina.url()
  await contexto.close()
  return { donde, fuera }
}

try {
  // De a tres: cada ingreso es un navegador aparte.
  const casos = [...FUERA.map((r) => [r, null]), ...DENTRO]
  const sigue = casos.entries()
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (const [, [redirigir, espera]] of sigue) {
        const { donde, fuera } = await entrar(redirigir)
        const adentro = new URL(donde).origin === CASA && !donde.startsWith(`${CASA}/ingresar`)
        comprobar(
          fuera.length === 0 && adentro && (espera === null || donde === CASA + espera),
          `${JSON.stringify(redirigir)} queda en ${donde}${fuera.length ? ` y quiso abrir ${fuera.join(', ')}` : ''}`,
        )
      }
    }),
  )
} catch (e) {
  fallas.push(String(e?.message ?? e))
  console.error(e)
} finally {
  await navegador.close().catch(() => {})
}
console.log(fallas.length === 0 ? '\nTodo bien.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
