/**
 * Clic real sobre el control de activos (observaciones de Administración,
 * entrega 5, pedidos 18 a 21; migración 20261213100000), con la cuenta de cada
 * puesto (nunca ADMIN):
 *
 *   1. Administración registra una camioneta: tres toques, un activo; con la
 *      placa repetida, un solo envío, el rechazo y lo escrito en su sitio.
 *   2. Administración carga su SOAT, que vence en 10 días, con la póliza
 *      escaneada: Tesorería recibe el aviso para pagarlo.
 *   3. Gerencia lo ve en «SOAT y seguro por vencer», sin botones de registrar.
 *   4. Tesorería lo ve en «Por pagar» y registra el pago con su comprobante:
 *      sale de «Por pagar» y la ficha dice «Pagado».
 *   5. Administración registra la venta y adjunta el acta notarial: el activo
 *      pasa a «Vendido» y Contabilidad, Tesorería y Gerencia reciben el aviso.
 *   6. Contabilidad ve la venta y el acta, sin botones; Tesorería registra el
 *      cobro de la venta con su comprobante.
 *   7. El reporte del mes sale en Excel y en PDF; Almacén no entra.
 *   8. En el teléfono (390 px) la lista y la ficha no se salen de costado.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_CHROMIUM.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  administracion: 'administracion.local@metalwork.test',
  tesoreria: 'tesoreria.local@metalwork.test',
  contabilidad: 'contabilidad.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
  almacen: 'almacen.local@metalwork.test',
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
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, viewport = { width: 1440, height: 900 }) {
  const contexto = await navegador.newContext({ viewport, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

/** Cuántos envíos de acciones de servidor salen mientras corre `hacer`. */
async function contarEnvios(pagina, hacer) {
  let n = 0
  const contar = (r) => {
    if (r.method() === 'POST' && r.headers()['next-action']) n++
  }
  pagina.on('request', contar)
  await hacer()
  pagina.off('request', contar)
  return n
}

const [{ hoy, en10, hace355 }] = await consulta(
  `select (now() at time zone 'America/Lima')::date::text as hoy,
          ((now() at time zone 'America/Lima')::date + 10)::text as en10,
          ((now() at time zone 'America/Lima')::date - 355)::text as hace355`,
)
const sello = Date.now().toString().slice(-6)
const letras = 'ABCDEFGHJKLMNPRSTUVWXYZ'
const PLACA = `${letras[Number(sello[0]) + 3]}${letras[Number(sello[1]) + 5]}${letras[Number(sello[2])]}-${sello.slice(3)}`
const VIN = `9BW${sello}PRUEBA${sello.slice(0, 2)}`.slice(0, 17)
const ASEGURADORA = `Aseguradora de prueba ${sello}`
const COMPRADOR = `TRANSPORTES DE PRUEBA ${sello} S.A.C.`
const avisosDe = async (correo, desde) =>
  consulta(
    `select n.titulo, n.cuerpo from notificaciones n join usuarios u on u.id = n.usuario_id
      where u.correo = $1 and n.creado_en >= $2 and n.origen_tabla like 'activo%'`,
    [correo, desde],
  )

