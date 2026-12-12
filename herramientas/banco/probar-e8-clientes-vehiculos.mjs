/**
 * Entrega 8 de las observaciones de Administración (pedidos 35, 37 y 38), con
 * la cuenta de cada puesto y nunca con ADMIN:
 *
 *   35. Requerimientos busca un vehículo por el RUC de su cliente, por el
 *       motivo y por la fecha (semana de hoy; el año pasado no trae nada); cada
 *       fila dice el cliente con su RUC o DNI y el tipo de unidad. El reporte
 *       en Excel y PDF lleva lo mismo que la lista. Administración lo consulta
 *       y lo baja; Ventas no entra ni lo baja.
 *   37. Ventas ve en la ficha de un cliente su histórico (en fabricación,
 *       entregadas, total, primer vínculo, última compra) con las cifras de la
 *       base, y lo baja en Excel y PDF.
 *   38. La lista dice la clasificación de cada cliente y filtra por ella.
 *       Administración cambia la regla (2 unidades en 12 meses) y el cliente
 *       con dos pasa a frecuente; Ventas no ve el botón; Requerimientos no
 *       entra a Clientes. Al terminar, la regla vuelve a 3 en 12.
 *
 * La foto obligatoria al entrar ya la prueban el check 346 y
 * `probar-gasto-y-fotos.mjs`.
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
  requerimientos: 'requerimientos.local@metalwork.test',
  administracion: 'administracion.local@metalwork.test',
  ventas: 'ventas.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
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

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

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

// ------------------------------------------------ lo que dice la base, con el rol real
const [{ hoy }] = await consulta(`select to_char((now() at time zone 'America/Lima')::date, 'YYYY-MM-DD') as hoy`)
const anioPasado = String(Number(hoy.slice(0, 4)) - 1)
const [{ dia: diaDelUltimo }] = await consulta(`select to_char(max((ingreso_en at time zone 'America/Lima')::date), 'YYYY-MM-DD') as dia from registro_vehiculos`)
// Un ingreso con cliente registrado: su RUC, para buscarlo.
const conCliente = await comoPuesto(
  CUENTAS.requerimientos,
  `select q.registro_id, q.cliente, q.documento, q.tipo_vehiculo, v.placa, v.codigo_interno
     from registro_vehiculos v, vehiculos_de_quien(array[v.id]) q
    where q.registro_id = v.id and q.documento is not null and v.anulado_en is null
    order by v.ingreso_en desc limit 1`,
)
if (conCliente.length === 0) throw new Error('El banco no tiene un ingreso con cliente registrado: rehaz mw_demo.')
const vehiculo = conCliente[0]
const deEseCliente = await comoPuesto(
  CUENTAS.requerimientos,
  `select count(*)::int as n from registro_vehiculos v, vehiculos_de_quien(array[v.id]) q where q.registro_id = v.id and q.documento = $1`,
  [vehiculo.documento],
)
const otros = await consulta(`select count(*)::int as n from registro_vehiculos where motivo = 'OTRO'`)
const historial = await comoPuesto(CUENTAS.ventas, `select h.*, c.razon_social, c.activo from clientes_historial() h join clientes c on c.id = h.cliente_id`)
const ocasionales = historial.filter((h) => h.clasificacion === 'OCASIONAL' && h.activo)
const conDos = historial.find((h) => h.unidades_recientes === 2)
const ficha = historial.find((h) => h.unidades_total > 0)

// ------------------------------------------------ el navegador
let navegador = null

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
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

async function bajar(pagina, ruta) {
  const r = await pagina.request.get(`${BASE}${ruta}`)
  return { estado: r.status(), tipo: r.headers()['content-type'] ?? '', cuerpo: await r.body() }
}

async function textoDelExcel(bytes) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(bytes)
  const partes = []
  libro.eachSheet((hoja) => hoja.eachRow((fila) => fila.eachCell((c) => partes.push(String(c.text ?? c.value ?? '')))))
  return partes.join(' | ')
}

const EXCEL = 'spreadsheetml'
const PDF = 'application/pdf'
const filasDeVehiculos = (pagina) => pagina.locator('tbody tr').filter({ has: pagina.locator('a[href^="/vehiculos/"]') })

try {
  navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

  // ---------------------------------------------- 35. el buscador de vehículos
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos, viewport)
    const ancho = viewport.width
    await pagina.goto(`${BASE}/vehiculos?vista=historial`, { waitUntil: 'networkidle' })
    const texto = limpio(await pagina.locator('main').innerText())
    comprobar(texto.includes(vehiculo.cliente) && texto.includes(vehiculo.documento), `${ancho}: la fila dice el cliente y su RUC (${vehiculo.cliente})`)
    await pagina.screenshot({ path: `${CAPTURAS}/e8-35-vehiculos-${ancho}-historial.png`, fullPage: true })

    // Por el RUC del cliente, escrito en el buscador.
    await pagina.getByLabel('Buscar').fill(vehiculo.documento)
    await pagina.waitForURL((u) => u.searchParams.get('q') === vehiculo.documento, { timeout: 15000 })
    await pagina.waitForLoadState('networkidle')
    const n = await filasDeVehiculos(pagina).count()
    comprobar(n === deEseCliente[0].n, `${ancho}: buscar el RUC trae los ${deEseCliente[0].n} de ese cliente (${n})`)
    await pagina.screenshot({ path: `${CAPTURAS}/e8-35-vehiculos-${ancho}-por-ruc.png`, fullPage: true })

    // Por el motivo.
    await pagina.goto(`${BASE}/vehiculos?vista=historial&motivo=OTRO`, { waitUntil: 'networkidle' })
    comprobar((await filasDeVehiculos(pagina).count()) === otros[0].n, `${ancho}: el motivo «Otro» trae ${otros[0].n}`)

    // Por la fecha: la semana, elegida en el filtro, con el día del último ingreso; el año pasado, nada.
    await pagina.goto(`${BASE}/vehiculos?vista=historial`, { waitUntil: 'networkidle' })
    // En el teléfono los filtros van plegados bajo «Filtrar por fecha y motivo».
    const plegados = pagina.locator('[data-filtrar-vehiculos]')
    if (await plegados.isVisible()) {
      comprobar(!(await pagina.locator('[data-filtro-periodo]').isVisible()), `${ancho}: sin filtro puesto, la fecha y el motivo van plegados`)
      await plegados.click()
    }
    await pagina.locator('[data-filtro-periodo]').selectOption('semana')
    await pagina.waitForURL((u) => u.searchParams.get('periodo') === 'semana', { timeout: 15000 })
    await pagina.waitForLoadState('networkidle')
    await pagina.locator('[data-filtro-dia]').fill(diaDelUltimo)
    await pagina.waitForURL((u) => u.searchParams.get('dia') === diaDelUltimo, { timeout: 15000 })
    await pagina.waitForLoadState('networkidle')
    const [{ n: semana }] = await consulta(
      `select count(*)::int as n from registro_vehiculos
        where (ingreso_en at time zone 'America/Lima')::date >= date_trunc('week', $1::date)::date and (ingreso_en at time zone 'America/Lima')::date < date_trunc('week', $1::date)::date + 7`,
      [diaDelUltimo],
    )
    comprobar(semana > 0 && (await filasDeVehiculos(pagina).count()) === semana, `${ancho}: la semana del ${diaDelUltimo} trae los ${semana} de la base`)
    comprobar((await pagina.locator('[data-periodo-del-filtro]').innerText()).startsWith('Semana del'), `${ancho}: el filtro dice qué semana`)
    await pagina.screenshot({ path: `${CAPTURAS}/e8-35-vehiculos-${ancho}-semana.png`, fullPage: true })
    await pagina.goto(`${BASE}/vehiculos?vista=historial&periodo=anio&dia=${anioPasado}-06-01`, { waitUntil: 'networkidle' })
    comprobar((await pagina.getByText('Ningún vehículo con ese filtro').count()) === 1, `${ancho}: el año pasado dice «Ningún vehículo con ese filtro»`)

    if (ancho === 1440) {
      const excel = await bajar(pagina, `/vehiculos/reporte?periodo=anio&fecha=${hoy}&formato=excel&vista=historial&q=${vehiculo.documento}`)
      comprobar(excel.estado === 200 && excel.tipo.includes(EXCEL), `requerimientos: el Excel baja (${excel.estado})`)
      if (excel.estado === 200) {
        const t = await textoDelExcel(excel.cuerpo)
        comprobar(t.includes(vehiculo.cliente) && t.includes(vehiculo.documento), 'el Excel lleva el cliente y su RUC')
        comprobar(t.includes(`búsqueda «${vehiculo.documento}»`), 'el Excel dice la búsqueda con que salió')
      }
      const pdf = await bajar(pagina, `/vehiculos/reporte?periodo=semana&fecha=${hoy}&formato=pdf&vista=historial`)
      comprobar(pdf.estado === 200 && pdf.tipo.includes(PDF) && pdf.cuerpo.subarray(0, 4).toString() === '%PDF', `requerimientos: el PDF de la semana baja (${pdf.estado})`)
      // El botón de la pantalla también baja (no solo la ruta).
      await pagina.goto(`${BASE}/vehiculos?vista=historial`, { waitUntil: 'networkidle' })
      await pagina.locator('[data-reporte-por-periodo] summary').click()
      const [descarga] = await Promise.all([pagina.waitForEvent('download', { timeout: 30000 }), pagina.locator('[data-bajar-excel]').click()])
      comprobar(descarga.suggestedFilename().startsWith('MW-INGRESO-DE-VEHICULOS-'), `el botón «Bajar en Excel» baja ${descarga.suggestedFilename()}`)
      await pagina.screenshot({ path: `${CAPTURAS}/e8-35-vehiculos-1440-reporte.png`, fullPage: true })
    }
    comprobar(errores.length === 0, `${ancho}: Vehículos sin errores en la consola (${errores.join(' · ')})`)
    await contexto.close()
  }

  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.administracion, { width: 1440, height: 900 })
    await pagina.goto(`${BASE}/vehiculos?vista=historial&q=${encodeURIComponent(vehiculo.documento)}`, { waitUntil: 'networkidle' })
    comprobar((await filasDeVehiculos(pagina).count()) === deEseCliente[0].n, 'administración: busca por RUC y ve los mismos')
    const pdf = await bajar(pagina, `/vehiculos/reporte?periodo=mes&fecha=${hoy}&formato=pdf&vista=historial`)
    comprobar(pdf.estado === 200 && pdf.tipo.includes(PDF), `administración: el PDF baja (${pdf.estado})`)
    comprobar(errores.length === 0, `administración: Vehículos sin errores (${errores.join(' · ')})`)
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar(CUENTAS.ventas, { width: 1440, height: 900 })
    await pagina.goto(`${BASE}/vehiculos`, { waitUntil: 'networkidle' })
    comprobar(!pagina.url().endsWith('/vehiculos'), `ventas no entra a Vehículos (${new URL(pagina.url()).pathname})`)
    const r = await bajar(pagina, `/vehiculos/reporte?periodo=mes&fecha=${hoy}&formato=excel`)
    comprobar(!(r.estado === 200 && r.tipo.includes(EXCEL)), `ventas no baja el reporte de vehículos (${r.estado})`)
    await contexto.close()
  }

  // ---------------------------------------------- 37 y 38. clientes
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const { pagina, contexto, errores } = await entrar(CUENTAS.ventas, viewport)
    const ancho = viewport.width
    await pagina.goto(`${BASE}/clientes`, { waitUntil: 'networkidle' })
    const t = limpio(await pagina.locator('main').innerText())
    comprobar(t.includes('Ocasional') && t.includes('Última compra'), `${ancho}: la lista dice la clasificación y la última compra`)
    comprobar((await pagina.locator('[data-cambiar-regla]').count()) === 0, `${ancho}: ventas no ve «Cambiar la regla»`)
    comprobar((await pagina.locator('[data-regla-clasificacion]').innerText()).includes('3 o más unidades (OT) en los últimos 12 meses'), `${ancho}: la regla vigente se lee`)
    await pagina.screenshot({ path: `${CAPTURAS}/e8-38-clientes-${ancho}-lista.png`, fullPage: true })
    await pagina.goto(`${BASE}/clientes?clase=OCASIONAL`, { waitUntil: 'networkidle' })
    const filas = await pagina.locator('tbody tr').filter({ has: pagina.locator('a[href^="/clientes/"]') }).count()
    comprobar(filas === ocasionales.length, `${ancho}: el filtro «Ocasionales» trae los ${ocasionales.length} de la base (${filas})`)

    await pagina.goto(`${BASE}/clientes/${ficha.cliente_id}`, { waitUntil: 'networkidle' })
    const cifra = async (dato) => limpio(await pagina.locator(`[data-cifra="${dato}"] dd`).innerText())
    comprobar(
      (await cifra('en-fabricacion')) === String(ficha.unidades_en_fabricacion) &&
        (await cifra('entregadas')) === String(ficha.unidades_entregadas) &&
        (await cifra('total')) === String(ficha.unidades_total),
      `${ancho}: el histórico de ${ficha.razon_social} da las cifras de la base (${ficha.unidades_en_fabricacion}/${ficha.unidades_entregadas}/${ficha.unidades_total})`,
    )
    comprobar((await cifra('ultima-compra')) !== '—' && (await cifra('primer-vinculo')) !== '—', `${ancho}: dice el primer vínculo y la última compra`)
    await pagina.screenshot({ path: `${CAPTURAS}/e8-37-ficha-${ancho}.png`, fullPage: true })

    if (ancho === 1440) {
      const excel = await bajar(pagina, `/clientes/reporte?periodo=anio&fecha=${hoy}&formato=excel`)
      comprobar(excel.estado === 200 && excel.tipo.includes(EXCEL), `ventas: el Excel del histórico baja (${excel.estado})`)
      if (excel.estado === 200) {
        const tx = await textoDelExcel(excel.cuerpo)
        comprobar(tx.includes(ficha.razon_social) && tx.includes('Ocasional') && tx.includes('Primer vínculo'), 'el Excel lleva cada cliente con su clasificación y su primer vínculo')
      }
      const pdf = await bajar(pagina, `/clientes/reporte?periodo=mes&fecha=${hoy}&formato=pdf&clase=OCASIONAL`)
      comprobar(pdf.estado === 200 && pdf.tipo.includes(PDF), `ventas: el PDF de los ocasionales baja (${pdf.estado})`)
    }
    comprobar(errores.length === 0, `${ancho}: Clientes sin errores en la consola (${errores.join(' · ')})`)
    await contexto.close()
  }

  // Administración cambia la regla con el botón, y la lista la sigue.
  if (conDos) {
    const { pagina, contexto, errores } = await entrar(CUENTAS.administracion, { width: 1440, height: 900 })
    await pagina.goto(`${BASE}/clientes`, { waitUntil: 'networkidle' })
    // La regla va plegada al final: se abre para cambiarla.
    await pagina.locator('[data-regla-clasificacion] summary').click()
    await pagina.locator('[data-cambiar-regla]').click()
    await pagina.locator('#regla-umbral').fill('2')
    await pagina.locator('#regla-meses').fill('12')
    await pagina.screenshot({ path: `${CAPTURAS}/e8-38-regla-1440-ventana.png` })
    await pagina.getByRole('button', { name: 'Guardar la regla' }).click()
    await pagina.locator('#regla-umbral').waitFor({ state: 'detached', timeout: 15000 })
    const [{ umbral_frecuente }] = await consulta('select umbral_frecuente from clientes_regla_clasificacion where unica')
    comprobar(umbral_frecuente === 2, `la regla quedó en 2 unidades (${umbral_frecuente})`)
    await pagina.locator('[data-regla-clasificacion]', { hasText: '2 o más unidades' }).waitFor({ timeout: 15000 })
    const celda = pagina.locator('tr', { hasText: conDos.razon_social }).locator('[data-clasificacion]')
    comprobar((await celda.getAttribute('data-clasificacion')) === 'FRECUENTE', `${conDos.razon_social}, con 2 este año, pasa a frecuente`)
    await pagina.screenshot({ path: `${CAPTURAS}/e8-38-clientes-1440-regla-cambiada.png`, fullPage: true })
    // La de 1 unidad no se acepta: lo dice la ventana.
    if (!(await pagina.locator('[data-cambiar-regla]').isVisible())) await pagina.locator('[data-regla-clasificacion] summary').click()
    await pagina.locator('[data-cambiar-regla]').click()
    await pagina.locator('#regla-umbral').fill('1')
    await pagina.getByRole('button', { name: 'Guardar la regla' }).click()
    comprobar((await pagina.locator('#regla-umbral').evaluate((e) => e.validity.valid)) === false, 'el campo no deja guardar menos de 2')
    // Sin el tope del navegador, el rechazo del servidor va en su campo y el cursor a él.
    await pagina.locator('#regla-umbral').evaluate((e) => {
      e.removeAttribute('min')
      e.removeAttribute('max')
    })
    await pagina.getByRole('button', { name: 'Guardar la regla' }).click()
    await pagina.locator('#regla-umbral[aria-invalid="true"]').waitFor({ timeout: 15000 })
    comprobar(
      (await pagina.evaluate(() => document.activeElement?.id)) === 'regla-umbral' &&
        (await pagina.getByRole('dialog').innerText()).includes('al menos 2 unidades'),
      'el rechazo del servidor sale en el campo de las unidades y el cursor vuelve a él',
    )
    comprobar((await pagina.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).count()) === 1, 'la ventana de la regla tiene «Cancelar»')
    await pagina.locator('#regla-umbral').fill('3')
    await pagina.getByRole('button', { name: 'Guardar la regla' }).click()
    await pagina.locator('#regla-umbral').waitFor({ state: 'detached', timeout: 15000 })
    const [{ umbral_frecuente: vuelta }] = await consulta('select umbral_frecuente from clientes_regla_clasificacion where unica')
    comprobar(vuelta === 3, `la regla vuelve a 3 (${vuelta})`)
    comprobar(errores.length === 0, `administración: Clientes sin errores (${errores.join(' · ')})`)
    await contexto.close()
  } else {
    comprobar(false, 'el banco no tiene un cliente con dos unidades este año para probar el cambio de regla')
  }
  {
    const { pagina, contexto } = await entrar(CUENTAS.gerencia, { width: 1440, height: 900 })
    await pagina.goto(`${BASE}/clientes`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-cambiar-regla]').count()) === 1, 'gerencia ve «Cambiar la regla»')
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar(CUENTAS.requerimientos, { width: 1440, height: 900 })
    await pagina.goto(`${BASE}/clientes`, { waitUntil: 'networkidle' })
    comprobar(!pagina.url().endsWith('/clientes'), `requerimientos no entra a Clientes (${new URL(pagina.url()).pathname})`)
    const r = await bajar(pagina, `/clientes/reporte?periodo=mes&fecha=${hoy}&formato=excel`)
    comprobar(!(r.estado === 200 && r.tipo.includes(EXCEL)), `requerimientos no baja el histórico de clientes (${r.estado})`)
    await contexto.close()
  }
} finally {
  await navegador?.close()
  // Si algo cortó la prueba a medias, la regla vuelve a la de la decisión D5.
  await consulta('update clientes_regla_clasificacion set umbral_frecuente = 3, meses = 12 where unica and (umbral_frecuente, meses) <> (3, 12)')
  await base.end()
}

console.log(fallas.length === 0 ? '\nTodo pasa.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
