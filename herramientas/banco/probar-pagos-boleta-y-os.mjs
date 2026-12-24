/**
 * Clic real sobre lo que pidió DKS el 20/10 (migración 20261020210000): que
 * Tesorería, al pagar, vea la OC, su factura o su boleta y la cuenta del
 * proveedor, y que la OS guarde su factura. Con la cuenta de cada puesto, nunca
 * ADMIN:
 *
 *   1. Tesorería ve la OC con boleta en Cuentas por pagar, con el PDF de la OC,
 *      la boleta que adjuntó Logística y la cuenta del proveedor, y no ve ahí
 *      la OC con factura; la tarjeta de la factura de esa otra OC muestra igual
 *      la factura, el PDF de su OC y la cuenta. La paga desde la ventana, que muestra lo mismo: tres
 *      toques dejan un pago, un egreso en la caja y el voucher en
 *      storage.objects. Adquisiciones la da por pagada.
 *   2. El PDF de la OC lo descarga Tesorería (200, application/pdf).
 *   3. Tesorería anula el pago con su motivo: la OC vuelve a estar por pagar y
 *      el egreso queda anulado.
 *   3a. (PR #148) Un pago a cuenta cuyas dos respuestas se pierden: la ventana
 *      dice que no llegó, y volver a pulsar no lo da por pagado con otro
 *      voucher; un pago, un egreso y ningún voucher suelto.
 *   3b. La OC con boleta de antes sale «Pago fuera del sistema» y no está en
 *      Cuentas por pagar; Tesorería la pasa con «No se pagó» (tres toques, un
 *      cambio en la auditoría) y ya pide su pago. Tras «No se pagó» la fila dice lo
 *      que pasó y el foco queda en ese aviso. Con un pago directo vigente,
 *      Contabilidad le liga una factura y, registrada, la factura toma ese
 *      pago (décima vuelta).
 *   3c. La OC con boleta cuyo proveedor entregó factura (Logística la anexó):
 *      Cuentas por pagar dice «Llegó factura», muestra esa factura y no ofrece
 *      el pago directo; Adquisiciones la da por esperar su factura.
 *   3d. (décima vuelta) La OC con boleta que Tesorería pagó entera y a la que
 *      después llega factura: no se anula nada. Mientras Contabilidad no la
 *      registra, la tarjeta dice que la factura quedará pagada con ese pago, y
 *      Gerencia lo lee sin botones. Registrada por menos, la factura toma lo
 *      que le cabe: Tesorería recibe «Compra pagada de más», la tarjeta sale
 *      primero y pide la devolución. (undécima vuelta) «Anular» pregunta qué
 *      pasó: si el proveedor lo devolvió, no se anula, se registra la
 *      devolución con su constancia (tres toques, una devolución y su ingreso
 *      en la caja); la OC queda pagada por su factura, el aviso de lo pagado
 *      de más se da por leído y el pago ya no se anula mientras la devolución
 *      siga. Gerencia la ve sin botones. Anulada la devolución, vuelve lo
 *      pagado de más y su ingreso se anula.
 *   3e. Contabilidad registra a mano, con ceros y en minúsculas, la factura que
 *      Logística anexó: entra una vez, ligada sola a su OC y al anexo, y el
 *      desplegable ya no la ofrece.
 *   3f. (undécima vuelta, tercera pasada) La OC 6, pagada entera y sin
 *      factura: el proveedor devuelve S/ 61.50. La ventana pregunta si con lo
 *      que queda la OC queda pagada. Con «No», debe lo que falta y se paga
 *      aquí; anulada esa devolución, vuelve a estar pagada; registrada otra
 *      vez con «Sí» (cobró de más), queda pagada con S/ 300 sin pagarse otra
 *      vez, y la devolución lo dice. Nada manda a Logística a corregirla, pero
 *      puede: no por debajo de lo pagado, sí hasta lo pagado. La OC 7, pagada
 *      entera, con una factura que cubre una parte: la tarjeta dice lo que
 *      tomó y lo que tomará la que falta, y la devolución dice lo que queda
 *      para esa factura, no «nada pagado de más».
 *   3g. (duodécima vuelta, cuarta pasada) La OC 9, pagada entera, y
 *      después con la factura anexada: la ventana de la devolución no pregunta. Con ella
 *      abierta, Logística anula el anexo: la base pide la respuesta y la
 *      ventana la muestra sin recargar ni perder lo escrito, con una nota y no
 *      como error. Y la vuelta: Logística le anexa otra con la ventana abierta y
 *      el «Sí» elegido; la ventana quita la pregunta, y cerrada sin registrar,
 *      la tarjeta de atrás se repinta. Si lo que cambia con la ventana abierta
 *      es lo pagado (otro pago), la nota no inventa una factura: pide cerrarla
 *      para verla al día. La tarjeta solo ofrece anular la
 *      devolución y registrarla con «Sí» si anularla entra, y la ventana de
 *      anularla dice de cuánto tiene que ser la correcta; devuelto todo, dice
 *      que se paga de nuevo solo si el proveedor la vuelve a cobrar, a
 *      Tesorería y a Gerencia, sin «Saldo», al final de la lista, y
 *      Adquisiciones la da por devuelta.
 *   4. Logística adjunta a la OS su factura (tres toques, un documento, con el
 *      número en mayúsculas) y su contrato, y el archivo queda en
 *      storage.objects. Emite otra OS con su contrato desde «Nueva orden de
 *      servicio»: un archivo que no es PDF ni foto no deja emitir; con el PDF,
 *      tres toques dejan una OS y su contrato.
 *   5. Tesorería los ve en Pagos de servicio junto a la cuenta del proveedor,
 *      en la tarjeta y en la ventana de pago, y ya no le pide la factura.
 *   6. Gerencia ve la OC con boleta y la factura, con sus documentos y la cuenta
 *      del proveedor, sin el botón de pagar.
 *   7. En el teléfono, Cuentas por pagar no se ensancha.
 *
 * Siembra sus datos en la base del banco con un sufijo nuevo. Variables:
 * BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * BANCO_ARCHIVOS y el correo de cada cuenta si no es `<puesto>.local@metalwork.test`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'
import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ARCHIVOS = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
const cuenta = (puesto) => process.env[puesto.toUpperCase()] ?? `${puesto}.local@metalwork.test`
const CUENTAS = Object.fromEntries(['logistica', 'tesoreria', 'gerencia', 'contabilidad', 'requerimientos', 'almacen'].map((p) => [p, cuenta(p)]))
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

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
/**
 * Abre el desplegable que guarda una tarjeta cuando React ya hidrató la página.
 * Abrirlo antes cambia el `open` que trajo el servidor: `next dev` levanta su
 * aviso de hidratación, que también es un [role="dialog"], y la ventana de la
 * prueba deja de ser la única. Con la lista de Tesorería lenta (20 s con la base
 * recién arrancada) el toque llegaba antes que React.
 */
async function abrirPlegada(plegada) {
  if (!(await plegada.count())) return
  const d = plegada.first()
  await d.evaluate((el) => new Promise((listo) => {
    const mira = () => (Object.keys(el).some((k) => k.startsWith('__react')) ? listo() : setTimeout(mira, 50))
    mira()
  }))
  if (!(await d.evaluate((el) => el.open))) await d.locator('summary').click()
}

async function hasta(leer, cumple, ms = 15000) {
  const fin = Date.now() + ms
  let v = await leer()
  while (!cumple(v) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 250))
    v = await leer()
  }
  return v
}
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
)
const archivos = join(CAPTURAS, 'archivos-boleta-y-os')
mkdirSync(archivos, { recursive: true })
writeFileSync(join(archivos, 'voucher.pdf'), PDF)
writeFileSync(join(archivos, 'voucher-2.pdf'), PDF)
writeFileSync(join(archivos, 'factura-os.pdf'), PDF)
writeFileSync(join(archivos, 'contrato-os.pdf'), PDF)

// ---------------------------------------------------------------- siembra
// Sin cero adelante: la base normaliza «F001-012345» a «F001-12345» y el número no se encontraría.
const SUFIJO = String(100000 + (Date.now() % 900000))
const PROVEEDOR = `PROVEEDOR BOLETA ${SUFIJO}`
const CUENTA_PROVEEDOR = `1910${SUFIJO}0077`
const CAJA = `Banco boleta ${SUFIJO}`
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
const ids = Object.fromEntries((await consulta(`select correo, id from usuarios where correo = any($1)`, [Object.values(CUENTAS)])).map((f) => [f.correo, f.id]))
for (const [p, c] of Object.entries(CUENTAS)) if (!ids[c]) throw new Error(`Falta la cuenta de ${p} (${c}) en la base del banco.`)

/** Lo que hace la sesión de esa cuenta: los disparadores y las funciones leen el usuario de aquí. */
async function como(puesto) {
  const sub = puesto ? ids[CUENTAS[puesto]] : ''
  await consulta(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false),
                         set_config('request.jwt.claims', $2, false)`, [sub, puesto ? JSON.stringify({ sub, role: 'authenticated' }) : ''])
}
/** Un PDF subido por esa cuenta, en el disco del banco y en storage.objects, como lo deja Storage. */
async function subir(bucket, ruta, puesto) {
  const destino = join(ARCHIVOS, bucket, ruta)
  mkdirSync(dirname(destino), { recursive: true })
  writeFileSync(destino, PDF)
  await consulta(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ($1, $2, $3::uuid, $3::text, jsonb_build_object('mimetype', 'application/pdf', 'size', $4::bigint)) on conflict do nothing`,
    [bucket, ruta, ids[CUENTAS[puesto]], PDF.length],
  )
  return ruta
}
const objeto = async (bucket, ruta) => (await consulta(`select count(*)::int as n from storage.objects where bucket_id = $1 and name = $2`, [bucket, ruta ?? '']))[0].n

let ruc
while (!ruc) {
  const prefijo = `20${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
  ;[ruc] = await consulta(
    `select n from (select $1 || d as n from generate_series(0, 9) d) x
      where public.ruc_es_valido(n) and not exists (select 1 from proveedores p where p.numero_documento = n) limit 1`,
    [prefijo],
  )
}
const [{ id: proveedor }] = await consulta(
  `insert into proveedores (numero_documento, razon_social, direccion, telefono) values ($1, $2, 'Av. Argentina 421, Lima', '999 421 421') returning id`,
  [ruc.n, PROVEEDOR],
)
await consulta(
  `insert into proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular, moneda) values ($1, 'BCP', $2, $3, 'PEN')`,
  [proveedor, CUENTA_PROVEEDOR, PROVEEDOR],
)
const [{ id: caja }] = await consulta(
  `insert into cajas (nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
   values ($1, 'BANCO', 'BANCO DE PRUEBA', 'PEN', 10000, $2::date - 30, $3) returning id`,
  [CAJA, hoy, ids[CUENTAS.tesoreria]],
)
const [{ id: area }] = await consulta(`select id from areas where codigo = 'MTZ'`)
const [{ id: und }] = await consulta(`select id from unidades_medida where codigo = 'UND'`)
const [{ id: cat }] = await consulta(`select id from categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)
const [{ id: material }] = await consulta(
  `insert into materiales (codigo, descripcion, categoria_id, unidad_medida_id) values ($1, $2, $3, $4) returning id`,
  [`BOLETA-${SUFIJO}`, `Plancha LAF 2 mm 4x8 (${SUFIJO})`, cat, und],
)
const [{ id: rq }] = await consulta(`select gen_random_uuid() as id`)
await como('requerimientos')
await consulta(
  `select public.emitir_requerimiento($1, $2, 'PLA_SR_O4_1_26/21', $3, null,
     (select jsonb_agg(jsonb_build_object('descripcion', 'Insumo ' || n, 'cantidad', 3, 'unidad_medida_id', $4::text, 'categoria_id', $5::text))
        from generate_series(1, 9) n))`,
  [rq, area, `Prueba de la OC con boleta ${SUFIJO}`, und, cat],
)
await como('almacen')
await consulta(`select public.rq_marcar_sin_stock($1, 'No hay nada de esto')`, [rq])
// La 1 va con boleta y la 2 con factura: la de factura no entra en la lista de boletas.
// La 3, con boleta, se marca después como de antes de la migración: se dio por pagada fuera.
// La 4, con boleta, recibe después la factura del proveedor: se paga por ella.
// La 5, con boleta, se paga entera y después llega su factura (3d).
// La 6 y la 7, con boleta, se pagan enteras: el proveedor devuelve parte de la 6, y la 7 tiene una factura por una parte (3f).
// La 8, con boleta, pagada a cuenta, con una factura por una parte que se paga entera (3f).
// La 9, con boleta, se paga entera y Logística le anexa la factura; la anula con la ventana de la devolución abierta, y
// el proveedor termina devolviéndolo todo (3g).
await como('logistica')
const oc = []
for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
  const [{ id }] = await consulta(
    `select public.emitir_compra_del_requerimiento(gen_random_uuid(), $1, array[$2]::smallint[], $3, null,
       jsonb_build_array(jsonb_build_object('material_id', $4::text, 'cantidad', 3, 'precio', 120.50)), null, 'CONTADO', 0, 'PEN', $5) as id`,
    [rq, n, proveedor, material, n === 2],
  )
  oc.push(id)
}
// Logística adjunta la boleta que entregó el proveedor.
const [{ id: boleta }] = await consulta(`select gen_random_uuid() as id`)
await subir('documentos-compras', `compra/${oc[0]}/${boleta}.pdf`, 'logistica')
await consulta(
  `insert into documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento)
   values ($1, $2, 'COMPROBANTE', 'boleta.pdf', $3, 'application/pdf', $4, $5, $6)`,
  [boleta, oc[0], `compra/${oc[0]}/${boleta}.pdf`, PDF.length, ids[CUENTAS.logistica], `B001-${SUFIJO}`],
)
// El proveedor de la 4 entregó factura y Logística la anexó a la OC.
const [{ id: facturaAnexada }] = await consulta(`select gen_random_uuid() as id`)
await subir('documentos-compras', `compra/${oc[3]}/${facturaAnexada}.pdf`, 'logistica')
await consulta(
  `insert into documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision)
   values ($1, $2, 'FACTURA', 'factura.pdf', $3, 'application/pdf', $4, $5, $6, $7::date)`,
  [facturaAnexada, oc[3], `compra/${oc[3]}/${facturaAnexada}.pdf`, PDF.length, ids[CUENTAS.logistica], `F009-${SUFIJO}`, hoy],
)
await como('gerencia')
for (const id of oc) await consulta(`select public.aprobar_compra($1)`, [id])
// La factura de la OC 2, registrada por Contabilidad con su PDF.
const [{ id: factura }] = await consulta(`select gen_random_uuid() as id`)
const [{ total: totalFactura }] = await consulta(`select public.total_orden_compra($1)::float as total`, [oc[1]])
await como('contabilidad')
await consulta(
  `insert into adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, ruc_proveedor)
   values ($1, 'FACTURA_COMPRA', $2, $3, $5::date, $5::date, 'PEN', $4, 'CONTADO', $6)`,
  [factura, PROVEEDOR, `F001-${SUFIJO}`, totalFactura, hoy, ruc.n],
)
await consulta(`insert into adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id) values ($1, $2)`, [factura, oc[1]])
await subir('comprobantes-financieros', `adquisiciones/${factura}/comprobante.pdf`, 'contabilidad')
await consulta(`update adquisiciones set ruta_storage = $2, estado = 'REGISTRADA' where id = $1`, [factura, `adquisiciones/${factura}/comprobante.pdf`])
// Como la migración marcó las de antes al crear la columna: con los disparadores apagados.
await consulta('begin')
await consulta('set local session_replication_role = replica')
await consulta('update ordenes_compra_materiales set pago_en_tesoreria = false where id = $1', [oc[2]])
await consulta('commit')
await como('gerencia')
const [{ id: os }] = await consulta(
  `insert into ordenes_servicio (numero, proveedor_id, proveedor, descripcion, monto, moneda, codigo_interno, aprobacion, aprobado_por, aprobado_en, creado_por)
   values ($1, $2, $3, $4, 500, 'PEN', 'PLA_SR_O4_1_26/21', 'APROBADA', $5, now(), $6) returning id`,
  [`QA-OS-${SUFIJO}`, proveedor, PROVEEDOR, `Servicio de prueba (${SUFIJO})`, ids[CUENTAS.gerencia], ids[CUENTAS.logistica]],
)
await como(null)

