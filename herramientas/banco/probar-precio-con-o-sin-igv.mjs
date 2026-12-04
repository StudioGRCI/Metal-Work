/**
 * El precio del insumo se escribe con IGV o sin IGV, con hasta diez decimales
 * (migración 20261203510000). Clic real con la cuenta de cada puesto (nunca
 * ADMIN), en monitor (1440) y en teléfono (390), mirando la base después:
 *
 *   1. Logística, «Nueva OC directa»: un precio de once decimales se rechaza en
 *      su campo y no deja emitir; la plancha va a 7 × S/ 25.00 CON IGV y el
 *      perno a 3 × S/ 10.123456789 SIN IGV. La ventana dice el precio sin IGV
 *      de la plancha (21.186440678), su importe (148.31) y subtotal 178.68,
 *      IGV 32.16 y total 210.84. Emitida, la base guarda el precio con IGV
 *      como se escribió, saca el otro, y `montos_de_compras` y
 *      `total_orden_compra` dan lo mismo que la ventana.
 *   2. Gerencia, en Aprobación, ve el mismo IGV y total, y el precio con IGV de
 *      la plancha bajo su precio sin IGV; aprueba.
 *   3. Logística descarga el PDF: trae el precio con sus decimales, «25.00 con
 *      IGV» y los tres montos.
 *   4. Logística corrige el perno a S/ 11.95 CON IGV: la base guarda 11.95 y
 *      saca 10.1271186441; el total pasa a 210.85 y el historial lo dice.
 *   5. Logística pone un precio CON IGV en la valorización del almacén (11.80):
 *      el almacén guarda 10.00 sin IGV y lo escrito.
 *   6. La OC que nace de los materiales de una OT: 4 × S/ 29.50 CON IGV da
 *      base 100.00, IGV 18.00 y total 118.00.
 *   7. El precio que quedó pendiente en una OC ya emitida (las de antes de que
 *      fuera obligatorio): en el tablero de la OT, 29.50 CON IGV deja 25 sin IGV.
 *
 * Las cuentas hechas a mano están en el check 543. Enciende la regla de
 * aprobación desde S/ 0 mientras corre y la deja como estaba.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_CHROMIUM,
 * CAPTURAS, BANCO_BASE, y el correo de cada cuenta si no es
 * `<puesto>.local@metalwork.test` (LOGISTICA=…, GERENCIA=…).
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact, esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const cuenta = (puesto) => process.env[puesto.toUpperCase()] ?? `${puesto}.local@metalwork.test`
const CUENTAS = { logistica: cuenta('logistica'), gerencia: cuenta('gerencia'), administracion: cuenta('administracion') }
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
async function hasta(leer, cumple, ms = 20000) {
  const fin = Date.now() + ms
  let v = await leer()
  while (!cumple(v) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 250))
    v = await leer()
  }
  return v
}

const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
const MONITOR = { width: 1440, height: 900 }
const TELEFONO = { width: 390, height: 844 }
const errores = []
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(puesto, viewport = MONITOR) {
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, timezoneId: 'America/Lima', hasTouch: viewport.width < 500 })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${puesto}: ${m.text().slice(0, 300)}`)
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', CUENTAS[puesto])
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${CUENTAS[puesto]}`)
  await pagina.waitForLoadState('networkidle')
  return { pagina, contexto }
}

const captura = (loc, nombre) => loc.screenshot({ path: join(CAPTURAS, nombre), animations: 'disabled' })
/** Nada se sale de costado: ni la página ni la ventana. */
async function sinDesborde(pagina, donde) {
  const sobra = await pagina.evaluate((selector) => {
    const de = (el) => (el ? el.scrollWidth - el.clientWidth : 0)
    return { pagina: de(document.documentElement), ventana: de(document.querySelector(selector)) }
  }, VENTANA)
  comprobar(sobra.pagina <= 1 && sobra.ventana <= 1, `${donde}: nada se desliza de costado (${JSON.stringify(sobra)})`)
}

async function elegir(pagina, disparador, texto) {
  await disparador.click()
  const caja = pagina.locator('input[type="search"]:focus')
  await caja.waitFor({ timeout: 10000 })
  await caja.fill(texto)
  await pagina.locator('[role="option"]', { hasText: texto }).first().click()
}

// ---------------------------------------------------------------- siembra
const SUFIJO = String(100000 + (Date.now() % 900000))
const PROVEEDOR = `PROVEEDOR PRECIO IGV ${SUFIJO}`
const PLANCHA = `Plancha precio IGV ${SUFIJO}`
const PERNO = `Perno precio IGV ${SUFIJO}`
const MOTIVO = `Reposición con precio con IGV ${SUFIJO}`
const ids = Object.fromEntries((await consulta(`select correo, id from usuarios where correo = any($1)`, [Object.values(CUENTAS)])).map((f) => [f.correo, f.id]))
for (const [p, c] of Object.entries(CUENTAS)) if (!ids[c]) throw new Error(`Falta la cuenta de ${p} (${c}) en la base del banco: preparar.sh crea las cuentas locales.`)
async function como(puesto) {
  const sub = puesto ? ids[CUENTAS[puesto]] : ''
  await consulta(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $3, false),
                         set_config('request.jwt.claims', $2, false)`, [sub, puesto ? JSON.stringify({ sub, role: 'authenticated' }) : '', puesto ? 'authenticated' : ''])
}
async function rucLibre() {
  for (;;) {
    const cuerpo = `20${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
    const [fila] = await consulta(
      `select n from (select $1 || d as n from generate_series(0, 9) d) x
        where public.ruc_es_valido(n) and not exists (select 1 from proveedores t where t.numero_documento = n) limit 1`,
      [cuerpo],
    )
    if (fila) return fila.n
  }
}
const [{ id: proveedor }] = await consulta(
  `insert into proveedores (numero_documento, razon_social, direccion, telefono) values ($1, $2, 'Av. Argentina 543, Lima', '999 543 543') returning id`,
  [await rucLibre(), PROVEEDOR],
)
const [{ id: und }] = await consulta(`select id from unidades_medida where codigo = 'UND'`)
const [{ id: cat }] = await consulta(`select id from categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1`)
const material = async (codigo, descripcion) =>
  (await consulta(`insert into materiales (codigo, descripcion, categoria_id, unidad_medida_id) values ($1, $2, $3, $4) returning id`, [codigo, descripcion, cat, und]))[0].id
