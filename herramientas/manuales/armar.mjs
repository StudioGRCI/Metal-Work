// armar.mjs : arma el manual de uso de cada puesto, en PDF, desde el banco local.
//
//   BANCO_CLAVE='…' node herramientas/manuales/armar.mjs                 # todos
//   BANCO_CLAVE='…' node herramientas/manuales/armar.mjs colaborador …   # los que se nombran
//
// Lo escrito a mano (para qué es el puesto, qué ve, qué registra, lo nuevo y cada tarea
// paso a paso) vive en puestos/<puesto>.mjs. Lo demás sale de la pantalla misma, con la
// cuenta de prueba del puesto: su menú en orden, el título de cada pantalla, el texto de
// su «i» («Para qué sirve»), los botones de su encabezado y la captura. Así, al cambiar
// una pantalla basta volver a correrlo: el manual dice lo que la pantalla dice.
//
// Entra con captura.mjs, que solo acepta el banco local: nada de producción ni datos reales.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { entrar, cerrar } from '../videos/scripts/captura.mjs'
import { pagina as plantilla } from './plantilla.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const SALIDA = process.env.MANUALES_SALIDA ?? join(AQUI, 'salida')
const ANCHO = 1440
const ALTO = 900
mkdirSync(join(SALIDA, 'capturas'), { recursive: true })

const pedidos = process.argv.slice(2)
const archivos = readdirSync(join(AQUI, 'puestos')).filter((f) => f.endsWith('.mjs')).sort()
const elegidos = pedidos.length ? pedidos.map((p) => `${p}.mjs`) : archivos
for (const f of elegidos) {
  if (!archivos.includes(f)) {
    console.error(`No hay puestos/${f}. Hay: ${archivos.map((a) => a.replace('.mjs', '')).join(', ')}`)
    process.exit(2)
  }
}

const foto = async (p, nombre, { lugar = null, completa = false } = {}) => {
  await p.waitForTimeout(400)
  // El aviso «Compiling» de next dev no es de la pantalla: no sale en el manual.
  await p.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
  // El organigrama viene en las migraciones con nombres de personas de verdad («Sin cuenta responsable
  // (organigrama: …)», en Funciones y objetivos): en un manual no van.
  await p.evaluate(() => {
    const textos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (textos.nextNode()) {
      const n = textos.currentNode
      const limpio = n.data.replace(/ ?\(organigrama: [^)]*\)/g, '').replace(/(En el organigrama:|organigrama figura) [^.]+/g, '$1 su jefe')
      if (limpio !== n.data) n.data = limpio
    }
  })
  const ruta = join(SALIDA, 'capturas', `${nombre}.jpg`)
  if (lugar) await p.locator(lugar).first().screenshot({ path: ruta, type: 'jpeg', quality: 82 })
  else await p.screenshot({ path: ruta, type: 'jpeg', quality: 82, fullPage: completa })
  return `data:image/jpeg;base64,${readFileSync(ruta).toString('base64')}`
}

/** El menú del puesto, tal como lo pinta la barra: grupos en orden, con sus pantallas. */
const leerMenu = (p) =>
  p.locator('nav[aria-label="Menú principal"]').first().evaluate((nav) => {
    const grupos = []
    for (const a of nav.querySelectorAll('a[href^="/"]')) {
      const g = a.closest('[data-grupo]')?.getAttribute('data-grupo') ?? ''
      // El nombre sin el globo de pendientes.
      const nombre = [...a.querySelectorAll('span')].map((s) => s.textContent.trim()).find((t) => t && !/^\d+\+?$|^!$/.test(t)) ?? a.textContent.trim()
      let grupo = grupos.find((x) => x.titulo === g)
      if (!grupo) grupos.push((grupo = { titulo: g, pantallas: [] }))
      if (!grupo.pantallas.some((x) => x.ruta === a.getAttribute('href'))) grupo.pantallas.push({ ruta: a.getAttribute('href'), nombre })
    }
    return grupos
  })