const numeros = Object.fromEntries((await consulta(`select id, numero from ordenes_compra_materiales where id = any($1)`, [oc])).map((f) => [f.id, f.numero]))
const nombre = (id) => numeros[id] ?? 'OC sin número'
const NUMERO_OS = `QA-OS-${SUFIJO}`
const [{ total }] = await consulta(`select public.total_orden_compra($1)::float as total`, [oc[0]])
console.log(`Sembrado ${SUFIJO}: ${nombre(oc[0])} con boleta (S/ ${total}), ${nombre(oc[1])} con factura, ${nombre(oc[2])} con boleta de antes, ${nombre(oc[3])} con boleta y factura anexada, ${nombre(oc[4])} con boleta que se paga y después trae factura y ${NUMERO_OS}`)

/** Lo que Adquisiciones dice del pago de esa orden, leído con la sesión de Tesorería. */
async function pagoSegunAdquisiciones(id) {
  await base.query('begin')
  try {
    const sub = ids[CUENTAS.tesoreria]
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [sub, JSON.stringify({ sub, role: 'authenticated' })])
    await consulta('set local role authenticated')
    return (await consulta(`select pago from public.trazabilidad_de_compras() where id = $1`, [id]))[0]?.pago
  } finally {
    await base.query('rollback')
  }
}

// ---------------------------------------------------------------- navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []
// Mientras la prueba corta la subida a propósito, el navegador anota el corte en la consola.
let cortando = false

async function entrar(puesto, viewport = { width: 1280, height: 900 }) {
  const correo = CUENTAS[puesto]
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  pagina.on('console', (m) => {
    if (cortando && /net::ERR_FAILED|status of 504/.test(m.text())) return
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${puesto}: ${m.text().slice(0, 300)}`)
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  await pagina.waitForLoadState('networkidle')
  return { pagina, contexto }
}

/** Espera a que la ventana abierta se cierre (la acción salió bien) o muestre su error. */
async function esperarVentana(pagina) {
  const v = pagina.locator('[role="dialog"]')
  await Promise.race([
    v.waitFor({ state: 'hidden', timeout: 30000 }),
    v.locator('[role="alert"]').waitFor({ timeout: 30000 }),
  ]).catch(() => {})
  const error = limpio(await v.locator('[role="alert"]').textContent({ timeout: 500 }).catch(() => ''))
  await pagina.waitForLoadState('networkidle')
  return error
}
async function tresToques(boton) {
  await boton.click()
  await boton.click({ timeout: 1000 }).catch(() => {})
  await boton.click({ timeout: 1000 }).catch(() => {})
}

let pagoId
// ---------------------------------------------------------------- 1–3. Tesorería paga la OC con boleta
{
  const { pagina, contexto } = await entrar('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator('#compras-con-boleta')
  const fila = pagina.locator(`article#compra-${oc[0]}`)
  comprobar((await fila.count()) === 1, `la ${nombre(oc[0])} con boleta está en «OC con boleta por pagar»`)
  comprobar(!limpio(await tarjeta.innerText()).includes(nombre(oc[1])), `la ${nombre(oc[1])}, que va con factura, no está ahí`)
  const enFila = fila.locator('[data-para-pagar]')
  const textoFila = limpio(await enFila.innerText().catch(() => ''))
  console.log(`       la fila: ${textoFila}`)
  const enlaceOc = enFila.getByRole('link', { name: `PDF de la ${nombre(oc[0])}` })
  comprobar((await enlaceOc.count()) === 1 && (await enlaceOc.getAttribute('download')) === null, 'muestra el PDF de la OC, para verlo en el visor')
  comprobar((await enFila.getByRole('link', { name: `Boleta B001-${SUFIJO}` }).count()) === 1, 'y la boleta que adjuntó Logística')
  comprobar(textoFila.includes(CUENTA_PROVEEDOR) && textoFila.includes('BCP'), 'y la cuenta del proveedor para transferir')
  // La factura muestra lo mismo en su tarjeta, no solo dentro de la ventana de pago.
  const enFactura = limpio(await pagina.locator(`article#factura-${factura} [data-para-pagar]`).innerText().catch(() => ''))
  comprobar(enFactura.includes(`Factura F001-${SUFIJO}`) && enFactura.includes(`PDF de la ${nombre(oc[1])}`) && enFactura.includes(CUENTA_PROVEEDOR),
    `la tarjeta de la factura muestra la factura, el PDF de su OC y la cuenta («${enFactura}»)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-por-pagar.png'), fullPage: true })

  // 2. El PDF de la OC sale para Tesorería.
  const pdf = await pagina.request.get(`${BASE}/compras/${oc[0]}/pdf`)
  comprobar(pdf.status() === 200 && (pdf.headers()['content-type'] ?? '').includes('application/pdf'), `Tesorería descarga el PDF de la OC (${pdf.status()})`)

  await fila.locator(`[data-pagar-compra="${nombre(oc[0])}"]`).click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  const enVentana = limpio(await v.locator('[data-para-pagar]').innerText().catch(() => ''))
  comprobar(enVentana.includes(`PDF de la ${nombre(oc[0])}`) && enVentana.includes(`Boleta B001-${SUFIJO}`) && enVentana.includes(CUENTA_PROVEEDOR),
    'la ventana de pago muestra la OC, la boleta y la cuenta')
  comprobar(Number(await v.locator('input[name="monto"]').inputValue()) === total, `propone el saldo: S/ ${total}`)
  await v.locator('input[name="operacion"]').fill(`OP-${SUFIJO}`)
  await v.locator('input[name="comprobante"]').fill(`b001-${SUFIJO}`)
  const valor = await v.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value')
  await v.locator('select[name="caja_id"]').selectOption(valor)
  await v.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
  await tresToques(v.getByRole('button', { name: 'Registrar el pago' }))
  const error = await esperarVentana(pagina)
  comprobar(!error, `registra el pago${error ? ` (dijo «${error}»)` : ''}`)
  const pagos = await hasta(
    () => consulta(`select id, monto::float as monto, cancela, comprobante_proveedor, archivo_ruta from pagos_orden_compra where orden_compra_id = $1`, [oc[0]]),
    (r) => r.length > 0,
  )
  pagoId = pagos[0]?.id
  comprobar(pagos.length === 1, `tres toques dejan un pago (${pagos.length})`)
  comprobar(pagos[0]?.monto === total && pagos[0]?.cancela && pagos[0]?.comprobante_proveedor === `B001-${SUFIJO}`,
    'por el total, cancela la OC y con la boleta en mayúsculas')
  comprobar((await objeto('pagos-compras', pagos[0]?.archivo_ruta)) === 1, 'el voucher está en storage.objects')
  const egresos = await consulta(`select tipo, monto::float as monto, caja_id from movimientos_caja where origen = 'PAGO_ORDEN_COMPRA' and origen_id = $1`, [pagoId])
  comprobar(egresos.length === 1 && egresos[0].tipo === 'EGRESO' && egresos[0].monto === total && egresos[0].caja_id === caja,
    'y un egreso por el total en la cuenta elegida')
  comprobar((await pagoSegunAdquisiciones(oc[0])) === 'PAGADA', 'Adquisiciones la da por pagada')

  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const pagada = pagina.locator(`article#compra-${oc[0]}`)
  // Va al desplegable «OC con boleta pagadas», que está cerrado: innerText no lee lo que no se ve.
  comprobar(limpio(await pagada.textContent().catch(() => '')).includes('Pagada'), 'la OC sale como pagada')
  comprobar((await pagada.locator('[data-pagar-compra]').count()) === 0, 'sin el botón de pagar')
  // Tesorería abre en «Por pagar»: la pagada se busca por su nombre.
  await pagina.goto(`${BASE}/adquisiciones?q=${encodeURIComponent(nombre(oc[0]))}`, { waitUntil: 'networkidle' })
  const enAdq = limpio(await pagina.locator(`tbody tr[data-orden="${nombre(oc[0])}"]`).innerText().catch(() => ''))
  comprobar(enAdq.includes('Pagada'), `en Adquisiciones también: «${enAdq.slice(0, 160)}»`)

  // 3. Anular el pago.
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const detalles = pagina.locator('details', { has: pagina.locator(`article#compra-${oc[0]}`) })
  await abrirPlegada(detalles)
  await pagina.locator(`[data-anular-pago-compra="${pagoId}"]`).click()
  await v.waitFor()
  // Primero pregunta qué pasó (undécima vuelta): el motivo sale solo con «No salió».
  comprobar((await v.locator('textarea[name="motivo"]').count()) === 0, 'la ventana «Anular el pago» pregunta primero qué pasó, sin pedir el motivo')
  await v.locator('input[name="que_paso"][value="no_salio"]').check()
  comprobar((await v.locator('textarea[name="motivo"]').count()) === 1, 'con «No salió» pide el motivo')
  await v.locator('textarea[name="motivo"]').fill('Se registró con el voucher de otra compra')
  await v.getByRole('button', { name: 'Anular' }).click()
  const errorAnular = await esperarVentana(pagina)
  comprobar(!errorAnular, `anula el pago${errorAnular ? ` (dijo «${errorAnular}»)` : ''}`)
  const avisoAnular = limpio(await hasta(() => pagina.locator('p.sr-only[role="status"]').first().textContent().catch(() => ''), (t) => Boolean(t), 5000))
  comprobar(avisoAnular.includes('a la OC le quedan') && avisoAnular.includes(String(total)),
    `el aviso dice lo que le queda por pagar: «${avisoAnular}»`)
  const [anulado] = await hasta(() => consulta(`select anulado_en from pagos_orden_compra where id = $1`, [pagoId]), (r) => r[0]?.anulado_en)
  const [egreso] = await consulta(`select anulado_en from movimientos_caja where origen = 'PAGO_ORDEN_COMPRA' and origen_id = $1`, [pagoId])
  comprobar(Boolean(anulado?.anulado_en) && Boolean(egreso?.anulado_en), 'el pago queda anulado y su egreso también')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`article#compra-${oc[0]} [data-pagar-compra]`).count()) === 1, 'la OC vuelve a pedir su pago')
  comprobar((await pagoSegunAdquisiciones(oc[0])) === 'POR_PAGAR', 'y Adquisiciones la vuelve a dar por pagar')
  await contexto.close()
}

// ---------------------------------------------------------------- 3a. El pago cuya respuesta se pierde
// Tesorería paga a cuenta la misma OC y las dos respuestas de la acción se
// pierden (el pago entra): la ventana dice que no llegó. Vuelve a pulsar desde
// la misma ventana, como hace la gente: la pantalla sube el voucher a otra ruta,
// y la base ya no da por pagado ese envío con otro voucher (migración
// 20261022177000): lo dice, y el voucher nuevo, que ninguna fila nombra, se
// quita. Un pago, un egreso y ningún voucher suelto. Queda a cuenta: Gerencia y
// el teléfono (6 y 7) siguen viendo su botón de pagar. En el teléfono, que es donde el
// botón quedaba bajo el borde de la hoja tras el rechazo (undécima pasada).
{
  const { pagina, contexto } = await entrar('tesoreria', { width: 390, height: 844 })
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const antes = (await consulta(`select id from pagos_orden_compra where orden_compra_id = $1`, [oc[0]])).map((p) => p.id)
  const laTarjeta = () => pagina.locator(`article#compra-${oc[0]}`).innerText().then(limpio).catch(() => '')
  const tarjetaAntes = await laTarjeta()
  await pagina.locator(`article#compra-${oc[0]} [data-pagar-compra]`).click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  await v.locator('input[name="monto"]').fill('50')
  await v.locator('select[name="cancela"]').selectOption('no')
  const valor = await v.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value')
  await v.locator('select[name="caja_id"]').selectOption(valor)
  await v.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
  const cortes = { acciones: 0 }
  cortando = true
  await pagina.route('**/*', async (r) => {
    const q = r.request()
    if (q.method() === 'POST' && q.headers()['next-action'] && (q.postData() ?? '').includes(oc[0]) && ++cortes.acciones <= 2) {
      await r.fetch().catch(() => {})
      return r.abort('failed')
    }
    return r.continue()
  })
  const boton = v.getByRole('button', { name: 'Registrar el pago' })
  const aviso = () => v.locator('[role="alert"]').textContent().catch(() => '')
  await boton.click()
  const primera = limpio(await hasta(aviso, (t) => /respuesta/.test(t ?? ''), 30000))
  // Tras el rechazo, el cursor en el aviso y el botón entero a la vista (undécima pasada: quedaba en la página).
  const alRechazo = () => pagina.evaluate(() => {
    const ventana = document.querySelector('[role="dialog"]:not([data-nextjs-dialog])')
    const aviso = ventana?.querySelector('[role="alert"]')
    const boton = [...(ventana?.querySelectorAll('button[type=submit]') ?? [])].find((b) => b.textContent.trim() === 'Registrar el pago')
    const r = boton?.getBoundingClientRect()
    return { cursor: document.activeElement === aviso, boton: Boolean(r && r.top >= 0 && r.bottom <= innerHeight) }
  })
  const trasLaPrimera = await hasta(alRechazo, (e) => e.cursor && e.boton, 5000)
  await pagina.unrouteAll({ behavior: 'ignoreErrors' })
  await boton.click()
  const segunda = limpio(await hasta(aviso, (t) => /ya quedó registrado/.test(t ?? ''), 30000))
  cortando = false
  // Ya entró: el aviso sin rojo, sin «Registrar el pago», solo «Cerrar», y la
  // ventana sigue ahí hasta que la persona la cierra. La decimotercera pasada
  // la vio irse sola a los 3 s, sin dejar leer el aviso, cuando el pago
  // cancelaba y la tarjeta ya no pintaba el botón que la abrió.
  await pagina.waitForTimeout(4000)
  const yaEntro = {
    neutro: (await v.locator('[data-ya-entro]').count()) === 1,
    sinEnviar: (await v.getByRole('button', { name: 'Registrar el pago' }).count()) === 0,
    cerrar: await v.getByRole('button', { name: 'Cerrar' }).filter({ hasText: 'Cerrar' }).isVisible(),
    // Lo cambiado no se guardó: los campos quedan trabados (la decimocuarta los vio editables y el archivo invitando a cambiarlo).
    trabados: (await v.locator('input[name="monto"]').isDisabled()) && (await v.locator('input[name="archivo"]').isDisabled()),
  }
  comprobar(Object.values(yaEntro).every(Boolean), `ya entró: aviso sin rojo, campos trabados y solo «Cerrar», a la vista 4 s después (${JSON.stringify(yaEntro)})`)
  const pagos = await consulta(`select id, monto::float as monto from pagos_orden_compra where orden_compra_id = $1 and not (id = any($2::uuid[]))`, [oc[0], antes])
  const sueltos = await hasta(
    () => consulta(`select o.name from storage.objects o where o.bucket_id = 'pagos-compras' and o.name like $1
                      and not exists (select 1 from pagos_orden_compra p where p.archivo_ruta = o.name)
                      and not exists (select 1 from devoluciones_orden_compra d where d.archivo_ruta = o.name)`, [`${oc[0]}/%`]),
    (r) => r.length === 0,
  )
  const [{ n: egresos }] = pagos.length === 1
    ? await consulta(`select count(*)::int as n from movimientos_caja where origen = 'PAGO_ORDEN_COMPRA' and origen_id = $1`, [pagos[0].id])
    : [{ n: -1 }]
  comprobar(/No llegó la respuesta/.test(primera) && segunda.includes('Este pago ya quedó registrado la primera vez que lo enviaste. Si cambiaste algo después, no se guardó: al cerrar, la pantalla muestra lo que quedó.')
    && pagos.length === 1 && pagos[0].monto === 50 && egresos === 1 && sueltos.length === 0,
    `el pago cuya respuesta se perdió no entra dos veces y el aviso no habla de otro voucher: «${primera}» → «${segunda}» (${pagos.length} pago, ${egresos} egreso, ${sueltos.length} vouchers sueltos)`)
  comprobar(trasLaPrimera?.cursor && trasLaPrimera?.boton, `tras el rechazo, el cursor en el aviso y «Registrar el pago» a la vista (${JSON.stringify(trasLaPrimera)})`)
  // Al cerrar, la tarjeta de atrás se pone al día sin recargar (la duodécima la
  // vio seguir en el saldo de antes: se volvía a pagar desde ella y entraban
  // dos), y la ventana se vuelve a abrir limpia para pagar el saldo (la
  // decimotercera la vio volver con el «ya quedó» y sin botón).
  await v.getByRole('button', { name: 'Cerrar' }).filter({ hasText: 'Cerrar' }).click()
  const tarjetaDespues = await hasta(laTarjeta, (t) => t !== tarjetaAntes, 15000)
  await pagina.locator(`article#compra-${oc[0]} [data-pagar-compra]`).click()
  await v.waitFor()
  const deNuevo = {
    sinAviso: (await v.locator('[data-ya-entro], [role="alert"]').count()) === 0,
    conBoton: await v.getByRole('button', { name: 'Registrar el pago' }).isVisible(),
  }
  comprobar(tarjetaDespues !== tarjetaAntes && Object.values(deNuevo).every(Boolean),
    `al cerrar, la tarjeta al día y la ventana se abre otra vez limpia (${JSON.stringify(deNuevo)}; «${tarjetaAntes.slice(0, 80)}» → «${tarjetaDespues.slice(0, 80)}»)`)
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await contexto.close()
}

