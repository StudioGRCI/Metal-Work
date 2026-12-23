/**
 * Las capturas de «Cómo confirmar el equipo de una avería», con la cuenta de prueba de Mantenimiento
 * (`mantenimiento.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-confirmar-el-equipo-de-una-averia/capturar.mjs horizontal
 *
 * Regla 35 del plan de áreas conectadas (entrega 5C): quien reporta ya no espera a que el equipo
 * esté en el padrón; lo escribe y el reporte entra con el equipo «por confirmar». A Mantenimiento le
 * queda el pendiente: en la ficha de la avería, «Atender» no aparece hasta que confirma cuál es del
 * padrón. Al confirmarlo, el pendiente se cierra y ya puede atenderla.
 *
 * Va detrás de «Cómo reportar una avería de un equipo que no está en la lista», que deja la avería de
 * la amoladora por confirmar. El equipo que se confirma es el primero activo del padrón de la
 * demostración del área de Maestranza (o el primero activo, si esa área no tiene).
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const ESCRITO = 'Amoladora vieja del patio de Maestranza'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const [averia] = (await base.query(`select id::text, numero from public.averias where equipo_por_confirmar = $1 and equipo_id is null order by creado_en desc limit 1`, [ESCRITO])).rows
const [equipo] = (
  await base.query(
    `select e.codigo from public.equipos e left join public.areas a on a.id = e.area_id
      where e.activo and e.estado <> 'BAJA' order by (a.codigo = 'MTZ') desc nulls last, e.codigo limit 1`,
  )
).rows
await base.end()
if (!averia) throw new Error(`No está la avería de «${ESCRITO}» por confirmar: corre antes el video de quien la reporta.`)
if (!equipo) throw new Error('El banco no tiene equipos en el padrón: prepáralo de nuevo.')

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'mantenimiento', tapar: (p) => p.locator('[data-tapar]') })
// La hora del reporte («22/12/2026, 10:00 a. m.») la lee el OCR de la revisión como un monto («10.00»):
// va borrosa, y la fecha se sigue leyendo.
const HORA = String.raw`\b\d{1,2}:\d{2}\s?[ap]\.\s?m\.`
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${HORA}` })
const principal = pagina.locator('main')
const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. En la lista, el reporte dice «Equipo por confirmar».
await ir('/averias')
const fila = principal.locator(`[data-averia="${averia.numero}"]`).first()
await fila.waitFor({ timeout: 20000 })
await tomar('01-lista', { fila, marca: cenido(fila.locator('[data-equipo-por-confirmar]').filter({ visible: true }).first()) }, { arriba: fila })

// 2. En la ficha: primero confirma el equipo; «Atender» viene después.
await ir(`/averias/${averia.id}`)
const quien = principal.locator('[data-quien-la-tiene]').first()
await quien.waitFor({ timeout: 20000 })
const boton = principal.locator('[data-confirmar-equipo]').first()
const escrito = principal.locator('[data-equipo-por-confirmar]').first()
await tomar('02-ficha', { quien: cenido(quien), escrito: cenido(escrito), boton }, { arriba: principal.locator('h1').first() })

// 3. Elige cuál es del padrón.
await boton.click()
await ventana.waitFor()
await ventana.locator(`#confirmar-equipo-${averia.id}`).click()
const opcion = pagina.getByRole('option', { name: new RegExp(equipo.codigo) }).first()
await opcion.waitFor({ timeout: 10000 })
await opcion.click()
await quieto()
const confirmar = ventana.getByRole('button', { name: 'Confirmar' })
await tomar('03-confirmar', { equipo: ventana.locator(`#confirmar-equipo-${averia.id}`), boton: confirmar })

// 4. Confirmado: ya ofrece «Atender».
await confirmar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
await pagina.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some((e) => /Equipo confirmado/.test(e.textContent ?? '')), null, { timeout: 20000 })
const atender = principal.locator('[data-atender-averia]').first()
await atender.waitFor({ timeout: 20000 })
const verde = pagina.locator('[role="status"]').filter({ hasText: 'Equipo confirmado' }).first()
await pagina.waitForTimeout(600)
await quieto()
await tomar('04-confirmado', { verde: cenido(verde), atender }, { arriba: principal.locator('h1').first() })

await cerrar()
console.log(`Capturas de ${formato} listas. Mantenimiento confirmó ${equipo.codigo} en ${averia.numero}.`)
