/**
 * Las capturas de «Cómo consultar las reglas entre áreas», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-consultar-las-reglas-entre-areas/capturar.mjs horizontal
 *
 * Entrega 7 del plan de áreas conectadas (decisión 6): Gerencia consulta las reglas desde «Entre
 * áreas»; no las cambia. Solo mira: va en cualquier momento. Mejor detrás de «Cómo cambiar el modo
 * de una regla entre áreas», sobre el mismo banco: la regla 18 trae entonces sus cambios en el
 * historial. Las reglas tienen que estar como las aprobó el plan (sin aviso arriba).
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const REGLA = 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA' // la 18, Almacén espera a Logística

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  tapar: (p) => p.locator('[data-tapar]'),
})
// Lo que dice una regla puede llevar un importe («desde S/ 0.00»): no es de esta tarea y va borroso.
const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  // 1. Desde «Entre áreas», el botón «Las reglas».
  await ir('/entre-areas')
  const reglas = principal.getByRole('link', { name: 'Las reglas' })
  await reglas.waitFor()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Entre áreas/ }), reglas }, { arriba: principal.locator('h1') })

  // 2. La pantalla: cuántas frenan, esperan, avisan o se quitaron, y el último cambio.
  await reglas.click()
  await pagina.waitForURL(/reglas-entre-areas/)
  const fila = principal.locator(`[data-regla="${REGLA}"]`)
  await fila.waitFor()
  if (await principal.locator('[data-distintas]').count()) {
    console.error('Hay una regla distinta de lo aprobado: corre esta captura con las reglas como las aprobó el plan.')
    process.exit(1)
  }
  if (await principal.locator('[data-cambiar-regla]').count()) throw new Error('Gerencia ve «Cambiar modo»: no debería.')
  const resumen = principal.getByText(/^\d+ reglas: /).first()
  await tomar('02-resumen', { resumen: cenido(resumen), filtros: principal.getByRole('group', { name: 'Modo de hoy' }) }, { arriba: principal.locator('h1') })

  // 3. Una regla: qué área espera a cuál, qué dice cuando frena y lo aprobado en el plan.
  await tomar('03-regla', { regla: fila, modo: cenido(fila.locator('[data-modo]')) }, { arriba: fila })

  // 4. Su historial: quién la cambió, cuándo y por qué.
  await fila.locator('[data-historial] summary').click()
  await pagina.waitForTimeout(400)
  await tomar('04-historial', { historial: fila.locator('[data-historial]') }, { arriba: fila })

  // 5. Solo las que avisan.
  const avisa = principal.getByRole('group', { name: 'Modo de hoy' }).getByRole('link', { name: /^Avisa/ })
  await avisa.click()
  await pagina.waitForURL(/modo=/)
  await principal.locator('[data-regla]').first().waitFor()
  await pagina.waitForTimeout(500)
  await tomar('05-avisa', { avisa: principal.getByRole('group', { name: 'Modo de hoy' }).getByRole('link', { name: /^Avisa/ }), primera: principal.locator('[data-regla]').first() }, { arriba: principal.locator('h1') })

  // 6. La regla 24: desde su entrega (PR 434 y 472) avisa: Tesorería paga a cuenta sin esperar la factura.
  await ir('/configuracion/reglas-entre-areas#regla-24')
  const r24 = principal.locator('#regla-24')
  await r24.waitFor()
  await tomar('06-regla-24', { regla: r24 }, { arriba: r24 })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas.`)
