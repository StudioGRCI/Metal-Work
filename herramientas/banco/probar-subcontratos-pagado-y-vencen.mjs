/**
 * Plan 8, entrega 8.2: en «Subcontratos», cada uno con las fechas de su
 * contrato, las reales que anota el supervisor, lo pagado y el saldo, y el
 * filtro «Vencen pronto» (siete días). Clic real con la cuenta de cada puesto,
 * nunca ADMIN:
 *
 *   1. Administración registra (por la misma función que la pantalla, con su
 *      rol) un contratista inventado y su subcontrato de Producción con dos
 *      recibos, y Tesorería le paga uno. Del mismo contratista registra cuatro
 *      más: uno vence en 3 días, uno venció hace 2, otro vence en 20 y uno que
 *      anula.
 *   2. En la lista, el del recibo pagado dice lo pagado en bruto y su saldo,
 *      sacados de la base; el que no tiene nada pagado, «Nada pagado»; cada
 *      uno, las fechas de su contrato.
 *   3. «Vencen pronto» deja los que vencen en siete días o ya vencieron sin fin
 *      real, el más vencido arriba, con su insignia; el de 20 días no sale.
 *   4. Con el fin real que anota el supervisor de su área, ya no vence. El
 *      anulado no muestra saldo, y la ficha dice el mismo pagado y saldo.
 *   5. Tesorería ve lo mismo con sus importes; Logística y el supervisor no
 *      entran, y en la del supervisor (/subcontratos/area) no hay importes.
 *   6. A 390 px nada se sale y lo pagado y el saldo se leen en la fila.
 *   Al final anula lo que registró y da por terminado el del recibo pagado (lo
 *   pagado no se anula), para no inflar las cuentas del banco.
 *
 * Necesita las cuentas `*.local@metalwork.test`. La demostración no deja un
 * subcontrato vigente con un recibo pagado, así que lo prepara él mismo.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * PGHOST, PGPORT, PGUSER.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  administracion: 'administracion.local@metalwork.test',
  tesoreria: 'tesoreria.local@metalwork.test',
  logistica: 'logistica.local@metalwork.test',
  supervisorPrd: 'sup.prd.local@metalwork.test',
}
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
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0] ?? null

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const soles = (n) => `S/ ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Corre `sql` con la sesión de la cuenta y el rol authenticated, y lo deja hecho. */
async function como(correo, sql, valores = []) {
  const cuenta = await uno('select id from public.usuarios where correo = $1', [correo])
  if (!cuenta) throw new Error(`El banco no tiene la cuenta ${correo}: corre preparar.sh.`)
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                             set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [cuenta.id])
    await base.query('set local role authenticated')
    const r = (await base.query(sql, valores)).rows
    await base.query('commit')
    return r
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------------------ 1. Los subcontratos
/** Un subcontrato vigente de Producción con dos recibos, uno pagado: cada paso, con la función y la cuenta de su puesto. */
async function subcontratoConUnPago() {
  const marca = String(Date.now()).slice(-6)
  const { ruc } = await uno(
    `select n::text as ruc from generate_series(10000000000 + $1::bigint * 10, 10000000000 + $1::bigint * 10 + 99) n
      where public.ruc_es_valido(n::text) and not exists (select 1 from public.subcontratistas s where s.ruc = n::text) limit 1`,
    [marca],
  )
  const { codigo } = await uno(
    `select public.normalizar_codigo_interno(u.codigo_interno) as codigo from public.unidades u where u.activo and u.codigo_interno is not null
        and not exists (select 1 from public.codigo_interno_cierres k where k.codigo = public.normalizar_codigo_interno(u.codigo_interno) and k.reabierto_en is null)
      order by u.codigo_interno limit 1`,
  )
  const nuevoId = async () => (await uno('select gen_random_uuid() as id')).id
  const archivo = async (subcontrato, correo) => {
    const ruta = `${subcontrato}/${await nuevoId()}.pdf`
    await consulta(
      `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
       select 'subcontratos', $1, id, id::text, '{"mimetype": "application/pdf", "size": 50000}' from public.usuarios where correo = $2`,
      [ruta, correo],
    )
    return ruta
  }
  const [contratista, subcontrato, ...recibos] = [await nuevoId(), await nuevoId(), await nuevoId(), await nuevoId()]
  await como(CUENTAS.administracion, `select public.guardar_subcontratista($1, $2, $3, null, null, null, null, true)`, [contratista, ruc, `Pintor de prueba ${marca}`])
  await como(
    CUENTAS.administracion,
    `select public.registrar_subcontrato($1, $2, $3, $4, 'PEN', 3500, (now() at time zone 'America/Lima')::date - 5, (now() at time zone 'America/Lima')::date + 30, 'PRD')`,
    [subcontrato, contratista, codigo, `Prueba 8.2: pintura de la estructura (${marca})`],
  )
  for (const [i, bruto] of [1250.5, 700].entries()) {
    await como(CUENTAS.administracion, `select public.registrar_recibo_honorarios($1, $2, $3, (now() at time zone 'America/Lima')::date, 'Avance', $4, false, $5)`, [
      recibos[i], subcontrato, `E001-${Number(marca) + i}`, bruto, await archivo(subcontrato, CUENTAS.administracion),
    ])
  }
  // Se paga uno solo: lo pagado y lo recibido no son lo mismo, y el saldo es del contrato.
  const { id: caja } = await uno(`select id from public.cajas where moneda = 'PEN' and activa order by creado_en limit 1`)
  await como(CUENTAS.tesoreria, `select public.registrar_pago_recibo_honorarios(gen_random_uuid(), $1, (now() at time zone 'America/Lima')::date, 'OP-BANCO', $2, $3, null)`, [
    recibos[0], await archivo(subcontrato, CUENTAS.tesoreria), caja,
  ])
  return subcontrato
}
const pagado = await uno(`
  select s.id, s.numero, s.codigo_interno, s.subcontratista_id, s.monto, s.moneda,
         a.codigo as area,
         coalesce((select sum(r.monto_bruto) from public.recibos_honorarios r
                    where r.subcontrato_id = s.id and r.anulado_en is null
                      and exists (select 1 from public.pagos_recibo_honorarios p where p.recibo_id = r.id and p.anulado_en is null)), 0) as bruto
    from public.subcontratos s join public.areas a on a.id = s.area_id
   where s.id = $1 and s.estado = 'VIGENTE'
     and exists (select 1 from public.recibos_honorarios r join public.pagos_recibo_honorarios p on p.recibo_id = r.id
                  where r.subcontrato_id = s.id and r.anulado_en is null and p.anulado_en is null)`, [await subcontratoConUnPago()])