// ---------------------------------------------------------------- 3a'. El voucher que Storage guardó sin contestar
// Storage guarda el voucher y al navegador le llega un 504 de la pasarela. La
// ruta era nueva y nadie la vuelve a usar: la pantalla lo quita en el acto, y
// el segundo intento, a otra ruta, entra. Un pago y ningún voucher suelto
// (undécima pasada: el primero quedaba suelto aunque el segundo entrara).
{
  const { pagina, contexto } = await entrar('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const antes = (await consulta(`select id from pagos_orden_compra where orden_compra_id = $1`, [oc[0]])).map((p) => p.id)
  await pagina.locator(`article#compra-${oc[0]} [data-pagar-compra]`).click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  await v.locator('input[name="monto"]').fill('25')
  await v.locator('select[name="cancela"]').selectOption('no')
  const valor = await v.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value')
  await v.locator('select[name="caja_id"]').selectOption(valor)
  await v.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
  const guardados = []
  await pagina.route(`**/storage/v1/object/pagos-compras/${oc[0]}/**`, async (r) => {
    if (r.request().method() !== 'POST' || guardados.length) return r.continue()
    guardados.push(new URL(r.request().url()).pathname.split('/pagos-compras/')[1])
    await r.fetch().catch(() => {})
    return r.fulfill({ status: 504, contentType: 'text/html', body: '<html><body>504 Gateway Time-out</body></html>' })
  })
  const boton = v.getByRole('button', { name: 'Registrar el pago' })
  const aviso = () => v.locator('[role="alert"]').textContent().catch(() => '')
  cortando = true
  await boton.click()
  const primera = limpio(await hasta(aviso, (t) => /No se pudo subir/.test(t ?? ''), 30000))
  cortando = false
  const quitado = guardados.length === 1 && (await hasta(
    () => consulta(`select 1 from storage.objects where bucket_id = 'pagos-compras' and name = $1`, [decodeURIComponent(guardados[0])]),
    (r) => r.length === 0,
  )).length === 0
  await boton.click()
  const entro = await hasta(() => v.count(), (n) => n === 0, 30000)
  const pagos = await consulta(`select id, monto::float as monto from pagos_orden_compra where orden_compra_id = $1 and not (id = any($2::uuid[]))`, [oc[0], antes])
  const sueltos = await consulta(`select o.name from storage.objects o where o.bucket_id = 'pagos-compras' and o.name like $1
                                    and not exists (select 1 from pagos_orden_compra p where p.archivo_ruta = o.name)
                                    and not exists (select 1 from devoluciones_orden_compra d where d.archivo_ruta = o.name)`, [`${oc[0]}/%`])
  comprobar(guardados.length === 1 && quitado && entro === 0 && pagos.length === 1 && pagos[0].monto === 25 && sueltos.length === 0,
    `el voucher que Storage guardó con un 504 se quita en el acto y el segundo intento entra: «${primera}» (${guardados.length} cortado, ${quitado ? 'quitado' : 'sigue ahí'}, ${pagos.length} pago, ${sueltos.length} sueltos)`)
  await pagina.unrouteAll({ behavior: 'ignoreErrors' })
  await contexto.close()
}

// ---------------------------------------------------------------- 3a''. Cancelar tras «No llegó la respuesta»
// La decimocuarta pasada pagó a cuenta, perdió las dos respuestas, canceló y
// volvió a abrir: la tarjeta seguía en el saldo de antes, la ventana traía otro
// id y el mismo pago entró dos veces. Ahora la tarjeta se pone al día al
// cerrar, y el id se conserva hasta saber cómo terminó. Al volver a abrir, la
// ventana pregunta a la base si aquel pago entró: si entró, lo dice con su
// importe y el siguiente lleva otro id (decimosexta pasada); si ni llegó, sigue
// el mismo y entra una vez. Y el «ya quedó» que llega con la ventana ya cerrada
// (se canceló mientras se enviaba) no se queda guardado: la ventana siguiente
// abre limpia, con su botón y otro id.
{
  const { pagina, contexto } = await entrar('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const antes = (await consulta(`select id from pagos_orden_compra where orden_compra_id = $1`, [oc[0]])).map((p) => p.id)
  const nuevos = () => consulta(`select monto::float as monto from pagos_orden_compra where orden_compra_id = $1 and anulado_en is null
                                   and not (id = any($2::uuid[])) order by creado_en`, [oc[0], antes]).then((r) => r.map((p) => p.monto))
  const laTarjeta = () => pagina.locator(`article#compra-${oc[0]}`).innerText().then(limpio).catch(() => '')
  const v = pagina.locator('[role="dialog"]')
  const aviso = () => v.locator('[role="alert"]').textContent().catch(() => '')
  const valor = await (async () => {
    await pagina.locator(`article#compra-${oc[0]} [data-pagar-compra]`).click()
    await v.waitFor()
    return v.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value')
  })()
  const llenar = async (monto, voucher = 'voucher.pdf') => {
    await v.locator('input[name="monto"]').fill(monto)
    await v.locator('select[name="cancela"]').selectOption('no')
    await v.locator('select[name="caja_id"]').selectOption(valor)
    await v.locator('input[name="archivo"]').setInputFiles(join(archivos, voucher))
  }
  const abrir = async () => {
    await pagina.locator(`article#compra-${oc[0]} [data-pagar-compra]`).click()
    await v.waitFor()
  }
  // El servidor contesta, pero al navegador no le llega: `quedan` respuestas cortadas; `demora` ms antes de entregar la siguiente.
  // `pedidas` cuenta los envíos que salieron, y `refrescos` las puestas al día terminadas: se espera a lo que
  // pasó, no un tiempo fijo (la decimosexta pasada pidió quitar las esperas fijas).
  // `sinLlegar` corta antes de que el envío llegue al servidor; `consultas` cuenta las preguntas de la ventana al abrirse.
  const corte = { quedan: 0, sinLlegar: 0, demora: 0, entregadas: 0, pedidas: 0, refrescos: 0, refrescosAlEntregar: 0, consultas: 0, contestacion: '' }
  pagina.on('requestfinished', async (q) => {
    if (q.method() === 'GET' && q.headers()['rsc'] && !q.headers()['next-router-prefetch']) corte.refrescos++
    if (q.method() === 'POST' && q.headers()['next-action'] && (q.postData() ?? '').includes('"pago_compra"')) {
      // Lo que contestó la base, para no dar por buena una ventana que todavía no recibió la respuesta.
      corte.contestacion = (await (await q.response())?.text().catch(() => '')) ?? ''
      corte.consultas++
    }
  })
  await pagina.route('**/*', async (r) => {
    const q = r.request()
    if (q.method() !== 'POST' || !q.headers()['next-action'] || !(q.postData() ?? '').includes(oc[0])) return r.continue()
    corte.pedidas++
    if (corte.sinLlegar > 0) {
      corte.sinLlegar--
      return r.abort('failed')
    }
    const respuesta = await r.fetch().catch(() => null)
    if (corte.quedan > 0) {
      corte.quedan--
      return r.abort('failed')
    }
    if (corte.demora) await new Promise((listo) => setTimeout(listo, corte.demora))
    corte.entregadas++
    corte.refrescosAlEntregar = corte.refrescos
    return respuesta ? r.fulfill({ response: respuesta }) : r.abort('failed')
  })
  // La respuesta tardía ya llegó y la pantalla se puso al día con ella.
  const trasLaTardia = async () => {
    await hasta(() => corte.refrescos - corte.refrescosAlEntregar, (n) => n > 0, 30000)
  }

  // 1. S/ 20 a cuenta, sin respuesta; «Cancelar» y la tarjeta se pone al día.
  await llenar('20')
  const tarjetaAntes = await laTarjeta()
  corte.quedan = 2
  cortando = true
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  const sinRespuesta = limpio(await hasta(aviso, (t) => /respuesta/.test(t ?? ''), 30000))
  await v.getByRole('button', { name: 'Cancelar' }).click()
  const tarjetaDespues = await hasta(laTarjeta, (t) => t !== tarjetaAntes, 15000)
  comprobar(/No llegó la respuesta/.test(sinRespuesta) && tarjetaDespues !== tarjetaAntes && (await nuevos()).join() === '20',
    `sin respuesta y «Cancelar»: la tarjeta se pone al día con el pago que sí entró («${tarjetaAntes.slice(0, 60)}» → «${tarjetaDespues.slice(0, 60)}»)`)

  // 2. Abre otra vez: limpia, y la ventana dice que aquel pago sí quedó, con su importe.
  await abrir()
  const limpia = (await v.locator('[role="alert"]').count()) === 0 && (await v.getByRole('button', { name: 'Registrar el pago' }).isVisible())
  const nota = limpio(await hasta(() => v.locator('[data-envio-anterior]').textContent().catch(() => ''), (t) => /sí quedó/.test(t ?? ''), 15000))
  const enLaRegion = await v.locator('[aria-live="polite"] [data-envio-anterior]').count()
  comprobar(limpia && /^El pago que enviaste antes sí quedó: S\/ 20\.00 del \d\d\/\d\d\/\d{4}\. Lo que registres ahora será otro\.$/.test(nota)
    && enLaRegion === 1 && (await nuevos()).join() === '20',
    `al volver a abrir, la ventana sale limpia y dice que aquel pago quedó, en una región que se anuncia («${nota}», pagos ${(await nuevos()).join(', ')})`)

  // 3. En esa misma ventana, el pago siguiente lleva otro id: S/ 5 entran.
  await llenar('5', 'voucher-2.pdf')
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(() => v.count(), (n) => n === 0, 30000)
  comprobar((await nuevos()).join() === '20,5', `el pago siguiente entra con otro id, sin decir «ya quedó» (pagos ${(await nuevos()).join(', ')})`)

  // 4. S/ 7 sin respuesta; con otro importe se envía otra vez y se cancela antes
  // de que llegue el «ya quedó» (la respuesta tarda 3 s).
  await abrir()
  await llenar('7')
  corte.quedan = 2
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(aviso, (t) => /respuesta/.test(t ?? ''), 30000)
  corte.demora = 3000
  await llenar('8', 'voucher-2.pdf')
  const entregadas = corte.entregadas
  const pedidas = corte.pedidas
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(() => corte.pedidas, (n) => n > pedidas, 30000)
  await v.getByRole('button', { name: 'Cancelar' }).click()
  // Se vuelve a abrir cuando la respuesta ya llegó, con la ventana cerrada.
  await hasta(() => corte.entregadas, (n) => n > entregadas, 30000)
  await trasLaTardia()
  corte.demora = 0
  cortando = false
  await abrir()
  const trasCerrar = {
    sinAviso: (await v.locator('[role="alert"]').count()) === 0,
    conBoton: await v.getByRole('button', { name: 'Registrar el pago' }).isVisible(),
  }
  await llenar('9', 'voucher-2.pdf')
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(() => v.count(), (n) => n === 0, 30000)
  const al9 = await nuevos()
  comprobar(Object.values(trasCerrar).every(Boolean) && al9.join() === '20,5,7,9',
    `el «ya quedó» que llega con la ventana cerrada no la traba: abre limpia y el pago siguiente entra con otro id (${JSON.stringify(trasCerrar)}; pagos ${al9.join(', ')})`)

  // 5. Lo mismo, pero se vuelve a abrir y se escribe otro importe ANTES de que
  // llegue el «ya quedó» (tarda 4 s) y de que la pantalla se ponga al día: la
  // ventana nueva no se traba, no se queda sin id y no pierde lo escrito.
  await abrir()
  await llenar('11')
  corte.quedan = 2
  cortando = true
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(aviso, (t) => /respuesta/.test(t ?? ''), 30000)
  corte.demora = 4000
  await llenar('12', 'voucher-2.pdf')
  const antesDel12 = corte.entregadas
  const pedidasDel12 = corte.pedidas
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(() => corte.pedidas, (n) => n > pedidasDel12, 30000)
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await abrir()
  await llenar('13', 'voucher-2.pdf')
  await hasta(() => corte.entregadas, (n) => n > antesDel12, 30000)
  corte.demora = 0
  cortando = false
  await trasLaTardia()
  const conLaNueva = {
    sinAviso: (await v.locator('[role="alert"]').count()) === 0,
    monto: await v.locator('input[name="monto"]').inputValue(),
    habilitado: await v.locator('input[name="monto"]').isEnabled(),
  }
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(() => v.count(), (n) => n === 0, 30000)
  const dijo = (await v.count()) ? limpio(await aviso()) : ''
  const al13 = await nuevos()
  comprobar(conLaNueva.sinAviso && conLaNueva.monto === '13' && conLaNueva.habilitado && al13.join() === '20,5,7,9,11,13',
    `el «ya quedó» que llega con otra ventana abierta no la traba ni le borra lo escrito, y su pago entra con otro id (${JSON.stringify(conLaNueva)}; pagos ${al13.join(', ')}${dijo ? `; dijo «${dijo}»` : ''})`)
  // 6. Contraprueba: si el envío ni llegó a la base, al volver a abrir no hay nada que decir, sigue el mismo id y el pago entra una vez.
  await abrir()
  await llenar('14')
  corte.sinLlegar = 2
  cortando = true
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(aviso, (t) => /respuesta/.test(t ?? ''), 30000)
  await v.getByRole('button', { name: 'Cancelar' }).click()
  corte.sinLlegar = 0
  cortando = false
  const consultasAntes = corte.consultas
  await abrir()
  await hasta(() => corte.consultas, (n) => n > consultasAntes, 15000)
  // La base contestó que no entró, y la ventana ya pintó lo que sigue a esa respuesta (dos cuadros después).
  const contesto = corte.contestacion
  await pagina.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(() => listo()))))
  const sinNota = !/sí quedó/.test(contesto) && (await v.locator('[data-envio-anterior]').count()) === 0
  await llenar('14', 'voucher-2.pdf')
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(() => v.count(), (n) => n === 0, 30000)
  const al14 = await nuevos()
  comprobar(sinNota && al14.join() === '20,5,7,9,11,13,14',
    `si el pago ni llegó, la ventana pregunta, no dice nada y el pago entra una vez (nota: ${!sinNota}; la base: «${contesto.slice(-60)}»; pagos ${al14.join(', ')})`)
  const sueltos = await consulta(`select o.name from storage.objects o where o.bucket_id = 'pagos-compras' and o.name like $1
                                    and not exists (select 1 from pagos_orden_compra p where p.archivo_ruta = o.name)
                                    and not exists (select 1 from devoluciones_orden_compra d where d.archivo_ruta = o.name)`, [`${oc[0]}/%`])
  comprobar(sueltos.length === 0, `y ningún voucher suelto (${sueltos.length})`)
  await pagina.unrouteAll({ behavior: 'ignoreErrors' })
  await contexto.close()
}

