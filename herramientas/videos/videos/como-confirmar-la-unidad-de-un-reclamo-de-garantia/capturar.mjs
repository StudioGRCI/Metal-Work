/**
 * Las capturas de «Cómo confirmar la unidad de un reclamo de garantía», con la cuenta de prueba de
 * Diseño (`diseno.local@metalwork.test`) en el banco local.
 *
 * Regla 4 del plan de áreas conectadas (entrega 6B): Ventas registró el reclamo con la unidad descrita,
 * porque no estaba en la lista. A Diseño le queda el pendiente en «Entre áreas»: en Unidades elige cuál
 * es entre las unidades del cliente, el pendiente se cierra, y Administración ya puede abrir su OT.
 *
 * Va detrás de «Cómo registrar un reclamo de una unidad que no está en la lista», que deja por confirmar
 * el reclamo de la plataforma sin placa. La unidad que se confirma es la del cliente de la demostración.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const ESCRITA = 'Plataforma blanca de tres ejes, llegó sin placa a la vista' // la que escribió Ventas

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const [reclamo] = (
  await base.query(
    `select r.id::text, r.numero, (select u.placa from public.unidades u where u.cliente_id = r.cliente_id and u.activo order by u.placa limit 1) as placa
       from public.garantia_reclamos r where r.unidad_por_confirmar = $1 and r.unidad_id is null order by r.creado_en desc limit 1`,
    [ESCRITA],
  )
).rows
await base.end()
if (!reclamo) throw new Error('No está el reclamo de la plataforma sin placa por confirmar: corre antes el video de Ventas.')
if (!reclamo.placa) throw new Error('El cliente del reclamo no tiene unidades activas: prepara el banco de nuevo.')

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'diseno',
  // De la lista de unidades de la demostración van borrosos los N.º de chasis, como en todo video, y el
  // vehículo con su año y la capacidad: el OCR de la revisión lee «AXOR 3344 2019» como un DNI y «40.0 t»
  // como un monto. La tarea es la bandeja de arriba, que se lee entera.
  tapar: (p) =>
    p
      .locator('[data-tapar]')
      .or(p.locator('main td').getByText(/^[A-Z0-9]{10,20}$/))
      .or(p.locator('main table:has(th:has-text("chasis")) td').filter({ hasText: /\b(19|20)\d{2}$|\d\s?t$/ })),
})
// El Dashboard trae cifras de la demostración y la hora de cada reclamo: van borrosas.
const HORA = String.raw`\b\d{1,2}:\d{2}\s?[ap]\.\s?m\.`
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${HORA}` })
const principal = pagina.locator('main')
const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()

// 1. En el Dashboard, «Te toca» lleva a «Entre áreas».
await ir('/')
const teToca = principal.locator('a[href^="/entre-areas"]').filter({ visible: true }).first()
await teToca.waitFor({ timeout: 30000 })
await tomar('01-te-toca', { toca: cenido(teToca) }, { arriba: teToca })

// 2. «Entre áreas»: el reclamo con la unidad por confirmar, y su enlace a Unidades.
await teToca.click()
await pagina.waitForURL((u) => u.pathname === '/entre-areas', { timeout: 30000 })
const enlace = principal.locator(`a[href="/unidades#reclamo-${reclamo.id}"]`).filter({ visible: true }).first()
await enlace.waitFor({ timeout: 30000 })
const filaPendiente = enlace.locator('xpath=ancestor::*[@data-entre-areas][1]')
await tomar('02-pendiente', { fila: cenido(filaPendiente), abrir: enlace }, { arriba: filaPendiente })

// 3. En Unidades, la bandeja de los reclamos por confirmar.
await Promise.all([pagina.waitForURL((u) => u.pathname === '/unidades', { timeout: 30000 }), enlace.click()])
const fila = principal.locator(`#reclamo-${reclamo.id}`)
await fila.waitFor({ timeout: 30000 })
const confirmar = fila.locator(`[data-confirmar-unidad="${reclamo.numero}"]`)
await tomar('03-bandeja', { fila: cenido(fila), confirmar }, { arriba: principal.locator('#por-confirmar') })

// 4. La ventana muestra cómo la describió Ventas; se elige la unidad del cliente.
await confirmar.click()
await ventana.waitFor()
const escrita = ventana.locator('[data-unidad-escrita]')
const campo = ventana.locator(`#confirmar-unidad-${reclamo.id}`)
const ya = (await campo.innerText().catch(() => '')).replace(/\s+/g, ' ')
if (!ya.includes(reclamo.placa)) {
  await campo.click()
  await pagina.getByRole('option', { name: new RegExp(reclamo.placa) }).first().click()
}
await pagina.evaluate(() => document.activeElement?.blur())
const boton = ventana.getByRole('button', { name: 'Confirmar', exact: true })
await tomar('04-ventana', { escrita: cenido(escrita), unidad: campo, boton })

// 5. Confirmada: el pendiente se cierra y Administración ya puede abrir su OT.
await boton.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const aviso = principal.locator('[data-aviso-por-confirmar]')
await pagina.waitForFunction(() => (document.querySelector('[data-aviso-por-confirmar]')?.textContent ?? '').trim().length > 0, null, { timeout: 20000 })
await fila.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await pagina.waitForTimeout(500)
await tomar('05-confirmada', { aviso: cenido(aviso) }, { arriba: principal.locator('#por-confirmar') })

await cerrar()
console.log(`Capturas de ${formato} listas. Diseño confirmó ${reclamo.placa} en ${reclamo.numero}.`)
