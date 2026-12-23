import { type AdjuntoRepetido, registrarAdjunto } from '@/app/(app)/ordenes/[id]/acciones-adjuntos'
import { motivoDeSubida, type ResultadoAccion } from '@/lib/acciones'
import { laPestanaEsDeLaVersionAnterior, quitarConLaCuenta, SE_ACTUALIZO_EL_SISTEMA, seCerroLaSesion, seguirConLaCuentaDeLaPestana, SESION_CERRADA, SESION_CERRADA_EN_DUDA } from '@/lib/envio'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { createClient } from '@/lib/supabase/client'
import type { ParteDeFicha } from '@/lib/dominio/ficha-tecnica'
import { anotarSinDejarloSuelto, subirArchivoPrivado } from '@/lib/subida-privada'

/**
 * Subir un archivo a la orden, desde el navegador (migración 099).
 *
 * El archivo va directo a Storage —bucket `adjuntos-ot`, ruta `ot/{orden}/…`,
 * que es de donde las políticas sacan de qué orden es— y después una acción lo
 * anota en `ot_adjuntos`. Si la anotación falla, el archivo se quita: no queda
 * un archivo suelto que nadie ve (`anotarSinDejarloSuelto`).
 */
export const MAXIMO_ADJUNTO_MB = 20

/** Sin respuesta al anotarlo: no se sabe si quedó, y la pantalla no puede decir que no. */
export const NO_SE_SABE_SI_QUEDO = 'No llegó la respuesta. Recarga la orden y mira si el archivo quedó antes de volver a subirlo.'

const TIPOS = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  png: 'image/png',
} as const

// Los que quedaron sin respuesta: con la sesión cerrada después, «vuelve a
// enviarlo» dejaba el mismo archivo dos veces en la orden.
const enDuda = new Set<string>()

export async function subirAdjunto(
  ordenId: string,
  archivo: File,
  tipo: 'ORDEN' | 'CRONOGRAMA' | 'OC_CLIENTE',
): Promise<ResultadoAccion> {
  const esPdf = archivo.type === TIPOS.pdf || /\.pdf$/i.test(archivo.name)
  const esExcel = archivo.type === TIPOS.xlsx || /\.xlsx$/i.test(archivo.name)
  const esJpg = archivo.type === TIPOS.jpg || /\.jpe?g$/i.test(archivo.name)
  const esPng = archivo.type === TIPOS.png || /\.png$/i.test(archivo.name)

  if (tipo === 'ORDEN' && !esPdf) return { ok: false, error: 'La orden se sube en PDF.' }
  if (tipo === 'CRONOGRAMA' && !esExcel) return { ok: false, error: 'El cronograma se sube en Excel (.xlsx).' }
  // La OC del cliente llega como la manda el cliente: en PDF o en foto (migración 20261210700000).
  if (tipo === 'OC_CLIENTE' && !esPdf && !esJpg && !esPng) return { ok: false, error: 'La OC del cliente se sube en PDF o en foto (JPG o PNG).' }
  if (archivo.size > MAXIMO_ADJUNTO_MB * 1024 * 1024) {
    return { ok: false, error: `El archivo pesa más de ${MAXIMO_ADJUNTO_MB} MB.` }
  }

  const ext = tipo === 'CRONOGRAMA' ? 'xlsx' : tipo === 'OC_CLIENTE' && !esPdf ? (esJpg ? 'jpg' : 'png') : 'pdf'
  // La OC lleva su nombre propio: la política solo deja anotar `oc-cliente-<uuid>` como OC.
  const ruta = `ot/${ordenId}/${tipo === 'OC_CLIENTE' ? 'oc-cliente-' : ''}${crypto.randomUUID()}.${ext}`
  const contentType = TIPOS[ext]
  const supabase = createClient()

  const cual = `${ordenId}|${tipo}`
  if (enDuda.has(cual) && seCerroLaSesion()) return { ok: false, error: SESION_CERRADA_EN_DUDA }
  // La cadena pudo empezar con la cuenta de la pantalla y llegar aquí con la
  // de otra pestaña: el archivo saldría a su nombre (`seguirConLaCuentaDeLaPestana`).
  seguirConLaCuentaDeLaPestana()
  // La pestaña ya se sabe de antes del último despliegue: la acción que lo
  // anotaría no va a entrar, así que ni se sube (trigésima pasada).
  if (laPestanaEsDeLaVersionAnterior()) return { ok: false, error: SE_ACTUALIZO_EL_SISTEMA }
  const { error } = await subirARutaNueva(supabase.storage.from('adjuntos-ot'), ruta, archivo, contentType, quitarConLaCuenta)
  if (error) {
    // Un rechazo con la sesión de otra cuenta no es «No tienes permiso»: es el corte.
    seguirConLaCuentaDeLaPestana()
    return { ok: false, error: `No se pudo subir el archivo. ${motivoDeSubida(error)}` }
  }

  const datos = new FormData()
  datos.set('orden_id', ordenId)
  datos.set('tipo', tipo)
  datos.set('nombre_archivo', archivo.name.slice(0, 200))
  datos.set('ruta_storage', ruta)
  datos.set('mime_type', contentType)
  datos.set('tamano_bytes', String(archivo.size))

  // Si la base dice que no, el archivo se quita: un archivo en Storage que
  // ninguna fila nombra no lo ve nadie más que quien lo subió. Pasó una vez con
  // el Excel de un cronograma. Sin respuesta se pregunta otra vez con la misma
  // ruta, que `ot_adjuntos` no deja repetir.
  const quedo = await anotarSinDejarloSuelto({
    bucket: 'adjuntos-ot',
    ruta,
    // `datos` (el archivo repetido) es solo de la ficha técnica, que no pasa por aquí.
    anotar: async () => {
      const r = await registrarAdjunto(null, datos)
      return r.ok ? { ok: true, mensaje: r.mensaje } : r
    },
    sinRespuesta: NO_SE_SABE_SI_QUEDO,
  })
  if (quedo.ok) enDuda.delete(cual)
  else if (quedo.error === NO_SE_SABE_SI_QUEDO) enDuda.add(cual)
  else if (quedo.error === SESION_CERRADA && enDuda.has(cual)) return { ok: false, error: SESION_CERRADA_EN_DUDA }
  return quedo
}

