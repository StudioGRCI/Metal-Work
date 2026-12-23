/**
 * Recorre con clic real la entrega 6A del plan de áreas conectadas pero
 * independientes (migración 20261229600000): Contabilidad factura contra la
 * cotización aprobada sin esperar su OT (regla 2 de «Entre áreas», en «Avisa»).
 * Con la cuenta de cada puesto, nunca ADMIN, a 1440 y a 390 px:
 *
 *   1. Contabilidad ve la cotización aprobada sin OT con «Registrar factura» y,
 *      junto al botón, que no espera la OT. La ventana lo dice a la vista; tres
 *      toques en «Registrar la factura» dejan una sola factura, sin código, y a
 *      Administración le queda el pendiente. La tarjeta dice «Facturada antes de
 *      su OT».
 *   2. Tesorería la tiene por cobrar: dice que todavía no tiene OT ni código.
 *   3. Gerencia consulta la tarjeta, sin «Registrar factura».
 *   4. Administración ve el pendiente en «Entre áreas»; «Abrir» la lleva a la
 *      cotización. Carga la OT (con su función y su sesión) y la factura toma el
 *      código: el pendiente se cierra y Contabilidad lo ve en la tarjeta.
 *   5. En la cotización de dos unidades con una sola OT, la unidad sin OT lleva
 *      su «Facturar», y la ventana se abre con ella elegida («todavía sin OT») y
 *      con «toda la cotización» disponible. Se cierra sin registrar.
 *
 * Arma, como dueño de la base del banco, una cotización QA-6A-… por ancho,
 * aprobada y sin OT, con su PDF de muestra. Al terminar quedan facturadas y con
 * su OT: son documentos, no se borran.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, BANCO_ARCHIVOS (/tmp/banco-archivos), CAPTURAS, ANCHOS (1440,390).
 */
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const ARCHIVOS = process.env.BANCO_ARCHIVOS ?? '/tmp/banco-archivos'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHOS = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const DOMINIO = 'local@metalwork.test'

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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

async function hasta(leer, listo, ms = 20000) {
  const limite = Date.now() + ms
  let valor = await leer()
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 250))
    valor = await leer()
  }
  return valor
}

async function comoPuesto(usuario, sql, valores = []) {
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                             set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [usuario])
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------------------ lo que se usa del banco
const regla = await uno(`select modo, gobernada from public.reglas_entre_areas where codigo = 'CODIGO_INTERNO_PARA_FACTURAR'`)
if (regla?.modo !== 'AVISA' || !regla.gobernada) {
  throw new Error(`La regla 2 no está como la deja la entrega 6A (${regla?.modo ?? 'sin fila'}): prepara el banco de nuevo.`)
}
const cuenta = async (puesto) => (await uno(`select id::text from public.usuarios where correo = $1 and activo`, [`${puesto}.${DOMINIO}`]))?.id
const [ventas, gerencia, administracion] = [await cuenta('ventas'), await cuenta('gerencia'), await cuenta('administracion')]
if (!ventas || !gerencia || !administracion) throw new Error('El banco no tiene las cuentas de Ventas, Gerencia y Administración: prepara el banco de nuevo.')

// La de dos unidades con una sola OT, de la demostración: su unidad 2 todavía no tiene la suya.
// Sin factura: otra prueba deja una ya facturada entera, y esa no ofrece «Facturar».
const deDos = await uno(`
  select c.id::text, c.numero from public.cotizaciones_pdf c
   where c.estado = 'APROBADA' and c.cantidad_unidades = 2
     and (select count(*) from public.ordenes_trabajo o where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA') = 1
     and not exists (select 1 from public.facturas_venta f where f.cotizacion_pdf_id = c.id and f.anulada_en is null)
   order by c.numero limit 1`)