if (!pagado) {
  console.error('La siembra no dejó un subcontrato vigente con un recibo pagado: no se puede seguir.')
  process.exit(1)
}
// En la moneda del contrato: puede ser uno en dólares.
const importe = (n) => (pagado.moneda === 'USD' ? 'US$ ' : 'S/ ') + soles(n).slice(3)
const hoy = (await uno(`select (now() at time zone 'America/Lima')::date::text as d`)).d
const dia = async (n) => (await uno(`select ($1::date + $2::int)::text as d`, [hoy, n])).d
const sello = String(Date.now()).slice(-5)
const nuevos = {}
for (const [clave, dias] of [['pronto', 3], ['vencido', -2], ['lejos', 20], ['anulado', 5]]) {
  const id = (await uno('select gen_random_uuid() as id')).id
  await como(CUENTAS.administracion, `select public.registrar_subcontrato($1, $2, $3, $4, 'PEN', 1200, $5::date, $6::date, $7)`, [
    id, pagado.subcontratista_id, pagado.codigo_interno, `Prueba 8.2 ${clave} ${sello}: soldadura de refuerzos`,
    await dia(dias - 10), await dia(dias), pagado.area,
  ])
  nuevos[clave] = (await uno('select id, numero, fecha_fin::text as fin from public.subcontratos where id = $1', [id]))
}
await como(CUENTAS.administracion, `select public.anular_subcontrato($1, $2)`, [nuevos.anulado.id, `Prueba 8.2 ${sello}: se cayó el encargo`])
comprobar(Object.values(nuevos).every(Boolean), `Administración registra cuatro subcontratos y anula uno (${Object.values(nuevos).map((n) => n?.numero).join(', ')})`)

// Lo que «Vencen pronto» debe traer, según la base.
const esperados = await consulta(`
  select numero, (fecha_fin - $1::date) as dias from public.subcontratos
   where estado = 'VIGENTE' and fin_real is null and fecha_fin is not null and fecha_fin - $1::date <= 7
   order by fecha_fin, numero`, [hoy])

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []

/**
 * La red quieta, sin colgarse: Chromium deja a veces una precarga del menú abierta
 * para siempre y `networkidle` no llega nunca (ver probar-oc-de-varios-rq.mjs). Se
 * espera la carga completa y, a lo sumo diez segundos, la red quieta.
 */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, url) {
  const respuesta = await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina)
  return respuesta
}
async function recargar(pagina) {
  await pagina.reload({ waitUntil: 'load' })
  await quieta(pagina)
}

