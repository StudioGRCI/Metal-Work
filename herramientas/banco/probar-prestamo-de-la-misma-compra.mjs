/**
 * Clic real sobre los cabos sueltos del préstamo entre códigos (migración
 * 20270126104000), con la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. A y B piden 5 cada uno, van en la misma línea de una OC de 10 y llegan
 *      5, que son de A. Almacén saca 5 con el RQ de B: sale con préstamo de A,
 *      que no pierde nada más, y el RQ de B queda servido.
 *   2. Lo que otro RQ tiene separado del stock se presta: su tarjeta dice lo
 *      prestado, y su recorrido, que falta el RQ de reposición. En Atención,
 *      Almacén no lo saca ni lo marca listo.
 *
 * Siembra por SQL un material, un proveedor y su compra propios de la corrida.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const cuenta = (c) => `${c}.local@metalwork.test`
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

/** Corre `sql` con la sesión del puesto, con su rol y no como dueño de las tablas. */
async function como(puesto, sql, valores = []) {
  await base.query('begin')
  try {
    const [u] = await consulta('select id::text from public.usuarios where correo = $1', [cuenta(puesto)])
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [u.id],
    )
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

// ============================================ 0. Lo que se siembra
const sufijo = Date.now().toString(36).slice(-4).toUpperCase()
const [A, B, C, D] = ['A', 'B', 'C', 'D'].map((x) => `MISMA-${x}${sufijo}`)
const [material] = await consulta(`
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  select $1, $2,
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND')
  returning id::text, descripcion`, [`PRB-MC-${sufijo}`, `Disco de la misma compra ${sufijo}`])
const [proveedor] = await consulta(`
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select n::text, 'PROVEEDOR DE PRUEBA ' || $1, 'Av. Argentina 104, Lima', '999 104 104'
    from generate_series(20600010400, 20600019999) n
   where public.ruc_es_valido(n::text) and not exists (select 1 from public.proveedores p where p.numero_documento = n::text) limit 1
  returning id::text`, [sufijo])
const [{ id: mtz }] = await consulta(`select id::text from public.areas where codigo = 'MTZ'`)
const rq = { [A]: crypto.randomUUID(), [B]: crypto.randomUUID() }
for (const c of [A, B]) {
  await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Discos para la prueba de la misma compra', null, $4::jsonb)`,
    [rq[c], mtz, c, JSON.stringify([{ material_id: material.id, cantidad: 5 }])])
  await como('almacen', `select public.rq_revisar_stock($1, '[{"item": 1, "en_stock": 0}]', null)`, [rq[c]])
}
const oc = crypto.randomUUID()
const insumos = (await consulta(`select id::text from public.requerimiento_lineas where requerimiento_id = any($1::uuid[])`, [Object.values(rq)])).map((l) => l.id)
await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, $4, null, 'CONTADO', 0, 'PEN', true)`,
  [oc, JSON.stringify([{ material_id: material.id, cantidad: 10, precio: 4, insumos }]), proveedor.id, `COT-${sufijo}`])
if ((await consulta('select aprobacion from public.ordenes_compra_materiales where id = $1', [oc]))[0].aprobacion === 'POR_APROBAR') {
  await como('gerencia', 'select public.aprobar_compra($1)', [oc])
}
await como('logistica', 'select public.programar_recojo($1, 25, null)', [oc])
await como('conductor', 'select public.marcar_compra_recogida($1)', [oc])
await como('conductor', 'select public.marcar_compra_dejada_almacen($1)', [oc])
const llegan = async (n) => como('almacen', `
  select public.validar_ingresos_compra($1, (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i.id, 'movimiento_id', gen_random_uuid(),
           'cantidad', $2::numeric, 'observacion', case when $2::numeric < i.cantidad then 'Llegaron ' || $2 end)))
    from public.ingresos_por_validar() i where i.orden_compra_id = $1), $3)`, [oc, n, `T001-${sufijo}`])
await llegan(5)
const separado = async () => {
  const [s] = await como('almacen', 'select existencia::float, libre::float, por_codigo from public.stock_libre_en_almacen(array[$1::uuid])', [material.id])
  return `hay ${s.existencia}, libre ${s.libre}` + (s.por_codigo ?? []).map((c) => `, ${c.codigo} ${Number(c.cantidad)}`).join('')
}
const antes = await separado()
comprobar(antes === `hay 5, libre 0, ${A} 5`, `llegaron 5 de 10 y son de quien pidió primero: ${antes}`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const foto = join(CAPTURAS, `misma-compra-${sufijo}.jpg`)
{
  const p = await (await navegador.newContext({ viewport: { width: 640, height: 480 } })).newPage()
  await p.setContent('<body style="background:#8a7">')
  writeFileSync(foto, await p.screenshot({ type: 'jpeg' }))
  await p.context().close()
}
async function entrar(puesto, ancho = 1440) {
  const pagina = await (await navegador.newContext({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2 })).newPage()
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', cuenta(puesto))
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }), pagina.click('button[type="submit"]')])
  return pagina
}
const texto = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()

// ============================================ 1. Sale con el RQ de B lo que llegó para A
{
  const pagina = await entrar('almacen')
  await pagina.goto(`${BASE}/almacen/kardex?rq=${rq[B]}`, { waitUntil: 'networkidle' })
  const v = pagina.locator('[role="dialog"]')
  if (!(await v.isVisible().catch(() => false))) {
    await pagina.getByRole('button', { name: 'Registrar salida', exact: true }).click()
    await v.waitFor()
    await v.locator('#sal-rq').click()
    await pagina.getByRole('searchbox').fill(B)
    await pagina.locator('[role="option"]', { hasText: material.descripcion }).first().click()
  }
  await v.locator('#sal-cantidad').fill('5')
  await v.locator('#sal-motivo').fill(`Vale de la misma compra ${sufijo}`)
  await v.locator('#sal-recibe').fill('Soldador de la prueba')
  await v.locator('#sal-foto').setInputFiles(foto)
  const paso = v.locator('[data-prestamo]')
  await paso.waitFor({ timeout: 10000 }).catch(() => {})
  comprobar((await paso.count()) === 1, 'la ventana propone prestar del código de A')
  if (await paso.count()) await v.locator('#sal-prestamo-motivo').fill(`${B} sale hoy y ${A} entra la otra semana.`)
  await pagina.screenshot({ path: join(CAPTURAS, 'misma-compra-salida-1440.png') })
  await v.getByRole('button', { name: 'Confirmar salida' }).click()
  const aviso = pagina.getByText(`Salida registrada con préstamo de ${A}`)
  await aviso.first().waitFor({ timeout: 30000 }).catch(() => {})
  comprobar((await aviso.count()) > 0, `la pantalla lo dice: «${(await aviso.count()) ? await texto(aviso.first()) : await texto(v).catch(() => 'nada')}»`)
  const [h] = await consulta(`
    select (select string_agg(p.cantidad::float || ' de ' || p.codigo_dueno || ' a ' || p.codigo_destino, ', ') from public.prestamos_entre_codigos p where p.material_id = $1) as prestamos,
           (select string_agg(m.cantidad::float || ' para ' || m.codigo_interno, ', ') from public.movimientos_materiales m where m.material_id = $1 and m.tipo = 'SALIDA') as salidas`, [material.id])
  comprobar(h.prestamos === `5 de ${A} a ${B}` && h.salidas === `5 para ${B}`, `en la base: salió ${h.salidas}, se prestó ${h.prestamos}`)
  const partes = await como('requerimientos', `
    select r.codigo_interno as codigo, e.llegado::float, coalesce(p.prestado, 0)::float as prestado, e.entregado::float
      from public.entregado_de_requerimientos($1::uuid[]) e join public.requerimientos r on r.id = e.requerimiento_id
      left join public.prestado_de_requerimientos($1::uuid[]) p on p.requerimiento_id = e.requerimiento_id and p.item = e.item`, [Object.values(rq)])
  const de = (c) => { const x = partes.find((y) => y.codigo === c); return `llegado ${x?.llegado}, prestado ${x?.prestado}, entregado ${x?.entregado}` }
  comprobar(de(A) === 'llegado 5, prestado 5, entregado 0' && de(B) === 'llegado 5, prestado 0, entregado 5', `A: ${de(A)} · B: ${de(B)}`)
  await pagina.context().close()
}
const despues = await separado()
comprobar(despues === 'hay 0, libre 0', `no queda nada separado de más: ${despues}`)

// ============================================ 2. Lo prestado se lee en el RQ de D
{
  const [u] = await consulta('select id::text from public.usuarios where correo = $1', [cuenta('almacen')])
  const id = crypto.randomUUID()
  await como('almacen', `select public.registrar_ingreso_almacen(gen_random_uuid(), $1, 5, 'INGRESO_GENERAL', $2, null, 'PEN', null)`, [material.id, `GR MISMA ${sufijo}`])
  const rqD = crypto.randomUUID()
  await como('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, 'Discos para la prueba del préstamo', null, $4::jsonb)`,
    [rqD, mtz, D, JSON.stringify([{ material_id: material.id, cantidad: 5 }])])
  await como('almacen', `select public.rq_revisar_stock($1, '[{"item": 1, "en_stock": 5}]', null)`, [rqD])
  await consulta(`insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
    values ('evidencias-almacen', $1, $2::uuid, $2, '{"mimetype": "image/jpeg", "size": 2048}')`, [`${u.id}/${id}.jpg`, u.id])
  await como('almacen', `select public.registrar_prestamo_entre_codigos($1, $2, 5, null, $3, 'Vale de prueba', 'Soldador de la prueba', $4, null, $5::jsonb, 'La unidad C sale hoy y lo necesita')`,
    [id, material.id, C, `${u.id}/${id}.jpg`, JSON.stringify([{ codigo: D, cantidad: 5 }])])
  for (const ancho of [1440, 390]) {
    const pagina = await entrar('requerimientos', ancho)
    await pagina.goto(`${BASE}/requerimientos?rq=${rqD}`, { waitUntil: 'networkidle' })
    const parte = pagina.locator('[data-parte="prestado"]')
    comprobar((await parte.count()) === 1 && (await texto(parte)).includes('5 UND prestados a otro código · esperan su reposición'),
      `${ancho}: el RQ dice «${(await parte.count()) ? await texto(parte) : 'nada'}»`)
    const recorrido = pagina.getByText('Recorrido', { exact: true }).first()
    await recorrido.click().catch(() => {})
    const frase = pagina.getByText('Falta el RQ de reposición de lo que se prestó a otro código.')
    await frase.first().waitFor({ timeout: 10000 }).catch(() => {})
    comprobar((await frase.count()) > 0, `${ancho}: su recorrido dice que falta el RQ de reposición`)
    comprobar((await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${ancho}: no se sale de costado`)
    await pagina.screenshot({ path: join(CAPTURAS, `misma-compra-rq-${ancho}.png`), fullPage: true })
    await pagina.context().close()
  }
  for (const ancho of [1440, 390]) {
    const pagina = await entrar('almacen', ancho)
    await pagina.goto(`${BASE}/requerimientos/atencion?rq=${rqD}`, { waitUntil: 'networkidle' })
    const espera = pagina.locator('tr', { hasText: D }).locator('[data-espera-reposicion]')
    comprobar((await espera.count()) === 1, `${ancho}: en Atención dice «${(await espera.count()) ? await texto(espera) : 'nada'}»`)
    comprobar((await pagina.locator('tr', { hasText: D }).getByRole('link', { name: /Registrar la salida/ }).count()) === 0, `${ancho}: y no ofrece sacarlo`)
    await espera.scrollIntoViewIfNeeded().catch(() => {})
    await pagina.screenshot({ path: join(CAPTURAS, `misma-compra-atencion-${ancho}.png`) })
    await pagina.context().close()
  }
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo bien')
process.exit(fallas.length ? 1 : 0)
