/**
 * Las capturas de «Cómo armar la etapa de tu área sin esperar a RR. HH.», con la cuenta de prueba
 * del supervisor de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-armar-la-etapa-de-tu-area-sin-esperar-a-rrhh/capturar.mjs horizontal
 *
 * Reglas 9 y 10 del plan de áreas conectadas (entrega 5B), en «Avisa»: con sus planos recibidos y
 * sin etapa de Recursos Humanos, el supervisor arma la etapa de su área en la tarjeta del código y
 * queda «por confirmar»; una actividad que no cabe en el plazo se guarda igual, marcada, y Recursos
 * Humanos decide si amplía. Le queda a Recursos Humanos el pendiente de cada cosa.
 *
 * Fuera de cámara, solo en el banco, se aparta sin disparadores la etapa de Maestranza que trae la
 * demostración en REP_CM_N3_10_26/42 (`session_replication_role = replica`): así el código queda con
 * sus planos de Maestranza recibidos y sin etapa, como lo encuentra el supervisor. Deja la etapa
 * armada, por confirmar: el video de Recursos Humanos va detrás.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'REP_CM_N3_10_26/42'
const ETAPA = 'Habilitado y armado'
const ACTIVIDAD = 'Armado de la tolva'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const reglas = await consulta(
  `select codigo, modo from public.reglas_entre_areas where codigo in ('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD')`,
)
if (reglas.length !== 2 || reglas.some((r) => r.modo !== 'AVISA')) throw new Error('Las reglas 9 y 10 no están en «Avisa»: prepara el banco de nuevo.')
const [{ id: MTZ }] = await consulta(`select id::text from public.areas where codigo = 'MTZ'`)
const [ya] = await consulta(`select count(*)::int as n from public.codigo_etapas where codigo_interno = $1 and nombre = $2`, [CODIGO, ETAPA])
if (ya.n > 0) throw new Error(`${CODIGO} ya tiene la etapa «${ETAPA}»: prepara el banco de nuevo.`)
await base.query('begin')
await base.query('set local session_replication_role = replica')
await base.query(
  `update public.codigo_etapas set quitada_en = now(), quitada_por = creado_por
    where codigo_interno = $1 and area_id = $2 and quitada_en is null`,
  [CODIGO, MTZ],
)
await base.query('commit')
const dia = async (n) => (await consulta(`select ((now() at time zone 'America/Lima')::date + $1::int)::text as d`, [n]))[0].d
const [inicio, fin, finFuera] = [await dia(1), await dia(10), await dia(14)]
await base.end()

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjeta = pagina.locator(`li[data-codigo="${CODIGO}"]`)
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. La tarjeta del código dice qué falta y de quién, y ofrece armarla.
await ir(`/planos?${new URLSearchParams({ q: CODIGO, ver: 'terminados' })}`)
const bloque = tarjeta.locator(`[data-armar-etapa="${CODIGO}"]`)
await bloque.waitFor({ timeout: 20000 })
const armar = bloque.getByRole('button', { name: 'Armar la etapa de mi área' })
await tomar('01-tarjeta', { entrada: menu.getByRole('link', { name: /^Planos/ }), bloque, armar }, { arriba: tarjeta })

// 2. La etapa de su área: nombre y fechas. Junto al botón dice que queda por confirmar.
await armar.click()
const ventana = pagina.getByRole('dialog', { name: 'Armar la etapa de mi área' })
await ventana.waitFor()
await ventana.getByLabel('Etapa').fill(ETAPA)
await ventana.getByLabel('Empieza').fill(inicio)
await ventana.getByLabel('Tu área termina').fill(fin)
await quieto()
const queda = ventana.getByText(/Queda por confirmar/).first()
const boton = ventana.getByRole('button', { name: 'Armar la etapa' })
await tomar('02-ventana', { campos: ventana.getByLabel('Etapa'), fechas: ventana.getByLabel('Tu área termina'), queda: cenido(queda), boton })
await boton.click()
await pagina.waitForURL((u) => !u.search.includes('terminados'), { timeout: 30000 })
const armada = pagina.getByRole('status').filter({ hasText: 'Etapa armada en' }).first()
await armada.waitFor({ timeout: 20000 })
const fila = tarjeta.locator(`[data-etapa="${ETAPA}"]`).first()
await fila.waitFor({ timeout: 20000 })
await quieto()
await tomar('03-armada', { aviso: cenido(armada), insignia: cenido(fila.locator('[data-por-confirmar]').first()) }, { arriba: armada })

// 3. Una actividad que se pasa del plazo: se guarda igual, marcada.
await fila.getByRole('button', { name: 'Actividad' }).click()
const act = pagina.getByRole('dialog', { name: /^Actividad de/ })
await act.waitFor()
await act.getByLabel('Actividad').fill(ACTIVIDAD)
await act.getByLabel('Empieza').fill(inicio)
await act.getByLabel('Termina').fill(finFuera)
await quieto()
const nota = act.locator('[data-sale-del-plazo]')
await nota.waitFor({ timeout: 10000 })
const agregar = act.getByRole('button', { name: 'Agregar actividad' })
await tomar('04-actividad', { termina: act.getByLabel('Termina'), nota: cenido(nota), boton: agregar })
await agregar.click()
await act.waitFor({ state: 'detached', timeout: 30000 })
const subetapa = tarjeta.locator(`[data-subetapa][data-etapa="${ACTIVIDAD}"]`).first()
await subetapa.waitFor({ timeout: 20000 })
await pagina.waitForTimeout(600)
await quieto()
const fuera = subetapa.getByText('Fuera del plazo del área').first()
const plazo = fila.locator('[data-plazo-pendiente]').first()
await tomar('05-fuera', { fuera: cenido(fuera), plazo: cenido(plazo) }, { arriba: fila })

await cerrar()
console.log(`Capturas de ${formato} listas. Maestranza armó «${ETAPA}» en ${CODIGO}, por confirmar, con una actividad fuera del plazo.`)
