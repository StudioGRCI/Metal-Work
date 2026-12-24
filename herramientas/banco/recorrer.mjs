/**
 * Recorre la aplicación entera contra el banco de pruebas y deja constancia
 * de cómo respondió cada pantalla.
 *
 * Entra con la cuenta indicada, visita todas las rutas —incluidas las de
 * detalle, cuyos identificadores saca de la propia base— y anota el título que
 * mostró cada una, los errores de consola y cualquier pantalla de error. Al
 * final imprime el resumen y guarda las capturas.
 *
 *   node herramientas/banco/recorrer.mjs [--capturas]
 */

import { mkdirSync } from 'node:fs'

import { chromium } from 'playwright-core'
import pg from 'pg'

const BASE = process.env.BANCO_APP ?? 'http://localhost:3111'
const CORREO = process.env.BANCO_CORREO ?? 'studiogrci@gmail.com'
const CLAVE = process.env.BANCO_CLAVE
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE: la contraseña de la cuenta con la que se recorre el sistema.')
  process.exit(1)
}
const CAPTURAS = process.env.BANCO_CAPTURAS ?? '/tmp/capturas-metalwork'
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'

const base = new pg.Pool({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})

const primero = async (sql) => (await base.query(sql)).rows[0]?.id ?? null

const ordenId = await primero(
  "select id from public.ordenes_trabajo where estado <> 'BORRADOR' order by numero limit 1",
)
const clienteId = await primero('select id from public.clientes order by razon_social limit 1')
const flotaId = await primero('select id from public.flota_unidades order by ingreso desc limit 1')
const plantillaId = await primero(
  'select id from public.plantillas_ficha where activa order by nombre limit 1',
)
const evaluacionId = await primero('select id from public.diseno_evaluaciones order by creado_en desc limit 1')
// La tabla nace en la migración 20261015221000: un banco anterior no la tiene.
const subcontratoId = await primero('select id from public.subcontratos order by creado_en desc limit 1').catch(() => null)
// SSOMA nace en la migración 20261125150100.
const reporteSsomaId = await primero('select id from public.ssoma_reportes order by creado_en desc limit 1').catch(() => null)
// Los trámites nacen en la migración 20261126997100.
const tramiteId = await primero('select id from public.tramites order by creado_en desc limit 1').catch(() => null)

