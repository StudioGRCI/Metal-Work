/**
 * La ficha técnica INVENTADA de los tres videos que la consultan (en un trámite, en «Planos y etapas» y en el
 * seguimiento por código): dos hojas dibujadas aquí con líneas, las medidas generales y las vistas, para que en el
 * visor se vea un dibujo y no una hoja con tres renglones. No llevan ninguna cifra: la revisión lee una cota con
 * decimales como un importe. No son los planos de ninguna unidad, y la hoja lo dice.
 */
import { cenido, enLaBaseDelBanco, entrar } from './captura.mjs'

const rueda = (x, y = 380, r = 36) => `<circle cx="${x}" cy="${y}" r="${r}"/><circle cx="${x}" cy="${y}" r="${r * 0.55}"/><circle cx="${x}" cy="${y}" r="${r * 0.14}"/>`
const rayas = (desde, hasta, paso, y1, y2) => Array.from({ length: Math.floor((hasta - desde) / paso) + 1 }, (_, i) => `M${desde + i * paso} ${y1} V${y2}`).join(' ')

const CABINA = '<path d="M20 345 V225 L75 130 H180 V345 Z M45 220 L82 148 H160 V220 Z M100 235 V330"/>'
const CARROCERIA = {
  tolva: {
    lateral: `<path d="M205 105 H905 L870 330 H225 Z M205 105 L95 92 M205 125 H902"/><path d="${rayas(300, 800, 100, 125, 330)}" stroke-width="2.5"/>`,
    posterior: '<path d="M20 105 H280 L262 330 H38 Z M20 125 H280 M60 145 H240 L230 310 H70 Z"/>',
    superior: `<rect x="205" y="10" width="700" height="240"/><rect x="245" y="50" width="610" height="160"/><path d="M205 10 L245 50 M905 10 L855 50 M205 250 L245 210 M905 250 L855 210"/>`,
  },
  plataforma: {
    lateral: `<rect x="205" y="290" width="700" height="40"/><rect x="205" y="140" width="16" height="150"/><path d="${rayas(275, 835, 70, 290, 330)}" stroke-width="2.5"/>`,
    posterior: '<rect x="20" y="290" width="260" height="40"/><rect x="35" y="140" width="230" height="150"/><path d="M112 140 V290 M188 140 V290"/>',
    superior: `<rect x="205" y="10" width="700" height="240"/><path d="M221 10 V250 M221 58 H905 M221 106 H905 M221 154 H905 M221 202 H905" stroke-width="2.5"/>`,
  },
}
const PISO = (ancho) => `<path d="M0 418 H${ancho}" stroke-width="2.5"/>`

const lateral = (tipo) => `${CABINA}${CARROCERIA[tipo].lateral}<rect x="190" y="334" width="690" height="18"/>${rueda(100)}${rueda(680)}${rueda(765)}${PISO(925)}`
const posterior = (tipo) =>
  `${CARROCERIA[tipo].posterior}<rect x="60" y="334" width="180" height="18"/><rect x="38" y="346" width="48" height="70"/><rect x="214" y="346" width="48" height="70"/>${PISO(300)}`
const frontal =
  '<rect x="30" y="130" width="240" height="215" rx="10"/><path d="M50 150 H250 V225 H50 Z M80 255 H220 M80 275 H220 M80 295 H220"/><circle cx="55" cy="315" r="13"/><circle cx="245" cy="315" r="13"/><rect x="38" y="346" width="48" height="70"/><rect x="214" y="346" width="48" height="70"/>' + PISO(300)
const superior = (tipo) => `<rect x="20" y="20" width="160" height="220" rx="8"/><path d="M50 20 V240 M180 110 H205 M180 150 H205"/>${CARROCERIA[tipo].superior}`

