/**
 * El cambio del dólar que falta se pide y se carga (migración 20270109100000),
 * y el «Facturado» del Dashboard en las dos monedas. Con clic real y la cuenta
 * de cada puesto, nunca ADMIN:
 *
 *   1. Contabilidad, en su Dashboard y en el globo del menú, ve que falta el
 *      cambio de hoy y cuántos días pasados tienen documentos en dólares sin el
 *      suyo.
 *   2. En «Tipo de cambio» están esos días con lo que los espera, los mismos que
 *      da la base, también los de un gasto en dólares que no es factura ni OC.
 *      «Registrar» deja la fecha fija y el cursor en la compra; la venta menor
 *      que la compra se rechaza con el cursor en la venta.
 *   3. Al guardar uno salen de la lista ese y los nueve siguientes, y el globo
 *      baja solo, sin recargar; «Registrar el siguiente» queda con el cursor y
 *      lleva al que sigue, también si se guardó con Enter. Con el de hoy, el
 *      recordatorio se va. Un día pasado registrado sin elegirlo de la lista
 *      entra con su fecha y el formulario vuelve a hoy. Una fecha posterior a
 *      hoy o de un año mal tecleado no entra.
 *   4. En un feriado el de hoy no se pide.
 *   5. Administración ve los mismos días y los puede registrar, sin
 *      recordatorio. Gerencia consulta el cambio sin la lista ni el formulario,
 *      aunque la dirección traiga una fecha.
 *   6. Gerencia lee «Facturado» con los soles de valor y los dólares al pie, y lo
 *      que falta cobrar es el saldo: la factura cancelada con un cobro menor no
 *      debe nada. Sin facturas en soles, no dice «nada facturado todavía».
 *
 * Siembra por SQL una cotización, sus facturas y un egreso de caja en dólares de
 * hace dos meses, quita el
 * cambio de hoy si está, y al terminar deja la base como estaba. Solo en el banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas/cambio-que-falta'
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
const q = async (sql, v = []) => (await base.query(sql, v)).rows
const uno = async (sql, v = []) => (await q(sql, v))[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const dma = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const RUTA = '/tesoreria/tipo-de-cambio'

/** Sin disparadores, en su transacción: la siembra y lo que se deshace al final. */
async function enReplica(hacer) {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    await hacer()
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

/** Los días que la base le da a esa cuenta, con su rol y su sesión. */
async function diasDe(cuenta) {
  await base.query('begin')
  try {
    const { id } = await uno('select id from public.usuarios where correo = $1', [`${cuenta}.local@metalwork.test`])
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                             set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [id])
    await base.query('set local role authenticated')
    return (await q(`select to_char(fecha, 'YYYY-MM-DD') as fecha from public.dias_sin_cambio()`)).map((d) => d.fecha)
  } finally {
    await base.query('rollback')
  }
}

// ------------------------------------------------------------------ la siembra
const hace = async (n) => (await uno(`select to_char((now() at time zone 'America/Lima')::date - $1::integer, 'YYYY-MM-DD') as d`, [n])).d
const HOY = await hace(0)
// El primero, a dos meses; el segundo, seis días después (lo cubre el primero); el tercero, solo.
const [D1, D2, D3] = [await hace(75), await hace(69), await hace(50)]
const sello = Date.now().toString().slice(-6)
const { id: contabilidad } = await uno(`select id from public.usuarios where correo = 'contabilidad.local@metalwork.test'`)
const { id: tesoreria } = await uno(`select id from public.usuarios where correo = 'tesoreria.local@metalwork.test'`)
const cambiosDeAntes = await q(`select * from public.tipos_de_cambio where fecha = $1 or fecha between $2::date - 9 and $3::date`, [HOY, D1, D3])
const feriadoDeHoy = await uno('select 1 as si from public.feriados where fecha = $1', [HOY])
const { id: cotizacion } = await uno('select gen_random_uuid() as id')
const { id: clienteId, razon_social: cliente } = await uno('select id, razon_social from public.clientes order by creado_en limit 1')
const facturas = []
const { id: caja } = await uno('select gen_random_uuid() as id')

