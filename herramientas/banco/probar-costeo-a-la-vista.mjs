/**
 * Clic real sobre lo que falta para cerrar el costeo, a la vista en «Entre
 * áreas» (plan «áreas conectadas pero independientes», entrega 6C; migración
 * 20261230100000). La regla 38 sigue en «Frena»: el cierre se niega igual,
 * pero lo que falta se ve antes, en cada unidad con su OT terminada y a nombre
 * del área que lo debe. Con la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Gerencia ve en «Entre áreas» una fila «Cierre del costeo» por código y
 *      por área, en la tarjeta de esa área, con su OT y lo que falta con las
 *      palabras del cierre; cuadran con lo que da la base
 *      (`costeos_por_cerrar`, leída con su sesión). «Abrir» lleva a la
 *      pestaña Costeo de ese código.
 *   2. Cuando el área hace lo suyo (Logística valoriza el material con
 *      `valorizar_material` y su sesión), su fila se va sola.
 *   3. Contabilidad, que no cierra costeos ni ve el tablero entero, no la ve.
 *   4. En el teléfono (390) y en el monitor (1440) nada se sale de la
 *      pantalla. Capturas en los dos.
 *
 * Solo en el banco. Para que haya algo que una área deba, la sonda deja una
 * salida del almacén sin precio en la unidad entregada de la demo (sin
 * disparadores, como el armazón de un check) y la quita al terminar, también
 * si falla, con la valorización que hizo Logística.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHOS = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
const CLAVE = process.env.BANCO_CLAVE
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })
const DOMINIO = 'local@metalwork.test'
const MARCA = 'SONDA COSTEO A LA VISTA'
const VALORIZACION = crypto.randomUUID()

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

/** Con la sesión de la cuenta y el rol `authenticated`: lo que haría su pantalla. */
async function comoCuenta(correo, sql, valores = [], quedarse = false) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id::text from public.usuarios where correo = $1', [correo])
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [
      id,
      JSON.stringify({ sub: id, role: 'authenticated' }),
    ])
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    await base.query(quedarse ? 'commit' : 'rollback')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

/** Lo que da la base a Gerencia, como la pantalla: una fila por código y área, con sus pasos. */
const loQueDaLaBase = (correo) =>
  comoCuenta(
    correo,
    `select codigo, area, ot_numero, string_agg(paso, ' ' order by orden) as paso, string_agg(que, '; ' order by orden) as que,
            bool_or(exists (select 1 from public.costeos_por_cerrar() x where x.codigo = c.codigo and x.area is null)) as espera_el_mes
       from public.costeos_por_cerrar() c where area is not null group by codigo, area, ot_numero order by codigo, area`,
  )

// ------------------------------------------------------------ lo que se usa del banco
const [regla] = await consulta(`select modo from public.reglas_entre_areas where codigo = 'COSTEO_COMPLETO_PARA_CERRAR'`)
if (regla?.modo !== 'FRENA') throw new Error(`La regla 38 no está en «Frena» (${regla?.modo}): prepara el banco de nuevo.`)
const [unidad] = await consulta(
  `select u.codigo_interno as codigo, o.numero
     from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
    where o.estado in ('TERMINADA', 'ENTREGADA', 'FACTURADA') and o.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA')
      and u.codigo_interno is not null and u.codigo_interno <> 'PLANTA'
      and not exists (select 1 from public.codigo_interno_cierres c where c.codigo = u.codigo_interno and c.reabierto_en is null)
    order by o.numero limit 1`,
)
if (!unidad) throw new Error('El banco no tiene una unidad terminada con el costeo abierto: prepara el banco de nuevo.')
const [material] = await consulta('select id::text from public.materiales where activo order by codigo limit 1')
const [registra] = await consulta(
  `select u.id::text from public.usuarios u join public.roles r on r.id = u.rol_id where r.codigo = 'ALMACENERO' and u.activo limit 1`,
)

async function quitarLaSalida() {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(`delete from public.movimientos_materiales where documento_referencia = $1`, [MARCA])
  await base.query(`delete from public.valorizaciones_material where id = $1`, [VALORIZACION])
  await base.query('commit')
}