async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.locator('input[name="correo"], input[type="email"]').first().fill(correo)
  await pagina.locator('input[type="password"]').first().fill(CLAVE)
  await pagina.locator('button[type="submit"]').first().click()
  await pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 })
  return { pagina, contexto }
}
const fila = (pagina, numero) => pagina.locator(`[data-subcontrato="${numero}"]`)

// ------------------------------------------------------------ 2 y 3. Administración
{
  const { pagina, contexto } = await entrar(CUENTAS.administracion)
  await ir(pagina, `${BASE}/subcontratos`)
  const fp = fila(pagina, pagado.numero)
  // La celda que se ve a 1440 px; la línea del teléfono va escondida.
  const celda = limpio(await fp.locator('td[data-pagado-y-saldo]').innerText().catch(() => ''))
  const saldo = Number(pagado.monto) - Number(pagado.bruto)
  comprobar(celda.includes(importe(pagado.bruto)) && celda.includes(`Saldo ${importe(saldo)}`),
    `${pagado.numero}: pagado en bruto ${importe(pagado.bruto)} y saldo ${importe(saldo)}, como en la base («${celda}»)`)
  const cabecera = limpio(await pagina.locator('thead').first().textContent())
  comprobar(cabecera.includes('Pagado y saldo'), `la columna de lo pagado y el saldo («${cabecera}»)`)
  const nada = limpio(await fila(pagina, nuevos.lejos.numero).locator('td[data-pagado-y-saldo]').innerText().catch(() => ''))
  comprobar(nada === 'Nada pagado', `sin recibos pagados dice «Nada pagado», no ceros («${nada}»)`)
  const fechas = limpio(await fila(pagina, nuevos.lejos.numero).locator('[data-fechas-contrato]').textContent().catch(() => ''))
  comprobar(fechas.startsWith('Contrato:') && fechas.includes(nuevos.lejos.fin.split('-').reverse().join('/')),
    `cada uno dice las fechas de su contrato («${fechas}»)`)
  comprobar((await fila(pagina, nuevos.lejos.numero).locator('[data-vence]').count()) === 0, 'el que vence en 20 días no lleva insignia')
  await pagina.screenshot({ path: join(CAPTURAS, '8-2-administracion-1440-1-subcontratos.png') })

  // «Vencen pronto».
  const pastilla = pagina.getByRole('link', { name: /Vencen pronto/ })
  const textoPastilla = limpio(await pastilla.textContent())
  comprobar(textoPastilla === `Vencen pronto (${esperados.length})`, `la pastilla cuenta los que vencen pronto («${textoPastilla}», la base: ${esperados.length})`)
  await pastilla.click()
  await pagina.waitForURL((u) => u.searchParams.get('estado') === 'pronto', { timeout: 30000 })
  await quieta(pagina)
  const numeros = await pagina.locator('[data-subcontrato]').evaluateAll((l) => l.map((e) => e.getAttribute('data-subcontrato')))
  comprobar(JSON.stringify(numeros) === JSON.stringify(esperados.map((e) => e.numero)),
    `«Vencen pronto» trae los de la base, el más vencido arriba (${numeros.join(', ')})`)
  comprobar(!numeros.includes(nuevos.lejos.numero), 'el de 20 días no sale')
  const insVencido = limpio(await fila(pagina, nuevos.vencido.numero).locator('[data-vence]').textContent().catch(() => ''))
  const insPronto = limpio(await fila(pagina, nuevos.pronto.numero).locator('[data-vence]').textContent().catch(() => ''))
  comprobar(insVencido === 'Venció hace 2 días' && insPronto === 'Vence en 3 días', `con su insignia («${insVencido}», «${insPronto}»)`)
  await pagina.waitForTimeout(1000)
  await pagina.screenshot({ path: join(CAPTURAS, '8-2-administracion-1440-2-vencen-pronto.png') })

  // 4. El supervisor anota que terminó: ya no vence.
  const supervisor = `sup.${pagado.area.toLowerCase()}.local@metalwork.test`
  await como(supervisor, `select public.marcar_fechas_reales_subcontrato($1, $2::date, $3::date)`, [nuevos.pronto.id, await dia(-7), hoy])
  await recargar(pagina)
  // Que la lista cargó: el vencido sigue; si no, contar cero no prueba nada.
  comprobar((await fila(pagina, nuevos.vencido.numero).count()) === 1 && (await fila(pagina, nuevos.pronto.numero).count()) === 0,
    'con su fin real anotado, ya no vence pronto (y el vencido sigue en la lista)')

  // El anulado no tiene saldo.
  await ir(pagina, `${BASE}/subcontratos?estado=ANULADO`)
  const anulada = limpio(await fila(pagina, nuevos.anulado.numero).locator('td[data-pagado-y-saldo]').innerText().catch(() => ''))
  comprobar(anulada === 'Anulado: no se paga', `el anulado no muestra saldo («${anulada}»)`)

  // La ficha dice lo mismo que la lista.
  await ir(pagina, `${BASE}/subcontratos/${pagado.id}`)
  const cuentas = limpio(await pagina.locator('dl[data-cuentas]').innerText().catch(() => ''))
  comprobar(cuentas.includes('Pagado en bruto') && cuentas.includes(importe(pagado.bruto)) && cuentas.includes('Saldo del contrato') && cuentas.includes(importe(saldo)),
    `la ficha de ${pagado.numero} dice el pagado en bruto y el saldo del contrato («${cuentas}»)`)
  await pagina.screenshot({ path: join(CAPTURAS, '8-2-administracion-1440-3-ficha.png'), fullPage: true })
  await contexto.close()
}

