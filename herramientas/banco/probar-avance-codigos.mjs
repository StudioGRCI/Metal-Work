/**
 * Clic real sobre el porcentaje de avance de cada código interno en Gerencia
 * (migración 20261016300000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Gerencia ve en la lista el porcentaje de cada código y de dónde sale:
 *      por los planos y el resto por las etapas, por las etapas, por el reporte
 *      diario si no hay etapas, 0 % si no hay ni lo uno ni lo otro; PLANTA sin
 *      porcentaje.
 *   2. En el detalle, el mismo porcentaje arriba; en «Avance», cómo sale plano
 *      por plano y etapa por etapa, y cada trabajo con su área («Soldadura» de
 *      dos áreas son dos).
 *   3. Todas las pestañas del código abren sin error y dan las mismas cifras
 *      que el circuito: costo, horas, servicios, subcontratos, factura y cobro.
 *   4. Las otras cuentas no entran a Códigos internos.
 *
 * La primera vez siembra lo suyo con `sembrar-avance-codigos.sql`, que está al
 * lado (el circuito completo de un código y los otros tres casos, cada paso con
 * su puesto; ahí está la cuenta de cada cifra), y la segunda usa lo que ya hay.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * CAPTURAS y CORREOS (JSON puesto → correo) si no son las `*.local@metalwork.test`.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { aplicarSiembra } from './aplicar-siembra.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
// Los puestos con cuenta en el banco, menos Administración, que los abre desde la migración 20261017400000.
const CORREOS = {
  GERENTE: 'gerencia.local@metalwork.test',
  GERENTE_COMERCIAL: 'gerencia.comercial.local@metalwork.test',
  GERENTE_PRODUCCION: 'gerencia.produccion.local@metalwork.test',
  DISENO: 'diseno.local@metalwork.test',
  DISENO_COLABORADOR: 'colaborador.local@metalwork.test',
  ALMACENERO: 'almacen.local@metalwork.test',
  COMPRADOR: 'logistica.local@metalwork.test',
  CONDUCTOR: 'conductor.local@metalwork.test',
  REQUERIMIENTOS: 'requerimientos.local@metalwork.test',
  SUPERVISOR: 'sup.mtz.local@metalwork.test',
  SUPERVISOR_PRODUCCION: 'sup.prd.local@metalwork.test',
  SUPERVISOR_ACABADOS: 'sup.acb.local@metalwork.test',
  CALIDAD: 'calidad.local@metalwork.test',
  SSOMA: 'ssoma.local@metalwork.test',
  MANTENIMIENTO: 'mantenimiento.local@metalwork.test',
  TRAMITADOR: 'tramitador.local@metalwork.test',
  VENDEDOR: 'ventas.local@metalwork.test',
  TESORERIA: 'tesoreria.local@metalwork.test',
  CONTABILIDAD: 'contabilidad.local@metalwork.test',
  RECURSOS_HUMANOS: 'rrhh.local@metalwork.test',
  PORTERO: 'porteria.local@metalwork.test',
  ...JSON.parse(process.env.CORREOS ?? '{}'),
}
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const ENSAYO = 'ENSAYO_GERENCIA_26/99'

// Lo que necesita, una vez por base.
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const { rowCount: sembrado } = await base.query('select 1 from public.codigo_etapas where codigo_interno = $1 limit 1', [ENSAYO])
if (!sembrado) aplicarSiembra('sembrar-avance-codigos.sql')
// Desde la migración 20261017300000 la luz, el agua y lo demás del mes se reparte por las horas que
// cada código trabajó: lo que le toca al ensayo depende de lo que ya hubiera cargado en la base.
const { rows: [{ parte: gastosDelMes }] } = await base.query(
  `select coalesce(sum(round(g.monto * h.horas / h.total, 2)), 0)::float8 as parte
     from public.gastos_generales_mes g join lateral public.horas_por_codigo_del_mes(g.periodo) h on h.codigo = $1
    where g.reparto = 'HORAS' and g.moneda = 'PEN' and g.anulado_en is null`, [ENSAYO])
await base.end()

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

/** La red quieta, a lo sumo diez segundos: con Next 16 una precarga abandonada la deja «abierta» para siempre. */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, url) {
  const respuesta = await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina)
  return respuesta
}

async function entrar(correo, ancho = 1280) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 } })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