// Una cotización por ancho, de Ventas, aprobada por Gerencia y sin OT, con su PDF de muestra.
const sello = Date.now().toString().slice(-6)
const muestra = (() => {
  const carpeta = join(ARCHIVOS, 'cotizaciones-pdf', 'cot')
  for (const sub of readdirSync(carpeta)) {
    const pdf = readdirSync(join(carpeta, sub)).find((n) => n.endsWith('.pdf'))
    if (pdf) return join(carpeta, sub, pdf)
  }
  throw new Error('El banco no tiene ningún PDF de cotización de muestra: corre preparar.sh.')
})()
const cliente = (await uno(`select id from public.clientes where activo order by creado_en limit 1`)).id
const carroceria = (await uno(`select id from public.tipos_carroceria where activo order by orden_secuencia limit 1`)).id
const COTIZACIONES = {}
for (const ancho of ANCHOS) {
  const id = (await uno('select gen_random_uuid()::text as id')).id
  const numero = `QA-6A-${sello}-${ancho}`
  const ruta = `cot/${id}/${numero}.pdf`
  mkdirSync(dirname(join(ARCHIVOS, 'cotizaciones-pdf', ruta)), { recursive: true })
  copyFileSync(muestra, join(ARCHIVOS, 'cotizaciones-pdf', ruta))
  await base.query(`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('cotizaciones-pdf', $1, $2, '{"mimetype": "application/pdf", "size": 1000}')`, [ruta, ventas])
  await comoPuesto(
    ventas,
    `insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, monto_venta, moneda)
     values ($1, $2, $3, $4, $5, $6, 'application/pdf', 1000, $7, 5000, 'PEN')`,
    [id, numero, cliente, carroceria, `${numero}.pdf`, ruta, ventas],
  )
  await base.query(
    `insert into public.cotizaciones_pdf_igv (cotizacion_id, version, incluye_igv, confirmado_por) values ($1, 1, true, $2)
     on conflict (cotizacion_id) do update set incluye_igv = excluded.incluye_igv`,
    [id, ventas],
  )
  await comoPuesto(gerencia, `update public.cotizaciones_pdf set estado = 'APROBADA' where id = $1`, [id])
  COTIZACIONES[ancho] = { id, numero }
}

