/**
 * Lo que una cifra o una pastilla cuenta es lo que se ve al tocarla, con la
 * cuenta de cada puesto (nunca ADMIN), a 1440 y a 390:
 *
 *   1. Órdenes de compra (Logística). El filtro «Quién la tiene o qué le falta»
 *      manda también en la línea de la búsqueda y en el reporte por periodo: la
 *      línea contaba las que el filtro escondía, y el Excel salía con todas. Con
 *      cada pastilla, la lista, su cuenta y el Excel del año (bajado con su
 *      botón) traen las mismas, y la nota y el Excel nombran el filtro.
 *   2. Dashboard (Logística): «OC en Gerencia» y «Servicios en curso», con
 *      alguno atrasado, abren su lista ya filtrada, no la entera.
 *   3. Adquisiciones (Contabilidad): entrando por «Esperan su factura» y
 *      buscando una orden que está en otra situación, la pantalla dice que está
 *      fuera del filtro y «Verla» la muestra. Decía que no había ninguna.
 *   4. Equipos (Mantenimiento): con una categoría elegida, cada pastilla de
 *      estado cuenta dentro de ella.
 *
 * Solo mira: no escribe nada en la base.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const CAPTURAS = process.env.CAPTURAS ?? join(process.cwd(), 'capturas-banco', 'lo-que-cuenta')
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

/** Las OC que trae el Excel y su nota de arriba: de la fila de títulos para abajo, las que tienen fecha de emisión. */
async function leerExcel(ruta) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(readFileSync(ruta))
  const hoja = libro.worksheets[0]
  let titulos = 0
  let arriba = ''
  let filas = 0
  hoja.eachRow((fila, n) => {
    const valores = (fila.values ?? []).slice(1).map((v) => (v instanceof Date ? 'FECHA' : limpio(String(v?.result ?? v?.text ?? v ?? ''))))
    if (!titulos) {
      if (valores.includes('N.º OC')) titulos = n
      else arriba += ` ${[...new Set(valores)].join(' ')}`
      return
    }
    if (/^(FECHA|\d{2}\/\d{2}\/\d{4})/.test(valores[1] ?? '')) filas += 1
  })
  return { arriba: limpio(arriba), filas }
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(puesto, ancho) {
  const contexto = await navegador.newContext({
    viewport: ancho < 500 ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: ancho < 500, hasTouch: ancho < 500, timezoneId: 'America/Lima', acceptDownloads: true,
  })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }),
    pagina.click('button[type="submit"]'),
  ])
  return { contexto, pagina, errores }
}

/** Las pastillas de una fila de filtros: su valor en la URL y su cuenta. */
const leerPastillas = (pagina, clave) =>
  pagina.locator(`a[href*="${clave}="]`).evaluateAll((as, k) =>
    as.map((a) => ({ valor: new URL(a.href).searchParams.get(k), href: a.href, texto: a.innerText.replace(/\s+/g, ' ').trim() }))
      .filter((p) => p.valor && /\((\d+)\)$/.test(p.texto))
      .map((p) => ({ ...p, cuenta: Number(/\((\d+)\)$/.exec(p.texto)[1]) })), clave)

