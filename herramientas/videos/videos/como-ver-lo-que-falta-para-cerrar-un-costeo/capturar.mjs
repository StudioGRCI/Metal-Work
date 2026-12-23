/**
 * Las capturas de «Cómo ver lo que falta para cerrar un costeo», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 * Regla 38 del plan de áreas conectadas (entrega 6C): cerrar el costeo es plata, así que sigue en
 * «Frena». Lo que cambia es que lo que falta ya se ve antes, en «Entre áreas»: una fila «Cierre del
 * costeo» por código, en la tarjeta del área que lo debe, con su OT y el paso dicho como lo hace esa
 * área. «Abrir» lleva al cierre del código. Cuando el área hace lo suyo, la fila se va sola.
 *
 * Para que un área deba algo, fuera de cámara se deja una salida del almacén sin precio en la unidad
 * entregada de la demostración, como el armazón de `herramientas/banco/probar-costeo-a-la-vista.mjs`
 * (sin disparadores, como dueño de la base del banco). Después Logística la valoriza con su sesión, y al
 * terminar la salida y su valorización se quitan, también si algo falla.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const MARCA = 'VALE DE PRUEBA 0061' // inventado: el documento de la salida
const VALORIZACION = crypto.randomUUID()
const BUSCAR = `/entre-areas?q=${encodeURIComponent('Cierre del costeo')}`

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

// Lo de abajo escribe con `session_replication_role = replica`, saltándose las guardas: solo en el banco local.
const [{ base: nombreDeLaBase }] = await consulta('select current_database() as base')
if (nombreDeLaBase !== 'mw_demo') throw new Error(`Este video escribe en la base y solo corre en el banco local (mw_demo), no en «${nombreDeLaBase}».`)
const [regla] = await consulta(`select modo from public.reglas_entre_areas where codigo = 'COSTEO_COMPLETO_PARA_CERRAR'`)
if (regla?.modo !== 'FRENA') throw new Error(`La regla 38 no está en «Frena» (${regla?.modo}): prepara el banco de nuevo.`)
const [unidad] = await consulta(
  `select u.codigo_interno as codigo, o.numero
     from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
    where o.estado in ('TERMINADA', 'ENTREGADA', 'FACTURADA') and o.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA')
      and u.codigo_interno is not null and u.codigo_interno <> 'PLANTA'
      and not exists (select 1 from public.codigo_interno_cierres c where c.codigo = u.codigo_interno and c.reabierto_en is null)
    order by o.numero limit 1`,
)
if (!unidad) throw new Error('El banco no tiene una unidad entregada con el costeo abierto: prepara el banco de nuevo.')
// Un material de la demostración que todavía no tiene precio (ni compra con precio ni valorización): un disco de corte.
const [material] = await consulta(
  `select m.id::text from public.materiales m
    where m.activo and m.codigo = 'CI-DC-GR-CT-00006'
      and not exists (select 1 from public.valorizaciones_material v where v.material_id = m.id)
      and not exists (select 1 from public.movimientos_materiales i where i.material_id = m.id and i.tipo = 'INGRESO' and i.precio_unitario is not null)`,
)
if (!material) throw new Error('El disco de corte CI-DC-GR-CT-00006 no está en el banco o ya tiene precio: prepara el banco de nuevo.')
const [registra] = await consulta(
  `select u.id::text from public.usuarios u join public.roles r on r.id = u.rol_id where r.codigo = 'ALMACENERO' and u.activo limit 1`,
)
if (!registra) throw new Error('El banco no tiene una cuenta de Almacén activa: prepara el banco de nuevo.')

async function quitarLaSalida() {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(`delete from public.movimientos_materiales where documento_referencia = $1`, [MARCA])
  await base.query(`delete from public.valorizaciones_material where id = $1`, [VALORIZACION])
  await base.query('commit')
}
async function dejarLaSalida() {
  await quitarLaSalida()
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await base.query(
    `insert into public.movimientos_materiales (id, tipo, origen, cantidad, material_id, codigo_interno, codigo_unidad,
                                                documento_referencia, recibido_por_nombre, registrado_por, registrado_en)
     values (gen_random_uuid(), 'SALIDA', 'SALIDA_GENERAL', 2, $1, $2, $2, $3, 'ALMACÉN', $4, now() - interval '3 days')`,
    [material.id, unidad.codigo, MARCA, registra.id],
  )
  await base.query('commit')
}
/** Lo que hace Logística en su pantalla de Valorización, con su sesión. */
async function logisticaValoriza() {
  const [logistica] = await consulta(`select id::text from public.usuarios where correo = 'logistica.local@metalwork.test' and activo`)
  if (!logistica) throw new Error('El banco no tiene la cuenta de Logística: prepara el banco de nuevo.')
  const { id } = logistica
  await base.query('begin')
  try {
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [id, JSON.stringify({ sub: id, role: 'authenticated' })])
    await base.query('set local role authenticated')
    await consulta(`select public.valorizar_material($1, $2, 10, 'PEN', 'Valorización del video del costeo', false)`, [VALORIZACION, material.id])
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

try {
  await dejarLaSalida()

  const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia', tapar: (p) => p.locator('[data-tapar]') })
  // Los montos de la demostración salen borrosos; el código interno, que es de lo que trata el video, se lee.
  const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
  const principal = pagina.locator('main')
  const fila = principal.locator(`[data-entre-areas="costeo:${unidad.codigo}:Logística"]`).filter({ visible: true }).first()

  // 1. «Entre áreas», buscando «Cierre del costeo»: la fila va en la tarjeta del área que lo debe.
  await ir(BUSCAR)
  await fila.waitFor({ timeout: 30000 })
  const tarjetaArea = fila.locator('xpath=ancestor::*[@data-area-entre-areas][1]')
  const tituloArea = tarjetaArea.getByText('Logística', { exact: true }).first()
  await tomar('01-entre-areas', { fila: cenido(fila), area: cenido(tituloArea) }, { arriba: tarjetaArea })

  // 2. La fila dice el código, su OT y qué hace el área.
  const paso = fila.getByText(/Valoriza/).filter({ visible: true }).first()
  const codigo = fila.getByText(unidad.codigo).filter({ visible: true }).first()
  const abrirla = fila.getByRole('link', { name: /^Abrir/ })
  await tomar('02-fila', { codigo: cenido(codigo), paso: cenido(paso), abrir: abrirla }, { arriba: fila })

  // 3. «Abrir» lleva al cierre del costeo del código: todavía no se puede cerrar, y dice por qué.
  await Promise.all([pagina.waitForURL(/\/codigos-internos\/detalle/, { timeout: 30000 }), abrirla.click()])
  const cierre = principal.locator('[data-cierre]').first()
  await cierre.waitFor({ timeout: 30000 })
  // Al centro: arriba quedaría debajo de la fila de pestañas, que se queda pegada.
  await cierre.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await pagina.waitForTimeout(600)
  await tomar('03-cierre', { cierre: cenido(cierre) })

  // 4. Logística valoriza la salida en su pantalla (fuera de cámara), y la fila se va sola.
  await logisticaValoriza()
  await ir(BUSCAR)
  await principal.locator('h1').first().waitFor()
  await pagina.waitForTimeout(800)
  if (await principal.locator(`[data-entre-areas="costeo:${unidad.codigo}:Logística"]`).filter({ visible: true }).count()) {
    throw new Error('Valorizada la salida, la fila de Logística sigue en «Entre áreas».')
  }
  const titulo = principal.locator('h1').first()
  const busqueda = principal.locator('input[type="search"], input[name="q"]').first()
  await tomar('04-se-fue', (await busqueda.count()) ? { titulo: cenido(titulo), busqueda } : { titulo: cenido(titulo) }, { arriba: titulo })

  await cerrar()
  console.log(`Capturas de ${formato} listas. Gerencia vio lo que faltaba para cerrar ${unidad.codigo} (OT ${unidad.numero}).`)
} finally {
  await quitarLaSalida().catch((e) => console.error('No se pudo quitar la salida del video:', e))
  await base.end()
}
