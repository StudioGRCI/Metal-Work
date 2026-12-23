/**
 * La imagen del diseño de cada código interno (migración 20261231100000), con
 * clic real y la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. El Tramitador entra a «Diseños por código» desde su menú: una tarjeta por
 *      código que da la base. En uno sin imagen elige un PNG sin fondo y toca
 *      tres veces «Guardar la imagen»: queda una, a su nombre, en JPEG y con el
 *      fondo blanco (sin él, las líneas negras salían sobre negro).
 *      El cuadro baja una copia achicada, que el navegador guarda; la grande,
 *      la entera.
 *   2. La cambia: la anterior queda en el registro y en Storage. Otra pestaña
 *      abierta de antes no la pisa: dice que la imagen cambió. Al tocar «Cambiar»,
 *      «Quitar» o «No», el cursor queda dentro de la ventana.
 *   3. Elegir una y «Cancelar» la quita de Storage; un PDF no entra y deja elegir
 *      otra. «Quitar la imagen» deja el código sin imagen y las dos en el
 *      registro; si se pierde la respuesta, la ventana lo dice.
 *   4. «Sin imagen (N)» y «Con imagen (N)» cuentan lo que dice la base, y busca
 *      por la placa y por el cliente.
 *   5. Desde la documentación de una unidad también se pone.
 *   6. Gerencia (lista y ficha del código), Administración (documentación),
 *      Diseño (Planos y su ficha), Almacén y Supervisión (seguimiento) y
 *      Contabilidad (documentación) la ven cargada, sin «Cambiar» ni «Quitar».
 *   7. Portería y Gerencia no entran a «Diseños por código», y a Portería el
 *      enlace de la imagen no se la da, tampoco en el navegador donde la abrió
 *      Gerencia.
 *   8. Capturas en 390 y 1440; en 390 nada se sale de costado.
 *
 * Deja en el banco dos códigos con su imagen y las anteriores en el registro:
 * una imagen no se borra. Solo en la base del banco.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE,
 * DIBUJOS (carpeta con furgon.png, plataforma.png y volquete.png, PNG sin fondo).
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const DIBUJOS = process.env.DIBUJOS ?? '/tmp/banco/dibujos'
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

// Dos unidades con placa y cliente cuyo código todavía no tuvo imagen.
const unidades = await consulta(
  `select u.id, public.normalizar_codigo_interno(u.codigo_interno) as codigo, u.placa, c.razon_social as cliente
     from public.unidades u join public.clientes c on c.id = u.cliente_id
    where u.activo and u.codigo_interno is not null and u.placa is not null
      and not exists (select 1 from public.codigo_imagenes i where i.codigo_interno = public.normalizar_codigo_interno(u.codigo_interno) and i.quitada_en is null)
    order by u.creado_en desc, u.codigo_interno limit 2`,
)
if (unidades.length < 2) throw new Error('El banco no tiene dos unidades con código y sin imagen: rehazlo con preparar.sh.')
const [una, otra] = unidades
const [tramitador] = await consulta(`select id from public.usuarios where correo = 'tramitador.local@metalwork.test'`)
const [{ todos }] = await consulta(`select count(*)::int as todos from public.codigos_que_llevan_imagen()`)
console.log(`Códigos: ${una.codigo} y ${otra.codigo}, de ${todos}`)

// Solo las de esta corrida: las de otra siguen en el registro.
const [{ ahora }] = await consulta(`select now() as ahora`)
const imagenesDe = (codigo) =>
  consulta(
    `select ruta, mime_type, subida_por, quitada_en, quitada_por from public.codigo_imagenes
      where codigo_interno = $1 and subida_en >= $2 order by subida_en, creado_en`,
    [codigo, ahora],
  )
const vigenteDe = async (codigo) => (await imagenesDe(codigo)).filter((i) => i.quitada_en === null)
const enStorage = async (ruta) => (await consulta(`select count(*)::int n from storage.objects where bucket_id = 'imagenes-codigo' and name = $1`, [ruta]))[0].n
const sueltas = async () =>
  (
    await consulta(
      `select count(*)::int n from storage.objects o where o.bucket_id = 'imagenes-codigo'
          and not exists (select 1 from public.codigo_imagenes i where i.ruta = o.name)`,
    )
  )[0].n

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(cuenta, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${cuenta}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${cuenta}`)
  return { pagina, contexto, errores }
}
const ir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
const capturar = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, nombre) })
const tarjeta = (pagina, codigo) => pagina.locator(`li[data-codigo="${codigo}"]`)
const cuadro = (pagina, codigo) => tarjeta(pagina, codigo).locator('[data-imagen-codigo]')
const ventana = (pagina, codigo) => pagina.getByRole('dialog', { name: codigo })
const cargada = async (loc) => {
  await loc.scrollIntoViewIfNeeded()
  for (let i = 0; i < 40; i++) {
    if (await loc.evaluate((img) => img.complete && img.naturalWidth > 0)) return true
    await new Promise((r) => setTimeout(r, 100))
  }
  return false
}
const ancho = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth)

async function elegir(pagina, codigo, archivo) {
  await ventana(pagina, codigo).locator('input[type="file"]:not([capture])').setInputFiles(join(DIBUJOS, archivo))
  const guardar = ventana(pagina, codigo).getByRole('button', { name: 'Guardar la imagen' })
  await guardar.waitFor({ timeout: 30000 })
  for (let i = 0; i < 150 && (await guardar.isDisabled()); i++) await pagina.waitForTimeout(100)
  return guardar
}
const seCierra = (pagina, codigo) => ventana(pagina, codigo).waitFor({ state: 'detached', timeout: 20000 })

/** Los colores de la esquina de la imagen, leídos de sus bytes. */
async function esquina(pagina, src) {
  const r = await fetch(src)
  const datos = `data:${r.headers.get('content-type')};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`
  return pagina.evaluate(async (d) => {
    const img = new Image()
    img.src = d
    await img.decode()
    const lienzo = document.createElement('canvas')
    lienzo.width = img.naturalWidth
    lienzo.height = img.naturalHeight
    const c = lienzo.getContext('2d')
    c.drawImage(img, 0, 0)
    return { color: [...c.getImageData(4, 4, 1, 1).data].slice(0, 3), lado: Math.max(img.naturalWidth, img.naturalHeight) }
  }, datos)
}

