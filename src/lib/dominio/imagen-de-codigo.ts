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

/** La imagen vigente: su ruta y, si se pudo firmar, su enlace por una hora. */
export type ImagenDeCodigo = { ruta: string; url: string | null }

/** La de una ficha: la imagen, `null` si no tiene, o que no se pudo leer si tiene. */
export type ImagenLeida = ImagenDeCodigo | null | 'sin-leer'
