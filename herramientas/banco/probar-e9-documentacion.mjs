/**
 * Entrega 9 de las observaciones de Administración (pedidos 39 a 41), con la
 * cuenta de cada puesto y nunca con ADMIN:
 *
 *   39. El Tramitador registra la hoja de documentación de una unidad de
 *       montaje: un VIN de 16 caracteres se rechaza y el cursor vuelve al VIN;
 *       con 17 entra. Sube el DUA y la base lo anota con su archivo en Storage.
 *       Contabilidad abre la misma unidad, no ve «Registrar la hoja», no se le
 *       ofrece el DUA y sube la factura de Metal Work.
 *       En toda la corrida, ningún documento se pide sin que alguien toque
 *       «Ver»: abrir la hoja de una unidad los bajaba todos.
 *   40. La lista dice qué falta de cada unidad y baja su reporte en Excel.
 *   41. Gerencia abre el reporte trimestral PRODUCE, con las dos tablas
 *       marcadas, y lo baja en Excel y en PDF de un clic. Ventas no entra ni lo
 *       baja.
 *
 * Capturas en monitor (1440) y teléfono (390), con los datos de prueba del banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  tramitador: 'tramitador.local@metalwork.test',
  contabilidad: 'contabilidad.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
  ventas: 'ventas.local@metalwork.test',
}
const MONITOR = { width: 1440, height: 900 }
const TELEFONO = { width: 390, height: 844 }
const EXCEL = 'spreadsheetml'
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

async function comoPuesto(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from usuarios where correo = $1', [correo])
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
      JSON.stringify({ sub: id, role: 'authenticated' }),
      id,
    ])
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// ------------------------------------------------ las unidades de la prueba, con el rol real
const hoy = (await consulta(`select (now() at time zone 'America/Lima')::date::text as hoy`))[0].hoy
const unidades = await comoPuesto(CUENTAS.tramitador, 'select * from documentacion_unidades_para_elegir() order by placa nulls last, codigo_interno')
comprobar(unidades.length >= 2, `el Tramitador elige entre ${unidades.length} unidades`)
const deMontaje = unidades[0]
const deFabricacion = unidades[1]

// La de fabricación se carga por la función, con la sesión del Tramitador: así
// el reporte PRODUCE tiene una fila en cada tabla.
await comoPuesto(CUENTAS.tramitador, 'select guardar_documentacion_unidad($1, $2::jsonb)', [
  deFabricacion.id,
  JSON.stringify({
    actividad: 'FABRICACION',
    fecha: hoy,
    producto: '01 REMOLQUE TOLVA VOLQUETE DE 24M3',
    tipo_vehiculo: 'SEMIRREMOLQUE',
    categoria: 'O4',
    carroceria: 'VOLQUETE',
    marca: 'METAL WORK',
    modelo: 'NACIONAL',
    color: 'ROJO',
    largo_m: '9.20',
    ancho_m: '2.60',
    alto_m: '3.90',
    peso_bruto_kg: '46000',
    peso_neto_kg: '9000',
    vin: '9A9MW00000T000017',
    ejes: '3',
    ruedas: '12',
    tipo_llanta: 'DUAL - 12 LLANTAS',
    formula_rodante: '3S',
  }),
])

// ------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, viewport) {
  const contexto = await navegador.newContext({
    viewport,
    deviceScaleFactor: 2,
    acceptDownloads: true,
    ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}),
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
  // Los documentos que el navegador pide sin que nadie toque «Ver». Solo pasa en la
  // aplicación compilada (next build y next start), como en la nube.
  const sinTocar = []
  pagina.on('request', (r) => {
    if (r.url().includes('/tramites/documentacion/archivo/') && r.headers()['next-router-prefetch']) sinTocar.push(r.url())
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores, sinTocar }
}

async function bajar(pagina, ruta) {
  const r = await pagina.request.get(`${BASE}${ruta}`)
  return { estado: r.status(), tipo: r.headers()['content-type'] ?? '', cuerpo: await r.body() }
}

async function textoDelExcel(bytes) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(bytes)
  const partes = []
  libro.eachSheet((hoja) => {
    partes.push(`[${hoja.name}]`)
    hoja.eachRow((fila) => fila.eachCell((c) => partes.push(String(c.text ?? c.value ?? ''))))
  })
  return partes.join(' | ')
}

const PDF_DE_PRUEBA = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')

async function subirDocumento(pagina, clase, nombre) {
  await pagina.locator('[data-accion="subir-documento"]').first().click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.locator(`input[name="clase"][value="${clase}"]`).check()
  await ventana.locator('input[type="file"][name="archivo"]').setInputFiles({ name: nombre, mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA })
  await ventana.getByRole('button', { name: 'Guardar en la unidad' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
}

try {
  // ---------------------------------------------- 39: el Tramitador, en el monitor
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.tramitador, MONITOR)
    await pagina.goto(`${BASE}/tramites/documentacion`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('h1').innerText()).includes('Documentación'), 'el Tramitador abre Documentación de unidades')
    await pagina.locator('[data-accion="abrir-unidad"]').click()
    await pagina.getByRole('dialog').waitFor()
    await pagina.screenshot({ path: `${CAPTURAS}/e9-39-abrir-unidad-1440.png` })
    await pagina.keyboard.press('Escape')

    await pagina.goto(`${BASE}/tramites/documentacion/${deMontaje.id}`, { waitUntil: 'networkidle' })
    await pagina.screenshot({ path: `${CAPTURAS}/e9-39-ficha-1440-antes.png`, fullPage: true })
    await pagina.locator('[data-accion="editar-hoja"]').click()
    const ventana = pagina.getByRole('dialog')
    await ventana.waitFor()
    await ventana.locator('input[name="actividad"][value="MONTAJE"]').check()
    await ventana.locator('#hoja-producto').fill('01 FURGON TERMICO DE 30 M3')
    await ventana.locator('#hoja-fecha').fill(hoy)
    await ventana.locator('#hoja-categoria').fill('N3')
    await ventana.locator('#hoja-carroceria').fill('FURGON')
    await ventana.locator('#hoja-marca').fill('METAL WORK')
    await ventana.locator('#hoja-modelo').fill('FT30')
    await ventana.locator('#hoja-tipo_origen').fill('CAMION')
    await ventana.locator('#hoja-categoria_origen').fill('N3')
    await ventana.locator('#hoja-ejes_origen').fill('2')
    await ventana.locator('#hoja-ruedas_origen').fill('6')
    await ventana.locator('#hoja-tipo_vehiculo').fill('CAMION FURGON')
    await ventana.locator('#hoja-largo_m').fill('8.50')
    await ventana.locator('#hoja-peso_bruto_kg').fill('18000')
    await ventana.locator('#hoja-peso_neto_kg').fill('7000')
    await ventana.locator('#hoja-ejes').fill('2')
    await ventana.locator('#hoja-ruedas').fill('6')
    await ventana.locator('#hoja-vin').fill('9BWZZZ377VT00426') // 16
    await ventana.locator('#hoja-vin').blur()
    comprobar((await ventana.innerText()).includes('17'), 'con 16 caracteres el campo ya avisa que el VIN lleva 17')
    await ventana.getByRole('button', { name: 'Guardar la hoja' }).click()
    await pagina.waitForFunction(() => document.activeElement?.id === 'hoja-vin', null, { timeout: 15000 }).catch(() => {})
    comprobar(await pagina.evaluate(() => document.activeElement?.id === 'hoja-vin'), 'el rechazo del VIN de 16 deja el cursor en el VIN')
    comprobar((await ventana.innerText()).includes('17 caracteres exactos'), 'la ventana dice que el VIN lleva 17 caracteres exactos')
    await pagina.screenshot({ path: `${CAPTURAS}/e9-39-vin-16-1440.png` })
    const antes = await consulta('select vin from unidad_documentacion where unidad_id = $1', [deMontaje.id])
    comprobar(!antes.some((h) => h.vin === '9BWZZZ377VT00426'), 'el VIN de 16 no entró a la base')

    await ventana.locator('#hoja-vin').fill('9BWZZZ377VT004261')
    await ventana.getByRole('button', { name: 'Guardar la hoja' }).click()
    await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const [hoja] = await consulta('select actividad, vin, carga_util_kg, producto, tipo_origen, ejes_origen from unidad_documentacion where unidad_id = $1', [deMontaje.id])
    comprobar(hoja?.tipo_origen === 'CAMION' && Number(hoja?.ejes_origen) === 2, 'la hoja guarda el vehículo de origen del montaje')
    comprobar(hoja?.actividad === 'MONTAJE' && hoja?.vin === '9BWZZZ377VT004261', `la hoja quedó de montaje con su VIN de 17 (${hoja?.vin})`)
    comprobar(Number(hoja?.carga_util_kg) === 11000, `la carga útil la calcula la base: ${hoja?.carga_util_kg} kg`)
    const corregir = pagina.locator('[data-accion="editar-hoja"]', { hasText: 'Corregir la hoja' })
    await corregir.waitFor({ timeout: 15000 }).catch(() => {})
    await pagina.waitForTimeout(1500)
    comprobar((await corregir.count()) === 1 && (await corregir.isEnabled()), 'tras guardar, el botón pasa a «Corregir la hoja» y queda activo')
    comprobar((await pagina.locator('[data-aviso="hoja"]').innerText()).length > 0, `la ficha dice que la hoja se guardó («${await pagina.locator('[data-aviso="hoja"]').innerText()}»)`)

    const duasEnPantalla = () => pagina.locator('li[data-documento="DUA"]:not([data-retirado])').count()
    const duasAntes = await duasEnPantalla()
    await subirDocumento(pagina, 'DUA', 'dua-de-prueba.pdf')
    await pagina
      .waitForFunction((n) => document.querySelectorAll('li[data-documento="DUA"]:not([data-retirado])').length > n, duasAntes, { timeout: 15000 })
      .catch(() => {})
    const dua = await consulta(
      `select d.archivo_ruta, (select count(*) from storage.objects o where o.bucket_id = 'documentos-unidad' and o.name = d.archivo_ruta) as en_storage
         from unidad_documentos d where d.unidad_id = $1 and d.clase = 'DUA' and d.archivo_nombre = 'dua-de-prueba.pdf' and d.retirado_en is null`,
      [deMontaje.id],
    )
    comprobar(dua.length === duasAntes + 1 && dua.every((d) => Number(d.en_storage) === 1), `el clic anotó un DUA más y su archivo está en Storage (${duasAntes} → ${dua.length})`)
    await pagina.screenshot({ path: `${CAPTURAS}/e9-39-ficha-1440-despues.png`, fullPage: true })
    comprobar(errores.length === 0, `sin errores de consola del Tramitador${errores.length ? `: ${errores[0]}` : ''}`)
    await contexto.close()
  }

  // ---------------------------------------------- 39: Contabilidad sube la factura de Metal Work
  {
    const { pagina, contexto, errores, sinTocar } = await entrar(CUENTAS.contabilidad, MONITOR)
    await pagina.goto(`${BASE}/tramites/documentacion/${deMontaje.id}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-accion="editar-hoja"]').count()) === 0, 'Contabilidad no ve «Registrar/Corregir la hoja»')
    await pagina.locator('[data-accion="subir-documento"]').first().click()
    const ventana = pagina.getByRole('dialog')
    await ventana.waitFor()
    comprobar((await ventana.locator('input[name="clase"][value="DUA"]').count()) === 0, 'a Contabilidad no se le ofrece el DUA')
    comprobar((await ventana.locator('input[name="clase"][value="FACTURA_MWP"]').count()) === 1, 'a Contabilidad se le ofrece la factura de Metal Work')
    await pagina.keyboard.press('Escape')
    const contar = async () =>
      (
        await consulta(
          `select count(*)::int as n from unidad_documentos d join usuarios u on u.id = d.subido_por
            where d.unidad_id = $1 and d.clase = 'FACTURA_MWP' and u.correo = $2 and d.retirado_en is null`,
          [deMontaje.id, CUENTAS.contabilidad],
        )
      )[0].n
    const facturasAntes = await contar()
    const enPantalla = await pagina.locator('li[data-documento="FACTURA_MWP"]').count()
    await subirDocumento(pagina, 'FACTURA_MWP', 'factura-mwp-prueba.pdf')
    await pagina.waitForFunction((n) => document.querySelectorAll('li[data-documento="FACTURA_MWP"]').length > n, enPantalla, { timeout: 15000 }).catch(() => {})
    await pagina.waitForTimeout(500)
    const facturasDespues = await contar()
    comprobar(facturasDespues === facturasAntes + 1, `el clic anotó una factura de Metal Work a nombre de Contabilidad (${facturasAntes} → ${facturasDespues})`)
    const conVer = await pagina.locator('a[href^="/tramites/documentacion/archivo/"]').count()
    comprobar(conVer > 0 && sinTocar.length === 0, `ningún documento se pide sin tocar «Ver» (${conVer} en pantalla, ${sinTocar.length} pedidos solos)`)
    await pagina.goto(`${BASE}/tramites/documentacion?vista=factura`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator(`tr[data-unidad="${deMontaje.id}"]`).count()) === 0, 'con su factura, la unidad sale de «Sin factura de Metal Work»')
    await pagina.screenshot({ path: `${CAPTURAS}/e9-39-ficha-contabilidad-1440.png`, fullPage: true })
    comprobar(errores.length === 0, `sin errores de consola de Contabilidad${errores.length ? `: ${errores[0]}` : ''}`)
    await contexto.close()
  }

  // ---------------------------------------------- 40 y 41: Gerencia consulta y baja
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia, MONITOR)
    await pagina.goto(`${BASE}/tramites/documentacion`, { waitUntil: 'networkidle' })
    const filas = await pagina.locator('tbody tr').count()
    comprobar(filas >= 2, `Gerencia ve ${filas} hojas en la lista`)
    comprobar((await pagina.locator('[data-accion="abrir-unidad"]').count()) === 0, 'Gerencia no ve «Registrar la hoja de una unidad»')
    await pagina.screenshot({ path: `${CAPTURAS}/e9-40-lista-1440.png`, fullPage: true })
    const lista = await bajar(pagina, `/tramites/documentacion/reporte?periodo=anio&fecha=${hoy}&formato=excel`)
    const textoLista = lista.tipo.includes(EXCEL) ? await textoDelExcel(lista.cuerpo) : ''
    comprobar(textoLista.includes('9BWZZZ377VT004261'), `el Excel de la lista trae el VIN de la unidad (${lista.estado})`)

    await pagina.goto(`${BASE}/tramites/produce`, { waitUntil: 'networkidle' })
    const marcadas = Number(await pagina.locator('[data-elegidas]').getAttribute('data-elegidas'))
    comprobar(marcadas >= 2, `el reporte PRODUCE sale con ${marcadas} unidades marcadas`)
    comprobar((await pagina.locator('[data-tabla-produce]').count()) === 2, 'el reporte PRODUCE trae sus dos tablas')
    await pagina.screenshot({ path: `${CAPTURAS}/e9-41-produce-1440.png`, fullPage: true })
    const [excel] = await Promise.all([pagina.waitForEvent('download', { timeout: 30000 }), pagina.locator('[data-bajar-excel]').click()])
    const rutaExcel = await excel.path()
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.readFile(rutaExcel)
    const hojas = libro.worksheets.map((h) => h.name)
    const bytesExcel = await (await import('node:fs/promises')).readFile(rutaExcel)
    const textoProduce = await textoDelExcel(bytesExcel)
    comprobar(hojas.length === 2, `el Excel PRODUCE trae dos hojas: ${hojas.join(', ')}`)
    comprobar(textoProduce.includes('9A9MW00000T000017') && textoProduce.includes('9BWZZZ377VT004261'), 'el Excel PRODUCE lleva la fabricada y la de montaje')
    comprobar(/TRIMESTRAL PRODUCE/i.test(textoProduce), 'el Excel dice REPORTE TRIMESTRAL PRODUCE')
    const [pdf] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.locator('[data-bajar-pdf]').click()])
    const bytesPdf = await (await import('node:fs/promises')).readFile(await pdf.path())
    comprobar(bytesPdf.subarray(0, 5).toString() === '%PDF-' && bytesPdf.length > 2000, `el PDF PRODUCE se bajó (${bytesPdf.length} bytes, ${pdf.suggestedFilename()})`)
    comprobar(errores.length === 0, `sin errores de consola de Gerencia${errores.length ? `: ${errores[0]}` : ''}`)
    await contexto.close()
  }

  // ---------------------------------------------- teléfono, con cada puesto
  for (const [quien, rutas] of [
    ['tramitador', ['/tramites/documentacion', `/tramites/documentacion/${deMontaje.id}`, '/tramites/produce']],
    ['gerencia', ['/tramites/produce']],
  ]) {
    const { pagina, contexto, errores } = await entrar(CUENTAS[quien], TELEFONO)
    for (const ruta of rutas) {
      await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
      const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      comprobar(sobra <= 0, `${quien} en ${ruta} a 390 px no se sale de costado (${sobra} px)`)
      const nombre = ruta.replace(/\/[0-9a-f-]{36}/, '/ficha').replaceAll('/', '-').replace(/^-/, '')
      await pagina.screenshot({ path: `${CAPTURAS}/e9-${nombre}-390-${quien}.png`, fullPage: true })
    }
    comprobar(errores.length === 0, `sin errores de consola en el teléfono de ${quien}${errores.length ? `: ${errores[0]}` : ''}`)
    await contexto.close()
  }

  // ---------------------------------------------- quien no debe
  {
    const { pagina, contexto } = await entrar(CUENTAS.ventas, MONITOR)
    await pagina.goto(`${BASE}/tramites/documentacion`, { waitUntil: 'networkidle' })
    comprobar(!pagina.url().endsWith('/tramites/documentacion'), `Ventas no entra a Documentación (${new URL(pagina.url()).pathname})`)
    await pagina.goto(`${BASE}/tramites/produce`, { waitUntil: 'networkidle' })
    comprobar(!pagina.url().endsWith('/tramites/produce'), `Ventas no entra al reporte PRODUCE (${new URL(pagina.url()).pathname})`)
    const r = await bajar(pagina, '/tramites/produce/reporte?formato=excel')
    comprobar(!(r.estado === 200 && r.tipo.includes(EXCEL)), `Ventas no baja el reporte PRODUCE (${r.estado})`)
    await contexto.close()
  }
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length === 0 ? '\nTodo pasa.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