const suelto = await sueltas()
/** El enlace de la copia chica de la imagen, para pedirlo con otra cuenta. */
let enlaceDeUna = ''

// ============================================ 1 a 5. El Tramitador
{
  const { pagina, contexto, errores } = await entrar('tramitador')
  await ir(pagina, '/tramites')
  await pagina.getByRole('link', { name: 'Diseños por código' }).first().click()
  await pagina.getByRole('heading', { level: 1, name: 'Diseños por código' }).waitFor({ timeout: 20000 })
  await pagina.locator('li[data-codigo]').first().waitFor()
  comprobar((await pagina.locator('li[data-codigo]').count()) === Math.min(todos, 24), `entra desde su menú y ve una tarjeta por código (${todos})`)
  comprobar((await cuadro(pagina, una.codigo).getAttribute('aria-label')) === `Poner la imagen del diseño de ${una.codigo}`, 'el cuadro sin imagen dice qué hace')

  // Otra pestaña, abierta de antes: más abajo se comprueba que no pisa nada.
  const vieja = esperarReactAlNavegar(await contexto.newPage())
  await ir(vieja, '/tramites/disenos')

  await cuadro(pagina, una.codigo).click()
  await ventana(pagina, una.codigo).waitFor()
  const guardar = await elegir(pagina, una.codigo, 'furgon.png')
  await capturar(pagina, 'poner-1440.png')
  await guardar.evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  await seCierra(pagina, una.codigo)
  const img = tarjeta(pagina, una.codigo).locator('[data-imagen-codigo="con"] img')
  await img.waitFor({ timeout: 15000 })
  let filas = await imagenesDe(una.codigo)
  comprobar(filas.length === 1 && filas[0].quitada_en === null && filas[0].subida_por === tramitador.id && filas[0].ruta.startsWith(`${tramitador.id}/`),
    `tres toques dejan una sola, vigente y a nombre del Tramitador (${filas.length})`)
  comprobar((await enStorage(filas[0].ruta)) === 1 && filas[0].mime_type === 'image/jpeg', 'el archivo está en Storage, en JPEG')
  comprobar(await cargada(img), 'la tarjeta la muestra')
  enlaceDeUna = await img.getAttribute('src')
  const chica = await pagina.request.get(`${BASE}${enlaceDeUna}`)
  const medidas = await img.evaluate((i) => Math.max(i.naturalWidth, i.naturalHeight))
  comprobar(
    chica.headers()['content-type'] === 'image/webp' && chica.headers()['cache-control'] === 'private, max-age=2592000, immutable' && medidas === 800,
    `el cuadro baja una copia de ${medidas} px y ${Math.round((await chica.body()).length / 1024)} KB, que el navegador guarda`,
  )
  comprobar((await pagina.locator('[data-dicho-de-imagen]').innerText()).includes(`Imagen guardada. ${una.codigo}`), 'el lector oye «Imagen guardada.»')

  // La pestaña vieja cree que no tiene imagen.
  await cuadro(vieja, una.codigo).click()
  await ventana(vieja, una.codigo).waitFor()
  await (await elegir(vieja, una.codigo, 'volquete.png')).click()
  const alerta = ventana(vieja, una.codigo).getByRole('alert').filter({ hasText: 'cambió' })
  await alerta.waitFor({ timeout: 15000 })
  comprobar((await alerta.innerText()).includes(`Mientras tanto la imagen de «${una.codigo}» cambió`), 'una pestaña de antes no la pisa: dice que cambió')
  comprobar((await vigenteDe(una.codigo))[0]?.ruta === filas[0].ruta, 'y la vigente sigue siendo la misma')
  await ventana(vieja, una.codigo).getByRole('button', { name: 'Cancelar' }).click()
  await seCierra(vieja, una.codigo)
  await vieja.close()

  // La cambia.
  await cuadro(pagina, una.codigo).click()
  await ventana(pagina, una.codigo).waitFor()
  comprobar(await cargada(ventana(pagina, una.codigo).locator('[data-foto-grande]')), 'la abre en grande')
  comprobar((await ventana(pagina, una.codigo).getByRole('link', { name: 'Abrir en su tamaño' }).count()) === 1, 'con su enlace para verla en su tamaño')
  const grande = ventana(pagina, una.codigo).locator('[data-foto-grande]')
  const { color, lado } = await esquina(pagina, await grande.getAttribute('src'))
  comprobar(color.every((c) => c > 245), `el PNG sin fondo quedó con fondo blanco (${color.join(', ')})`)
  comprobar(lado === 2000, `y se guarda a 2000 px para leer sus cotas (${lado})`)
  await capturar(pagina, 'ver-1440.png')
  // El cursor no cae a la página al tocar un botón que desaparece.
  const cursor = () => ventana(pagina, una.codigo).evaluate((d) => (d.contains(document.activeElement) ? document.activeElement.textContent.trim().slice(0, 60) : 'fuera'))
  await ventana(pagina, una.codigo).locator('[data-quitar-foto]').click()
  comprobar((await cursor()).startsWith('¿Quitar la imagen?'), `al tocar «Quitar», el cursor va a la pregunta («${await cursor()}»)`)
  await ventana(pagina, una.codigo).getByRole('button', { name: 'No', exact: true }).click()
  comprobar((await cursor()) === 'Cambiar la imagen', `con «No», vuelve a «Cambiar la imagen» («${await cursor()}»)`)
  await ventana(pagina, una.codigo).locator('[data-cambiar-foto]').click()
  comprobar((await cursor()).startsWith('La imagen nueva'), `al tocar «Cambiar», va a donde se elige («${await cursor()}»)`)
  await (await elegir(pagina, una.codigo, 'volquete.png')).click()
  await seCierra(pagina, una.codigo)
  filas = await imagenesDe(una.codigo)
  comprobar(filas.length === 2 && filas[0].quitada_en !== null && filas[0].quitada_por === tramitador.id && filas[1].quitada_en === null && (await enStorage(filas[0].ruta)) === 1,
    'al cambiarla, la nueva queda vigente y la anterior en el registro y en Storage')

  // Un PDF no es una imagen: lo dice y deja elegir otra en su lugar. Elegir y cancelar.
  await cuadro(pagina, otra.codigo).click()
  await ventana(pagina, otra.codigo).waitFor()
  await ventana(pagina, otra.codigo)
    .locator('input[type="file"]:not([capture])')
    .setInputFiles({ name: 'plano.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
  comprobar(await ventana(pagina, otra.codigo).getByText('No es una imagen').isVisible(), 'un PDF no entra, y lo dice')
  await elegir(pagina, otra.codigo, 'plataforma.png')
  await ventana(pagina, otra.codigo).getByRole('button', { name: 'Cancelar' }).click()
  await seCierra(pagina, otra.codigo)
  let quedan = -1
  for (let i = 0; i < 30 && quedan !== suelto; i++) {
    await pagina.waitForTimeout(200)
    quedan = await sueltas()
  }
  comprobar(quedan === suelto && (await imagenesDe(otra.codigo)).every((f) => f.quitada_en), 'elegir y cancelar no deja nada suelto ni puesto')

  // La quita.
  await cuadro(pagina, una.codigo).click()
  await ventana(pagina, una.codigo).locator('[data-quitar-foto]').click()
  await ventana(pagina, una.codigo).locator('[data-confirmar-quitar-foto]').click()
  await seCierra(pagina, una.codigo)
  await tarjeta(pagina, una.codigo).locator('[data-imagen-codigo="sin"]').waitFor({ timeout: 15000 })
  filas = await imagenesDe(una.codigo)
  comprobar(filas.length === 2 && filas.every((f) => f.quitada_en !== null), 'al quitarla el código queda sin imagen, y las dos en el registro')

  // Con «Sin imagen», la que recibe la suya sale del filtro, y se anuncia igual.
  await ir(pagina, '/tramites/disenos?ver=sin')
  const sinAntes = await pagina.locator('li[data-codigo]').count()
  await cuadro(pagina, una.codigo).click()
  await (await elegir(pagina, una.codigo, 'furgon.png')).click()
  await seCierra(pagina, una.codigo)
  await tarjeta(pagina, una.codigo).waitFor({ state: 'detached', timeout: 15000 })
  comprobar((await pagina.locator('li[data-codigo]').count()) === sinAntes - 1, 'con «Sin imagen», la que recibe la suya sale de la lista')
  comprobar((await pagina.locator('[data-dicho-de-imagen]').innerText()).includes(una.codigo), 'y el lector lo oye igual')

  // Desde la documentación de la unidad.
  await ir(pagina, `/tramites/documentacion/${otra.id}`)
  await pagina.locator('[data-imagen-codigo="sin"]').click()
  await (await elegir(pagina, otra.codigo, 'plataforma.png')).click()
  await seCierra(pagina, otra.codigo)
  await pagina.locator('[data-imagen-codigo="con"] img').waitFor({ timeout: 15000 })
  comprobar((await vigenteDe(otra.codigo)).length === 1, 'desde la documentación de la unidad también se pone')
  await capturar(pagina, 'documentacion-1440.png')

  // La quita y se pierde la respuesta: la ventana no queda en blanco.
  const perder = async (r) => {
    if (r.request().method() !== 'POST') return r.continue()
    await r.fetch()
    await r.abort()
  }
  await pagina.route('**/tramites/documentacion/**', perder)
  await pagina.locator('[data-imagen-codigo="con"]').click()
  await ventana(pagina, otra.codigo).locator('[data-quitar-foto]').click()
  await ventana(pagina, otra.codigo).locator('[data-confirmar-quitar-foto]').click()
  const yaNoEsta = ventana(pagina, otra.codigo).getByText('Esta imagen ya no está puesta')
  await yaNoEsta.waitFor({ timeout: 20000 })
  comprobar((await vigenteDe(otra.codigo)).length === 0, 'si se pierde la respuesta al quitarla, la ventana dice que ya no está')
  await pagina.unroute('**/tramites/documentacion/**', perder)
  await ventana(pagina, otra.codigo).getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await seCierra(pagina, otra.codigo)
  // El corte lo puso la prueba.
  errores.splice(0, errores.length, ...errores.filter((e) => !/ERR_FAILED|Failed to fetch/.test(e)))
  await pagina.locator('[data-imagen-codigo="sin"]').click()
  await (await elegir(pagina, otra.codigo, 'plataforma.png')).click()
  await seCierra(pagina, otra.codigo)
  comprobar((await vigenteDe(otra.codigo)).length === 1, 'y se vuelve a poner')

  // Los filtros y la búsqueda.
  const [cuentas] = await consulta(
    `select count(*)::int as todos, count(i.id)::int as con
       from public.codigos_que_llevan_imagen() as k(codigo) left join public.codigo_imagenes i on i.codigo_interno = k.codigo and i.quitada_en is null`,
  )
  await ir(pagina, '/tramites/disenos?ver=con')
  comprobar((await pagina.locator('li[data-codigo]').count()) === cuentas.con, `«Con imagen» lista ${cuentas.con}`)
  comprobar((await pagina.getByText(`Con imagen (${cuentas.con})`).count()) > 0 && (await pagina.getByText(`Sin imagen (${cuentas.todos - cuentas.con})`).count()) > 0, 'y los filtros llevan su cuenta')
  await ir(pagina, `/tramites/disenos?q=${encodeURIComponent(una.placa.replace('-', '').toLowerCase())}`)
  comprobar((await pagina.locator('li[data-codigo]').count()) === 1 && (await tarjeta(pagina, una.codigo).count()) === 1, 'busca por la placa, sin guion y en minúsculas')
  await ir(pagina, `/tramites/disenos?q=${encodeURIComponent(una.cliente.slice(0, 12))}`)
  comprobar((await tarjeta(pagina, una.codigo).count()) === 1, 'y por el cliente')
  await ir(pagina, '/tramites/disenos?q=zzzz')
  comprobar(await pagina.getByText('Ningún código con esta búsqueda o filtro').isVisible(), 'sin resultados, lo dice')
  await ir(pagina, '/tramites/disenos')
  await capturar(pagina, 'disenos-1440.png')
  // El rechazo de la pestaña vieja es de otra página: aquí no se cuenta.
  comprobar(errores.length === 0, `sin errores en la consola del Tramitador${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================ 8. En el teléfono
const telefono = async () => {
  const { pagina, contexto, errores } = await entrar('tramitador', CELULAR)
  await ir(pagina, '/tramites/disenos')
  comprobar((await ancho(pagina)) <= 390, `en 390 la galería no se sale de costado (${await ancho(pagina)} px)`)
  await capturar(pagina, 'disenos-390.png')
  await cuadro(pagina, una.codigo).click()
  await ventana(pagina, una.codigo).waitFor()
  await cargada(ventana(pagina, una.codigo).locator('[data-foto-grande]'))
  await capturar(pagina, 'ver-390.png')
  await ventana(pagina, una.codigo).locator('[data-cambiar-foto]').click()
  await capturar(pagina, 'cambiar-390.png')
  await ir(pagina, `/tramites/documentacion/${otra.id}`)
  comprobar((await ancho(pagina)) <= 390, `ni la ficha de la unidad (${await ancho(pagina)} px)`)
  const alto = await pagina.locator('[data-imagen-codigo]').evaluate((b) => b.getBoundingClientRect().height)
  comprobar(alto >= 44, `el cuadro de la ficha mide ${alto} px de alto: se toca con el dedo`)
  await capturar(pagina, 'documentacion-390.png')
  comprobar(errores.length === 0, `sin errores en la consola del teléfono${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}

// ============================================ 6. Los demás la ven, sin tocarla
const mira = async (cuenta, quien, lista, ficha, viewport = MONITOR) => {
  const { pagina, contexto, errores } = await entrar(cuenta, viewport)
  const lado = viewport.width
  if (lista) {
    await ir(pagina, lista)
    const mini = pagina.locator(`[data-codigo="${una.codigo}"] [data-miniatura-codigo] img`)
    comprobar((await mini.count()) === 1 && (await cargada(mini)), `${quien}: la ve en la fila de ${lista}`)
    comprobar((await ancho(pagina)) <= lado, `${quien}: la lista no se sale de costado (${await ancho(pagina)} px)`)
    await capturar(pagina, `${cuenta}-lista-${lado}.png`)
  }
  await ir(pagina, ficha)
  const cuadroDe = pagina.locator('[data-imagen-codigo="con"]')
  comprobar((await cuadroDe.count()) === 1 && (await cargada(cuadroDe.locator('img'))), `${quien}: la ve en ${ficha.split('?')[0]}`)
  comprobar((await ancho(pagina)) <= lado, `${quien}: la ficha no se sale de costado (${await ancho(pagina)} px)`)
  await capturar(pagina, `${cuenta}-ficha-${lado}.png`)
  await cuadroDe.click()
  const abierta = pagina.getByRole('dialog')
  comprobar(await cargada(abierta.locator('[data-foto-grande]')), `${quien}: la abre en grande`)
  comprobar((await abierta.locator('[data-cambiar-foto], [data-quitar-foto], input[type="file"]').count()) === 0, `${quien}: sin «Cambiar», «Quitar» ni dónde elegir`)
  comprobar(errores.length === 0, `${quien}: sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}
const noEntra = async (cuenta, quien, veLaImagen) => {
  const { pagina, contexto } = await entrar(cuenta)
  await ir(pagina, '/tramites/disenos')
  comprobar(pagina.url().includes('/sin-permiso'), `${quien} no entra a «Diseños por código» (${new URL(pagina.url()).pathname})`)
  const { status, tipo } = await pagina.evaluate(
    (r) => fetch(r, { cache: 'no-store' }).then((x) => ({ status: x.status, tipo: x.headers.get('content-type') })),
    enlaceDeUna,
  )
  comprobar(veLaImagen ? status === 200 && tipo === 'image/webp' : status === 404, `${quien}: el enlace de la imagen ${veLaImagen ? 'la abre' : 'no se la da'} (${status})`)
  await contexto.close()
}
const de = (ruta, codigo = una.codigo) => `${ruta}?codigo=${encodeURIComponent(codigo)}`
// De a dos: juntos cargaban el banco y las fotos tardaban más de lo que se espera.
for (const tanda of [
  [telefono, () => mira('gerencia', 'Gerencia', '/codigos-internos', de('/codigos-internos/detalle'))],
  [() => mira('diseno', 'Diseño', '/diseno/planos', de('/diseno/codigo')), () => mira('almacen', 'Almacén', '/seguimiento', de('/seguimiento/codigo'))],
  [() => mira('administracion', 'Administración', null, `/tramites/documentacion/${una.id}`), () => mira('sup.mtz', 'Supervisión', null, de('/seguimiento/codigo'))],
  [() => mira('gerencia', 'Gerencia en el teléfono', '/codigos-internos', de('/codigos-internos/detalle'), CELULAR), () => noEntra('gerencia', 'Gerencia', true)],
  [() => mira('diseno', 'Diseño en el teléfono', '/diseno/planos', de('/diseno/codigo'), CELULAR), () => noEntra('porteria', 'Portería', false)],
  [() => mira('contabilidad', 'Contabilidad', null, `/tramites/documentacion/${una.id}`)],
]) {
  await Promise.all(tanda.map((f) => f()))
}

// Lo que el navegador guardó con una cuenta no se le da a la que entra después en la misma computadora.
{
  const { pagina, contexto } = await entrar('gerencia')
  const pedir = () =>
    pagina.evaluate(async (r) => {
      const respuesta = await fetch(r)
      // La medida sale recién cuando se leyó la respuesta entera.
      await respuesta.arrayBuffer()
      await new Promise((listo) => setTimeout(listo, 100))
      const medida = performance.getEntriesByName(new URL(r, location.href).href).at(-1)
      return { status: respuesta.status, bajado: medida?.transferSize }
    }, enlaceDeUna)
  await pedir()
  const otraVez = await pedir()
  comprobar(otraVez.status === 200 && otraVez.bajado === 0, `con la misma cuenta, la segunda vez no se vuelve a bajar (${otraVez.bajado} bytes)`)
  await contexto.clearCookies()
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', 'porteria.local@metalwork.test')
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }), pagina.click('button[type="submit"]')])
  const { status } = await pedir()
  comprobar(status === 404, `si después entra Portería en el mismo navegador, no se la da (${status})`)
  await contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length) {
  console.log(`\n${fallas.length} cosa(s) fallan.`)
  process.exit(1)
}
console.log('\nTodo en orden.')
