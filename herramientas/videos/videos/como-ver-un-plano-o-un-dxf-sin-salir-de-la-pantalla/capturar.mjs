/**
 * Las capturas de «Cómo ver un plano o un DXF sin salir de la pantalla», con la cuenta de prueba del
 * supervisor de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-un-plano-o-un-dxf-sin-salir-de-la-pantalla/capturar.mjs horizontal
 *
 * Desde el PR 427, los PDF, las fotos y los DXF se abren encima de la pantalla (`VisorDeArchivos`), y las
 * piezas de un DXF salen dibujadas en la lista. Va sobre un banco recién preparado, con el código de la OT
 * 0006-2026 de la demostración, que llega sin nada de Diseño (se detiene si ya tiene planos). Fuera de
 * cámara, Diseño le carga a Maestranza un plano de dos hojas y tres DXF. En cámara, el supervisor solo
 * mira y descarga: no deja nada en la base.
 *
 * El plano y las piezas son INVENTADOS y se dibujan aquí: no son de ninguna unidad. Las medidas van en
 * enteros, porque la revisión lee una cota con decimales como un importe. La segunda hoja viene echada a
 * propósito, como sale de un escáner: es la que se endereza con «Girar».
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VSC_SR_O4_11_26/45' // de los datos de demostración: el código de la OT 0006-2026
const PLANO = { numero: '001', nombre: 'Estructura del chasis', area: 'Maestranza', peso: '40' }
const ENVIO = 'Corte de cartelas, refuerzos y travesaños'

// ------------------------------------------------------------ el plano, en dos hojas

// El título y la cota van a la izquierda: así la cámara no los parte cuando se acerca a «Cerrar» o a «Girar».
const cota = (x1, x2, y, texto) => `<g stroke="#111" fill="none" stroke-width="2"><path d="M${x1} ${y - 14} V${y + 14} M${x2} ${y - 14} V${y + 14} M${x1} ${y} H${x2}"/></g><text x="${x1 + (x2 - x1) * 0.22}" y="${y - 12}">${texto}</text>`
/** Hoja 1: el chasis visto de arriba, con sus dos largueros y sus travesaños. */
const CHASIS = `<svg viewBox="0 0 1500 760" fill="none" stroke="#111" stroke-width="4" xmlns="http://www.w3.org/2000/svg">
  <rect x="90" y="190" width="1320" height="46"/><rect x="90" y="444" width="1320" height="46"/>
  ${[140, 390, 640, 890, 1140, 1326].map((x) => `<rect x="${x}" y="236" width="34" height="208"/>`).join('')}
  <path d="M174 340 H1326" stroke-width="2" stroke-dasharray="26 10 6 10"/>
  ${[265, 515, 765, 1015].map((x) => `<circle cx="${x + 8}" cy="213" r="10"/><circle cx="${x + 8}" cy="467" r="10"/>`).join('')}
  <g fill="#111" stroke="none" font-family="Arial" font-size="34" text-anchor="middle">
    ${cota(90, 1410, 120, 'Largo 7200 mm')}
    <text x="750" y="176">Larguero</text><text x="750" y="536">Larguero</text>
    <text x="532" y="314" font-size="30">Travesaño</text>
    <text x="750" y="640">Seis travesaños iguales.</text>
  </g>
</svg>`
/** Hoja 2: el travesaño, de frente. */
const TRAVESANO = `<svg viewBox="0 0 1000 620" fill="none" stroke="#111" stroke-width="4" xmlns="http://www.w3.org/2000/svg">
  <path d="M90 180 H910 V420 H90 Z M90 214 H910 M90 386 H910"/>
  ${[190, 500, 810].map((x) => `<circle cx="${x}" cy="300" r="34"/>`).join('')}
  <g fill="#111" stroke="none" font-family="Arial" font-size="32" text-anchor="middle">
    ${cota(90, 910, 110, 'Ancho 900 mm')}
  </g>
</svg>`

