// Prueba con clic real la base de insumos de oficina (observaciones de
// Administración, entrega 3, pedido 24): con la cuenta de Administración da de
// alta un insumo nuevo, que la base codifica ADM-<TIPO>-<CAT>-<NNN>; lo saca de
// la base y lo vuelve a sumar del catálogo. Después del clic consulta la base.
// Con la cuenta de Logística comprueba que la consulta sin los botones. El RQ
// de Administración con un insumo nuevo lo prueba probar-dos-requerimientos.mjs.
//
//   BANCO_CLAVE=… node herramientas/banco/probar-insumos-de-oficina.mjs
//
// Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo), BANCO_CHROMIUM y, si el Postgres del
// banco no está en /tmp:5433, PGHOST, PGPORT y PGUSER.
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'

import { abrir } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const BD = process.env.BANCO_BASE ?? 'mw_demo'
if (!CLAVE) throw new Error('Falta BANCO_CLAVE.')

const sql = (consulta) =>
  execFileSync(
    'psql',
    ['-h', process.env.PGHOST ?? '/tmp', '-p', process.env.PGPORT ?? '5433', '-U', process.env.PGUSER ?? 'postgres', '-d', BD, '-Atc', consulta],
    { encoding: 'utf8' },
  ).trim()

let fallas = 0
const afirmar = (condicion, mensaje) => {
  console.log(`${condicion ? 'ok   ' : 'FALLA'} ${mensaje}`)
  if (!condicion) fallas++
}

const navegador = await chromium.launch({ executablePath: process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function entrar(correo) {
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }), pagina.click('button[type="submit"]')])
  return pagina
}

const marca = `PRUEBA BANCO ${Date.now().toString(36).toUpperCase()}`

// 1. Alta de un insumo nuevo.
const adm = await entrar('administracion.local@metalwork.test')
await abrir(adm, `${BASE}/requerimientos/insumos-de-oficina`)
const antes = Number(sql('select count(*) from materiales where de_oficina'))
afirmar((await adm.locator('tbody tr[data-insumo-de-oficina]').count()) > 0, 'Administración ve su base de insumos')
await adm.click('[data-nuevo-insumo-de-oficina]')
const ventana = adm.locator('[data-formulario-insumo-de-oficina]')
await ventana.locator('#io-descripcion').fill(`${marca} RESALTADOR`)
await ventana.locator('#io-tipo').selectOption('UTL')
await ventana.locator('#io-categoria').selectOption({ label: 'Papelería' })
await ventana.locator('#io-unidad').selectOption({ index: 1 })
await ventana.locator('button[type="submit"]').click()
await adm.locator('p[role="status"]', { hasText: 'quedó en tu base con el código' }).waitFor({ timeout: 20000 })
const codigo = sql(`select codigo from materiales where descripcion = '${marca} RESALTADOR'`)
afirmar(/^ADM-UTL-PAP-\d{3}$/.test(codigo), `el insumo nuevo tiene su código ADM (${codigo})`)
afirmar(Number(sql('select count(*) from materiales where de_oficina')) === antes + 1, 'la base suma uno')
await adm.locator(`tr[data-insumo-de-oficina="${codigo}"]`).waitFor({ timeout: 20000 })

// 2. Sacarlo de la base y volver a sumarlo del catálogo.
await adm.locator(`tr[data-insumo-de-oficina="${codigo}"] [data-sacar-insumo-de-oficina]`).click()
// Pregunta antes, con el nombre del insumo.
const pregunta = adm.getByRole('dialog')
await pregunta.waitFor({ timeout: 10000 })
afirmar((await pregunta.textContent()).includes(`${marca} RESALTADOR`), 'sacarlo pregunta antes y dice cuál')
await pregunta.getByRole('button', { name: 'Sí, sacar' }).click()
await adm.locator(`tr[data-insumo-de-oficina="${codigo}"]`).waitFor({ state: 'detached', timeout: 20000 })
await adm.locator('p[role="status"]', { hasText: 'salió de tu base' }).waitFor({ timeout: 20000 })
afirmar(await adm.locator('p[role="status"]', { hasText: 'salió de tu base' }).evaluate((p) => p === document.activeElement), 'sacarlo lo dice arriba y deja ahí el cursor')
afirmar(sql(`select de_oficina from materiales where codigo = '${codigo}'`) === 'f', 'sacarlo quita la marca y el material sigue en el catálogo')
await adm.click('[data-sumar-del-catalogo]')
const sumar = adm.locator('[data-formulario-sumar-insumo]')
await sumar.locator('#io-material').click()
await adm.keyboard.type(marca)
await adm.getByRole('option', { name: new RegExp(marca) }).first().click()
await sumar.locator('button[type="submit"]').click()
await adm.locator('p[role="status"]', { hasText: 'quedó en tu base de insumos' }).waitFor({ timeout: 20000 })
afirmar(sql(`select de_oficina from materiales where codigo = '${codigo}'`) === 't', 'sumarlo del catálogo le pone la marca otra vez')

// 3. Logística no abre la pantalla.
const log = await entrar('logistica.local@metalwork.test')
await abrir(log, `${BASE}/requerimientos/insumos-de-oficina`)
afirmar(!log.url().includes('/requerimientos/insumos-de-oficina') || (await log.locator('[data-nuevo-insumo-de-oficina]').count()) === 0, 'Logística la consulta sin «Nuevo insumo» (la base le niega el alta)')

await navegador.close()
console.log(fallas ? `${fallas} fallas` : 'todo bien')
process.exit(fallas ? 1 : 0)
