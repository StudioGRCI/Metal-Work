/**
 * Clic real sobre los dos requerimientos y la revisión por insumo, con la
 * cuenta de cada puesto (nunca ADMIN):
 *
 *   1. Requerimientos solo elige Acabados, Almacén, Maestranza, Mantenimiento o
 *      Producción y registra un RQ de operación con tres insumos; le llega a
 *      Almacén.
 *   2. La administradora tiene su grupo en el menú y registra un RQA para un
 *      área de oficina; no puede elegir Maestranza.
 *   3. Almacén revisa cada insumo: del RQ tiene el primero completo, la mitad
 *      del segundo y nada del tercero; del RQA, el primero completo.
 *   4. Logística ve «Generar OC» solo en el RQ de operación: lo lleva a «Por
 *      comprar» con lo que falta ya marcado (el insumo completo no está, y el
 *      segundo va por la mitad que falta). En el RQA no tiene botones, no lo ve
 *      en «Por comprar» y no le llega su aviso.
 *   5. La administradora entra igual al RQA, registra al proveedor en la base de
 *      Administración (decisión D6) y genera la OC con lo que falta: queda en
 *      compra. En el RQ de operación no tiene botones.
 *
 * Desde #105 y #128 la OC se arma en «Por comprar», que junta insumos de varios
 * RQ: eso tiene su recorrido aparte, `probar-oc-de-varios-rq.mjs`.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111) y los correos
 * REQUERIMIENTOS, ADMINISTRACION, ALMACEN y LOGISTICA si no son
 * `*.local@metalwork.test`.
 */
import { mkdirSync } from 'node:fs'

import { chromium } from 'playwright-core'

import { escribirCodigo } from './campo-codigo.mjs'
import { REGISTRAR_RQ } from './pedido-de-area.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  requerimientos: process.env.REQUERIMIENTOS ?? 'requerimientos.local@metalwork.test',
  administracion: process.env.ADMINISTRACION ?? 'administracion.local@metalwork.test',
  almacen: process.env.ALMACEN ?? 'almacen.local@metalwork.test',
  logistica: process.env.LOGISTICA ?? 'logistica.local@metalwork.test',
}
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

/**
 * La red quieta, sin colgarse: con Next 16 una precarga del menú puede quedar
 * «abierta» para siempre en Playwright y `networkidle` no llega nunca.
 */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load' })
  await quieta(pagina)
}

/** Un RUC inventado, con su dígito verificador. */
function rucDePrueba(sello) {
  const diez = `20${sello.padStart(8, '9')}`
  const suma = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2].reduce((s, peso, i) => s + peso * Number(diez[i]), 0)
  return `${diez}${(11 - (suma % 11)) % 10}`
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

/** Los títulos de grupo del menú y, por grupo, sus entradas. */
async function menu(pagina) {
  return pagina.locator('nav[aria-label="Menú principal"] > div').evaluateAll((divs) =>
    divs.map((d) => ({ grupo: d.dataset.grupo, items: [...d.querySelectorAll('a')].map((a) => a.textContent?.trim()) })),
  )
}

const texto = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const opciones = async (select) => (await select.locator('option:not([disabled])').allInnerTexts()).map((t) => t.trim())