/** El plano en PDF, armado con el navegador del banco: dos hojas A3 apaisadas, la segunda echada. */
async function planoEnPdf(contexto) {
  const pagina = await contexto.newPage()
  await pagina.setContent(`<!doctype html><meta charset="utf-8"><style>
      @page { size: 420mm 297mm; margin: 0 } body { margin: 0; font: 6mm Arial, sans-serif; color: #111 }
      section { position: relative; box-sizing: border-box; width: 420mm; height: 296mm; padding: 8mm; break-after: page; overflow: hidden }
      .marco { position: relative; box-sizing: border-box; width: 100%; height: 100%; border: 1mm solid #111; text-align: center }
      h1 { margin: 9mm 16mm 12mm; font-size: 11mm; text-align: left } svg { width: 385mm } .echada { position: absolute; left: 0; top: 296mm; width: 296mm; height: 420mm; padding: 8mm; box-sizing: border-box; transform: rotate(-90deg); transform-origin: 0 0 }
      .echada h1 { margin-bottom: 0 } .echada svg { width: 262mm } p { position: absolute; right: -1mm; bottom: -1mm; margin: 0; padding: 4mm 6mm; border: 1mm solid #111; background: #fff }
    </style>
    <section><div class="marco"><h1>PLANO ${PLANO.numero} · ESTRUCTURA DEL CHASIS</h1>${CHASIS}<p>Plano de prueba · Hoja 1</p></div></section>
    <section><div class="echada"><div class="marco"><h1>DETALLE DEL TRAVESAÑO</h1>${TRAVESANO}<p>Plano de prueba · Hoja 2</p></div></div></section>`)
  const buffer = await pagina.pdf({ width: '420mm', height: '297mm', printBackground: true })
  await pagina.close()
  return { name: `Plano ${PLANO.numero} estructura del chasis.pdf`, mimeType: 'application/pdf', buffer }
}

// ------------------------------------------------------------ las piezas, en DXF

/** Un DXF en milímetros con un contorno cerrado, sus agujeros y, si los lleva, sus dobleces en otro color. */
function dxf(nombre, contorno, agujeros, dobleces = []) {
  const l = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES']
  l.push('0', 'LWPOLYLINE', '8', 'CORTE', '90', `${contorno.length}`, '70', '1')
  for (const [x, y] of contorno) l.push('10', `${x}`, '20', `${y}`)
  for (const [x, y, r] of agujeros) l.push('0', 'CIRCLE', '8', 'CORTE', '10', `${x}`, '20', `${y}`, '40', `${r}`)
  for (const [x1, y1, x2, y2] of dobleces) l.push('0', 'LINE', '8', 'DOBLEZ', '62', '1', '10', `${x1}`, '20', `${y1}`, '11', `${x2}`, '21', `${y2}`)
  l.push('0', 'ENDSEC', '0', 'EOF', '')
  return { name: nombre, mimeType: 'application/dxf', buffer: Buffer.from(l.join('\n')) }
}
const PIEZAS = [
  dxf('cartela.dxf', [[0, 0], [400, 0], [400, 60], [60, 300], [0, 300]], [[60, 60, 18], [310, 45, 18], [45, 240, 18]]),
  dxf('refuerzo.dxf', [[0, 0], [600, 0], [560, 200], [40, 200]], [[120, 100, 25], [300, 100, 40], [480, 100, 25]]),
  dxf('travesano.dxf', [[0, 0], [900, 0], [900, 320], [0, 320]], [[150, 160, 34], [450, 160, 34], [750, 160, 34]], [[0, 50, 900, 50], [0, 270, 900, 270]]),
]

// ------------------------------------------------------------ fuera de cámara: lo que entrega Diseño

