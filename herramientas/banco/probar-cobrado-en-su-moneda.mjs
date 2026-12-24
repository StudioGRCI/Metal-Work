/**
 * «Cobrado» en la moneda de la factura (plan 12, arreglo de la entrega 12.3).
 *
 * Un código facturado en dólares y sin cobros decía «Cobrado S/ 0.00» en «De la
 * cotización al cobro» (lo vio Contabilidad). Esta sonda busca en el banco un
 * código cuyas facturas vivas sean todas en dólares y sin nada cobrado, lo abre
 * con la cuenta de Gerencia (nunca ADMIN) y comprueba que el paso «Cobrado» diga
 * «US$ 0.00», que no diga «S/» y que lo por cobrar vaya en dólares.
 *
 * La demostración solo factura en soles: si el banco no tiene un código así, lo
 * arma cada puesto con su función (Ventas sube la cotización en dólares,
 * Gerencia la aprueba, Administración carga su OT y Contabilidad registra la
 * factura). Queda en el banco, y la corrida siguiente usa el mismo.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_ARCHIVOS (el mismo del servidor del banco), BANCO_CHROMIUM, CAPTURAS.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas/cobrado-en-su-moneda'
const ALMACEN = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
const GERENCIA = process.env.GERENCIA ?? 'gerencia.local@metalwork.test'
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
const uno = async (sql, valores = []) => (await base.query(sql, valores)).rows[0]

const enDolaresSinCobros = () =>
  uno(
    `select codigo_interno as codigo, sum(saldo) as saldo
       from public.v_facturas_venta
      where anulada_en is null and codigo_interno is not null
      group by codigo_interno
     having bool_and(moneda = 'USD') and sum(cobrado) = 0
      order by codigo_interno limit 1`,
  )

/** Un paso con la sesión de quien lo da, confirmado. */
async function comoPuesto(id, sql, valores) {
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [id],
    )
    await base.query('set local role authenticated')
    await base.query(sql, valores)
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

/** Un código facturado por US$ 11 800 y sin cobros, de la cotización a la factura. */
async function facturarEnDolares() {
  const cuenta = async (correo) => {
    const fila = await uno('select id::text from public.usuarios where correo = $1 and activo', [correo])
    if (!fila) throw new Error(`Falta la cuenta ${correo} en la base del banco.`)
    return fila.id
  }
  const ventas = await cuenta('ventas.local@metalwork.test')
  const gerencia = await cuenta(GERENCIA)
  const administracion = await cuenta('administracion.local@metalwork.test')
  const contabilidad = await cuenta('contabilidad.local@metalwork.test')
  const pdf = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
    'latin1',
  )
  const subir = async (cubeta, ruta, dueno) => {
    const destino = join(ALMACEN, cubeta, ruta)
    mkdirSync(dirname(destino), { recursive: true })
    writeFileSync(destino, pdf)
    await base.query(
      `insert into storage.objects (bucket_id, name, owner_id, metadata) values ($1, $2, $3, jsonb_build_object('mimetype', 'application/pdf', 'size', $4::int))`,
      [cubeta, ruta, dueno, pdf.length],
    )
    return ruta
  }
  const sello = Date.now().toString().slice(-6)
  const numero = `QA-USD-${sello}`
  const [cotizacion, orden, factura, archivo] = [1, 2, 3, 4].map(() => crypto.randomUUID())

  const rutaCotizacion = await subir('cotizaciones-pdf', `cot/${cotizacion}/${numero}.pdf`, ventas)
  await comoPuesto(
    ventas,
    `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, monto_venta, moneda)
     values ($1, $2, (select id from public.clientes where activo order by creado_en limit 1),
             (select id from public.tipos_carroceria where activo order by orden_secuencia limit 1), $3, $4, 'application/pdf', $5, $6, 11800, 'USD')`,
    [cotizacion, numero, `${numero}.pdf`, rutaCotizacion, pdf.length, ventas],
  )
  await comoPuesto(gerencia, `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [cotizacion])
  // El número que sigue al último de este año, para no adelantar la serie de las OT.
  const { ot } = await uno(
    `select (coalesce(max(split_part(numero, '-', 1)::int), 0) + 1)::text as ot from public.ordenes_trabajo
      where numero ~ ('^\\d+-' || to_char((now() at time zone 'America/Lima')::date, 'YYYY') || '$')`,
  )
  const rutaOt = await subir('adjuntos-ot', `ot/${orden}/orden.pdf`, administracion)
  await comoPuesto(
    administracion,
    `select public.cargar_codigo_y_ot_de_cotizacion($1, $2, $3, $4, 'SEMIRREMOLQUE', (now() at time zone 'America/Lima')::date + 30, $5, 'orden.pdf', $6)`,
    [cotizacion, orden, `QA-USD ${sello}`, ot, rutaOt, pdf.length],
  )
  const rutaFactura = await subir('facturas-venta', `${factura}/${archivo}.pdf`, contabilidad)
  await comoPuesto(
    contabilidad,
    `select public.registrar_factura_venta_de_unidad($1, $2, $3, (now() at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date + 30,
                                                     'USD', 11800, 'Prueba del banco: en dólares y sin cobros', $4, 'factura.pdf', 1)`,
    [factura, cotizacion, `E001-7${sello}`, rutaFactura],
  )
}

let codigo = await enDolaresSinCobros()
if (!codigo) {
  await facturarEnDolares()
  codigo = await enDolaresSinCobros()
}
await base.end()
if (!codigo) {
  console.error('La factura en dólares recién registrada no sale en v_facturas_venta con su código y sin cobros.')
  process.exit(1)
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const dolares = (n) => `US$ ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const contexto = await navegador.newContext({ viewport, timezoneId: 'America/Lima' })
    const pagina = await contexto.newPage()
    await pagina.goto(`${BASE}/ingresar`)
    await pagina.fill('input[type="email"]', GERENCIA)
    await pagina.fill('input[type="password"]', CLAVE)
    await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }), pagina.click('button[type="submit"]')])
    await pagina.goto(`${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo: codigo.codigo })}`)
    const paso = pagina.locator('[data-recorrido-del-codigo] [data-paso="cobrado"]')
    await paso.waitFor({ timeout: 30000 })
    const texto = limpio(await paso.textContent())
    console.log(`${viewport.width} px · ${codigo.codigo} · ${texto}`)
    comprobar(texto.includes('US$ 0.00'), `${viewport.width} px: «Cobrado» dice US$ 0.00`)
    comprobar(!texto.includes('S/'), `${viewport.width} px: «Cobrado» no dice soles`)
    comprobar(texto.includes(`por cobrar ${dolares(codigo.saldo)}`), `${viewport.width} px: lo por cobrar va en dólares (${dolares(codigo.saldo)})`)
    await pagina.locator('[data-recorrido-del-codigo]').screenshot({ path: `${CAPTURAS}/${viewport.width}-gerencia.png` })
    await contexto.close()
  }
} finally {
  await navegador.close()
}
console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
