/**
 * Qué enlaces abre el visor de archivos y qué es cada archivo por dentro.
 *
 * El visor escucha los enlaces que ya abrían otra pestaña (`target="_blank"`) y
 * se queda con los que llevan a un archivo: los de Storage y las rutas propias
 * que entregan uno. Así una pantalla nueva lo tiene sin hacer nada.
 */

export type ClaseDeArchivo = 'pdf' | 'imagen' | 'dxf' | 'otro'

/** Las rutas de la aplicación que entregan un archivo y no una página. La prueba las cruza con los `route.ts`. */
export const RUTAS_DE_ARCHIVO: readonly RegExp[] = [
  /^\/almacen\/movimientos\/[^/]+\/(evidencia|formato-firmado)$/,
  /^\/codigos-internos\/imagen\/[^/]+\/pdf$/,
  /^\/compras\/[^/]+\/pdf$/,
  /^\/compras\/guia\/[^/]+$/,
  /^\/compras\/servicios\/[^/]+\/pdf$/,
  /^\/cotizaciones\/pdf\/archivo\/[^/]+$/,
  /^\/diseno\/evaluaciones\/[^/]+\/pdf$/,
  /^\/ficha-tecnica\/[^/]+$/,
  /^\/informe-mensual\/evidencia\/[^/]+$/,
  /^\/ordenes\/[^/]+\/control-vehicular\/pdf$/,
  /^\/ordenes\/[^/]+\/documento$/,
  /^\/ordenes\/[^/]+\/planos\/[^/]+\/archivo$/,
  /^\/planos\/(archivo|dxf)\/[^/]+$/,
  /^\/reportes-diarios\/[^/]+\/pdf$/,
  /^\/requerimientos\/salidas\/[^/]+\/foto$/,
  /^\/tesoreria\/caja-diaria\/captura\/[^/]+$/,
  /^\/tesoreria\/caja-diaria\/cierres\/captura\/[^/]+$/,
  /^\/tramites\/archivo\/[^/]+$/,
  /^\/tramites\/documentacion\/archivo\/[^/]+$/,
  /^\/vehiculos\/[^/]+\/ficha\/pdf$/,
]

/** Lo que el navegador no sabe mostrar: ese enlace sigue bajando el archivo como siempre. */
const SIN_VISTA = /\.(xlsx?|xlsm|csv|docx?|pptx?|zip|rar|7z|dwg|heic|heif)$/i

const DE_STORAGE = /\/storage\/v1\/object\/(sign|public|authenticated)\//

/** Si el archivo que nombra un enlace se puede ver: la ruta propia que lo entrega no dice qué es. */
export const seVeEnElVisor = (nombre: string) => !SIN_VISTA.test(nombre.trim())

/** Si el visor abre ese enlace. `aqui` es la dirección de la pantalla. */
export function esEnlaceDeArchivo(href: string, aqui: string): boolean {
  let url: URL
  try {
    url = new URL(href, aqui)
  } catch {
    return false
  }
  if (!/^https?:$/.test(url.protocol)) return false
  if (DE_STORAGE.test(url.pathname)) return !url.searchParams.has('download') && !SIN_VISTA.test(decodificar(url.pathname))
  if (url.origin !== new URL(aqui).origin) return false
  if (url.searchParams.has('descargar')) return false
  return RUTAS_DE_ARCHIVO.some((r) => r.test(url.pathname)) && !/^(xlsx|docx|excel|word)$/.test(url.searchParams.get('formato') ?? '')
}

/**
 * El PDF que arma la aplicación baja, salvo con `?ver=1`, que lo muestra el
 * navegador: sin eso, «Abrir aparte» dejaba una pestaña en blanco y el archivo
 * en las descargas. Solo para rutas que responden siempre un PDF.
 */
export const verOBajar = (url: string) => (new URL(url).searchParams.get('ver') === '1' ? 'inline' : 'attachment')

/** La dirección de «Abrir aparte»: la misma, y a las rutas de aquí se les pide verlo. */
export function enlaceParaAparte(href: string): string {
  const url = new URL(href)
  if (!RUTAS_DE_ARCHIVO.some((r) => r.test(url.pathname))) return href
  url.searchParams.set('ver', '1')
  return url.href
}

/** Hasta cuánto pesa el DXF que la lista dibuja sola. Los de la empresa no pasan de 100 KB (2026-12-23). */
export const DXF_EN_CHICO_HASTA = 1024 * 1024
/** Y el que se dibuja al abrirlo: uno de 37 MB ocupaba casi 1 GB de memoria. */
export const DXF_EN_GRANDE_HASTA = 10 * 1024 * 1024

