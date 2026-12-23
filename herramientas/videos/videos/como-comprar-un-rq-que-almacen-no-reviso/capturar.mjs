/**
 * Las capturas de «Cómo comprar un RQ que Almacén no revisó», con la cuenta de prueba de Logística
 * (`logistica.local@metalwork.test`) en el banco local.
 *
 * Regla 17 del plan de áreas conectadas (entrega 4), en «Espera 2 días»: el RQ que Almacén no revisó
 * en dos días hábiles desde que le llegó se compra igual, con un motivo corto. La OC le llega a
 * Gerencia «Sin revisión de stock» y a Almacén le queda el pendiente.
 *
 * Fuera de cámara, con la sesión de cada puesto (por la política de su rol): el supervisor de
 * Producción pide discos de corte para la planta, Requerimientos lo valida y el RQ se lleva diez días
 * atrás (solo en el banco). Deja la OC emitida, por aprobar: cada corrida pide el suyo, y después va
 * «Cómo aprobar una OC sin revisión de stock» (Gerencia).
 */
import { randomUUID } from 'node:crypto'

import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const MOTIVO = 'El área los necesita y Almacén no pudo contarlos.'
const PRECIO = '18'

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
const rq = await pedido('Discos de corte para la planta')
await comoPuesto('requerimientos', 'select public.validar_requerimiento($1::uuid, null)', [rq.id])
await base.query('begin')
await base.query('set local session_replication_role = replica')
await base.query(
  `update public.requerimientos set creado_en = now() - interval '10 days', validado_en = now() - interval '10 days' where id = $1`,
  [rq.id],
)
await base.query('commit')
await base.end()

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'logistica', tapar: (p) => p.locator('[data-tapar]') })
// La hora junto a la fecha («12/12/2026, 07:30 p. m.») la lee el OCR de la revisión como un monto
// («026.07»): va borrosa, y la fecha se sigue leyendo.
const HORA = String.raw`\b\d{1,2}:\d{2}\s?[ap]\.\s?m\.`
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${HORA}` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
// El precio escrito no es texto de la página y `tapando` no lo ve: va borroso aparte.
const emborronarPrecios = () =>
  ventana.evaluate((v) => {
    for (const c of v.querySelectorAll('input[id^="ocd-precio-"]')) c.style.filter = 'blur(7px)'
  })

try {
  // 1. Atención: la fila dice que Almacén no revisó el stock a tiempo y ofrece «Generar OC».
  // La búsqueda de Atención no filtra la lista: se sube hasta la fila.
  await ir('/requerimientos/atencion')
  const fila = principal.locator('tbody tr', { hasText: rq.numero }).first()
  await fila.waitFor({ timeout: 20000 })
  const nota = fila.locator('[data-espera-revision]').first()
  const generar = fila.getByRole('link', { name: 'Generar OC' })
  if (!(await generar.count())) throw new Error(`El ${rq.numero} no ofrece «Generar OC».`)
  const entrada = menu.getByRole('link', { name: /^Atención de requerimiento/ })
  await tomar('01-fila', { entrada, rq: cenido(fila.getByText(rq.numero, { exact: true }).first()) }, { arriba: fila })
  await tomar('02-nota', { nota: cenido(nota), generar }, { arriba: fila })

  // 2. «Por comprar», con su insumo marcado.
  await generar.click()
  await pagina.waitForURL(/vista=comprar/, { timeout: 20000 })
  const marca = pagina.getByRole('checkbox', { name: new RegExp(`del ${rq.numero}$`) })
  await marca.waitFor({ timeout: 20000 })
  const boton = pagina.getByRole('button', { name: /Generar OC · 1 insumo/ })
  await tomar('03-por-comprar', { marca: marca.locator('xpath=ancestor::tr[1]'), boton }, { arriba: boton })

  // 3. La ventana dice qué falta y de quién; el RQ va marcado «Sin revisión de stock».
  await boton.click()
  await ventana.waitFor()
  const aviso = ventana.locator('[data-seguir-sin-esperar]')
  await tomar('04-ventana', { sinRevision: ventana.locator('[data-sin-revision]').first() })
  await ventana.locator('#ocd-proveedor').click()
  await pagina.locator('[role="option"]').first().click()
  await ventana.locator('[id^="ocd-precio-"]').first().fill(PRECIO)
  const motivo = ventana.locator('input[name="motivo_para_seguir"]')
  await motivo.fill(MOTIVO)
  await motivo.blur()
  await ventana.locator('#ocd-proveedor').scrollIntoViewIfNeeded()
  await emborronarPrecios()
  await tomar('05-proveedor', { proveedor: ventana.locator('#ocd-proveedor') })
  const emitir = ventana.getByRole('button', { name: 'Emitir orden de compra' })
  await aviso.scrollIntoViewIfNeeded()
  await emborronarPrecios()
  await tomar('06-motivo', { aviso, motivo })
  await emitir.scrollIntoViewIfNeeded()
  await tomar('07-emitir', { emitir })

  // 4. Emitida: la OC va a Gerencia, y a Almacén le queda el pendiente.
  await emitir.click()
  await ventana.waitFor({ state: 'detached', timeout: 60000 })
  await pagina.waitForTimeout(800)

  // 5. En el Dashboard, «Te toca» cuenta lo que hiciste seguir; en «Entre áreas», con su motivo.
  await ir('/')
  const enTeToca = principal.locator('a[href="/entre-areas#hiciste-seguir"]').first()
  await enTeToca.waitFor({ timeout: 20000 })
  await tomar('08-te-toca', { fila: enTeToca }, { arriba: principal.locator('h1').first() })
  await enTeToca.click()
  await pagina.waitForURL(/entre-areas/)
  const seguir = principal.locator('[data-tu-parte="hiciste"]').or(principal.locator('[data-tu-parte]').filter({ hasText: 'Hiciste seguir' })).first()
  await seguir.waitFor({ timeout: 20000 })
  const suFila = seguir.locator('tr[data-entre-areas]').filter({ hasText: rq.numero }).first()
  await tomar('09-hiciste-seguir', { lista: seguir.locator('h2, h3').first(), fila: suFila }, { arriba: seguir })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. El ${rq.numero} quedó comprado sin la revisión de stock.`)
