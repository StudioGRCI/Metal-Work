/** La primera hoja no tiene ni una línea: no sirve de diseño. */
export class HojaEnBlanco extends Error {}

/**
 * No llegó, o dejó de contestar, lo que abre el PDF: es de la señal y no del
 * archivo, así que el mismo puede entrar al reintentar. Sin distinguirlo, sin
 * señal se le echaba la culpa al plano («puede tener clave o estar dañado»).
 */
export class SinLectorDePdf extends Error {}

/** Cuánto se espera sin que el lector dé una señal: una descarga lenta, o un escaneo grande en un teléfono. */
const SIN_CONTESTAR = 45_000

/**
 * La primera hoja de un PDF, como imagen: con ella se reconoce el plano de un
 * código interno donde no se puede abrir el PDF entero (las listas, el teléfono).
 * Sobre blanco y en JPEG, como `comprimirFoto`, con el lado más largo a
 * `ladoMaximo` píxeles: un plano A2 a esa medida deja leer sus vistas; las cotas
 * se leen en el PDF, que se guarda aparte.
 *
 * Con `pdfjs-dist` y no con `unpdf`, que usan la vista previa y las lecturas de
 * documentos: un plano escaneado viene en CCITT o JBIG2 (blanco y negro) o en
 * JPEG 2000, y `unpdf` les quitó sus lectores. Lo decía solo en la consola, daba
 * la hoja en blanco y así se guardaba (auditoría del PR 420). El archivo se lee y
 * se descomprime en un `Worker`, y la hoja se pinta por tramos: un plano de
 * varios megas no traba la ventana.
 *
 * pdf.js, el programa del `Worker` y los lectores de escaneos se bajan recién
 * aquí, con la señal del taller, y si uno no llega nadie lo dice: sin el programa,
 * «abriendo el PDF…» no terminaba nunca; sin el lector, el plano se guardaba con
 * su marco y sin su dibujo. Cualquiera de los tres corta con `SinLectorDePdf`.
 */
export async function primeraHojaDelPdf(archivo: File, { ladoMaximo = 2000, calidad = 0.85 } = {}): Promise<File> {
  const datos = new Uint8Array(await archivo.arrayBuffer())
  const { getDocument, PDFWorker } = await bajarPdfJs()
  const port = new Worker(new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' })
  const lector = vigilar(port)
  const worker = PDFWorker.create({ port })
  const carga = getDocument({ data: datos, worker, BinaryDataFactory: lectoresDeEscaneos(lector.cortar) })

  async function dibujar() {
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
    const tarea = hoja.render({ canvas: lienzo, canvasContext: contexto, viewport: vista })
    // Pintar también es avanzar, aunque el `Worker` ya haya mandado todo.
    tarea.onContinue = (sigue: () => void) => {
      lector.avanza()
      sigue()
    }
    await tarea.promise
    if (enBlanco(contexto.getImageData(0, 0, lienzo.width, lienzo.height).data)) throw new HojaEnBlanco()
    const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, 'image/jpeg', calidad))
    if (!blob) throw new Error('Sin imagen')
    return new File([blob], `${archivo.name.replace(/\.[^.]+$/, '') || 'plano'}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
  }

  try {
    return await Promise.race([dibujar(), lector.seCorto])
  } finally {
    lector.parar()
    // Sin esperarlo: pdf.js le pide al `Worker` que termine, y el que se cayó no contesta.
    void Promise.race([carga.destroy(), new Promise((sigue) => setTimeout(sigue, 2_000))])
      .catch(() => {})
      .finally(() => {
        worker.destroy()
        port.terminate()
      })
  }
}

/**
 * Una descarga que se queda muda no falla nunca, y `import` tampoco: ningún PDF se
 * abría en esa pestaña. «Reintentar» espera la misma descarga: si no llega, solo
 * volver a cargar la pantalla la pide otra vez, y el aviso lo dice.
 */
function bajarPdfJs() {
  return new Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')>((listo, falla) => {
    const reloj = relojDeSilencio(() => falla(new SinLectorDePdf('pdf.js no terminó de bajar')))
    import('pdfjs-dist/legacy/build/pdf.mjs')
      .then(listo, (e) => falla(new SinLectorDePdf('Sin pdf.js', { cause: e })))
      .finally(reloj.parar)
  })
}

/** Corre `alCallar` si pasa `SIN_CONTESTAR` sin que nadie llame a `avanza`. */
function relojDeSilencio(alCallar: () => void) {
  let reloj: ReturnType<typeof setTimeout>
  function avanza() {
    clearTimeout(reloj)
    // Con la pantalla apagada, o en otra pestaña, el navegador deja de pintar: esa espera no cuenta.
    reloj = setTimeout(() => (document.hidden ? avanza() : alCallar()), SIN_CONTESTAR)
  }
  avanza()
  return { avanza, parar: () => clearTimeout(reloj) }
}

/** Avisa si el `Worker` no llega, se cae o deja de contestar: pdf.js no mira ninguna de las tres. */
function vigilar(port: Worker) {
  let cortar: (motivo: string) => void = () => {}
  const seCorto = new Promise<never>((_, falla) => {
    cortar = (motivo) => falla(new SinLectorDePdf(motivo))
  })
  const { avanza, parar: pararReloj } = relojDeSilencio(() => cortar('El lector dejó de contestar'))
  const seCayo = () => cortar('El lector no llegó o se cayó')
  port.addEventListener('message', avanza)
  port.addEventListener('error', seCayo)
  return {
    seCorto,
    avanza,
    cortar,
    parar() {
      pararReloj()
      port.removeEventListener('message', avanza)
      port.removeEventListener('error', seCayo)
    },
  }
}

/**
 * Los lectores de imágenes de pdf.js, que pide aparte y solo si la hoja los
 * necesita. Si uno no baja, pdf.js sigue sin esa imagen y no lo dice: se corta.
 */
function lectoresDeEscaneos(cortar: (motivo: string) => void) {
  return class {
    async fetch({ filename }: { filename: string }) {
      const donde = LECTORES[filename]
      if (!donde) throw new Error(`Sin ${filename}`)
      try {
        const r = await fetch(donde, { signal: AbortSignal.timeout(SIN_CONTESTAR) })
        if (!r.ok) throw new Error(`${r.status}`)
        return new Uint8Array(await r.arrayBuffer())
      } catch (e) {
        cortar(`Sin ${filename}`)
        throw e
      }
    }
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
