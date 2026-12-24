/**
 * La función que manda los avisos al celular (`supabase/functions/avisos-al-celular`,
 * migración 20261210200000), corrida de verdad con Deno contra el banco y un
 * servicio de avisos falso, que hace de Google o Apple:
 *
 *   - Sin la clave de la base, o con otra, no manda nada (401).
 *   - Con ella, manda el aviso a cada aparato de la persona: el servicio lo
 *     recibe cifrado con las claves del aparato y firmado con la clave VAPID
 *     del sistema, y al descifrarlo trae el título, el detalle, el id y
 *     cuántos sin leer tiene.
 *   - El aparato que el servicio da por desaparecido (410) se quita; el que
 *     falla por otra cosa (500) se queda, con un motivo corto (nunca lo que
 *     contestó el servicio); el que recibió, con la hora del envío. Todos,
 *     con la hora del intento.
 *   - Un tropiezo que se pasa solo (503) se intenta otra vez, una sola; si
 *     sale, el aparato queda sin error.
 *   - A una dirección que no es de un servicio de avisos no le escribe.
 *   - A la cuenta que ya no está activa no le manda nada.
 *
 * Con la cuenta de Almacén del banco (`almacen.local@metalwork.test`), nunca
 * ADMIN. No usa claves de producción: genera su propio par VAPID y su clave.
 *
 *   BANCO_DENO=/ruta/a/deno node herramientas/banco/probar-envio-al-celular.mjs
 *
 * Necesita `openssl` y `deno` (el de BANCO_DENO o el del PATH) con las
 * dependencias ya en su caché: `deno cache` de la función una vez, con red. Sin
 * Deno no comprueba nada: lo dice y sale con error. La base, por el socket como
 * en los demás `probar-*.mjs`. La clave de servicio es la del banco local: si no
 * viene en SUPABASE_SERVICE_ROLE_KEY, la firma con el mismo secreto que
 * `servidor.mjs` (BANCO_SECRETO, o el suyo por omisión). Nunca la de producción.
 */
import { spawn, execFileSync } from 'node:child_process'
import { createECDH, createDecipheriv, createHmac, generateKeyPairSync, hkdfSync, randomBytes } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { createServer as servidorSuelto } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import pg from 'pg'

const DENO = process.env.BANCO_DENO ?? 'deno'
const BANCO = process.env.BANCO_URL ?? 'http://127.0.0.1:5599'
const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY ?? claveDeServicioDelBanco()
const CUENTA = process.env.ALMACEN ?? 'almacen.local@metalwork.test'

/** La clave de servicio que imprime `servidor.mjs`: firmada con el secreto de prueba del banco, que solo vale ahí. */
function claveDeServicioDelBanco() {
  const parte = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const cuerpo = `${parte({ alg: 'HS256', typ: 'JWT' })}.${parte({ iss: 'banco', role: 'service_role', exp: 4102444800 })}`
  const firma = createHmac('sha256', process.env.BANCO_SECRETO ?? 'banco-de-pruebas-local-metal-work').update(cuerpo).digest('base64url')
  return `${cuerpo}.${firma}`
}

// Sin Deno no hay nada que comprobar: se dice y sale con error, para que nadie lo cuente como un pase.
try {
  const version = execFileSync(DENO, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n')[0]
  console.log(`    ${version}`)
} catch (e) {
  console.error(
    `NO SE CORRIÓ: ${e.code === 'ENOENT' ? `no se encontró Deno («${DENO}»)` : `Deno no arranca (${e.message.split('\n')[0]})`}. ` +
      'La función avisos-al-celular quedó sin probar. Instala Deno, deja sus dependencias en la caché ' +
      '(deno cache supabase/functions/avisos-al-celular/index.ts) y pásalo en BANCO_DENO=/ruta/a/deno.',
  )
  process.exit(1)
}

let fallas = 0
const ok = (cond, texto) => {
  console.log(`${cond ? '  ok' : '  FALLA'} · ${texto}`)
  if (!cond) fallas++
}

// ---------------------------------------------------------------- claves de esta corrida
const dir = mkdtempSync(join(tmpdir(), 'envio-al-celular-'))
const vapid = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })
const VAPID_PUBLICA = Buffer.concat([Buffer.from([4]), Buffer.from(vapid.x, 'base64url'), Buffer.from(vapid.y, 'base64url')]).toString('base64url')
const SECRETO = randomBytes(24).toString('base64url')

execFileSync('openssl', [
  'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
  '-keyout', join(dir, 'llave.pem'), '-out', join(dir, 'cert.pem'), '-days', '1',
  '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
], { stdio: 'ignore' })

