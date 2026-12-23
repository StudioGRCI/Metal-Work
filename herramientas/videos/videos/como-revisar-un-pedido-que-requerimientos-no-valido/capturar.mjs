/**
 * Las capturas de «Cómo revisar un pedido que Requerimientos no validó», con la cuenta de prueba de
 * Almacén (`almacen.local@metalwork.test`) en el banco local.
 *
 * Regla 15 del plan de áreas conectadas (entrega 4), en «Espera 2 días»: el pedido que Requerimientos
 * no validó en dos días hábiles se revisa en Atención con «Revisar sin validar» y un motivo corto. El
 * RQ queda «Sin validar» y a Requerimientos le queda el pendiente, que se cierra cuando lo valida.
 *
 * Fuera de cámara, con la sesión del supervisor de Producción (por la política de su rol), se piden
 * dos RQ de discos de corte para la planta: uno de hoy, que todavía espera, y otro que se lleva diez
 * días atrás (solo en el banco) para que su espera ya haya pasado. Deja el segundo revisado sin
 * validar: cada corrida pide los suyos, y no hace falta rehacer el banco.
 */
import { randomUUID } from 'node:crypto'

import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const MOTIVO = 'El área necesita los discos y Requerimientos no entra hoy.'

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

const [regla] = await consulta(`select modo from public.reglas_entre_areas where codigo = 'PEDIDO_VALIDADO_PARA_ALMACEN'`)
if (regla?.modo !== 'ESPERA') throw new Error('La regla 15 no está en «Espera 2 días»: prepara el banco de nuevo.')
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
const deHoy = await pedido('Discos de corte para la planta, pedido de hoy')
const tarde = await pedido('Discos de corte para la planta')
await base.query('begin')
await base.query('set local session_replication_role = replica')
await base.query(`update public.requerimientos set creado_en = now() - interval '10 days' where id = $1`, [tarde.id])
await base.query('commit')
await base.end()

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'almacen', tapar: (p) => p.locator('[data-tapar]') })
const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const filaDe = (numero) => principal.locator('tbody tr', { hasText: numero }).first()
const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()

try {
  // La búsqueda de Atención no filtra la lista: se sube hasta la fila.
  // 1. Atención: el pedido de hoy dice hasta cuándo espera; el de hace días ofrece «Revisar sin validar».
  await ir(`/requerimientos/atencion?q=${encodeURIComponent(deHoy.numero)}`)
  const hoy = filaDe(deHoy.numero)
  await hoy.waitFor({ timeout: 20000 })
  const espera = hoy.locator('[data-espera-validacion]').first()
  const entrada = menu.getByRole('link', { name: /^Atención de requerimiento/ })
  await tomar('01-espera', { entrada, espera: cenido(espera) }, { arriba: hoy })

  await ir(`/requerimientos/atencion?q=${encodeURIComponent(tarde.numero)}`)
  const fila = filaDe(tarde.numero)
  await fila.waitFor({ timeout: 20000 })
  const boton = fila.getByRole('button', { name: 'Revisar sin validar' })
  if (!(await boton.count())) throw new Error(`El ${tarde.numero} no ofrece «Revisar sin validar».`)
  await tomar('02-fila', { rq: cenido(fila.getByText(tarde.numero, { exact: true }).first()), boton }, { arriba: fila })

  // 2. La ventana dice qué falta y de quién; Almacén anota lo que tiene y el motivo.
  await boton.click()
  await ventana.waitFor()
  const aviso = ventana.locator('[data-seguir-sin-esperar]')
  await tomar('03-ventana', { aviso })
  await ventana.getByRole('button', { name: 'No tengo nada' }).click()
  const motivo = ventana.locator('input[name="motivo_para_seguir"]')
  await motivo.fill(MOTIVO)
  await motivo.blur()
  const guardar = ventana.getByRole('button', { name: 'Guardar la revisión' })
  await tomar('04-motivo', { stock: ventana.getByRole('button', { name: 'No tengo nada' }), motivo, guardar })

  // 3. Revisado: la fila queda «Sin validar», por comprar.
  await guardar.click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  const insignia = filaDe(tarde.numero).locator('[data-sin-validar]').first()
  await insignia.waitFor({ timeout: 20000 })
  await pagina.waitForTimeout(600)
  await tomar('05-sin-validar', { insignia: cenido(insignia) }, { arriba: filaDe(tarde.numero) })

  // 4. En el Dashboard, «Te toca» cuenta lo que hiciste seguir; en «Entre áreas», con su motivo.
  await ir('/')
  const enTeToca = principal.locator('a[href="/entre-areas#hiciste-seguir"]').first()
  await enTeToca.waitFor({ timeout: 20000 })
  await tomar('06-te-toca', { fila: enTeToca }, { arriba: principal.locator('h1').first() })
  await enTeToca.click()
  await pagina.waitForURL(/entre-areas/)
  const seguir = principal.locator('[data-tu-parte="hiciste"]').or(principal.locator('[data-tu-parte]').filter({ hasText: 'Hiciste seguir' })).first()
  await seguir.waitFor({ timeout: 20000 })
  const suFila = seguir.locator('tr[data-entre-areas]').filter({ hasText: tarde.numero }).first()
  await tomar('07-hiciste-seguir', { lista: seguir.locator('h2, h3').first(), fila: suFila }, { arriba: seguir })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. El ${tarde.numero} quedó revisado sin validar.`)