/** Llena el formulario del requerimiento abierto y lo manda; devuelve el número que dice el aviso. */
async function registrar(pagina, { area, codigo, justificacion, insumos }) {
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.locator('#rq-area').selectOption({ label: area })
  await escribirCodigo(ventana.locator('#rq-codigo'), codigo)
  await ventana.locator('#rq-justificacion').fill(justificacion)
  for (const [i, [descripcion, cantidad]] of insumos.entries()) {
    if (i > 0) await ventana.getByRole('button', { name: 'Agregar insumo' }).click()
    // Desde #98 cada insumo se elige del catálogo de Almacén; los del recorrido
    // son inventados, así que se piden como material nuevo.
    // En el de Administración el nuevo es un insumo de oficina, con su tipo
    // (entrega 3 de las observaciones de Administración, pedido 24).
    await ventana.getByRole('button', { name: /Pedirlo como material nuevo|Registrarlo como insumo nuevo/ }).last().click()
    await ventana.locator('[id^="rq-desc-"]').nth(i).fill(descripcion)
    await ventana.locator('[id^="rq-cant-"]').nth(i).fill(String(cantidad))
    if (await ventana.locator('[id^="rq-tipo-"]').nth(i).count()) await ventana.locator('[id^="rq-tipo-"]').nth(i).selectOption('MAT')
    await ventana.locator('[id^="rq-cat-"]').nth(i).selectOption({ index: 1 })
  }
  await ventana.getByRole('button', { name: REGISTRAR_RQ }).click()
  await pagina.locator('[role="status"]').filter({ hasText: /\S/ }).first().waitFor({ timeout: 20000 })
  const aviso = await pagina.locator('[role="status"]').filter({ hasText: /\S/ }).first().innerText()
  return { aviso, numero: (aviso.match(/RQA?-\d{4}-\d{4}/) ?? [''])[0] }
}

/** «Revisar stock»: una cantidad por insumo, en orden. */
async function revisarStock(pagina, fila, cantidades, nota) {
  await fila.getByRole('button', { name: 'Revisar stock' }).click()
  const v = pagina.locator('[role="dialog"]')
  for (const [i, c] of cantidades.entries()) await v.locator('input[type="number"]').nth(i).fill(String(c))
  if (nota) await v.locator('textarea[name="nota"]').fill(nota)
  const resumen = await v.locator('[role="status"]').innerText()
  await v.getByRole('button', { name: 'Guardar la revisión' }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 })
  await pagina.waitForTimeout(800)
  return resumen
}

const sello = Date.now().toString().slice(-6)
const codigo = `PLA_SR_O4_1_26/${sello.slice(-2)}`
let rq = ''
let rqa = ''

