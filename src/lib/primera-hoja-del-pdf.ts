/**
 * La primera hoja de un PDF, como imagen. Solo corre en el navegador: el diseño
 * de un código interno se reconoce por su dibujo, y Diseño lo entrega en PDF.
 * Sobre blanco y en JPEG, como `comprimirFoto`, con el lado más largo a
 * `ladoMaximo` píxeles: un plano A2 a esa medida deja leer sus vistas; las cotas
 * se leen en el PDF, que se guarda aparte.
 */
export async function primeraHojaDelPdf(archivo: File, { ladoMaximo = 2000, calidad = 0.85 } = {}): Promise<File> {
  const { getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(await archivo.arrayBuffer()))
  try {
    const hoja = await pdf.getPage(1)
    const { width, height } = hoja.getViewport({ scale: 1 })
    const vista = hoja.getViewport({ scale: ladoMaximo / Math.max(width, height) })
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.max(1, Math.round(vista.width))
    lienzo.height = Math.max(1, Math.round(vista.height))
    const contexto = lienzo.getContext('2d')
    if (!contexto) throw new Error('Sin lienzo')
    contexto.fillStyle = '#ffffff'
    contexto.fillRect(0, 0, lienzo.width, lienzo.height)
    await hoja.render({ canvas: lienzo, canvasContext: contexto, viewport: vista }).promise
    const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, 'image/jpeg', calidad))
    if (!blob) throw new Error('Sin imagen')
    return new File([blob], `${archivo.name.replace(/\.[^.]+$/, '') || 'plano'}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
  } finally {
    void pdf.cleanup()
  }
}
