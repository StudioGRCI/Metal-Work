/**
 * Clic real sobre la migración 20261207500000: el colaborador de Diseño ve
 * solo su trabajo (observaciones de los colaboradores de Diseño, 2026-12-07).
 * Con la cuenta del colaborador, nunca ADMIN:
 *
 *   1. Su menú es Dashboard, Informe semanal de Diseño, Órdenes de trabajo,
 *      Requerimientos y Materiales (en Consultas), más «Reportar», que es de
 *      todos. Sin Observaciones de calidad, Gestión de materiales ni Stock.
 *   2. La lista de OT va por ingreso, la última cargada primero, y cada fila
 *      dice el cliente, la unidad (que antes le salían vacíos) y la fecha de
 *      ingreso. Buscar por cliente o por placa la encuentra.
 *   3. Al abrir una OT ve solo la tarjeta «Orden de trabajo» con su PDF y las
 *      observaciones: sin pestañas, avance, etapas, cliente y unidad, datos
 *      del trabajo, cronograma ni ficha técnica. Un enlace viejo a otra
 *      pestaña, al expediente o a Planos abre la orden en papel; Gestión de
 *      materiales y el stock, «Sin permiso».
 *   4. Anota una observación con clic y queda en la base con su nombre.
 *   5. Diseño (el jefe) sigue viendo sus pestañas: el cambio es solo del colaborador.
 *   6. En el teléfono (390) nada se sale de la pantalla.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS.
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const correoDe = (puesto) => `${puesto}.local@metalwork.test`

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []

async function entrar(puesto, ancho = 1440) {
  const correo = correoDe(puesto)
  const contexto = await navegador.newContext({
    viewport: ancho <= 480 ? { width: ancho, height: 844 } : { width: ancho, height: 900 },
    deviceScaleFactor: 2,
    hasTouch: ancho <= 480,
    isMobile: ancho <= 480,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${correo}: ${m.text().slice(0, 300)}`)
  })
  pagina.on('pageerror', (e) => errores.push(`${correo}: ${String(e).slice(0, 300)}`))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }),
    pagina.click('button[type="submit"]'),
  ])
  await pagina.waitForLoadState('networkidle')
  return { pagina, contexto }
}

async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}

const seSale = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

// Lo que la lista debe mostrar, leído de la base sin RLS: por fecha de registro y hora de carga.
const enOrden = await consulta(`select o.id, o.numero, c.razon_social, u.placa, to_char(o.fecha_registro, 'DD/MM/YYYY') as ingreso
                                  from public.ordenes_trabajo o
                                  left join public.clientes c on c.id = o.cliente_id
                                  left join public.unidades u on u.id = o.unidad_id
                                 where o.estado <> 'ANULADA'
                                 order by o.fecha_registro desc, o.creado_en desc, o.numero desc limit 25`)
const conCliente = enOrden.find((o) => o.razon_social)
if (!conCliente) throw new Error('El banco necesita una OT con cliente: corre preparar.sh.')
const conPlaca = enOrden.find((o) => o.placa)
if (!conPlaca) throw new Error('El banco necesita una OT con placa: corre preparar.sh.')

// ------------------------------------------------------------- 1. El menú (1440)
{
  const { pagina, contexto } = await entrar('colaborador')
  await ir(pagina, '/ordenes')
  const menu = await pagina.locator('nav[aria-label="Menú principal"] a').evaluateAll((as) => as.map((a) => new URL(a.href).pathname))
  const esperado = ['/', '/diseno/informe-semanal', '/ordenes', '/requerimientos', '/materiales']
  comprobar(
    JSON.stringify(menu.filter((r) => !['/mi-informe', '/ssoma', '/averias'].includes(r))) === JSON.stringify(esperado),
    `el menú del colaborador es ${esperado.join(', ')} (más Reportar): ${menu.join(', ')}`,
  )
  for (const r of ['/calidad', '/diseno/materiales', '/almacen/stock']) comprobar(!menu.includes(r), `sin ${r} en su menú`)
  const grupos = limpio(await pagina.locator('nav[aria-label="Menú principal"]').innerText())
  comprobar(grupos.includes('Diseño e Ingeniería') && grupos.includes('Consultas'), 'con sus grupos «Diseño e Ingeniería» y «Consultas»')

  // ----------------------------------------------------------- 2. La lista de OT
  // Solo la lista de OT: «Tu trabajo por OT», arriba, tiene su propia tabla.
  const filas = (await pagina.locator('table tbody tr').evaluateAll((trs) =>
    trs.map((tr) => ({ numero: tr.querySelector('td a')?.textContent?.trim() ?? '', texto: tr.innerText })),
  )).filter((f) => /^\d{4}-\d{4}$/.test(f.numero))
  const numeros = filas.map((f) => f.numero)
  const esperados = enOrden.map((o) => o.numero).slice(0, numeros.length)
  comprobar(numeros.length > 0 && JSON.stringify(numeros) === JSON.stringify(esperados),
    `la lista va por ingreso, la última primero: ${numeros.join(', ')}`)
  const fila = filas.find((f) => f.numero === conCliente.numero)
  comprobar(Boolean(fila && fila.texto.includes(conCliente.razon_social)), `la fila de ${conCliente.numero} dice su cliente (${conCliente.razon_social})`)
  comprobar(Boolean(fila && fila.texto.includes(`Ingresó el ${conCliente.ingreso}`)), `y la fecha en que ingresó (${conCliente.ingreso})`)
  const filaPlaca = filas.find((f) => f.numero === conPlaca.numero)
  comprobar(Boolean(filaPlaca && filaPlaca.texto.includes(conPlaca.placa) && !filaPlaca.texto.includes('Unidad sin placa')),
    `la fila de ${conPlaca.numero} nombra su unidad (${conPlaca.placa}), no «Unidad sin placa»`)
  // El cliente entero, sin «…»: lo copia a su informe.
  const cortado = await pagina.locator('table tbody tr td:nth-child(2) p:first-child').evaluateAll((ps) =>
    ps.filter((p) => p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1)
      .map((p) => `${p.textContent} ${p.scrollWidth}x${p.scrollHeight} en ${p.clientWidth}x${p.clientHeight}`))
  comprobar(cortado.length === 0, `ningún cliente sale cortado a 1440${cortado.length ? `: ${cortado.join('; ')}` : ''}`)
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-lista-de-ot-1440.png`, fullPage: true })

  // La búsqueda lo encuentra por el cliente y por la placa, que la vista le da vacíos.
  for (const termino of [conCliente.razon_social.split(' ').slice(0, 2).join(' '), conPlaca.placa]) {
    const esperada = termino === conPlaca.placa ? conPlaca.numero : conCliente.numero
    await ir(pagina, `/ordenes?q=${encodeURIComponent(termino)}`)
    const hallados = await pagina.locator('table tbody tr td a').evaluateAll((as) => as.map((a) => a.textContent?.trim()))
    comprobar(hallados.includes(esperada), `buscar «${termino}» encuentra la ${esperada}`)
  }

  // ----------------------------------------------------------- 3. La OT
  await ir(pagina, `/ordenes/${conCliente.id}`)
  const texto = limpio(await pagina.locator('main').innerText())
  comprobar(texto.includes('Orden de trabajo') && texto.includes('Anotar observación'), 'en la OT ve la tarjeta «Orden de trabajo» con «Anotar observación»')
  for (const no of ['Avance de la unidad', 'Etapas de producción', 'Cliente y unidad', 'Datos del trabajo', 'Expediente', 'Planos y revisiones', 'Historial']) {
    comprobar(!texto.includes(no), `y no ve «${no}»`)
  }
  comprobar((await pagina.locator('main nav[aria-label="Secciones de la orden"], main [role="tablist"]').count()) === 0, 'sin la fila de pestañas')
  for (const no of ['Ficha técnica de la unidad', 'Cronograma']) comprobar(!texto.includes(no), `ni «${no}»: solo el PDF de la OT`)
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-ot-1440.png`, fullPage: true })

  for (const r of [`/ordenes/${conCliente.id}?vista=materiales`, `/ordenes/${conCliente.id}/expediente`, `/ordenes/${conCliente.id}/planos`]) {
    await ir(pagina, r)
    const t = limpio(await pagina.locator('main').innerText())
    comprobar(new URL(pagina.url()).pathname === `/ordenes/${conCliente.id}` && t.includes('Anotar observación') && !t.includes('Avance de la unidad'),
      `un enlace viejo (${r.replace(conCliente.id, '…')}) abre la orden en papel`)
  }
  for (const r of ['/diseno/materiales', '/almacen/stock']) {
    await ir(pagina, r)
    comprobar(new URL(pagina.url()).pathname === '/sin-permiso', `${r} le dice «Sin permiso»`)
  }

  // ----------------------------------------------------------- 4. Anota una observación
  await ir(pagina, `/ordenes/${conCliente.id}`)
  const nota = `Cota del lateral por revisar ${Date.now()}`
  await pagina.getByRole('button', { name: 'Anotar observación' }).click()
  await pagina.locator('#obs-area').selectOption({ index: 1 })
  await pagina.locator('#obs-texto').fill(nota)
  await pagina.getByRole('button', { name: 'Anotar y avisar' }).click()
  await pagina.getByText(nota).first().waitFor({ timeout: 15000 })
  const fil = await uno(`select o.descripcion, u.correo from public.ot_observaciones o join public.usuarios u on u.id = o.registrado_por
                          where o.orden_id = $1 and o.descripcion = $2`, [conCliente.id, nota])
  comprobar(fil?.correo === correoDe('colaborador'), 'la observación quedó en la base con el nombre del colaborador')
  await contexto.close()
}

// ------------------------------------------------------------- 5. El jefe de Diseño no cambia
{
  const { pagina, contexto } = await entrar('diseno')
  await ir(pagina, `/ordenes/${conCliente.id}`)
  const texto = limpio(await pagina.locator('main').innerText())
  comprobar(texto.includes('Avance de la unidad') && texto.includes('Expediente'), 'Diseño sigue viendo el avance y sus pestañas')
  await contexto.close()
}

// ------------------------------------------------------------- 6. Teléfono (390)
{
  const { pagina, contexto } = await entrar('colaborador', 390)
  await ir(pagina, '/ordenes')
  comprobar((await seSale(pagina)) <= 0, 'la lista de OT no se sale en el teléfono')
  const tarjeta = limpio(await pagina.locator('main').innerText())
  comprobar(tarjeta.includes(conCliente.razon_social), 'en el teléfono también dice el cliente')
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-lista-de-ot-390.png`, fullPage: true })
  await ir(pagina, `/ordenes/${conCliente.id}`)
  comprobar((await seSale(pagina)) <= 0, 'la OT no se sale en el teléfono')
  comprobar(!limpio(await pagina.locator('main').innerText()).includes('Avance de la unidad'), 'y en el teléfono tampoco ve el avance')
  const altoPdf = await pagina.locator('main a[href*=".pdf"], main a[target="_blank"]').first().evaluate((a) => a.getBoundingClientRect().height).catch(() => 0)
  comprobar(altoPdf >= 44, `el enlace al PDF se toca con el dedo (${altoPdf} px de alto)`)
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-ot-390.png`, fullPage: true })
  await contexto.close()
}

await navegador.close()
await base.end()

if (errores.length) {
  console.log('\nErrores de consola:')
  for (const e of errores) console.log(`  ${e}`)
}
if (fallas.length || errores.length) {
  console.log(`\n${fallas.length} comprobación(es) fallan, ${errores.length} error(es) de consola.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