if (Number(enLaBaseDelBanco(`select (select count(*) from codigo_planos where codigo_interno = '${CODIGO}') + (select count(*) from codigo_dxf where codigo_interno = '${CODIGO}')`))) {
  throw new Error(`${CODIGO} ya tiene planos o DXF: corre esta captura sobre un banco recién preparado.`)
}
{
  const { pagina, contexto, ir } = await entrar('diseno', formato)
  const enlace = (vista) => `/diseno/codigo?${new URLSearchParams({ codigo: CODIGO, ...(vista ? { vista } : {}) })}`
  await ir(enlace())
  const formulario = pagina.locator('form').filter({ has: pagina.locator('#plano-numero') })
  await formulario.waitFor()
  await pagina.fill('#plano-numero', PLANO.numero)
  await pagina.fill('#plano-nombre', PLANO.nombre)
  await pagina.selectOption('#plano-area', { label: PLANO.area })
  await pagina.fill('#plano-peso', PLANO.peso)
  await pagina.setInputFiles('#plano-pdf', await planoEnPdf(contexto))
  await formulario.getByRole('button', { name: 'Cargar plano' }).click()
  await pagina.getByText(/Plano 001 cargado/).waitFor({ timeout: 30000 })
  await ir(enlace('dxf'))
  const formDxf = pagina.locator('form').filter({ has: pagina.locator('#dxf-descripcion') })
  await formDxf.waitFor()
  await pagina.fill('#dxf-descripcion', ENVIO)
  await pagina.setInputFiles('#dxf-archivos', PIEZAS)
  await formDxf.getByRole('button', { name: 'Cargar DXF' }).click()
  await pagina.getByText(/archivos cargados/).waitFor({ timeout: 30000 })
  await contexto.close()
  console.log(`  fuera de cámara: Diseño cargó el plano ${PLANO.numero} y ${PIEZAS.length} DXF en ${CODIGO}`)
}

// ------------------------------------------------------------ en cámara: el supervisor de Maestranza

const { pagina, contexto, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const principal = pagina.locator('main')
const visor = pagina.locator('[data-visor-de-archivos]')
const lienzo = visor.locator('[data-lienzo]')
/** La hoja `n` ya está dibujada: sin esto, la captura sale con «Dibujando la página…». */
const hojaLista = (n) => visor.locator(`[data-hoja="${n}"][data-estado="lista"] canvas`).waitFor({ timeout: 60000 })
const quieto = async () => {
  await pagina.mouse.move(0, 0)
  await pagina.waitForTimeout(700)
}
const pestanas = () => contexto.pages().length

// 1. Planos y etapas: se busca el código de la unidad.
await ir(`/planos?${new URLSearchParams({ q: CODIGO })}`)
const tarjeta = principal.locator(`li[data-codigo="${CODIGO}"]`)
await tarjeta.waitFor()
await tomar('01-planos', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Planos y etapas' }),
  buscador: principal.locator(`input[value="${CODIGO}"]`),
}, { arriba: principal.locator('h1') })
const abrirPdf = tarjeta.locator('[data-plano]').getByRole('link', { name: 'Abrir PDF' })
await tomar('02-abrir', {
  plano: cenido(tarjeta.locator('[data-plano] p').first()),
  abrir: abrirPdf,
}, { arriba: principal.locator('h1') })

// 2. El plano se abre encima, en la misma pestaña.
const antes = pestanas()
await abrirPdf.click()
await hojaLista(1)
if (pestanas() !== antes) throw new Error('El plano abrió otra pestaña: tenía que verse encima de la pantalla.')
await quieto()
// Los mandos están pegados al borde: ceñido a lo escrito, el recuadro se ve entero.
const titulo = cenido(visor.locator('h2').first().locator('xpath=..'), { margenVertical: 0 })
const acercar = visor.locator('[data-visor-acercar]')
await tomar('03-plano', { titulo, visor })

