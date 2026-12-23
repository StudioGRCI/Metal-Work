import { claseDelArchivo, DXF_EN_GRANDE_HASTA, enlaceVueltoAFirmar, esEnlaceQueVence, nombreParaGuardar, nombreQueDiceElServidor, type ClaseDeArchivo } from '@/lib/dominio/archivos'
import { DxfIlegible, leerDxf, textoDelDxf, type DibujoDxf } from '@/lib/dominio/dxf'
import { tamanoArchivo } from '@/lib/format'

const DXF_A_MANO = 120
const dxfLeidos = new Map<string, Leido>()

/** El archivo traído y lo que es por dentro. `url`: el enlace que sirvió. `aviso`: por qué no se puede ver aquí. */
export type Leido = { archivo: File; clase: ClaseDeArchivo; url: string; dibujo?: DibujoDxf; aviso?: string }
/** Por qué no se pudo abrir, para leerlo en la pantalla. */
export class NoSeAbre extends Error {}

const SESION_TERMINADA = 'Tu sesión terminó. Vuelve a entrar para ver el archivo.'
/** La página pedida otra vez, con sus enlaces recién firmados: sirve para los demás archivos de la misma pantalla. */
let paginaRecienPedida: { de: string; texto: string; hasta: number } | null = null

/**
 * El enlace de Storage vence a los diez minutos, y la pantalla abierta toda la
 * mañana lo tiene vencido. Se pide la página aparte y se toma de ahí la firma
 * nueva: la que la persona tiene delante no se refresca, porque sin conexión o
 * sin sesión el refresco la recargaba entera y se llevaba la ventana del pago
 * con lo escrito.
 */
async function renovar(vencido: string, corte: AbortSignal): Promise<string | null> {
  const de = location.href
  if (paginaRecienPedida?.de !== de || performance.now() > paginaRecienPedida.hasta) {
    const r = await fetch(de, { signal: corte, credentials: 'same-origin', cache: 'no-store' }).catch(() => null)
    if (corte.aborted) throw corte.reason
    if (r?.redirected && new URL(r.url).pathname.startsWith('/ingresar')) throw new NoSeAbre(SESION_TERMINADA)
    if (!r?.ok) return null
    paginaRecienPedida = { de, texto: await r.text(), hasta: performance.now() + 5 * 60_000 }
  }
  return enlaceVueltoAFirmar(new URL(vencido, de).href, paginaRecienPedida.texto)
}

/** Pide el archivo de un enlace. Los DXF ya leídos por una miniatura no se piden otra vez. */
export async function traerArchivo(url: string, titulo: string, corte: AbortSignal, yaRenovado = false): Promise<Leido> {
  // La miniatura lo pide con la ruta y el visor con la dirección entera del enlace.
  const llave = new URL(url, location.href).href
  const yaLeido = dxfLeidos.get(llave)
  if (yaLeido) return yaLeido
  let r: Response
  try {
    // Una miniatura ya pudo dejar la foto guardada sin el permiso para leerla desde aquí: se pide otra vez.
    r = await fetch(url, { signal: corte, credentials: 'same-origin' }).catch((e) => {
      if (corte.aborted) throw e
      return fetch(url, { signal: corte, credentials: 'same-origin', cache: 'reload' })
    })
  } catch (e) {
    if (corte.aborted) throw e
    throw new NoSeAbre('No se pudo traer el archivo. Revisa la conexión y vuelve a intentar.')
  }
  const tipo = (r.headers.get('content-type') ?? '').split(';')[0].trim()
  const llego = r.redirected ? new URL(r.url).pathname : ''
  if (llego.startsWith('/ingresar')) throw new NoSeAbre(SESION_TERMINADA)
  if (llego.startsWith('/sin-permiso')) throw new NoSeAbre('Tu puesto no puede abrir este archivo.')
  if (!r.ok && !yaRenovado && esEnlaceQueVence(url)) {
    const nuevo = await renovar(url, corte)
    if (!nuevo) throw new NoSeAbre('El enlace de este archivo venció. Guarda lo que estés escribiendo, vuelve a cargar la página y ábrelo otra vez.')
    return traerArchivo(nuevo, titulo, corte, true)
  }
  if (!r.ok) {
    const deAqui = new URL(r.url).origin === location.origin
    const dicho = tipo === 'text/plain' || (deAqui && /json|html/.test(tipo)) ? await r.text().catch(() => '') : ''
    let motivo = dicho
    // La ficha técnica lo dice en una página, para quien la abre aparte.
    if (tipo === 'text/html') motivo = new DOMParser().parseFromString(dicho, 'text/html').querySelector('[data-motivo]')?.textContent ?? ''
    if (tipo === 'application/json') {
      try {
        motivo = String((JSON.parse(dicho) as { error?: unknown }).error ?? '')
      } catch {
        motivo = ''
      }
    }
    throw new NoSeAbre(motivo.trim() || 'El archivo no está disponible ahora.')
  }
  if (tipo === 'text/html') throw new NoSeAbre('El archivo no está disponible ahora.')
  const contenido = await r.blob()
  if (contenido.size === 0) throw new NoSeAbre('El archivo está vacío: se guardó sin contenido. Hay que volver a subirlo.')
  const bytes = new Uint8Array(await contenido.slice(0, 4000).arrayBuffer())
  const clase = claseDelArchivo(bytes, tipo)
  const nombre = nombreParaGuardar(titulo, nombreQueDiceElServidor(r.headers.get('content-disposition')), clase, tipo)
  const archivo = new File([contenido], nombre, { type: tipo })
  if (clase !== 'dxf') return { archivo, clase, url: llave }
  if (contenido.size > DXF_EN_GRANDE_HASTA) return { archivo, clase: 'otro', url: llave, aviso: `El dibujo pesa ${tamanoArchivo(contenido.size)}: es demasiado grande para verlo aquí.` }
  let leido: Leido
  try {
    leido = { archivo, clase, url: llave, dibujo: leerDxf(textoDelDxf(new Uint8Array(await contenido.arrayBuffer()))) }
  } catch (e) {
    leido = { archivo, clase: 'otro', url: llave, aviso: e instanceof DxfIlegible ? e.message : 'No se pudo dibujar este DXF.' }
  }
  dxfLeidos.set(llave, leido)
  // Un juego grande no llena la memoria del teléfono: se va el que entró primero.
  if (dxfLeidos.size > DXF_A_MANO) dxfLeidos.delete(dxfLeidos.keys().next().value!)
  return leido
}
