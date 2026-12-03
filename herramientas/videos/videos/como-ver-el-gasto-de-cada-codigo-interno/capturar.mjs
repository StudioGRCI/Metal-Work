/**
 * Las capturas de «Cómo ver el gasto de cada código interno», con la cuenta de prueba de
 * Requerimientos (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-el-gasto-de-cada-codigo-interno/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae códigos con salidas del almacén, compras
 * y una salida sin precio (en PLANTA). No cambia nada: Requerimientos solo mira.
 *
 * En cámara, Requerimientos abre Gasto por código, filtra lo que tiene algo sin precio y abre el
 * código VPP_CM_N3_10_26/41 para ver sus materiales y sus compras. Los dos importes del resumen de ese
 * código se ven (los inventa la demostración, `montosInventados`); el resto sale borroso.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VPP_CM_N3_10_26/41' // de los datos de demostración del banco

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'requerimientos',
  montosInventados: [{ moneda: 'PEN', valor: 911.25 }, { moneda: 'PEN', valor: 1851 }],
  // Los importes de las listas y las tablas no son parte de esta tarea; solo se dejan los del resumen del código.
  tapar: (p) => p.locator('main :is(p, span, strong, td):not(.grid-cols-2 *):not(:has(*))').filter({ hasText: /S\/\s*-?\d/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Gasto por código: cada código con lo que se lleva gastado.
await ir('/requerimientos/gasto-por-codigo')
const tarjeta = pagina.locator(`a[data-codigo="${CODIGO}"]`)
await tarjeta.waitFor()
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Gasto por código' }), codigo: cenido(tarjeta.getByText(CODIGO, { exact: true })) })

// 2. Lo que falta por precio: el filtro «Con algo sin precio».
await ir('/requerimientos/gasto-por-codigo?ver=sin-precio')
const aviso = pagina.getByText(/salidas? sin precio/).first()
await aviso.waitFor()
await tomar('02-sin-precio', { filtro: pagina.getByRole('link', { name: /^Con algo sin precio/ }), aviso: cenido(aviso) })

// 3. El código: su resumen.
await ir(`/requerimientos/gasto-por-codigo/detalle?codigo=${encodeURIComponent(CODIGO)}`)
const materiales = pagina.getByText('Materiales', { exact: true }).first()
await materiales.waitFor()
const tarjetas = pagina.locator('.grid-cols-2 > *')
await tomar('03-resumen', { materiales: tarjetas.nth(0), compras: tarjetas.nth(1) })

// 4. Dónde salió cada cosa: los materiales del almacén y las compras.
const salidas = pagina.getByText('Materiales salidos del almacén', { exact: true })
await salidas.waitFor()
await tomar('04-detalle', { salidas: cenido(salidas), compras: cenido(pagina.getByText('Compras con este código', { exact: true })) }, { arriba: salidas })

await cerrar()
console.log(`Capturas de ${formato} listas. Requerimientos vio el gasto de ${CODIGO}.`)
