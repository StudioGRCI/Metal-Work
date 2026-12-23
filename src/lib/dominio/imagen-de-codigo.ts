/**
 * El diseño de un código interno (migración 20261231100000): una imagen o el PDF
 * del plano, cuya primera hoja se guarda como imagen. Lo pone el Tramitador y lo
 * ven los puestos que buscan la unidad por su código. Puro: lo usan la pantalla,
 * sus acciones y las consultas.
 */

/** El bucket privado y lo que puede pesar cada imagen ya achicada y cada PDF: los mismos topes que mira la base. */
export const BUCKET_IMAGENES_CODIGO = 'imagenes-codigo'
export const MAXIMO_MB_IMAGEN_CODIGO = 5
export const MAXIMO_MB_PDF_CODIGO = 20
/** A cuántos píxeles se guarda el lado más largo: que se lean las vistas del dibujo. Las cotas de un plano A2, en su PDF. */
export const LADO_IMAGEN_CODIGO = 2000

/**
 * El diseño vigente: cuál es, la ruta de su imagen y, si se pudo firmar, su enlace
 * por una hora para verla en grande. `pdf`, si salió de un plano: `abre` si quien
 * mira puede abrirlo completo (`ve_pdf_de_codigos`), `no-abre` si solo ve su
 * primera hoja, y la ventana se lo dice; `null` si se puso una imagen.
 */
export type ImagenDeCodigo = { id: string; ruta: string; url: string | null; pdf: 'abre' | 'no-abre' | null }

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

/** El PDF completo del diseño: la ruta firma el enlace en el momento del toque. */
export function enlaceDelPdf(id: string) {
  return `/codigos-internos/imagen/${id}/pdf`
}