async function sembrar() {
  await enReplica(async () => {
    await q(`delete from public.tipos_de_cambio where fecha = $1 or fecha between $2::date - 9 and $3::date`, [HOY, D1, D3])
    await q(
      `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                            registrado_por, monto_venta, moneda, estado, revisado_por, revisado_en, creado_en, archivo_subido_en)
       select $1::uuid, $2, $3::uuid, (select id from public.tipos_carroceria where activo order by orden_secuencia limit 1), 'c.pdf', 'cot/' || $1::uuid || '/c.pdf',
              'application/pdf', 900, $4::uuid, 59000, 'USD', 'APROBADA', $4::uuid, t, t, t from (select ($5::date + time '12:00') at time zone 'America/Lima' as t) x`,
      [cotizacion, `QA-${sello}`, clienteId, contabilidad, D1],
    )
    for (const [i, [dia, total]] of [[D1, 29500], [D2, 17700], [D3, 11800]].entries()) {
      const { id } = await uno(
        `insert into public.facturas_venta (codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente_id, cliente, numero, fecha_emision,
                                            fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por, creado_en)
         values ($1, $2, $3, $4, $5, $6, $7::date, $7::date + 30, 'USD', $8, $9, 'f.pdf', 900, $10, now() - interval '1 day') returning id`,
        [`QA-CAMBIO ${sello}`, cotizacion, `QA-${sello}`, clienteId, cliente, `Q00${i + 1}-${Number(sello)}`, dia, total, `${sello}/${i}.pdf`, contabilidad],
      )
      facturas.push(id)
      await q(`insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto) values ($1, 1, 1, $2, $3)`, [id, `QA-CAMBIO ${sello}`, total])
    }
    // El tercer día lo espera también un egreso de caja: el Costeo lo suma a su código.
    await q(`insert into public.cajas (id, nombre, tipo, moneda, saldo_inicial, fecha_inicio, activa, creado_por) values ($1, $2, 'EFECTIVO', 'USD', 0, $3, false, $4)`, [caja, `CAJA DEL BANCO ${sello}`, D1, tesoreria])
    await q(`insert into public.movimientos_caja (caja_id, fecha, tipo, monto, descripcion, codigo_interno, registrado_por) values ($1, $2, 'EGRESO', 25, 'Egreso de la prueba del cambio', $3, $4)`, [caja, D3, `QA-CAMBIO ${sello}`, tesoreria])
    // La primera, a cuenta; la segunda, cancelada con US$ 200 menos (la comisión del banco): ya no debe nada.
    for (const [factura, monto, cancela] of [[facturas[0], 10000, false], [facturas[1], 17500, true]]) {
      await q(
        `insert into public.cobros_factura_venta (factura_id, fecha, moneda, monto, cancela, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
         values ($1, $2, 'USD', $3, $4, $6, 'application/pdf', 900, $5)`,
        [factura, HOY, monto, cancela, tesoreria, `${factura}/${sello}.pdf`],
      )
    }
  })
}

async function dejarComoEstaba() {
  await enReplica(async () => {
    await q('delete from public.movimientos_caja where caja_id = $1', [caja])
    await q('delete from public.cajas where id = $1', [caja])
    await q('delete from public.cobros_factura_venta where factura_id = any($1::uuid[])', [facturas])
    await q('delete from public.facturas_venta_unidades where factura_id = any($1::uuid[])', [facturas])
    await q('delete from public.facturas_venta where id = any($1::uuid[])', [facturas])
    await q('delete from public.cotizaciones_pdf where id = $1', [cotizacion])
    await q(`delete from public.tipos_de_cambio where fecha = $1 or fecha between $2::date - 9 and $3::date`, [HOY, D1, D3])
    for (const c of cambiosDeAntes) await q('insert into public.tipos_de_cambio select * from jsonb_populate_record(null::public.tipos_de_cambio, $1)', [JSON.stringify(c)])
    if (!feriadoDeHoy) await q(`delete from public.feriados where fecha = $1 and nombre = 'Feriado del banco'`, [HOY])
  })
}

