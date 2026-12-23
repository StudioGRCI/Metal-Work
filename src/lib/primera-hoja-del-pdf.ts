/** La primera hoja no tiene ni una línea: no sirve de diseño. */
export class HojaEnBlanco extends Error {}

/**
 * La primera hoja de un PDF, como imagen: con ella se reconoce el plano de un
 * código interno donde no se puede abrir el PDF entero (las listas, el teléfono).
 * Sobre blanco y en JPEG, como `comprimirFoto`, con el lado más largo a
 * `ladoMaximo` píxeles: un plano A2 a esa medida deja leer sus vistas; las cotas
 * se leen en el PDF, que se guarda aparte.
 *
 * Con `pdfjs-dist` y no con `unpdf`, que lee el texto en lo demás: un plano
 * escaneado viene en CCITT o JBIG2 (blanco y negro) o en JPEG 2000, y `unpdf` les
 * quitó sus lectores. Lo decía solo en la consola, daba la hoja en blanco y así
 * se guardaba (auditoría del PR 420). Dibuja en un `Worker`: un plano de varios
 * megas no traba la ventana.
 */
export async function primeraHojaDelPdf(archivo: File, { ladoMaximo = 2000, calidad = 0.85 } = {}): Promise<File> {
  const { getDocument, PDFWorker } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const port = new Worker(new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' })
  const worker = PDFWorker.create({ port })
  const carga = getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), worker, BinaryDataFactory: LectoresDeEscaneos })
  try {
    const pdf = await carga.promise
    const hoja = await pdf.getPage(1)
    const { width, height } = hoja.getViewport({ scale: 1 })
    const vista = hoja.getViewport({ scale: ladoMaximo / Math.max(width, height) })
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.round(vista.width)
    lienzo.height = Math.round(vista.height)
    const contexto = lienzo.getContext('2d')
    if (!contexto) throw new Error('Sin lienzo')
    contexto.fillStyle = '#ffffff'
    contexto.fillRect(0, 0, lienzo.width, lienzo.height)
    await hoja.render({ canvas: lienzo, canvasContext: contexto, viewport: vista }).promise
    if (enBlanco(contexto.getImageData(0, 0, lienzo.width, lienzo.height).data)) throw new HojaEnBlanco()
    const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, 'image/jpeg', calidad))
    if (!blob) throw new Error('Sin imagen')
    return new File([blob], `${archivo.name.replace(/\.[^.]+$/, '') || 'plano'}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
  } finally {
    await carga.destroy()
    worker.destroy()
    port.terminate()
  }
}

/** Los lectores de imágenes de pdf.js, que pide aparte y solo si la hoja los necesita. */
class LectoresDeEscaneos {
  async fetch({ filename }: { filename: string }) {
    const donde = LECTORES[filename]
    const r = donde && (await fetch(donde))
    if (!r || !r.ok) throw new Error(`Sin ${filename}`)
    return new Uint8Array(await r.arrayBuffer())
  }
}

const LECTORES: Record<string, URL | undefined> = {
  'jbig2.wasm': new URL('pdfjs-dist/wasm/jbig2.wasm', import.meta.url),
  'openjpeg.wasm': new URL('pdfjs-dist/wasm/openjpeg.wasm', import.meta.url),
  'qcms_bg.wasm': new URL('pdfjs-dist/wasm/qcms_bg.wasm', import.meta.url),
}

/** Ni una línea: todos los píxeles son blancos, con lugar para el redondeo del dibujo. */
function enBlanco(pixeles: Uint8ClampedArray) {
  for (let i = 0; i < pixeles.length; i += 4) {
    if (pixeles[i] < 250 || pixeles[i + 1] < 250 || pixeles[i + 2] < 250) return false
  }
  return true
}
