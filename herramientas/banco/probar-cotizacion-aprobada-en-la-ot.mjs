/**
 * La cotización aprobada se une con la OT (plan de las OT en el sistema,
 * entrega 2; Administración, 14/12/2026: «se visualice en planta sin el precio
 * final ni forma de pago, solo le aparezca a el área de Gerencias, Admi y conta
 * y tesoreria»), con clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. «Subir cotización» pide la forma de pago: el campo está y es obligatorio.
 *   2. Ventas sube la corrección de una cotización que ya tiene su OT, con una
 *      forma de pago nueva. Mientras Gerencia no la revisa, la OT dice que hay
 *      una corrección y no muestra lo de la corrección a nadie.
 *   3. Gerencia ve la forma de pago en la tarjeta de la cotización y la aprueba.
 *   4. La pestaña «Cotización aprobada» de la OT:
 *      - Supervisión y Diseño (planta) ven el número, la fecha de aprobación, la
 *        ficha, los accesorios y la entrega, y NO ven el precio, la forma de
 *        pago, el PDF ni la OC del cliente: ni la tarjeta, ni el texto en la
 *        página.
 *      - Administración, Contabilidad, Tesorería, Gerencia y Gerencia Comercial
 *        ven además «Lo comercial» con el precio y la forma de pago nueva.
 *      - Ventas, dentro de la OT, la ve como la planta.
 *      - Almacén no abre la OT.
 *   5. A 390 y a 1440 nada se sale de costado, y sin errores de consola.
 *
 * La demostración no trae ninguna OT con ficha: si no hay una nacida de una
 * cotización aprobada de esta cuenta de Ventas (solo quien la registró la
 * corrige), la siembra con `sembrar-ot-en-el-sistema.sql`.
 * Deja la versión nueva de la cotización (una cotización no se borra): para
 * repetirla, basta correrla otra vez, o rehacer el banco con preparar.sh.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * OT=<número> para elegir la OT.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { aplicarSiembra } from './aplicar-siembra.mjs'
import { esperarReactAlNavegar } from './con-react.mjs'
import { abrir } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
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
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
async function esperar(fn, ms) {
  const fin = Date.now() + ms
  while (Date.now() < fin) {
    if (await fn().catch(() => false)) return true
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

/** Un PDF de una página con estas líneas de texto. */
function pdfConTexto(lineas) {
  const texto = lineas.map((l, i) => `BT /F1 11 Tf 50 ${780 - i * 18} Td (${l.replace(/[()\\]/g, '')}) Tj ET`).join('\n')
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(texto, 'latin1')} >>\nstream\n${texto}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]
  let pdf = '%PDF-1.4\n'
  const posiciones = []
  objetos.forEach((o, i) => {
    posiciones.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  pdf += posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

const correo = (puesto) => `${puesto}.local@metalwork.test`
const PLANTA = ['sup.prd', 'diseno']
const COMERCIAL = ['administracion', 'contabilidad', 'tesoreria', 'gerencia', 'gerencia.comercial']

// La OT: la más reciente con ficha, nacida de una cotización aprobada sin
// corrección pendiente y registrada por la cuenta de Ventas que la corrige aquí
// (otra no puede: lo dicen la base y src/lib/sesion.ts). OT=<número> la elige.
const laOt = () => uno(
  `select o.id, o.numero, c.id as cot_id, c.numero as cot_numero, c.version, c.monto_venta::text as monto
     from public.ordenes_trabajo o
     join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
     join public.usuarios v on v.id = c.registrado_por and v.correo = $2
    where o.estado <> 'ANULADA' and c.estado = 'APROBADA' and c.anulado_en is null
      and exists (select 1 from public.ot_ficha_tecnica f where f.orden_id = o.id)
      and ($1::text = '' or o.numero = $1)
    order by o.creado_en desc, o.numero desc limit 1`,
  [process.env.OT ?? '', correo('ventas')],
)
let ot = await laOt()
const { sembradas } = await uno(`select exists (select 1 from public.unidades where codigo_interno = 'BANCO_SISTEMA_26/72') as sembradas`)
if (!ot && !process.env.OT && !sembradas) {
  aplicarSiembra('sembrar-ot-en-el-sistema.sql')
  ot = await laOt()
}
if (!ot) throw new Error(`El banco no tiene una OT con ficha nacida de una cotización aprobada que haya registrado ${correo('ventas')}: rehazlo con preparar.sh, o pasa OT=<número> de otra.`)
console.log(`OT ${ot.numero}, cotización ${ot.cot_numero} v${ot.version}`)
const sello = Date.now().toString().slice(-6)
const FORMA = `QA-FP-${sello} 40 % de adelanto, 60 % contra entrega`
// Otro precio en cada corrida: el de la corrida anterior es el de la versión
// aprobada, y la pestaña lo muestra con la corrección pendiente.
const MONTO = (80000 + Number(sello.slice(-4)) + 0.32).toFixed(2)
const MONTO_VISTO = Number(MONTO).toLocaleString('en-US', { minimumFractionDigits: 2 })

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(puesto, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo(puesto))
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  return { pagina, contexto, errores }
}

const seSaleDeCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Abre la pestaña de la cotización en la OT y devuelve lo que se ve. */
async function mirarLaPestana(pagina) {
  await abrir(pagina, `${BASE}/ordenes/${ot.id}?vista=cotizacion`)
  const seccion = pagina.locator('[data-cotizacion-aprobada]')
  const hay = await seccion.waitFor({ timeout: 20000 }).then(() => true, () => false)
  const texto = hay ? limpio(await seccion.innerText()) : ''
  const pagTexto = limpio(await pagina.locator('main').innerText().catch(() => ''))
  // Con la pestaña ya a la vista, lo que no está no va a llegar: sin tope, cada dato
  // que un puesto no ve esperaba 30 s.
  const siEsta = async (selector) => limpio(await pagina.locator(selector).innerText({ timeout: 3000 }).catch(() => ''))
  return {
    hay,
    texto,
    pagTexto,
    pestana: await pagina.getByRole('link', { name: 'Cotización aprobada' }).count(),
    comercial: await pagina.locator('[data-lo-comercial]').count(),
    precio: await siEsta('[data-precio-de-venta]'),
    forma: await siEsta('[data-lo-comercial] [data-forma-de-pago]'),
    pdf: await pagina.locator('[data-pdf-de-la-cotizacion]').count(),
    correccion: await pagina.locator('[data-correccion-por-revisar]').count(),
    rechazada: await pagina.locator('[data-correccion-rechazada]').count(),
    ficha: await pagina.locator('[data-ficha-de-lo-vendido]').count(),
    accesorios: await pagina.locator('[data-accesorios-de-lo-vendido] li').count(),
    aprobada: await siEsta('[data-aprobada-en]'),
  }
}

/** Ventas sube la corrección de la cotización de la OT con esta forma de pago y este precio. */
async function corregirComoVentas(forma, monto, probarSinForma) {
  const antes = await uno('select monto_venta::text as monto from public.cotizaciones_pdf where id = $1', [ot.cot_id])
  const { pagina, contexto, errores } = await entrar('ventas')
  await abrir(pagina, `${BASE}/cotizaciones/pdf?q=${encodeURIComponent(ot.cot_numero)}`)
  const tarjeta = pagina.locator(`li[id="${ot.cot_id}"]`)
  await tarjeta.waitFor({ timeout: 15000 })
  await tarjeta.getByRole('button', { name: /Editar cotización|Subir corrección/ }).click()
  const v = pagina.getByRole('dialog').first()
  await v.waitFor({ timeout: 20000 })
  const formaAntes = await v.locator('#corregir-forma-pago').inputValue()
  const version = (await uno('select version from public.cotizaciones_pdf where id = $1', [ot.cot_id])).version
  await v.locator(`#corregir-motivo-${ot.cot_id}`).fill('Cambió la forma de pago con el cliente (prueba del banco)')
  await v.locator(`#corregir-archivo-${ot.cot_id}`).setInputFiles({
    name: `${ot.cot_numero}-fp-${sello}-${version + 1}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfConTexto([`COTIZACION ${ot.cot_numero}`, 'Forma de pago corregida']),
  })
  const boton = v.getByRole('button', { name: 'Guardar versión y enviar a Gerencia' })
  await pagina.waitForTimeout(1500)
  await esperar(async () => !/Leyendo/.test(await v.innerText()) && !(await boton.isDisabled()), 30000)
  await v.locator('#corregir-monto').fill(monto)
  await v.locator('#corregir-moneda').selectOption('USD')
  await v.locator('#corregir-igv').selectOption('si')
  if (probarSinForma) {
    // Sin forma de pago no sale: el navegador lo frena en el campo.
    await v.locator('#corregir-forma-pago').fill('')
    await boton.click()
    await pagina.waitForTimeout(600)
    const sigue = (await pagina.getByRole('dialog').count()) === 1
    const enFoco = await pagina.evaluate(() => document.activeElement?.id)
    comprobar(sigue && enFoco === 'corregir-forma-pago', `sin forma de pago la corrección no sale y el cursor va al campo (${enFoco}; antes decía «${formaAntes}»)`)
  }
  await v.locator('#corregir-forma-pago').fill(forma)
  await boton.click()
  const cerro = await esperar(async () => (await pagina.getByRole('dialog').count()) === 0, 40000)
  const fila = await uno('select version, estado::text, forma_pago from public.cotizaciones_pdf where id = $1', [ot.cot_id])
  comprobar(cerro && fila.version === version + 1 && fila.estado === 'POR_REVISAR' && fila.forma_pago === forma,
    `Ventas guarda la corrección: versión ${fila.version}, ${fila.estado}, forma «${fila.forma_pago}»`)
  comprobar(errores.length === 0, `Ventas sin errores de consola (${errores.join(' | ')})`)
  await contexto.close()
  return { formaAntes, precioAntes: antes.monto }
}

try {
  // 1. «Subir cotización» pide la forma de pago.
  {
    const { pagina, contexto } = await entrar('ventas')
    await abrir(pagina, `${BASE}/cotizaciones/pdf`)
    await pagina.getByRole('button', { name: 'Subir cotización' }).first().click()
    const d = pagina.getByRole('dialog').first()
    await d.waitFor({ timeout: 20000 })
    const campo = d.locator('#cot-forma-pago')
    comprobar((await campo.count()) === 1 && (await campo.evaluate((e) => e.required)), '«Subir cotización» pide la forma de pago, obligatoria')
    const etiqueta = limpio(await d.locator('label[for="cot-forma-pago"]').innerText().catch(() => ''))
    comprobar(/Forma de pago/.test(etiqueta), `con su rótulo («${etiqueta}»)`)
    await contexto.close()
  }

  // 2. Ventas sube la corrección con otra forma de pago.
  {
    const { formaAntes, precioAntes } = await corregirComoVentas(FORMA, MONTO, true)

    // Mientras Gerencia no la revisa, vale la versión aprobada: la oficina ve su
    // precio y su forma de pago, no los de la corrección.
    const adm = await entrar('administracion')
    const m = await mirarLaPestana(adm.pagina)
    comprobar(m.correccion === 1 && !m.pagTexto.includes(`QA-FP-${sello}`) && !m.pagTexto.includes(MONTO_VISTO),
      `[Administración] con la corrección pendiente la OT lo dice y no muestra lo de la corrección (aviso ${m.correccion})`)
    comprobar(formaAntes ? m.forma === formaAntes : /está en su PDF/.test(m.forma),
      `[Administración] y sigue con la forma de pago aprobada («${m.forma}»; antes «${formaAntes}»), precio «${m.precio}» (antes ${precioAntes})`)
    await adm.contexto.close()
    const sup = await entrar('sup.prd')
    const s = await mirarLaPestana(sup.pagina)
    comprobar(s.correccion === 1 && s.comercial === 0, `[Supervisión] también ve el aviso de la corrección, sin lo comercial`)
    await sup.contexto.close()
  }

  // 3. Gerencia ve la forma de pago y aprueba.
  {
    const { pagina, contexto, errores } = await entrar('gerencia')
    await abrir(pagina, `${BASE}/cotizaciones/pdf?q=${encodeURIComponent(ot.cot_numero)}`)
    const tarjeta = pagina.locator(`li[id="${ot.cot_id}"]`)
    await tarjeta.waitFor({ timeout: 15000 })
    const forma = limpio(await tarjeta.locator('[data-forma-de-pago]').innerText().catch(() => ''))
    comprobar(forma.includes(FORMA), `[Gerencia] la tarjeta dice la forma de pago al aprobar («${forma}»)`)
    await tarjeta.screenshot({ path: join(CAPTURAS, 'entrega2-gerencia-forma-de-pago-1440.png') })
    await tarjeta.getByRole('button', { name: /^Aprobar( la corrección)?$/ }).click()
    const aprobada = await esperar(async () => (await uno('select estado::text from public.cotizaciones_pdf where id = $1', [ot.cot_id])).estado === 'APROBADA', 30000)
    comprobar(aprobada, '[Gerencia] aprueba la corrección con un toque')
    comprobar(errores.length === 0, `[Gerencia] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // 4. Cada puesto en la pestaña, en el monitor y en el teléfono.
  for (const tam of [MONITOR, CELULAR]) {
    for (const puesto of PLANTA) {
      const { pagina, contexto, errores } = await entrar(puesto, tam)
      const m = await mirarLaPestana(pagina)
      comprobar(m.hay && m.pestana === 1, `[${puesto} ${tam.width}] abre la pestaña «Cotización aprobada»`)
      comprobar(m.texto.includes(ot.cot_numero) && m.aprobada.length > 1 && m.ficha === 1 && m.accesorios > 0,
        `[${puesto} ${tam.width}] ve el número, la aprobación («${m.aprobada}»), la ficha y ${m.accesorios} accesorios`)
      comprobar(/entrega comprometida/i.test(m.texto), `[${puesto} ${tam.width}] y la entrega comprometida`)
      comprobar(m.comercial === 0 && m.pdf === 0 && !m.pagTexto.includes(`QA-FP-${sello}`) && !m.pagTexto.includes(MONTO_VISTO) && !/precio de venta|forma de pago/i.test(m.texto),
        `[${puesto} ${tam.width}] sin precio, forma de pago, PDF ni OC del cliente`)
      comprobar((await seSaleDeCostado(pagina)) <= 0, `[${puesto} ${tam.width}] nada se sale de costado (${await seSaleDeCostado(pagina)} px)`)
      comprobar(errores.length === 0, `[${puesto} ${tam.width}] sin errores de consola (${errores.join(' | ')})`)
      if (puesto === 'sup.prd') await pagina.screenshot({ path: join(CAPTURAS, `entrega2-planta-${tam.width}.png`), fullPage: true })
      await contexto.close()
    }
    for (const puesto of tam === MONITOR ? COMERCIAL : ['administracion', 'tesoreria']) {
      const { pagina, contexto, errores } = await entrar(puesto, tam)
      const m = await mirarLaPestana(pagina)
      comprobar(m.hay && m.comercial === 1, `[${puesto} ${tam.width}] ve «Lo comercial»`)
      comprobar(m.precio.includes(MONTO_VISTO) && /con IGV/.test(m.precio) && m.forma === FORMA,
        `[${puesto} ${tam.width}] con el precio («${m.precio}») y la forma de pago nueva («${m.forma}»)`)
      comprobar(m.pdf === 1 && m.correccion === 0, `[${puesto} ${tam.width}] y el PDF de la cotización, ya sin aviso de corrección`)
      comprobar((await seSaleDeCostado(pagina)) <= 0, `[${puesto} ${tam.width}] nada se sale de costado (${await seSaleDeCostado(pagina)} px)`)
      comprobar(errores.length === 0, `[${puesto} ${tam.width}] sin errores de consola (${errores.join(' | ')})`)
      if (puesto === 'administracion') await pagina.screenshot({ path: join(CAPTURAS, `entrega2-administracion-${tam.width}.png`), fullPage: true })
      await contexto.close()
    }
  }

  // 6. Otra corrección, y Gerencia la rechaza: la OT lo dice y sigue la aprobada.
  {
    const FORMA_RECHAZADA = `QA-FP-${sello}-B contado`
    await corregirComoVentas(FORMA_RECHAZADA, '1234.56', false)
    const [{ id: gerente }] = await consulta(`select id from public.usuarios where correo = $1`, [correo('gerencia')])
    await base.query('begin')
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [gerente, JSON.stringify({ sub: gerente, role: 'authenticated' })])
    await base.query('set local role authenticated')
    const r = await base.query(`update public.cotizaciones_pdf set estado = 'RECHAZADA', observacion = 'La forma de pago no es la pactada (prueba del banco)' where id = $1`, [ot.cot_id])
    await base.query('commit')
    comprobar(r.rowCount === 1, 'Gerencia rechaza la corrección (con su rol)')
    for (const [puesto, tam] of [['administracion', MONITOR], ['sup.prd', CELULAR]]) {
      const { pagina, contexto } = await entrar(puesto, tam)
      const m = await mirarLaPestana(pagina)
      comprobar(m.rechazada === 1 && m.correccion === 0 && /rechazó la corrección/.test(m.texto),
        `[${puesto} ${tam.width}] la OT dice que Gerencia rechazó la corrección, no que «todavía no la revisa»`)
      if (puesto === 'administracion') {
        comprobar(m.forma === FORMA && m.precio.includes(MONTO_VISTO) && !m.pagTexto.includes(FORMA_RECHAZADA),
          `[${puesto}] y sigue con el precio y la forma de pago aprobados («${m.precio}», «${m.forma}»)`)
      } else {
        comprobar(m.comercial === 0 && !m.pagTexto.includes(FORMA_RECHAZADA), `[${puesto}] sin lo comercial`)
        await pagina.screenshot({ path: join(CAPTURAS, `entrega2-planta-rechazada-${tam.width}.png`) })
      }
      await contexto.close()
    }
  }

  // Ventas dentro de la OT la ve como la planta.
  {
    const { pagina, contexto } = await entrar('ventas')
    const m = await mirarLaPestana(pagina)
    comprobar(m.hay && m.comercial === 0 && !m.pagTexto.includes(`QA-FP-${sello}`), `[Ventas] en la OT ve la cotización sin lo comercial (está en Cotizaciones)`)
    await contexto.close()
  }
  // Almacén no abre la OT.
  {
    const { pagina, contexto } = await entrar('almacen')
    await abrir(pagina, `${BASE}/ordenes/${ot.id}?vista=cotizacion`)
    comprobar((await pagina.locator('[data-cotizacion-aprobada]').count()) === 0 && !(await pagina.locator('main').innerText().catch(() => '')).includes(`QA-FP-${sello}`),
      `[Almacén] no abre la pestaña (${new URL(pagina.url()).pathname})`)
    await contexto.close()
  }

  // La base, con el rol real: la planta no lee la forma de pago por la API.
  for (const puesto of PLANTA) {
    await base.query('begin')
    try {
      const { id } = await uno('select id from public.usuarios where correo = $1', [correo(puesto)])
      await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [id, JSON.stringify({ sub: id, role: 'authenticated' })])
      await base.query('set local role authenticated')
      const directa = await uno('select count(*)::int as n from public.cotizaciones_pdf where id = $1', [ot.cot_id])
      const funcion = await uno('select forma_pago, monto_venta from public.cotizacion_aprobada_de_la_ot($1)', [ot.id])
      comprobar(directa.n === 0 && funcion && funcion.forma_pago === null && funcion.monto_venta === null,
        `[${puesto}] por la API: 0 filas en cotizaciones_pdf y la función le da la fila sin forma de pago ni monto`)
    } finally {
      await base.query('rollback')
    }
  }
} finally {
  await navegador.close()
  await base.end()
}
console.log(fallas.length ? `\n${fallas.length} FALLAS` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