// ---------------------------------------------------------------- el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
async function entrar(cuenta, ancho = 1440) {
  const contexto = await navegador.newContext({
    viewport: ancho < 500 ? { width: ancho, height: 844 } : { width: ancho, height: 900 },
    isMobile: ancho < 500,
    hasTouch: ancho < 500,
    deviceScaleFactor: 2,
    timezoneId: 'America/Lima',
    locale: 'es-PE',
  })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('WebSocket')) errores.push(`${cuenta}: ${m.text().slice(0, 300)}`)
  })
  await pagina.goto(`${BASE}/ingresar`)
  await conReact(pagina)
  await pagina.fill('input[type="email"]', `${cuenta}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await pagina.click('button[type="submit"]')
  await pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 })
  return { pagina, contexto }
}
const ir = async (pagina, ruta) => {
  await pagina.goto(`${BASE}${ruta}`)
  await conReact(pagina)
}
/** Lo que pide «Te toca» de esta pantalla: sus textos, en orden. */
const teToca = async (pagina) => {
  await pagina.locator('[data-te-toca]:visible').waitFor({ state: 'visible', timeout: 15000 })
  return (await pagina.locator(`[data-te-toca]:visible a[href^="${RUTA}"]`).allInnerTexts()).map(limpio)
}
/** El número del globo de «Tipo de cambio» en el menú del monitor. */
const globo = async (pagina) => {
  const nombre = (await pagina.locator(`nav a[href="${RUTA}"]`).first().getAttribute('aria-label')) ?? ''
  return Number(/(\d+)/.exec(nombre)?.[1] ?? 0)
}
const diasEnPantalla = (pagina) => pagina.locator('[data-dias-sin-cambio] [data-dia]').evaluateAll((f) => f.map((x) => x.dataset.dia))
const sinCorrerse = async (pagina, ancho, donde) => {
  const doc = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(doc <= ancho, `${donde} en ${ancho}: no se corre de costado (${doc} px)`)
}
/** La tarjeta «Facturado» del Dashboard. */
const facturado = async (pagina) => {
  const tarjeta = pagina.locator('a[href^="/codigos-internos"]').filter({ hasText: /^\s*Facturado/ }).first()
  // Lo que llega en partes está en la página, escondido, antes de pintarse.
  await tarjeta.waitFor({ state: 'visible', timeout: 15000 })
  return limpio(await tarjeta.innerText())
}
/** El día puesto en el formulario, como lo manda. */
const diaPuesto = (pagina) => pagina.locator('#registrar-cambio input[name="fecha"]').inputValue()
const esperarElDia = async (pagina, dia) => {
  await pagina.waitForFunction((d) => document.querySelector('#registrar-cambio input[name="fecha"]')?.value === d, dia, { timeout: 15000 }).catch(() => {})
}
/** Dónde está el cursor: el id, o el texto del botón o enlace. */
const cursor = (pagina) => pagina.evaluate(() => document.activeElement?.id || document.activeElement?.textContent?.trim() || document.activeElement?.tagName)
const esperarElCursor = (pagina, sel) => pagina.waitForFunction((s) => document.activeElement?.matches(s), sel, { timeout: 5000 }).catch(() => {})
async function registrar(pagina, compra, venta, conEnter = false) {
  await pagina.fill('#tc-compra', compra)
  await pagina.fill('#tc-venta', venta)
  if (conEnter) await pagina.press('#tc-venta', 'Enter')
  else await pagina.locator('#registrar-cambio button[type="submit"]').click()
}

let salida = 1
try {
  await sembrar()
  const deLaBase = await diasDe('contabilidad')
  comprobar([D1, D2, D3].every((d) => deLaBase.includes(d)), `la base da los tres días sembrados (${deLaBase.join(', ')})`)
  const esLaborable = (await uno('select public.es_laborable($1::date) as si', [HOY])).si && ![0, 6].includes(new Date(`${HOY}T12:00:00Z`).getUTCDay())
  const deHoy = esLaborable ? 1 : 0
  const pideHoy = 'Falta el cambio del dólar de hoy'
  const pideDias = (n) => (n === 1 ? '1 día con documentos en dólares y sin su cambio' : `${n} días con documentos en dólares y sin su cambio`)

  // 5a. Administración, antes de que Contabilidad registre nada ------------------------
  for (const ancho of [1440, 390]) {
    const { pagina, contexto } = await entrar('administracion', ancho)
    await ir(pagina, '/')
    comprobar((await teToca(pagina)).length === 0, `Administración ${ancho}: «Te toca» no le pide el cambio`)
    if (ancho === 1440) comprobar((await globo(pagina)) === 0, 'Administración: su menú no lleva globo en «Tipo de cambio»')
    await ir(pagina, RUTA)
    comprobar(JSON.stringify(await diasEnPantalla(pagina)) === JSON.stringify(deLaBase), `Administración ${ancho}: ve los mismos días que la base`)
    comprobar((await pagina.locator('#tc-fecha').count()) === 1, `Administración ${ancho}: tiene el formulario`)
    await sinCorrerse(pagina, ancho, 'Administración, Tipo de cambio')
    await contexto.close()
  }

  // 5b. Gerencia: consulta, sin la lista; y 6. «Facturado» ---------------------------------
  const suma = await uno(
    `select coalesce(sum(total) filter (where moneda = 'PEN'), 0)::float as pen, coalesce(sum(cobrado) filter (where moneda = 'PEN'), 0)::float as pen_cobrado,
            coalesce(sum(saldo) filter (where moneda = 'PEN'), 0)::float as pen_saldo, coalesce(sum(total) filter (where moneda = 'USD'), 0)::float as usd,
            coalesce(sum(cobrado) filter (where moneda = 'USD'), 0)::float as usd_cobrado, coalesce(sum(saldo) filter (where moneda = 'USD'), 0)::float as usd_saldo
       from public.v_facturas_venta where anulada_en is null`,
  )
  const n2 = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  for (const ancho of [1440, 390]) {
    const { pagina, contexto } = await entrar('gerencia', ancho)
    await ir(pagina, '/')
    const f = await facturado(pagina)
    comprobar(f.includes(`S/ ${n2(suma.pen)}`) && f.includes(`US$ ${n2(suma.usd)}`), `Gerencia ${ancho}: «Facturado» trae las dos monedas («${f}»)`)
    comprobar(f.includes(`S/ ${n2(suma.pen_cobrado)}`) && f.includes(`US$ ${n2(suma.usd_cobrado)}`), `Gerencia ${ancho}: lo cobrado, en las dos`)
    comprobar(f.includes(`por cobrar S/ ${n2(suma.pen_saldo)} y US$ ${n2(suma.usd_saldo)}`), `Gerencia ${ancho}: por cobrar es el saldo (US$ ${n2(suma.usd_saldo)}, no US$ ${n2(suma.usd - suma.usd_cobrado)})`)
    await sinCorrerse(pagina, ancho, 'Dashboard de Gerencia')
    await pagina.locator('h2:visible', { hasText: 'Códigos internos' }).evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await pagina.evaluate((baja) => window.scrollBy(0, baja), ancho < 500 ? -80 : -900)
    await pagina.screenshot({ path: join(CAPTURAS, `dashboard-gerencia-${ancho}.png`) })
    await ir(pagina, `${RUTA}?fecha=${D1}`)
    comprobar((await pagina.locator('[data-dias-sin-cambio]').count()) === 0 && (await pagina.locator('#tc-fecha').count()) === 0,
      `Gerencia ${ancho}: consulta el cambio sin la lista ni el formulario`)
    comprobar(limpio(await pagina.locator('main').innerText()).includes('Falta el cambio de hoy: lo registran Contabilidad o Administración.'),
      `Gerencia ${ancho}: con ?fecha= sigue hablando de hoy`)
    await contexto.close()
  }

  // 1 a 3. Contabilidad ---------------------------------------------------------------------
  {
    const { pagina, contexto } = await entrar('contabilidad', 390)
    await ir(pagina, '/')
    comprobar((await teToca(pagina)).length === deHoy + 1, 'Contabilidad 390: «Te toca» lo pide también en el teléfono')
    await pagina.screenshot({ path: join(CAPTURAS, 'dashboard-contabilidad-390.png') })
    await sinCorrerse(pagina, 390, 'Dashboard de Contabilidad')
    await ir(pagina, RUTA)
    await sinCorrerse(pagina, 390, 'Tipo de cambio')
    await pagina.locator('[data-dias-sin-cambio]').waitFor({ state: 'visible', timeout: 15000 })
    await pagina.setViewportSize({ width: 390, height: 1240 })
    await pagina.screenshot({ path: join(CAPTURAS, 'tipo-de-cambio-390.png') })
    const alto = await pagina.locator('[data-dias-sin-cambio] [data-dia] a').first().evaluate((a) => a.getBoundingClientRect().height)
    comprobar(alto >= 44, `en el teléfono «Registrar» se toca con el dedo (${Math.round(alto)} px)`)
    await contexto.close()
  }
  const { pagina, contexto } = await entrar('contabilidad')
  await ir(pagina, '/')
  const pedidos = await teToca(pagina)
  comprobar(deHoy === 0 ? !pedidos.some((t) => t.includes(pideHoy)) : pedidos.some((t) => t.includes(pideHoy)), `Contabilidad: ${deHoy ? 'le pide' : 'es fin de semana o feriado y no le pide'} el de hoy (${JSON.stringify(pedidos)})`)
  comprobar(pedidos.some((t) => t.includes(pideDias(deLaBase.length))), `Contabilidad: y los ${deLaBase.length} días pasados`)
  comprobar((await globo(pagina)) === deHoy + deLaBase.length, `Contabilidad: el globo del menú suma ${deHoy + deLaBase.length} (dice ${await globo(pagina)})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'dashboard-contabilidad-1440.png') })

  await pagina.locator(`[data-te-toca] a[href^="${RUTA}#"]`).first().click()
  await pagina.waitForURL((u) => u.pathname === RUTA)
  await pagina.locator('[data-dias-sin-cambio]').waitFor({ timeout: 15000 })
  await conReact(pagina)
  comprobar(JSON.stringify(await diasEnPantalla(pagina)) === JSON.stringify(deLaBase), 'Contabilidad: la lista trae los días de la base, del más antiguo al más reciente')
  const aLaVista = (sel) => pagina.locator(sel).evaluate((e) => ({ arriba: Math.round(e.getBoundingClientRect().top), alto: window.innerHeight }))
  const lista = await aLaVista('#dias-sin-cambio')
  comprobar(lista.arriba >= 0 && lista.arriba < lista.alto - 200, `Contabilidad: el enlace de «Te toca» lleva a la lista (a ${lista.arriba} de ${lista.alto} px)`)
  const fila = limpio(await pagina.locator(`[data-dia="${D1}"]`).innerText())
  comprobar(fila.includes(dma(D1)) && fila.includes('1 factura de venta y 1 cotización aprobada'), `Contabilidad: la fila dice qué lo espera («${fila}»)`)
  const filaDelGasto = limpio(await pagina.locator(`[data-dia="${D3}"]`).innerText())
  comprobar(filaDelGasto.includes('1 factura de venta y 1 gasto o salida del almacén'), `Contabilidad: y el egreso de caja en dólares («${filaDelGasto}»)`)
  await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: join(CAPTURAS, 'tipo-de-cambio-1440.png') })

  await pagina.locator(`[data-dia="${D1}"] a`).click()
  await esperarElDia(pagina, D1)
  await conReact(pagina)
  comprobar((await diaPuesto(pagina)) === D1, `«Registrar» deja puesto el ${dma(D1)} (${await diaPuesto(pagina)})`)
  comprobar((await pagina.inputValue('#tc-fecha')) === dma(D1) && (await pagina.locator('#tc-fecha').getAttribute('readonly')) !== null, `la fecha se lee y no se cambia (${await pagina.inputValue('#tc-fecha')})`)
  comprobar((await cursor(pagina)) === 'tc-compra', `y el cursor en la compra (${await cursor(pagina)})`)
  comprobar((await pagina.locator(`[data-dia="${D1}"]`).getAttribute('aria-current')) === 'true', 'la fila elegida va marcada en la lista')
  comprobar(limpio(await pagina.locator('#registrar-cambio').innerText()).includes(`Registrar el cambio del ${dma(D1)}`), 'la tarjeta dice de qué día es')
  const { arriba } = await aLaVista('#registrar-cambio')
  comprobar(arriba >= 0 && arriba < 500, `y queda a la vista (a ${arriba} px)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'registrar-un-dia-1440.png') })

  // Un rechazo no se lleva lo escrito: la venta menor que la compra.
  // Mientras se guarda, los campos van trabados: lo tecleado entonces seguía en
  // la venta cuando el rechazo le llevaba el cursor.
  await pagina.route('**/tesoreria/tipo-de-cambio**', async (ruta) => {
    if (ruta.request().method() === 'POST') await new Promise((listo) => setTimeout(listo, 700))
    await ruta.continue()
  })
  await registrar(pagina, '3.70', '3.60', true)
  await pagina.waitForTimeout(200)
  comprobar(await pagina.locator('#tc-compra').isDisabled() && await pagina.locator('#tc-venta').isDisabled(), 'mientras se guarda no se puede escribir en los campos')
  await pagina.keyboard.type('99')
  await pagina.locator('#registrar-cambio [role="alert"]').waitFor({ timeout: 15000 })
  await pagina.unroute('**/tesoreria/tipo-de-cambio**')
  comprobar((await pagina.inputValue('#tc-compra')) === '3.70' && (await pagina.inputValue('#tc-venta')) === '3.60' && (await diaPuesto(pagina)) === D1, 'la venta menor que la compra se rechaza y lo escrito sigue')
  await esperarElCursor(pagina, '#tc-venta')
  comprobar((await cursor(pagina)) === 'tc-venta' && (await pagina.locator('#tc-venta').getAttribute('aria-invalid')) === 'true', `y el cursor vuelve a la venta, marcada (${await cursor(pagina)})`)

  await registrar(pagina, '3.70', '3.71')
  await pagina.locator(`[data-dia="${D1}"]`).waitFor({ state: 'detached', timeout: 15000 })
  // Registrar un día quita ese y los nueve siguientes, también los que ya traía la base.
  const loToma = (dia, registrado) => dia >= registrado && Date.parse(dia) - Date.parse(registrado) <= 9 * 86400000
  const quedan = deLaBase.filter((d) => !loToma(d, D1))
  comprobar(!quedan.includes(D2), `el del ${dma(D1)} vale también para el ${dma(D2)}`)
  comprobar(JSON.stringify(await diasEnPantalla(pagina)) === JSON.stringify(quedan), `al guardar salen el ${dma(D1)} y el ${dma(D2)}, que toma el de seis días antes (quedan ${quedan.length})`)
  comprobar((await globo(pagina)) === deHoy + quedan.length, `y el globo baja solo a ${deHoy + quedan.length} (dice ${await globo(pagina)})`)
  const [guardado] = await q(`select compra::float, venta::float, registrado_por from public.tipos_de_cambio where fecha = $1`, [D1])
  comprobar(guardado?.compra === 3.7 && guardado?.venta === 3.71 && guardado?.registrado_por === contabilidad, `en la base quedó el del ${dma(D1)}, de Contabilidad`)
  const dice = limpio(await pagina.locator('#registrar-cambio').innerText())
  comprobar(dice.includes(`Cambio del ${dma(D1)} registrado`), `lo dice con su fecha («${dice.slice(0, 160)}»)`)
  // El que sigue, a un toque: el cursor ya está en él.
  const sigue = quedan.find((d) => d > D1) ?? quedan[0]
  await esperarElCursor(pagina, '[data-registrar-siguiente]')
  comprobar((await cursor(pagina)) === `Registrar el siguiente: ${dma(sigue)}`, `el cursor queda en el que sigue («${await cursor(pagina)}»)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'dia-registrado-1440.png') })
  await pagina.keyboard.press('Enter')
  await esperarElDia(pagina, sigue)
  comprobar((await diaPuesto(pagina)) === sigue && (await pagina.inputValue('#tc-compra')) === '', `«Registrar el siguiente» lleva al ${dma(sigue)}, vacío (${await diaPuesto(pagina)}, «${await pagina.inputValue('#tc-compra')}»)`)

  // El tercero, desde la lista: el formulario se vacía y toma su fecha.
  await pagina.locator(`[data-dia="${D3}"] a`).click()
  await esperarElDia(pagina, D3)
  comprobar((await diaPuesto(pagina)) === D3 && (await pagina.inputValue('#tc-compra')) === '', `el siguiente día sale vacío y con su fecha (${await diaPuesto(pagina)}, «${await pagina.inputValue('#tc-compra')}»)`)
  await registrar(pagina, '3.72', '3.73', true)
  await pagina.locator(`[data-dia="${D3}"]`).waitFor({ state: 'detached', timeout: 15000 })
  const resto = quedan.filter((d) => !loToma(d, D3))
  if (resto.length > 0) {
    await esperarElCursor(pagina, '[data-registrar-siguiente]')
    comprobar((await cursor(pagina)).startsWith('Registrar el siguiente'), `guardado con Enter, el cursor también queda en el que sigue («${await cursor(pagina)}»)`)
  }
  comprobar((await diasDe('contabilidad')).join() === resto.join(), `la base da los mismos que quedan (${resto.length})`)
  if (resto.length === 0) comprobar((await pagina.locator('#dias-sin-cambio').count()) === 0, 'sin días que esperen, la tarjeta se va')

  // El de hoy.
  await pagina.getByRole('link', { name: 'Ir al de hoy' }).click()
  await esperarElDia(pagina, HOY)
  comprobar((await pagina.inputValue('#tc-fecha')) === HOY && (await pagina.inputValue('#tc-compra')) === '', '«Ir al de hoy» deja el formulario en hoy, vacío')
  // Una fecha que todavía no llega: el navegador la frena, y sin él la rechaza el servidor.
  const manana = await hace(-1)
  await pagina.evaluate(() => document.querySelector('#tc-fecha').removeAttribute('max'))
  await pagina.fill('#tc-fecha', manana)
  await registrar(pagina, '3.745', '3.752')
  await pagina.locator('#registrar-cambio [role="alert"]').waitFor({ timeout: 15000 })
  comprobar(limpio(await pagina.locator('#tc-error').innerText()) === 'La fecha no puede ser posterior a hoy.' && !(await uno('select 1 as si from public.tipos_de_cambio where fecha = $1', [manana])), 'el cambio de mañana no entra')
  // El año con dos cifras llega como 0026.
  await pagina.evaluate(() => document.querySelector('#tc-fecha').removeAttribute('min'))
  await pagina.fill('#tc-fecha', `0026-${HOY.slice(5)}`)
  await registrar(pagina, '3.745', '3.752')
  await pagina.locator('#tc-error', { hasText: 'Revisa el año de la fecha' }).waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(limpio(await pagina.locator('#tc-error').innerText()).startsWith('Revisa el año de la fecha') && !(await uno(`select 1 as si from public.tipos_de_cambio where fecha < '2000-01-01'`)), 'el año tecleado con dos cifras no entra')
  // Un día pasado con la fecha abierta: entra con su fecha y el formulario vuelve a hoy, que es lo que dice la tarjeta.
  await pagina.fill('#tc-fecha', D2)
  await registrar(pagina, '3.71', '3.72', true)
  await pagina.locator('#tc-entro', { hasText: dma(D2) }).waitFor({ timeout: 15000 })
  comprobar(limpio(await pagina.locator('#tc-entro').innerText()) === `Cambio del ${dma(D2)} registrado.` && Boolean(await uno('select 1 as si from public.tipos_de_cambio where fecha = $1', [D2])), `con la fecha abierta se registra el ${dma(D2)}`)
  await esperarElDia(pagina, HOY)
  comprobar((await diaPuesto(pagina)) === HOY && (await pagina.inputValue('#tc-compra')) === '' && limpio(await pagina.locator('#registrar-cambio h2').first().innerText()) === 'Registrar el cambio de hoy', `y el formulario vuelve a hoy, vacío (${await diaPuesto(pagina)})`)
  await registrar(pagina, '3.745', '3.752')
  await pagina.locator('#registrar-cambio').getByText('Cambio de hoy registrado').waitFor({ timeout: 15000 })
  // El del día pasado también quitó de la lista los que lo toman.
  const alFinal = resto.filter((d) => !loToma(d, D2))
  comprobar((await globo(pagina)) === alFinal.length, `con el de hoy, el globo queda en ${alFinal.length} (dice ${await globo(pagina)})`)
  await pagina.locator('nav a[href="/"]').first().click()
  await pagina.waitForURL((u) => u.pathname === '/')
  await pagina.locator('[data-te-toca]:visible').waitFor()
  comprobar(!(await teToca(pagina)).some((t) => t.includes(pideHoy)), 'y «Te toca» ya no lo pide, sin recargar')
  const [anteriores] = await q(`select count(*)::integer as n from public.tipos_de_cambio where fecha < $1::date - 60`, [HOY])
  await ir(pagina, RUTA)
  comprobar(limpio(await pagina.locator('[data-cambios-anteriores] summary').innerText()) === `Anteriores a esos 60 días (${anteriores.n})`, `los de antes de los 60 días están en su pliegue (${anteriores.n})`)
  await contexto.close()

  // 4. En feriado no se pide el de hoy -----------------------------------------------------------
  if (deHoy) {
    await enReplica(async () => {
      await q('delete from public.tipos_de_cambio where fecha = $1', [HOY])
      await q(`insert into public.feriados (fecha, nombre) values ($1, 'Feriado del banco')`, [HOY])
    })
    const otra = await entrar('contabilidad')
    await ir(otra.pagina, '/')
    comprobar(!(await teToca(otra.pagina)).some((t) => t.includes(pideHoy)), 'en feriado no se pide el de hoy')
    await otra.contexto.close()
  }

  // 6. Sin facturas en soles, lo de dólares se ve igual ---------------------------------------------
  const enSoles = (await q(`select id from public.facturas_venta where moneda = 'PEN' and anulada_en is null`)).map((f) => f.id)
  await enReplica(() => q(`update public.facturas_venta set anulada_en = now(), anulada_por = $2, motivo_anulacion = 'Prueba del banco' where id = any($1::uuid[])`, [enSoles, contabilidad]))
  try {
    const g = await entrar('gerencia')
    await ir(g.pagina, '/')
    const f = await facturado(g.pagina)
    comprobar(f.includes(`US$ ${n2(suma.usd)}`) && !f.includes('nada facturado todavía'), `con facturas solo en dólares lo dice («${f}»)`)
    await g.contexto.close()
  } finally {
    await enReplica(() => q(`update public.facturas_venta set anulada_en = null, anulada_por = null, motivo_anulacion = null where id = any($1::uuid[])`, [enSoles]))
  }
  salida = 0
} finally {
  await dejarComoEstaba()
  await navegador.close()
  await base.end()
}
if (errores.length) {
  console.log(`Errores de consola:\n${errores.join('\n')}`)
  fallas.push('errores de consola')
}
console.log(fallas.length ? `\n${fallas.length} FALLAS` : '\nTodo bien')
process.exit(fallas.length ? 1 : salida)
