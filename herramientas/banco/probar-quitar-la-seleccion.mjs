/**
 * Quitar la selección de un `SeleccionBuscable` con su × no pierde el foco.
 *
 * La × desaparece con la selección, y el navegador dejaba el foco en la página:
 * quien usa el teclado tenía que volver a recorrer la ventana desde el comienzo.
 * Ahora queda en el mismo campo, listo para elegir otra opción.
 *
 * En «Nueva OC directa» con la cuenta de Logística y en el filtro del kardex con
 * la de Almacén, a 1440 y a 390 px:
 *   1. Con el teclado: Tab hasta la ×, Enter o Espacio la quita, el foco queda
 *      en el campo y la lista no se abre sola.
 *   2. Desde ahí la flecha abre la lista y Enter elige; Tab sigue al campo de
 *      al lado, dentro de la ventana.
 *   3. Con la lista abierta, la × deja la lista abierta y el foco en su caja de
 *      búsqueda: se escribe y filtra.
 *   4. Con Enter sostenido, la × solo quita: no abre la lista ni elige otra cosa.
 *   5. Con el ratón o el dedo, el foco también queda en el campo.
 *
 * No registra nada. Variables: BANCO_CLAVE, BASE (http://localhost:3111),
 * CAPTURAS, BANCO_CHROMIUM, ANCHO (solo 1440 o solo 390).
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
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

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(puesto, ancho) {
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: ancho === 390 ? 844 : 900 },
    hasTouch: ancho === 390,
    isMobile: ancho === 390,
    deviceScaleFactor: 2,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  await pagina.goto(`${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await pagina.click('button[type="submit"]')
  await pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 })
  return { contexto, pagina }
}

/** Dónde está el foco, dicho como lo diría la persona. */
const foco = (pagina) =>
  pagina.evaluate(() => {
    const e = document.activeElement
    if (!e || e === document.body) return 'la página'
    return `${e.getAttribute('role') ?? e.tagName.toLowerCase()} «${e.id || e.getAttribute('aria-label') || e.textContent?.trim().slice(0, 30)}»`
  })
const enfocado = (localizador) => localizador.evaluate((e) => e === document.activeElement)

