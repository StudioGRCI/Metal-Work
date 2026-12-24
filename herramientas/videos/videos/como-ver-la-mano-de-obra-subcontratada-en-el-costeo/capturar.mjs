/**
 * Las capturas de «Cómo ver la mano de obra subcontratada en el costeo», con la cuenta de
 * prueba de Gerencia (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' PGUSER=root node herramientas/videos/videos/como-ver-la-mano-de-obra-subcontratada-en-el-costeo/capturar.mjs horizontal
 *
 * Va después de `como-descargar-el-estado-de-cuenta-de-contratistas`, sobre el mismo banco: ese
 * video deja al soldador JUAN QUISPE PRUEBA con S/ 3,000 pactados en el código FUL_CM_N3_10_26/43,
 * un recibo de S/ 900 que Tesorería ya pagó, y el resto (S/ 2,100) sin recibo. Si no está, se
 * detiene: correr antes aquel.
 *
 * En cámara Gerencia solo mira, no cambia nada: abre Códigos internos, ve en el código la parte
 * de la mano de obra subcontratada, entra al código y abre la pestaña Costeo, donde está cada
 * recibo y el saldo sin recibo. Los importes que el video declara son los de ese subcontrato
 * (pactado, pagado y sin recibo); los demás importes de la pantalla salen borrosos.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const SOLDADOR = 'JUAN QUISPE PRUEBA'
const CODIGO = 'FUL_CM_N3_10_26/43'
const PACTADO = 3000
const PAGADO = 900
const SIN_RECIBO = PACTADO - PAGADO
const DECLARADOS = [PACTADO, PAGADO, SIN_RECIBO]

// Fuera de cámara: solo se mira que el subcontrato del otro video esté.
const base = new pg.Client({ host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 5433), user: process.env.PGUSER ?? 'postgres', database: process.env.BANCO_BASE ?? 'mw_demo' })
await base.connect()
try {
  const { rows: [ya] } = await base.query(
    `select count(*)::int n from public.subcontratos s join public.subcontratistas t on t.id = s.subcontratista_id
      where t.nombre = $1 and s.codigo_interno = $2 and s.monto = $3`,
    [SOLDADOR, CODIGO, PACTADO],
  )
  if (!ya.n) throw new Error(`${SOLDADOR} no tiene su subcontrato en ${CODIGO}: corre antes las capturas de como-descargar-el-estado-de-cuenta-de-contratistas.`)
} finally {
  await base.end()
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  montosInventados: DECLARADOS.map((valor) => ({ moneda: 'PEN', valor })),
  // La medida «5/8"» de un perno, en los materiales de debajo, la revisión la lee como «S/8».
  tapar: (p) => p.locator('[data-tapar]').or(p.locator('main p').filter({ hasText: /\d\/\d+"/ })),
})
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b`, dejar: DECLARADOS })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
/** La parte del costo va en un renglón apretado, con otra pegada a la derecha: el recuadro la ciñe sin pisar a las vecinas. */
const justo = (lugar) => ({
  first: () => ({
    boundingBox: async () => {
      const c = await lugar.boundingBox()
      return c && { x: c.x, y: c.y + 6, width: c.width, height: c.height - 12 }
    },
  }),
})

// 1. Códigos internos: el código, con lo que se lleva cada parte del costo.
await ir('/codigos-internos')
const tarjeta = pagina.locator(`article[data-codigo="${CODIGO}"]`)
await tarjeta.waitFor()
const parte = tarjeta.locator('[data-costo-parte="mano-obra-subcontratada"]')
await tomar('01-lista', { entrada: menu.getByRole('link', { name: /^Códigos internos/ }), codigo: cenido(tarjeta.getByText(CODIGO, { exact: true }), { margenVertical: -3 }), parte: justo(parte) }, { arriba: tarjeta })

// 2. El código: la cifra de la mano de obra subcontratada, junto al costo hasta hoy.
await ir(`/codigos-internos/detalle?codigo=${encodeURIComponent(CODIGO)}`)
const cifra = pagina.locator('[data-mano-obra-subcontratada]').first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]')
await cifra.waitFor()
const costo = pagina.getByText('Costo hasta hoy', { exact: true }).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]')
await tomar('02-codigo', { cifra, costo }, { arriba: pagina.locator('main h1').first() })

// 3. La pestaña Costeo: cada recibo y lo pactado que todavía no tiene recibo.
await ir(`/codigos-internos/detalle?codigo=${encodeURIComponent(CODIGO)}&vista=costeo`)
const bloque = pagina.locator('[data-mano-obra-subcontratada]').filter({ has: pagina.locator('table') }).first()
await bloque.waitFor()
const recibo = bloque.locator('[data-linea-mano-obra-subcontratada="MANO_OBRA_SUBCONTRATADA"]').first()
const saldo = bloque.locator('[data-linea-mano-obra-subcontratada="MANO_OBRA_SUBCONTRATADA_POR_RECIBIR"]').first()
const total = bloque.locator('tr').filter({ hasText: /^Total/ }).last()
// La fila de pestañas va pegada arriba al bajar: el bloque se deja un poco más abajo que ella.
await bloque.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 150))
await tomar('03-costeo', {
  titulo: cenido(bloque.getByText('Mano de obra subcontratada', { exact: true }).first().locator('xpath=..'), { margenVertical: 2 }),
  // El recuadro de cada fila termina en su propia línea: no toca el texto de la de arriba ni el de la de abajo.
  recibo: cenido(recibo, { margenVertical: -3 }),
  saldo: cenido(saldo, { margenVertical: -3 }),
  total: cenido(total, { margenVertical: -1 }),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia vio la mano de obra subcontratada de ${CODIGO}.`)