const RUTAS = [
  ['tablero', '/'],
  ['avisos', '/avisos'],
  ['ordenes', '/ordenes'],
  ['orden-nueva', '/ordenes/nueva'],
  ordenId && ['orden-detalle', `/ordenes/${ordenId}`],
  ordenId && ['orden-planos', `/ordenes/${ordenId}/planos`],
  ordenId && ['orden-etapas', `/ordenes/${ordenId}?vista=etapas`],
  ordenId && ['orden-expediente', `/ordenes/${ordenId}/expediente`],
  ['clientes', '/clientes'],
  ['cliente-nuevo', '/clientes/nuevo'],
  clienteId && ['cliente-detalle', `/clientes/${clienteId}`],
  clienteId && ['cliente-editar', `/clientes/${clienteId}/editar`],
  ['unidades', '/unidades'],
  ['carrocerias', '/carrocerias'],
  plantillaId && ['carroceria-detalle', `/carrocerias/${plantillaId}`],
  // La cotización pasó a PDF: las pantallas de cotización armada y su tabla
  // ya no existen, y el recorrido se caía buscándolas.
  ['cotizacion-pdf', '/cotizaciones/pdf'],
  ['por-decidir', '/por-decidir'],
  ['decisiones-tomadas', '/por-decidir/decisiones'],
  ['entre-areas', '/entre-areas'],
  ['avance-taller', '/avance'],
  ['avance-abrir-orden', '/avance/abrir-orden'],
  ordenId && ['avance-unidad', `/avance/${ordenId}`],
  ['avance-diario', '/avance/diario'],
  ['avance-trabajos', '/avance/trabajos'],
  ['avance-trabajos-nuevo', '/avance/trabajos/nueva'],
  flotaId && ['avance-trabajo', `/avance/trabajos/${flotaId}`],
  ['materiales', '/materiales'],
  ['materiales-vacio', '/materiales?buscar=MW-PRUEBA-SIN-RESULTADOS'],
  ['atencion-materiales', '/materiales/atencion'],
  ['informe-semanal', '/diseno/informe-semanal'],
  ['evaluaciones', '/diseno/evaluaciones'],
  ['evaluacion-nueva', '/diseno/evaluaciones/nueva'],
  evaluacionId && ['evaluacion-detalle', `/diseno/evaluaciones/${evaluacionId}`],
  ['tesoreria-por-cobrar', '/tesoreria/por-cobrar'],
  ['tesoreria-por-pagar', '/tesoreria/por-pagar'],
  ['tesoreria-pagos-de-servicio', '/tesoreria/pagos-de-servicio'],
  ['contabilidad-facturacion', '/contabilidad/facturacion'],
  ordenId && ['orden-ficha', `/ordenes/${ordenId}?vista=ficha`],
  ordenId && ['orden-avance', `/ordenes/${ordenId}?vista=avance`],
  ordenId && ['orden-actividades', `/ordenes/${ordenId}?vista=actividades`],
  ['configuracion', '/configuracion'],
  ['personal', '/personal'],
  ['rrhh-costeo', '/rrhh/costeo'],
  ['rrhh-pagos-oficina', '/rrhh/pagos-oficina'],
  ['rrhh-observaciones', '/rrhh/observaciones'],
  ['rrhh-horas-extras', '/rrhh/horas-extras'],
  ['rrhh-reglas-de-la-planilla', '/rrhh/reglas-de-la-planilla'],
  ['rrhh-tiempos-de-entrega', '/rrhh/tiempos-de-entrega'],
  ['planilla-diaria', '/planilla-diaria'],
  ['equipos', '/equipos'],
  ['equipos-de-baja', '/equipos?ver=de-baja'],
  ['subcontratos', '/subcontratos'],
  ['subcontratistas', '/subcontratos?vista=subcontratistas'],
  subcontratoId && ['subcontrato-detalle', `/subcontratos/${subcontratoId}`],
  ['subcontratos-del-area', '/subcontratos/area'],
  ['recibos-por-honorarios', '/tesoreria/recibos-por-honorarios'],
  ['sueldos-oficina', '/tesoreria/sueldos-oficina'],
  ['sueldos-oficina-pagados', '/tesoreria/sueldos-oficina?ver=pagados'],
  ['caja-diaria', '/tesoreria/caja-diaria'],
  ['tributos', '/tributos?ver=todas'],
  ['ssoma', '/ssoma'],
  ['ssoma-anulados', '/ssoma?vista=anulados'],
  reporteSsomaId && ['ssoma-reporte', `/ssoma/${reporteSsomaId}`],
  ['tramites', '/tramites'],
  ['tramites-anulados', '/tramites?vista=anulados'],
  ['disenos-por-codigo', '/tramites/disenos'],
  tramiteId && ['tramite', `/tramites/${tramiteId}`],
  ['sin-permiso', '/sin-permiso'],
].filter(Boolean)

mkdirSync(CAPTURAS, { recursive: true })

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const contexto = await navegador.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 2,
  locale: 'es-PE',
})
const pagina = await contexto.newPage()

let erroresDeConsola = []
pagina.on('console', (mensaje) => {
  if (mensaje.type() === 'error') {
    const texto = mensaje.text()
    // El servidor de desarrollo no habla por websocket con este navegador.
    if (texto.includes('_next/hmr') || texto.includes('WebSocket')) return
    erroresDeConsola.push(texto.slice(0, 300))
  }
})

// ------------------------------------------------------------------ ingreso

await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
await pagina.fill('input[type="email"]', CORREO)
await pagina.fill('input[type="password"]', CLAVE)
await Promise.all([
  pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
  pagina.click('button[type="submit"]'),
])
await pagina.waitForLoadState('networkidle')

if (pagina.url().includes('/ingresar')) {
  console.error('No se pudo entrar con la cuenta indicada.')
  console.error(await pagina.locator('body').innerText())
  await navegador.close()
  await base.end()
  process.exit(1)
}

// ---------------------------------------------------------------- recorrido

const resultados = []

