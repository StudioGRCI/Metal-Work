/**
 * Las capturas de «Cómo aprobar una OC sin revisión de stock», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 * Regla 17 del plan de áreas conectadas (entrega 4): Logística compró un RQ que Almacén no revisó en
 * dos días hábiles, y la OC llega a Aprobación de compras «Sin revisión de stock». Si Almacén revisó
 * después, la tarjeta dice qué tenía, para que Gerencia mire si la orden compra de más.
 *
 * Fuera de cámara, con la sesión de cada puesto (por la política de su rol): el supervisor de
 * Producción pide dos RQ de discos de corte para la planta, Requerimientos los valida, se llevan diez
 * días atrás (solo en el banco) y Logística compra cada uno sin la revisión, con su motivo. Almacén
 * revisa tarde el segundo: tenía 2. Gerencia aprueba la primera en cámara; la segunda queda por
 * aprobar. Cada corrida pide los suyos, y no hace falta rehacer el banco.
 */
import { randomUUID } from 'node:crypto'

import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()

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

const [regla] = await consulta(`select modo from public.reglas_entre_areas where codigo = 'STOCK_REVISADO_PARA_COMPRAR'`)
if (regla?.modo !== 'ESPERA') throw new Error('La regla 17 no está en «Espera 2 días»: prepara el banco de nuevo.')
const [material] = await consulta(`select id::text from public.materiales where codigo = 'DIS-CORTE' and activo and not unidad_pendiente`)
const [area] = await consulta(`select id::text from public.areas where nombre = 'Producción'`)
if (!material || !area) throw new Error('El banco no tiene el disco de corte o el área de Producción: prepáralo de nuevo.')

async function pedido(justificacion) {
  const id = randomUUID()
  await comoPuesto('sup.prd', `select public.emitir_requerimiento($1::uuid, 'OPERACION', $2::uuid, 'PLANTA', $3, null, $4::jsonb)`, [
    id,
    area.id,
    justificacion,
    JSON.stringify([{ material_id: material.id, cantidad: 6 }]),
  ])
  return (await consulta('select id::text, numero from public.requerimientos where id = $1', [id]))[0]
}
const [proveedor] = await consulta(`select id::text from public.proveedores where activo order by razon_social limit 1`)

/** Un RQ validado hace diez días que Logística compra sin la revisión de stock; devuelve el RQ y su OC. */
async function compradoSinRevision(justificacion) {
  const rq = await pedido(justificacion)
  await comoPuesto('requerimientos', 'select public.validar_requerimiento($1::uuid, null)', [rq.id])
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(
    `update public.requerimientos set creado_en = now() - interval '10 days', validado_en = now() - interval '10 days' where id = $1`,
    [rq.id],
  )
  await base.query('commit')
  await comoPuesto(
    'logistica',
    `select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', $1::uuid, 'El área los necesita y Almacén no pudo contarlos.')`,
    [rq.id],
  )
  const oc = randomUUID()
  await comoPuesto(
    'logistica',
    `select public.emitir_compra_de_requerimientos($1::uuid,
       jsonb_build_array(jsonb_build_object('material_id', $2::text, 'cantidad', 6, 'precio', 18,
         'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id = $3::uuid))),
       $4::uuid, null, null, 'CONTADO', 0, 'PEN', false)`,
    [oc, material.id, rq.id, proveedor.id],
  )
  const [o] = await consulta('select numero from public.ordenes_compra_materiales where id = $1', [oc])
  return { rq, oc: { id: oc, numero: o.numero } }
}
const a = await compradoSinRevision('Discos de corte para la planta')
const b = await compradoSinRevision('Discos de corte para el taller de pintura')
await comoPuesto(
  'almacen',
  `select public.rq_revisar_stock($1::uuid,
     (select jsonb_agg(jsonb_build_object('item', l.item, 'en_stock', 2)) from public.requerimiento_lineas l where l.requerimiento_id = $1::uuid),
     'Había dos en el estante C')`,
  [b.rq.id],
)
await base.end()

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia', tapar: (p) => p.locator('[data-tapar]') })
// Los importes, el RUC del proveedor y los códigos internos salen borrosos: no son de esta tarea.
const tomar = tapando(pagina, tomarEntera)
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  // 1. Aprobación de compras: la OC por aprobar, marcada «Sin revisión de stock».
  await ir('/compras/aprobacion')
  const tarjeta = principal.locator(`[id="OC-${a.oc.id}"]`)
  await tarjeta.waitFor({ timeout: 20000 })
  const entrada = menu.getByRole('link', { name: /^Aprobación de compras/ })
  const insignia = tarjeta.locator('[data-sin-revision]').first()
  await tomar('01-entrada', { entrada, insignia: cenido(insignia) }, { arriba: tarjeta })

  // 2. Qué RQ va sin la revisión, y que Almacén ya tiene el aviso.
  const detalle = tarjeta.locator('[data-sin-revision-detalle]').first()
  await tomar('02-detalle', { detalle }, { arriba: tarjeta })

  // 3. Si Almacén revisó tarde, la tarjeta dice qué tenía.
  const otra = principal.locator(`[id="OC-${b.oc.id}"]`)
  const tarde = otra.locator('[data-revisado-tarde]').first()
  await tomar('03-revisado-tarde', { tarde }, { arriba: otra })

  // 4. Decide: aprobar la primera, que no tiene nada en el almacén.
  const aprobar = tarjeta.locator(`[data-aprobar="${a.oc.numero}"]`).first()
  await tomar('04-aprobar', { aprobar }, { arriba: tarjeta })
  await aprobar.click()
  await tarjeta.locator(`[data-decidida="${a.oc.numero}"]`).waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(600)

  // 5. «Entre áreas»: a Almacén le queda revisar el stock de ese RQ.
  await ir('/entre-areas')
  const almacen = principal.locator('[data-area-entre-areas="Almacén"]')
  await almacen.waitFor({ timeout: 20000 })
  const fila = almacen.locator('tr[data-entre-areas]').filter({ hasText: a.rq.numero }).first()
  await fila.waitFor({ timeout: 20000 })
  await tomar('05-almacen', { fila }, { arriba: fila })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. La ${a.oc.numero} quedó aprobada; la ${b.oc.numero}, por aprobar.`)
