/**
 * Las capturas de «Cómo revisar una compra que Almacén recibió sin tu entrega», con la cuenta de
 * prueba de Logística (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-revisar-una-compra-que-almacen-recibio-sin-tu-entrega/capturar.mjs horizontal
 *
 * Regla 18 del plan de áreas conectadas (entrega 3), del lado de quien debe el paso: Almacén recibió
 * la compra sin que Logística marcara la entrega, y a Logística le queda un pendiente en «Te toca».
 * Va después de «Cómo recibir una compra sin la entrega de Logística» (Almacén), sobre el mismo
 * banco: la OC recibida por Almacén, con su pendiente abierto. Se detiene si no.
 * «Dar por revisada» cierra el pendiente: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
// La misma OC que recibió Almacén en el video anterior: la del último pendiente abierto de la regla 18
// (o la que se pida con OC=…). El número no va escrito aquí: la serie es la misma de producción.
const OC =
  process.env.OC ??
  enLaBaseDelBanco(
    `select documento_nombre from public.pendientes_entre_areas where regla_codigo = 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA' and cerrado_en is null order by abierto_en desc limit 1`,
  ).trim()
if (!OC) {
  console.error('No hay ninguna compra recibida sin la entrega de Logística: corre antes el video de Almacén.')
  process.exit(1)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  tapar: (p) => p.locator('[data-tapar]'),
})
// Los importes de las compras y la medida del disco («1/8"») salen borrosos: no son de esta tarea.
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\d+\\/\\d+"` })
const principal = pagina.locator('main')

try {
  // 1. El Dashboard: «Te toca» dice que otra área siguió sin esperar tu paso.
  await ir('/')
  const teToca = principal.locator('a[href="/entre-areas"]').first()
  if (!(await teToca.count())) {
    console.error(`Logística no tiene nada en «Te toca» de Entre áreas: corre antes el video de Almacén (la ${OC} recibida sin entrega).`)
    process.exit(1)
  }
  await tomar('01-te-toca', { fila: teToca }, { arriba: principal.locator('h1').first() })

  // 2. «Entre áreas»: qué documento, quién siguió sin esperar, con qué motivo y desde cuándo.
  await teToca.click()
  await pagina.waitForURL(/entre-areas/)
  const tuParte = principal.locator('[data-tu-parte]').filter({ hasText: 'Te toca' }).first()
  await tuParte.waitFor()
  const fila = tuParte.locator('tr[data-entre-areas]').filter({ hasText: OC }).first()
  await fila.waitFor()
  await tomar('02-entre-areas', { lista: tuParte.locator('h2, h3').first(), fila }, { arriba: tuParte })

  // 3. La orden de compra dice quién la recibió y por qué; «Dar por revisada» cierra el pendiente.
  await ir(`/compras/ordenes?q=${encodeURIComponent(OC)}`)
  const aviso = principal.locator(`[data-recibida-sin-entrega="${OC}"]:visible`).first()
  await aviso.waitFor({ timeout: 20000 })
  const revisada = aviso.locator('button[type="submit"]')
  await tomar('03-aviso', { aviso }, { arriba: principal.locator('h1') })
  await tomar('04-boton', { revisada }, { arriba: principal.locator('h1') })

  // 4. Revisada: el aviso se va de la orden y el pendiente queda cerrado, con sus días.
  await revisada.click()
  await aviso.waitFor({ state: 'detached', timeout: 30000 })
  await pagina.waitForTimeout(600)
  const fila2 = principal.locator('tr', { hasText: OC }).first()
  await tomar('05-revisada', { oc: cenido(fila2.getByText(OC, { exact: true }).first()) }, { arriba: principal.locator('h1') })

  await ir('/entre-areas')
  await principal.locator('h1').waitFor()
  await pagina.waitForTimeout(500)
  const sigue = principal.locator('tr[data-entre-areas]').filter({ hasText: OC })
  if (await sigue.count()) throw new Error(`La ${OC} sigue en «Entre áreas» después de darla por revisada.`)
  // Con esa era la única: la pantalla dice que no queda nada entre tu puesto y las demás áreas.
  const vacia = principal.locator('[data-tu-parte="vacia"]')
  await vacia.waitFor({ timeout: 20000 })
  await tomar('06-vacio', { vacia }, { arriba: principal.locator('h1') })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. La ${OC} quedó revisada por Logística.`)
