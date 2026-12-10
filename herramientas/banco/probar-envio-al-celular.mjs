/**
 * La función que manda los avisos al celular (`supabase/functions/avisos-al-celular`,
 * migración 20261209100000), corrida de verdad con Deno contra el banco y un
 * servicio de avisos falso, que hace de Google o Apple:
 *
 *   - Sin la clave de la base, o con otra, no manda nada (401).
 *   - Con ella, manda el aviso a cada aparato de la persona: el servicio lo
 *     recibe cifrado con las claves del aparato y firmado con la clave VAPID
 *     del sistema, y al descifrarlo trae el título, el detalle, el id y
 *     cuántos sin leer tiene.
 *   - El aparato que el servicio da por desaparecido (410) se quita; el que
 *     falla por otra cosa (500) se queda, con el motivo anotado; el que
 *     recibió, con la hora del envío.
 *
 * Con la cuenta de Almacén del banco (`almacen.local@metalwork.test`), nunca
 * ADMIN. No usa claves de producción: genera su propio par VAPID y su clave.
 *
 *   BANCO_DENO=/ruta/a/deno node herramientas/banco/probar-envio-al-celular.mjs
 *
 * Necesita `deno` (con las dependencias ya en su caché: `deno cache` de la
 * función una vez, con red) y `openssl`. La base, por el socket como en los
 * demás `probar-*.mjs`; SUPABASE_SERVICE_ROLE_KEY, la que imprime el banco.
 */
import { spawn, execFileSync } from 'node:child_process'
import { createECDH, createDecipheriv, generateKeyPairSync, hkdfSync, randomBytes } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import pg from 'pg'

const DENO = process.env.BANCO_DENO ?? 'deno'
const BANCO = process.env.BANCO_URL ?? 'http://127.0.0.1:5599'
const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY
const CUENTA = process.env.ALMACEN ?? 'almacen.local@metalwork.test'
if (!SERVICIO) {
  console.error('Falta SUPABASE_SERVICE_ROLE_KEY: la que imprime herramientas/banco/servidor.mjs.')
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
    const estado = pedido.url.endsWith('/vencido') ? 410 : pedido.url.endsWith('/caido') ? 500 : 201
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
// `Deno.serve()` escucha en el 8000, igual que en Supabase: tiene que estar libre.
const PUERTO = 8000
// Los tipos, como los revisaría Supabase al desplegar: TypeScript del proyecto no la mira.
try {
  execFileSync(DENO, ['check', 'index.ts'], { cwd: carpeta, stdio: 'pipe' })
  ok(true, 'La función pasa `deno check`.')
} catch (e) {
  ok(false, `La función no pasa \`deno check\`: ${e.stderr ?? e.message}`)
}
const funcion = spawn(DENO, ['run', '--allow-net', '--allow-env', '--allow-read', '--allow-sys', 'index.ts'], {
  cwd: carpeta,
  env: {
    ...process.env,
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
  },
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
  await base.query('grant select on public.notificaciones to service_role; grant select, update, delete on public.aparatos_de_avisos to service_role')
  await esperarFuncion()

  const { rows: [yo] } = await base.query('select id from public.usuarios where correo = $1', [CUENTA])
  if (!yo) throw new Error(`No está la cuenta ${CUENTA}: corre preparar.sh.`)
  const p256dh = aparato.getPublicKey().toString('base64url')
  const auth = AUTH.toString('base64url')
  await base.query('delete from public.aparatos_de_avisos where endpoint like $1', [`${PUSH}/%`])
  for (const ruta of ['vivo', 'vencido', 'caido']) {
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
  ok(cuenta.enviados === 1 && cuenta.quitados === 1 && cuenta.fallidos === 1,
    `Uno entregado, uno quitado y uno fallido: ${JSON.stringify(cuenta)}.`)
  ok(recibidos.length === 3, `El servicio recibió tres envíos (${recibidos.length}).`)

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
  ok(carga?.sinLeer === sin_leer, `Trae cuántos sin leer tiene (${carga?.sinLeer} de ${sin_leer}), para el número del ícono.`)

  // 3. Lo que quedó anotado.
  const { rows } = await base.query('select endpoint, ultimo_envio_en, ultimo_error from public.aparatos_de_avisos where endpoint like $1', [`${PUSH}/%`])
  const de = (ruta) => rows.find((x) => x.endpoint.endsWith(`/${ruta}`))
  ok(de('vivo')?.ultimo_envio_en && !de('vivo')?.ultimo_error, 'El que recibió queda con la hora del envío.')
  ok(!de('vencido'), 'El que el servicio dio por desaparecido (410) se quitó.')
  ok(de('caido') && /500/.test(de('caido').ultimo_error ?? '') && !de('caido').ultimo_envio_en,
    `El que falló por otra cosa se queda, con el motivo: «${de('caido')?.ultimo_error}».`)
} catch (e) {
  fallas++
  console.error(e)
  console.error(salidaDeno)
} finally {
  await base.query('delete from public.aparatos_de_avisos where endpoint like $1', [`${PUSH}/%`]).catch(() => {})
  await base.end().catch(() => {})
  funcion.kill()
  servicio.close()
}

console.log(fallas ? `✘ ${fallas} falla(s)` : '✔ la función manda los avisos al celular')
process.exit(fallas ? 1 : 0)
