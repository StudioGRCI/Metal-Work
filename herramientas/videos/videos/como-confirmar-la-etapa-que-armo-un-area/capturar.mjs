/**
 * Las capturas de «Cómo confirmar la etapa que armó un área», con la cuenta de prueba de Recursos
 * Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-confirmar-la-etapa-que-armo-un-area/capturar.mjs horizontal
 *
 * Reglas 9 y 10 del plan de áreas conectadas (entrega 5B): el supervisor ya no espera la etapa de
 * Recursos Humanos para armar la de su área, ni el plazo para una actividad que se pasa. A Recursos
 * Humanos le quedan los dos pendientes en «Entre áreas», con su enlace a la etapa en Tiempos de
 * entrega: decide si amplía el plazo (aquí no lo amplía, con su motivo) y confirma la etapa.
 *
 * Va detrás de «Cómo armar la etapa de tu área sin esperar a RR. HH.», que deja en
 * REP_CM_N3_10_26/42 la etapa «Habilitado y armado» por confirmar, con una actividad fuera del plazo.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'REP_CM_N3_10_26/42'
const ETAPA = 'Habilitado y armado'
const MOTIVO = 'La entrega no se mueve: reparte el armado dentro de tu plazo.'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const [etapa] = (
  await base.query(
    `select id::text from public.codigo_etapas where codigo_interno = $1 and nombre = $2 and padre_id is null and quitada_en is null and por_confirmar`,
    [CODIGO, ETAPA],
  )
).rows
await base.end()
if (!etapa) throw new Error(`No está la etapa «${ETAPA}» por confirmar en ${CODIGO}: corre antes el video de Supervisión.`)

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'rrhh' })
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. «Entre áreas»: lo que el área hizo seguir sin tu paso, con su enlace a la etapa.
await ir('/entre-areas')
const enlace = pagina.locator(`a[href*="/rrhh/tiempos-de-entrega/codigo?codigo="][href*="#etapa-${etapa.id}"]`).first()
await enlace.waitFor({ timeout: 20000 })
const filaPendiente = enlace.locator('xpath=ancestor::tr[1]')
await tomar('01-entre-areas', { fila: filaPendiente, enlace }, { arriba: filaPendiente })

// 2. La etapa en su código: por confirmar, con el plazo por decidir y quién la armó.
await ir(`/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: CODIGO })}#etapa-${etapa.id}`)
const fila = pagina.locator(`#etapa-${etapa.id}`)
await fila.waitFor({ timeout: 20000 })
await quieto()
await tomar(
  '02-etapa',
  { fila, porConfirmar: cenido(fila.locator('[data-por-confirmar]').first()), plazo: cenido(fila.locator('[data-plazo-pendiente]').first()), armo: cenido(fila.locator('[data-armada-por]').first()) },
  { arriba: fila },
)
const ampliar = fila.getByRole('button', { name: `Ampliar plazo de «${ETAPA}»` })
const noAmpliar = fila.getByRole('button', { name: /No ampliar el plazo de/ })
await tomar('03-plazo', { ampliar, noAmpliar }, { arriba: fila })

// 3. No lo amplía: con su motivo, que le llega al supervisor.
await noAmpliar.click()
const ventana = pagina.getByRole('dialog', { name: /No ampliar el plazo de/ })
await ventana.waitFor()
await ventana.getByLabel('Motivo').fill(MOTIVO)
await quieto()
const guardar = ventana.getByRole('button', { name: 'No ampliar el plazo' })
await tomar('04-motivo', { motivo: ventana.getByLabel('Motivo'), boton: guardar })
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
await fila.locator('[data-plazo-no-ampliado]').waitFor({ timeout: 20000 })
await quieto()

// 4. Confirma la etapa: pasa a ser de Recursos Humanos, y el supervisor recibe el aviso.
const confirmar = fila.getByRole('button', { name: `Confirmar «${ETAPA}»` })
await tomar('05-confirmar', { anotado: cenido(fila.locator('[data-plazo-no-ampliado]').first()), confirmar }, { arriba: fila })
await confirmar.click()
await fila.locator('[data-confirmada]').waitFor({ timeout: 30000 })
await pagina.waitForTimeout(600)
await quieto()
await tomar('06-confirmada', { fila, confirmada: cenido(fila.locator('[data-confirmada]').first()) }, { arriba: fila })

await cerrar()
console.log(`Capturas de ${formato} listas. Recursos Humanos no amplió el plazo y confirmó «${ETAPA}» en ${CODIGO}.`)