// El aparato: su par ECDH y su secreto, como los da `pushManager.subscribe`.
const aparato = createECDH('prime256v1')
aparato.generateKeys()
const AUTH = randomBytes(16)

/** Descifra un cuerpo aes128gcm de un aviso (RFC 8291), con las claves del aparato. */
function descifrar(cuerpo) {
  const sal = cuerpo.subarray(0, 16)
  const largoId = cuerpo[20]
  const publicaDelServidor = cuerpo.subarray(21, 21 + largoId)
  const cifrado = cuerpo.subarray(21 + largoId)
  const compartido = aparato.computeSecret(publicaDelServidor)
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), aparato.getPublicKey(), publicaDelServidor])
  const ikm = Buffer.from(hkdfSync('sha256', compartido, AUTH, info, 32))
  const cek = Buffer.from(hkdfSync('sha256', ikm, sal, Buffer.from('Content-Encoding: aes128gcm\0'), 16))
  const nonce = Buffer.from(hkdfSync('sha256', ikm, sal, Buffer.from('Content-Encoding: nonce\0'), 12))
  const descifrador = createDecipheriv('aes-128-gcm', cek, nonce)
  descifrador.setAuthTag(cifrado.subarray(cifrado.length - 16))
  const claro = Buffer.concat([descifrador.update(cifrado.subarray(0, cifrado.length - 16)), descifrador.final()])
  return claro.subarray(0, claro.lastIndexOf(2)).toString('utf8')
}

// ------------------------------------------------- el servicio de avisos falso (Google, Apple)
const recibidos = []
const servicio = createServer({ key: readFileSync(join(dir, 'llave.pem')), cert: readFileSync(join(dir, 'cert.pem')) }, (pedido, res) => {
  const partes = []
  pedido.on('data', (p) => partes.push(p))
  pedido.on('end', () => {
    recibidos.push({ ruta: pedido.url, cabeceras: pedido.headers, cuerpo: Buffer.concat(partes) })
    // El que tropieza contesta 503 la primera vez y acepta la segunda.
    const tropieza = pedido.url.endsWith('/tropieza') && recibidos.filter((x) => x.ruta === '/tropieza').length === 1
    const estado = pedido.url.endsWith('/vencido') ? 410 : pedido.url.endsWith('/caido') ? 500 : tropieza ? 503 : 201
    res.writeHead(estado).end(estado === 500 ? 'servicio caído' : '')
  })
})
await new Promise((listo) => servicio.listen(0, '127.0.0.1', listo))
const PUSH = `https://127.0.0.1:${servicio.address().port}`

// ------------------------------------------------------------------------- la función con Deno
const carpeta = join(dir, 'funcion')
execFileSync('mkdir', ['-p', carpeta])
copyFileSync(new URL('../../supabase/functions/avisos-al-celular/index.ts', import.meta.url), join(carpeta, 'index.ts'))
// Sin esto Deno encuentra el package.json del repositorio y busca las dependencias en node_modules.
writeFileSync(join(carpeta, 'deno.json'), '{}')
// Un puerto libre para `Deno.serve()` (DENO_SERVE_ADDRESS): en el 8000 de
// siempre, una corrida anterior colgada lo tenía tomado.
const PUERTO = await new Promise((listo) => {
  const s = servidorSuelto().listen(0, '127.0.0.1', () => {
    const { port } = s.address()
    s.close(() => listo(port))
  })
})
// Los tipos, como los revisaría Supabase al desplegar: TypeScript del proyecto no la mira.
try {
  execFileSync(DENO, ['check', 'index.ts'], { cwd: carpeta, stdio: 'pipe', env: entornoDeDeno() })
  ok(true, 'La función pasa `deno check`.')
} catch (e) {
  ok(false, `La función no pasa \`deno check\`: ${e.stderr ?? e.message}`)
}
/**
 * Lo que Deno necesita para correr, y nada más: el entorno de esta máquina
 * puede tener claves (de Supabase, de GitHub) que la función no tiene por qué ver.
 */
