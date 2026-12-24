/**
 * Las capturas de «Cómo cerrar lo que ya no va a llegar de una compra», con la cuenta de prueba de
 * Logística (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cerrar-lo-que-ya-no-va-a-llegar-de-una-compra/capturar.mjs horizontal
 *
 * PR 456. Fuera de cámara, con la sesión de cada puesto: Requerimientos pide para Maestranza 10 discos de
 * corte, Logística los compra, Gerencia aprueba, el conductor los trae y Almacén recibe 6, con su nota. En
 * cámara, Logística lo ve en «Llegaron incompletas», cierra lo que falta con su motivo y lo encuentra otra
 * vez por comprar en Atención de requerimiento. Los importes salen borrosos. Lo cerrado no vuelve atrás:
 * rehacer el banco antes de otra corrida.
 */
import { randomUUID } from 'node:crypto'

import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PIDE = 10
const LLEGAN = 6
const NOTA = `Llegaron ${LLEGAN}; el proveedor dijo que manda el resto.`
const MOTIVO = 'El proveedor se quedó sin discos y no los va a reponer.'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

/** Con la sesión del puesto, por la política de su rol (`set local role authenticated`). */
async function comoPuesto(puesto, sql, valores = []) {
  const [u] = await consulta('select id::text from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`])
  if (!u) throw new Error(`No hay cuenta ${puesto} en el banco: prepáralo de nuevo.`)
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true), set_config('request.jwt.claim.role', 'authenticated', true)`,
      [JSON.stringify({ sub: u.id, role: 'authenticated' }), u.id],
    )
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

const [material] = await consulta(`select id::text, descripcion from public.materiales where codigo = 'DIS-CORTE' and activo and not unidad_pendiente`)
const [area] = await consulta(`select id::text from public.areas where codigo = 'MTZ'`)
const [proveedor] = await consulta(`select id::text from public.proveedores where razon_social = 'FERRETERÍA INDUSTRIAL SAN JORGE E.I.R.L.' and activo`)
if (!material || !area || !proveedor) throw new Error('El banco no tiene el disco de corte, Maestranza o el proveedor: prepáralo de nuevo.')

const rq = randomUUID()
const oc = randomUUID()
await comoPuesto('requerimientos', `select public.emitir_requerimiento($1, 'OPERACION', $2, 'PLANTA', 'Discos para el corte de planchas', null, $3::jsonb)`, [
  rq,
  area.id,
  JSON.stringify([{ material_id: material.id, cantidad: PIDE }]),
])
await comoPuesto('almacen', `select public.rq_revisar_stock($1, '[{"item":1,"en_stock":0}]', null)`, [rq])
const [insumo] = await consulta('select id::text from public.requerimiento_lineas where requerimiento_id = $1', [rq])
await comoPuesto('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, 'COT-318', null, 'CONTADO', 0, 'PEN', true)`, [
  oc,
  JSON.stringify([{ material_id: material.id, cantidad: PIDE, precio: 6.5, insumos: [insumo.id] }]),
  proveedor.id,
])
await comoPuesto('gerencia', 'select public.aprobar_compra($1)', [oc])
await comoPuesto('logistica', 'select public.programar_recojo($1, 8, null)', [oc])
await comoPuesto('conductor', 'select public.marcar_compra_en_recojo($1)', [oc])
await comoPuesto('conductor', 'select public.marcar_compra_recogida($1)', [oc])
await comoPuesto('conductor', 'select public.marcar_compra_dejada_almacen($1)', [oc])
await comoPuesto(
  'almacen',
  `select public.validar_ingresos_compra($1, (
      select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', gen_random_uuid(), 'cantidad', $2::numeric, 'observacion', $3::text))
        from public.ingresos_por_validar() i where i.orden_compra_id = $1), 'T001-318')`,
  [oc, LLEGAN, NOTA],
)
const [{ numero }] = await consulta('select numero from public.ordenes_compra_materiales where id = $1', [oc])
const [{ numero: numeroRq }] = await consulta('select numero from public.requerimientos where id = $1', [rq])
await base.end()

// ------------------------------------------------------------ en cámara, Logística
const sesion = await abrir({ video: import.meta.url, formato, cuenta: 'logistica', tapar: (p) => p.locator('[data-tapar]') })
const { pagina, ir } = sesion
// Los importes salen borrosos, y con ellos las medidas de la plancha: se escriben igual.
const tomar = tapando(pagina, sesion.tomar)
const principal = pagina.locator('main')
const titulo = principal.locator('h1')
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.locator('[role="dialog"]:not([data-nextjs-dialog])')
const sinCursor = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. «Llegaron incompletas»: lo que falta de cada compra.
await ir('/compras/ordenes')
const otras = principal.getByText(/^Ver (la otra|las otras)/)
if ((await principal.locator(`[data-incompleta="${numero}"]`).count()) === 0 || !(await principal.locator(`[data-incompleta="${numero}"]`).isVisible())) await otras.click()
const compra = principal.locator(`[data-incompleta="${numero}"]`)
await compra.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Órdenes de compra/ }) }, { arriba: titulo })
const linea = compra.locator('li').first()
const boton = compra.locator('[data-ya-no-llega]')
await tomar('02-incompletas', {
  titulo: cenido(principal.getByText(/^Llegaron incompletas/).first()),
  falta: cenido(linea.getByText(/^Faltan? /).first()),
  nota: cenido(linea.getByText(/^Almacén anotó/)),
}, { arriba: titulo })
await tomar('03-boton', { boton }, { arriba: titulo })

// 2. La ventana: qué va a pasar y el motivo.
await boton.click()
await ventana.waitFor()
const motivo = ventana.locator('textarea[name="motivo"]')
await motivo.fill(MOTIVO)
await sinCursor()
const confirmar = ventana.getByRole('button', { name: 'Ya no va a llegar', exact: true })
await tomar('04-ventana', { explica: cenido(ventana.getByText(/^La OC deja de esperar/)), motivo, confirmar })
await confirmar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 3. El aviso lleva a Atención de requerimiento, donde vuelve a estar por comprar.
const aviso = principal.getByText(/^Listo: la OC-/).first()
await aviso.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await pagina.mouse.move(0, 0)
await tomar('05-aviso', { aviso }, { arriba: titulo })
await ir(`/requerimientos/atencion?vista=comprar`)
const fila = principal.locator('tr, li, article', { hasText: numeroRq }).filter({ hasText: material.descripcion }).first()
await fila.waitFor()
// Los otros requerimientos, borrosos: junto a un código tapado, la revisión lee su número como un DNI.
const otros = `RQ-(?!${numeroRq.replace(/^RQ-/, '')})\\d{4}-\\d{4}`
await tapando(pagina, sesion.tomar, { patron: `${IMPORTES}|${NUMEROS_LARGOS}|${otros}` })('06-atencion', { fila }, { arriba: fila })

await cerrar()
console.log(`Capturas de ${formato} listas. Logística cerró lo que faltaba de la ${numero}, del ${numeroRq}.`)