const texto = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const detalle = (codigo, vista) => `${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo, ...(vista ? { vista } : {}) })}`
const fila = (pagina, codigo) => pagina.locator(`[data-codigo="${codigo}"]`)

// ============================================ 1. La lista de Gerencia
{
  const { pagina, contexto, errores } = await entrar(CORREOS.GERENTE)
  await ir(pagina, `${BASE}/codigos-internos`)
  const casos = [
    // Desde que Diseño le pone a cada plano su % de la unidad (migración 20261106100000), lo repartido
    // en planos va plano por plano y el resto por las etapas, que desde la 20261201300000 reparte
    // Recursos Humanos: 40 del plano + 60 % × (100 + 30 + 0) / 3 = 66.
    [ENSAYO, '66', 'Por los planos de Diseño, cada uno con su % de la unidad, y el resto por sus 3 etapas'],
    ['BANCO_REPORTES_26/01', '60', 'Por el reporte diario, sin etapas: 1 de 2 trabajos terminados'],
    ['BANCO_DISENO_26/03', '50', 'Por sus 2 etapas: 1 terminada'],
    ['BANCO_NADA_26/02', '0', 'Sin etapas ni reporte diario'],
  ]
  for (const [codigo, pct, origen] of casos) {
    const f = fila(pagina, codigo)
    comprobar((await f.count()) === 1, `${codigo} está en la lista`)
    comprobar((await f.locator('[data-avance]').getAttribute('data-avance')) === pct, `${codigo} va al ${pct} %`)
    comprobar((await f.getByRole('progressbar').getAttribute('aria-valuenow')) === pct, `${codigo}: la barra dice ${pct} %`)
    comprobar((await texto(f)).includes(origen), `${codigo}: «${origen}»`)
  }
  const planta = fila(pagina, 'PLANTA')
  comprobar((await planta.count()) === 1 && (await planta.getByRole('progressbar').count()) === 0, 'PLANTA sale sin barra de avance')
  comprobar((await texto(planta)).includes('PLANTA no es una unidad: no lleva avance'), 'PLANTA dice por qué')
  // 100 de mano de obra + 65 de materiales + 1,200 de la OS aprobada + 1,500 de los recibos, y su parte de los gastos del mes.
  const costo = Number(((await texto(fila(pagina, ENSAYO))).match(/Costo hasta hoy S\/ ([\d,]+\.\d{2})/)?.[1] ?? '').replaceAll(',', ''))
  comprobar(Math.abs(costo - 2865 - gastosDelMes) < 0.03,
    `el costo del código del circuito es S/ 2,865.00 más su parte de los gastos del mes, S/ ${gastosDelMes.toFixed(2)} (dice S/ ${costo.toFixed(2)})`)
  await pagina.screenshot({ path: `${CAPTURAS}/avance-lista.png`, fullPage: true })

  // ============================================ 2. El detalle y cómo sale el porcentaje
  await fila(pagina, ENSAYO).click()
  await pagina.waitForURL((u) => u.pathname === '/codigos-internos/detalle', { timeout: 30000 })
  await quieta(pagina)
  comprobar((await pagina.locator('[data-avance]').first().getAttribute('data-avance')) === '66', 'el detalle dice 66 % arriba, lo mismo que la lista')
  const comoSale = pagina.locator('[data-como-sale]')
  comprobar((await texto(comoSale)).includes('Cómo sale el 66 %'), '«Cómo sale el 66 %»')
  comprobar((await texto(comoSale)).includes('40.0 % por los planos + 26.0 % por las etapas (el 60 % que no está en planos)'),
    'con sus dos partes: 40 de los planos y 26 de las etapas')
  const plano = await texto(comoSale.locator('[data-plano="001"]'))
  comprobar((await comoSale.locator('[data-plano]').count()) === 1 && plano.includes('su etapa ya terminó') && /40 %.*100 %.*40\.0 %/.test(plano),
    `el plano 001 aporta sus 40: vale 40 % de la unidad y su etapa terminó («${plano}»)`)
  const vale = await comoSale.locator('[data-etapa]').evaluateAll((ls) => ls.map((l) => `${l.dataset.etapa}=${l.dataset.vale}`))
  comprobar(
    vale.join(' | ') === 'Habilitado=100 | Ensamblaje=30 | Arenado y pintura=0',
    `cada etapa con lo que vale: ${vale.join(' | ')}`,
  )
  const trabajos = await pagina.locator('[data-trabajo]').evaluateAll((ls) => ls.map((l) => `${l.dataset.trabajo}@${l.dataset.area}`))
  comprobar(trabajos.length === 4, `4 trabajos, cada uno con su área: ${trabajos.join(', ')}`)
  comprobar(trabajos.filter((t) => t.startsWith('Soldadura@')).length === 2, 'la Soldadura de Maestranza y la de Producción van aparte')
  await pagina.screenshot({ path: `${CAPTURAS}/avance-detalle.png`, fullPage: true })

  // ============================================ 3. Todas las pestañas
  const esperado = {
    etapas: ['Etapas de la unidad', '1 de 3 terminadas'],
    planos: ['001', 'Estructura del chasis'],
    materiales: ['Disco de corte 7 pulgadas (ensayo)'],
    costeo: ['S/ 100.00', 'S/ 65.00', 'S/ 1,200.00', 'S/ 1,500.00', 'Por aprobar', 'Por pagar'],
    personal: ['2 personas', '12 h'],
    documentos: ['9999-2099', 'Entregado'],
    facturacion: ['E999-9999999', 'S/ 29,500.00', 'S/ 10,000.00'],
  }
  for (const [vista, frases] of Object.entries(esperado)) {
    const respuesta = await ir(pagina, detalle(ENSAYO, vista))
    const cuerpo = await texto(pagina.locator('main'))
    comprobar(respuesta?.status() === 200 && !cuerpo.includes('Algo salió mal'), `la pestaña «${vista}» abre`)
    for (const frase of frases) comprobar(cuerpo.includes(frase), `«${vista}» muestra «${frase}»`)
    comprobar((await pagina.locator('[data-avance]').first().getAttribute('data-avance')) === '66', `«${vista}» mantiene el 66 % arriba`)
  }

  await ir(pagina, detalle('BANCO_REPORTES_26/01'))
  const cuerpo = await texto(pagina.locator('main'))
  comprobar(cuerpo.includes('Cómo sale el 60 %') && cuerpo.includes('Recursos Humanos todavía no repartió las etapas'), 'sin etapas, el detalle explica que sale del reporte diario')
  await ir(pagina, detalle('BANCO_NADA_26/02'))
  comprobar((await texto(pagina.locator('main'))).includes('Avance en 0 %'), 'sin etapas ni reportes, el detalle dice 0 % y por qué')
  await ir(pagina, detalle('PLANTA'))
  comprobar((await texto(pagina.locator('main'))).includes('PLANTA no lleva avance'), 'PLANTA no lleva avance en el detalle')

  // En el teléfono: el porcentaje se lee sin desplazar de lado.
  const telefono = await entrar(CORREOS.GERENTE, 390)
  await ir(telefono.pagina, `${BASE}/codigos-internos`)
  const ancho = await telefono.pagina.evaluate(() => document.documentElement.scrollWidth)
  comprobar(ancho <= 390, `en el teléfono la lista no se sale de lado (${ancho} px)`)
  await telefono.pagina.screenshot({ path: `${CAPTURAS}/avance-telefono.png`, fullPage: true })
  await telefono.contexto.close()

  comprobar(errores.length === 0, `sin errores en la consola de Gerencia${errores.length ? `: ${errores.join(' / ')}` : ''}`)
  await contexto.close()
}

// ============================================ 4. Las otras cuentas no entran
for (const [puesto, correo] of Object.entries(CORREOS)) {
  if (puesto === 'GERENTE') continue
  const { pagina, contexto } = await entrar(correo)
  await ir(pagina, `${BASE}/codigos-internos`)
  const lista = pagina.url().includes('/sin-permiso') && (await pagina.locator('[data-codigo]').count()) === 0
  await ir(pagina, detalle(ENSAYO))
  const unCodigo = pagina.url().includes('/sin-permiso') && (await pagina.locator('[data-avance]').count()) === 0
  comprobar(lista && unCodigo, `${puesto} no entra a Códigos internos ni a un código`)
  await contexto.close()
}

await navegador.close()
if (fallas.length > 0) {
  console.error(`\n${fallas.length} falla(s).`)
  process.exit(1)
}
console.log('\nTodo pasa.')