function entornoDeDeno(extra = {}) {
  const entorno = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? '/tmp', ...extra }
  if (process.env.DENO_DIR) entorno.DENO_DIR = process.env.DENO_DIR
  return entorno
}
const funcion = spawn(DENO, ['run', '--allow-net', '--allow-env', '--allow-read', '--allow-sys', 'index.ts'], {
  cwd: carpeta,
  env: entornoDeDeno({
    DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${PUERTO}`,
    DENO_CERT: join(dir, 'cert.pem'),
    NODE_EXTRA_CA_CERTS: join(dir, 'cert.pem'),
    NO_PROXY: '127.0.0.1,localhost',
    no_proxy: '127.0.0.1,localhost',
    AVISOS_SECRETO: SECRETO,
    VAPID_PUBLICA,
    VAPID_PRIVADA: vapid.d,
    VAPID_CONTACTO: 'https://metalworkperu.app',
    SUPABASE_URL: BANCO,
    SUPABASE_SERVICE_ROLE_KEY: SERVICIO,
    AVISOS_SERVICIO_DE_PRUEBA: PUSH.replace('https://', ''),
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
})
let salidaDeno = ''
funcion.stdout.on('data', (d) => (salidaDeno += d))
funcion.stderr.on('data', (d) => (salidaDeno += d))

const URL_FUNCION = `http://127.0.0.1:${PUERTO}`
async function esperarFuncion() {
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(URL_FUNCION, { method: 'GET' })
      return
    } catch {
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  throw new Error(`La función no arrancó:\n${salidaDeno}`)
}

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})

const llamar = (clave, cuerpo) =>
  fetch(URL_FUNCION, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(clave ? { 'x-secreto': clave } : {}) },
    body: JSON.stringify(cuerpo),
  })

