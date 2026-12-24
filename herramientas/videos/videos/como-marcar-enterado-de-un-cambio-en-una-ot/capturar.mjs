/**
 * Las capturas de «Cómo marcar «Enterado» de un cambio en una OT» (PR 401), con la cuenta de prueba
 * de la supervisión de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-marcar-enterado-de-un-cambio-en-una-ot/capturar.mjs horizontal
 *
 * Detrás de «Cómo cambiar de cliente la unidad de una OT», sobre su mismo cambio; si no corrió,
 * Administración lo hace fuera de cámara. Se detiene si Maestranza ya marcó «Enterado».
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { alBorde, asegurarElCambioDeCliente, LO_QUE_NO_SE_MUESTRA } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const { ot, cambio } = await asegurarElCambioDeCliente(formato)
if (enLaBaseDelBanco(`select count(*) from public.ot_cambio_de_cliente_frentes where cambio_id = '${cambio}' and nombre = 'Supervisión de Maestranza' and enterado_en is not null`) !== '0') {
  throw new Error(`Maestranza ya está enterada del cambio de la OT ${ot.numero}: rehaz el banco con preparar.sh antes de otra corrida.`)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'sup.mtz',
  // La lista dice qué persona de Ventas vendió cada una: no es de esta tarea.
  tapar: (p) => p.locator('[data-tapar], [data-frente^="VENTAS"] > span:first-child'),
})
const tomar = tapando(pagina, tomarEntera, { patron: LO_QUE_NO_SE_MUESTRA })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const quieto = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. El Dashboard, con lo que le toca al área.
await ir('/')
const pendiente = pagina.locator('main a[href^="/avisos/cambio-de-cliente/"]').first()
await pendiente.waitFor({ timeout: 30000 })
await quieto()
await tomar('01-te-toca', {
  entrada: menu.getByRole('link', { name: /^Dashboard/ }),
  pendiente,
}, { arriba: pagina.locator('main').first() })

// 2. El aviso: qué cambió.
await pendiente.click()
await pagina.waitForURL(/avisos\/cambio-de-cliente\//)
const aviso = pagina.locator('[data-aviso-del-cambio]')
await aviso.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await quieto()
const marcar = pagina.locator('[data-marcar-enterado]')
await tomar('02-aviso', {
  titulo: cenido(pagina.locator('main h1').first()),
  aviso: cenido(aviso),
  marcar,
  ver: pagina.getByRole('link', { name: `Ver la OT ${ot.numero}` }),
}, { arriba: pagina.locator('main').first() })

// 3. El detalle: el cliente, la fecha y el motivo.
const dato = (rotulo) => pagina.locator('main dt', { hasText: new RegExp(`^${rotulo}$`, 'i') }).locator('xpath=..')
await alBorde(dato('Cliente antes'), 330)
await tomar('03-detalle', {
  antes: cenido(dato('Cliente antes')),
  ahora: cenido(dato('Pasó a')),
  fecha: cenido(dato('Entrega con el cambio')),
  motivo: cenido(dato('Motivo')),
})

// 4. «Enterado», y queda dicho ahí mismo.
await marcar.click()
const enterado = pagina.locator('[data-enterado]')
await enterado.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await quieto()
await tomar('04-enterado', {
  enterado: cenido(enterado),
  cuantas: cenido(pagina.getByText(/^\d+ de \d+ áreas se alinearon$/)),
}, { arriba: pagina.locator('main').first() })

// 5. Quién falta: los que ya marcaron pasan al final de la lista.
await alBorde(pagina.locator('[data-frentes]'), 140)
await tomar('05-quien-falta', {
  falta: cenido(pagina.getByText(/^Falta: \d+$/)),
  cuarta: pagina.locator('[data-frente]').nth(3),
  mia: pagina.locator('[data-frente]', { hasText: 'Supervisión de Maestranza' }),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Maestranza quedó enterada del cambio de la OT ${ot.numero}.`)