try {
  for (const ancho of [1440, 390]) {
    const { contexto, pagina, errores } = await entrar('logistica', ancho)

    const enLista = () => pagina.locator('tr[data-compra]').count()
    await pagina.goto(`${BASE}/compras/ordenes`, { waitUntil: 'networkidle' })
    const pastillas = await pagina.locator('a[href*="ver="]').evaluateAll((as) =>
      as.map((a) => ({ ver: new URL(a.href).searchParams.get('ver'), texto: a.innerText.replace(/\s+/g, ' ').trim() })).filter((p) => p.ver),
    )
    comprobar(pastillas.length > 0, `${ancho}: la lista ofrece sus filtros (${pastillas.map((p) => p.texto).join(' · ')})`)

    for (const { ver, texto } of pastillas) {
      const cuenta = Number(/\((\d+)\)$/.exec(texto)?.[1])
      const nombre = texto.replace(/\s*\(\d+\)$/, '')
      const enPalabras = `${nombre[0].toLowerCase()}${nombre.slice(1)}`
      await pagina.goto(`${BASE}/compras/ordenes?ver=${ver}`, { waitUntil: 'networkidle' })
      comprobar((await enLista()) === cuenta, `${ancho} «${nombre}»: la lista trae ${cuenta} (${await enLista()})`)

      // El Excel del año, con su botón. En el teléfono va dentro de los filtros plegados.
      const plegados = pagina.locator('[data-filtrar-oc]')
      if (await plegados.isVisible()) {
        comprobar(limpio(await plegados.innerText()) === 'Pago, fechas y reporte', `${ancho} «${nombre}»: el pliegue dice qué hay dentro (${limpio(await plegados.innerText())})`)
        await plegados.click()
      }
      const reporte = pagina.locator('[data-reporte-por-periodo]')
      await reporte.locator('summary').click()
      const nota = limpio(await reporte.innerText())
      comprobar(nota.includes(enPalabras), `${ancho} «${nombre}»: la nota del reporte nombra el filtro`)
      await reporte.locator('select').selectOption('anio')
      const [descarga] = await Promise.all([pagina.waitForEvent('download'), reporte.locator('[data-bajar-excel]').click()])
      const excel = await leerExcel(await descarga.path())
      comprobar(excel.filas === cuenta, `${ancho} «${nombre}»: el Excel del año trae las mismas ${cuenta} (${excel.filas})`)
      comprobar(excel.arriba.includes(enPalabras), `${ancho} «${nombre}»: el Excel dice el filtro arriba`)
      if (ver === pastillas[0].ver) await pagina.screenshot({ path: join(CAPTURAS, `reporte-${ancho}.png`) })
    }

    // Con pago puesto, la línea cuenta lo que se ve y nombra las dos cosas.
    const { ver, texto } = pastillas[0]
    const nombre = texto.replace(/\s*\(\d+\)$/, '')
    await pagina.goto(`${BASE}/compras/ordenes?ver=${ver}&pago=contado`, { waitUntil: 'networkidle' })
    const linea = limpio(await pagina.locator('[data-busqueda-oc]').innerText())
    const visibles = await enLista()
    comprobar(linea.startsWith(visibles === 1 ? '1 orden:' : `${visibles} órdenes:`), `${ancho}: la línea cuenta las que se ven (${visibles}; «${linea}»)`)
    comprobar(linea.includes(`${nombre[0].toLowerCase()}${nombre.slice(1)}`), `${ancho}: la línea nombra «${nombre}»`)
    if (ancho < 500) {
      const pliegue = limpio(await pagina.locator('[data-filtrar-oc]').innerText())
      comprobar(pliegue === 'Pago, fechas y reporte (1)', `${ancho}: con el pago puesto, el pliegue lo cuenta sin perder su nombre (${pliegue})`)
    }

    // ---- 2. El Dashboard lleva a la lista filtrada
    await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
    const enGerencia = pagina.locator('a[href="/compras/ordenes?ver=gerencia"]').filter({ hasText: 'OC en Gerencia' })
    comprobar((await enGerencia.count()) === 1, `${ancho}: «OC en Gerencia» lleva a las que esperan a Gerencia`)
    const cuantas = Number(/OC en Gerencia\s*(\d+)/.exec(limpio(await enGerencia.innerText()))?.[1])
    await enGerencia.click()
    await pagina.waitForURL((u) => u.searchParams.get('ver') === 'gerencia', { timeout: 15000 })
    await pagina.locator('tr[data-compra]').first().waitFor({ timeout: 15000 })
    comprobar((await enLista()) === cuantas, `${ancho}: y la lista trae las ${cuantas} que dice la cifra (${await enLista()})`)
    await pagina.goto(`${BASE}/`, { waitUntil: 'networkidle' })
    const servicios = pagina.locator('a[href^="/compras/servicios"]').filter({ hasText: 'Servicios en curso' })
    const dicho = limpio(await servicios.innerText())
    const atrasados = Number(/(\d+) atrasados?/.exec(dicho)?.[1] ?? 0)
    comprobar((await servicios.getAttribute('href')) === (atrasados > 0 ? '/compras/servicios?ver=atrasadas' : '/compras/servicios'),
      `${ancho}: «Servicios en curso» lleva ${atrasados > 0 ? 'a los atrasados' : 'a todos: ninguno está atrasado'} (${dicho})`)
    if (atrasados > 0) {
      await pagina.goto(`${BASE}/compras/servicios?ver=atrasadas`, { waitUntil: 'networkidle' })
      const { cuenta } = (await leerPastillas(pagina, 'ver')).find((p) => p.valor === 'atrasadas') ?? {}
      comprobar(cuenta === atrasados, `${ancho}: y la pastilla cuenta los mismos ${atrasados} (${cuenta})`)
    }
    comprobar(errores.length === 0, `${ancho} Logística: sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`)
    await contexto.close()

    // ---- 3. Buscar en Adquisiciones con una situación puesta
    const conta = await entrar('contabilidad', ancho)
    await conta.pagina.goto(`${BASE}/adquisiciones?situacion=no-se-pagan`, { waitUntil: 'domcontentloaded' })
    await conta.pagina.getByRole('searchbox').or(conta.pagina.getByLabel('Buscar orden')).first().waitFor({ timeout: 30000 })
    const cerrada = /\bO[CS]-\d+(?:-\d{4})?/.exec(limpio(await conta.pagina.locator('main').innerText()).split('Descargar').pop())?.[0]
    comprobar(Boolean(cerrada), `${ancho}: hay una orden rechazada o anulada que buscar (${cerrada})`)
    if (cerrada) {
      await conta.pagina.goto(`${BASE}/adquisiciones?situacion=por-facturar`, { waitUntil: 'domcontentloaded' })
      const caja = conta.pagina.getByLabel('Buscar orden').first()
      await caja.waitFor({ timeout: 30000 })
      await caja.fill(cerrada)
      const ver = conta.pagina.locator('[data-ver-fuera-del-filtro]').filter({ visible: true })
      await ver.waitFor({ timeout: 30000 }).catch(() => {})
      const vacio = limpio(await conta.pagina.locator('main').innerText())
      comprobar((await ver.count()) === 1 && vacio.includes('Nada de lo que buscas está en «') && vacio.includes('fuera de ese filtro'), `${ancho}: buscar ${cerrada} en «Esperan su factura» dice que está fuera del filtro`)
      comprobar(!vacio.includes('Ninguna orden con ese filtro'), `${ancho}: y no que no hay ninguna`)
      await conta.pagina.screenshot({ path: join(CAPTURAS, `adquisiciones-fuera-del-filtro-${ancho}.png`) })
      if ((await ver.count()) === 1) {
        await ver.click()
        await conta.pagina.waitForURL((u) => !u.searchParams.has('situacion') && u.searchParams.get('q') === cerrada, { timeout: 15000 })
        await conta.pagina.locator('[data-ver-fuera-del-filtro]').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
        const lista = limpio(await conta.pagina.locator('main').innerText())
        comprobar(lista.includes(cerrada), `${ancho}: «Verla» muestra ${cerrada}`)
      }
    }
    comprobar(conta.errores.length === 0, `${ancho} Contabilidad: sin errores de consola${conta.errores.length ? `: ${conta.errores[0]}` : ''}`)
    await conta.contexto.close()

    // ---- 4. Las pastillas de Equipos, dentro de la categoría elegida
    const mant = await entrar('mantenimiento', ancho)
    await mant.pagina.goto(`${BASE}/equipos`, { waitUntil: 'networkidle' })
    const categorias = await mant.pagina.getByLabel('Categoría').filter({ visible: true }).first().locator('option').evaluateAll((os) =>
      os.map((o) => ({ valor: o.value, texto: o.textContent.trim() })).filter((o) => /\((\d+)\)$/.test(o.texto)))
    const mayor = categorias.sort((x, y) => Number(/\((\d+)\)$/.exec(y.texto)[1]) - Number(/\((\d+)\)$/.exec(x.texto)[1]))[0]
    comprobar(Boolean(mayor), `${ancho}: hay una categoría con equipos (${mayor?.texto})`)
    if (mayor) {
      const cuantos = Number(/\((\d+)\)$/.exec(mayor.texto)[1])
      await mant.pagina.getByLabel('Categoría').filter({ visible: true }).first().selectOption(mayor.valor)
      await mant.pagina.waitForURL((u) => u.searchParams.has('categoria'), { timeout: 15000 })
      await mant.pagina.getByText(`Todos (${cuantos})`).first().waitFor({ timeout: 15000 }).catch(() => {})
      const estados = await leerPastillas(mant.pagina, 'estado')
      comprobar(estados.length >= 3 && estados.reduce((n, e) => n + e.cuenta, 0) === cuantos, `${ancho}: en «${mayor.texto}», los estados suman ${cuantos} (${estados.map((e) => e.texto).join(' · ')})`)
      for (const e of estados.filter((x) => x.cuenta > 0)) {
        await mant.pagina.goto(e.href, { waitUntil: 'networkidle' })
        const filas = await mant.pagina.locator('tbody tr:has(td:nth-child(2))').count()
        comprobar(filas === e.cuenta, `${ancho}: «${e.texto}» lleva a ${e.cuenta} (${filas})`)
      }
    }
    comprobar(mant.errores.length === 0, `${ancho} Mantenimiento: sin errores de consola${mant.errores.length ? `: ${mant.errores[0]}` : ''}`)
    await mant.contexto.close()
  }
} finally {
  await navegador.close()
}

if (fallas.length) {
  console.log(`\n${fallas.length} falla(s).`)
  process.exit(1)
}
console.log('\nTodo en orden.')