// La cuenta de la que sale el pago y a la que entra el cobro: en soles y con hoy abierto.
const [caja] = await consulta(
  `select c.id, c.nombre from cajas c where c.activa and c.moneda = 'PEN' and c.fecha_inicio <= $1
      and not exists (select 1 from cierres_caja x where x.caja_id = c.id and x.anulado_en is null and x.fecha >= $1) order by c.nombre limit 1`,
  [hoy],
)
let activoId = null
try {
  const [{ ahora: inicio }] = await consulta('select now() as ahora')

  // ------------------------------------------------------------------ 1. Administración registra
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.administracion)
    await pagina.goto(`${BASE}/activos`, { waitUntil: 'networkidle' })
    comprobar(limpio(await pagina.locator('h1').innerText()) === 'Control de activos', 'Administración abre «Control de activos»')
    await pagina.locator('[data-registrar-activo]').click()
    const v = pagina.locator('[role="dialog"]')
    await v.locator('#ac-nuevo-tipo').selectOption('VEHICULO')
    await v.locator('#ac-nuevo-descripcion').fill('Camioneta pick up de prueba')
    await v.locator('#ac-nuevo-marca').fill('Toyota')
    await v.locator('#ac-nuevo-modelo').fill('Hilux 4x4')
    await v.locator('#ac-nuevo-anio').fill('2021')
    await v.locator('#ac-nuevo-placa').fill(PLACA.toLowerCase())
    await v.locator('#ac-nuevo-vin').fill(VIN)
    await v.locator('#ac-nuevo-valor').fill('98500')
    await v.locator('#ac-nuevo-cargo').fill('Logística')
    await v.screenshot({ path: `${CAPTURAS}/activos-registrar-1440.png` })
    const boton = v.getByRole('button', { name: 'Registrar activo' })
    await boton.evaluate((b) => { b.click(); b.click(); b.click() })
    await pagina.getByText('Activo registrado.').waitFor({ timeout: 20000 })
    const filas = await consulta(`select id, placa, marca, modelo, vin, estado from activos where vin = $1`, [VIN])
    comprobar(filas.length === 1, `tres toques, un solo activo (${filas.length})`)
    comprobar(filas[0]?.placa === PLACA && filas[0]?.marca === 'TOYOTA' && filas[0]?.modelo === 'HILUX 4X4', `la base lo guarda en mayúsculas: ${filas[0]?.placa} ${filas[0]?.marca} ${filas[0]?.modelo}`)
    activoId = filas[0]?.id
    await pagina.locator(`[data-activo="${activoId}"]`).waitFor({ timeout: 15000 }).catch(() => {})
    comprobar((await pagina.locator(`[data-activo="${activoId}"]`).count()) === 1, 'la lista lo trae')
    const fila = limpio(await pagina.locator(`[data-activo="${activoId}"]`).innerText())
    comprobar(fila.includes('Sin SOAT') && fila.includes('En uso'), `sin SOAT y en uso: «${fila}»`)

    // La misma placa otra vez: un solo envío, el rechazo y lo escrito en su sitio.
    await pagina.locator('[data-registrar-activo]').click()
    await v.locator('#ac-nuevo-descripcion').fill('Otra camioneta con la misma placa')
    await v.locator('#ac-nuevo-placa').fill(PLACA.replace('-', ''))
    const envios = await contarEnvios(pagina, async () => {
      await v.getByRole('button', { name: 'Registrar activo' }).evaluate((b) => { b.click(); b.click(); b.click() })
      await v.locator('[role="alert"]').first().waitFor({ timeout: 20000 })
    })
    const rechazo = limpio(await v.locator('[role="alert"]').first().innerText())
    comprobar(envios === 1, `tres toques con la placa repetida, un envío (${envios})`)
    comprobar(/placa/i.test(rechazo), `el rechazo dice por qué: «${rechazo}»`)
    comprobar((await v.locator('#ac-nuevo-descripcion').inputValue()) === 'Otra camioneta con la misma placa', 'y lo escrito sigue en su sitio')
    await v.getByRole('button', { name: 'Cancelar' }).click()

    // ---------------------------------------------------------------- 2. Carga el SOAT
    await pagina.goto(`${BASE}/activos/${activoId}`, { waitUntil: 'networkidle' })
    await pagina.locator('[data-nueva-poliza]').click()
    await v.locator('#po-tipo').selectOption('SOAT')
    await v.locator('#po-aseguradora').fill(ASEGURADORA)
    await v.locator('#po-numero').fill(`SOAT-${sello}`)
    await v.locator('#po-desde').fill(hace355)
    await v.locator('#po-hasta').fill(en10)
    await v.locator('#po-monto').fill('450')
    await v.locator('#po-archivo').setInputFiles({ name: 'soat-camioneta.pdf', mimeType: 'application/pdf', buffer: PDF })
    await v.getByRole('button', { name: 'Cargar póliza' }).click()
    await pagina.getByText('SOAT cargado').waitFor({ timeout: 20000 })
    const [poliza] = await consulta(`select id, documento_ruta from activo_polizas where activo_id = $1 and tipo = 'SOAT'`, [activoId])
    const enStorage = await consulta(`select 1 from storage.objects where bucket_id = 'activos' and name = $1`, [poliza?.documento_ruta ?? ''])
    comprobar(Boolean(poliza) && enStorage.length === 1, `el SOAT queda con su póliza escaneada en Storage (${poliza?.documento_ruta})`)
    await pagina.locator(`[data-poliza="${poliza?.id}"]`).waitFor({ timeout: 15000 })
    const filaPoliza = limpio(await pagina.locator(`[data-poliza="${poliza?.id}"]`).innerText())
    comprobar(filaPoliza.includes('Vence en 10 días') && filaPoliza.includes('Por pagar'), `la ficha dice cuándo vence y que falta pagarlo: «${filaPoliza}»`)
    const avisoTesoreria = await avisosDe(CUENTAS.tesoreria, inicio)
    comprobar(avisoTesoreria.some((a) => /SOAT/.test(a.titulo + a.cuerpo)), `Tesorería recibe el aviso para pagarlo (${avisoTesoreria.map((a) => a.titulo).join(' | ')})`)
    await pagina.screenshot({ path: `${CAPTURAS}/activos-ficha-administracion-1440.png`, fullPage: true })
    comprobar(errores.length === 0, `Administración, sin errores en la consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------------------------ 3. Gerencia ve el vencimiento
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia)
    await pagina.goto(`${BASE}/activos`, { waitUntil: 'networkidle' })
    const vence = limpio(await pagina.locator('[data-vencimientos]').innerText())
    comprobar(vence.includes(PLACA) && vence.includes('Vence en 10 días'), `Gerencia ve el SOAT por vencer: «${vence.slice(0, 160)}…»`)
    comprobar((await pagina.locator('[data-registrar-activo], [data-registrar-pago-activo]').count()) === 0, 'Gerencia consulta: sin «Registrar activo» ni «Registrar pago»')
    await pagina.screenshot({ path: `${CAPTURAS}/activos-lista-gerencia-1440.png`, fullPage: true })
    comprobar(errores.length === 0, `Gerencia, sin errores en la consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------------------------ 4. Tesorería paga
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.tesoreria)
    await pagina.goto(`${BASE}/activos`, { waitUntil: 'networkidle' })
    const [poliza] = await consulta(`select id from activo_polizas where activo_id = $1 and tipo = 'SOAT'`, [activoId])
    const fila = pagina.locator(`[data-poliza-por-pagar="${poliza.id}"]`)
    comprobar((await fila.count()) === 1, 'Tesorería lo ve en «SOAT y seguro por pagar»')
    comprobar((await pagina.locator('[data-registrar-activo]').count()) === 0, 'Tesorería no registra activos')
    await fila.locator('[data-registrar-pago-activo]').click()
    const v = pagina.locator('[role="dialog"]')
    const tituloPago = limpio(await v.locator('h2').first().innerText())
    comprobar(tituloPago.includes(PLACA), `la ventana dice qué activo se paga: «${tituloPago}»`)
    comprobar(await v.locator('input[name="monto"]').inputValue() === '450' && await v.locator('select[name="moneda"]').inputValue() === 'PEN',
      'el pago nace con la prima de la póliza y su moneda')
    comprobar(await v.locator('input[name="cancela"]').isChecked(), 'con el importe que cubre la prima, «queda pagada» viene marcado')
    await v.locator('input[name="monto"]').fill('100')
    comprobar(!(await v.locator('input[name="cancela"]').isChecked()), 'una cuota (100 de 450) no deja la póliza pagada sola')
    await v.locator('input[name="monto"]').fill('450')
    comprobar(await v.locator('input[name="cancela"]').isChecked(), 'y con 450 vuelve a marcarse')
    // Desde la 20270104300000 sale de una cuenta y la caja diaria se mueve sola.
    await v.locator('select[name="caja_id"]').selectOption(caja.id)
    // Sin comprobante no sale.
    await v.getByRole('button', { name: 'Registrar pago' }).click()
    await pagina.waitForTimeout(500)
    comprobar((await consulta(`select 1 from activo_pagos where activo_id = $1`, [activoId])).length === 0, 'sin comprobante no se registra')
    await v.locator('input[type="file"]').setInputFiles({ name: 'voucher-soat.pdf', mimeType: 'application/pdf', buffer: PDF })
    await v.screenshot({ path: `${CAPTURAS}/activos-pago-tesoreria-1440.png` })
    await v.getByRole('button', { name: 'Registrar pago' }).evaluate((b) => { b.click(); b.click() })
    await pagina.locator('[data-aviso-del-pago]', { hasText: 'Pago registrado con su comprobante.' }).waitFor({ timeout: 20000 })
    const avisoPago = limpio(await pagina.locator('[data-aviso-del-pago]').innerText())
    comprobar(avisoPago.includes(PLACA) && avisoPago.includes('SOAT'), `el verde queda en la tarjeta y dice de qué fue: «${avisoPago}»`)
    const pagos = await consulta(`select concepto, poliza_id, monto::numeric, comprobante_ruta from activo_pagos where activo_id = $1`, [activoId])
    comprobar(pagos.length === 1 && pagos[0].concepto === 'SOAT' && pagos[0].poliza_id === poliza.id && Number(pagos[0].monto) === 450, `dos toques, un pago del SOAT por 450 (${pagos.length})`)
    comprobar((await consulta(`select cancela from activo_pagos where activo_id = $1`, [activoId]))[0]?.cancela === true, 'el pago queda como el que paga la póliza')
    const egresos = await consulta(`select m.tipo, m.monto::float, m.caja_id, m.descripcion from movimientos_caja m join activo_pagos g on g.id = m.origen_id where g.activo_id = $1 and m.origen = 'PAGO_ACTIVO'`, [activoId])
    comprobar(egresos.length === 1 && egresos[0].tipo === 'EGRESO' && egresos[0].monto === 450 && egresos[0].caja_id === caja.id, `con un solo egreso de S/ 450 en ${caja.nombre} («${egresos[0]?.descripcion}»)`)
    await fila.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
    comprobar((await fila.count()) === 0, 'y sale de «Por pagar»')
    await pagina.goto(`${BASE}/activos/${activoId}`, { waitUntil: 'networkidle' })
    const filaPoliza = limpio(await pagina.locator(`[data-poliza="${poliza.id}"]`).innerText())
    comprobar(filaPoliza.includes('Pagado'), `la ficha dice «Pagado»: «${filaPoliza}»`)
    const deLaCaja = limpio((await pagina.locator('#pagos [data-caja-del-pago]').allInnerTexts()).join(' | '))
    comprobar(deLaCaja.includes(caja.nombre), `y de qué cuenta salió: «${deLaCaja}»`)
    comprobar((await pagina.locator('[data-corregir-activo], [data-nueva-poliza], [data-nueva-transferencia]').count()) === 0, 'Tesorería no corrige, no carga pólizas ni vende')
    comprobar(errores.length === 0, `Tesorería, sin errores en la consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------------------------ 5. Administración vende
  const [{ ahora: antesDeVender }] = await consulta('select now() as ahora')
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.administracion)
    await pagina.goto(`${BASE}/activos/${activoId}`, { waitUntil: 'networkidle' })
    await pagina.locator('[data-nueva-transferencia]').click()
    const v = pagina.locator('[role="dialog"]')
    await v.locator('#tr-tipo').selectOption('VENTA')
    await v.locator('#tr-adquirente').fill(COMPRADOR)
    await v.locator('#tr-monto').fill('72000')
    await v.locator('#tr-notaria').fill('Notaría de prueba')
    await v.getByRole('button', { name: 'Registrar venta' }).click()
    await pagina.getByText('Venta registrada').waitFor({ timeout: 20000 })
    const [activo] = await consulta(`select estado from activos where id = $1`, [activoId])
    comprobar(activo.estado === 'VENDIDO', `el activo pasa a «Vendido» (${activo.estado})`)
    await pagina.locator('[data-transferencia]').waitFor({ timeout: 15000 })
    await pagina.locator('[data-adjuntar-documento="notarial"]').click()
    await v.locator('#dn-titulo').fill('Acta de transferencia vehicular')
    await v.locator('#dn-archivo').setInputFiles({ name: 'acta-notarial.pdf', mimeType: 'application/pdf', buffer: PDF })
    await v.getByRole('button', { name: 'Adjuntar' }).click()
    await pagina.getByText('Documento adjunto.').waitFor({ timeout: 20000 })
    const docs = await consulta(`select tipo, transferencia_id from activo_documentos where activo_id = $1`, [activoId])
    comprobar(docs.length === 1 && docs[0].tipo === 'NOTARIAL' && docs[0].transferencia_id, 'el acta queda como documento notarial de la venta')
    for (const [puesto, correo] of [['Contabilidad', CUENTAS.contabilidad], ['Tesorería', CUENTAS.tesoreria], ['Gerencia', CUENTAS.gerencia]]) {
      const avisos = await avisosDe(correo, antesDeVender)
      comprobar(avisos.some((a) => /venta|vend/i.test(a.titulo + a.cuerpo)), `${puesto} recibe el aviso de la venta`)
    }
    const estado = limpio(await pagina.locator('h1').innerText())
    comprobar(estado.includes(PLACA), `el título nombra el activo por su placa: «${estado}»`)
    comprobar((await pagina.locator('[data-nueva-poliza], [data-nueva-transferencia]').count()) === 0, 'vendido, ya no se cargan pólizas ni se vuelve a vender')
    comprobar(errores.length === 0, `Administración, sin errores en la consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------------------------ 6. Contabilidad ve; Tesorería cobra
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.contabilidad)
    await pagina.goto(`${BASE}/activos/${activoId}`, { waitUntil: 'networkidle' })
    const venta = limpio(await pagina.locator('[data-transferencia]').innerText())
    comprobar(venta.includes(COMPRADOR) && venta.includes('Acta de transferencia vehicular'), 'Contabilidad ve la venta y el acta notarial')
    comprobar((await pagina.locator('[data-transferencia] [data-archivo-activo]').count()) === 1, 'con el enlace al acta')
    comprobar((await pagina.locator('button').filter({ hasText: /Registrar|Anular|Adjuntar|Corregir/ }).count()) === 0, 'Contabilidad consulta: sin botones de registrar, anular ni adjuntar')
    await pagina.screenshot({ path: `${CAPTURAS}/activos-ficha-contabilidad-1440.png`, fullPage: true })
    comprobar(errores.length === 0, `Contabilidad, sin errores en la consola (${errores.join(' | ')})`)
    await contexto.close()
  }
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.tesoreria)
    await pagina.goto(`${BASE}/activos/${activoId}`, { waitUntil: 'networkidle' })
    await pagina.locator('[data-transferencia] [data-registrar-pago-activo]').click()
    const v = pagina.locator('[role="dialog"]')
    const destino = await v.locator('select[name="destino"]').inputValue()
    comprobar(destino.endsWith(':COBRO_DE_VENTA'), `en la venta, lo primero es el cobro (${destino})`)
    await v.locator('input[name="monto"]').fill('72000')
    await v.locator('input[type="file"]').setInputFiles({ name: 'deposito-venta.pdf', mimeType: 'application/pdf', buffer: PDF })
    comprobar(limpio(await v.locator('h2').first().innerText()).startsWith('Cobro:'), 'la ventana dice que es un cobro')
    await v.locator('select[name="caja_id"]').selectOption(caja.id)
    await v.getByRole('button', { name: 'Registrar cobro' }).click()
    await pagina.locator('[data-aviso-caja]', { hasText: 'Cobro registrado con su comprobante.' }).waitFor({ state: 'attached', timeout: 20000 })
    const cobros = await consulta(`select 1 from activo_pagos where activo_id = $1 and concepto = 'COBRO_DE_VENTA'`, [activoId])
    comprobar(cobros.length === 1, 'el cobro de la venta queda con su comprobante')
    const ingresos = await consulta(`select m.tipo, m.monto::float, m.caja_id from movimientos_caja m join activo_pagos g on g.id = m.origen_id where g.activo_id = $1 and m.origen = 'COBRO_VENTA_ACTIVO'`, [activoId])
    comprobar(ingresos.length === 1 && ingresos[0].tipo === 'INGRESO' && ingresos[0].monto === 72000 && ingresos[0].caja_id === caja.id, `y entra a ${caja.nombre} una sola vez`)

    // ---------------------------------------------------------------- 7. El reporte del mes
    await pagina.goto(`${BASE}/activos`, { waitUntil: 'networkidle' })
    await pagina.locator('[data-reporte-por-periodo] summary').click()
    for (const [boton, tipo] of [['[data-bajar-excel]', 'spreadsheetml'], ['[data-bajar-pdf]', 'application/pdf']]) {
      const [respuesta] = await Promise.all([
        pagina.waitForResponse((r) => r.url().includes('/activos/reporte'), { timeout: 30000 }),
        pagina.locator(boton).click(),
      ])
      comprobar(respuesta.ok() && (respuesta.headers()['content-type'] ?? '').includes(tipo), `el reporte del mes sale en ${tipo} (${respuesta.status()})`)
    }
    comprobar(errores.length === 0, `Tesorería, sin errores en la consola (${errores.join(' | ')})`)
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar(CUENTAS.almacen)
    await pagina.goto(`${BASE}/activos`, { waitUntil: 'networkidle' })
    comprobar(pagina.url().includes('/sin-permiso'), `Almacén no entra a /activos (${new URL(pagina.url()).pathname})`)
    const reporte = await pagina.request.get(`${BASE}/activos/reporte?formato=excel&periodo=mes&fecha=${hoy}`, { maxRedirects: 0 })
    comprobar(!reporte.ok() || !(reporte.headers()['content-type'] ?? '').includes('spreadsheetml'), `ni baja el reporte (${reporte.status()})`)
    await contexto.close()
  }

  // ------------------------------------------------------------------ 8. En el teléfono
  for (const [puesto, correo] of [['administracion', CUENTAS.administracion], ['tesoreria', CUENTAS.tesoreria]]) {
    const { pagina, contexto, errores } = await entrar(correo, { width: 390, height: 844 })
    for (const [nombre, ruta] of [['lista', '/activos?estado=todos'], ['ficha', `/activos/${activoId}`]]) {
      await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
      const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      const tarjetas = await pagina.locator('.tabla-con-corte').evaluateAll((cajas) => cajas.map((c) => c.scrollWidth - c.clientWidth))
      comprobar(sobra <= 0 && tarjetas.every((t) => t <= 1), `${puesto}, ${nombre} a 390 px: nada se sale de costado (página ${sobra}, tablas ${tarjetas.join(',')})`)
      await pagina.screenshot({ path: `${CAPTURAS}/activos-${nombre}-${puesto}-390.png`, fullPage: true })
    }
    comprobar(errores.length === 0, `${puesto} en el teléfono, sin errores en la consola (${errores.join(' | ')})`)
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar(CUENTAS.administracion)
    await pagina.goto(`${BASE}/activos?estado=todos`, { waitUntil: 'networkidle' })
    await pagina.screenshot({ path: `${CAPTURAS}/activos-lista-administracion-1440.png`, fullPage: true })
    await contexto.close()
  }
} catch (e) {
  fallas.push(`se cortó: ${e.message}`)
  console.error(e)
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length === 0 ? '\nTodo en orden.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