const plancha = await material(`IGV-PL-${SUFIJO}`, PLANCHA)
const perno = await material(`IGV-PE-${SUFIJO}`, PERNO)

// La regla de aprobación desde S/ 0, para que la OC pase por Gerencia; al final vuelve a como estaba.
const [reglaDeAntes] = await consulta(`select activa, monto_desde, rol_aprobador_id from regla_aprobacion_compras`)
await como('gerencia')
await consulta(`select public.fijar_regla_aprobacion_compras(true, 0, (select id from roles where codigo = 'GERENTE'))`)
await como(null)

const lineasDe = (oc) =>
  consulta(
    `select m.descripcion, d.cantidad::float as cantidad, d.precio_unitario::text as sin, d.precio_con_igv::text as con
       from orden_compra_material_detalles d join materiales m on m.id = d.material_id
      where d.orden_compra_id = $1 order by m.descripcion`,
    [oc],
  )
const montosDe = async (oc) =>
  (await consulta(`select m.subtotal::text, m.igv::text, m.total::text, public.total_orden_compra($1)::text as tesoreria from public.montos_de_compras(array[$1::uuid]) m`, [oc]))[0]

let oc = null
let otDeLaPrueba = null
let ocDeLaOt = null
try {
  // ---------------------------------------------------------------- 1. Logística emite la OC directa
  {
    const { pagina, contexto } = await entrar('logistica')
    const v = pagina.locator(VENTANA)
    await pagina.goto(`${BASE}/compras/ordenes`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: /Nueva OC directa/ }).first().click()
    await v.waitFor()
    await elegir(pagina, v.locator('#ocd-proveedor'), PROVEEDOR)
    await v.locator('#ocd-motivo').fill(MOTIVO)
    await elegir(pagina, v.locator('[id^="ocd-mat-"]').first(), PLANCHA)
    await v.locator('[id^="ocd-cant-"]').first().fill('7')
    const precio1 = v.locator('[id^="ocd-precio-"]').first()
    const modo = (i) => v.locator('[data-modo-del-precio]').nth(i)
    comprobar((await modo(0).inputValue()) === 'sin', '[OC] el precio nace «Sin IGV», como hasta hoy')

    // Once decimales: lo dice el campo y no deja emitir.
    await precio1.fill('1.12345678901')
    const emitir = v.getByRole('button', { name: 'Emitir orden de compra' })
    comprobar(
      limpio(await v.innerText()).includes('Escribe el precio con punto decimal y hasta diez decimales.') && (await emitir.isDisabled()),
      '[OC] un precio de once decimales lo rechaza su campo y «Emitir orden de compra» no se deja tocar',
    )

    // La coma no se pierde sin avisar: «12,5» no queda en 125, lo dice el campo.
    await precio1.fill('12,5')
    comprobar(
      (await precio1.inputValue()) === '12,5' && limpio(await v.innerText()).includes('Usa punto para los decimales') && (await emitir.isDisabled()),
      '[OC] un precio con coma («12,5») se queda como se escribió, el campo dice que va con punto y no deja emitir',
    )
    await precio1.fill('-5')
    comprobar(limpio(await v.innerText()).includes('El precio no puede ser negativo.'), '[OC] un precio negativo dice que no puede ser negativo')

    await precio1.fill('25')
    await modo(0).selectOption('con')
    const renglon = v.locator('[data-importe-de-la-linea]').first()
    const dicho = limpio(await renglon.innerText())
    comprobar(/148\.31/.test(dicho) && /21\.186440678/.test(dicho), `[OC] la plancha a S/ 25.00 con IGV dice su importe sin IGV (148.31) y su precio sin IGV (21.186440678): «${dicho}»`)

    await v.getByRole('button', { name: /Agregar material/ }).click()
    comprobar((await modo(1).inputValue()) === 'con', '[OC] la línea nueva hereda «Con IGV» de la anterior')
    await elegir(pagina, v.locator('[id^="ocd-mat-"]').nth(1), PERNO)
    await v.locator('[id^="ocd-cant-"]').nth(1).fill('3')
    await v.locator('[id^="ocd-precio-"]').nth(1).fill('10.123456789')
    await modo(1).selectOption('sin')
    const pie = limpio(await v.locator('[data-montos-de-la-orden]').innerText())
    comprobar(/178\.68/.test(pie) && /32\.16/.test(pie) && /210\.84/.test(pie), `[OC] la ventana da subtotal 178.68, IGV 32.16 y total 210.84: «${pie}»`)
    await sinDesborde(pagina, '[OC] monitor')
    await captura(v, 'oc-directa-1440.png')

    await emitir.click()
    const filas = await hasta(
      () => consulta(`select id, numero, aprobacion, monto_pen::text from ordenes_compra_materiales where motivo = $1`, [MOTIVO]),
      (f) => f.length > 0,
    )
    comprobar(filas.length === 1, `[OC] quedó una sola orden (${filas.map((f) => f.numero).join(', ') || 'ninguna'})`)
    oc = filas[0] ?? null
    if (oc) {
      const lineas = await lineasDe(oc.id)
      const pl = lineas.find((l) => l.descripcion === PLANCHA)
      const pe = lineas.find((l) => l.descripcion === PERNO)
      comprobar(Number(pl?.con) === 25 && pl?.sin === '21.1864406780', `[OC] la plancha guarda el precio con IGV como se escribió (25) y la base saca el sin IGV: ${pl?.sin}`)
      comprobar(pe?.con === null && Number(pe?.sin) === 10.123456789, `[OC] el perno guarda sus nueve decimales sin IGV: ${pe?.sin}`)
      const m = await montosDe(oc.id)
      comprobar(m.subtotal === '178.68' && m.igv === '32.16' && m.total === '210.84' && m.tesoreria === '210.84', `[OC] la base da lo mismo que la ventana, y Tesorería el mismo total: ${JSON.stringify(m)}`)
      comprobar(oc.aprobacion === 'POR_APROBAR', `[OC] con la regla desde S/ 0 espera a Gerencia (${oc.aprobacion})`)
      await v.waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
    }
    await contexto.close()
  }

  // La misma ventana en el teléfono, sin emitir.
  {
    const { pagina, contexto } = await entrar('logistica', TELEFONO)
    const v = pagina.locator(VENTANA)
    await pagina.goto(`${BASE}/compras/ordenes`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: /Nueva OC directa/ }).first().click()
    await v.waitFor()
    await elegir(pagina, v.locator('#ocd-proveedor'), PROVEEDOR)
    await v.locator('#ocd-motivo').fill(MOTIVO)
    await elegir(pagina, v.locator('[id^="ocd-mat-"]').first(), PLANCHA)
    await v.locator('[id^="ocd-cant-"]').first().fill('7')
    await v.locator('[id^="ocd-precio-"]').first().fill('25')
    await v.locator('[data-modo-del-precio]').first().selectOption('con')
    const pie = limpio(await v.locator('[data-montos-de-la-orden]').innerText())
    comprobar(/148\.31/.test(pie) && /26\.69/.test(pie) && /175\.00/.test(pie), `[OC, teléfono] 7 × 25.00 con IGV: subtotal 148.31, IGV 26.69, total 175.00, el de la factura: «${pie}»`)
    await sinDesborde(pagina, '[OC] teléfono')
    await v.locator('[id^="ocd-precio-"]').first().scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, 'oc-directa-390.png'), animations: 'disabled' })
    await contexto.close()
  }

  // ---------------------------------------------------------------- 2. Gerencia la ve y la aprueba
  if (oc) {
    for (const [nombre, viewport] of [['390', TELEFONO], ['1440', MONITOR]]) {
      const { pagina, contexto } = await entrar('gerencia', viewport)
      await pagina.goto(`${BASE}/compras/aprobacion`, { waitUntil: 'networkidle' })
      const tarjeta = pagina.locator(`[id="OC-${oc.id}"]`)
      await tarjeta.waitFor({ timeout: 20000 })
      const dicho = limpio(await tarjeta.innerText())
      comprobar(/178\.68/.test(dicho) && /IGV S\/ 32\.16 · total S\/ 210\.84/.test(dicho), `[Aprobación, ${nombre}] Gerencia ve monto 178.68, IGV 32.16 y total 210.84`)
      comprobar(/25\.00 con IGV/.test(dicho) && /21\.186440678/.test(dicho) && /10\.123456789/.test(dicho), `[Aprobación, ${nombre}] cada precio sale con sus decimales, y el de la plancha con su «25.00 con IGV»`)
      comprobar(/148\.31/.test(dicho) && /30\.37/.test(dicho), `[Aprobación, ${nombre}] el importe de cada línea es su base sin IGV (148.31 y 30.37)`)
      await sinDesborde(pagina, `[Aprobación] ${nombre}`)
      await tarjeta.scrollIntoViewIfNeeded()
      await captura(tarjeta, `aprobacion-${nombre}.png`)
      if (nombre === '1440') {
        await tarjeta.getByRole('button', { name: 'Aprobar', exact: true }).click()
        const estado = await hasta(
          async () => (await consulta(`select aprobacion from ordenes_compra_materiales where id = $1`, [oc.id]))[0]?.aprobacion,
          (a) => a === 'APROBADA',
        )
        comprobar(estado === 'APROBADA', `[Aprobación] Gerencia la aprueba con su botón (${estado})`)
      }
      await contexto.close()
    }
  }

  // ---------------------------------------------------------------- 3. El PDF y 4. la corrección
  if (oc) {
    const { pagina, contexto } = await entrar('logistica')
    const pdf = await pagina.request.get(`${BASE}/compras/${oc.id}/pdf`)
    comprobar(pdf.status() === 200 && (pdf.headers()['content-type'] ?? '').includes('pdf'), `[PDF] Logística descarga el PDF de la ${oc.numero} (${pdf.status()})`)
    if (pdf.status() === 200) {
      const ruta = join(CAPTURAS, 'oc-con-igv.pdf')
      writeFileSync(ruta, await pdf.body())
      let escrito = ''
      try {
        escrito = limpio(execFileSync('pdftotext', ['-layout', ruta, '-'], { encoding: 'utf8' }))
        execFileSync('pdftoppm', ['-png', '-r', '110', '-f', '1', '-l', '1', '-singlefile', ruta, join(CAPTURAS, 'oc-con-igv-pdf')])
      } catch (e) {
        comprobar(false, `[PDF] no se pudo leer el PDF con pdftotext (${e.message.split('\n')[0]})`)
      }
      if (escrito) {
        comprobar(/21\.186440678/.test(escrito) && /25\.00 con IGV/.test(escrito) && /10\.123456789/.test(escrito), '[PDF] trae el precio de cada línea con sus decimales, y «25.00 con IGV» bajo el de la plancha')
        comprobar(/148\.31/.test(escrito) && /178\.68/.test(escrito) && /32\.16/.test(escrito) && /210\.84/.test(escrito), '[PDF] importe 148.31, subtotal 178.68, IGV 32.16 y total 210.84: lo mismo que la pantalla y la base')
      }
    }

    for (const [nombre, viewport] of [['390', TELEFONO], ['1440', MONITOR]]) {
      const sesion = nombre === '1440' ? { pagina, contexto } : await entrar('logistica', viewport)
      const p = sesion.pagina
      const v = p.locator(VENTANA)
      await p.goto(`${BASE}/compras/ordenes`, { waitUntil: 'networkidle' })
      await p.locator(`button[aria-label="Corregir la compra ${oc.numero}"]:visible`).first().click()
      await v.waitFor()
      const precios = v.locator('[id^="corregir-precio-"]')
      await precios.first().waitFor({ timeout: 20000 })
      const modos = v.locator('[data-modo-del-precio]')
      // Las líneas vienen en el orden de la OC: se busca cada una por su precio.
      const valores = await precios.evaluateAll((campos) => campos.map((c) => c.value))
      const iPlancha = valores.indexOf('25')
      const iPerno = valores.indexOf('10.123456789')
      comprobar(iPlancha >= 0 && iPerno >= 0, `[Corregir, ${nombre}] la ventana trae cada precio como se escribió: ${JSON.stringify(valores)}`)
      comprobar(
        iPlancha >= 0 && iPerno >= 0 && (await modos.nth(iPlancha).inputValue()) === 'con' && (await modos.nth(iPerno).inputValue()) === 'sin',
        `[Corregir, ${nombre}] la plancha abre en «Con IGV» y el perno en «Sin IGV»`,
      )
      if (iPerno >= 0) {
        await precios.nth(iPerno).fill('11.95')
        await modos.nth(iPerno).selectOption('con')
        const dicho = limpio(await v.innerText())
        comprobar(/10\.1271186441/.test(dicho), `[Corregir, ${nombre}] al escribir 11.95 con IGV dice su precio sin IGV (10.1271186441)`)
      }
      await sinDesborde(p, `[Corregir] ${nombre}`)
      if (nombre === '390') {
        await precios.nth(Math.max(iPerno, 0)).scrollIntoViewIfNeeded()
        await p.screenshot({ path: join(CAPTURAS, 'corregir-390.png'), animations: 'disabled' })
        await sesion.contexto.close()
        continue
      }
      await captura(v, 'corregir-1440.png')
      await v.locator(`[id^="correccion-motivo-"]`).fill('El proveedor cotizó el perno con IGV: va como en su proforma.')
      await v.locator(`[id^="correccion-justificante-"]`).setInputFiles({
        name: `proforma-${SUFIJO}.pdf`,
        mimeType: 'application/pdf',
        buffer: Buffer.from(`%PDF-1.4\n% ${SUFIJO}\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n`),
      })
      await v.getByRole('button', { name: 'Corregir', exact: true }).click()
      const pe = await hasta(
        async () => (await lineasDe(oc.id)).find((l) => l.descripcion === PERNO),
        (l) => l?.con !== null && l?.con !== undefined,
      )
      comprobar(Number(pe?.con) === 11.95 && pe?.sin === '10.1271186441', `[Corregir] el perno queda a 11.95 con IGV y la base saca 10.1271186441 (${pe?.con} / ${pe?.sin})`)
      const m = await montosDe(oc.id)
      comprobar(m.subtotal === '178.69' && m.igv === '32.16' && m.total === '210.85' && m.tesoreria === '210.85', `[Corregir] la OC queda en subtotal 178.69, IGV 32.16 y total 210.85: ${JSON.stringify(m)}`)
      const [correccion] = await consulta(
        `select k.motivo, (select count(*) from jsonb_array_elements(k.despues -> 'lineas') x where x ->> 'precio_con_igv' is not null) as con_igv
           from correcciones k where k.documento_id = $1 order by k.corregido_en desc limit 1`,
        [oc.id],
      ).catch(async () => consulta(`select 1 as sin_tabla`))
      comprobar(Number(correccion?.con_igv) === 2, `[Corregir] el historial guarda el precio con IGV de las dos líneas (${JSON.stringify(correccion)})`)
      await v.waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
    }

    // La OC que ya llegó al almacén con precios escritos con IGV sí pasa a «sin factura» si el
    // proveedor entrega boleta: la base pone lo que entró a lo que se paga con IGV, también en el
    // kardex (check 543, con su ingreso, su despacho y su devolución de verdad). Aquí se mira que la
    // ventana lo ofrezca, trabe la línea que entró, diga con qué precio queda y no toque la otra.
    // El ingreso de la plancha se pone a mano y sin disparadores, y se quita al terminar.
    const ingreso = randomUUID()
    const recibir = async (entra) => {
      await consulta('begin')
      await consulta(`set local session_replication_role = replica`)
      if (entra) {
        await consulta(
          `insert into movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia,
                                              precio_unitario, moneda, orden_compra_detalle_id)
           select $2, 'INGRESO', d.cantidad, c.creado_por, d.material_id, 'COMPRA', 'GR-PRUEBA-IGV', d.precio_unitario, 'PEN', d.id
             from orden_compra_material_detalles d join ordenes_compra_materiales c on c.id = d.orden_compra_id
             join materiales m on m.id = d.material_id
            where d.orden_compra_id = $1 and m.descripcion = $3`,
          [oc.id, ingreso, PLANCHA],
        )
        await consulta(`update ordenes_compra_materiales set entregado_almacen_en = now() where id = $1`, [oc.id])
      } else {
        await consulta(`delete from movimientos_materiales where id = $1`, [ingreso])
        await consulta(`update ordenes_compra_materiales set entregado_almacen_en = null where id = $1`, [oc.id])
      }
      await consulta('commit')
    }
    await recibir(true)
    try {
      const aviso = /Sin factura el IGV es costo: lo que ya entró al almacén queda con su precio con IGV como precio final, y eso se paga igual\./
      const nota = /Entró al almacén: queda en S\/ 25\.00, precio final, también en el kardex\./
      const mirar = async (pagina, archivo) => {
        const v = pagina.locator(VENTANA)
        await pagina.goto(`${BASE}/compras/ordenes`, { waitUntil: 'networkidle' })
        await pagina.locator(`button[aria-label="Corregir la compra ${oc.numero}"]:visible`).first().click()
        await v.waitFor()
        await v.locator('[id^="corregir-precio-"]').first().waitFor({ timeout: 20000 })
        const comprobante = v.locator('[id^="corregir-factura-"]')
        const habilitado = !(await comprobante.isDisabled())
        // Antes de cambiar el comprobante, la línea que entró ya está trabada y lo dice.
        const trabada = v.getByText('Entró al almacén: su cantidad y su precio quedaron en el kardex y no se corrigen aquí.')
        const yaTrabada = (await trabada.count()) === 1
        await comprobante.selectOption('false')
        const seAnuncia = await v.getByRole('status').filter({ hasText: aviso }).waitFor({ timeout: 10000 }).then(() => true, () => false)
        const dice = await v.getByText(nota).waitFor({ timeout: 10000 }).then(() => true, () => false)
        const precios = v.locator('[id^="corregir-precio-"]')
        const deshabilitados = await precios.evaluateAll((xs) => xs.map((x) => x.disabled))
        await captura(v, archivo).catch(() => {})
        return { habilitado, yaTrabada, seAnuncia, dice, deshabilitados }
      }
      const r = await mirar(pagina, 'corregir-a-boleta-1440.png')
      comprobar(
        r.habilitado && r.yaTrabada && r.seAnuncia && r.dice && r.deshabilitados.filter(Boolean).length === 1 && r.deshabilitados.length === 2,
        `[Corregir] la OC con la plancha ya en el almacén pasa a boleta: la plancha queda trabada y dice «queda en S/ 25.00, precio final», el perno se sigue corrigiendo, y el aviso se anuncia (${JSON.stringify(r)})`,
      )
      await pagina.keyboard.press('Escape')
      await pagina.locator(VENTANA).waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
      // Lo mismo en el teléfono: se lee entero y nada se sale de costado.
      const telefono = await entrar('logistica', TELEFONO)
      const rt = await mirar(telefono.pagina, 'corregir-a-boleta-390.png')
      comprobar(rt.seAnuncia && rt.dice, `[Corregir] en el teléfono, el aviso de la boleta y el precio que le queda a la plancha se leen (${JSON.stringify(rt)})`)
      await sinDesborde(telefono.pagina, '[Corregir a boleta] teléfono')
      await telefono.contexto.close()
      // No se envió nada: la plancha sigue con su precio con IGV y su ingreso con el sin IGV.
      const [sigue] = await consulta(
        `select d.precio_con_igv::text as con, m.precio_unitario::text as kardex
           from orden_compra_material_detalles d join movimientos_materiales m on m.orden_compra_detalle_id = d.id
          where m.id = $1`,
        [ingreso],
      )
      comprobar(Number(sigue?.con) === 25 && sigue?.kardex === '21.1864406780', `[Corregir] cerrar sin enviar no cambia nada (${JSON.stringify(sigue)})`)

      // Con la factura ya registrada por Contabilidad (con su propio PDF, sin anexo en la OC), la
      // OC no pasa a boleta: la base lo rechaza (check 543) y la ventana traba «Sin factura» y dice
      // por qué. La factura se pone a mano y sin disparadores, y se quita enseguida.
      const adquisicion = randomUUID()
      const numeroFactura = `F999-${String(Date.now()).slice(-6)}`
      await consulta('begin')
      await consulta(`set local session_replication_role = replica`)
      await consulta(
        `insert into adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
                                    condicion_pago, orden_compra_id, estado, ruta_storage, registrado_por)
         select $2, 'FACTURA_COMPRA', c.proveedor, $3, current_date, current_date, 'PEN', 210.85, 'CONTADO', c.id, 'REGISTRADA',
                $4, c.creado_por
           from ordenes_compra_materiales c where c.id = $1`,
        [oc.id, adquisicion, numeroFactura, `adquisiciones/${adquisicion}/comprobante.pdf`],
      ).catch(async (e) => {
        await consulta('rollback')
        throw e
      })
      await consulta('commit')
      try {
        const v = pagina.locator(VENTANA)
        await pagina.goto(`${BASE}/compras/ordenes`, { waitUntil: 'networkidle' })
        await pagina.locator(`button[aria-label="Corregir la compra ${oc.numero}"]:visible`).first().click()
        await v.waitFor()
        await v.locator('[id^="corregir-precio-"]').first().waitFor({ timeout: 20000 })
        const comprobante = v.locator('[id^="corregir-factura-"]')
        const trabado = await hasta(() => comprobante.isDisabled(), Boolean, 10000).catch(() => false)
        const dice = await v
          .getByText(`Contabilidad ya tiene la factura ${numeroFactura}: ya no pasa a sin factura.`, { exact: false })
          .waitFor({ timeout: 10000 })
          .then(() => true, () => false)
        await captura(v, 'corregir-con-factura-registrada-1440.png').catch(() => {})
        comprobar(trabado && dice, `[Corregir] con la factura ya registrada por Contabilidad, «Sin factura» queda trabado y dice por qué (trabado ${trabado}, dice ${dice})`)
        // Y si alguien destraba el selector a mano y envía, la base lo rechaza y no cambia nada.
        await comprobante.evaluate((x) => { x.disabled = false })
        await comprobante.selectOption('false')
        await v.locator(`[id^="correccion-motivo-"]`).fill('El proveedor entrega boleta y no factura.')
        await v.locator(`[id^="correccion-justificante-"]`).setInputFiles({
          name: `boleta-${SUFIJO}.pdf`,
          mimeType: 'application/pdf',
          buffer: Buffer.from(`%PDF-1.4\n% ${SUFIJO}\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n`),
        })
        await v.getByRole('button', { name: 'Corregir', exact: true }).click()
        const rechazo = await v
          .getByRole('alert')
          .filter({ hasText: `Contabilidad ya tiene la factura ${numeroFactura}` })
          .waitFor({ timeout: 20000 })
          .then(() => true, () => false)
        const [quedo] = await consulta(
          `select c.con_factura, m.precio_unitario::text as kardex
             from ordenes_compra_materiales c
             join orden_compra_material_detalles d on d.orden_compra_id = c.id
             join movimientos_materiales m on m.orden_compra_detalle_id = d.id
            where c.id = $1 and m.id = $2`,
          [oc.id, ingreso],
        )
        comprobar(
          rechazo && quedo?.con_factura === true && quedo?.kardex === '21.1864406780',
          `[Corregir] enviada a la fuerza a «Sin factura», la base la rechaza con el número de la factura y nada cambia (rechazo ${rechazo}, ${JSON.stringify(quedo)})`,
        )
        await pagina.keyboard.press('Escape')
        await pagina.locator(VENTANA).waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
      } finally {
        await consulta('begin')
        await consulta(`set local session_replication_role = replica`)
        await consulta(`delete from adquisiciones where id = $1`, [adquisicion])
        await consulta('commit')
      }
    } finally {
      await recibir(false)
    }
    await contexto.close()
  }

  // ---------------------------------------------------------------- 5. La valorización del almacén
  for (const [nombre, viewport] of [['390', TELEFONO], ['1440', MONITOR]]) {
    const { pagina, contexto } = await entrar('logistica', viewport)
    const v = pagina.locator(VENTANA)
    await pagina.goto(`${BASE}/compras/valorizacion`, { waitUntil: 'networkidle' })
    const fila = pagina.locator('tbody tr', { has: pagina.getByRole('button', { name: /Fijar precio|Cambiar/ }) }).first()
    if ((await fila.count()) === 0) {
      comprobar(false, `[Valorización, ${nombre}] el banco no tiene materiales por valorizar: no se pudo probar`)
      await contexto.close()
      continue
    }
    const codigo = limpio(await fila.locator('.font-mono').first().innerText())
    await fila.getByRole('button', { name: /Fijar precio|Cambiar/ }).click()
    await v.waitFor()
    await v.locator('#val-precio').fill('11.80')
    await v.locator('[data-modo-del-precio]').selectOption('con')
    const dicho = limpio(await v.innerText())
    comprobar(/Equivale a S\/ 10\.00 sin IGV/.test(dicho), `[Valorización, ${nombre}] 11.80 con IGV dice «Equivale a S/ 10.00 sin IGV» antes de guardar`)
    await sinDesborde(pagina, `[Valorización] ${nombre}`)
    await captura(nombre === '390' ? pagina : v, `valorizacion-${nombre}.png`)
    if (nombre === '1440') {
      await v.locator('#val-moneda').selectOption('PEN')
      await v.locator('#val-observacion').fill(`Proforma con IGV ${SUFIJO}`)
      await v.getByRole('button', { name: 'Fijar precio', exact: true }).click()
      const val = await hasta(
        async () => (await consulta(`select precio::text, precio_con_igv::text from valorizaciones_material where observacion = $1`, [`Proforma con IGV ${SUFIJO}`]))[0],
        (f) => Boolean(f),
      )
      comprobar(Number(val?.precio) === 10 && Number(val?.precio_con_igv) === 11.8, `[Valorización] ${codigo}: el almacén guarda 10.00 sin IGV y lo escrito, 11.80 (${JSON.stringify(val)})`)
    }
    await contexto.close()
  }

  // ---------------------------------------------------------------- 6. La OC desde los materiales de una OT
  {
    // El armazón (la OT con una línea derivada a compra) se arma como dueño y sin sesión: no es lo que se prueba.
    await como(null)
    const [{ id: ot, numero: numeroOt }] = await consulta(
      `insert into ordenes_trabajo (cliente_id, abierta_en_taller, sede_id, descripcion)
       values (null, true, (select id from sedes order by creado_en limit 1), $1) returning id, numero`,
      [`Prueba del precio con IGV ${SUFIJO}`],
    )
    const [{ id: req }] = await consulta(
      `insert into requerimientos_materiales (orden_id, area_destino, solicitado_por) values ($1, 'PRD', $2) returning id`,
      [ot, ids[CUENTAS.logistica]],
    )
    const [{ id: om }] = await consulta(`insert into ot_materiales (orden_id, material_id, cantidad, area_destino) values ($1, $2, 10, 'PRD') returning id`, [ot, plancha])
    await consulta(
      `insert into requerimiento_material_detalles (requerimiento_id, ot_material_id, cantidad_solicitada, aprobacion_diseno, decision_almacen, cantidad_stock)
       values ($1, $2, 10, 'APROBADO', 'COMPRA', 0)`,
      [req, om],
    )
    await consulta(`update requerimiento_material_detalles set aprobacion_diseno = 'APROBADO', decision_almacen = 'COMPRA', cantidad_stock = 0 where requerimiento_id = $1`, [req])

    for (const [nombre, viewport] of [['390', TELEFONO], ['1440', MONITOR]]) {
      const { pagina, contexto } = await entrar('logistica', viewport)
      const v = pagina.locator(VENTANA)
      await pagina.goto(`${BASE}/ordenes/${ot}?vista=materiales`, { waitUntil: 'networkidle' })
      const nueva = pagina.getByRole('button', { name: /Nueva orden de compra/ })
      if ((await nueva.count()) === 0) {
        comprobar(false, `[OC de la OT, ${nombre}] Logística no llega a «Nueva orden de compra» en la OT ${numeroOt} (${new URL(pagina.url()).pathname}): no se pudo probar en pantalla`)
        await contexto.close()
        continue
      }
      await nueva.click()
      await v.waitFor()
      await elegir(pagina, v.locator('#oc-proveedor'), PROVEEDOR)
      await v.locator('#oc-numero').fill(`COT-OT-${SUFIJO}`)
      await v.locator('#oc-codigo').click()
      await v.locator('#oc-codigo').pressSequentially('PLANTA')
      const planta = pagina.getByRole('option', { name: /^PLANTA/ }).first()
      if (await planta.count()) await planta.click()
      else await v.locator('#oc-codigo').press('Escape')
      await v.locator('input[name="detalle_id"]').first().check()
      const cantidad = v.locator('[id^="oc-cant-"]').first()
      await cantidad.fill('4')
      await v.locator('[id^="oc-precio-"]').first().fill('29.50')
      await v.locator('[data-modo-del-precio]').first().selectOption('con')
      const dicho = limpio(await v.innerText())
      comprobar(/Equivale a S\/ 25\.00 sin IGV/.test(dicho), `[OC de la OT, ${nombre}] 29.50 con IGV dice «Equivale a S/ 25.00 sin IGV»`)
      const pieOt = limpio(await v.locator('[data-montos-de-la-orden]').innerText())
      comprobar(/100\.00/.test(pieOt) && /18\.00/.test(pieOt) && /118\.00/.test(pieOt), `[OC de la OT, ${nombre}] la ventana da subtotal 100.00, IGV 18.00 y total 118.00: «${pieOt}»`)
      await sinDesborde(pagina, `[OC de la OT] ${nombre}`)
      await v.getByRole('button', { name: 'Crear orden de compra' }).scrollIntoViewIfNeeded()
      await pagina.screenshot({ path: join(CAPTURAS, `oc-de-la-ot-${nombre}.png`), animations: 'disabled' })
      if (nombre === '1440') {
        await v.getByRole('button', { name: 'Crear orden de compra' }).click()
        const [emitida] = await hasta(
          () => consulta(`select id, numero from ordenes_compra_materiales where referencia = $1`, [`COT-OT-${SUFIJO}`]),
          (f) => f.length > 0,
        )
        comprobar(Boolean(emitida), `[OC de la OT] quedó la orden ${emitida?.numero ?? `(ninguna: «${limpio(await v.locator('[role="alert"]').first().innerText().catch(() => 'sin aviso'))}»)`}`)
        if (emitida) {
          otDeLaPrueba = ot
          ocDeLaOt = emitida
          const [l] = await consulta(`select precio_unitario::text as sin, precio_con_igv::text as con, cantidad::float as cantidad from orden_compra_material_detalles where orden_compra_id = $1`, [emitida.id])
          const m = await montosDe(emitida.id)
          comprobar(Number(l?.con) === 29.5 && Number(l?.sin) === 25 && l?.cantidad === 4, `[OC de la OT] la línea guarda 29.50 con IGV y 25 sin IGV (${JSON.stringify(l)})`)
          comprobar(m.subtotal === '100.00' && m.igv === '18.00' && m.total === '118.00', `[OC de la OT] base 100.00, IGV 18.00 y total 118.00: ${JSON.stringify(m)}`)
        }
      }
      await contexto.close()
    }
  }

  // ---------------------------------------------------------------- 7. El precio que quedó pendiente
  if (ocDeLaOt) {
    // Gerencia aprueba la OC con su función. Después la línea se deja sin precio, como las OC de
    // antes de que el precio fuera obligatorio: solo ahí el tablero lo pide después de emitida.
    // Va sin disparadores porque hoy ninguna función deja una línea así; no es lo que se prueba.
    await como('gerencia')
    await consulta(`select public.aprobar_compra($1)`, [ocDeLaOt.id])
    await como(null)
    await consulta('begin')
    await consulta(`set local session_replication_role = replica`)
    await consulta(`update orden_compra_material_detalles set precio_unitario = null, precio_con_igv = null where orden_compra_id = $1`, [ocDeLaOt.id])
    await consulta('commit')

    for (const [nombre, viewport] of [['390', TELEFONO], ['1440', MONITOR]]) {
      const { pagina, contexto } = await entrar('logistica', viewport)
      await pagina.goto(`${BASE}/ordenes/${otDeLaPrueba}?vista=materiales`, { waitUntil: 'networkidle' })
      const campo = pagina.locator('input[id^="precio-"]:visible').first()
      if ((await campo.count()) === 0) {
        comprobar(false, `[Precio pendiente, ${nombre}] el tablero de la OT no pide el precio de la ${ocDeLaOt.numero}: no se pudo probar en pantalla`)
        await contexto.close()
        continue
      }
      const formulario = pagina.locator('form', { has: campo }).first()
      const registrar = formulario.getByRole('button', { name: 'Registrar precio' })
      await campo.fill('1.12345678901')
      comprobar(
        limpio(await formulario.innerText()).includes('Escribe el precio con punto decimal y hasta diez decimales.') && (await registrar.isDisabled()),
        `[Precio pendiente, ${nombre}] once decimales: lo dice el campo y «Registrar precio» no se deja tocar`,
      )
      await campo.fill('29.50')
      await formulario.locator('[data-modo-del-precio]').selectOption('con')
      comprobar(/Equivale a S\/ 25\.00 sin IGV/.test(limpio(await formulario.innerText())), `[Precio pendiente, ${nombre}] 29.50 con IGV dice «Equivale a S/ 25.00 sin IGV»`)
      await sinDesborde(pagina, `[Precio pendiente] ${nombre}`)
      await formulario.scrollIntoViewIfNeeded()
      await captura(nombre === '390' ? pagina : formulario, `precio-pendiente-${nombre}.png`)
      if (nombre === '1440') {
        await registrar.click()
        const l = await hasta(
          async () => (await consulta(`select precio_unitario::text as sin, precio_con_igv::text as con from orden_compra_material_detalles where orden_compra_id = $1`, [ocDeLaOt.id]))[0],
          (f) => f?.sin !== null && f?.sin !== undefined,
        )
        const m = await montosDe(ocDeLaOt.id)
        comprobar(Number(l?.con) === 29.5 && Number(l?.sin) === 25, `[Precio pendiente] la línea queda con 29.50 con IGV y 25 sin IGV (${JSON.stringify(l)})`)
        comprobar(m.subtotal === '100.00' && m.igv === '18.00' && m.total === '118.00', `[Precio pendiente] la OC vuelve a base 100.00, IGV 18.00 y total 118.00: ${JSON.stringify(m)}`)
      }
      await contexto.close()
    }
  }

  // ---------------------------------------------------------------- 8. Administración abre la lista de OC
  // Emite compras pero no ve requerimientos: la lista le muestra OC de un RQ cuyas líneas
  // la política le esconde, y `montos_de_compras` no se las da. La pantalla no se cae.
  {
    const { pagina, contexto } = await entrar('administracion')
    const respuesta = await pagina.goto(`${BASE}/compras/ordenes`, { waitUntil: 'networkidle' })
    const texto = limpio(await pagina.locator('main').innerText())
    const [{ de_rq }] = await consulta(`select count(*)::int as de_rq from ordenes_compra_materiales where requerimiento_id is not null and aprobacion not in ('RECHAZADA', 'ANULADA')`)
    comprobar(
      respuesta?.status() === 200 && !texto.includes('no se pudo abrir'),
      `[Lista, Administración] abre Órdenes de compra con ${de_rq} OC de requerimiento en la base (${respuesta?.status()})`,
    )
    // La OC de este recorrido la ve entera: su fila lleva el monto sin IGV de la base.
    if (oc) {
      const [{ subtotal }] = await consulta(`select m.subtotal::numeric as subtotal from public.montos_de_compras(array[$1::uuid]) m`, [oc.id])
      const esperado = Number(subtotal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      comprobar(texto.includes(oc.numero) && texto.includes(`S/ ${esperado}`),
        `[Lista, Administración] la fila de ${oc.numero} dice el monto sin IGV de la base, S/ ${esperado}`)
    }
    await contexto.close()
  }
} finally {
  // La regla de aprobación vuelve a como estaba.
  await como('gerencia')
  await consulta(`select public.fijar_regla_aprobacion_compras($1, $2, $3)`, [reglaDeAntes.activa, reglaDeAntes.monto_desde, reglaDeAntes.rol_aprobador_id]).catch((e) => {
    console.error('No se pudo devolver la regla de aprobación:', e.message)
  })
  await como(null)
}

comprobar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.slice(0, 5).join(' | ')}` : ''}`)
await conReact
await navegador.close()
await base.end()
console.log(fallas.length ? `\n✘ ${fallas.length} comprobación(es) fallan.` : '\n✔ todo pasa.')
process.exit(fallas.length ? 1 : 0)
