/**
 * Las capturas de «Cómo enlazar un vehículo con su OT», con la cuenta de prueba de Administración
 * (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-enlazar-un-vehiculo-con-su-ot/capturar.mjs horizontal
 *
 * Regla 14 del plan de áreas conectadas (entrega 5C): Requerimientos ya no deja el chasis en la
 * puerta cuando todavía no tiene OT; entra «OT por enlazar», y a Administración le queda el pendiente.
 * Administración lo ve arriba de Vehículos, abre su fila y lo enlaza con su código: el código entra a
 * la planta, el ingreso queda con su OT y el pendiente se cierra.
 *
 * Va detrás de «Cómo registrar un vehículo que todavía no tiene OT», que deja la placa BNC-101 por
 * enlazar. El código es el primero que la base le ofrece a Administración con su OT en el taller,
 * sin vehículo adentro y sin placa ni chasis (`vehiculos_codigos_para_enlazar`), como en la prueba
 * del banco.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PLACA = 'BNC-101'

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
const [fila] = await consulta(
  `select id::text from public.registro_vehiculos where placa = $1 and ot_por_enlazar and anulado_en is null and salida_en is null`,
  [PLACA.replace(/[^A-Z0-9]/g, '')],
)
if (!fila) throw new Error(`No está ${PLACA} por enlazar: corre antes el video de Requerimientos.`)
const libres = (await comoPuesto('administracion', `select codigo_interno, en_planta, placa, chasis from public.vehiculos_codigos_para_enlazar() order by codigo_interno`)).filter(
  (c) => !c.en_planta && !c.placa && !c.chasis && !c.codigo_interno.startsWith('AUD'),
)
if (libres.length === 0) throw new Error('El banco no tiene un código con su OT en el taller y sin placa para enlazar: prepáralo de nuevo.')
const CODIGO = libres[0].codigo_interno
await base.end()

// ------------------------------------------------------------ la pantalla
// Los RUC de la demostración en la lista y los números de chasis de las otras unidades van borrosos.
const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]').or(p.getByText(/^Chasis\s+[0-9A-Z]{10,}$/)),
})
// Solo los números largos (los RUC): el código interno que se enlaza es de la tarea y se lee.
const tomar = tapando(pagina, tomarEntera, { patron: String.raw`\b\d{7,}\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. Vehículos: arriba dice cuántos esperan su OT; la fila, «OT por enlazar».
await ir('/vehiculos')
const linea = pagina.locator('[data-vehiculos-por-enlazar]').first()
await linea.waitFor({ timeout: 20000 })
const enLaLista = pagina.locator(`#vehiculo-${fila.id}`)
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Vehículos' }), linea: cenido(linea) }, { arriba: pagina.locator('main h1').first() })
const boton = enLaLista.locator(`[data-enlazar-vehiculo="${fila.id}"]`).filter({ visible: true }).first()
await boton.waitFor({ timeout: 15000 })
await tomar('02-fila', { fila: enLaLista, marca: cenido(enLaLista.locator('[data-ot-por-enlazar]').filter({ visible: true }).first()), boton }, { arriba: enLaLista })

// 2. Elige su código: solo salen los que tienen su OT y esperan su vehículo.
await boton.click()
await ventana.waitFor()
await ventana.locator(`#enlazar-${fila.id}`).click()
const opcion = pagina.getByRole('option', { name: new RegExp(CODIGO.replace(/[/]/g, '\\/')) }).first()
await opcion.waitFor({ timeout: 10000 })
await tomar('03-codigos', { lista: pagina.getByRole('listbox').first(), opcion })
await opcion.click()
await quieto()
const enlazar = ventana.getByRole('button', { name: 'Enlazar' })
await tomar('04-enlazar', { codigo: ventana.locator(`#enlazar-${fila.id}`), boton: enlazar })

// 3. Enlazado: lo dice en verde, y la fila ya no espera su OT.
await enlazar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const aviso = pagina.locator('[data-aviso-enlace]').first()
await pagina.waitForFunction(() => /Enlazado/.test(document.querySelector('[data-aviso-enlace]')?.textContent ?? ''), null, { timeout: 20000 })
await enLaLista.locator('[data-ot-por-enlazar]').first().waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await pagina.waitForTimeout(800)
await quieto()
await tomar('05-enlazado', { aviso: cenido(aviso) }, { arriba: pagina.locator('main h1').first() })
await tomar('06-fila', { fila: enLaLista }, { arriba: enLaLista })

await cerrar()
console.log(`Capturas de ${formato} listas. Administración enlazó ${PLACA} con ${CODIGO}.`)