try {
  await base.connect()
  // En Supabase la llave de servicio lee y escribe todo lo de `public` (privilegios
  // por omisión del proyecto); el armazón del banco no se los da. Solo lo que usa la función.
  await base.query(
    'grant select on public.notificaciones, public.usuarios to service_role; grant select, update, delete on public.aparatos_de_avisos to service_role',
  )
  await esperarFuncion()

  const { rows: [yo] } = await base.query('select id from public.usuarios where correo = $1', [CUENTA])
  if (!yo) throw new Error(`No está la cuenta ${CUENTA}: corre preparar.sh.`)
  const p256dh = aparato.getPublicKey().toString('base64url')
  const auth = AUTH.toString('base64url')
  await base.query("delete from public.aparatos_de_avisos where endpoint like $1 or endpoint like 'https://otro.ejemplo.test/%'", [`${PUSH}/%`])
  // Una dirección que no es de un servicio de avisos (la base no la anotaría:
  // se pone a mano, por encima de ella, para ver que la función tampoco le escribe).
  await base.query(
    `insert into public.aparatos_de_avisos (usuario_id, endpoint, p256dh, auth, aparato) values ($1, 'https://otro.ejemplo.test/x', $2, $3, 'Prueba del banco')`,
    [yo.id, aparato.getPublicKey().toString('base64url'), AUTH.toString('base64url')],
  )
  for (const ruta of ['vivo', 'vencido', 'caido', 'tropieza']) {
    await base.query(
      `insert into public.aparatos_de_avisos (usuario_id, endpoint, p256dh, auth, aparato) values ($1, $2, $3, $4, 'Prueba del banco')`,
      [yo.id, `${PUSH}/${ruta}`, p256dh, auth],
    )
  }
  const titulo = `Material listo para recoger · prueba ${Date.now()}`
  await base.query(`select public.notificar_a_usuario($1, $2, 'RQ 0001: 4 planchas LAF 3 mm', '/almacen', null, null)`, [yo.id, titulo])
  const { rows: [aviso] } = await base.query('select id from public.notificaciones where titulo = $1', [titulo])
  const { rows: [{ sin_leer }] } = await base.query('select count(*)::int as sin_leer from public.notificaciones where usuario_id = $1 and leida_en is null', [yo.id])

  // 1. Sin la clave de la base no sale nada.
  ok((await llamar(null, { notificacion: aviso.id })).status === 401, 'Sin la clave de la base responde 401.')
  ok((await llamar('otra-clave', { notificacion: aviso.id })).status === 401, 'Con otra clave, 401.')
  ok(recibidos.length === 0, 'Y no mandó nada al servicio.')
  ok((await llamar(SECRETO, { notificacion: 'no-es-un-id' })).status === 400, 'Un id que no es id: 400.')

  // 2. Con la clave, a cada aparato.
  const r = await llamar(SECRETO, { notificacion: aviso.id })
  const cuenta = await r.json()
  ok(r.status === 200, `Con la clave responde 200 (${r.status}).`)
  ok(cuenta.enviados === 2 && cuenta.quitados === 1 && cuenta.fallidos === 2,
    `Dos entregados (uno al segundo intento), uno quitado y dos fallidos (el caído y el que no es un servicio): ${JSON.stringify(cuenta)}.`)
  const veces = (ruta) => recibidos.filter((x) => x.ruta === `/${ruta}`).length
  ok(veces('vivo') === 1 && veces('vencido') === 1, 'Al que recibió y al que ya no existe se les manda una sola vez.')
  ok(veces('caido') === 2 && veces('tropieza') === 2, 'Al que falló por un tropiezo del servicio, una segunda, y no más.')
  ok(recibidos.length === 6, `Y nada a la otra dirección (${recibidos.length} envíos).`)

  const vivo = recibidos.find((x) => x.ruta === '/vivo')
  ok(vivo?.cabeceras['content-encoding'] === 'aes128gcm', 'Va cifrado (aes128gcm).')
  ok(vivo?.cabeceras.urgency === 'high', 'Con urgencia alta: Android lo muestra aunque esté ahorrando batería.')
  ok(Number(vivo?.cabeceras.ttl) === 86400, 'Si el celular está apagado, el servicio lo guarda un día.')
  ok(String(vivo?.cabeceras.authorization ?? '').includes(`k=${VAPID_PUBLICA}`), 'Firmado con la clave VAPID del sistema.')
  let carga = null
  try {
    carga = JSON.parse(descifrar(vivo.cuerpo))
  } catch (e) {
    ok(false, `Se descifra con las claves del aparato: ${e.message}`)
  }
  ok(carga?.titulo === titulo, 'Trae el título del aviso.')
  ok(carga?.cuerpo === 'RQ 0001: 4 planchas LAF 3 mm', 'Trae el detalle.')
  ok(carga?.id === aviso.id, 'Trae el id, para abrirlo y marcarlo leído al tocarlo.')
  ok(carga?.usuario === yo.id && carga?.ruta === '/almacen', 'Y de quién es y adónde lleva, para abrirlo sin recargar la aplicación abierta.')
  ok(carga?.sinLeer === sin_leer, `Trae cuántos sin leer tiene (${carga?.sinLeer} de ${sin_leer}), para el número del ícono.`)

  // 3. Lo que quedó anotado.
  const { rows } = await base.query(
    "select endpoint, ultimo_intento_en, ultimo_envio_en, ultimo_error from public.aparatos_de_avisos where endpoint like $1 or endpoint like 'https://otro.ejemplo.test/%'",
    [`${PUSH}/%`],
  )
  const de = (ruta) => rows.find((x) => x.endpoint.endsWith(`/${ruta}`))
  ok(de('vivo')?.ultimo_envio_en && !de('vivo')?.ultimo_error, 'El que recibió queda con la hora del envío.')
  ok(de('tropieza')?.ultimo_envio_en && !de('tropieza')?.ultimo_error, 'El que tropezó y salió al segundo intento queda sin error.')
  ok(!de('vencido'), 'El que el servicio dio por desaparecido (410) se quitó.')
  ok(de('caido')?.ultimo_error === 'El servicio de avisos no lo aceptó (500).' && !de('caido').ultimo_envio_en,
    `El que falló por otra cosa se queda, con un motivo corto y sin lo que contestó el servicio: «${de('caido')?.ultimo_error}».`)
  ok(rows.every((x) => x.ultimo_intento_en), 'Todos quedan con la hora del intento, para que la prueba de la pantalla sepa cómo le fue.')
  const otro = rows.find((x) => x.endpoint.startsWith('https://otro.ejemplo.test/'))
  ok(otro?.ultimo_error === 'La dirección no es de un servicio de avisos.', `A la otra dirección no le escribe: «${otro?.ultimo_error}».`)

  // 4. La cuenta que ya no está activa.
  const antes = recibidos.length
  await base.query("set session_replication_role = replica; update public.usuarios set activo = false where id = $1; set session_replication_role = origin".replace('$1', `'${yo.id}'`))
  const r2 = await llamar(SECRETO, { notificacion: aviso.id })
  const cuenta2 = await r2.json()
  await base.query("set session_replication_role = replica; update public.usuarios set activo = true where id = $1; set session_replication_role = origin".replace('$1', `'${yo.id}'`))
  ok(cuenta2.enviados === 0 && recibidos.length === antes, `A la cuenta que ya no está activa no le manda nada (${JSON.stringify(cuenta2)}).`)
} catch (e) {
  fallas++
  console.error(e)
  console.error(salidaDeno)
} finally {
  await base
    .query("delete from public.aparatos_de_avisos where endpoint like $1 or endpoint like 'https://otro.ejemplo.test/%'", [`${PUSH}/%`])
    .catch(() => {})
  await base.end().catch(() => {})
  funcion.kill()
  servicio.close()
}

console.log(fallas ? `✘ ${fallas} falla(s)` : '✔ la función manda los avisos al celular')
process.exit(fallas ? 1 : 0)