for (const [nombre, ruta] of RUTAS) {
  erroresDeConsola = []
  const respuesta = await pagina.goto(BASE + ruta, { waitUntil: 'networkidle' })
  await pagina.waitForTimeout(350)

  const titulo = await pagina.locator('h1').first().innerText().catch(() => '(sin título)')
  const cuerpo = await pagina.locator('body').innerText()
  const falla =
    /Ocurrió un error inesperado|Application error|Unhandled Runtime Error|no se pudo|No se pudieron|Página no encontrada/i.test(
      cuerpo,
    )

  resultados.push({
    nombre,
    ruta,
    estado: respuesta?.status() ?? 0,
    titulo: titulo.split('\n')[0].slice(0, 42),
    falla,
    errores: [...erroresDeConsola],
  })

  await pagina.screenshot({ path: `${CAPTURAS}/${nombre}.png`, fullPage: true })
}

// La lista general corre como administración. El avance por área se vuelve a
// abrir como cada supervisor para verificar su alcance y el botón de reporte.
const supervisores = [
  { clave: 'supervisor-prd', correo: 'sup.prd.local@metalwork.test', area: 'Producción', propia: 'Bastidor principal', ajena: 'Corte de planchas' },
  { clave: 'supervisor-mtz', correo: 'sup.mtz.local@metalwork.test', area: 'Maestranza', propia: 'Corte de planchas', ajena: 'Preparar superficie' },
  { clave: 'supervisor-acb', correo: 'sup.acb.local@metalwork.test', area: 'Acabados', propia: 'Preparar superficie', ajena: 'Bastidor principal' },
]

if (ordenId) {
  for (const supervisor of supervisores) {
    const contextoRol = await navegador.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE' })
    const paginaRol = await contextoRol.newPage()
    const erroresRol = []
    paginaRol.on('console', (mensaje) => {
      if (mensaje.type() === 'error' && !mensaje.text().includes('_next/hmr') && !mensaje.text().includes('WebSocket')) {
        erroresRol.push(mensaje.text().slice(0, 300))
      }
    })

    await paginaRol.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
    await paginaRol.fill('input[type="email"]', supervisor.correo)
    await paginaRol.fill('input[type="password"]', CLAVE)
    await Promise.all([
      paginaRol.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
      paginaRol.click('button[type="submit"]'),
    ])

    let estado = 0
    let cuerpo = ''
    let reportesDisponibles = 0
    if (!paginaRol.url().includes('/ingresar')) {
      const respuesta = await paginaRol.goto(`${BASE}/ordenes/${ordenId}?vista=actividades`, { waitUntil: 'networkidle' })
      estado = respuesta?.status() ?? 0
      await paginaRol.waitForTimeout(250)
      cuerpo = await paginaRol.locator('body').innerText()
      reportesDisponibles = await paginaRol.getByRole('button', { name: /reportar día/i }).count()
    }

    const ajenaVisible = cuerpo.includes(supervisor.ajena)
    const falla =
      paginaRol.url().includes('/ingresar') ||
      !cuerpo.includes(supervisor.area) ||
      !cuerpo.includes(supervisor.propia) ||
      reportesDisponibles === 0 ||
      ajenaVisible ||
      /Ocurrió un error inesperado|Application error|Unhandled Runtime Error|No se pudieron/i.test(cuerpo)

    resultados.push({
      nombre: supervisor.clave,
      ruta: `/ordenes/${ordenId}?vista=actividades`,
      estado,
      titulo: supervisor.area,
      falla,
      errores: [...erroresRol],
    })
    await paginaRol.screenshot({ path: `${CAPTURAS}/${supervisor.clave}.png`, fullPage: true })
    await contextoRol.close()
  }
}

await navegador.close()
await base.end()

// ------------------------------------------------------------------ informe

const ancho = Math.max(...resultados.map((r) => r.ruta.length))
let malas = 0

console.log('')
for (const r of resultados) {
  const marca = r.estado === 200 && !r.falla ? '✔' : '✗'
  if (marca === '✗') malas += 1
  console.log(`${marca} ${r.ruta.padEnd(ancho)}  ${String(r.estado).padEnd(3)}  ${r.titulo}`)
  for (const error of r.errores.slice(0, 2)) console.log(`    ${error}`)
}

console.log('')
console.log(`${resultados.length - malas} de ${resultados.length} pantallas bien · capturas en ${CAPTURAS}`)
process.exit(malas === 0 ? 0 : 1)
