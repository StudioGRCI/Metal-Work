/**
 * El enlace firmado de Storage que baja el archivo con este nombre; con `true`,
 * con el nombre con que quedó guardado.
 *
 * No se usa la opción `download` de `createSignedUrl`: supabase-js la codifica
 * dos veces (`URLSearchParams` y después `encodeURI` sobre todo el enlace), y un
 * nombre con tilde o eñe bajaba como «Cotizaci%C3%B3n QA-1.pdf» (banco local,
 * 2026-10-27; el banco responde como Supabase). Aquí se codifica una sola vez.
 */
export function bajarComo(enlace: string, nombre: string | true): string {
  const separador = enlace.includes('?') ? '&' : '?'
  return `${enlace}${separador}download=${nombre === true ? '' : encodeURIComponent(nombre)}`
}

/**
 * Quién baja una cotización con su nombre por `/cotizaciones/pdf/archivo/[id]`.
 * La ruta lo exige y cada pantalla que ofrece «Descargar» lo mira antes: un
 * botón que lleva a «sin permiso» no se muestra.
 */
export const PERMISOS_BAJAR_COTIZACION = ['cotizaciones.ver_pdf_comercial', 'cotizaciones.ver_aprobadas', 'tesoreria.ver_documentos']

/** La ruta que baja la cotización con el nombre con que se subió. */
export function rutaParaBajarCotizacion(cotizacion: string): string {
  return `/cotizaciones/pdf/archivo/${cotizacion}`
}

/** El nombre que el servidor le puso al archivo, de su `Content-Disposition`. */
export function nombreDeLaDescarga(respuesta: Response, porOmision: string): string {
  const crudo = respuesta.headers.get('content-disposition') ?? ''
  return /filename="([^"]+)"/.exec(crudo)?.[1] ?? porOmision
}

/** Lo guarda con un enlace del mismo origen con `download`: no abre otra ventana ni sale de la pantalla. */
export function guardarEnElEquipo(archivo: File): void {
  const url = URL.createObjectURL(archivo)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = archivo.name
  enlace.hidden = true
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
