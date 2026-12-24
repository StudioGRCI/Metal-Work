/**
 * El tributo que se compensa con retenciones (migración 20270116100000), con clic
 * real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Contabilidad emite el IGV ya compensado, con su declaración y su
 *      comprobante: tres toques emiten una, queda cerrada y sin pago ni egreso.
 *      Con EsSalud no se ofrece.
 *   2. Si la base la rechaza (otra pestaña emitió la del mismo mes), se dice y no
 *      queda ninguno de los dos archivos suelto. El número de comprobante que ya
 *      está en otra orden se avisa sin impedirlo.
 *   3. Gerencia recibe el aviso, que abre la orden en «Compensadas», sin botones;
 *      no sale en «Por decidir». Tesorería la ve y no la puede pagar.
 *   4. La que Gerencia rechaza vuelve ya compensada con «Volver a emitir».
 *   5. Contabilidad anula la que quedó mal: conserva su comprobante y a Gerencia
 *      le llega.
 *
 * Capturas a 390 y 1440 en CAPTURAS. Deja en la base las órdenes que emite; se
 * puede volver a correr (usa el último mes sin órdenes).
 * Variables: BANCO_CLAVE, BASE, CAPTURAS, BANCO_BASE, BANCO_CHROMIUM.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const archivo = (nombre) => {
  const ruta = join(CAPTURAS, nombre)
  // Con su hoja: el visor de archivos dibuja el PDF, y uno sin páginas se abre diciendo que no se pudo.
  writeFileSync(
    ruta,
    ['%PDF-1.4', '1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj', '2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj',
      '3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>endobj', 'trailer<< /Size 4 /Root 1 0 R >>', '%%EOF', ''].join('\n'),
  )
  return ruta
}
const DECLARACION = archivo('declaracion-de-prueba.pdf')
const COMPROBANTE = archivo('comprobante-de-compensacion-de-prueba.pdf')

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
async function hasta(leer, cumple, ms = 15000) {
  const fin = Date.now() + ms
  let v = await leer()
  while (!cumple(v) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 250))
    v = await leer()
  }
  return v
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(puesto, viewport = { width: 1440, height: 900 }) {
  const telefono = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, isMobile: telefono, hasTouch: telefono, timezoneId: 'America/Lima', locale: 'es-PE' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  return { pagina, contexto, errores }
}
const TELEFONO = { width: 390, height: 844 }
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
async function captura(pagina, nombre, fullPage = true) {
  // El botón de Next en desarrollo no es de la pantalla.
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none }' }).catch(() => {})
  await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage })
}
const cerrada = (v) => v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
async function noSeSale(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de costado (${sobra})`)
}

const antes = new Set((await consulta('select id from ordenes_tributo')).map((o) => o.id))
const nuevas = async () => (await consulta('select *, compensada_el::text as el from ordenes_tributo order by creado_en, numero')).filter((o) => !antes.has(o.id))
const [{ hoy }] = await consulta(`select to_char((now() at time zone 'America/Lima')::date, 'YYYY-MM-DD') hoy`)
const mas = (dias) => {
  const d = new Date(`${hoy}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}
const [{ mes: MES }] = await consulta(
  `select to_char(m, 'YYYY-MM') mes
     from generate_series(date_trunc('month', $1::date) - interval '36 months', date_trunc('month', $1::date) - interval '1 month', interval '1 month') m
    where not exists (select 1 from ordenes_tributo o where o.periodo = m::date and o.tributo in ('IGV', 'RENTA_MENSUAL', 'RENTA_CUARTA'))
    order by m desc limit 1`,
  [hoy],
)
const archivosDe = async (id) => (await consulta(`select count(*)::int n from storage.objects where bucket_id = 'tributos' and name like $1::text || '/%'`, [id]))[0].n
const movimientos = async () => (await consulta(`select count(*)::int n from movimientos_caja where origen = 'PAGO_TRIBUTO'`))[0].n
const movimientosAntes = await movimientos()
const avisosDe = async (puesto, orden) =>
  (await consulta(`select n.titulo, n.cuerpo, n.ruta from notificaciones n join usuarios u on u.id = n.usuario_id where u.correo = $1 and n.origen_id = $2 order by n.creado_en`, [
    `${puesto}.local@metalwork.test`,
    orden,
  ]))

async function llenar(v, { tributo, monto, vence = mas(20), nota }) {
  if (tributo) await v.locator('select[name="tributo"]').selectOption(tributo)
  await v.locator('input[name="mes"]').fill(MES)
  await v.locator('input[name="monto"]').fill(monto)
  await v.locator('input[name="vence"]').fill(vence)
  if (nota) await v.locator('input[name="nota"]').fill(nota)
  await v.locator('input[name="archivo"]').setInputFiles(DECLARACION)
}
async function compensar(v, numero) {
  await v.locator('input[name="forma"][value="retenciones"]').check()
  await v.locator('input[name="compensada_el"]').fill(hoy)
  await v.locator('input[name="compensacion_numero"]').fill(numero)
  await v.locator('input[name="comprobante"]').setInputFiles(COMPROBANTE)
}

// 1. Contabilidad la emite y queda cerrada.
let igv
{
  const { pagina, contexto, errores } = await entrar('contabilidad')
  await pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  const v = pagina.locator(VENTANA)
  const boton = v.locator('button[type="submit"]')
  await pagina.locator('[data-emitir-orden=""]').click()
  await v.waitFor()
  comprobar((await v.locator('[data-como-se-paga]').count()) === 0, 'sin tributo elegido no pregunta cómo se paga')
  await v.locator('select[name="tributo"]').selectOption('ESSALUD')
  comprobar((await v.locator('[data-como-se-paga]').count()) === 0, 'EsSalud no ofrece las retenciones')
  await llenar(v, { tributo: 'IGV', monto: '9320.40' })
  comprobar(await v.locator('input[name="forma"][value="tesoreria"]').isChecked(), 'con el IGV pregunta cómo se paga, y de entrada lo paga Tesorería')
  comprobar(limpio(await boton.innerText()) === 'Emitir orden de pago', 'el botón emite la orden de siempre')
  await captura(pagina, 'contabilidad-como-se-paga-1440', false)
  await v.locator('input[name="forma"][value="retenciones"]').check()
  comprobar(limpio(await boton.innerText()) === 'Emitir y cerrar la orden', 'con las retenciones, el botón dice que la cierra')
  await boton.click()
  comprobar((await v.count()) === 1 && (await nuevas()).length === 0, 'sin el día, el número ni el comprobante no sale')
  comprobar(limpio(await v.locator('label[for$="-monto"]').innerText()).startsWith('Monto compensado') && (await v.getByText('lo que cubrieron las retenciones').isVisible()), 'el monto pasa a ser lo compensado, y lo dice a la vista')
  await compensar(v, '750123456')
  // Elegido y vuelto atrás, no viaja como compensada ni pierde lo escrito.
  const pide = v.locator('[data-compensacion]')
  await v.locator('select[name="tributo"]').selectOption('ESSALUD')
  comprobar(!(await pide.isVisible()) && (await pide.evaluate((f) => f.disabled)) && limpio(await boton.innerText()) === 'Emitir orden de pago', 'cambiada a EsSalud deja de pedirlo')
  await v.locator('select[name="tributo"]').selectOption('IGV')
  await v.locator('input[name="forma"][value="tesoreria"]').check()
  comprobar(!(await pide.isVisible()), 'con «Lo paga Tesorería» tampoco')
  await v.locator('input[name="forma"][value="retenciones"]').check()
  comprobar((await v.locator('input[name="compensacion_numero"]').inputValue()) === '750123456' && (await pide.innerText()).includes('comprobante-de-compensacion-de-prueba.pdf'), 'de vuelta, lo escrito y el archivo siguen')
  // El mes que todavía no termina no se puede compensar, y se dice en el campo.
  await v.locator('input[name="mes"]').fill(hoy.slice(0, 7))
  comprobar((await pide.getByText(/todavía no termina: se compensa desde el 01\/.* Revisa el mes que se declara\./).count()) === 1, 'con el mes que no termina, dice desde cuándo y qué revisar')
  const suCarpeta = await v.locator('input[name="id"]').inputValue()
  await boton.click()
  await pagina.waitForTimeout(1500)
  comprobar((await v.count()) === 1 && (await archivosDe(suCarpeta)) === 0 && (await v.locator('input[name="compensada_el"]').evaluate((e) => e === document.activeElement)), 'y no sale: se queda en ese campo sin subir ningún archivo')
  await v.locator('input[name="mes"]').fill(MES)
  await captura(pagina, 'contabilidad-compensar-1440', false)
  await v.locator('[data-compensacion]').scrollIntoViewIfNeeded()
  await captura(pagina, 'contabilidad-compensar-abajo-1440', false)
  await boton.click()
  await boton.click({ timeout: 400 }).catch(() => {})
  await boton.click({ timeout: 400 }).catch(() => {})
  await cerrada(v)
  const lista = await hasta(nuevas, (f) => f.length >= 1)
  igv = lista[0]
  comprobar(lista.length === 1 && /^OPT-\d{4}-\d{4}$/.test(igv?.numero ?? ''), `tres toques emiten una sola, con su número (${igv?.numero})`)
  comprobar(igv?.estado === 'COMPENSADA' && igv?.decidida_en === null && igv?.el === hoy && igv?.compensacion_numero === '750123456', 'queda cerrada en la base, con el día y el número')
  comprobar((await archivosDe(igv.id)) === 2 && igv.declaracion_ruta !== igv.compensacion_ruta, 'con sus dos archivos en Storage')
  const [p] = await consulta('select count(*)::int n from ordenes_tributo_pagos where orden_id = $1', [igv.id])
  comprobar(p.n === 0 && (await movimientos()) === movimientosAntes, 'sin pago ni egreso en la caja')
  const dice = pagina.locator('[data-aviso-tributos]').filter({ hasText: 'compensada con retenciones' })
  await dice.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar(limpio(await pagina.locator('[data-aviso-tributos]').innerText()).includes(`${igv.numero} · Orden cerrada: quedó compensada con retenciones y Gerencia recibió el aviso.`), 'y el encabezado lo dice')
  await pagina.getByRole('link', { name: 'Ver la orden' }).click()
  await pagina.waitForURL((u) => u.searchParams.get('ver') === 'compensadas', { timeout: 15000 }).catch(() => {})
  const fila = pagina.locator(`[data-orden-tributo="${igv.numero}"]`)
  await fila.waitFor({ timeout: 15000 }).catch(() => {})
  const texto = limpio(await fila.innerText())
  comprobar(texto.includes('Compensada con retenciones') && texto.includes('750123456') && !/Vence/.test(texto), '«Ver la orden» abre «Compensadas»: dice que se compensó, su número y no que venza')
  // Desde el visor de archivos (#427) se abre en la misma pantalla, no en otra pestaña.
  await fila.getByText('Comprobante', { exact: true }).click()
  const visor = pagina.locator('[data-visor-de-archivos]')
  const hoja = visor.locator('[data-hoja][data-estado="lista"]').first()
  comprobar(await hoja.waitFor({ timeout: 30000 }).then(() => true, () => false), 'su comprobante se abre en la misma pantalla, con su hoja a la vista')
  comprobar(contexto.pages().length === 1, 'y no abre otra pestaña')
  await pagina.keyboard.press('Escape')
  await visor.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  await noSeSale(pagina, 'Contabilidad a 1440')
  await captura(pagina, 'contabilidad-compensadas-1440')

  // 2. Otra pestaña emitió la del mismo mes: la base la rechaza y los archivos no quedan sueltos.
  await pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-emitir-orden=""]').click()
  await v.waitFor()
  await llenar(v, { tributo: 'RENTA_CUARTA', monto: '410' })
  await compensar(v, '750123456')
  const repetido = v.locator('[data-comprobante-repetido]')
  comprobar(limpio(await repetido.innerText()).includes(`Ese número ya está en la orden ${igv.numero}, IGV de`), 'el número que ya está en otra orden lo dice, sin impedirlo')
  await v.locator('input[name="compensacion_numero"]').fill('750123457')
  comprobar(limpio(await repetido.innerText()) === '', 'y se calla con otro')
  const suId = await v.locator('input[name="id"]').inputValue()
  const otra = await contexto.newPage()
  await otra.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  const w = otra.locator(VENTANA)
  await otra.locator('[data-emitir-orden=""]').click()
  await w.waitFor()
  await llenar(w, { tributo: 'RENTA_CUARTA', monto: '410' })
  await w.locator('button[type="submit"]').click()
  await cerrada(w)
  const cuarta = (await hasta(nuevas, (f) => f.length >= 2)).find((o) => o.tributo === 'RENTA_CUARTA')
  await otra.close()
  comprobar(cuarta?.estado === 'POR_APROBAR', 'la que se paga sigue saliendo por aprobar')
  await boton.click()
  const rechazo = v.locator('[role="alert"]').filter({ hasText: 'ya tiene la orden' })
  await rechazo.waitFor({ timeout: 15000 }).catch(() => {})
  comprobar((await rechazo.count()) === 1, 'la del mismo mes, emitida en otra pestaña, se rechaza y dice por qué')
  comprobar((await v.locator('input[name="compensacion_numero"]').inputValue()) === '750123457', 'sin perder lo escrito')
  comprobar((await hasta(() => archivosDe(suId), (n) => n === 0)) === 0, 'y ninguno de los dos archivos queda suelto')
  comprobar(limpio(await rechazo.innerText()).includes('anúlala primero'), 'y manda a anular la que sigue por pagar')
  await pagina.keyboard.press('Escape')
  await cerrada(v)

  // Abierta otra vez, la ventana ya lo sabe antes de enviar; por Tesorería, la compensada se nombra como tal.
  await pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  await pagina.locator('[data-emitir-orden=""]').click()
  await v.waitFor()
  await v.locator('select[name="tributo"]').selectOption('RENTA_CUARTA')
  await v.locator('input[name="mes"]').fill(MES)
  const yaHay = v.locator('[data-ya-hay-orden]')
  comprobar(limpio(await yaHay.innerText()).startsWith(`Ya está la orden ${cuarta.numero} por S/ 410.00. Si esta es por otra parte`), 'por Tesorería, la del mismo mes se dice como siempre')
  await v.locator('input[name="forma"][value="retenciones"]').check()
  comprobar(limpio(await yaHay.innerText()).includes(`${cuarta.numero} por S/ 410.00, que sigue por pagar. Si es la misma que compensaste, anúlala primero para que Tesorería no la pague.`), 'compensada, manda a anular primero la que sigue por pagar')
  await yaHay.scrollIntoViewIfNeeded()
  await captura(pagina, 'contabilidad-ya-hay-orden-1440', false)
  await v.locator('select[name="tributo"]').selectOption('IGV')
  comprobar(limpio(await yaHay.innerText()).includes(`${igv.numero} por S/ 9,320.40, compensada con retenciones.`), 'y la que ya se compensó lo dice')
  await pagina.keyboard.press('Escape')
  await cerrada(v)

  // Para el paso 4: una renta que Gerencia va a rechazar.
  await pagina.locator('[data-emitir-orden=""]').click()
  await v.waitFor()
  await llenar(v, { tributo: 'RENTA_MENSUAL', monto: '2150' })
  // Con lo de la compensación ya lleno, volver a «Lo paga Tesorería» la manda a Gerencia y no lleva nada de eso.
  await compensar(v, '750123459')
  await v.locator('input[name="forma"][value="tesoreria"]').check()
  await boton.click()
  await cerrada(v)
  const vuelta = (await hasta(nuevas, (f) => f.length >= 3)).find((o) => o.tributo === 'RENTA_MENSUAL')
  comprobar(vuelta?.estado === 'POR_APROBAR' && vuelta?.compensacion_numero === null && vuelta?.compensacion_ruta === null && (await archivosDe(vuelta.id)) === 1, 'de vuelta a «Lo paga Tesorería», sale por aprobar y sin comprobante')
  comprobar(errores.length === 0, `sin errores de consola en Contabilidad (${errores.join(' | ')})`)
  await contexto.close()
}
const renta = (await nuevas()).find((o) => o.tributo === 'RENTA_MENSUAL')

// 3. Gerencia se entera; Tesorería no la paga.
{
  const avisos = await avisosDe('gerencia', igv.id)
  comprobar(avisos.length === 1 && avisos[0].titulo === `Tributo compensado: ${igv.numero}`, 'a Gerencia le llega un aviso, que no pide aprobar')
  comprobar((await avisosDe('tesoreria', igv.id)).length === 0, 'a Tesorería, ninguno')
  const { pagina, contexto, errores } = await entrar('gerencia')
  await pagina.goto(`${BASE}/por-decidir`, { waitUntil: 'networkidle' })
  const pendientes = limpio(await pagina.locator('main').innerText())
  comprobar(pendientes.includes(renta.numero) && !pendientes.includes(igv.numero), '«Por decidir» trae la renta y no la compensada')
  await pagina.goto(`${BASE}${avisos[0]?.ruta}`, { waitUntil: 'networkidle' })
  await pagina.waitForURL((u) => u.searchParams.get('ver') === 'compensadas', { timeout: 15000 }).catch(() => {})
  const fila = pagina.locator(`[data-orden-tributo="${igv.numero}"]`)
  comprobar((await fila.count()) === 1 && (await fila.locator('button').count()) === 0, 'el aviso abre la orden en «Compensadas», sin botones')
  await captura(pagina, 'gerencia-compensadas-1440')
  // Rechaza la renta: esa también se compensó.
  await pagina.goto(`${BASE}/tributos?ver=por-aprobar`, { waitUntil: 'networkidle' })
  const v = pagina.locator(VENTANA)
  await pagina.locator(`[data-rechazar-orden="${renta.numero}"]`).click()
  await v.waitFor()
  await v.locator('textarea[name="motivo"]').fill('Esa se compensa con las retenciones del mes')
  await v.locator('button[type="submit"]').click()
  await cerrada(v)
  await hasta(() => consulta('select estado from ordenes_tributo where id = $1', [renta.id]), (f) => f[0].estado === 'RECHAZADA')
  comprobar(errores.length === 0, `sin errores de consola en Gerencia (${errores.join(' | ')})`)
  await contexto.close()
  const tel = await entrar('gerencia', TELEFONO)
  await tel.pagina.goto(`${BASE}/tributos?ver=compensadas`, { waitUntil: 'networkidle' })
  await noSeSale(tel.pagina, 'Gerencia a 390')
  await captura(tel.pagina, 'gerencia-compensadas-390')
  await tel.contexto.close()

  const tes = await entrar('tesoreria')
  await tes.pagina.goto(`${BASE}/tributos`, { waitUntil: 'networkidle' })
  comprobar((await tes.pagina.locator(`[data-orden-tributo="${igv.numero}"]`).count()) === 0, 'Tesorería no la tiene entre lo que paga')
  await tes.pagina.goto(`${BASE}/tributos?ver=compensadas`, { waitUntil: 'networkidle' })
  comprobar((await tes.pagina.locator(`[data-orden-tributo="${igv.numero}"]`).count()) === 1 && (await tes.pagina.locator(`[data-orden-tributo="${igv.numero}"] button`).count()) === 0, 'la ve en «Compensadas», sin botones')
  await captura(tes.pagina, 'tesoreria-compensadas-1440')
  comprobar(tes.errores.length === 0, `sin errores de consola en Tesorería (${tes.errores.join(' | ')})`)
  await tes.contexto.close()
}

// 4 y 5. La rechazada vuelve compensada; la que quedó mal se anula. En el teléfono.
{
  const { pagina, contexto, errores } = await entrar('contabilidad', TELEFONO)
  await pagina.goto(`${BASE}/tributos?ver=rechazadas`, { waitUntil: 'networkidle' })
  const v = pagina.locator(VENTANA)
  await pagina.locator(`[data-emitir-orden="${renta.numero}"]`).click()
  await v.waitFor()
  await v.locator('input[name="archivo"]').setInputFiles(DECLARACION)
  await v.locator('[data-como-se-paga]').scrollIntoViewIfNeeded()
  await captura(pagina, 'contabilidad-como-se-paga-390', false)
  await compensar(v, '750123458')
  await v.locator('[data-compensacion]').scrollIntoViewIfNeeded()
  await captura(pagina, 'contabilidad-compensar-390', false)
  await v.locator('button[type="submit"]').click()
  await cerrada(v)
  const nueva = (await hasta(nuevas, (f) => f.some((o) => o.corrige_a === renta.id))).find((o) => o.corrige_a === renta.id)
  comprobar(nueva?.estado === 'COMPENSADA' && Number(nueva?.monto) === 2150, `la rechazada vuelve ya compensada (${nueva?.numero})`)
  comprobar((await avisosDe('gerencia', nueva?.id)).some((a) => a.cuerpo.includes(`Reemplaza a la ${renta.numero}`)), 'y a Gerencia se le dice a cuál reemplaza')

  await pagina.goto(`${BASE}/tributos?ver=compensadas`, { waitUntil: 'networkidle' })
  await noSeSale(pagina, 'Contabilidad a 390')
  await captura(pagina, 'contabilidad-compensadas-390')
  await pagina.locator(`[data-anular-orden="${igv.numero}"]`).click()
  await v.waitFor()
  comprobar(limpio(await v.innerText()).includes('deja de contar como compensada'), 'anularla dice qué pasa')
  await v.locator('textarea[name="motivo"]').fill('El comprobante era de otro mes')
  await v.locator('button[type="submit"]').click()
  await cerrada(v)
  const [x] = await hasta(() => consulta('select anulada_en, estado, compensacion_numero from ordenes_tributo where id = $1', [igv.id]), (f) => f[0].anulada_en)
  comprobar(Boolean(x.anulada_en) && x.compensacion_numero === '750123456', 'anulada en la base, con lo que decía')
  await pagina.goto(`${BASE}/tributos?ver=anuladas`, { waitUntil: 'networkidle' })
  const fila = limpio(await pagina.locator(`[data-orden-tributo="${igv.numero}"]`).innerText())
  comprobar(fila.includes('El comprobante era de otro mes') && fila.includes('750123456'), 'y queda en «Anuladas» con su motivo y su comprobante')
  comprobar((await avisosDe('gerencia', igv.id)).some((a) => a.titulo === `Orden de tributos anulada: ${igv.numero}`), 'a Gerencia le llega que se anuló')
  comprobar(errores.length === 0, `sin errores de consola en el teléfono (${errores.join(' | ')})`)
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo en orden.')
process.exit(fallas.length ? 1 : 0)