// ---------------------------------------------------------------- 3a'''. Entra otra cuenta mientras sube el voucher
// La vigesimosexta pasada pagó con el voucher a medio subir y, en otra pestaña,
// entró Logística: la cadena se cortaba sin anotar y la ventana seguía llena,
// sin decir nada, con el cursor en la página. Ahora dice que no se guardó, el
// cursor va a ese aviso al volver la cuenta, y el voucher, que nadie nombra, se
// quita entonces (con la sesión de Logística, Storage no lo deja quitar).
{
  const { pagina, contexto } = await entrar('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const [{ desde }] = await consulta(`select now() as desde`)
  const antes = (await consulta(`select id from pagos_orden_compra where orden_compra_id = $1`, [oc[0]])).map((p) => p.id)
  const v = pagina.locator('[role="dialog"]', { has: pagina.locator('input[name="operacion"]') })
  await pagina.locator(`article#compra-${oc[0]} [data-pagar-compra]`).click()
  await v.waitFor()
  await v.locator('input[name="monto"]').fill('15')
  await v.locator('select[name="cancela"]').selectOption('no')
  const valor = await v.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value')
  await v.locator('select[name="caja_id"]').selectOption(valor)
  await v.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
  const retenida = { n: 0, soltar: null }
  await pagina.route(`**/storage/v1/object/pagos-compras/${oc[0]}/**`, async (r) => {
    if (r.request().method() !== 'POST' || retenida.n) return r.continue()
    retenida.n++
    await new Promise((listo) => (retenida.soltar = listo))
    return r.continue()
  })
  /** En otra pestaña del mismo navegador se cierra la sesión y entra `puesto`: la sesión es de todas. */
  const enOtraPestana = async (puesto) => {
    const otra = esperarReactAlNavegar(await contexto.newPage())
    await otra.goto(`${BASE}/`, { waitUntil: 'networkidle' })
    await Promise.all([
      otra.waitForURL((u) => u.pathname.startsWith('/ingresar'), { timeout: 30000 }),
      otra.evaluate(() => document.querySelector('form[action="/auth/salir"]')?.requestSubmit()),
    ])
    await otra.waitForLoadState('networkidle')
    await otra.fill('input[type="email"]', CUENTAS[puesto])
    await otra.fill('input[type="password"]', CLAVE)
    await Promise.all([
      otra.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
      otra.click('button[type="submit"]'),
    ])
    await otra.waitForLoadState('networkidle')
    await otra.close()
  }
  const trabada = () => pagina.locator('dialog[data-traba-otra-cuenta]').evaluate((d) => d.open).catch(() => false)
  const vouchers = () => consulta(`select name from storage.objects where bucket_id = 'pagos-compras' and name like $1 and created_at >= $2`, [`${oc[0]}/%`, desde])
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(() => retenida.n, (n) => n === 1)
  await enOtraPestana('logistica')
  const conTraba = await hasta(trabada, Boolean, 10000)
  retenida.soltar()
  const dijo = limpio(await hasta(() => v.locator('[role="alert"]').textContent().catch(() => ''), (t) => /No se guardó/.test(t ?? ''), 15000))
  await pagina.waitForTimeout(1500)
  const subido = await vouchers()
  const pagosConTraba = await consulta(`select id from pagos_orden_compra where orden_compra_id = $1 and not (id = any($2::uuid[]))`, [oc[0], antes])
  await enOtraPestana('tesoreria')
  const destrabada = await hasta(() => trabada().then((t) => !t), Boolean, 10000)
  const cursor = await hasta(
    () => pagina.evaluate(() => (document.activeElement?.textContent ?? '').replace(/\s+/g, ' ').trim()),
    (t) => t.startsWith('No se guardó'), 8000,
  )
  const alVolver = await hasta(vouchers, (r) => r.length === 0)
  const sigueLlena = (await v.locator('input[name="monto"]').inputValue()) === '15' && (await v.getByRole('button', { name: 'Registrar el pago' }).isEnabled())
  comprobar(conTraba && dijo === 'No se guardó: en otra pestaña entró otra cuenta. Cuando vuelva la tuya, vuelve a enviarlo.' && pagosConTraba.length === 0
      && subido.length === 1 && destrabada && cursor.startsWith('No se guardó') && alVolver.length === 0 && sigueLlena,
    `entra Logística mientras sube el voucher: no se paga, la ventana lo dice y al volver Tesorería el cursor va al aviso y el voucher se quita («${dijo}»; ${pagosConTraba.length} pagos; voucher ${subido.length} con la traba → ${alVolver.length} al volver; cursor «${cursor.slice(0, 30)}»; llena ${sigueLlena})`)
  // Ya de vuelta, el mismo envío entra una vez.
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await hasta(() => v.count(), (n) => n === 0, 30000)
  const pagos = await consulta(`select monto::float as monto from pagos_orden_compra where orden_compra_id = $1 and not (id = any($2::uuid[]))`, [oc[0], antes])
  comprobar(pagos.length === 1 && pagos[0].monto === 15, `de vuelta, «Registrar el pago» lo envía y entra una vez (${pagos.map((p) => p.monto).join(', ')})`)
  await pagina.unrouteAll({ behavior: 'ignoreErrors' })
  await contexto.close()
}

// ---------------------------------------------------------------- 3b. La OC con boleta de antes que no se pagó
{
  const { pagina, contexto } = await entrar('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`article#compra-${oc[2]}`).count()) === 0, `la ${nombre(oc[2])}, de antes, no está en Cuentas por pagar`)
  await pagina.goto(`${BASE}/adquisiciones?q=${encodeURIComponent(nombre(oc[2]))}`, { waitUntil: 'networkidle' })
  const fila = pagina.locator(`tbody tr[data-orden="${nombre(oc[2])}"]`)
  comprobar(limpio(await fila.textContent().catch(() => '')).includes('Pago fuera del sistema'), 'Adquisiciones la da por pagada fuera del sistema')
  const boton = fila.locator(`[data-pasar-compra="${oc[2]}"]`)
  comprobar((await boton.count()) === 1, 'y a Tesorería le ofrece «No se pagó»')
  await boton.click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  comprobar(limpio(await v.textContent()).includes('No vuelve atrás'), 'la ventana avisa que no vuelve atrás')
  await tresToques(v.getByRole('button', { name: 'Pasar a Cuentas por pagar' }))
  const error = await esperarVentana(pagina)
  comprobar(!error, `la pasa a Cuentas por pagar${error ? ` (dijo «${error}»)` : ''}`)
  const [marca] = await hasta(() => consulta('select pago_en_tesoreria from ordenes_compra_materiales where id = $1', [oc[2]]), (r) => r[0]?.pago_en_tesoreria)
  comprobar(marca?.pago_en_tesoreria === true, 'la OC queda para que Tesorería la pague')
  const [{ n: auditadas }] = await consulta(
    `select count(*)::int as n from audit_log where tabla = 'ordenes_compra_materiales' and registro_id = $1 and accion = 'UPDATE' and usuario_id = $2`,
    [oc[2], ids[CUENTAS.tesoreria]],
  )
  comprobar(auditadas === 1, `tres toques, un cambio en la auditoría, con quién lo hizo (${auditadas})`)
  const enAdq = await hasta(
    async () => limpio(await pagina.locator(`tbody tr[data-orden="${nombre(oc[2])}"]`).textContent().catch(() => '')),
    (t) => t.includes('Por pagar'),
  )
  comprobar(enAdq.includes('Por pagar') && enAdq.includes('Pagar en Cuentas por pagar') && !enAdq.includes('No se pagó'),
    `la fila la da por pagar y lleva a pagarla: «${enAdq.slice(0, 200)}»`)
  comprobar(enAdq.includes('pasó a Cuentas por pagar'), 'y dice lo que pasó')
  const foco = await hasta(() => pagina.evaluate(() => [document.activeElement?.getAttribute('role'), document.activeElement?.textContent ?? '']), ([r]) => r === 'status', 5000)
  comprobar(foco[0] === 'status' && foco[1].includes('pasó a Cuentas por pagar'), `el foco queda en ese aviso, no en la página (${foco[0] ?? 'body'})`)
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`article#compra-${oc[2]} [data-pagar-compra]`).count()) === 1, 'y en Cuentas por pagar ya pide su pago')
  await contexto.close()

  // El otro camino: con un pago directo vigente, Contabilidad le liga una factura y, registrada, toma ese pago.
  await como('tesoreria')
  const [{ id: pagoDirecto }] = await consulta('select gen_random_uuid() as id')
  const voucher = await subir('pagos-compras', `${oc[2]}/${pagoDirecto}.pdf`, 'tesoreria')
  await consulta(`select public.registrar_pago_compra($1, $2, $3::date, 50, false, null, null, $4, $5, null)`, [pagoDirecto, oc[2], hoy, voucher, caja])
  await como('contabilidad')
  const [{ id: otra }] = await consulta('select gen_random_uuid() as id')
  await consulta(
    `insert into adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, ruc_proveedor)
     values ($1, 'FACTURA_COMPRA', $2, $3, $4::date, $4::date, 'PEN', 80, 'CONTADO', $5)`,
    [otra, PROVEEDOR, `F002-${SUFIJO}`, hoy, ruc.n],
  )
  const rechazo = await consulta(`insert into adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id) values ($1, $2)`, [otra, oc[2]])
    .then(() => '')
    .catch((e) => e.message)
  comprobar(rechazo === '', `Contabilidad le liga la factura aunque Tesorería ya le pagó directo${rechazo ? ` («${rechazo.slice(0, 120)}»)` : ''}`)
  await subir('comprobantes-financieros', `adquisiciones/${otra}/comprobante.pdf`, 'contabilidad')
  await consulta(`update adquisiciones set ruta_storage = $2, estado = 'REGISTRADA' where id = $1`, [otra, `adquisiciones/${otra}/comprobante.pdf`])
  await como(null)
  const tomado = await consulta(`select monto::float as monto from pagos_adquisicion where adquisicion_id = $1 and pago_orden_compra_id = $2 and anulado_en is null`, [otra, pagoDirecto])
  comprobar(tomado.length === 1 && tomado[0].monto === 50, 'registrada, la factura de S/ 80 toma los S/ 50 que ya se pagaron por la boleta')

  // Ese pago se anula porque se registró mal: la factura deja de tomarlo y su tarjeta pide registrarlo con ese voucher si el dinero sí
  // salió. Registrado, la nota ya no corre: los S/ 30 que le faltan a la factura sí se transfieren (la undécima auditoría la vio seguir).
  await como('tesoreria')
  await consulta(`select public.anular_pago_compra($1, 'Se registró en la OC que no era')`, [pagoDirecto])
  await como(null)
  const t2 = await entrar('tesoreria')
  await t2.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const notaAntes = limpio(await t2.pagina.locator(`article#factura-${otra}`).textContent().catch(() => ''))
  comprobar(notaAntes.includes('Tomaba S/ 50.00 del pago por la boleta') && notaAntes.includes('con ese mismo voucher'),
    `anulado ese pago, la factura dice lo que tomaba y que se registre con ese voucher: «${notaAntes.slice(0, 260)}»`)
  // Registrado en dos partes: tras la primera, la nota dice lo que ya entró y lo que queda por registrar con ese voucher.
  const registrar = async (monto, op) => {
    await como('tesoreria')
    const [{ id: propio }] = await consulta('select gen_random_uuid() as id')
    const voucherPropio = await subir('pagos-facturas', `${otra}/${propio}.pdf`, 'tesoreria')
    await consulta(`select public.registrar_pago_factura($1, $2, $3::date, $4, $5, $6, $7, null)`, [propio, otra, hoy, monto, op, voucherPropio, caja])
    await como(null)
  }
  await registrar(20, `OP-NOTA-${SUFIJO}`)
  await t2.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const notaEnParte = limpio(await t2.pagina.locator(`article#factura-${otra}`).textContent().catch(() => ''))
  // La factura debía S/ 30 aparte de lo que tomaba: no se sabe si esos S/ 20 pagaron eso o lo que tomaba, y la nota no da
  // la cifra del resto (la tercera pasada vio que contarlo todo como lo que tomaba hacía pagar dos veces la diferencia).
  comprobar(notaEnParte.includes('Después se registraron S/ 20.00 en esta factura') && !notaEnParte.includes('Si el resto')
      && notaEnParte.includes('lo que de él no esté entre lo registrado, regístralo aquí con ese mismo voucher'),
    `registrados S/ 20, la nota dice lo que entró y no da una cifra que podría pagarse dos veces: «${notaEnParte.slice(-360)}»`)
  await registrar(30, `OP-NOTA2-${SUFIJO}`)
  await t2.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const notaDespues = limpio(await t2.pagina.locator(`article#factura-${otra}`).textContent().catch(() => ''))
  comprobar(notaDespues.includes('Saldo S/ 30.00') && !notaDespues.includes('mismo voucher'),
    `registrados los S/ 50 con ese voucher, la nota se va y la factura debe S/ 30: «${notaDespues.slice(0, 200)}»`)
  await t2.contexto.close()
}

