import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

/**
 * El lector de PDF de la pantalla, con lo que hace falta para los escaneos.
 *
 * `unpdf` (que lee el texto de las cotizaciones, las órdenes y las facturas)
 * viene sin los descifradores de CCITT, JBIG2 y JPEG 2000, y así guarda las
 * hojas casi todo escáner de oficina: la guía o la orden escaneada salía en
 * blanco, sin error ni aviso. Aquí van con la aplicación, y cada uno se baja
 * solo con el primer PDF que lo pide.
 */
const PIEZAS: Record<string, URL> = {
  'jbig2.wasm': new URL('pdfjs-dist/wasm/jbig2.wasm', import.meta.url),
  'openjpeg.wasm': new URL('pdfjs-dist/wasm/openjpeg.wasm', import.meta.url),
  // Los vistos y las viñetas de un formulario que no trae su letra.
  'FoxitDingbats.pfb': new URL('pdfjs-dist/standard_fonts/FoxitDingbats.pfb', import.meta.url),
  'FoxitSymbol.pfb': new URL('pdfjs-dist/standard_fonts/FoxitSymbol.pfb', import.meta.url),
}

export type DocumentoPdf = PDFDocumentProxy

/** Los documentos a los que les faltó una pieza para dibujarse enteros. */
const sinSuPieza = new WeakSet<DocumentoPdf>()

/** El lector no llegó a arrancar: casi siempre, se cortó la red al bajarlo. */
class SinLector extends Error {}

/** Cuánto se espera a que el lector cierre solo antes de cortarlo: uno trabado no contesta nunca. */
const ESPERA_AL_CERRAR = 2000

/**
 * Abre el PDF. Vive hasta que `hasta` se corta: ahí suelta su memoria y su hilo,
 * también si todavía se estaba abriendo.
 */
export async function abrirPdf(archivo: Blob, hasta: AbortSignal): Promise<DocumentoPdf> {
  // `legacy`: el teléfono del taller no siempre tiene el navegador al día.
  const { getDocument, PDFWorker } = await import('pdfjs-dist/legacy/build/pdf.mjs').catch(() => {
    throw new SinLector()
  })
  const data = new Uint8Array(await archivo.arrayBuffer())
  if (hasta.aborted) throw hasta.reason
  let documento: DocumentoPdf | null = null
  class Piezas {
    async fetch({ filename }: { filename: string }) {
      try {
        const pieza = PIEZAS[filename]
        // Las tablas de las letras asiáticas no van con la aplicación.
        if (!pieza) throw new Error(`${filename}: no va con la aplicación`)
        const r = await fetch(pieza)
        if (!r.ok) throw new Error(`${filename}: ${r.status}`)
        return new Uint8Array(await r.arrayBuffer())
      } catch (e) {
        if (documento) sinSuPieza.add(documento)
        throw e
      }
    }
  }
  // Su propio lector, y no el que `pdfjs-dist` elige solo: `unpdf`, al leer una
  // cotización, una orden o una factura, deja el suyo en `globalThis.pdfjsWorker`,
  // y desde ahí todos los escaneos de esa pestaña volvían a salir en blanco.
  const direccion = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString()
  const hilo = new Worker(direccion, { type: 'module' })
  // Sus tipos dicen que `port` solo puede ser nulo; el lector pide el hilo.
  const lector = new PDFWorker({ port: hilo as unknown as null })
  const tarea = getDocument({ data, worker: lector, useSystemFonts: true, BinaryDataFactory: Piezas })
  let suelto = false
  const soltar = () => {
    if (suelto) return
    suelto = true
    const cerrada = tarea.destroy().catch(() => {})
    const cansado = new Promise((listo) => setTimeout(listo, ESPERA_AL_CERRAR))
    void Promise.race([cerrada, cansado]).then(() => {
      lector.destroy()
      hilo.terminate()
    })
  }
  // Si el lector no arranca (se cortó la red al bajarlo) o se traba, `tarea` no contesta nunca.
  const seCorto = new Promise<never>((_, falla) => {
    hilo.addEventListener('error', () => falla(new SinLector()), { once: true })
    hasta.addEventListener(
      'abort',
      () => {
        soltar()
        falla(hasta.reason)
      },
      { once: true },
    )
  })
  try {
    documento = await Promise.race([tarea.promise, seCorto])
    return documento
  } catch (e) {
    soltar()
    throw e
  }
}

/** Por qué no se abrió: con clave o sin red no está dañado, y cada una tiene su salida. */
export type PorQueNoAbre = 'con-clave' | 'sin-lector' | 'no-se-pudo'

export function porQueNoAbre(e: unknown): PorQueNoAbre {
  if (e instanceof SinLector) return 'sin-lector'
  return (e as { name?: string } | null)?.name === 'PasswordException' ? 'con-clave' : 'no-se-pudo'
}

/**
 * Lo que le falta a la página ya dibujada. El lector no da error por ello: lo
 * salta, y la hoja escaneada queda en blanco como si estuviera vacía.
 *
 * Sin una de sus piezas (se cortó la red al pedirla), o con una imagen dañada que
 * se repite en varias páginas, no dice en cuáles hacía falta, así que es del
 * documento: dicho en cada una, salía también en las que estaban completas.
 *
 * La imagen dañada de una sola tinta (una máscara) no deja rastro: no se avisa.
 */
export function loQueLeFalta(documento: DocumentoPdf, hoja: PDFPageProxy): 'algo-del-documento' | 'una-imagen' | null {
  if (sinSuPieza.has(documento)) return 'algo-del-documento'
  for (const [, dato] of hoja.objs) if (dato === null) return 'una-imagen'
  for (const [, dato] of hoja.commonObjs) if (dato === null) return 'algo-del-documento'
  return null
}