const en = (x, y, dibujo) => `<g transform="translate(${x} ${y})">${dibujo}</g>`
const letrero = (x, y, texto) => `<text x="${x}" y="${y}" text-anchor="middle">${texto}</text>`
/** Una cota sin cifra: su línea, sus dos puntas y el nombre de la medida. */
const cota = (x1, y1, x2, y2, nombre) =>
  y1 === y2
    ? `<path d="M${x1} ${y1 - 14} V${y1 + 14} M${x2} ${y1 - 14} V${y1 + 14} M${x1} ${y1} H${x2}" stroke-width="2.5"/>${letrero((x1 + x2) / 2, y1 + 44, nombre)}`
    : `<path d="M${x1 - 14} ${y1} H${x1 + 14} M${x1 - 14} ${y2} H${x1 + 14} M${x1} ${y1} V${y2}" stroke-width="2.5"/><text transform="translate(${x1 - 20} ${(y1 + y2) / 2}) rotate(-90)" text-anchor="middle">${nombre}</text>`

const HOJAS = {
  MEDIDAS: (tipo) =>
    `<svg viewBox="0 0 1500 880">${en(110, 70, lateral(tipo) + cota(20, 480, 905, 480, 'Largo') + cota(-30, tipo === 'tolva' ? 92 : 130, -30, 418, 'Alto'))}${en(1140, 70, posterior(tipo) + cota(20, 480, 280, 480, 'Ancho'))}${letrero(572, 670, 'De costado')}${letrero(1290, 670, 'De atrás')}</svg>`,
  VISTAS: (tipo) =>
    `<svg viewBox="0 0 1500 880">${en(60, -60, lateral(tipo)) + letrero(522, 410, 'Vista lateral')}${en(1120, -60, posterior(tipo)) + letrero(1270, 410, 'Vista posterior')}${en(60, 510, superior(tipo)) + letrero(522, 810, 'Vista superior')}${en(1120, 340, frontal) + letrero(1270, 810, 'Vista frontal')}</svg>`,
}

async function hojaEnPdf(contexto, parte, titulo, tipo) {
  const pagina = await contexto.newPage()
  await pagina.setContent(`<!doctype html><style>
      @page { size: 420mm 297mm; margin: 0 } body { margin: 0; font-family: Arial, sans-serif; color: #111 }
      section { position: relative; box-sizing: border-box; width: 420mm; height: 296mm; padding: 8mm }
      div { box-sizing: border-box; height: 100%; border: 1mm solid #111 }
      svg { position: absolute; left: 25mm; top: 14mm; width: 370mm; fill: none; stroke: #111; stroke-width: 4; stroke-linejoin: round }
      text { font: 32px Arial, sans-serif; fill: #111; stroke: none }
      p { position: absolute; left: 50%; bottom: 8mm; transform: translateX(-50%); margin: 0; text-align: center; white-space: nowrap; padding: 4mm 7mm; border: 1mm solid #111; background: #fff; font-size: 9mm; line-height: 1.3 }
    </style><section><div></div>${HOJAS[parte](tipo)}<p>${titulo}<br>Documento de prueba: no es un plano real</p></section>`)
  const buffer = await pagina.pdf({ width: '420mm', height: '297mm', printBackground: true })
  await pagina.close()
  return buffer
}

/**
 * Fuera de cámara: Diseño adjunta la ficha técnica de esa unidad, con su cuenta, si todavía no la tiene. `tipo` es la
 * carrocería que se dibuja: 'tolva' o 'plataforma'. Si ya la tiene y no es la dibujada aquí (la dejó
 * `como-adjuntar-la-ficha-tecnica-de-una-unidad`, que sube dos hojas de texto), se detiene.
 */
