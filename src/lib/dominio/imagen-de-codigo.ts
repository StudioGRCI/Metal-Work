/**
 * La imagen del diseño de un código interno (migración 20261231100000): la pone
 * el Tramitador y la ven los puestos que buscan la unidad por su código. Puro:
 * lo usan la pantalla, sus acciones y las consultas.
 */

/** El bucket privado y lo que puede pesar cada imagen ya achicada (`file_size_limit`). */
export const BUCKET_IMAGENES_CODIGO = 'imagenes-codigo'
export const MAXIMO_MB_IMAGEN_CODIGO = 5
/** A cuántos píxeles se guarda el lado más largo: que las líneas y las cotas del dibujo se lean. */
export const LADO_IMAGEN_CODIGO = 2000

/** La imagen vigente: cuál es, su ruta y, si se pudo firmar, su enlace por una hora para abrirla en grande. */
export type ImagenDeCodigo = { id: string; ruta: string; url: string | null }

/** La de una ficha: la imagen, `null` si no tiene, o que no se pudo leer si tiene. */
export type ImagenLeida = ImagenDeCodigo | null | 'sin-leer'

/**
 * A cuántos píxeles se pide la imagen que va en un cuadro: la de una fila o la
 * de una ficha, y la de la galería. Entera pesaba cientos de kilobytes para un
 * cuadro de 80 px.
 */
export const ANCHOS_DE_MINIATURA = { chica: 320, mediana: 800 } as const
export type TamanoDeMiniatura = keyof typeof ANCHOS_DE_MINIATURA

/** La imagen achicada. El enlace no cambia, así que el navegador la guarda y no la vuelve a bajar en cada visita. */
export function enlaceDeMiniatura(id: string, tamano: TamanoDeMiniatura) {
  return `/codigos-internos/imagen/${id}?tamano=${tamano}`
}