/** Las cuatro cosas de arriba sobre un campo; `donde` es la ventana o la página. */
async function recorrer(pagina, donde, campo, nombre, ancho) {
  const caja = campo.locator('xpath=..')
  const equis = caja.getByRole('button', { name: 'Quitar la selección' })
  const lista = caja.getByRole('listbox')
  const vacio = (await campo.innerText()).trim()
  const elegir = async () => {
    await campo.focus()
    await pagina.keyboard.press('ArrowDown')
    await lista.waitFor()
    await caja.getByRole('searchbox').and(pagina.locator(':focus')).waitFor()
    await pagina.keyboard.press('Enter')
    await equis.waitFor()
  }

  for (const [tecla, dicho] of [['Enter', 'Enter'], ['Space', 'Espacio']]) {
    await elegir()
    comprobar(await enfocado(campo), `${nombre}: al elegir, el foco vuelve al campo`)
    await pagina.keyboard.press('Tab')
    comprobar(await enfocado(equis), `${nombre}: Tab lleva a la ×`)
    await pagina.keyboard.press(tecla)
    await equis.waitFor({ state: 'detached' })
    comprobar((await campo.innerText()).trim() === vacio, `${nombre}: ${dicho} quita la selección`)
    comprobar(await enfocado(campo), `${nombre}: el foco queda en el campo (está en ${await foco(pagina)})`)
    comprobar(!(await lista.isVisible()), `${nombre}: la lista no se abre sola`)
  }
  await pagina.screenshot({ path: join(CAPTURAS, `quitar-la-seleccion-${nombre.replaceAll(' ', '-')}-${ancho}.png`) })

  await elegir()
  comprobar((await campo.innerText()).trim() !== vacio, `${nombre}: desde ahí, flecha y Enter eligen otra vez`)
  await pagina.keyboard.press('Tab')
  await pagina.keyboard.press('Enter')
  await equis.waitFor({ state: 'detached' })
  await pagina.keyboard.press('Tab')
  const sigue = await donde.evaluate((e) => e.contains(document.activeElement) && document.activeElement !== document.body)
  comprobar(sigue, `${nombre}: Tab sigue al control de al lado (${await foco(pagina)})`)

  await elegir()
  await campo.click()
  await lista.waitFor()
  const buscador = caja.getByRole('searchbox')
  await buscador.and(pagina.locator(':focus')).waitFor()
  const todas = await lista.getByRole('option').count()
  await pagina.keyboard.press('Shift+Tab')
  comprobar(await enfocado(equis), `${nombre}: con la lista abierta, Mayús+Tab lleva a la ×`)
  await pagina.keyboard.press('Enter')
  await equis.waitFor({ state: 'detached' })
  comprobar(await lista.isVisible(), `${nombre}: con la lista abierta, la × no la cierra`)
  comprobar(await enfocado(buscador), `${nombre}: y el foco queda en su caja de búsqueda (está en ${await foco(pagina)})`)
  await pagina.keyboard.type('zzz')
  comprobar((await lista.getByRole('option').count()) < todas, `${nombre}: lo que se escribe filtra`)
  await pagina.keyboard.press('Escape')
  await lista.waitFor({ state: 'detached' })
  comprobar(await enfocado(campo), `${nombre}: Escape cierra solo la lista`)

  // Con Enter sostenido: la repetición abría la lista y elegía la primera opción.
  for (const abierta of [false, true]) {
    await elegir()
    if (abierta) {
      await campo.click()
      await buscador.and(pagina.locator(':focus')).waitFor()
      await pagina.keyboard.press('Shift+Tab')
    } else await pagina.keyboard.press('Tab')
    for (let i = 0; i < 6; i++) {
      await pagina.keyboard.down('Enter')
      await pagina.waitForTimeout(60)
    }
    await pagina.keyboard.up('Enter')
    comprobar(
      (await campo.innerText()).trim() === vacio && (await lista.isVisible()) === abierta,
      `${nombre}: con Enter sostenido sobre la ×${abierta ? ', la lista abierta,' : ''} solo quita («${(await campo.innerText()).trim().slice(0, 40)}»)`,
    )
    if (abierta) await pagina.keyboard.press('Escape')
  }
  await campo.focus()
  for (let i = 0; i < 6; i++) {
    await pagina.keyboard.down('Enter')
    await pagina.waitForTimeout(60)
  }
  await pagina.keyboard.up('Enter')
  comprobar((await campo.innerText()).trim() === vacio && (await lista.isVisible()), `${nombre}: con Enter sostenido sobre el campo, abre la lista y no elige sola`)
  await pagina.keyboard.press('Escape')

  await elegir()
  if (ancho === 390) await equis.tap()
  else await equis.click()
  await equis.waitFor({ state: 'detached' })
  comprobar(await enfocado(campo), `${nombre}: con ${ancho === 390 ? 'el dedo' : 'el ratón'}, el foco también queda en el campo (está en ${await foco(pagina)})`)
  comprobar(!(await lista.isVisible()), `${nombre}: y la lista no se abre`)
}

for (const ancho of process.env.ANCHO ? [Number(process.env.ANCHO)] : [1440, 390]) {
  console.log(`\n${ancho} px`)
  const logistica = await entrar('logistica', ancho)
  await logistica.pagina.goto(`${BASE}/compras/ordenes`)
  await logistica.pagina.getByRole('button', { name: /Nueva OC directa/ }).click()
  const ventana = logistica.pagina.getByRole('dialog')
  await ventana.waitFor()
  await recorrer(logistica.pagina, ventana, ventana.locator('[id^="ocd-mat-"][role="combobox"]').first(), 'material de la OC', ancho)
  comprobar(await ventana.isVisible(), 'la ventana sigue abierta')
  await logistica.contexto.close()

  const almacen = await entrar('almacen', ancho)
  await almacen.pagina.goto(`${BASE}/almacen/kardex`)
  const filtro = almacen.pagina.locator('#k-material')
  await filtro.waitFor()
  await recorrer(almacen.pagina, almacen.pagina.locator('main'), filtro, 'filtro del kardex', ancho)
  await almacen.contexto.close()
}

await navegador.close()
if (fallas.length) {
  console.error(`\n${fallas.length} comprobación(es) fallaron.`)
  process.exit(1)
}
console.log('\nTodo bien.')
