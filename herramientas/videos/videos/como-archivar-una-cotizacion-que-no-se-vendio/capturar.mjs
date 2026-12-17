/**
 * Las capturas de «Cómo archivar una cotización que no se vendió», con la cuenta de prueba de
 * Ventas (`ventas.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-archivar-una-cotizacion-que-no-se-vendio/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado (entrega 1 de Administración, PR 371). Fuera de cámara, Ventas
 * sube una cotización INVENTADA (la 9701-2026, sin RUC) para un cliente de la demostración: el
 * vendedor solo archiva las que subió él, y la demostración no le trae ninguna. En cámara la busca
 * en «Las que subiste», la archiva con su motivo y la ve en «Archivadas» con quién, cuándo y por
 * qué. El total es inventado y se declara; los de las demás cotizaciones salen borrosos. Deja la
 * cotización archivada en el banco: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = '9701-2026'
const CLIENTE = 'CONSTRUCTORA DEL SUR E.I.R.L.' // de los datos de demostración del banco
const TOTAL = 46800 // inventado
const MOTIVO = 'El cliente compró la tolva en otro taller.'
const dinero = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'ventas',
  montosInventados: [{ moneda: 'PEN', valor: TOTAL }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [TOTAL] })

// Fuera de cámara: Ventas sube la cotización que después no se vende.
{
  await ir('/cotizaciones/pdf')
  await pagina.getByRole('button', { name: 'Subir cotización' }).click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const campo = (id) => ventana.locator(`#cot-${id}`)
  await campo('archivo').setInputFiles({
    name: `Cotización ${NUMERO}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfConTexto([
      `COTIZACION N° ${NUMERO.replace('-', '- ')}`,
      'Fecha : 01/12/2026',
      `Señores : ${CLIENTE}`,
      'TOLVA VOLQUETE 15 M3 - PISO PLANO',
      'CANTIDAD : 01 UNIDAD',
      `TOTAL S/ ${dinero(TOTAL)}`,
      'PRECIO INCLUYE IGV',
      'Documento de prueba del banco local de Metal Work.',
    ]),
  })
  await ventana.locator('[role="status"]').filter({ hasText: /Leído del archivo|No se/ }).waitFor({ timeout: 30000 }).catch(() => {})
  if (!(await campo('moneda').inputValue())) await campo('moneda').selectOption('PEN')
  if (!(await campo('igv').inputValue())) await campo('igv').selectOption('si')
  if (!(await campo('forma-pago').inputValue())) await campo('forma-pago').fill('50 % de adelanto y 50 % contra entrega')
  if (!(await campo('monto').inputValue())) await campo('monto').fill(TOTAL.toFixed(2))
  if (!(await campo('cliente').inputValue())) await campo('cliente').selectOption({ label: CLIENTE })
  if (!(await campo('carroceria').inputValue())) await campo('carroceria').selectOption({ label: 'Tolva volquete' })
  await ventana.getByRole('button', { name: 'Subir y mandar a Gerencia' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  console.log(`  fuera de cámara: Ventas subió la ${NUMERO}`)
}

// 1. Cotización › «Las que subiste».
await ir('/cotizaciones/pdf?de=mias')
let mias = pagina.getByRole('link', { name: /Las que subiste/ })
if (!(await mias.getAttribute('aria-current'))) {
  await mias.click()
  await pagina.waitForLoadState('networkidle')
  mias = pagina.getByRole('link', { name: /Las que subiste/ })
}
const tarjeta = pagina.locator('li[id]', { hasText: NUMERO }).first()
await tarjeta.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Cotización' }),
  mias,
})

// 2. La tarjeta y su «Archivar».
const archivar = tarjeta.locator('[data-archivar]')
await tomar('02-tarjeta', { numero: cenido(tarjeta.getByText(NUMERO, { exact: true }).first()), archivar }, { arriba: tarjeta })

// 3. El motivo.
await archivar.click()
const formulario = tarjeta.locator('[data-archivar-formulario]')
await formulario.waitFor()
await formulario.locator('textarea').fill(MOTIVO)
await formulario.locator('textarea').blur()
const confirmar = formulario.getByRole('button', { name: 'Archivar la cotización' })
await tomar('03-motivo', { aviso: formulario.locator('p').first(), motivo: formulario.locator('textarea'), confirmar }, { arriba: tarjeta })

// 4. Archivada: sale de lo pendiente y queda con quién, cuándo y por qué.
await Promise.all([
  pagina.waitForURL((u) => u.searchParams.get('estado') === 'ARCHIVADA', { timeout: 30000 }),
  confirmar.click(),
])
await pagina.waitForLoadState('networkidle')
const archivada = pagina.locator('li[id]', { hasText: NUMERO }).first()
await archivada.locator('[data-archivada]').waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('04-archivada', {
  nota: archivada.locator('[data-archivada]'),
  pestana: pagina.getByRole('link', { name: /^Archivadas/ }),
})

// 5. Vigentes ya no la muestra.
await ir('/cotizaciones/pdf')
await pagina.waitForLoadState('networkidle')
await tomar('05-vigentes', {
  vigentes: pagina.getByRole('link', { name: /^Vigentes/ }),
  archivadas: pagina.getByRole('link', { name: /^Archivadas/ }),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Ventas archivó la ${NUMERO}.`)
