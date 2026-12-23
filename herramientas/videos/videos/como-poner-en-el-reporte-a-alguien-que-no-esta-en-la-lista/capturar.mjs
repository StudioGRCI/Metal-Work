/**
 * Las capturas de «Cómo poner en el reporte a alguien que no está en la lista», con la cuenta de
 * prueba del supervisor de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-poner-en-el-reporte-a-alguien-que-no-esta-en-la-lista/capturar.mjs horizontal
 *
 * Regla 11 del plan de áreas conectadas (entrega 5A), en «Avisa»: el supervisor sube su reporte
 * diario aunque parte de su gente todavía no tenga ficha de taller. La persona que Portería marcó
 * por confirmar sale en su lista, dicha así; la que no está en ninguna lista se escribe con «No
 * está en la lista». Sus horas quedan en el reporte y no van a planilla ni a costos hasta que
 * Recursos Humanos confirme su ficha.
 *
 * Va detrás de «Cómo marcar a alguien que no está en Personal», que deja a Elmer por confirmar; si
 * no está, la marca la pone aquí Portería con su sesión, fuera de cámara. El reporte es de hoy, en
 * la etapa de Maestranza del código FUL_CM_N3_10_26/43 de la demostración; los nombres «Prueba» son
 * inventados y el otro trabajador es de la demostración.
 */
import { randomUUID } from 'node:crypto'

import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'FUL_CM_N3_10_26/43'
const DE_PORTERIA = { nombres: 'Elmer', apellidos: 'Ríos Prueba' }
const ESCRITA = { nombres: 'Fabio', apellidos: 'Soto Prueba' }
const DE_LA_LISTA = /NÚÑEZ PAREDES/
const ASUNTO = 'Habilitado del chasis del furgón'
const DESCRIPCION = 'Se cortaron y habilitaron los largueros y travesaños del chasis.'
const PLAN = 'Seguir con el armado de las cuadernas.'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
async function comoPuesto(puesto, sql, valores = []) {
  const [u] = await consulta('select id::text from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`])
  if (!u) throw new Error(`No hay cuenta ${puesto} en el banco: prepáralo de nuevo.`)
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
      JSON.stringify({ sub: u.id, role: 'authenticated' }),
      u.id,
    ])
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
const [regla] = await consulta(`select modo from public.reglas_entre_areas where codigo = 'FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO'`)
if (regla?.modo !== 'AVISA') throw new Error('La regla 11 no está en «Avisa»: prepara el banco de nuevo.')
const [hoy] = await consulta(`select count(*)::int as n from public.reportes_diarios where upper(codigo_interno) = $1 and fecha = (now() at time zone 'America/Lima')::date`, [CODIGO])
if (hoy.n > 0) throw new Error(`${CODIGO} ya tiene reporte de hoy: prepara el banco de nuevo.`)
const [marcada] = await consulta(`select id from public.personas_por_confirmar where nombres = $1 and apellidos = $2 and descartada_en is null`, [
  DE_PORTERIA.nombres,
  DE_PORTERIA.apellidos,
])
if (!marcada) {
  await comoPuesto('porteria', `select * from public.marcar_asistencia_por_confirmar($1::uuid, null, $2, $3, 'INGRESO')`, [
    randomUUID(),
    DE_PORTERIA.nombres,
    DE_PORTERIA.apellidos,
  ])
}
await base.end()

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const t1 = pagina.locator('fieldset[data-trabajo="1"]')
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

async function elegir(etiqueta, texto) {
  await pagina.getByRole('combobox', { name: etiqueta }).click()
  const caja = pagina.locator('input[type="search"]:focus')
  await caja.waitFor({ timeout: 10000 })
  await caja.fill(texto)
  const opcion = pagina.getByRole('option', { name: new RegExp(texto) }).first()
  await opcion.waitFor({ timeout: 10000 })
  return opcion
}

// 1. El reporte del día, como siempre.
await ir('/reportes-diarios/nuevo')
await pagina.fill('#rd-asunto', ASUNTO)
await pagina.fill('#rd-descripcion', DESCRIPCION)
await pagina.fill('#rd-plan-siguiente', PLAN)
const codigo = pagina.locator('#rd-codigo')
await codigo.fill(CODIGO)
await pagina.keyboard.press('Escape')
await codigo.blur()
await pagina.waitForFunction((c) => (document.querySelector('[data-opciones]')?.textContent ?? '').includes(c), CODIGO, { timeout: 30000 })
await (await elegir('Trabajo 1: sobre qué', 'Tarea nueva')).click()
await t1.locator('textarea').fill('Habilitado de largueros y travesaños')
await t1.locator('input[type="number"]').first().fill('30')
await quieto()
await tomar('01-reporte', { entrada: menu.getByRole('link', { name: 'Reporte diario' }), codigo: campo(codigo), trabajo: t1.locator('textarea') }, { arriba: codigo })

// 2. Su gente: una de la lista, y la que marcó Portería, que sale dicha por confirmar.
await (await elegir('Personal del trabajo 1: persona 1', 'NÚÑEZ')).click()
await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' }).fill('8')
await t1.getByRole('button', { name: 'Agregar persona' }).click()
const deLaPorteria = await elegir('Personal del trabajo 1: persona 2', DE_PORTERIA.nombres)
const lista = pagina.getByRole('listbox').first()
await tomar('02-en-la-lista', { lista, opcion: deLaPorteria }, { arriba: pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 2' }) })
await deLaPorteria.click()
await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 2' }).fill('8')
await quieto()

// 3. La que no está en ninguna lista se escribe.
const noEsta = t1.getByRole('button', { name: 'No está en la lista' })
await tomar('03-no-esta', { boton: noEsta, persona: pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 2' }) }, { arriba: pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 1' }) })
await noEsta.click()
await pagina.getByRole('textbox', { name: 'Personal del trabajo 1: nombres de la persona 3, que no está en la lista' }).fill(ESCRITA.nombres)
await pagina.getByRole('textbox', { name: 'Personal del trabajo 1: apellidos de la persona 3, que no está en la lista' }).fill(ESCRITA.apellidos)
await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 3' }).fill('6')
await quieto()
const nueva = t1.locator('[data-persona-nueva]').first()
const explica = t1.locator('[data-explica-por-confirmar]')
await tomar('04-escrita', { nueva, explica: cenido(explica) }, { arriba: pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 1' }) })

// 4. El resumen del día suma a los tres, y se sube.
const resumen = pagina.locator('[data-resumen-personal]')
const subir = pagina.getByRole('button', { name: 'Subir reporte' })
await tomar('05-subir', { resumen: cenido(resumen), subir }, { arriba: resumen })
await subir.click()
await pagina.waitForURL(/\/reportes-diarios\/[0-9a-f-]{36}/, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')

// 5. El reporte: las dos por confirmar quedan aparte, esperando a Recursos Humanos.
const filas = pagina.locator('tr[data-por-confirmar]')
await filas.first().waitFor({ timeout: 30000 })
const tabla = filas.first().locator('xpath=ancestor::table[1]')
await tomar('06-subido', { tabla, fila: filas.first() }, { arriba: tabla })

await cerrar()
console.log(`Capturas de ${formato} listas. Maestranza reportó en ${CODIGO} con dos personas por confirmar.`)