async function dejarLaSalida() {
  await quitarLaSalida()
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(
    `insert into public.movimientos_materiales (id, tipo, origen, cantidad, material_id, codigo_interno, codigo_unidad,
                                                documento_referencia, recibido_por_nombre, registrado_por, registrado_en)
     values (gen_random_uuid(), 'SALIDA', 'SALIDA_GENERAL', 2, $1, $2, $2, $3, 'SONDA', $4, now() - interval '3 days')`,
    [material.id, unidad.codigo, MARCA, registra.id],
  )
  await base.query('commit')
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []

async function sesion(puesto, ancho) {
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  const anotar = (texto) => errores.push(`${puesto} (${ancho}): ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.${DOMINIO}`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  await conReact(pagina)
  return pagina
}

async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}

async function sinDesborde(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de la pantalla (sobran ${sobra} px)`)
}

/** Las filas «Cierre del costeo» que se ven, cada una con el área de su tarjeta. */
const filasDeCosteo = (pagina) =>
  pagina.locator('[data-tipo="COSTEO"]').evaluateAll((filas) =>
    filas
      .filter((f) => f.getClientRects().length > 0)
      .map((f) => ({
        id: f.getAttribute('data-entre-areas'),
        area: f.closest('[data-area-entre-areas]')?.getAttribute('data-area-entre-areas') ?? null,
        texto: (f.innerText ?? '').replace(/\s+/g, ' ').trim(),
        abrir: f.querySelector('a[aria-label^="Abrir"]')?.getAttribute('href') ?? null,
      })),
  )

const BUSCAR = `/entre-areas?q=${encodeURIComponent('Cierre del costeo')}`

try {
  await dejarLaSalida()
  const esperado = await loQueDaLaBase(`gerencia.${DOMINIO}`)
  comprobar(
    esperado.some((e) => e.codigo === unidad.codigo && e.area === 'Logística' && e.que.includes('sin precio')),
    `la base dice que ${unidad.codigo} espera a Logística por la salida sin precio`,
  )

  // ------------------------------------------------------------ 1 y 4. Gerencia lo ve, en el teléfono y en el monitor
  for (const ancho of ANCHOS) {
    const pagina = await sesion('gerencia', ancho)
    await ir(pagina, BUSCAR)
    const filas = await filasDeCosteo(pagina)
    comprobar(filas.length === esperado.length, `(${ancho}) una fila por código y área: ${filas.length} de ${esperado.length}`)
    for (const e of esperado) {
      const f = filas.find((x) => x.id === `costeo:${e.codigo}:${e.area}`)
      comprobar(Boolean(f), `(${ancho}) ${e.codigo} sale en la tarjeta de ${e.area}`)
      if (!f) continue
      comprobar(f.area === e.area, `(${ancho}) en la tarjeta de su área (${f.area})`)
      comprobar(
        f.texto.includes('Cierre del costeo') && f.texto.includes(e.codigo) && f.texto.includes(`OT ${e.ot_numero}`),
        `(${ancho}) dice qué es, el código y su OT`,
      )
      const paso = e.espera_el_mes ? `${e.paso} Aparte, el cierre espera que termine el mes.` : e.paso
      comprobar(f.texto.includes(paso), `(${ancho}) y lo que hace el área: «${paso}»`)
      comprobar(
        f.abrir === `/codigos-internos/detalle?${new URLSearchParams({ codigo: e.codigo, vista: 'costeo' })}#cierre-del-costeo`,
        `(${ancho}) «Abrir» lleva a la pestaña Costeo del código (${f.abrir})`,
      )
    }
    await sinDesborde(pagina, `Entre áreas de Gerencia (${ancho})`)
    const fila = pagina.locator(`[data-entre-areas="costeo:${unidad.codigo}:Logística"]`)
    await fila.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
    await pagina.screenshot({ path: `${CAPTURAS}/costeo-a-la-vista-gerencia-${ancho}.png` })

    if (ancho === ANCHOS[0]) {
      await Promise.all([pagina.waitForURL(/\/codigos-internos\/detalle/, { timeout: 30000 }), fila.getByRole('link', { name: /^Abrir/ }).click()])
      await conReact(pagina)
      const h1 = limpio(await pagina.locator('h1').first().innerText())
      comprobar(h1.includes(unidad.codigo), `«Abrir» abre el código ${unidad.codigo} (${h1})`)
      const cierre = await pagina.locator('[data-cierre]').first().getAttribute('data-cierre').catch(() => null)
      comprobar(cierre === 'incompleto', `y su costeo dice que todavía no se puede cerrar (${cierre})`)
      // La línea del cierre habla como el tablero: el pago de la oficina del mes
      // en curso espera que termine el mes, no va a nombre de RR. HH.
      const mesEnCurso = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', month: '2-digit', year: 'numeric' }).format(new Date())
      const lineaDelCierre = (await pagina.locator('[data-cierre]').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
      const culpaPorElMes = new RegExp(`pagos de la oficina de [^(,]*${mesEnCurso.replace('/', '\\/')}[^(,]*\\(RR\\. HH\\.`).test(lineaDelCierre)
      comprobar(!culpaPorElMes, `y no le carga a RR. HH. el pago de la oficina de ${mesEnCurso}, que todavía no terminó («${lineaDelCierre.slice(0, 220)}»)`)
    }
    await pagina.context().close()
  }

  // ------------------------------------------------------------ 2. El área hace lo suyo y la fila se va sola
  const [{ valorizada }] = await comoCuenta(
    `logistica.${DOMINIO}`,
    `select public.valorizar_material($1, $2, 10, 'PEN', 'Sonda del costeo a la vista', false)::text as valorizada`,
    [VALORIZACION, material.id],
    true,
  )
  comprobar(valorizada === VALORIZACION, 'Logística valoriza el material con su sesión')
  {
    const pagina = await sesion('gerencia', ANCHOS[0])
    await ir(pagina, BUSCAR)
    const filas = await filasDeCosteo(pagina)
    comprobar(!filas.some((f) => f.id === `costeo:${unidad.codigo}:Logística`), 'valorizada la salida, Logística ya no debe nada en ese código')
    await pagina.context().close()
  }

  // ------------------------------------------------------------ 3. Contabilidad no lo ve
  {
    const pagina = await sesion('contabilidad', ANCHOS[0])
    await ir(pagina, '/entre-areas')
    const n = await pagina.locator('[data-tipo="COSTEO"]').count()
    comprobar(n === 0, `Contabilidad no ve lo que falta para cerrar un costeo (${n} filas)`)
    await pagina.context().close()
  }

  comprobar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`)
} finally {
  await quitarLaSalida().catch((e) => console.error('No se pudo quitar la salida de la sonda:', e))
  await navegador.close()
  await base.end()
}

console.log(fallas.length === 0 ? '\nTodo en orden.' : `\n${fallas.length} fallas.`)
process.exit(fallas.length === 0 ? 0 : 1)
