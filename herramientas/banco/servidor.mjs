/**
 * Banco de pruebas: levanta en la máquina local los mismos servicios que la
 * aplicación usa de Supabase —ingreso de sesión, datos y archivos— apoyados en
 * la base Postgres local.
 *
 * Sirve para abrir el sistema completo y comprobarlo de punta a punta sin
 * depender de la nube: útil cuando la red del entorno no llega a Supabase, y
 * útil siempre para probar sin tocar los datos del cliente.
 *
 *   node herramientas/banco/servidor.mjs
 *
 * Variables: BANCO_PUERTO (5599), BANCO_BASE (mw_demo), PGHOST, PGPORT, PGUSER.
 */

import { createServer } from 'node:http'
import { createHmac, generateKeyPairSync, randomUUID, sign, timingSafeEqual, verify } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import pg from 'pg'

// PostgREST entrega los date como texto «YYYY-MM-DD». El driver de node, en
// cambio, los convierte a Date de medianoche UTC, y la aplicación —que formatea
// en hora de Lima— los corría un día hacia atrás. El banco imita a PostgREST:
// la fecha sin hora viaja como texto y no se toca. (1082 date, 1114 timestamp
// sin zona, 1182 un arreglo de date, que llega como lista de esos textos: 1009 es
// el arreglo de text.)
pg.types.setTypeParser(1082, (v) => v)
pg.types.setTypeParser(1182, pg.types.getTypeParser(1009))
// La fecha con hora, como la escribe PostgREST: texto ISO con sus microsegundos
// («2026-10-22T14:50:01.123456-05:00»). Como Date de JavaScript se quedaba en
// milisegundos, y un filtro por igualdad con el valor leído (`.eq('creado_en',
// …)`) no encontraba la fila que en Supabase sí encuentra (1184 timestamptz,
// 1114 timestamp sin zona).
pg.types.setTypeParser(1184, (v) => v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'))
pg.types.setTypeParser(1114, (v) => v.replace(' ', 'T'))

import { ErrorNoSoportado, leerEsquema } from './esquema.mjs'
import { construirEscritura, construirLectura, construirLlamada } from './rest.mjs'

const PUERTO = Number(process.env.BANCO_PUERTO ?? 5599)
const SECRETO = process.env.BANCO_SECRETO ?? 'banco-de-pruebas-local-metal-work'
const ARCHIVOS = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'

const grupo = new pg.Pool({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
  max: 10,
})

// ------------------------------------------------------------- credenciales

const base64url = (dato) => Buffer.from(dato).toString('base64url')

function firmar(carga) {
  const cabecera = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const cuerpo = base64url(JSON.stringify(carga))
  const firma = createHmac('sha256', SECRETO).update(`${cabecera}.${cuerpo}`).digest('base64url')
  return `${cabecera}.${cuerpo}.${firma}`
}

/**
 * El pase de las personas va firmado como en producción: ES256, con la llave
 * pública en `/.well-known/jwks.json`. Con ella la aplicación comprueba la
 * firma por su cuenta (`haySesion`, en `sesion-proxy.ts`); con el secreto
 * compartido, la biblioteca vuelve a preguntar quién es en cada pedido y el
 * banco mediría algo que producción no hace. La llave nace con el banco: no se
 * guarda en ningún lado, y tras reiniciarlo hay que volver a ingresar.
 */
const LLAVE = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const LLAVE_PUBLICA = { ...LLAVE.publicKey.export({ format: 'jwk' }), kid: randomUUID(), alg: 'ES256', use: 'sig', key_ops: ['verify'] }

function firmarPase(carga) {
  const cabecera = base64url(JSON.stringify({ alg: 'ES256', kid: LLAVE_PUBLICA.kid, typ: 'JWT' }))
  const cuerpo = base64url(JSON.stringify(carga))
  const firma = sign('sha256', Buffer.from(`${cabecera}.${cuerpo}`), { key: LLAVE.privateKey, dsaEncoding: 'ieee-p1363' })
  return `${cabecera}.${cuerpo}.${firma.toString('base64url')}`
}

function firmaValida([cabecera, cuerpo, firma]) {
  const { alg } = JSON.parse(Buffer.from(cabecera, 'base64url').toString())
  const dato = `${cabecera}.${cuerpo}`
  if (alg === 'ES256') {
    return verify('sha256', Buffer.from(dato), { key: LLAVE.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(firma, 'base64url'))
  }
  const a = Buffer.from(firma)
  const b = Buffer.from(createHmac('sha256', SECRETO).update(dato).digest('base64url'))
  return a.length === b.length && timingSafeEqual(a, b)
}

function verificar(credencial) {
  const partes = credencial.split('.')
  if (partes.length !== 3) return null
  try {
    if (!firmaValida(partes)) return null
    const carga = JSON.parse(Buffer.from(partes[1], 'base64url').toString())
    if (carga.exp && carga.exp * 1000 < Date.now()) return null
    return carga
  } catch {
    return null
  }
}

const CLAVE_ANONIMA = firmar({ iss: 'banco', role: 'anon', exp: 4102444800 })
const CLAVE_SERVICIO = firmar({ iss: 'banco', role: 'service_role', exp: 4102444800 })

const refrescos = new Map()

// ------------------------------------------------------------------ ayudas

function responder(res, estado, cuerpo, cabeceras = {}) {
  const texto = cuerpo === null || cuerpo === undefined ? '' : JSON.stringify(cuerpo)
  res.writeHead(estado, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-expose-headers': 'content-range, content-length',
    ...cabeceras,
  })
  res.end(texto)
}

function errorSql(res, fallo) {
  // Los errores de Postgres se devuelven con la misma forma que usa Supabase,
  // porque la aplicación distingue por `code` (por ejemplo 23505 duplicado).
  const estado = fallo.code === '42501' || fallo.code === 'insufficient_privilege' ? 403 : 400
  responder(res, estado, {
    code: fallo.code ?? 'PGRST000',
    message: fallo.message,
    details: fallo.detail ?? null,
    hint: fallo.hint ?? null,
  })
}

async function leerCuerpo(req) {
  const trozos = []
  for await (const trozo of req) trozos.push(trozo)
  return Buffer.concat(trozos)
}

/**
 * Ejecuta dentro de una transacción con el rol y los claims de la sesión.
 *
 * La respuesta sale después del commit, como en PostgREST: los triggers
 * diferidos corren al cerrar la transacción, y si se contestaba antes, la
 * lectura que la aplicación hace enseguida (la aprobación de una compra) podía
 * no verlos, y un error al cerrar llegaba como éxito.
 */
async function conSesion(sesion, res, tarea) {
  const pendiente = []
  const { writeHead, end } = res
  res.writeHead = (...args) => { pendiente.push(['writeHead', args]); return res }
  res.end = (...args) => { pendiente.push(['end', args]); return res }
  const soltar = () => { res.writeHead = writeHead; res.end = end }
  const cliente = await grupo.connect()
  try {
    await cliente.query('begin')
    await tomarSesion(cliente, sesion)
    const resultado = await tarea(cliente)
    await cliente.query('commit')
    soltar()
    for (const [metodo, args] of pendiente) res[metodo](...args)
    return resultado
  } catch (fallo) {
    soltar()
    await cliente.query('rollback').catch(() => {})
    throw fallo
  } finally {
    soltar()
    cliente.release()
  }
}

/** El rol y los claims de la sesión, dentro de la transacción ya abierta. */
async function tomarSesion(cliente, sesion) {
  const rol = sesion.rol === 'authenticated' ? 'authenticated' : sesion.rol === 'service_role' ? 'service_role' : 'anon'
  await cliente.query(`set local role ${rol}`)
  if (sesion.sub) {
    const claims = JSON.stringify({ sub: sesion.sub, role: rol, email: sesion.email ?? '' })
    await cliente.query('select set_config($1, $2, true)', ['request.jwt.claims', claims])
    await cliente.query('select set_config($1, $2, true)', ['request.jwt.claim.sub', sesion.sub])
    await cliente.query('select set_config($1, $2, true)', ['request.jwt.claim.role', rol])
    await cliente.query('select set_config($1, $2, true)', ['request.jwt.claim.email', sesion.email ?? ''])
  }
}

/**
 * Una consulta con el rol de la sesión, sin tocar la respuesta. Los archivos la
 * usan para preguntarle a las políticas de `storage.objects` lo mismo que les
 * pregunta Supabase Storage antes de subir, firmar, entregar o quitar.
 */
async function comoSesion(sesion, consulta, valores) {
  const cliente = await grupo.connect()
  try {
    await cliente.query('begin')
    await tomarSesion(cliente, sesion)
    const { rows } = await cliente.query(consulta, valores)
    await cliente.query('commit')
    return rows
  } catch (fallo) {
    await cliente.query('rollback').catch(() => {})
    throw fallo
  } finally {
    cliente.release()
  }
}

function sesionDe(req) {
  const cabecera = req.headers.authorization ?? ''
  const credencial = cabecera.startsWith('Bearer ') ? cabecera.slice(7) : null
  const carga = credencial ? verificar(credencial) : null
  if (!carga) return { rol: 'anon' }
  return { rol: carga.role ?? 'anon', sub: carga.sub ?? null, email: carga.email ?? null, id: carga.session_id ?? null }
}

// ------------------------------------------------------------------ sesión

function usuarioDeFila(fila) {
  return {
    id: fila.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: fila.email,
    email_confirmed_at: fila.created_at,
    phone: '',
    confirmed_at: fila.created_at,
    last_sign_in_at: new Date().toISOString(),
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: fila.raw_user_meta_data ?? {},
    identities: [],
    created_at: fila.created_at,
    updated_at: fila.created_at,
  }
}

/**
 * La sesión queda en `auth.sessions`, como en Supabase: borrarla (cambiarle la
 * clave a alguien) deja sin valor el pase de ese aparato y su renovación.
 */
async function sesionParaUsuario(usuario, sesion) {
  if (!sesion) {
    const { rows } = await grupo.query('insert into auth.sessions (user_id) values ($1) returning id', [usuario.id])
    sesion = rows[0].id
  }
  const ahora = Math.floor(Date.now() / 1000)
  const acceso = firmarPase({
    aud: 'authenticated',
    exp: ahora + 3600,
    iat: ahora,
    iss: 'banco',
    sub: usuario.id,
    email: usuario.email,
    role: 'authenticated',
    session_id: sesion,
  })
  const refresco = randomUUID().replace(/-/g, '')
  refrescos.set(refresco, { cuenta: usuario.id, sesion })
  return {
    access_token: acceso,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: ahora + 3600,
    refresh_token: refresco,
    user: usuario,
  }
}

const sigueAbierta = async (sesion) => (await grupo.query('select 1 from auth.sessions where id = $1', [sesion])).rows.length > 0
/**
 * Las fallas del servicio de cuentas que pide un recorrido con `PUT
 * /falla-de-cuentas`: una lista de `{ ruta: '/user', '/token' o '/logout',
 * estado: 429, saltar: 1, veces: 1, tarda: 5000 }`. `estado: 0` corta la
 * conexión sin contestar, `saltar` deja pasar los primeros pedidos, `veces` dice
 * cuántos fallan después (todos, si no viene) y `tarda`, los milisegundos antes
 * de contestar. Con `pagina: true` contesta HTML, como un intermediario. La lista
 * vacía las quita. `GET` la devuelve con cuántos pedidos vio cada una (`vistos`):
 * con `veces: 0` no falla ninguno y solo los cuenta. Solo existe en el banco: el
 * servicio de verdad tropieza cuando quiere.
 */
let fallasDeCuentas = []

/**
 * Lo que tarda de más cada consulta, en milisegundos: `PUT /demora` con el
 * número y, si solo es a algunas, un trozo de su dirección (`2000 /clientes`).
 * Una base sin carga contesta antes de poder ver qué dice la pantalla mientras
 * espera.
 */
let demora = { ms: 0, solo: '' }

/** Si a este pedido le tocaba fallar, lo contesta con la falla y devuelve cierto. */
async function fallarComoSePidio(res, ruta) {
  const falla = fallasDeCuentas.find((f) => f.ruta === ruta)
  if (!falla) return false
  falla.vistos = (falla.vistos ?? 0) + 1
  const turno = falla.vistos - (falla.saltar ?? 0)
  if (turno < 1 || turno > (falla.veces ?? Infinity)) return false
  if (falla.tarda) await new Promise((listo) => setTimeout(listo, falla.tarda))
  if (!falla.estado) res.destroy()
  else if (falla.pagina) res.writeHead(falla.estado, { 'content-type': 'text/html' }).end('<h1>Error</h1>')
  else responder(res, falla.estado, { code: 'falla_pedida', message: 'Falla pedida por el recorrido' })
  return true
}

async function manejarSesion(req, res, url) {
  const ruta = url.pathname.replace('/auth/v1', '')
  if (await fallarComoSePidio(res, ruta)) return

  if (ruta === '/token' && req.method === 'POST') {
    const tipo = url.searchParams.get('grant_type')
    const cuerpo = JSON.parse((await leerCuerpo(req)).toString() || '{}')

    if (tipo === 'password') {
      const { rows } = await grupo.query(
        `select id, email, raw_user_meta_data, created_at
           from auth.users
          where lower(email) = lower($1)
            and encrypted_password = crypt($2, encrypted_password)`,
        [cuerpo.email ?? '', cuerpo.password ?? ''],
      )
      if (rows.length === 0) {
        return responder(res, 400, {
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
          message: 'Invalid login credentials',
          code: 'invalid_credentials',
        })
      }
      return responder(res, 200, await sesionParaUsuario(usuarioDeFila(rows[0])))
    }

    if (tipo === 'refresh_token') {
      const { cuenta, sesion } = refrescos.get(cuerpo.refresh_token) ?? {}
      if (!cuenta || !(await sigueAbierta(sesion))) {
        return responder(res, 400, { error: 'invalid_grant', message: 'Invalid Refresh Token' })
      }
      refrescos.delete(cuerpo.refresh_token)
      const { rows } = await grupo.query(
        'select id, email, raw_user_meta_data, created_at from auth.users where id = $1',
        [cuenta],
      )
      return responder(res, 200, await sesionParaUsuario(usuarioDeFila(rows[0]), sesion))
    }

    return responder(res, 400, { error: 'unsupported_grant_type', message: `Tipo no soportado: ${tipo}` })
  }

  if (ruta === '/user' && req.method === 'GET') {
    const sesion = sesionDe(req)
    if (!sesion.sub) return responder(res, 401, { message: 'invalid claim: missing sub claim' })
    if (sesion.id && !(await sigueAbierta(sesion.id))) {
      return responder(res, 403, { code: 403, error_code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' })
    }
    const { rows } = await grupo.query(
      'select id, email, raw_user_meta_data, created_at from auth.users where id = $1',
      [sesion.sub],
    )
    if (rows.length === 0) return responder(res, 401, { message: 'User from sub claim in JWT does not exist' })
    return responder(res, 200, usuarioDeFila(rows[0]))
  }

  if (ruta === '/logout' && req.method === 'POST') {
    await grupo.query('delete from auth.sessions where id = $1', [sesionDe(req).id])
    return responder(res, 204, null)
  }

  if (ruta === '/settings') {
    return responder(res, 200, { external: {}, disable_signup: true, mailer_autoconfirm: true })
  }

  if (ruta === '/.well-known/jwks.json') {
    return responder(res, 200, { keys: [LLAVE_PUBLICA] })
  }

  return responder(res, 404, { message: `Ruta de sesión no soportada: ${ruta}` })
}

// ------------------------------------------------------------------- datos

let esquemaCache = null
const funcionesCache = new Map()

async function esquema() {
  if (!esquemaCache) esquemaCache = await leerEsquema(grupo)
  return esquemaCache
}

async function formaDeFuncion(nombre) {
  if (funcionesCache.has(nombre)) return funcionesCache.get(nombre)
  const { rows } = await grupo.query(
    // Con varias versiones de la función (una vieja que ya no se usa y la nueva
    // con un parámetro más), un parámetro es JSON si lo es en alguna: Postgres
    // elige la versión por los nombres que se le pasan, como PostgREST.
    // `escalar`: devuelve valores sueltos (`returns setof text`), sin columnas con
    // nombre. PostgREST los entrega como `["a", "b"]`; una `returns table (codigo
    // text)` también tiene tipo text en pg_proc, pero sale como `[{"codigo": "a"}]`.
    `select p.proretset, t.typtype, t.typname,
            t.typtype not in ('c', 'p') and not coalesce('t' = any(p.proargmodes) or 'o' = any(p.proargmodes), false) as escalar,
            coalesce((select array_agg(distinct a.nombre)
                        from pg_proc q, unnest(q.proargnames, q.proargtypes::oid[]) as a(nombre, tipo)
                       where q.pronamespace = p.pronamespace and q.proname = p.proname
                         and a.tipo in ('json'::regtype, 'jsonb'::regtype)), '{}') as json
       from pg_proc p join pg_type t on t.oid = p.prorettype
      where p.pronamespace = 'public'::regnamespace and p.proname = $1
      limit 1`,
    [nombre],
  )
  const forma = rows[0] ?? null
  funcionesCache.set(nombre, forma)
  return forma
}

/** Vuelve a leer las filas escritas para poder devolverlas con incrustaciones. */
async function releerEscritura(cliente, esq, relacion, filas, busqueda) {
  const seleccion = busqueda.get('select')
  if (!seleccion || seleccion === '*' || filas.length === 0) return filas
  const primaria = esq.relaciones.get(relacion)?.primaria ?? []
  if (primaria.length !== 1) return filas
  // Una escritura que pidió solo columnas sueltas, sin la llave (`select('usuario_id')`
  // en una tabla cuya llave es `id`), ya las trae: no hay incrustaciones que releer.
  if (!(primaria[0] in filas[0])) return filas

  const claves = filas.map((f) => f[primaria[0]])
  const busquedaRelectura = new URLSearchParams()
  busquedaRelectura.set('select', seleccion)
  busquedaRelectura.set(primaria[0], `in.(${claves.map((c) => `"${c}"`).join(',')})`)
  const consulta = construirLectura(esq, relacion, busquedaRelectura, { sinTope: true })
  const { rows } = await cliente.query(consulta.texto, consulta.valores)
  return rows
}

async function manejarDatos(req, res, url) {
  const esq = await esquema()
  const sesion = sesionDe(req)
  const partes = url.pathname.replace('/rest/v1/', '').split('/')
  const prefiere = req.headers.prefer ?? ''

  // Llamada a función
  if (partes[0] === 'rpc') {
    const nombre = partes[1]
    const argumentos = req.method === 'POST' ? JSON.parse((await leerCuerpo(req)).toString() || '{}') : {}
    const forma = await formaDeFuncion(nombre)
    if (!forma) return responder(res, 404, { code: 'PGRST202', message: `No existe la función «${nombre}»` })
    const consulta = construirLlamada(nombre, argumentos, new Set(forma.json), url.searchParams)

    // `.single()` pide un objeto aunque la función devuelva filas, y PostgREST lo
    // entrega: sin esto el banco mandaba la lista, el tablero leía `data.abiertas`
    // de un arreglo y todos los indicadores salían en cero.
    const objeto = (req.headers.accept ?? '').includes('vnd.pgrst.object')

    return conSesion(sesion, res, async (cliente) => {
      const { rows: filas, fields } = await cliente.query(consulta.texto, consulta.valores)
      const rows = forma.proretset && forma.escalar ? filas.map((f) => f[fields[0].name]) : filas
      if (forma.proretset && objeto) {
        if (rows.length !== 1) {
          return responder(res, 406, { message: `Se esperaba una fila y llegaron ${rows.length}` })
        }
        return responder(res, 200, rows[0])
      }
      if (forma.proretset) return responder(res, 200, rows)
      if (forma.typtype === 'c') return responder(res, 200, rows[0] ?? null)
      const columna = fields[0]?.name
      return responder(res, 200, rows[0] ? rows[0][columna] : null)
    })
  }

  const relacion = partes[0]

  if (req.method === 'GET' || req.method === 'HEAD') {
    let limite = null
    let desplazamiento = null
    const rango = req.headers.range
    if (rango) {
      const [desde, hasta] = rango.replace('bytes=', '').split('-').map(Number)
      desplazamiento = desde
      if (!Number.isNaN(hasta)) limite = hasta - desde + 1
    }

    const consulta = construirLectura(esq, relacion, url.searchParams, { limite, desplazamiento })
    const quiereConteo = prefiere.includes('count=exact')
    const soloCabecera = req.method === 'HEAD' || prefiere.includes('head=true')
    const objeto = (req.headers.accept ?? '').includes('vnd.pgrst.object')

    return conSesion(sesion, res, async (cliente) => {
      const filas = soloCabecera ? [] : (await cliente.query(consulta.texto, consulta.valores)).rows
      let total = null
      if (quiereConteo) {
        const conteo = await cliente.query(consulta.conteo.texto, consulta.conteo.valores)
        total = conteo.rows[0].total
      }

      const cabeceras = {}
      if (total !== null) {
        const desde = desplazamiento ?? 0
        const hasta = filas.length ? desde + filas.length - 1 : desde
        cabeceras['content-range'] = soloCabecera ? `*/${total}` : `${desde}-${hasta}/${total}`
      }

      if (objeto) {
        if (filas.length !== 1) {
          return responder(res, 406, {
            code: 'PGRST116',
            message: `JSON object requested, multiple (or no) rows returned`,
            details: `Results contain ${filas.length} rows`,
            hint: null,
          }, cabeceras)
        }
        return responder(res, 200, filas[0], cabeceras)
      }

      return responder(res, 200, soloCabecera ? null : filas, cabeceras)
    })
  }

  if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'DELETE') {
    const crudo = (await leerCuerpo(req)).toString()
    const cuerpo = crudo ? JSON.parse(crudo) : {}
    const escritura = construirEscritura(esq, relacion, req.method, cuerpo, url.searchParams, prefiere)
    const devuelve = prefiere.includes('return=representation')
    const objeto = (req.headers.accept ?? '').includes('vnd.pgrst.object')

    return conSesion(sesion, res, async (cliente) => {
      const { rows } = await cliente.query(escritura.texto, escritura.valores)
      if (!devuelve) return responder(res, req.method === 'DELETE' ? 204 : 201, null)

      const filas =
        req.method === 'DELETE'
          ? rows
          : await releerEscritura(cliente, esq, relacion, rows, url.searchParams)

      if (objeto) {
        if (filas.length !== 1) {
          return responder(res, 406, {
            code: 'PGRST116',
            message: 'JSON object requested, multiple (or no) rows returned',
            details: `Results contain ${filas.length} rows`,
            hint: null,
          })
        }
        return responder(res, req.method === 'POST' ? 201 : 200, filas[0])
      }
      return responder(res, req.method === 'POST' ? 201 : 200, filas)
    })
  }

  return responder(res, 405, { message: `Método no soportado: ${req.method}` })
}

// ---------------------------------------------------------------- archivos

// Lo que Supabase Storage contesta cuando una política tapa el archivo o no
// existe: no distingue uno de otro, para no decir qué hay detrás.
const NO_ENCONTRADO = { statusCode: '404', error: 'not_found', message: 'Object not found' }

/** Los archivos de esa cubeta que la sesión ve, de entre los nombres pedidos. */
async function visibles(sesion, cubeta, nombres) {
  try {
    const filas = await comoSesion(
      sesion,
      'select name from storage.objects where bucket_id = $1 and name = any($2::text[])',
      [cubeta, nombres],
    )
    return new Set(filas.map((f) => f.name))
  } catch (fallo) {
    // Sin sesión (anon) la tabla ni se lee: para Supabase es «no existe».
    if (fallo.code === '42501') return new Set()
    throw fallo
  }
}

function partir(camino) {
  const [cubeta, ...resto] = decodeURIComponent(camino).split('/')
  return { cubeta, nombre: resto.join('/') }
}

async function manejarArchivos(req, res, url) {
  const ruta = url.pathname.replace('/storage/v1', '')
  const sesion = sesionDe(req)

  // Lista: POST /object/list/<cubeta> con { prefix, limit, offset }. Como
  // Supabase, lo que hay justo debajo de la carpeta y la sesión puede leer: el
  // archivo con su nombre sin la carpeta, la subcarpeta sin id. Completar un
  // borrador de Contabilidad lo usa para saber si el PDF del primer intento ya
  // quedó. Va antes de la subida, que tomaba la lista por un archivo nuevo en
  // la cubeta «list» y la contestaba con un error.
  if (req.method === 'POST' && ruta.startsWith('/object/list/')) {
    const cubeta = decodeURIComponent(ruta.replace('/object/list/', ''))
    const cuerpo = JSON.parse((await leerCuerpo(req)).toString() || '{}')
    const carpeta = String(cuerpo.prefix ?? '').replace(/\/+$/, '')
    const desde = carpeta ? `${carpeta}/` : ''
    let filas
    try {
      filas = await comoSesion(
        sesion,
        `select id, name, metadata, created_at from storage.objects
          where bucket_id = $1 and left(name, length($2)) = $2 order by name`,
        [cubeta, desde],
      )
    } catch (fallo) {
      if (fallo.code !== '42501') return responder(res, 400, { statusCode: '400', error: 'Error', message: fallo.message })
      filas = []
    }
    const debajo = new Map()
    for (const fila of filas) {
      const [nombre, ...mas] = fila.name.slice(desde.length).split('/')
      if (mas.length) {
        if (!debajo.has(nombre)) debajo.set(nombre, { name: nombre, id: null, updated_at: null, created_at: null, last_accessed_at: null, metadata: null })
      } else {
        const cuando = fila.created_at
        debajo.set(nombre, { name: nombre, id: fila.id, updated_at: cuando, created_at: cuando, last_accessed_at: cuando, metadata: fila.metadata })
      }
    }
    const desdeFila = Number(cuerpo.offset ?? 0)
    return responder(res, 200, [...debajo.values()].slice(desdeFila, desdeFila + Number(cuerpo.limit ?? 100)))
  }

  // Subida: POST /object/<cubeta>/<camino>. Como Supabase, la fila de
  // `storage.objects` entra con el rol de la sesión, así que la política de
  // subida de esa cubeta decide; si la rechaza, el archivo no se escribe.
  if (req.method === 'POST' && ruta.startsWith('/object/') && !ruta.startsWith('/object/sign/')) {
    const camino = ruta.replace('/object/', '')
    let contenido = await leerCuerpo(req)
    let tipo = req.headers['content-type'] ?? 'application/octet-stream'
    // El navegador sube un File como formulario multipart (storage-js lo
    // envuelve así). Supabase guarda solo la parte del archivo con su tipo;
    // sin esto el banco guardaba el sobre del formulario y la foto no pasaba
    // la revisión de bytes de la acción.
    if (tipo.startsWith('multipart/form-data')) {
      const formulario = await new Response(contenido, { headers: { 'content-type': tipo } }).formData()
      const archivo = [...formulario.values()].find((v) => typeof v === 'object' && v !== null && 'arrayBuffer' in v)
      if (archivo) {
        contenido = Buffer.from(await archivo.arrayBuffer())
        tipo = archivo.type || 'application/octet-stream'
      }
    }

    // Dueño, tipo y tamaño como los anota Supabase: las funciones que enlazan
    // una foto (la salida del kardex) los comprueban antes de aceptarla.
    const { cubeta, nombre } = partir(camino)
    const reemplaza = req.headers['x-upsert'] === 'true'
    const { rows: previas } = await grupo.query(
      'select 1 from storage.objects where bucket_id = $1 and name = $2',
      [cubeta, nombre],
    )
    try {
      if (previas.length && !reemplaza) {
        return responder(res, 400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' })
      }
      if (previas.length) {
        const cambiadas = await comoSesion(
          sesion,
          `update storage.objects
              set owner = $3, owner_id = $4, metadata = jsonb_build_object('mimetype', $5::text, 'size', $6::bigint)
            where bucket_id = $1 and name = $2
           returning 1`,
          [cubeta, nombre, sesion.sub, sesion.sub, tipo, contenido.length],
        )
        if (!cambiadas.length) throw Object.assign(new Error('new row violates row-level security policy'), { code: '42501' })
      } else {
        await comoSesion(
          sesion,
          `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
           values ($1, $2, $3, $4, jsonb_build_object('mimetype', $5::text, 'size', $6::bigint))`,
          [cubeta, nombre, sesion.sub, sesion.sub, tipo, contenido.length],
        )
      }
    } catch (fallo) {
      const negado = fallo.code === '42501'
      return responder(res, negado ? 403 : 400, {
        statusCode: negado ? '403' : '400',
        error: negado ? 'Unauthorized' : 'Error',
        message: fallo.message,
      })
    }
    const destino = join(ARCHIVOS, camino)
    await mkdir(dirname(destino), { recursive: true })
    await writeFile(destino, contenido)

    return responder(res, 200, { Key: camino, Id: randomUUID() })
  }

  // Enlaces firmados por lote: POST /object/sign/<cubeta> con { paths }.
  // Supabase Storage devuelve una fila por cada ruta; la lista de cotizaciones
  // usa este endpoint para no pedir un enlace por documento. Solo firma lo que
  // la sesión puede leer; lo demás vuelve con su error y sin enlace.
  if (req.method === 'POST' && ruta.startsWith('/object/sign/')) {
    const camino = ruta.replace('/object/sign/', '')
    if (!camino.includes('/')) {
      const cuerpo = JSON.parse((await leerCuerpo(req)).toString() || '{}')
      if (!Array.isArray(cuerpo.paths)) {
        return responder(res, 400, { message: 'La solicitud de enlaces necesita una lista de rutas.' })
      }
      const cubeta = decodeURIComponent(camino)
      const ve = await visibles(sesion, cubeta, cuerpo.paths)
      const data = cuerpo.paths.map((archivo) => {
        if (!ve.has(archivo)) {
          return { error: 'Either the object does not exist or you do not have access to it', path: archivo, signedURL: null }
        }
        const ficha = firmar({ camino: `${cubeta}/${archivo}`, exp: Math.floor(Date.now() / 1000) + 3600 })
        return {
          error: null,
          path: archivo,
          signedURL: `/object/sign/${cubeta}/${archivo}?token=${ficha}`,
        }
      })
      return responder(res, 200, data)
    }

  // Enlace firmado individual: POST /object/sign/<cubeta>/<camino>. Como
  // Supabase, sin `/storage/v1`: storage-js le antepone su propia dirección,
  // y con el prefijo el enlace salía doble y daba 404.
    const { cubeta, nombre } = partir(camino)
    if (!(await visibles(sesion, cubeta, [nombre])).has(nombre)) return responder(res, 400, NO_ENCONTRADO)
    const ficha = firmar({ camino: `${cubeta}/${nombre}`, exp: Math.floor(Date.now() / 1000) + 3600 })
    return responder(res, 200, { signedURL: `/object/sign/${camino}?token=${ficha}` })
  }

  // Descarga. Con enlace firmado vale la ficha, que ya pasó la política al
  // firmarse; por la cubeta pública, que la cubeta lo sea; y la descarga con
  // sesión (`download`), la política de lectura de esa cubeta.
  if (req.method === 'GET' && ruta.startsWith('/object/')) {
    const [, modo, camino] = ruta.match(/^\/object\/(sign\/|authenticated\/|public\/)?(.*)$/)
    const { cubeta, nombre } = partir(camino)
    let entrega
    if (modo === 'sign/') {
      entrega = verificar(url.searchParams.get('token') ?? '')?.camino === `${cubeta}/${nombre}`
    } else if (modo === 'public/') {
      const { rows } = await grupo.query('select public from storage.buckets where id = $1', [cubeta])
      entrega = rows[0]?.public === true
    } else {
      entrega = (await visibles(sesion, cubeta, [nombre])).has(nombre)
    }
    if (!entrega) return responder(res, 400, NO_ENCONTRADO)
    // El tipo que se anotó al subir, como lo guarda Supabase: con
    // octet-stream el navegador bajaba la foto o el PDF en vez de abrirlo.
    // Va fuera del `try`: un fallo de la base no es «el archivo no existe».
    const { rows: anotado } = await grupo.query(
      "select metadata->>'mimetype' as tipo from storage.objects where bucket_id = $1 and name = $2",
      [cubeta, nombre],
    )
    try {
      const contenido = await readFile(join(ARCHIVOS, camino))
      // Con `download` (createSignedUrl(…, { download })), como Supabase: se
      // baja con ese nombre, o con el del archivo si viene vacío.
      const bajar = url.searchParams.get('download')
      const comoNombre = bajar === null ? null : encodeURIComponent(bajar || nombre.split('/').pop())
      res.writeHead(200, {
        'content-type': anotado[0]?.tipo || 'application/octet-stream',
        'access-control-allow-origin': '*',
        ...(comoNombre ? { 'content-disposition': `attachment; filename=${comoNombre}; filename*=UTF-8''${comoNombre};` } : {}),
      })
      return res.end(contenido)
    } catch {
      return responder(res, 400, NO_ENCONTRADO)
    }
  }

  // Borrado: DELETE /object/<cubeta> con {prefixes: [...]}. Con el rol de la
  // sesión: quita solo lo que su política de borrado le deja, y si un
  // disparador lo impide (la foto que un reporte nombra), lo dice.
  if (req.method === 'DELETE' && ruta.startsWith('/object/')) {
    const cubeta = decodeURIComponent(ruta.replace('/object/', ''))
    const cuerpo = JSON.parse((await leerCuerpo(req)).toString() || '{}')
    let quitados
    try {
      quitados = await comoSesion(
        sesion,
        'delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning bucket_id, name',
        [cubeta, cuerpo.prefixes ?? []],
      )
    } catch (fallo) {
      return responder(res, 400, { statusCode: '400', error: 'Error', message: fallo.message })
    }
    for (const { name } of quitados) await unlink(join(ARCHIVOS, cubeta, name)).catch(() => {})
    return responder(res, 200, quitados)
  }

  return responder(res, 404, { message: `Ruta de archivos no soportada: ${ruta}` })
}

// ------------------------------------------------------------------ arranque

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PUERTO}`)

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, HEAD, OPTIONS',
      'access-control-allow-headers':
        // x-retry-count lo manda postgrest-js al reintentar un GET que no llegó
        // (y Supabase lo acepta: @supabase/supabase-js/src/cors.ts); sin él, el
        // reintento muere en el preflight y el banco miente sobre la nube.
        'authorization, apikey, content-type, prefer, range, x-client-info, accept, accept-profile, content-profile, x-supabase-api-version, x-upsert, cache-control, x-retry-count, traceparent, tracestate, baggage',
      'access-control-max-age': '3600',
    })
    return res.end()
  }

  try {
    if (url.pathname.startsWith('/auth/v1')) return await manejarSesion(req, res, url)
    if (url.pathname.startsWith('/rest/v1')) {
      if (demora.ms && url.pathname.includes(demora.solo)) await new Promise((listo) => setTimeout(listo, demora.ms))
      return await manejarDatos(req, res, url)
    }
    if (url.pathname.startsWith('/storage/v1')) return await manejarArchivos(req, res, url)
    if (url.pathname === '/salud') return responder(res, 200, { estado: 'bien' })
    if (url.pathname === '/falla-de-cuentas' && req.method === 'PUT') {
      fallasDeCuentas = JSON.parse((await leerCuerpo(req)).toString() || '[]')
      return responder(res, 204, null)
    }
    if (url.pathname === '/falla-de-cuentas') return responder(res, 200, fallasDeCuentas)
    if (url.pathname === '/demora' && req.method === 'PUT') {
      const [ms, solo = ''] = (await leerCuerpo(req)).toString().split(' ')
      demora = { ms: Number(ms) || 0, solo }
      return responder(res, 204, null)
    }
    return responder(res, 404, { message: `Ruta desconocida: ${url.pathname}` })
  } catch (fallo) {
    if (fallo instanceof ErrorNoSoportado) {
      console.error(`✗ ${req.method} ${req.url}\n  ${fallo.message}`)
      return responder(res, 501, { code: 'BANCO001', message: fallo.message, details: null, hint: null })
    }
    if (fallo.code) {
      console.error(`✗ ${req.method} ${req.url}\n  [${fallo.code}] ${fallo.message}`)
      return errorSql(res, fallo)
    }
    console.error(`✗ ${req.method} ${req.url}\n  ${fallo.stack}`)
    return responder(res, 500, { message: fallo.message })
  }
})

servidor.listen(PUERTO, '127.0.0.1', () => {
  console.log(`banco de pruebas en http://127.0.0.1:${PUERTO}`)
  console.log(`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:${PUERTO}`)
  console.log(`NEXT_PUBLIC_SUPABASE_ANON_KEY=${CLAVE_ANONIMA}`)
  console.log(`SUPABASE_SERVICE_ROLE_KEY=${CLAVE_SERVICIO}`)
})