/**
 * Un archivo de la ficha técnica de la unidad: las medidas generales o las
 * vistas (migración 20261203200000). Van varios seguidos, así que cada uno
 * lleva su `id` fijo: la ruta es la misma al reenviar y el que ya quedó no se
 * repite (`subirArchivoPrivado`; la acción reconoce su misma ruta).
 */
export async function subirParteDeFicha(
  ordenId: string,
  archivo: File,
  parte: ParteDeFicha,
  id: string,
  /** De varios seguidos, solo el último repinta la pantalla. */
  ultimo = true,
): Promise<ResultadoAccion<AdjuntoRepetido>> {
  const esPdf = archivo.type === TIPOS.pdf || /\.pdf$/i.test(archivo.name)
  const esJpg = archivo.type === TIPOS.jpg || /\.jpe?g$/i.test(archivo.name)
  const esPng = archivo.type === TIPOS.png || /\.png$/i.test(archivo.name)
  if (!esPdf && !esJpg && !esPng) return { ok: false, error: 'La ficha técnica se sube en PDF o en foto (JPG o PNG).' }
  if (archivo.size < 1) return { ok: false, error: 'El archivo está vacío: elige otro.' }
  if (archivo.size > MAXIMO_ADJUNTO_MB * 1024 * 1024) return { ok: false, error: `El archivo pesa más de ${MAXIMO_ADJUNTO_MB} MB.` }

  const ext = esPdf ? 'pdf' : esJpg ? 'jpg' : 'png'
  // Con nombre propio: la política de Diseño solo le deja subir `ficha-…`.
  const ruta = `ot/${ordenId}/ficha-${id}.${ext}`
  const datos = new FormData()
  datos.set('orden_id', ordenId)
  datos.set('tipo', 'FICHA_VEHICULO')
  datos.set('parte', parte)
  if (!ultimo) datos.set('sin_repintar', '1')
  datos.set('nombre_archivo', archivo.name.slice(0, 200))
  datos.set('ruta_storage', ruta)
  datos.set('mime_type', TIPOS[ext])
  datos.set('tamano_bytes', String(archivo.size))
  return subirArchivoPrivado({ bucket: 'adjuntos-ot', ruta, archivo, contentType: TIPOS[ext], registrar: () => registrarAdjunto(null, datos) })
}