// 3. Acercar, bajar a la otra hoja y girar.
await acercar.click()
await acercar.click()
await quieto()
await hojaLista(1)
await tomar('04-acercado', {
  acercar: cenido(acercar),
  alejar: cenido(visor.locator('[data-visor-alejar]')),
})
await visor.locator('[data-visor-aumento]').click() // «Ver entero»
await lienzo.evaluate((e) => e.scrollTo({ top: e.scrollHeight }))
await hojaLista(2)
await visor.locator('[data-visor-hoja]', { hasText: 'Pág. 2 de 2' }).waitFor()
await quieto()
const girar = visor.locator('[data-visor-girar]')
await tomar('05-echada', { girar: cenido(girar) })
await girar.click()
await hojaLista(2)
await visor.locator('[data-hoja="2"]').evaluate((e) => e.closest('[data-lienzo]').scrollTo({ top: e.offsetTop - 16 }))
await quieto()
await tomar('06-derecha', { girar: cenido(girar) })

// 4. «Cerrar»: sigue en el mismo código.
const cerrarVisor = visor.locator('[data-visor-cerrar]')
await tomar('07-cerrar', { cerrar: cerrarVisor })
await cerrarVisor.click()
await visor.waitFor({ state: 'detached' })
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('08-mismo-codigo', {
  codigo: cenido(tarjeta.locator('h2').first().locator('xpath=..')),
  recibir: tarjeta.getByRole('button', { name: `Marcar recibido el plano ${PLANO.numero}` }),
}, { arriba: principal.locator('h1') })

// 5. Los DXF, dibujados en la lista.
const envio = tarjeta.locator('[data-envio]', { hasText: ENVIO })
await envio.scrollIntoViewIfNeeded()
await pagina.waitForFunction((cuantos) => document.querySelectorAll('[data-miniatura-dxf="lista"]').length === cuantos, PIEZAS.length, { timeout: 30000 })
const pieza = (nombre) => envio.locator(`[data-dxf="${nombre}"]`)
await tomar('09-dxf', {
  // Solo el dibujo y el nombre de cada una: con «Descargar» del costado, el recuadro no cabe en la ventana.
  descripcion: cenido(envio.locator('p').first(), { margenVertical: 2 }),
  refuerzo: cenido(pieza('refuerzo.dxf').locator('a[data-visor]')),
  travesano: cenido(pieza('travesano.dxf').locator('a[data-visor]')),
}, { arriba: envio })

// 6. Uno en grande: lo que mide, y se pasa al otro.
await pieza('refuerzo.dxf').locator('a[data-visor]').click()
const dibujo = visor.locator('svg[role="img"]')
await dibujo.waitFor({ timeout: 30000 })
await quieto()
const medida = visor.locator('[data-visor-medida]')
await tomar('10-pieza', {
  medida: cenido(medida, { margenVertical: 2 }),
  anterior: cenido(visor.locator('[data-visor-anterior]')),
  siguiente: cenido(visor.locator('[data-visor-siguiente]')),
})
await visor.locator('[data-visor-siguiente]').click()
await visor.locator('h2', { hasText: 'travesano.dxf' }).waitFor()
await dibujo.waitFor({ timeout: 30000 })
await quieto()
await tomar('11-otra', { titulo })

// 7. «Descargar» baja el archivo para cortar: el entero, con su nombre.
const descargar = visor.locator('[data-visor-descargar]')
await tomar('12-descargar', { descargar, medida: cenido(medida, { margenVertical: 2 }) })
const [bajado] = await Promise.all([pagina.waitForEvent('download', { timeout: 30000 }), descargar.click()])
if (bajado.suggestedFilename() !== 'travesano.dxf') throw new Error(`«Descargar» bajó ${bajado.suggestedFilename()}, no travesano.dxf.`)

await cerrar()
console.log(`Capturas de ${formato} listas. El supervisor vio el plano y los DXF de ${CODIGO}, y bajó ${bajado.suggestedFilename()}.`)