// ------------------------------------------------------------ 5. Tesorería y Logística
{
  const { pagina, contexto } = await entrar(CUENTAS.tesoreria)
  await ir(pagina, `${BASE}/subcontratos`)
  const celda = limpio(await fila(pagina, pagado.numero).locator('td[data-pagado-y-saldo]').innerText().catch(() => ''))
  comprobar(celda.includes(importe(pagado.bruto)) && celda.includes('Saldo'), `Tesorería, que ya ve los importes, ve lo pagado y el saldo («${celda}»)`)
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.logistica)
  await ir(pagina, `${BASE}/subcontratos`)
  comprobar(!new URL(pagina.url()).pathname.startsWith('/subcontratos') || (await pagina.locator('[data-subcontrato]').count()) === 0,
    `Logística no entra (${new URL(pagina.url()).pathname})`)
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar(CUENTAS.supervisorPrd)
  await ir(pagina, `${BASE}/subcontratos`)
  comprobar(new URL(pagina.url()).pathname === '/sin-permiso', `el supervisor no entra a la lista con importes (${new URL(pagina.url()).pathname})`)
  await ir(pagina, `${BASE}/subcontratos/area`)
  const suya = await pagina.locator('main').innerText().catch(() => '')
  comprobar(new URL(pagina.url()).pathname === '/subcontratos/area' && suya.length > 0 && !/(S\/|US\$)\s?\d/.test(suya),
    'en la suya (/subcontratos/area) sigue sin importes')
  await contexto.close()
}

// ------------------------------------------------------------ 6. Teléfono
{
  const { pagina, contexto } = await entrar(CUENTAS.administracion, { width: 390, height: 844 })
  await ir(pagina, `${BASE}/subcontratos?estado=pronto`)
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `a 390 px nada se sale (${ancho} px)`)
  const enFila = limpio(await fila(pagina, nuevos.vencido.numero).locator('p[data-pagado-y-saldo]').textContent().catch(() => ''))
  comprobar(enFila === 'Nada pagado todavía', `en el teléfono, sin pagos dice «Nada pagado todavía» («${enFila}»)`)
  await pagina.screenshot({ path: join(CAPTURAS, '8-2-administracion-390-vencen-pronto.png') })
  await ir(pagina, `${BASE}/subcontratos`)
  const conPago = limpio(await fila(pagina, pagado.numero).locator('p[data-pagado-y-saldo]').textContent().catch(() => ''))
  comprobar(conPago.includes(`Pagado ${importe(pagado.bruto)} en bruto`) && conPago.includes('Saldo'), `en el teléfono, lo pagado y el saldo van en la fila («${conPago}»)`)
  await fila(pagina, pagado.numero).scrollIntoViewIfNeeded().catch(() => {})
  await pagina.screenshot({ path: join(CAPTURAS, '8-2-administracion-390-subcontratos.png') })
  await contexto.close()
}

await navegador.close()

// Los de esta corrida se anulan (no se borran): si no, cada corrida sumaba tres
// vigentes a «Vigentes» y a «Vencen pronto» para el siguiente recorrido.
for (const clave of ['pronto', 'vencido', 'lejos']) {
  await como(CUENTAS.administracion, `select public.anular_subcontrato($1, $2)`, [nuevos[clave].id, `Prueba 8.2 ${sello}: fin de la prueba`]).catch((e) =>
    console.log(`  (no se pudo anular ${nuevos[clave].numero}: ${e.message})`))
}
await como(CUENTAS.administracion, `select public.cambiar_estado_subcontrato($1, 'TERMINADO')`, [pagado.id]).catch((e) =>
  console.log(`  (no se pudo dar por terminado ${pagado.numero}: ${e.message})`))
await base.end()
if (errores.length) {
  console.log('\nErrores de consola:')
  for (const e of errores) console.log(`  ${e}`)
}
console.log(fallas.length ? `\n${fallas.length} comprobaciones fallaron.` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
