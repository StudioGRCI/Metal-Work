import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// Next resuelve estas dos sin extensión; Node, no.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta === 'next/server' ? 'next/server.js' : ruta === './servicio-de-cuentas' ? new URL('servicio-de-cuentas.ts', import.meta.url).href : ruta, contexto),
})
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://cuentas.local'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'publica'
const { NextRequest } = (await import('next/server.js')).default
const { actualizarSesion, DIRECCION_PEDIDA } = await import('./sesion-proxy.ts')

const APP = 'http://app.local'
const base64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const contestar = (estado, cuerpo) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'content-type': 'application/json' } })
const publica = (llaves, kid, alg) => ({ ...llaves.publicKey.export({ format: 'jwk' }), kid, alg, use: 'sig' })
const deCurva = () => generateKeyPairSync('ec', { namedCurve: 'P-256' })

/** El servicio de cuentas: qué contesta a las llaves y a «quién es», y cuántas veces se le preguntó. */
let servicio
globalThis.fetch = async (entrada) => {
  const direccion = String(entrada.url ?? entrada)
  if (direccion.endsWith('/.well-known/jwks.json')) return servicio.llaves()
  if (direccion.endsWith('/user')) {
    servicio.preguntas++
    return servicio.quien()
  }
  throw new Error(`Pedido que nadie esperaba: ${direccion}`)
}
const SI_ES = () => contestar(200, { id: '1', aud: 'authenticated' })
const YA_NO = () => contestar(403, { code: 'session_not_found', message: 'Session not found' })

let cuantos = 0
/** Una cookie de sesión firmada con esas llaves. Cada una con su `kid`: la biblioteca guarda diez minutos las que ya leyó. */
function sesionFirmada(llaves, alg = 'ES256') {
  const kid = `llave-${++cuantos}`
  const ahora = Math.floor(Date.now() / 1000)
  const cuerpo = `${base64url({ alg, kid, typ: 'JWT' })}.${base64url({ sub: '1', session_id: 's', iat: ahora, exp: ahora + 3600 })}`
  const firma = sign(alg === 'ES256' ? 'sha256' : null, Buffer.from(cuerpo), alg === 'ES256' ? { key: llaves.privateKey, dsaEncoding: 'ieee-p1363' } : llaves.privateKey)
  const sesion = { access_token: `${cuerpo}.${firma.toString('base64url')}`, refresh_token: 'r', expires_at: ahora + 3600, expires_in: 3600, token_type: 'bearer', user: { id: '1' } }
  return { kid, cookie: `sb-cuentas-auth-token=base64-${base64url(sesion)}` }
}

/** Abre una dirección y sigue los envíos del proxy: dónde termina, o `null` si no termina. */
async function seguir(cookie, direccion = '/ordenes?estado=ABIERTAS') {
  let ruta = direccion
  for (let i = 0; i < 5; i++) {
    const respuesta = await actualizarSesion(new NextRequest(APP + ruta, { headers: cookie ? { cookie } : {} }))
    const a = respuesta.headers.get('location')
    if (!a) return ruta
    ruta = a.slice(APP.length)
  }
  return null
}

async function calladas(accion) {
  const antes = console.error
  const dicho = []
  console.error = (...partes) => dicho.push(partes.join(' '))
  try {
    return { valor: await accion(), dicho }
  } finally {
    console.error = antes
  }
}

test('con la firma buena, abre sin preguntarle al servicio quién es', async () => {
  const llaves = deCurva()
  const { kid, cookie } = sesionFirmada(llaves)
  servicio = { preguntas: 0, llaves: () => contestar(200, { keys: [publica(llaves, kid, 'ES256')] }), quien: YA_NO }
  assert.equal(await seguir(cookie), '/ordenes?estado=ABIERTAS')
  assert.equal(servicio.preguntas, 0)
})