/**
 * El mismo enlace de Storage con la firma que trae la página pedida otra vez, o
 * `null` si ahí ya no está. Se busca en el texto de la respuesta y no en sus
 * enlaces: el de una ventana sin abrir viaja solo en los datos de la página.
 */
export function enlaceVueltoAFirmar(vencido: string, pagina: string): string | null {
  const url = new URL(vencido)
  if (!DE_STORAGE.test(url.pathname) || !url.searchParams.has('token')) return null
  const marca = `${url.pathname}?token=`
  for (let i = pagina.indexOf(marca); i !== -1; i = pagina.indexOf(marca, i + 1)) {
    const firma = /^[\w.~-]+/.exec(pagina.slice(i + marca.length, i + marca.length + 4000))?.[0]
    if (!firma || firma === url.searchParams.get('token')) continue
    url.searchParams.set('token', firma)
    return url.href
  }
  return null
}

/** El que promete bajar el archivo lo baja: ahí no se pone el visor en medio. */
export const prometeDescargar = (texto: string) => /^\s*(descargar|bajar)\b/i.test(texto)

/**
 * El título del visor, sacado de lo que dice el enlace: «Ver la captura del
 * saldo» es «Captura del saldo», y «Ver: Informe de avance», «Informe de avance».
 */
export function tituloDelEnlace(texto: string): string {
  const dicho = texto.replace(/\s+/g, ' ').trim()
  const sinVerbo = dicho
    .replace(/^(ver|verla|verlo|abrir|mirar)(:\s*|\s+)((el|la|los|las)\s+)?/i, '')
    .replace(/\s*\(\d[\d.,]*\s*[KMG]?B\)$/i, '')
    .trim()
  return sinVerbo ? sinVerbo.charAt(0).toUpperCase() + sinVerbo.slice(1) : dicho || 'Archivo'
}

/** El enlace de Storage lleva su vencimiento; el de una ruta propia se firma al pedirlo y no vence. */
export const esEnlaceQueVence = (href: string) => DE_STORAGE.test(href)

const empieza = (bytes: Uint8Array, firma: readonly number[], desde = 0) => firma.every((b, i) => bytes[desde + i] === b)
const letras = (t: string) => [...t].map((c) => c.charCodeAt(0))

/** Qué es por dentro: el nombre y el tipo que dice el servidor pueden no serlo. */
export function claseDelArchivo(inicio: Uint8Array, tipo: string): ClaseDeArchivo {
  // La especificación deja hasta un kilobyte delante de «%PDF-».
  for (let i = 0; i < Math.min(1024, inicio.length); i++) if (empieza(inicio, letras('%PDF-'), i)) return 'pdf'
  if (empieza(inicio, [0xff, 0xd8, 0xff]) || empieza(inicio, [0x89, 0x50, 0x4e, 0x47]) || empieza(inicio, letras('GIF8'))) return 'imagen'
  if (empieza(inicio, letras('RIFF')) && empieza(inicio, letras('WEBP'), 8)) return 'imagen'
  const principio = new TextDecoder('latin1').decode(inicio.subarray(0, 4000))
  if (/^(ï»¿)?\s*(999\r?\n[^\n]*\n\s*)*0\r?\n\s*SECTION\b/.test(principio)) return 'dxf'
  return /^image\/(avif|bmp|svg)/.test(tipo) ? 'imagen' : 'otro'
}

/** El nombre con que el servidor entrega el archivo (`Content-Disposition`), si lo dice. */
export function nombreQueDiceElServidor(cabecera: string | null): string | null {
  if (!cabecera) return null
  const utf8 = /filename\*=(?:UTF-8|utf-8)''([^;]+)/.exec(cabecera)?.[1]
  if (utf8) return decodificar(utf8.trim())
  return /filename="?([^";]+)"?/.exec(cabecera)?.[1]?.trim() || null
}

function decodificar(texto: string): string {
  try {
    return decodeURIComponent(texto)
  } catch {
    return texto
  }
}

/** Con qué nombre se guarda: el del archivo si trae su extensión; si no, el título con la que le toca. */
export function nombreParaGuardar(titulo: string, delServidor: string | null, clase: ClaseDeArchivo, tipo: string): string {
  if (delServidor && /\.[a-z0-9]{2,5}$/i.test(delServidor)) return delServidor
  const limpio = titulo.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim() || 'archivo'
  if (/\.(pdf|dxf|jpe?g|png|webp|gif)$/i.test(limpio)) return limpio
  const extension = clase === 'pdf' ? 'pdf' : clase === 'dxf' ? 'dxf' : clase === 'imagen' ? (/png|webp|gif/.exec(tipo)?.[0] ?? 'jpg') : null
  return extension ? `${limpio}.${extension}` : limpio
}