/** Título, «Para qué sirve» y botones del encabezado de la pantalla abierta. */
const leerPantalla = (p) =>
  p.evaluate(() => {
    const h1 = document.querySelector('main h1')
    const titulo = h1?.textContent.trim() ?? ''
    const boton = document.querySelector('main [data-ayuda]')
    const ayuda = boton ? document.getElementById(boton.getAttribute('aria-controls'))?.textContent.trim() ?? '' : ''
    const fila = h1?.closest('.justify-between')
    const acciones = fila && fila.lastElementChild !== fila.firstElementChild ? fila.lastElementChild : null
    const botones = acciones
      ? [...acciones.querySelectorAll('button, a')].map((b) => (b.getAttribute('aria-label') && !b.textContent.trim() ? b.getAttribute('aria-label') : b.textContent).trim().replace(/\s+/g, ' ')).filter(Boolean)
      : []
    return { titulo, ayuda, botones: [...new Set(botones)] }
  })

/** Lo que dice cada botón y enlace a la vista, para comprobar que los [[Botón]] del texto existen. */
const textosDeBotones = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll('button, a, [role="tab"], summary')]
      .map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' '))
      .filter(Boolean),
  )

let avisos = 0
for (const archivo of elegidos) {
  const puesto = (await import(pathToFileURL(join(AQUI, 'puestos', archivo)).href)).default
  const clave = archivo.replace('.mjs', '')
  console.log(`\n== ${puesto.titulo} (${puesto.cuenta})`)
  const sesion = await entrar(puesto.cuenta)
  const p = sesion.pagina
  await p.setViewportSize({ width: ANCHO, height: ALTO })
  const ir = async (ruta) => {
    // Con el build de producción, Next adelanta los enlaces a la vista y a veces deja uno abierto: la red no
    // llega a quedar quieta (pasó en Adquisiciones). Se espera un poco y basta con que la pantalla esté puesta.
    await p.goto(new URL(ruta, p.url()).href, { waitUntil: 'load' })
    await p.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
    await p.locator('h1').first().waitFor()
    await p.locator('main [aria-busy="true"]').first().waitFor({ state: 'detached' }).catch(() => {})
    await p.waitForTimeout(600)
  }

  const vistos = new Set()
  const anotar = async () => (await textosDeBotones(p)).forEach((t) => vistos.add(t.toLowerCase()))

  await ir('/')
  await anotar()
  // `soloRutas`: el manual de algo que no es un puesto (Garantías) muestra solo esas pantallas.
  const menu = (await leerMenu(p))
    .map((g) => ({ ...g, pantallas: g.pantallas.filter((x) => x.ruta !== '/' && (!puesto.soloRutas || puesto.soloRutas.includes(x.ruta))) }))
    .filter((g) => g.pantallas.length)
  const dashboard = puesto.sinDashboard ? null : await foto(p, `${clave}-dashboard`)

  // Cada tarea paso a paso, con su captura armada a mano (abrir una ventana, elegir algo).
  const tareas = []
  for (const [i, t] of (puesto.tareas ?? []).entries()) {
    let imagen = null
    if (t.captura?.cuenta && t.captura.cuenta !== puesto.cuenta) {
      // Una tarea de otro puesto (Garantías la hacen Ventas, Administración y Calidad).
      const otra = await entrar(t.captura.cuenta)
      await otra.pagina.setViewportSize({ width: ANCHO, height: ALTO })
      await otra.ir(t.captura.ruta)
      await otra.pagina.waitForTimeout(600)
      ;(await textosDeBotones(otra.pagina)).forEach((x) => vistos.add(x.toLowerCase()))
      if (t.captura.antes) await t.captura.antes(otra.pagina)
      ;(await textosDeBotones(otra.pagina)).forEach((x) => vistos.add(x.toLowerCase()))
      imagen = await foto(otra.pagina, `${clave}-tarea-${i + 1}`, { lugar: t.captura.lugar })
      await otra.contexto.close()
    } else if (t.captura) {
      await ir(t.captura.ruta)
      await anotar()
      if (t.captura.antes) await t.captura.antes(p)
      await anotar()
      imagen = await foto(p, `${clave}-tarea-${i + 1}`, { lugar: t.captura.lugar })
      await p.keyboard.press('Escape').catch(() => {})
    }
    tareas.push({ ...t, imagen })
  }

  // Todas las pantallas del menú, una por una. Las del grupo Reportar van aparte, igual para todos;
  // en el menú de Gerencia y de SSOMA son pantallas de su trabajo y salen con las demás.
  const comunes = ['/ssoma', '/averias']
  const pantallas = []
  for (const grupo of menu) {
    for (const x of grupo.pantallas) {
      if ((comunes.includes(x.ruta) && grupo.titulo === 'Reportar' && !puesto.soloRutas?.includes(x.ruta)) || (puesto.omitir ?? []).includes(x.ruta)) continue
      await ir(x.ruta)
      const datos = await leerPantalla(p)
      await anotar()
      if (puesto.pantallas?.[x.ruta]?.antes) await puesto.pantallas[x.ruta].antes(p)
      const imagen = await foto(p, `${clave}${x.ruta.replace(/[^a-z0-9]+/gi, '-')}`)
      pantallas.push({ ...x, grupo: grupo.titulo, ...datos, titulo: datos.titulo || x.nombre, nota: puesto.pantallas?.[x.ruta]?.nota, imagen })
      console.log(`   ${x.ruta}: «${datos.titulo}»${datos.ayuda ? '' : ' (sin «i»)'} ${datos.botones.length} botones`)
    }
  }
  let averias = null
  if (!puesto.sinReportar && menu.some((g) => g.pantallas.some((x) => x.ruta === '/averias'))) {
    await ir('/averias')
    averias = await foto(p, `${clave}-averias`)
  }
  // Cada [[Botón]] de las tareas tiene que estar en alguna pantalla que se recorrió.
  // `botonesSinVer`: los que el banco no muestra hoy (no hay nada por autorizar), con el porqué en el puesto.
  const escritos = [...(puesto.tareas ?? []).flatMap((t) => [t.titulo, t.cuando ?? '', ...t.pasos]), ...(puesto.secciones ?? []).flatMap((x) => [...(x.parrafos ?? []), ...(x.pasos ?? [])])].join('\n')
  for (const [, b] of escritos.matchAll(/\[\[(.+?)\]\]/g)) {
    const buscado = b.toLowerCase()
    if (!(puesto.botonesSinVer ?? []).includes(b) && ![...vistos].some((t) => t.includes(buscado))) {
      avisos++
      console.warn(`   ⚠ «${b}» no aparece como botón en las pantallas recorridas`)
    }
  }
  const navegador = sesion.contexto.browser()
  await sesion.contexto.close()

  const html = plantilla({ puesto, menu, dashboard, tareas, pantallas, averias })
  const rutaHtml = join(SALIDA, `${puesto.archivo}.html`)
  writeFileSync(rutaHtml, html)
  // El mismo Chromium de las capturas, en una página aparte: solo abre el HTML del disco.
  const hoja = await navegador.newPage()
  await hoja.goto(pathToFileURL(rutaHtml).href, { waitUntil: 'load' })
  await hoja.pdf({
    path: join(SALIDA, `${puesto.archivo}.pdf`),
    format: 'A4',
    printBackground: true,
    margin: { top: '14mm', bottom: '16mm', left: '14mm', right: '14mm' },
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font:7.5px Arial,sans-serif;color:#5b6472;padding:0 14mm;display:flex;justify-content:space-between"><span>METAL WORK PERÚ · Manual de uso · ${puesto.titulo} · Uso interno</span><span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
  })
  await hoja.close()
  console.log(`   → ${puesto.archivo}.pdf`)
}
await cerrar()
if (avisos) {
  console.error(`\n${avisos} botones del texto no se encontraron: revisa el texto o la captura que abre su ventana.`)
  process.exit(1)
}