export async function conFichaTecnica(codigo, tipo, formato) {
  // Las hojas de texto de ese otro video pesan cerca de 1 KB; las dibujadas, más de 10.
  const sinDibujo = enLaBaseDelBanco(`select count(*) from ot_adjuntos a join ordenes_trabajo o on o.id = a.orden_id join unidades u on u.id = o.unidad_id
    where a.tipo = 'FICHA_VEHICULO' and u.codigo_interno = '${codigo}' and a.tamano_bytes < 5000`)
  if (Number(sinDibujo)) {
    throw new Error(`${codigo} ya tiene la ficha de «Cómo adjuntar la ficha técnica de una unidad», que no lleva dibujo: rehacer el banco antes de capturar.`)
  }
  const archivos = { MEDIDAS: 'medidas-generales.pdf', VISTAS: 'vistas-de-la-unidad.pdf' }
  const { pagina, contexto, ir } = await entrar('diseno', formato)
  await ir(`/diseno/codigo?codigo=${encodeURIComponent(codigo)}`)
  const adjuntar = pagina.getByRole('button', { name: 'Adjuntar ficha técnica' }).first()
  await adjuntar.waitFor()
  if ((await pagina.locator('main [data-ficha]').count()) === 0) {
    const hojas = {
      MEDIDAS: await hojaEnPdf(contexto, 'MEDIDAS', 'MEDIDAS GENERALES', tipo),
      VISTAS: await hojaEnPdf(contexto, 'VISTAS', 'VISTAS DE LA UNIDAD', tipo),
    }
    await adjuntar.click()
    const ventana = pagina.locator('[role="dialog"]')
    for (const [parte, name] of Object.entries(archivos)) {
      await ventana.locator(`input[type="file"][name="${parte}"]`).setInputFiles({ name, mimeType: 'application/pdf', buffer: hojas[parte] })
    }
    await ventana.getByRole('button', { name: 'Adjuntar', exact: true }).click()
    await ventana.waitFor({ state: 'detached', timeout: 30000 })
  }
  await contexto.close()
}

/** Dónde está el dibujo en cada hoja (izquierda, arriba, derecha y abajo, en mm): la hoja entera no cabe con la cámara acercada. */
const DIBUJO = { MEDIDAS: [28, 48, 384, 187], VISTAS: [36, 18, 379, 220] }
const soloElDibujo = (hoja, parte) => ({
  scrollIntoViewIfNeeded: async () => {},
  first: () => ({
    boundingBox: async () => {
      const { x, y, width } = await hoja.boundingBox()
      const [izquierda, arriba, derecha, abajo] = DIBUJO[parte].map((mm) => (mm * width) / 420)
      return { x: x + izquierda, y: y + arriba, width: derecha - izquierda, height: abajo - arriba }
    },
  }),
})

/**
 * El renglón de cada parte con su archivo, para resaltarlo solo o dentro de la tarjeta: el ícono, el nombre, el tamaño
 * y la fecha. El rótulo de la izquierda queda fuera: con él el recuadro es tan ancho que pisa el renglón de al lado.
 */
export function partesDeLaFicha(tarjeta) {
  const parte = (n) => tarjeta.locator('[data-parte-de-ficha]').nth(n)
  const renglon = { margenVertical: 0 }
  return {
    rotulos: cenido(parte(0).locator('dt'), renglon),
    medidas: cenido(parte(0).locator('[data-ficha]').first(), renglon),
    vistas: cenido(parte(1).locator('[data-ficha]').first(), renglon),
  }
}

/**
 * Toca el archivo de esa parte ('MEDIDAS' o 'VISTAS') y espera a que el visor lo dibuje. Devuelve lo que el video
 * señala: el dibujo, los mandos de abajo (alejar, el aumento, acercar y girar) y los tres botones de arriba.
 */
export async function abrirEnElVisor(pagina, tarjeta, parte) {
  await tarjeta.locator(`[data-parte="${parte}"] a`).first().click()
  const visor = pagina.locator('dialog[data-visor-de-archivos]')
  await visor.locator('[data-hoja="1"][data-estado="lista"] canvas').waitFor({ timeout: 60000 })
  await pagina.mouse.move(0, 0)
  return {
    dibujo: soloElDibujo(visor.locator('[data-hoja="1"]'), parte),
    mandos: cenido(visor.locator('[data-visor-alejar]').locator('xpath=..')),
    descargar: visor.locator('[data-visor-descargar]'),
    aparte: visor.locator('a[data-abrir-aparte]'),
    cerrar: visor.locator('[data-visor-cerrar]'),
  }
}