// ---------------------------------------------------------------- 3c. La OC con boleta cuyo proveedor entregó factura
{
  const { pagina, contexto } = await entrar('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const fila = pagina.locator(`article#compra-${oc[3]}`)
  comprobar((await fila.count()) === 1, `la ${nombre(oc[3])} está en «OC con boleta por pagar»`)
  const texto = limpio(await fila.textContent().catch(() => ''))
  comprobar(texto.includes('Llegó factura') && texto.includes(`El proveedor entregó la factura F009-${SUFIJO}`) && texto.includes('Facturas por pagar'),
    `dice que llegó factura y dónde se paga: «${texto.slice(0, 220)}»`)
  comprobar(!texto.includes('Falta la boleta'), 'y no pide la boleta')
  comprobar(texto.includes('Iba con boleta') && texto.includes('Se paga por su comprobante') && !texto.includes('Saldo'),
    'su cifra es el total de la OC, que se paga por la factura, no un saldo por pagar aquí')
  comprobar((await fila.getByRole('link', { name: `Factura F009-${SUFIJO}` }).count()) === 1, 'muestra la factura que anexó Logística')
  comprobar((await fila.locator('[data-pagar-compra]').count()) === 0, 'y no ofrece el pago directo')
  comprobar((await pagoSegunAdquisiciones(oc[3])) === 'POR_FACTURAR', 'Adquisiciones la da por esperar su factura')
  await contexto.close()
}

// ---------------------------------------------------------------- 3d. Pagada entera, y después llega su factura
{
  await como('tesoreria')
  const [{ id: pagoEntero }] = await consulta('select gen_random_uuid() as id')
  const [{ total: total5 }] = await consulta(`select public.total_orden_compra($1)::float as total`, [oc[4]])
  const voucher = await subir('pagos-compras', `${oc[4]}/${pagoEntero}.pdf`, 'tesoreria')
  await consulta(`select public.registrar_pago_compra($1, $2, $3::date, $4, true, null, null, $5, $6, null)`, [pagoEntero, oc[4], hoy, total5, voucher, caja])
  await como('logistica')
  const [{ id: facturaTarde }] = await consulta(`select gen_random_uuid() as id`)
  await subir('documentos-compras', `compra/${oc[4]}/${facturaTarde}.pdf`, 'logistica')
  await consulta(
    `insert into documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision)
     values ($1, $2, 'FACTURA', 'factura.pdf', $3, 'application/pdf', $4, $5, $6, $7::date)`,
    [facturaTarde, oc[4], `compra/${oc[4]}/${facturaTarde}.pdf`, PDF.length, ids[CUENTAS.logistica], `F010-${SUFIJO}`, hoy],
  )
  await como(null)
  const [{ n: avisos }] = await consulta(`select count(*)::int as n from notificaciones where usuario_id = $1 and origen_id = $2`, [ids[CUENTAS.tesoreria], oc[4]])
  comprobar(avisos === 0, `a Tesorería no se le pide nada mientras la factura no se registra (${avisos} avisos)`)

  const { pagina, contexto } = await entrar('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const fila = pagina.locator(`article#compra-${oc[4]}`)
  comprobar((await fila.count()) === 1 && (await fila.isVisible()), `la ${nombre(oc[4])} sale a la vista, no escondida entre las pagadas`)
  comprobar((await pagina.locator('details', { has: fila }).count()) === 0, 'fuera del desplegable de pagadas')
  const texto = limpio(await fila.textContent().catch(() => ''))
  comprobar(texto.includes('Llegó factura') && texto.includes(`factura F010-${SUFIJO}`) && texto.includes('toma lo que ya se pagó por la boleta'),
    `dice que, registrada, la factura toma ese pago: «${texto.slice(0, 300)}»`)
  comprobar(!texto.includes('Anula el pago'), 'y no pide anular el pago')
  comprobar((await fila.locator('[data-pagar-compra]').count()) === 0, 'ni ofrece pagarla otra vez')
  comprobar((await pagoSegunAdquisiciones(oc[4])) === 'PAGADA', 'Adquisiciones la da por pagada')
  await contexto.close()

  // Gerencia lee lo mismo, sin botones.
  const g = await entrar('gerencia')
  await g.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const tarjetaGerencia = g.pagina.locator(`article#compra-${oc[4]}`)
  const paraGerencia = limpio(await tarjetaGerencia.textContent().catch(() => ''))
  comprobar(paraGerencia.includes('toma lo que ya se pagó por la boleta') && (await tarjetaGerencia.locator('[data-anular-pago-compra]').count()) === 0,
    `Gerencia lee lo mismo y no puede anular: «${paraGerencia.slice(0, 220)}»`)
  await g.contexto.close()

  // Contabilidad la registra por menos: la factura toma lo que le cabe y el resto se pagó de más.
  const totalFactura = Math.round((total5 - 61.5) * 100) / 100
  const [{ id: registrada }] = await consulta('select gen_random_uuid() as id')
  await como('contabilidad')
  await consulta(
    `insert into adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, orden_compra_id, documento_compra_id, ruc_proveedor)
     values ($1, 'FACTURA_COMPRA', $2, $3, $4::date, $4::date, 'PEN', $5, 'CONTADO', $6, $7, $8)`,
    [registrada, PROVEEDOR, `F010-${SUFIJO}`, hoy, totalFactura, oc[4], facturaTarde, ruc.n],
  )
  await consulta(`update adquisiciones set estado = 'REGISTRADA' where id = $1`, [registrada])
  await como(null)
  const [{ cuerpo } = {}] = await consulta(`select cuerpo from notificaciones where usuario_id = $1 and origen_id = $2 and titulo = $3 and leida_en is null`, [
    ids[CUENTAS.tesoreria],
    oc[4],
    `Compra pagada de más: ${nombre(oc[4])}`,
  ])
  comprobar(Boolean(cuerpo?.includes('es por menos') && cuerpo.includes('S/ 61.50 de más')), `a Tesorería le llega «Compra pagada de más» con lo pagado de más: «${limpio(cuerpo).slice(0, 200)}»`)
  comprobar((await pagoSegunAdquisiciones(oc[4])) === 'PAGADA_DE_MAS', 'Adquisiciones la da por pagada de más')

  const t = await entrar('tesoreria')
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  // Lo que pide algo a Tesorería va primero.
  const tarjetas = (await t.pagina.locator('#compras-con-boleta article').allTextContents()).map(limpio)
  // También pide algo la que espera que se le pase al cambio a su factura en otra moneda.
  const pide = (x) => x.includes('Pagada de más') || x.includes('Factura en otra moneda')
  const deMas = tarjetas.map((x, i) => (pide(x) ? i : -1)).filter((i) => i >= 0)
  const resto = tarjetas.map((x, i) => (pide(x) ? -1 : i)).filter((i) => i >= 0)
  comprobar(tarjetas.some((x) => x.includes('Pagada de más')) && (resto.length === 0 || Math.max(...deMas) < Math.min(...resto)),
    `las OC pagadas de más o en otra moneda salen antes que las demás (${deMas.join(', ')} de ${tarjetas.length})`)
  const tarjeta = t.pagina.locator(`article#compra-${oc[4]}`)
  const textoDeMas = limpio(await tarjeta.textContent())
  comprobar(textoDeMas.includes('Pagada de más') && textoDeMas.includes('Pagado de más S/ 61.50') && textoDeMas.includes('Total S/') && !textoDeMas.includes('Saldo'),
    `la tarjeta dice lo pagado de más, con su total y sin saldo: «${textoDeMas.slice(0, 260)}»`)
  // Lo pagado de más no se resuelve anulando (undécima vuelta): se registra la devolución o se descuenta de otra factura.
  comprobar(
    (await tarjeta.locator('[data-registrar-devolucion]').count()) === 1 &&
      (await tarjeta.locator('[data-descontar-de-otra]').count()) === 1 &&
      (await tarjeta.locator('[data-tomar-al-cambio]').count()) === 0,
    'ofrece «Registrar devolución» y «Lo descuenta de otra factura», y no el cambio',
  )
  await tarjeta.locator(`[data-anular-pago-compra="${pagoEntero}"]`).click()
  const vt = t.pagina.locator('[role="dialog"]')
  await vt.waitFor()
  await vt.locator('input[name="que_paso"][value="devolvio"]').check()
  const devolvio = limpio(await vt.textContent())
  comprobar((await vt.locator('textarea[name="motivo"]').count()) === 0 && devolvio.includes('No se anula: lo que salió, salió'),
    `si el proveedor lo devolvió, no pide motivo ni anula: «${devolvio.slice(0, 220)}»`)
  // Su botón cierra esta ventana y abre la de la devolución.
  await vt.getByRole('button', { name: 'Registrar devolución' }).click()
  const vd = t.pagina.locator('[role="dialog"]')
  const enDevolucion = limpio(await hasta(() => vd.textContent().catch(() => ''), (x) => limpio(x).includes(`Devolución de la ${nombre(oc[4])}`), 5000))
  comprobar(enDevolucion.includes(`Devolución de la ${nombre(oc[4])}`), `abre la ventana de la devolución: «${enDevolucion.slice(0, 160)}»`)
  comprobar(enDevolucion.includes(`Como mucho, S/ ${total5.toFixed(2)}`), 'dice lo más que se puede registrar')
  comprobar(Number(await vd.locator('input[name="monto"]').inputValue()) === 61.5 && enDevolucion.includes('Ya no queda nada pagado de más'),
    'trae lo pagado de más y dice que ya no queda nada de más')
  await vd.locator('input[name="operacion"]').fill(`DEV-${SUFIJO}`)
  const cajaDev = await vd.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value')
  await vd.locator('select[name="caja_id"]').selectOption(cajaDev)
  await vd.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
  await tresToques(vd.getByRole('button', { name: 'Registrar la devolución' }))
  const errorDev = await esperarVentana(t.pagina)
  comprobar(!errorDev, `registra la devolución${errorDev ? ` (dijo «${errorDev}»)` : ''}`)
  const avisoDev = limpio(await hasta(() => t.pagina.locator('p.sr-only[role="status"]').first().textContent().catch(() => ''), (x) => Boolean(x), 5000))
  comprobar(avisoDev.includes('Devolución registrada.') && avisoDev.includes('Ya no queda nada pagado de más.') && avisoDev.includes(`Entró a ${CAJA}`),
    `el aviso dice que ya no queda nada de más y a qué cuenta entró: «${avisoDev}»`)
  const devoluciones = await hasta(
    () => consulta(`select id, monto::float as monto, operacion, archivo_ruta from devoluciones_orden_compra where orden_compra_id = $1`, [oc[4]]),
    (r) => r.length > 0,
  )
  const devolucionId = devoluciones[0]?.id
  comprobar(devoluciones.length === 1 && devoluciones[0].monto === 61.5 && devoluciones[0].operacion === `DEV-${SUFIJO}`,
    `tres toques dejan una devolución de S/ 61.50 (${devoluciones.length})`)
  const ingresos = await consulta(`select tipo, monto::float as monto, caja_id from movimientos_caja where origen = 'DEVOLUCION_ORDEN_COMPRA' and origen_id = $1`, [devolucionId])
  comprobar(ingresos.length === 1 && ingresos[0].tipo === 'INGRESO' && ingresos[0].monto === 61.5 && ingresos[0].caja_id === caja,
    'y un ingreso de S/ 61.50 en la cuenta elegida')
  comprobar((await objeto('pagos-compras', devoluciones[0]?.archivo_ruta)) === 1 && existsSync(join(ARCHIVOS, 'pagos-compras', devoluciones[0]?.archivo_ruta ?? '-')),
    'la constancia está en storage.objects y en el disco del banco')

  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const tarjetaDev = t.pagina.locator(`article#compra-${oc[4]}`)
  // Ya no pide nada: puede ir al desplegable de las pagadas, cerrado; textContent lee lo que no se ve.
  const textoDev = limpio(await tarjetaDev.textContent().catch(() => ''))
  comprobar(textoDev.includes('Pagada por su factura') && !textoDev.includes('Pagada de más'), `la OC queda «Pagada por su factura»: «${textoDev.slice(0, 220)}»`)
  comprobar(textoDev.includes('Devolución del') && textoDev.includes('S/ 61.50') && textoDev.includes(`op. DEV-${SUFIJO}`) && textoDev.includes(`entró a ${CAJA}`),
    'con la línea de la devolución y la cuenta a la que entró')
  const hrefConstancia = await tarjetaDev.locator('a', { hasText: 'Constancia' }).first().getAttribute('href').catch(() => null)
  const respuesta = hrefConstancia ? await t.pagina.request.get(hrefConstancia) : null
  comprobar(respuesta?.status() === 200, `el enlace «Constancia» abre (${respuesta?.status() ?? 'sin enlace'})`)
  comprobar((await tarjetaDev.locator(`[data-anular-pago-compra="${pagoEntero}"]`).count()) === 0 && textoDev.includes('Para anularlo, anula antes la devolución'),
    'el pago ya no se anula mientras la devolución siga')
  const [{ n: sinLeer }] = await consulta(`select count(*)::int as n from notificaciones where usuario_id = $1 and origen_id = $2 and leida_en is null`, [ids[CUENTAS.tesoreria], oc[4]])
  comprobar(sinLeer === 0, `el aviso de lo pagado de más se da por leído (${sinLeer})`)
  comprobar((await pagoSegunAdquisiciones(oc[4])) === 'PAGADA', 'Adquisiciones la da por pagada')
  await t.pagina.goto(`${BASE}/adquisiciones?q=${encodeURIComponent(nombre(oc[4]))}`, { waitUntil: 'networkidle' })
  const filaAdq = limpio(await t.pagina.locator(`tbody tr[data-orden="${nombre(oc[4])}"]`).textContent().catch(() => ''))
  comprobar(filaAdq.includes('Devolución del') && filaAdq.includes('Constancia de la devolución'), `y su fila muestra la devolución con su constancia: «${filaAdq.slice(0, 260)}»`)
  // En la caja diaria, el ingreso dice de dónde viene y no es un extorno.
  await t.pagina.goto(`${BASE}/tesoreria/caja-diaria`, { waitUntil: 'networkidle' })
  const filaCaja = limpio(await t.pagina.locator('tr', { hasText: 'Devolución de proveedor (OC con boleta)' }).first().textContent().catch(() => ''))
  comprobar(filaCaja.includes('Devolución de proveedor (OC con boleta)') && !filaCaja.includes('extorno'), `la caja diaria muestra el ingreso de la devolución: «${filaCaja.slice(0, 200)}»`)

  // Gerencia la ve, sin botones.
  const gd = await entrar('gerencia')
  await gd.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const tarjetaGd = gd.pagina.locator(`article#compra-${oc[4]}`)
  comprobar(
    limpio(await tarjetaGd.textContent().catch(() => '')).includes('Devolución del') &&
      (await tarjetaGd.locator('[data-registrar-devolucion]').count()) === 0 &&
      (await tarjetaGd.locator('[data-anular-devolucion]').count()) === 0,
    'Gerencia ve la devolución, sin registrar ni anular',
  )
  await gd.contexto.close()

  // Anular la devolución mal registrada: vuelve lo pagado de más, y su ingreso se anula.
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const detalles = t.pagina.locator('details', { has: t.pagina.locator(`article#compra-${oc[4]}`) })
  await abrirPlegada(detalles)
  await t.pagina.locator(`[data-anular-devolucion="${devolucionId}"]`).click()
  const va = t.pagina.locator('[role="dialog"]')
  await va.waitFor()
  await va.locator('textarea[name="motivo"]').fill('Se registró con la constancia de otra compra')
  await va.getByRole('button', { name: 'Anular' }).click()
  const errorAnular = await esperarVentana(t.pagina)
  comprobar(!errorAnular, `anula la devolución${errorAnular ? ` (dijo «${errorAnular}»)` : ''}`)
  const avisoAnular = limpio(await hasta(() => t.pagina.locator('p.sr-only[role="status"]').first().textContent().catch(() => ''), (x) => x.includes('Devolución anulada'), 5000))
  comprobar(avisoAnular.includes('Devolución anulada.') && avisoAnular.includes('Quedan S/ 61.50 pagados de más.') && avisoAnular.includes('Su ingreso en la caja diaria también quedó anulado.'),
    `el aviso dice que vuelve lo pagado de más y que su ingreso se anuló: «${avisoAnular}»`)
  const [ingreso] = await consulta(`select anulado_en from movimientos_caja where origen = 'DEVOLUCION_ORDEN_COMPRA' and origen_id = $1`, [devolucionId])
  comprobar(Boolean(ingreso?.anulado_en), 'el ingreso queda anulado')
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  comprobar(limpio(await t.pagina.locator(`article#compra-${oc[4]}`).textContent().catch(() => '')).includes('Pagada de más'), 'la tarjeta vuelve a «Pagada de más»')
  await t.contexto.close()

  // Se registra otra vez, para dejar la OC pagada como estaba.
  const [{ id: otraDevolucion }] = await consulta('select gen_random_uuid() as id')
  await como('tesoreria')
  const constancia = await subir('pagos-compras', `${oc[4]}/${otraDevolucion}.pdf`, 'tesoreria')
  await consulta(`select public.registrar_devolucion_compra($1, $2, $3::date, 61.5, $4, $5, $6, null, null)`, [otraDevolucion, oc[4], hoy, `DEV2-${SUFIJO}`, constancia, caja])
  await como(null)
  comprobar((await pagoSegunAdquisiciones(oc[4])) === 'PAGADA', 'registrada otra vez, Adquisiciones la vuelve a dar por pagada')
}

// ---------------------------------------------------------------- 3e. Contabilidad la registra a mano y queda en su OC
// La cuarta auditoría: registrada con su número y su proveedor, sin elegirla en
// «Factura que anexó Logística», quedaba sin OC y la compra se pagaba dos veces.
// Desde la quinta vuelta no se rechaza: la base la reconoce por sus claves aunque
// venga con ceros y en minúsculas, y la liga sola a la OC y al anexo.
{
  const { pagina, contexto } = await entrar('contabilidad')
  await pagina.goto(`${BASE}/adquisiciones?vista=facturas`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('#adq-documento option', { hasText: `F009-${SUFIJO}` }).count()) === 1,
    `el desplegable ofrece la factura F009-${SUFIJO} que anexó Logística`)
  await pagina.locator('#adq-proveedor').fill(PROVEEDOR.toLowerCase())
  // Desde #153 la factura de compra lleva el RUC de quien la emitió.
  await pagina.locator('#adq-ruc').fill(ruc.n)
  await pagina.locator('#adq-numero').fill(`F009-000${SUFIJO}`)
  await pagina.locator('#adq-total').fill('100')
  await pagina.locator('#adq-emision').fill(hoy)
  await pagina.locator('#adq-vencimiento').fill(hoy)
  await pagina.locator('#adq-pdf').setInputFiles(join(archivos, 'voucher.pdf'))
  await pagina.getByRole('button', { name: 'Registrar comprobante' }).click()
  const altas = await hasta(
    () => consulta(`select orden_compra_id, documento_compra_id from adquisiciones where public.clave_numero_comprobante(numero_documento) = $1`, [`F009-${SUFIJO}`]),
    (r) => r.length > 0,
    20000,
  )
  const error = limpio(await pagina.locator('form [role="alert"]').first().textContent({ timeout: 500 }).catch(() => ''))
  comprobar(altas.length === 1 && !error, `escrita a mano, con ceros y en minúsculas, entra una vez${error ? `: «${error}»` : ''}`)
  comprobar(altas[0]?.orden_compra_id === oc[3] && altas[0]?.documento_compra_id === facturaAnexada,
    `y queda ligada a la ${nombre(oc[3])} y a la factura que anexó Logística`)
  await pagina.reload({ waitUntil: 'networkidle' })
  comprobar((await pagina.locator('#adq-documento option', { hasText: `F009-${SUFIJO}` }).count()) === 0, 'el desplegable ya no la ofrece')
  await contexto.close()
}

// ---------------------------------------------------------------- 3f. Devuelta sin factura, y la factura que cubre una parte
{
  const [ocDev, ocParte] = [oc[5], oc[6]]
  await como('tesoreria')
  for (const o of [ocDev, ocParte]) {
    const [{ id: p }] = await consulta('select gen_random_uuid() as id')
    const v = await subir('pagos-compras', `${o}/${p}.pdf`, 'tesoreria')
    await consulta(`select public.registrar_pago_compra($1, $2, $3::date, $4, false, null, null, $5, $6, null)`, [p, o, hoy, total, v, caja])
  }
  // La factura de la 7 cubre una parte de la OC: S/ 200 de los S/ 361.50.
  const PARCIAL = `F003-${SUFIJO}`
  const [{ id: parcial }] = await consulta('select gen_random_uuid() as id')
  await como('contabilidad')
  await consulta(
    `insert into adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, ruc_proveedor)
     values ($1, 'FACTURA_COMPRA', $2, $3, $4::date, $4::date, 'PEN', 200, 'CONTADO', $5)`,
    [parcial, PROVEEDOR, PARCIAL, hoy, ruc.n],
  )
  await consulta(`insert into adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values ($1, $2, true)`, [parcial, ocParte])
  await subir('comprobantes-financieros', `adquisiciones/${parcial}/comprobante.pdf`, 'contabilidad')
  await consulta(`update adquisiciones set ruta_storage = $2, estado = 'REGISTRADA' where id = $1`, [parcial, `adquisiciones/${parcial}/comprobante.pdf`])
  await como(null)

  const t = await entrar('tesoreria')
  const abrir = async (id) => {
    const tarjeta = t.pagina.locator(`article#compra-${id}`)
    const plegada = t.pagina.locator('details', { has: tarjeta })
    await abrirPlegada(plegada)
    return tarjeta
  }
  /**
   * Registra la devolución desde la tarjeta; devuelve lo que la ventana dijo en vivo (antes y después de contestar
   * si la OC queda pagada, si lo pregunta) y el aviso de después.
   */
  const devolver = async (id, monto, op, deja = null) => {
    await (await abrir(id)).locator('[data-registrar-devolucion]').click()
    const v = t.pagina.locator('[role="dialog"]')
    await v.waitFor()
    await v.locator('input[name="monto"]').fill(monto)
    const pregunta = v.locator('select[name="deja"]')
    const pregunto = (await pregunta.count()) === 1
    const sinContestar = limpio(await v.textContent())
    if (deja) await pregunta.selectOption(deja)
    const enVivo = limpio(await v.textContent())
    await v.locator('input[name="operacion"]').fill(op)
    await v.locator('select[name="caja_id"]').selectOption(await v.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value'))
    await v.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
    await v.getByRole('button', { name: 'Registrar la devolución' }).click()
    const error = await esperarVentana(t.pagina)
    const aviso = limpio(await hasta(() => t.pagina.locator('p.sr-only[role="status"]').first().textContent().catch(() => ''), (x) => x.includes('Devolución registrada'), 5000))
    return { pregunto, sinContestar, enVivo, aviso, error }
  }
  const devolucionesDe = (id) =>
    consulta(`select id, monto::float as monto, deja_pagada, anulado_en from devoluciones_orden_compra where orden_compra_id = $1 order by creado_en`, [id])

  // La 6: devuelve S/ 61.50. Tesorería contesta «No»: la OC debe lo que falta.
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const dev = await devolver(ocDev, '61.50', `DEV6-${SUFIJO}`, 'no')
  comprobar(dev.pregunto && dev.sinContestar.includes('¿Con lo que queda, la OC queda pagada?') && dev.sinContestar.includes('Sí, queda pagada con S/ 300.00')
      && dev.sinContestar.includes('No, queda debiendo S/ 61.50') && !dev.sinContestar.includes('La OC queda debiendo'),
    `la ventana pregunta si con lo que queda la OC queda pagada, con las dos cifras: «${dev.sinContestar.slice(-320)}»`)
  comprobar(dev.enVivo.includes('La OC queda debiendo S/ 61.50.') && !dev.enVivo.includes('Logística'),
    `con «No», dice que la OC queda debiendo, sin mandar a Logística: «${dev.enVivo.slice(-200)}»`)
  comprobar(!dev.error && dev.aviso.includes('A la OC le quedan S/ 61.50 por pagar.') && !dev.aviso.includes('Logística'),
    `registra la devolución y el aviso dice lo mismo${dev.error ? ` (dijo «${dev.error}»)` : `: «${dev.aviso}»`}`)
  const [primera] = await devolucionesDe(ocDev)
  comprobar(primera?.monto === 61.5 && primera.deja_pagada === false, 'la base la guarda sin «queda pagada»')
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const tarjetaDev = await abrir(ocDev)
  // Desde el #239 la tarjeta lista además qué falta y de quién: a Logística solo le toca la boleta del proveedor, que no
  // traba el pago. Fuera de esa lista, nada nombra a Logística: la OC no se corrige, se paga lo que falta.
  const lista = tarjetaDev.locator('[data-lo-que-falta] > li')
  const falta = await lista.evaluateAll((l) => l.map((e) => `${e.getAttribute('data-falta-de')}${e.hasAttribute('data-traba') ? ' (traba)' : ''}: ${e.textContent}`))
  const textoDev = (await lista.allTextContents()).reduce((t, de) => t.replace(limpio(de), ''), limpio(await tarjetaDev.textContent()))
  comprobar(textoDev.includes('El proveedor devolvió S/ 61.50 de lo pagado y a la OC le faltan S/ 61.50, que se pagan aquí.') && !textoDev.includes('Logística')
      && (await tarjetaDev.locator('[data-pagar-compra]').count()) === 1,
    `la tarjeta lo dice y deja pagar lo que falta: «${textoDev.slice(0, 320)}»`)
  comprobar(falta.length === 2 && falta[0].startsWith('Logística: Falta la boleta del proveedor') && falta[1].startsWith('Tesorería: Falta el pago, con su voucher'),
    `y de lo que falta, a Logística solo le toca la boleta, sin trabar el pago: «${falta.map(limpio).join(' · ')}»`)

  // Se registró mal: era cobro de más. Anulada, la OC vuelve a estar pagada; registrada otra vez con «Sí», queda pagada.
  await tarjetaDev.locator(`[data-anular-devolucion="${primera?.id}"]`).click()
  const va = t.pagina.locator('[role="dialog"]')
  await va.waitFor()
  const alAnular = limpio(await va.textContent())
  comprobar(alAnular.includes('La OC queda pagada.'), `la ventana de anular dice que la OC vuelve a quedar pagada: «${alAnular.slice(0, 260)}»`)
  await va.locator('textarea[name="motivo"]').fill('Era cobro de más: la OC quedaba pagada con lo que quedaba')
  await va.getByRole('button', { name: 'Anular' }).click()
  const errorAnulada = await esperarVentana(t.pagina)
  const avisoAnulada = limpio(await hasta(() => t.pagina.locator('p.sr-only[role="status"]').first().textContent().catch(() => ''), (x) => x.includes('Devolución anulada'), 5000))
  comprobar(!errorAnulada && avisoAnulada.includes('Devolución anulada. La OC queda pagada.'),
    `anulada, el aviso dice que la OC queda pagada${errorAnulada ? ` (dijo «${errorAnulada}»)` : `: «${avisoAnulada}»`}`)
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const si = await devolver(ocDev, '61.50', `DEV6B-${SUFIJO}`, 'si')
  comprobar(si.enVivo.includes('La OC queda pagada con S/ 300.00, lo que queda de lo pagado.'),
    `con «Sí», la ventana dice que la OC queda pagada con S/ 300: «${si.enVivo.slice(-200)}»`)
  comprobar(!si.error && si.aviso.includes('Devolución registrada. La OC queda pagada.'),
    `y el aviso lo mismo${si.error ? ` (dijo «${si.error}»)` : `: «${si.aviso}»`}`)
  const [, segunda] = await devolucionesDe(ocDev)
  comprobar(segunda?.monto === 61.5 && segunda.deja_pagada === true && !segunda.anulado_en, 'la base la guarda con «queda pagada»')
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const tarjetaSi = await abrir(ocDev)
  const textoSi = limpio(await tarjetaSi.textContent())
  comprobar(textoSi.includes('Pagada') && !textoSi.includes('le faltan') && (await tarjetaSi.locator('[data-pagar-compra]').count()) === 0
      && textoSi.includes('con lo que quedaba, la OC quedó pagada') && !textoSi.includes('cancela la OC'),
    `la OC queda «Pagada», sin «Registrar pago», y la devolución dice que la dejó pagada: «${textoSi.slice(0, 360)}»`)
  comprobar((await pagoSegunAdquisiciones(ocDev)) === 'PAGADA', 'Adquisiciones la da por pagada con S/ 300')

  // Logística puede corregirla igual: no por debajo de lo pagado; hasta lo pagado, sí.
  const l = await entrar('logistica')
  await l.pagina.goto(`${BASE}/compras/ordenes`, { waitUntil: 'networkidle' })
  const corregir = async (precio) => {
    const v = l.pagina.locator('[role="dialog"]')
    if (!(await v.isVisible().catch(() => false))) {
      await l.pagina.getByRole('button', { name: `Corregir la compra ${nombre(ocDev)}` }).click()
      await v.locator('[id^="corregir-precio-"]').first().waitFor({ timeout: 30000 })
    }
    await v.locator('[id^="corregir-precio-"]').first().fill(precio)
    await v.locator('[id^="correccion-motivo-"]').fill('El proveedor cobró de más la plancha y devolvió la diferencia')
    await v.getByRole('button', { name: 'Corregir', exact: true }).click()
    return esperarVentana(l.pagina)
  }
  const precioDe = async () => (await consulta(`select precio_unitario::float as p from orden_compra_material_detalles where orden_compra_id = $1`, [ocDev]))[0].p
  const bajo = await corregir('90')
  comprobar(bajo.includes('Tesorería ya le pagó S/ 300.00 a la') && (await precioDe()) === 120.5,
    `por debajo de lo pagado no la corrige y dice por qué: «${bajo}»`)
  const hastaLoPagado = await corregir('100')
  comprobar(!hastaLoPagado && (await hasta(precioDe, (p) => p === 100)) === 100,
    `hasta lo pagado, sí: la plancha queda en S/ 100${hastaLoPagado ? ` (dijo «${hastaLoPagado}»)` : ''}`)
  await l.contexto.close()
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const corregida = await abrir(ocDev)
  const textoCorregida = limpio(await corregida.textContent())
  comprobar(textoCorregida.includes('Pagada') && !textoCorregida.includes('le faltan') && (await corregida.locator('[data-pagar-compra]').count()) === 0,
    `corregida, la OC sigue pagada, sin pagarse otra vez: «${textoCorregida.slice(0, 220)}»`)
  comprobar((await pagoSegunAdquisiciones(ocDev)) === 'PAGADA', 'y Adquisiciones la da por pagada')

  // La 7: su factura cubre una parte.
  const tarjetaParte = await abrir(ocParte)
  const textoParte = limpio(await tarjetaParte.textContent())
  comprobar(textoParte.includes('Espera otra factura')
      && textoParte.includes(`Su factura ${PARCIAL} es por una parte de la OC y ya tomó S/ 200.00 de lo pagado por la boleta. Falta la factura por el resto, S/ 161.50: tomará los S/ 161.50 pagados por la boleta que ninguna factura tomó`),
    `la tarjeta dice lo que tomó su factura y lo que tomará la que falta: «${textoParte.slice(0, 360)}»`)
  const parte = await devolver(ocParte, '61.50', `DEV7-${SUFIJO}`)
  comprobar(parte.enVivo.includes('Quedan S/ 100.00 pagados por la boleta, que tomará la factura que falta.') && !parte.enVivo.includes('nada pagado de más'),
    `la ventana dice lo que queda para la factura que falta: «${parte.enVivo.slice(-200)}»`)
  comprobar(!parte.error && parte.aviso.includes('Quedan S/ 100.00 pagados por la boleta, que tomará la factura que falta.'),
    `y el aviso de después también${parte.error ? ` (dijo «${parte.error}»)` : `: «${parte.aviso}»`}`)
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const textoParte2 = limpio(await (await abrir(ocParte)).textContent())
  comprobar(textoParte2.includes('Falta la factura por el resto, S/ 161.50: tomará los S/ 100.00 pagados por la boleta que ninguna factura tomó, y lo demás, S/ 61.50, se paga por ella'),
    `devueltos S/ 61.50, la que falta tomará S/ 100 y lo demás se paga por ella: «${textoParte2.slice(0, 360)}»`)

  // La 8: S/ 100 por la boleta; su factura de S/ 200 es por una parte, toma esos 100 y se le pagan los otros 100. Falta
  // facturar S/ 161.50 (lo que no facturó), no S/ 261.50 (lo que no tomó de la boleta): lo vio la tercera pasada.
  const ocCuenta = oc[7]
  const PARTE8 = `F004-${SUFIJO}`
  const [{ id: pagoCuenta }, { id: parte8 }, { id: pagoParte8 }] = await consulta('select gen_random_uuid() as id from generate_series(1, 3)')
  await como('tesoreria')
  const v8 = await subir('pagos-compras', `${ocCuenta}/${pagoCuenta}.pdf`, 'tesoreria')
  await consulta(`select public.registrar_pago_compra($1, $2, $3::date, 100, false, null, null, $4, $5, null)`, [pagoCuenta, ocCuenta, hoy, v8, caja])
  await como('contabilidad')
  await consulta(
    `insert into adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
     values ($1, 'FACTURA_COMPRA', $2, $3, $4::date, $4::date, 'PEN', 200, 'CONTADO')`,
    [parte8, PROVEEDOR, PARTE8, hoy],
  )
  await consulta(`insert into adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values ($1, $2, true)`, [parte8, ocCuenta])
  await subir('comprobantes-financieros', `adquisiciones/${parte8}/comprobante.pdf`, 'contabilidad')
  await consulta(`update adquisiciones set ruta_storage = $2, estado = 'REGISTRADA' where id = $1`, [parte8, `adquisiciones/${parte8}/comprobante.pdf`])
  await como('tesoreria')
  const vp8 = await subir('pagos-facturas', `${parte8}/${pagoParte8}.pdf`, 'tesoreria')
  await consulta(`select public.registrar_pago_factura($1, $2, $3::date, 100, $4, $5, $6, null)`, [pagoParte8, parte8, hoy, `OP-F8-${SUFIJO}`, vp8, caja])
  await como(null)
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const textoCuenta = limpio(await (await abrir(ocCuenta)).textContent())
  comprobar(textoCuenta.includes('Espera otra factura')
      && textoCuenta.includes(`Su factura ${PARTE8} es por una parte de la OC y ya tomó S/ 100.00 de lo pagado por la boleta. Falta la factura por el resto, S/ 161.50`),
    `con su factura parcial pagada, falta facturar S/ 161.50, no S/ 261.50: «${textoCuenta.slice(0, 360)}»`)
  await t.pagina.screenshot({ path: `${CAPTURAS}/boleta-3f-tesoreria.png`, fullPage: true })

  // ---------------------------------------------------------------- 3g. La ventana vieja y la OC con todo devuelto
  const ocToda = oc[8]
  const pagar9 = async (monto) => {
    const [{ id: p }] = await consulta('select gen_random_uuid() as id')
    await como('tesoreria')
    const v = await subir('pagos-compras', `${ocToda}/${p}.pdf`, 'tesoreria')
    await consulta(`select public.registrar_pago_compra($1, $2, $3::date, $4, false, null, null, $5, $6, null)`, [p, ocToda, hoy, monto, v, caja])
    await como(null)
  }
  const tarjetaToda = async () => {
    await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
    return limpio(await (await abrir(ocToda)).textContent())
  }
  await pagar9(total)
  // Pagada entera por su boleta, el proveedor entrega factura y Logística la anexa.
  const [{ id: anexo9 }] = await consulta(`select gen_random_uuid() as id`)
  await como('logistica')
  await subir('documentos-compras', `compra/${ocToda}/${anexo9}.pdf`, 'logistica')
  await consulta(
    `insert into documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision)
     values ($1, $2, 'FACTURA', 'factura.pdf', $3, 'application/pdf', $4, $5, $6, $7::date)`,
    [anexo9, ocToda, `compra/${ocToda}/${anexo9}.pdf`, PDF.length, ids[CUENTAS.logistica], `F090-${SUFIJO}`, hoy],
  )
  await como(null)
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  await (await abrir(ocToda)).locator('[data-registrar-devolucion]').click()
  const vv = t.pagina.locator('[role="dialog"]')
  await vv.waitFor()
  await vv.locator('input[name="monto"]').fill('100')
  comprobar((await vv.locator('select[name="deja"]').count()) === 0, 'con la factura anexada, la ventana de la devolución no pregunta si la OC queda pagada')
  await vv.locator('input[name="operacion"]').fill(`DEV9-${SUFIJO}`)
  await vv.locator('select[name="caja_id"]').selectOption(await vv.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value'))
  await vv.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
  // Con la ventana abierta, Logística anula el anexo: la OC queda sin factura y la base pide la respuesta.
  await como('logistica')
  await consulta(`select public.anular_documento_compra($1, 'No era de esta OC: prueba de la ventana vieja')`, [anexo9])
  await como(null)
  await vv.getByRole('button', { name: 'Registrar la devolución' }).click()
  // La ventana se corrige con lo que dijo la base y lo cuenta en una nota: no es un error.
  const notaIda = vv.locator('[data-ventana-corregida]')
  await notaIda.waitFor({ timeout: 30000 }).catch(() => {})
  const rechazo = limpio(await notaIda.textContent({ timeout: 500 }).catch(() => ''))
  const alertaIda = limpio(await vv.locator('[role="alert"]').textContent({ timeout: 500 }).catch(() => ''))
  const preguntaTras = await hasta(() => vv.locator('select[name="deja"]').count(), (n) => n === 1)
  const escrito = {
    monto: await vv.locator('input[name="monto"]').inputValue(),
    operacion: await vv.locator('input[name="operacion"]').inputValue(),
    archivos: await vv.locator('input[name="archivo"]').evaluate((i) => i.files?.length ?? 0),
  }
  comprobar(rechazo.includes('Mientras escribías, la OC se quedó sin su factura y se paga por su boleta') && !alertaIda && preguntaTras === 1
      && escrito.monto === '100' && escrito.operacion === `DEV9-${SUFIJO}` && escrito.archivos === 1 && (await devolucionesDe(ocToda)).length === 0,
    `anulado el anexo con la ventana abierta, la base pide la respuesta y la ventana la muestra sin perder lo escrito, con una nota y no como error («${rechazo}»${alertaIda ? `, alerta «${alertaIda}»` : ''}, pregunta ${preguntaTras}, ${JSON.stringify(escrito)})`)
  // No se repinta la página: la tarjeta pasaría a otra lista y la ventana se cerraría sola con lo escrito.
  await t.pagina.waitForTimeout(4000)
  comprobar((await vv.isVisible()) && (await vv.locator('select[name="deja"]').count()) === 1 && (await vv.locator('input[name="monto"]').inputValue()) === '100',
    'unos segundos después, la ventana sigue abierta, con la pregunta y lo escrito')
  // Con la misma ventana abierta, Logística anexa otra factura y después la anula: la nota dice cada vez lo que
  // pasó (comparando con lo que la ventana mostraba, no con cómo se abrió), y la pregunta se va y vuelve.
  const anexar9 = async (numero) => {
    const [{ id: a }] = await consulta(`select gen_random_uuid() as id`)
    await como('logistica')
    await subir('documentos-compras', `compra/${ocToda}/${a}.pdf`, 'logistica')
    await consulta(
      `insert into documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision)
       values ($1, $2, 'FACTURA', 'factura.pdf', $3, 'application/pdf', $4, $5, $6, $7::date)`,
      [a, ocToda, `compra/${ocToda}/${a}.pdf`, PDF.length, ids[CUENTAS.logistica], numero, hoy],
    )
    await como(null)
    return a
  }
  // Manda y espera la nota nueva: con texto y distinta de la de antes.
  const notaTras = async (antes) => {
    await vv.getByRole('button', { name: 'Registrar la devolución' }).click()
    return hasta(async () => limpio(await notaIda.textContent({ timeout: 500 }).catch(() => '')), (x) => x !== '' && x !== antes, 30000)
  }
  const anexo9c = await anexar9(`F092-${SUFIJO}`)
  await vv.locator('select[name="deja"]').selectOption('si')
  const llegaOtraVez = await notaTras(rechazo)
  const preguntaConFactura = await vv.locator('select[name="deja"]').count()
  await como('logistica')
  await consulta(`select public.anular_documento_compra($1, 'No era de esta OC: prueba de la ventana que va y vuelve')`, [anexo9c])
  await como(null)
  const seVaOtraVez = await notaTras(llegaOtraVez)
  const preguntaSinFactura = await hasta(() => vv.locator('select[name="deja"]').count(), (n) => n === 1)
  comprobar(llegaOtraVez.includes('Mientras escribías, le llegó su factura a la OC') && preguntaConFactura === 0
      && seVaOtraVez.includes('Mientras escribías, la OC se quedó sin su factura') && preguntaSinFactura === 1
      && (await vv.locator('input[name="monto"]').inputValue()) === '100' && (await devolucionesDe(ocToda)).length === 0,
    `con la ventana abierta, la factura vuelve y se va otra vez: la nota dice «le llegó» y después «se quedó sin», no «cambió lo pagado», y la pregunta se va y vuelve («${llegaOtraVez}» / «${seVaOtraVez}»)`)
  await vv.locator('select[name="deja"]').selectOption('no')
  await vv.getByRole('button', { name: 'Registrar la devolución' }).click()
  const errorNo = await esperarVentana(t.pagina)
  const devs9 = await hasta(() => devolucionesDe(ocToda), (x) => x.length === 1)
  comprobar(!errorNo && devs9.length === 1 && devs9[0].monto === 100 && devs9[0].deja_pagada === false,
    `contestada, entra una devolución, sin «queda pagada»${errorNo ? ` (dijo «${errorNo}»)` : ''}`)
  const conConsejo = await tarjetaToda()
  comprobar(conConsejo.includes('El proveedor devolvió S/ 100.00 de lo pagado y a la OC le faltan S/ 100.00, que se pagan aquí. Si con lo que quedaba ya estaba pagada, anula la devolución'),
    `la tarjeta ofrece anularla y registrarla con «Sí», porque anularla entra: «${conConsejo.slice(0, 320)}»`)
  // La vuelta: con la página cargada sin factura, Logística le anexa otra. La ventana pregunta, la base rechaza
  // el «Sí» y la ventana quita la pregunta con una nota; cerrada sin registrar, la tarjeta de atrás se repinta.
  const [{ id: anexo9b }] = await consulta(`select gen_random_uuid() as id`)
  await como('logistica')
  await subir('documentos-compras', `compra/${ocToda}/${anexo9b}.pdf`, 'logistica')
  await consulta(
    `insert into documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision)
     values ($1, $2, 'FACTURA', 'factura.pdf', $3, 'application/pdf', $4, $5, $6, $7::date)`,
    [anexo9b, ocToda, `compra/${ocToda}/${anexo9b}.pdf`, PDF.length, ids[CUENTAS.logistica], `F091-${SUFIJO}`, hoy],
  )
  await como(null)
  await (await abrir(ocToda)).locator('[data-registrar-devolucion]').click()
  await vv.waitFor()
  await vv.locator('input[name="monto"]').fill('50')
  const preguntaAntes = await vv.locator('select[name="deja"]').count()
  if (preguntaAntes === 1) await vv.locator('select[name="deja"]').selectOption('si')
  await vv.locator('input[name="operacion"]').fill(`DEV9V-${SUFIJO}`)
  await vv.locator('select[name="caja_id"]').selectOption(await vv.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value'))
  await vv.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
  await t.pagina.evaluate(() => {
    window.__sinRecargar = 1
  })
  await vv.getByRole('button', { name: 'Registrar la devolución' }).click()
  const notaVuelta = vv.locator('[data-ventana-corregida]')
  await notaVuelta.waitFor({ timeout: 30000 }).catch(() => {})
  const vuelta = limpio(await notaVuelta.textContent({ timeout: 500 }).catch(() => ''))
  const alertaVuelta = limpio(await vv.locator('[role="alert"]').textContent({ timeout: 500 }).catch(() => ''))
  comprobar(preguntaAntes === 1 && vuelta.includes('Mientras escribías, le llegó su factura a la OC') && !alertaVuelta
      && (await vv.locator('select[name="deja"]').count()) === 0 && (await vv.locator('input[name="monto"]').inputValue()) === '50'
      && (await devolucionesDe(ocToda)).length === 1,
    `la vuelta: anexada la factura con la ventana abierta, la base rechaza el «Sí» y la ventana quita la pregunta con una nota, sin perder lo escrito («${vuelta}»${alertaVuelta ? `, alerta «${alertaVuelta}»` : ''}, preguntaba ${preguntaAntes})`)
  await vv.getByRole('button', { name: 'Cancelar', exact: true }).click()
  const repintada = await hasta(async () => limpio(await t.pagina.locator(`article#compra-${ocToda}`).textContent().catch(() => '')), (x) => x.includes('Llegó factura'))
  comprobar(repintada.includes('Llegó factura') && (await t.pagina.evaluate(() => window.__sinRecargar)) === 1,
    `cerrada sin registrar, la tarjeta de atrás se repinta con la factura que llegó, sin recargar la página: «${repintada.slice(0, 200)}»`)
  await como('logistica')
  await consulta(`select public.anular_documento_compra($1, 'No era de esta OC: prueba de la vuelta')`, [anexo9b])
  await como(null)
  // Con la ventana abierta para devolver todo lo neto (S/ 261.50, sin pregunta), Tesorería paga S/ 50 a cuenta en
  // otra sesión: la base pide la respuesta, y la ventana, que no sabe cuánto quedó, pide cerrarla para verla al día.
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  await (await abrir(ocToda)).locator('[data-registrar-devolucion]').click()
  await vv.waitFor()
  await vv.locator('input[name="monto"]').fill('261.50')
  const preguntaOtro = await vv.locator('select[name="deja"]').count()
  await vv.locator('input[name="operacion"]').fill(`DEV9O-${SUFIJO}`)
  await vv.locator('select[name="caja_id"]').selectOption(await vv.locator('select[name="caja_id"] option', { hasText: CAJA }).getAttribute('value'))
  await vv.locator('input[name="archivo"]').setInputFiles(join(archivos, 'voucher.pdf'))
  await pagar9(50)
  await vv.getByRole('button', { name: 'Registrar la devolución' }).click()
  const notaOtro = vv.locator('[data-ventana-corregida]')
  await notaOtro.waitFor({ timeout: 30000 }).catch(() => {})
  const otro = limpio(await notaOtro.textContent({ timeout: 500 }).catch(() => ''))
  const alertaOtro = limpio(await vv.locator('[role="alert"]').textContent({ timeout: 500 }).catch(() => ''))
  const registraOtro = await vv.getByRole('button', { name: 'Registrar la devolución' }).isEnabled()
  comprobar(preguntaOtro === 0 && otro.includes('Mientras escribías, cambió lo pagado de la OC: cierra esta ventana para verla al día')
      && !alertaOtro && !registraOtro && (await devolucionesDe(ocToda)).length === 1,
    `con lo pagado cambiado en otra sesión, la nota no inventa una factura, pide cerrar la ventana y no deja registrar («${otro}»${alertaOtro ? `, alerta «${alertaOtro}»` : ''}, preguntaba ${preguntaOtro}, botón ${registraOtro ? 'activo' : 'apagado'})`)
  await vv.getByRole('button', { name: 'Cancelar', exact: true }).click()
  // Con esos S/ 50 pagados, sin la devolución lo pagado pasaría del total y anularla no entra.
  const sinConsejo = await tarjetaToda()
  comprobar(sinConsejo.includes('El proveedor devolvió S/ 100.00 de lo pagado y a la OC le faltan S/ 50.00, que se pagan aquí.')
      && !sinConsejo.includes('Si con lo que quedaba'),
    `pagado después lo que faltaba en parte, ya no ofrece anular la devolución, que la base rechazaría: «${sinConsejo.slice(0, 320)}»`)
  await (await abrir(ocToda)).locator(`[data-anular-devolucion="${devs9[0].id}"]`).click()
  const vn = t.pagina.locator('[role="dialog"]')
  await vn.waitFor()
  const noSe = limpio(await vn.textContent())
  comprobar(noSe.includes('No se puede anular todavía: sin ella, lo pagado por la boleta (S/ 411.50) pasaría de su total (S/ 361.50): para anularla, antes tienen que quedar registrados otros S/ 50.00 devueltos. Registra lo que el proveedor devolvió y todavía no está registrado y enseguida anula esta. Si no llega a esa cifra, se le pagó de más: no registres nada más todavía; pídele la diferencia y, cuando entre, registra lo que falte y enseguida anula esta. Si pregunta si la OC queda pagada, contesta cómo quedará después de anular esta.')
      && !noSe.includes('La OC queda pagada') && (await vn.getByRole('button', { name: 'Anular', exact: true }).count()) === 0,
    `la ventana de anularla dice por qué no se puede, en vez de prometer cómo queda la OC: «${noSe.slice(0, 300)}»`)
  await vn.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  const porPagarAntes = await t.pagina.locator('p', { hasText: 'Por pagar: S/' }).first().textContent().catch(() => '')
  const todo = await devolver(ocToda, '311.50', `DEV9B-${SUFIJO}`)
  comprobar(!todo.pregunto && !todo.error && todo.aviso.includes('Devolución registrada'),
    `el proveedor devuelve lo que quedaba: no pregunta y entra${todo.error ? ` (dijo «${todo.error}»)` : ''}`)
  const devueltaDice = 'El proveedor devolvió todo lo pagado: la OC queda devuelta y se paga de nuevo solo si te la vuelve a cobrar.'
  comprobar(todo.enVivo.includes(devueltaDice) && todo.aviso.includes(devueltaDice),
    `la ventana y el aviso dicen lo mismo que la tarjeta, no que vuelve a deber: «${todo.enVivo.slice(-160)}» / «${todo.aviso}»`)
  const devuelta = await tarjetaToda()
  comprobar(devuelta.includes('El proveedor ya devolvió todo lo que se pagó por su boleta: págala de nuevo solo si te la vuelve a cobrar.')
      && !devuelta.includes('Si con lo que quedaba'),
    `devuelto todo, la tarjeta no pide un «Sí» imposible: «${devuelta.slice(0, 320)}»`)
  comprobar(devuelta.includes('Devuelta') && devuelta.includes('Devuelta el ') && !devuelta.includes('Vence') && !devuelta.includes('Venció'),
    `y no se cuenta como deuda que vence: dice «Devuelta el …» en vez del vencimiento: «${devuelta.slice(0, 200)}»`)
  const tarjeta9 = t.pagina.locator(`article#compra-${ocToda}`)
  const clasePago = (await tarjeta9.locator('[data-pagar-compra]').getAttribute('class').catch(() => '')) ?? ''
  comprobar(!devuelta.includes('Saldo') && devuelta.includes('Total S/ 361.50') && devuelta.includes('Pagado S/ 411.50 · devuelto S/ 411.50')
      && clasePago.includes('bg-transparent'),
    `ni parece una deuda: sin «Saldo», con lo pagado y lo devuelto, y «Registrar pago» de contorno («${devuelta.slice(0, 260)}»)`)
  // En el orden del documento: desde el plan 11.1 las tarjetas van repartidas en grupos por vencimiento.
  const orden = await t.pagina.locator('#compras-con-boleta article').evaluateAll((as) => as.map((x) => x.dataset.devuelta === 'true'))
  comprobar(orden.length > 1 && orden.every((d, i) => !d || orden.slice(i).every(Boolean)),
    `y va al final de la lista, con las otras devueltas, no entre las que se deben (${orden.map((d) => (d ? 'D' : '·')).join('')})`)
  comprobar((await pagoSegunAdquisiciones(ocToda)) === 'DEVUELTA', 'Adquisiciones la da por devuelta, no por pagar')
  await t.pagina.goto(`${BASE}/adquisiciones?q=${encodeURIComponent(nombre(ocToda))}`, { waitUntil: 'networkidle' })
  const filaAdq = limpio(
    await t.pagina.locator(`[data-orden="${nombre(ocToda)}"]:visible, [data-orden-telefono="${nombre(ocToda)}"]:visible`).first().textContent().catch(() => ''),
  )
  comprobar(filaAdq.includes('Devuelta') && !filaAdq.includes('Por pagar') && !filaAdq.includes('Pagar en Cuentas por pagar') && !filaAdq.includes('a cuenta'),
    `y su fila lo dice, sin mandar a pagarla ni llamar «a cuenta» a su pago: «${filaAdq.slice(0, 400)}»`)
  await t.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const porPagarDespues = await t.pagina.locator('p', { hasText: 'Por pagar: S/' }).first().textContent().catch(() => '')
  const soles = (t) => Number(/Por pagar: S\/ ([\d,]+\.\d{2})/.exec(t ?? '')?.[1]?.replace(/,/g, '') ?? NaN)
  comprobar(Math.round((soles(porPagarAntes) - soles(porPagarDespues)) * 100) / 100 === 50,
    `el «Por pagar» del encabezado deja de contar los S/ 50 que debía y no suma lo devuelto (${soles(porPagarAntes)} → ${soles(porPagarDespues)})`)
  await t.contexto.close()
  const g = await entrar('gerencia')
  await g.pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const tarjetaG = g.pagina.locator(`article#compra-${ocToda}`)
  const plegadaG = g.pagina.locator('details', { has: tarjetaG })
  await abrirPlegada(plegadaG)
  const textoG = limpio(await tarjetaG.textContent())
  comprobar(textoG.includes('El proveedor ya devolvió todo lo que se pagó por su boleta: Tesorería la paga de nuevo solo si se la vuelve a cobrar.'),
    `Gerencia lee lo mismo, dicho para quien no paga: «${textoG.slice(0, 320)}»`)
  await g.contexto.close()
}

// ---------------------------------------------------------------- 4. Logística adjunta la factura y el contrato de la OS
{
  const { pagina, contexto } = await entrar('logistica')
  await pagina.goto(`${BASE}/compras/servicios`, { waitUntil: 'networkidle' })
  const fila = pagina.locator(`tr[data-servicio="${NUMERO_OS}"]`)
  comprobar((await fila.count()) === 1, `Logística ve la ${NUMERO_OS} en Órdenes de servicio`)
  const v = pagina.locator('[role="dialog"]')
  await fila.locator(`[data-adjuntar-documento-servicio="${NUMERO_OS}"]`).click()
  await v.waitFor()
  comprobar((await v.locator('select[name="tipo"]').inputValue()) === 'FACTURA', 'la ventana abre con «Factura»')
  await v.locator('input[name="numero"]').fill(` e001-${SUFIJO} `)
  await v.locator('input[name="archivo"]').setInputFiles(join(archivos, 'factura-os.pdf'))
  await tresToques(v.getByRole('button', { name: 'Adjuntar', exact: true }))
  let error = await esperarVentana(pagina)
  comprobar(!error, `adjunta la factura${error ? ` (dijo «${error}»)` : ''}`)
  const facturas = await hasta(
    () => consulta(`select tipo, numero, ruta_storage, subido_por from documentos_orden_servicio where orden_servicio_id = $1 and tipo = 'FACTURA'`, [os]),
    (r) => r.length > 0,
  )
  comprobar(facturas.length === 1, `tres toques dejan una factura (${facturas.length})`)
  comprobar(facturas[0]?.numero === `E001-${SUFIJO}` && facturas[0]?.subido_por === ids[CUENTAS.logistica], 'con su número en mayúsculas y quién la subió')
  comprobar((await objeto('documentos-servicio', facturas[0]?.ruta_storage)) === 1, 'el archivo está en storage.objects')

  await fila.locator(`[data-adjuntar-documento-servicio="${NUMERO_OS}"]`).click()
  await v.waitFor()
  await v.locator('select[name="tipo"]').selectOption('CONTRATO')
  comprobar((await v.locator('input[name="numero"]').count()) === 0, 'el contrato no pide número')
  await v.locator('input[name="archivo"]').setInputFiles(join(archivos, 'contrato-os.pdf'))
  await v.getByRole('button', { name: 'Adjuntar', exact: true }).click()
  error = await esperarVentana(pagina)
  comprobar(!error, `adjunta el contrato${error ? ` (dijo «${error}»)` : ''}`)
  const tiene = (t) => t.includes(`Factura E001-${SUFIJO}`) && t.includes('Contrato')
  const textoFila = await hasta(async () => limpio(await fila.innerText()), tiene)
  comprobar(tiene(textoFila), `la fila muestra los dos documentos${tiene(textoFila) ? '' : `: «${textoFila.slice(0, 200)}»`}`)
  comprobar((await consulta(`select count(*)::int as n from documentos_orden_servicio where orden_servicio_id = $1 and tipo = 'CONTRATO'`, [os]))[0].n === 1,
    'el contrato queda en la base')
  // A la altura del «Anular» de la OS, el del documento dice qué anula.
  const anulan = (await fila.locator('[data-anular-documento-servicio]').allInnerTexts()).map(limpio)
  comprobar(anulan.join(' | ') === 'Anular factura | Anular contrato', `cada documento dice qué anula: ${anulan.join(' | ')}`)
  await pagina.screenshot({ path: join(CAPTURAS, 'os-documentos.png'), fullPage: true })

  // 4b. La OS nueva lleva su contrato desde que se emite, si ya está («al crearlos o
  // que se quede opcional para que después lo adjunten», DKS por el hilo del costeo).
  const DESCRIPCION = `Torneado de prueba con su contrato (${SUFIJO})`
  const emitidas = () =>
    consulta(`select id, numero from ordenes_servicio where proveedor_id = $1 and descripcion = $2`, [proveedor, DESCRIPCION])
  await pagina.getByRole('button', { name: 'Nueva orden de servicio' }).click()
  await v.waitFor()
  await v.locator('#os-proveedor').click()
  await pagina.locator('[role="option"]', { hasText: PROVEEDOR }).first().click()
  await v.locator('#os-descripcion').fill(DESCRIPCION)
  await v.locator('#os-codigo').fill('PLA_SR_O4_1_26/21')
  await v.locator('#os-monto').fill('800')
  await v.locator('#os-detraccion').selectOption('037')
  // Un archivo que no es PDF ni foto no deja emitir: no queda una OS sin el contrato que se eligió.
  await v.locator('#os-contrato').setInputFiles({ name: 'contrato.txt', mimeType: 'text/plain', buffer: Buffer.from('no es un pdf') })
  await v.getByRole('button', { name: 'Emitir orden de servicio' }).click()
  const rechazo = await esperarVentana(pagina)
  comprobar(rechazo.includes('PDF') && (await v.isVisible()), `un contrato que no es PDF ni foto se rechaza antes de emitir («${rechazo}»)`)
  comprobar((await emitidas()).length === 0, 'y la OS no se emite')
  await v.locator('#os-contrato').setInputFiles(join(archivos, 'contrato-os.pdf'))
  await tresToques(v.getByRole('button', { name: 'Emitir orden de servicio' }))
  error = await esperarVentana(pagina)
  comprobar(!error, `emite la OS con su contrato${error ? ` (dijo «${error}»)` : ''}`)
  const nuevas = await hasta(emitidas, (r) => r.length > 0)
  comprobar(nuevas.length === 1, `tres toques emiten una OS (${nuevas.length})`)
  const contratos = await hasta(
    () => consulta(`select ruta_storage, subido_por from documentos_orden_servicio where orden_servicio_id = $1 and tipo = 'CONTRATO'`, [nuevas[0]?.id]),
    (r) => r.length > 0,
  )
  comprobar(contratos.length === 1 && contratos[0].subido_por === ids[CUENTAS.logistica], 'con su contrato adjunto, por Logística')
  comprobar((await objeto('documentos-servicio', contratos[0]?.ruta_storage)) === 1, 'y el archivo en storage.objects')
  const avisoNueva = limpio(await pagina.locator('[role="status"]').filter({ hasText: /\S/ }).first().innerText().catch(() => ''))
  comprobar(avisoNueva.includes(nuevas[0]?.numero ?? '¿?') && avisoNueva.includes('Su contrato quedó adjunto'), `el aviso lo dice: «${avisoNueva}»`)
  const filaNueva = pagina.locator(`tr[data-servicio="${nuevas[0]?.numero}"]`)
  const conContrato = await hasta(async () => limpio(await filaNueva.innerText().catch(() => '')), (t) => t.includes('Contrato'))
  comprobar(conContrato.includes('Contrato'), 'y su fila muestra el contrato')

  // 4c. Si la OS entra y su contrato no (aquí se corta la subida), la OS queda
  // emitida y el aviso dice por qué y dónde adjuntarlo.
  const SIN_SENAL = `Doblado de prueba sin señal para el contrato (${SUFIJO})`
  cortando = true
  await pagina.route('**/storage/v1/object/documentos-servicio/**', (r) => r.abort())
  await pagina.getByRole('button', { name: 'Nueva orden de servicio' }).click()
  await v.waitFor()
  await v.locator('#os-proveedor').click()
  await pagina.locator('[role="option"]', { hasText: PROVEEDOR }).first().click()
  await v.locator('#os-descripcion').fill(SIN_SENAL)
  await v.locator('#os-codigo').fill('PLA_SR_O4_1_26/21')
  await v.locator('#os-monto').fill('800')
  await v.locator('#os-detraccion').selectOption('037')
  await v.locator('#os-contrato').setInputFiles(join(archivos, 'contrato-os.pdf'))
  await v.getByRole('button', { name: 'Emitir orden de servicio' }).click()
  error = await esperarVentana(pagina)
  await pagina.unroute('**/storage/v1/object/documentos-servicio/**')
  cortando = false
  const [cortada] = await hasta(
    () => consulta(`select id, numero from ordenes_servicio where proveedor_id = $1 and descripcion = $2`, [proveedor, SIN_SENAL]),
    (r) => r.length > 0,
  )
  comprobar(!error && Boolean(cortada), `la OS queda emitida aunque su contrato no subió${error ? ` (dijo «${error}»)` : ''}`)
  comprobar((await consulta(`select count(*)::int as n from documentos_orden_servicio where orden_servicio_id = $1`, [cortada?.id]))[0].n === 0,
    'sin documento anotado')
  const falta = limpio(await pagina.locator('[role="alert"]', { hasText: 'El contrato no subió' }).innerText().catch(() => ''))
  comprobar(falta.includes('revisa la señal') && falta.includes('Adjuntar documento') && !falta.includes('vuelve a intentar'),
    `y se avisa por qué y dónde adjuntarlo, sin pedir reintentar en una ventana que ya se cerró: «${falta}»`)
  const ofrece = await hasta(() => pagina.locator(`tr[data-servicio="${cortada?.numero}"] [data-adjuntar-documento-servicio]`).count(), (n) => n === 1)
  comprobar(ofrece === 1, 'su fila ofrece adjuntarlo')
  await contexto.close()
}

// ---------------------------------------------------------------- 5. Tesorería los ve al pagar la OS
{
  const { pagina, contexto } = await entrar('tesoreria')
  await pagina.goto(`${BASE}/tesoreria/pagos-de-servicio`, { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator('article', { hasText: NUMERO_OS })
  const texto = limpio(await tarjeta.locator('[data-para-pagar]').innerText().catch(() => ''))
  console.log(`       la OS: ${texto}`)
  comprobar(texto.includes(`Factura E001-${SUFIJO}`) && texto.includes('Contrato') && texto.includes(CUENTA_PROVEEDOR),
    'Pagos de servicio muestra la factura, el contrato y la cuenta del proveedor')
  comprobar(!limpio(await tarjeta.innerText()).includes('Falta la factura'), 'y ya no pide la factura')
  await tarjeta.getByRole('button', { name: 'Registrar pago' }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  const enVentana = limpio(await v.locator('[data-para-pagar]').innerText().catch(() => ''))
  comprobar(enVentana.includes(`Factura E001-${SUFIJO}`) && enVentana.includes(CUENTA_PROVEEDOR), 'la ventana de pago también')
  await v.getByRole('button', { name: 'Cancelar' }).click()
  await contexto.close()
}

// ---------------------------------------------------------------- 6. Gerencia consulta sin pagar
{
  const { pagina, contexto } = await entrar('gerencia')
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator(`article#compra-${oc[0]}`).count()) === 1, 'Gerencia ve la OC con boleta')
  const enFactura = limpio(await pagina.locator(`article#factura-${factura} [data-para-pagar]`).innerText().catch(() => ''))
  comprobar(enFactura.includes(`PDF de la ${nombre(oc[1])}`) && enFactura.includes(CUENTA_PROVEEDOR), 'y en la factura, el PDF de su OC y a dónde se transfiere')
  comprobar((await pagina.locator('[data-pagar-compra]').count()) === 0, 'sin ningún botón de pagar')
  await pagina.goto(`${BASE}/adquisiciones`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-pasar-compra]').count()) === 0, 'ni el de pasar a Tesorería una OC de antes')
  await contexto.close()
}

// ---------------------------------------------------------------- 7. En el teléfono
{
  const { pagina, contexto } = await entrar('tesoreria', { width: 390, height: 844 })
  await pagina.goto(`${BASE}/tesoreria/por-pagar`, { waitUntil: 'networkidle' })
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `Cuentas por pagar no se ensancha en el teléfono (${ancho} px)`)
  await pagina.locator(`article#compra-${oc[0]} [data-pagar-compra]`).click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  const caja = await v.boundingBox()
  comprobar(caja && caja.width <= 390, `la ventana de pago entra en la pantalla (${Math.round(caja?.width ?? 0)} px)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'boleta-telefono.png') })
  await contexto.close()
}

await navegador.close()
await base.end()
comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`)
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo en orden')
process.exit(fallas.length ? 1 : 0)