test('una acción sí pregunta: la firma no sabe si la cuenta se cerró', async () => {
  const llaves = deCurva()
  const { kid, cookie } = sesionFirmada(llaves)
  servicio = { preguntas: 0, llaves: () => contestar(200, { keys: [publica(llaves, kid, 'ES256')] }), quien: YA_NO }
  const respuesta = await actualizarSesion(new NextRequest(`${APP}/ordenes`, { method: 'POST', headers: { cookie } }))
  assert.equal(servicio.preguntas, 1)
  assert.equal(respuesta.headers.get('location'), `${APP}/ingresar?redirigir=%2Fordenes`)
})

// La pantalla decía que no y la de ingreso que sí: iba de una a la otra sin fin, para todos a la vez.
for (const [que, llavesDelServicio, alg] of [
  ['el archivo de llaves no está', () => contestar(404, { message: 'no' })],
  ['el archivo de llaves pide permiso', () => contestar(401, { message: 'Invalid API key' })],
  ['la llave es de un tipo que la biblioteca no conoce', null, 'EdDSA'],
]) {
  test(`si ${que}, pregunta y abre, y lo deja anotado`, async () => {
    const llaves = alg ? generateKeyPairSync('ed25519') : deCurva()
    const { kid, cookie } = sesionFirmada(llaves, alg)
    servicio = { preguntas: 0, llaves: llavesDelServicio ?? (() => contestar(200, { keys: [publica(llaves, kid, alg)] })), quien: SI_ES }
    const { valor, dicho } = await calladas(() => seguir(cookie))
    assert.equal(valor, '/ordenes?estado=ABIERTAS')
    assert.equal(servicio.preguntas, 1)
    assert.match(dicho.join('\n'), /no se pudo comprobar la firma/)
  })
}

test('con una firma que no es del servicio, a ingresar', async () => {
  const { kid, cookie } = sesionFirmada(deCurva())
  servicio = { preguntas: 0, llaves: () => contestar(200, { keys: [publica(deCurva(), kid, 'ES256')] }), quien: () => contestar(403, { code: 'bad_jwt', message: 'invalid JWT' }) }
  const { valor } = await calladas(() => seguir(cookie))
  assert.equal(valor, '/ingresar?redirigir=%2Fordenes%3Festado%3DABIERTAS')
})

test('un pase dañado, a ingresar; y sin sesión tampoco se le pregunta nada a nadie', async () => {
  servicio = { preguntas: 0, llaves: () => assert.fail('no debía pedir las llaves'), quien: () => contestar(403, { code: 'bad_jwt', message: 'invalid JWT' }) }
  const danado = `sb-cuentas-auth-token=base64-${base64url({ access_token: 'x.y.z', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600 })}`
  const { valor } = await calladas(() => seguir(danado, '/ordenes'))
  assert.equal(valor, '/ingresar?redirigir=%2Fordenes')
  servicio.preguntas = 0
  assert.equal(await seguir(null, '/ordenes'), '/ingresar?redirigir=%2Fordenes')
  assert.equal(servicio.preguntas, 0)
})

test('si el servicio falla, pasa: la pantalla lo dirá con «Reintentar»', async () => {
  const { cookie } = sesionFirmada(deCurva())
  servicio = { preguntas: 0, llaves: () => contestar(503, {}), quien: () => contestar(503, {}) }
  assert.equal(await seguir(cookie), '/ordenes?estado=ABIERTAS')
  assert.equal(servicio.preguntas, 0)
})

test('la dirección pedida es la de verdad, no la que mande el navegador', async () => {
  const llaves = deCurva()
  const { kid, cookie } = sesionFirmada(llaves)
  servicio = { preguntas: 0, llaves: () => contestar(200, { keys: [publica(llaves, kid, 'ES256')] }), quien: SI_ES }
  const respuesta = await actualizarSesion(new NextRequest(`${APP}/avisos?ver=sin-leer`, { headers: { cookie, [DIRECCION_PEDIDA]: '//otro.sitio' } }))
  assert.equal(respuesta.headers.get(`x-middleware-request-${DIRECCION_PEDIDA}`), '/avisos?ver=sin-leer')
})