// ------------------------------------------------ 1. Requerimientos: el RQ de operación
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.requerimientos)
  await ir(pagina, '/requerimientos')
  comprobar((await pagina.locator('nav[aria-label="Requerimiento"] [aria-current="page"]').innerText()).startsWith('Planta'),
    'Requerimientos abre en la pestaña «Planta»')
  await pagina.getByRole('button', { name: 'Nuevo requerimiento', exact: true }).click()
  const ventana = pagina.locator('[role="dialog"]')
  comprobar((await ventana.locator('#rq-tipo').count()) === 0, 'no elige el tipo: el suyo es el de operación')
  const areas = await opciones(ventana.locator('#rq-area'))
  // Mantenimiento pide por el de operación desde la migración 20261126996000.
  comprobar(areas.join(',') === 'Acabados,Almacén,Maestranza,Mantenimiento,Producción', `solo las cinco áreas de operación: ${areas.join(', ')}`)
  const r = await registrar(pagina, {
    area: 'Maestranza',
    codigo,
    justificacion: 'Armado del chasis de la plataforma del banco.',
    insumos: [[`Disco de corte ${sello}`, 5], [`Electrodo 1/8 ${sello}`, 4], [`Plancha LAF 2 mm ${sello}`, 2]],
  })
  rq = r.numero
  comprobar(/^RQ-/.test(rq) && r.aviso.includes('Almacén'), `registrado y mandado a Almacén: «${r.aviso}»`)
  comprobar(errores.length === 0, `sin errores de consola como Requerimientos ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. La administradora: el RQA
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.administracion)
  const m = await menu(pagina)
  // Desde la entrega 3 de las observaciones de Administración (pedido 22), lo
  // de su oficina y lo de la planta van en dos apartados.
  const grupo = m.find((g) => g.grupo === 'Compras de oficina')
  comprobar(
    grupo && grupo.items.map((t) => t.replace(/\d+$/, '')).join(',') === 'RQ de oficina,Atención de requerimiento,OC de oficina,Mis órdenes de compra,Insumos de oficina,Proveedores de Administración',
    `su menú tiene las compras de oficina: ${JSON.stringify(grupo?.items)}`,
  )
  const planta = m.find((g) => g.grupo === 'Compras de planta')
  comprobar(planta && planta.items.map((t) => t.replace(/\d+$/, '')).join(',') === 'RQ de planta,OC de planta,Stock en almacén', `y aparte las de planta: ${JSON.stringify(planta?.items)}`)
  await ir(pagina, '/requerimientos')
  comprobar((await pagina.locator('nav[aria-label="Requerimiento"] [aria-current="page"]').innerText()).startsWith('Oficina'),
    'abre en la pestaña «Oficina»')
  await pagina.getByRole('button', { name: 'Nuevo requerimiento de Administración' }).click()
  const ventana = pagina.locator('[role="dialog"]')
  const areas = await opciones(ventana.locator('#rq-area'))
  comprobar(areas.includes('Recursos Humanos') && areas.includes('Servicios de apoyo') && areas.includes('Logística') && !areas.includes('Maestranza'),
    `áreas de oficina, sin Maestranza: ${areas.join(', ')}`)
  const r = await registrar(pagina, {
    area: 'Recursos Humanos',
    codigo: 'OFICINA',
    justificacion: 'Útiles para la oficina de RR. HH. del banco.',
    insumos: [[`Papel bond A4 ${sello}`, 3], [`Tóner de impresora ${sello}`, 2]],
  })
  rqa = r.numero
  comprobar(/^RQA-/.test(rqa), `RQA registrado con su serie: «${r.aviso}»`)
  await pagina.waitForTimeout(800)
  // Desde #128 cada RQ es una tarjeta (`data-rq`), no una fila.
  const fila = pagina.locator(`[data-rq="${rqa}"]`)
  comprobar((await texto(fila)).includes('Administración') && (await texto(fila)).includes('Por revisar'), 'la tarjeta dice Administración y «Por revisar»')
  comprobar((await pagina.locator(`[data-rq="${rq}"]`).count()) === 0, 'en su pestaña no aparece el RQ de operación')
  comprobar(errores.length === 0, `sin errores de consola como la administradora ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 3. Almacén revisa insumo por insumo
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen)
  const avisos = await ir(pagina, '/avisos').then(() => pagina.locator('body').innerText())
  comprobar(avisos.includes(`Requerimiento por revisar: ${rq}`) && avisos.includes(`Requerimiento por revisar: ${rqa}`), 'a Almacén le llegaron los dos')
  await ir(pagina, '/requerimientos/atencion')
  let fila = pagina.locator('tbody tr', { hasText: rq })
  const resumen = await revisarStock(pagina, fila, [5, 2, 0], 'De electrodo queda media caja')
  comprobar(resumen.includes('Se compran 2 de 3 insumos') && resumen.includes('Logística'), `la ventana avisa qué se compra: «${resumen}»`)
  fila = pagina.locator('tbody tr', { hasText: rq })
  // La ventana se cierra antes de que la fila se repinte: se espera el estado nuevo.
  await fila.filter({ hasText: 'Por comprar' }).first().waitFor({ timeout: 20000 }).catch(() => {})
  const t = await texto(fila)
  comprobar(t.includes('Por comprar'), 'el RQ queda «Por comprar»')
  comprobar(t.includes('Almacén lo tiene'), 'el disco: «Almacén lo tiene»')
  comprobar(t.includes('Almacén tiene 2 UND, se compran 2'), `el electrodo: tiene 2, se compran 2 (${t.slice(0, 260)})`)

  let filaA = pagina.locator('tbody tr', { hasText: rqa })
  const resumenA = await revisarStock(pagina, filaA, [3, 0])
  comprobar(resumenA.includes('la administradora'), `en el RQA, lo que falta va a la administradora: «${resumenA}»`)
  filaA = pagina.locator('tbody tr', { hasText: rqa })
  await filaA.filter({ hasText: 'Por comprar' }).first().waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await texto(filaA)).includes('Por comprar'), 'el RQA queda «Por comprar»')
  await pagina.screenshot({ path: `${CAPTURAS}/dos-rq-almacen.png`, fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola como Almacén ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 4. Logística: solo el de operación, solo lo que falta
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.logistica)
  const avisos = await ir(pagina, '/avisos').then(() => pagina.locator('body').innerText())
  comprobar(avisos.includes(`Requerimiento por comprar: ${rq}`), `a Logística le llegó ${rq} por comprar`)
  comprobar(!avisos.includes(rqa), `y no le llegó el ${rqa}`)
  await ir(pagina, '/requerimientos/atencion')
  const filaA = pagina.locator('tbody tr', { hasText: rqa })
  comprobar((await filaA.getByRole('button').count()) === 0 && (await filaA.getByRole('link', { name: 'Generar OC' }).count()) === 0, 'en el RQA no tiene botones')
  const fila = pagina.locator('tbody tr', { hasText: rq })
  comprobar((await fila.getByRole('button', { name: 'Lo estoy comprando' }).count()) === 1, 'en el RQ tiene «Lo estoy comprando»')
  const tf = await texto(fila)
  comprobar(tf.includes(`Disco de corte ${sello}`) && tf.includes('Almacén lo tiene'), 'la fila dice que el disco lo tiene Almacén')
  comprobar(tf.includes('Almacén tiene 2 UND, se compran 2'), 'y del electrodo, que Almacén tiene 2 y se compran 2')
  // «Generar OC» lleva a «Por comprar» con lo que falta de ese RQ ya marcado (#105 y #128).
  await fila.getByRole('link', { name: 'Generar OC' }).click()
  await pagina.waitForURL((u) => u.searchParams.get('vista') === 'comprar', { timeout: 30000 })
  const marca = (insumo, numero) => pagina.getByRole('checkbox', { name: `Marcar ${insumo} ${sello} del ${numero}` })
  await marca('Plancha LAF 2 mm', rq).waitFor({ timeout: 30000 })
  comprobar((await marca('Disco de corte', rq).count()) === 0, 'el disco que Almacén tiene no está por comprar')
  comprobar((await texto(pagina.locator('tbody tr').filter({ has: marca('Electrodo 1/8', rq) }))).endsWith(' 2 UND'), 'el electrodo, por los 2 que faltan')
  comprobar((await marca('Electrodo 1/8', rq).isChecked()) && (await marca('Plancha LAF 2 mm', rq).isChecked()), 'el electrodo y la plancha vienen marcados')
  comprobar(!(await texto(pagina.locator('main'))).includes(rqa), `el ${rqa} no está en lo que compra Logística`)
  await pagina.getByRole('button', { name: /^Generar OC · 2 insumos$/ }).click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.waitFor()
  const cantidades = await ventana.locator('[id^="ocd-cant-"]').evaluateAll((cs) => cs.map((c) => c.value))
  comprobar(cantidades.join(',') === '2,2' && !(await texto(ventana)).includes('Disco de corte'),
    `la orden trae lo que falta de cada uno, sin el disco (${cantidades.join(', ')})`)
  await pagina.screenshot({ path: `${CAPTURAS}/dos-rq-oc-logistica.png`, fullPage: true })
  await pagina.keyboard.press('Escape')
  comprobar(errores.length === 0, `sin errores de consola como Logística ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 5. La administradora compra lo suyo
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.administracion)
  const avisos = await ir(pagina, '/avisos').then(() => pagina.locator('body').innerText())
  comprobar(avisos.includes(`Requerimiento por comprar: ${rqa}`), `a la administradora le llegó ${rqa} por comprar`)
  await ir(pagina, '/requerimientos/atencion')
  const filaO = pagina.locator('tbody tr', { hasText: rq })
  comprobar((await filaO.getByRole('button').count()) === 0 && (await filaO.getByRole('link', { name: 'Generar OC' }).count()) === 0, 'en el RQ de operación no tiene botones')
  const fila = pagina.locator('tbody tr', { hasText: rqa })
  await fila.getByRole('link', { name: 'Generar OC' }).click()
  await pagina.waitForURL((u) => u.searchParams.get('vista') === 'comprar', { timeout: 30000 })
  const marca = (insumo) => pagina.getByRole('checkbox', { name: `Marcar ${insumo} ${sello} del ${rqa}` })
  await marca('Tóner de impresora').waitFor({ timeout: 30000 })
  comprobar((await marca('Papel bond A4').count()) === 0, 'el papel que Almacén tiene no está por comprar')
  comprobar(await marca('Tóner de impresora').isChecked(), 'el tóner viene marcado')
  await pagina.getByRole('button', { name: /^Generar OC · 1 insumo$/ }).click()
  const ventana = pagina.getByRole('dialog', { name: `Generar OC del ${rqa}` })
  await ventana.waitFor()
  // El proveedor de la OC de oficina sale de la base de Administración (decisión
  // D6), que la demo trae vacía: la administradora registra el suyo ahí mismo.
  const proveedor = `PROVEEDOR DE OFICINA ${sello} S.A.C.`
  await ventana.getByRole('button', { name: 'Nuevo', exact: true }).click()
  const alta = pagina.getByRole('dialog', { name: 'Nuevo proveedor de Administración' })
  await alta.locator('input[name="numero_documento"]').fill(rucDePrueba(sello))
  await alta.locator('input[name="razon_social"]').fill(proveedor)
  await alta.locator('button[type="submit"]').click()
  await alta.waitFor({ state: 'detached', timeout: 20000 })
  comprobar((await texto(ventana.locator('#ocd-proveedor'))).includes(proveedor), 'el proveedor nuevo queda elegido en la orden')
  comprobar((await ventana.locator('[id^="ocd-cant-"]').evaluateAll((cs) => cs.map((c) => c.value))).join(',') === '2', 'la orden trae los 2 tóneres que faltan, con su material puesto')
  await ventana.locator('[id^="ocd-precio-"]').first().fill('85')
  await ventana.getByRole('button', { name: 'Emitir orden de compra' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  await pagina.locator('[role="status"]').filter({ hasText: /\S/ }).first().waitFor({ timeout: 20000 })
  const aviso = await pagina.locator('[role="status"]').filter({ hasText: /\S/ }).first().innerText()
  const oc = (aviso.match(/OC-\d+-MW/) ?? [''])[0]
  comprobar(oc !== '', `la administradora emitió la OC del RQA: «${aviso}»`)
  await marca('Tóner de impresora').waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  comprobar((await marca('Tóner de impresora').count()) === 0, 'y el tóner sale de «Por comprar»')
  await ir(pagina, '/requerimientos/atencion')
  const t = await texto(pagina.locator('tbody tr', { hasText: rqa }))
  comprobar(t.includes('En compra') && t.includes(oc), `el RQA queda «En compra» con la ${oc}`)
  comprobar((await pagina.locator('tbody tr', { hasText: rqa }).getByRole('link', { name: 'Generar OC' }).count()) === 0, 'ya no queda nada por comprar')
  await pagina.screenshot({ path: `${CAPTURAS}/dos-rq-administradora.png`, fullPage: true })
  await ir(pagina, '/compras/ordenes')
  comprobar((await pagina.locator('tbody tr', { hasText: oc }).count()) >= 1, `la ${oc} aparece en sus órdenes de compra`)
  comprobar(errores.length === 0, `sin errores de consola como la administradora ${errores.join(' | ')}`)
  await contexto.close()
}

await navegador.close()
if (fallas.length > 0) {
  console.error(`\n${fallas.length} comprobación(es) fallaron.`)
  process.exit(1)
}
console.log('\nTodo bien: los dos requerimientos y la revisión por insumo, con clic real.')