// Un PDF de factura de una página.
const pdfFactura = join(CAPTURAS, 'factura-6a.pdf')
writeFileSync(
  pdfFactura,
  Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
    'latin1',
  ),
)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(puesto, ancho) {
  const contexto = await navegador.newContext({
    viewport: ancho < 768 ? { width: ancho, height: 844 } : { width: ancho, height: 900 },
    timezoneId: 'America/Lima',
    hasTouch: ancho < 768,
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => m.type() === 'error' && errores.push(m.text()))
  pagina.on('pageerror', (e) => errores.push(e.message))
  await pagina.goto(`${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', `${puesto}.${DOMINIO}`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }), pagina.click('button[type="submit"]')])
  return { contexto, pagina, errores }
}
const sinDesborde = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

try {
  for (const ancho of ANCHOS) {
    const { id: cot, numero } = COTIZACIONES[ancho]
    const numeroFactura = `E001-6${sello.slice(-4)}${ancho === 390 ? 1 : 2}`
    console.log(`\n${ancho} px · cotización ${numero}`)

    // ------------------------------------------------------------ 1. Contabilidad
    {
      const { contexto, pagina, errores } = await entrar('contabilidad', ancho)
      await pagina.goto(`${BASE}/contabilidad/facturacion`)
      const tarjeta = pagina.locator(`li[data-cotizacion="${numero}"]`)
      await tarjeta.waitFor({ timeout: 30000 })
      const junto = tarjeta.locator('[data-factura-antes-de-la-ot]')
      comprobar((await junto.count()) === 1 && (await junto.isVisible()), `${ancho}: junto al botón dice que no espera la OT («${limpio(await junto.textContent().catch(() => ''))}»)`)
      comprobar(limpio(await tarjeta.textContent()).includes('Falta que Administración cargue la OT'), `${ancho}: la nota de la tarjeta dice qué falta y de quién`)
      comprobar(limpio(await junto.textContent()).startsWith('Se factura igual'), `${ancho}: y junto al botón, que se factura igual`)
      await tarjeta.scrollIntoViewIfNeeded()
      await tarjeta.screenshot({ path: join(CAPTURAS, `6a-${ancho}-contabilidad-antes.png`) })
      await tarjeta.locator(`[data-registrar-factura="${cot}"]`).click()
      const ventana = pagina.getByRole('dialog')
      await ventana.waitFor({ timeout: 10000 })
      comprobar(limpio(await ventana.textContent()).includes(`Factura de la cotización ${numero}`), `${ancho}: la ventana se titula por la cotización, sin código`)
      // Lo dice su descripción, que el lector oye al abrirla (aria-describedby de la ventana).
      const descripcion = limpio(await pagina.locator(`#${await ventana.getAttribute('aria-describedby').then((x) => (x ?? '').split(' ')[0])}`).textContent())
      comprobar(descripcion.includes('Todavía no tiene su OT: la factura entra igual') && descripcion.includes('cuando Administración la cargue'),
        `${ancho}: la descripción de la ventana dice que no tiene OT y que la factura entra igual`)
      comprobar(!descripcion.includes('Entre áreas'), `${ancho}: y no promete un pendiente que la regla podría no dejar`)
      const boton0 = tarjeta.locator(`[data-registrar-factura="${cot}"]`)
      comprobar(Boolean(await boton0.getAttribute('aria-describedby')), `${ancho}: el botón lleva la línea de al lado en su descripción`)
      await ventana.locator('input[name="numero"]').fill(numeroFactura)
      await ventana.locator('input[name="total"]').fill('2950')
      await ventana.locator('input[name="archivo"]').setInputFiles(pdfFactura)
      await ventana.screenshot({ path: join(CAPTURAS, `6a-${ancho}-contabilidad-ventana.png`) })
      const boton = ventana.getByRole('button', { name: 'Registrar la factura' })
      // Tres toques en el mismo instante: un solo envío.
      await boton.evaluate((b) => {
        b.click()
        b.click()
        b.click()
      })
      await ventana.waitFor({ state: 'detached', timeout: 30000 })
      const facturas = await hasta(
        () => consulta(`select id::text, codigo_interno from public.facturas_venta where cotizacion_pdf_id = $1 and anulada_en is null`, [cot]),
        (f) => f.length > 0,
      )
      comprobar(facturas.length === 1, `${ancho}: tres toques dejan una sola factura (${facturas.length})`)
      comprobar(facturas[0]?.codigo_interno === null, `${ancho}: la factura entra sin código`)
      const pendiente = await uno(
        `select estado, debe from public.pendientes_entre_areas where regla_codigo = 'CODIGO_INTERNO_PARA_FACTURAR' and documento_id = $1`,
        [facturas[0]?.id],
      )
      comprobar(pendiente?.estado === 'ABIERTO' && pendiente?.debe === 'Administración', `${ancho}: a Administración le queda el pendiente`)
      const insignia = await hasta(
        async () => limpio(await tarjeta.textContent()),
        (t) => t.includes('Facturada antes de su OT') && t.includes(numeroFactura),
      )
      comprobar(insignia.includes('Facturada antes de su OT'), `${ancho}: la tarjeta dice «Facturada antes de su OT»`)
      comprobar(insignia.includes(numeroFactura), `${ancho}: la factura sale en la tarjeta`)
      comprobar((await sinDesborde(pagina)) <= 0, `${ancho}: Facturación no se sale de costado`)
      await tarjeta.screenshot({ path: join(CAPTURAS, `6a-${ancho}-contabilidad-facturada.png`) })

      // ------------------------------------------------------------ 5. La unidad sin OT de la de dos
      if (deDos && ancho === ANCHOS[0]) {
        const deDosT = pagina.locator(`li[data-cotizacion="${deDos.numero}"]`)
        const facturar = deDosT.locator('[data-unidad="2"] [data-facturar-unidad="2"]')
        comprobar((await facturar.count()) === 1, `${ancho}: la unidad 2 de ${deDos.numero}, sin OT, lleva su «Facturar»`)
        comprobar((await facturar.getAttribute('aria-label')) === 'Facturar la unidad 2 antes de su OT', `${ancho}: su «Facturar» dice que es antes de su OT`)
        if ((await facturar.count()) === 1) {
          await facturar.click()
          const v = pagina.getByRole('dialog')
          await v.waitFor({ timeout: 10000 })
          const elegida = v.locator('select[name="unidad"]')
          comprobar((await elegida.inputValue()) === '2', `${ancho}: la ventana se abre con la unidad 2 elegida`)
          comprobar(limpio(await elegida.locator('option[value="2"]').textContent()).endsWith('todavía sin OT'), `${ancho}: la unidad 2 dice «todavía sin OT»`)
          comprobar(!(await elegida.locator('option[value="0"]').isDisabled()), `${ancho}: «toda la cotización» se puede elegir`)
          comprobar(limpio(await v.textContent()).includes('Esta unidad todavía no tiene su OT: la factura entra igual'), `${ancho}: la ventana dice que esa unidad no tiene OT`)
          await v.screenshot({ path: join(CAPTURAS, `6a-${ancho}-contabilidad-unidad-sin-ot.png`) })
          await v.getByRole('button', { name: 'Cancelar' }).click()
          await v.waitFor({ state: 'detached', timeout: 10000 })
        }
      }
      comprobar(errores.length === 0, `${ancho}: Contabilidad sin errores de consola${errores.length ? ` (${errores[0]})` : ''}`)
      await contexto.close()
    }

    // ------------------------------------------------------------ 2. Tesorería
    {
      const { contexto, pagina, errores } = await entrar('tesoreria', ancho)
      await pagina.goto(`${BASE}/tesoreria/por-cobrar`)
      const factura = pagina.locator(`article[data-factura="${numeroFactura}"]`).first()
      await factura.waitFor({ timeout: 30000 })
      const texto = limpio(await factura.textContent())
      comprobar(texto.includes('todavía sin OT ni código interno'), `${ancho}: Tesorería la tiene por cobrar y dice que todavía no tiene OT («${texto.slice(0, 120)}»)`)
      comprobar(!/código\s*·/.test(texto), `${ancho}: no deja un «código» vacío`)
      comprobar((await sinDesborde(pagina)) <= 0, `${ancho}: Por cobrar no se sale de costado`)
      await factura.scrollIntoViewIfNeeded()
      await factura.screenshot({ path: join(CAPTURAS, `6a-${ancho}-tesoreria.png`) })
      comprobar(errores.length === 0, `${ancho}: Tesorería sin errores de consola${errores.length ? ` (${errores[0]})` : ''}`)
      await contexto.close()
    }

    // ------------------------------------------------------------ 3. Gerencia
    {
      const { contexto, pagina, errores } = await entrar('gerencia', ancho)
      await pagina.goto(`${BASE}/contabilidad/facturacion`)
      const tarjeta = pagina.locator(`li[data-cotizacion="${numero}"]`)
      await tarjeta.waitFor({ timeout: 30000 })
      comprobar(limpio(await tarjeta.textContent()).includes('Facturada antes de su OT'), `${ancho}: Gerencia ve «Facturada antes de su OT»`)
      // La regla vale para Gerencia también: no se le dice lo de «Frena».
      comprobar(!limpio(await tarjeta.textContent()).includes('la factura se registra en ese código'), `${ancho}: Gerencia lee lo de «Avisa», no lo de «Frena»`)
      comprobar((await pagina.locator('[data-registrar-factura], [data-facturar-unidad]').count()) === 0, `${ancho}: Gerencia consulta, sin «Registrar factura» ni «Facturar»`)
      comprobar(errores.length === 0, `${ancho}: Gerencia sin errores de consola${errores.length ? ` (${errores[0]})` : ''}`)
      await contexto.close()
    }

    // ------------------------------------------------------------ 4. Administración
    {
      const factura = await uno(`select id::text from public.facturas_venta where cotizacion_pdf_id = $1 and anulada_en is null`, [cot])
      const pendiente = await uno(`select id::text from public.pendientes_entre_areas where documento_id = $1 and estado = 'ABIERTO'`, [factura?.id])
      const { contexto, pagina, errores } = await entrar('administracion', ancho)
      await pagina.goto(`${BASE}/entre-areas`)
      const fila = pagina.locator(`[data-entre-areas="pendiente:${pendiente?.id}"]`)
      await fila.first().waitFor({ timeout: 30000 }).catch(() => {})
      comprobar((await fila.count()) > 0, `${ancho}: Administración ve el pendiente de la factura en «Entre áreas»`)
      if ((await fila.count()) > 0) {
        const texto = limpio(await fila.first().textContent())
        comprobar(texto.includes(`Factura ${numeroFactura} · cotización ${numero}`), `${ancho}: la fila nombra la factura y su cotización`)
        await fila.first().scrollIntoViewIfNeeded()
        await fila.first().screenshot({ path: join(CAPTURAS, `6a-${ancho}-administracion-pendiente.png`) })
        await Promise.all([pagina.waitForURL((u) => u.pathname === '/cotizaciones/pdf', { timeout: 30000 }), fila.first().getByRole('link', { name: /Abrir/ }).click()])
        comprobar(new URL(pagina.url()).searchParams.get('q') === numero, `${ancho}: «Abrir» lleva a la cotización ${numero}`)
        const laCotizacion = pagina.getByText(numero, { exact: false }).first()
        await laCotizacion.waitFor({ timeout: 30000 }).catch(() => {})
        comprobar((await laCotizacion.count()) > 0, `${ancho}: la cotización está a la vista para cargar su OT`)
        // La ventana de la OT dice que la factura ya está y toma el código que ponga.
        const subir = pagina.getByRole('button', { name: 'Subir el PDF de la OT' }).first()
        await subir.waitFor({ timeout: 15000 }).catch(() => {})
        if ((await subir.count()) > 0) {
          await subir.click()
          const v = pagina.getByRole('dialog')
          await v.waitFor({ timeout: 10000 })
          const nota = v.locator('[data-unidad-ya-facturada]')
          comprobar((await nota.count()) === 1 && limpio(await nota.textContent()).includes('toma el código interno que pongas aquí'),
            `${ancho}: la ventana de la OT dice que la factura toma el código que se ponga`)
          const codigo = v.locator('input[name="codigo_interno"]')
          comprobar(((await codigo.getAttribute('aria-describedby')) ?? '').includes('eo-facturada-'), `${ancho}: y el campo del código la lee`)
          await v.screenshot({ path: join(CAPTURAS, `6a-${ancho}-administracion-ventana-ot.png`) })
          await v.getByRole('button', { name: 'Cancelar' }).click()
          await v.waitFor({ state: 'detached', timeout: 10000 })
        } else comprobar(false, `${ancho}: Administración tiene «Subir el PDF de la OT»`)
      }
      comprobar(errores.length === 0, `${ancho}: Administración sin errores de consola${errores.length ? ` (${errores[0]})` : ''}`)
      await contexto.close()

      // Carga la OT con su función y su sesión (el clic de esa ventana lo prueba probar-documentos-al-elegir.mjs).
      const orden = (await uno('select gen_random_uuid()::text as id')).id
      const rutaOt = `ot/${orden}/orden.pdf`
      mkdirSync(dirname(join(ARCHIVOS, 'adjuntos-ot', rutaOt)), { recursive: true })
      copyFileSync(pdfFactura, join(ARCHIVOS, 'adjuntos-ot', rutaOt))
      await base.query(`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('adjuntos-ot', $1, $2, '{"mimetype": "application/pdf", "size": 300}')`, [rutaOt, administracion])
      const numeroOt = String(9100 + ((Number(sello) + ancho) % 899))
      const codigo = `QA6A ${sello}-${ancho}`
      await comoPuesto(
        administracion,
        `select public.cargar_codigo_y_ot_de_cotizacion($1, $2, $3, $4, 'SEMIRREMOLQUE', ((now() at time zone 'America/Lima')::date + 30), $5, 'orden.pdf', 300, null, null, null)`,
        [cot, orden, codigo, numeroOt, rutaOt],
      )
      const despues = await uno(
        `select f.codigo_interno, p.estado from public.facturas_venta f
           join public.pendientes_entre_areas p on p.documento_id = f.id and p.regla_codigo = 'CODIGO_INTERNO_PARA_FACTURAR'
          where f.id = $1`,
        [factura?.id],
      )
      comprobar(Boolean(despues?.codigo_interno), `${ancho}: al cargar la OT la factura toma su código (${despues?.codigo_interno})`)
      comprobar(despues?.estado === 'CERRADO', `${ancho}: el pendiente se cierra solo`)

      const c = await entrar('contabilidad', ancho)
      await c.pagina.goto(`${BASE}/contabilidad/facturacion`)
      const tarjeta = c.pagina.locator(`li[data-cotizacion="${numero}"]`)
      await tarjeta.waitFor({ timeout: 30000 })
      const texto = limpio(await tarjeta.textContent())
      comprobar(texto.includes(despues?.codigo_interno ?? '—') && !texto.includes('Facturada antes de su OT'), `${ancho}: Contabilidad ve la tarjeta con su código y facturada`)
      comprobar((await tarjeta.locator('[data-factura-antes-de-la-ot]').count()) === 0, `${ancho}: con su OT ya no dice que no la espera`)
      await tarjeta.scrollIntoViewIfNeeded()
      await tarjeta.screenshot({ path: join(CAPTURAS, `6a-${ancho}-contabilidad-con-codigo.png`) })
      await c.contexto.close()
    }
  }
} finally {
  await navegador.close()
  await base.end()
}
console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
