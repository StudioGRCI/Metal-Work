/**
 * Las capturas de «Cómo completar la OT sin código o sin fecha», con la cuenta
 * de prueba de Administración (`administracion.local@metalwork.test`) en el
 * banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-completar-la-ot-sin-codigo-o-sin-fecha/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`BANCO_CLAVE='…' ./herramientas/banco/preparar.sh`)
 * y sin haber corrido los otros videos de la entrega: este usa lo que los datos
 * de demostración dejan en «Por completar» (la cotización 9583-2026 con una OT
 * por cargar y la OT 0005-2026 sin código interno).
 *
 * En cámara, Administración abre la OT sin código desde la fila, le pone su
 * código (inventado) con el motivo, y la fila deja la lista. La pantalla de
 * Órdenes de trabajo no muestra montos. La ficha del cliente de la OT (un
 * nombre inventado de la demostración) no se abre.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OT = '0005-2026' // de los datos de demostración: reparación, sin código interno
const COTIZACION = '9583-2026' // de los datos de demostración: aprobada, le falta 1 de 2 OT
const CODIGO = 'BAR_SR_O1_12_26/46' // inventado
const MOTIVO = 'Se le pone su código interno para que el taller y los costos la sigan.'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'administracion' })
const pendientes = pagina.locator('[data-pendientes-ot]')
const filaDe = (texto) => pendientes.locator('li', { hasText: texto }).first()

// 1. Órdenes de trabajo: arriba, «Por completar», lo más antiguo primero.
await ir('/ordenes')
await pendientes.waitFor()
await tomar('01-por-completar', {
  pendientes,
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Órdenes de trabajo' }),
})

// 2. Cada fila dice qué le falta, hace cuánto y el botón que lo resuelve.
const sinOt = filaDe(`Cotización ${COTIZACION}`)
const sinCodigo = filaDe(`OT ${OT}`)
await tomar('02-filas', {
  sinOt,
  sinCodigo,
})
const poner = sinCodigo.getByRole('link', { name: 'Poner el código' })
await tomar('03-dias', {
  dias: sinCodigo.getByText(/hace \d+ días?/).first(),
  poner,
  cargar: sinOt.getByRole('link', { name: 'Cargar la OT' }),
})

// 3. «Poner el código» abre la OT con «Editar OT» ya abierta.
await poner.click()
await pagina.waitForURL(/\/ordenes\/.+/, { timeout: 120000 })
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const codigo = ventana.locator('#editar-codigo')
const fecha = ventana.locator('#editar-fecha')
await tomar('04-editar', { titulo: cenido(ventana.locator('h2').first()), codigo, fecha })

// 4. El código y el motivo; la fecha se revisa.
await codigo.fill(CODIGO)
const motivo = ventana.locator('#editar-motivo')
await motivo.fill(MOTIVO)
await tomar('05-codigo', { codigo, motivo }, { arriba: formato === 'horizontal' ? undefined : codigo })
const guardar = ventana.getByRole('button', { name: 'Guardar con historial' })
// El código ya se mostró en el paso anterior: aquí va borroso. La lectura del video
// confundía, a medio fundido con la pantalla siguiente, el «O1_12» del código con un
// monto («01.12»). La ventana cabe entera, así que no se puede sacar de la vista.
await ventana.locator('#editar-codigo').evaluate((el) => { el.style.filter = 'blur(7px)' })
await tomar('06-guardar', { guardar })
await guardar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })

// 5. La OT deja la lista de «Por completar»: queda solo lo que falta.
await ir('/ordenes')
await pendientes.waitFor()
await pendientes.locator('li', { hasText: `OT ${OT}` }).waitFor({ state: 'detached', timeout: 30000 })
await tomar('07-lista', { pendientes })

await cerrar()
console.log(`Capturas de ${formato} listas. OT ${OT} con el código ${CODIGO}.`)
