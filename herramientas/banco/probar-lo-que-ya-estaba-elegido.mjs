/**
 * Lo que ya estaba elegido se queda al corregir otro dato (migración
 * 20270127110000), con clic real y la cuenta de cada puesto:
 *
 *   1. Administración corrige el modelo del vehículo de una OT cuyo responsable
 *      está de baja: la ventana lo trae puesto y dice que ya no se ofrece, y al
 *      guardar se queda. Antes la OT quedaba sin responsable, sin decirlo. En
 *      otra OT no se ofrece.
 *   2. Diseño corrige la cantidad de un material de la lista de un código que ya
 *      no está en el catálogo y que sale de un plano anulado: los dos se quedan.
 *      Antes había que cambiar el material, y el plano se perdía sin decirlo.
 *      Para agregar una línea ninguno de los dos se ofrece.
 *
 * Prepara lo que le falta a la demostración y deja las cuentas y el catálogo como
 * estaban. Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE
 * (mw_demo), PGHOST, PGPORT, PGUSER, CAPTURAS.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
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
/** Prepara la fila tal como quedaría, sin pasar por los disparadores: es el armado, no lo que se prueba. */
async function armar(sql, valores = []) {
  await base.query('begin')
  try {
      await base.query('set local session_replication_role = replica')
      const { rows } = await base.query(sql, valores)
      await base.query('commit')
      return rows
    } catch (e) {
      await base.query('rollback')
      throw e
    }
  }

  const fallas = []
  function comprobar(cond, texto) {
    console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
    if (!cond) fallas.push(texto)
  }
  const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

  const navegador = await chromium.launch({ executablePath: process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
  async function ir(pagina, ruta) {
    await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load', timeout: 60000 })
    await quieta(pagina)
  }
  async function entrar(cuenta, ancho = 1440, mas = {}) {
    const contexto = await navegador.newContext({ viewport: { width: ancho, height: 1000 }, timezoneId: 'America/Lima', locale: 'es-PE', ...mas })
    const pagina = await contexto.newPage()
    const errores = []
    pagina.on('console', (m) => m.type() === 'error' && errores.push(m.text()))
    pagina.on('pageerror', (e) => errores.push(e.message))
    await ir(pagina, '/ingresar')
    await pagina.fill('input[type="email"]', cuenta.includes('@') ? cuenta : `${cuenta}.local@metalwork.test`)
    await pagina.fill('input[type="password"]', CLAVE)
    await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }), pagina.click('button[type="submit"]')])
    return { pagina, contexto, errores }
  }
  const foto = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`) })
  // ------------------------------------------------ 1. El responsable de la OT
  console.log('\n1. El responsable de la OT')
  {
    const deBaja = await uno(
      `select id, btrim(concat_ws(' ', nombres, apellidos)) as nombre from public.usuarios where correo = 'ventas.local@metalwork.test'`,
    )
    const [ot, otra] = await consulta(
      `select o.id, o.numero, o.responsable_id, u.id as unidad, u.modelo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
        where o.estado in ('EN_PROCESO', 'PROGRAMADA', 'PAUSADA') and not exists (select 1 from public.ordenes_trabajo x where x.unidad_id = u.id and x.id <> o.id)
        order by o.numero limit 2`,
    )
    await armar('update public.ordenes_trabajo set responsable_id = $2 where id = $1', [ot.id, deBaja.id])
    await armar('update public.usuarios set activo = false where id = $1', [deBaja.id])
  try {
    const { pagina, contexto, errores } = await entrar('administracion')
    const ventana = pagina.getByRole('dialog')
    const abrir = async (id) => {
      await ir(pagina, `/ordenes/${id}?vista=resumen`)
      await pagina.getByRole('button', { name: 'Editar vehículo y responsable' }).click()
      await ventana.waitFor()
    }
    const puesto = () => ventana.locator('#resumen-responsable').evaluate((s) => s.selectedOptions[0]?.textContent ?? '').then(limpio)

    await abrir(ot.id)
    comprobar((await puesto()) === `${deBaja.nombre} · de baja`, `la ventana trae puesto al responsable, de baja (${await puesto()})`)
    comprobar(limpio(await ventana.innerText()).includes('Su cuenta está de baja: puedes dejarlo, pero si lo cambias ya no podrás volver a elegirlo.'), 'y lo dice junto al campo')
    await foto(pagina, '1-responsable-de-baja-1440')
    await ventana.locator('#resumen-responsable').selectOption({ index: 2 })
    comprobar(!limpio(await ventana.innerText()).includes('de baja: puedes dejarlo'), 'al elegir a otro, el aviso se va')
    await ventana.locator('#resumen-responsable').selectOption(deBaja.id)
    await ventana.locator('#resumen-modelo').fill('MODELO CORREGIDO')
    await ventana.locator('#resumen-motivo').fill('El modelo estaba mal escrito')
    await ventana.getByRole('button', { name: 'Guardar cambios' }).click()
    await ventana.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
    const quedo = () => uno('select o.responsable_id, u.modelo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = $1', [ot.id])
    let fila = await quedo()
    comprobar(fila.modelo === 'MODELO CORREGIDO' && fila.responsable_id === deBaja.id, 'al guardar cambia el modelo y el responsable se queda')

    await pagina.setViewportSize({ width: 390, height: 844 })
    await abrir(ot.id)
    await foto(pagina, '1-responsable-de-baja-390')
    comprobar(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'en el teléfono no se sale')
    await ventana.locator('#resumen-responsable').selectOption('')
    await ventana.locator('#resumen-motivo').fill('Ya no trabaja aquí')
    await ventana.getByRole('button', { name: 'Guardar cambios' }).click()
    await ventana.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
    fila = await quedo()
    comprobar(fila.responsable_id === null, 'a propósito sí se le quita')
    await abrir(ot.id)
    comprobar(!limpio(await ventana.innerText()).includes(deBaja.nombre), 'y quitado ya no se ofrece')
    await abrir(otra.id)
    comprobar(!limpio(await ventana.innerText()).includes(deBaja.nombre) && !limpio(await ventana.innerText()).includes('puedes dejarlo'), `ni en otra OT (${otra.numero})`)
    comprobar(errores.length === 0, `sin errores de consola en Administración ${errores.join(' | ')}`)
    await contexto.close()
  } finally {
    await armar('update public.usuarios set activo = true where id = $1', [deBaja.id])
    await armar('update public.ordenes_trabajo set responsable_id = $2 where id = $1', [ot.id, ot.responsable_id])
    await armar('update public.unidades set modelo = $2 where id = $1', [ot.unidad, ot.modelo])
  }
}

// ------------------------------------------------ 2. El material de la lista del código
console.log('\n2. El material de la lista del código')
{
  const linea = await uno(
    `select c.id, c.codigo_interno as codigo, c.material_id, m.descripcion, p.id as plano, p.numero, p.nombre, c.plano_id, c.cantidad::float as cantidad
       from public.codigo_materiales c join public.materiales m on m.id = c.material_id
       join lateral (select * from public.codigo_planos x where x.codigo_interno = c.codigo_interno and x.anulado_en is null order by x.numero limit 1) p on true
      where c.quitado_en is null and m.activo order by c.codigo_interno, m.descripcion limit 1`,
  )
  await armar('update public.codigo_materiales set plano_id = $2 where id = $1', [linea.id, linea.plano])
  await armar(`update public.codigo_planos set anulado_en = now(), anulado_por = (select id from public.usuarios where correo = 'diseno.local@metalwork.test'), motivo_anulacion = 'Se rediseña la pieza' where id = $1`, [linea.plano])
  await armar('update public.materiales set activo = false where id = $1', [linea.material_id])
  try {
    const { pagina, contexto, errores } = await entrar('diseno')
    const ventana = pagina.getByRole('dialog')
    const abrir = async () => {
      await ir(pagina, `/diseno/codigo?codigo=${encodeURIComponent(linea.codigo)}&vista=materiales`)
      await pagina.getByRole('button', { name: `Corregir ${linea.descripcion}` }).first().click()
      await ventana.waitFor()
    }
    const plano = () => ventana.locator('select[name="plano"]').evaluate((s) => s.selectedOptions[0]?.textContent ?? '').then(limpio)

    await abrir()
    const material = ventana.locator(`#material-${linea.id}`)
    comprobar(limpio(await material.innerText()).includes(linea.descripcion), `la ventana trae el material de la línea (${limpio(await material.innerText())})`)
    comprobar(limpio(await ventana.innerText()).includes('Ya no se ofrece para la lista: puedes dejarlo o elegir otro.'), 'y lo dice junto al campo')
    comprobar((await plano()).includes(linea.numero) && (await plano()).startsWith('Anulado · '), `trae también su plano, que empieza por «Anulado» (${await plano()})`)
    comprobar(limpio(await ventana.innerText()).includes('Ese plano se anuló: puedes dejarlo o elegir otro.'), 'y también lo dice junto al campo')
    await foto(pagina, '2-material-de-baja-1440')
    await ventana.locator('input[name="cantidad"]').fill('17')
    await ventana.getByRole('button', { name: 'Guardar' }).click()
    await ventana.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
    const quedo = await uno('select material_id, plano_id, cantidad::float as cantidad from public.codigo_materiales where id = $1', [linea.id])
    comprobar(quedo.cantidad === 17 && quedo.material_id === linea.material_id && quedo.plano_id === linea.plano, `la cantidad se corrige y el material y el plano se quedan (${quedo.cantidad})`)

    await pagina.setViewportSize({ width: 390, height: 844 })
    await abrir()
    await foto(pagina, '2-material-de-baja-390')
    await ventana.locator('select[name="plano"]').selectOption('')
    comprobar(!limpio(await ventana.innerText()).includes('Ese plano se anuló'), 'al quitarle el plano, su aviso se va')
    comprobar(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'en el teléfono no se sale')
    await material.click()
    await pagina.getByRole('option').nth(3).click()
    comprobar(!limpio(await ventana.innerText()).includes('Ya no se ofrece para la lista'), 'al elegir otro, el aviso se va')
    await ir(pagina, `/diseno/codigo?codigo=${encodeURIComponent(linea.codigo)}&vista=materiales`)
    comprobar(limpio(await pagina.locator('tr[data-linea]', { hasText: linea.descripcion }).first().innerText()).includes('· anulado'), 'la lista dice en el teléfono que su plano está anulado')
    const vigente = await uno(`select m.descripcion from public.codigo_materiales c join public.materiales m on m.id = c.material_id where c.codigo_interno = $1 and c.quitado_en is null and m.activo limit 1`, [linea.codigo])
    await pagina.locator('#material-nueva').click()
    const seOfrece = async (nombre) => {
      await pagina.keyboard.press('Control+A')
      await pagina.keyboard.type(nombre)
      await pagina.waitForTimeout(500)
      return pagina.getByRole('option').filter({ hasText: nombre }).count()
    }
    comprobar((await seOfrece(vigente.descripcion)) > 0 && (await seOfrece(linea.descripcion)) === 0, 'para agregar una línea se ofrece uno vigente y no el de baja')
    comprobar(!(await pagina.locator('select[name="plano"]').first().innerText()).includes('Anulado'), 'ni su plano')
    comprobar(errores.length === 0, `sin errores de consola en Diseño ${errores.join(' | ')}`)
    await contexto.close()
  } finally {
    await armar('update public.materiales set activo = true where id = $1', [linea.material_id])
    await armar('update public.codigo_planos set anulado_en = null, anulado_por = null, motivo_anulacion = null where id = $1', [linea.plano])
    await armar('update public.codigo_materiales set plano_id = $2, cantidad = $3 where id = $1', [linea.id, linea.plano_id, linea.cantidad])
  }
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} FALLAS:\n${fallas.map((f) => ` - ${f}`).join('\n')}` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
