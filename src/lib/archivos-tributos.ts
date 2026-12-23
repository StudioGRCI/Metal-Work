import { motivoDeSubida, type ResultadoAccion } from '@/lib/acciones'
import { MAXIMO_MB_SUBCONTRATOS, TIPOS_ARCHIVO_SUBCONTRATOS } from '@/lib/dominio/subcontratos'
import { BUCKET_TRIBUTOS } from '@/lib/dominio/tributos'
import { laPestanaEsDeLaVersionAnterior, quitarConLaCuenta, SE_ACTUALIZO_EL_SISTEMA, seguirConLaCuentaDeLaPestana, SIN_RESPUESTA } from '@/lib/envio'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { anotarSinDejarloSuelto } from '@/lib/subida-privada'
import { createClient } from '@/lib/supabase/client'

/**
 * Subir la declaración de una orden de tributos o el comprobante de su
 * compensación (Contabilidad), o la constancia de su pago (Tesorería), desde el
 * navegador (migración 20261230601000). Bucket
 * `tributos`, ruta `{orden}/{archivo}`: la carpeta de la declaración es el id
 * con que la orden se va a emitir. Después `anotar` la registra; si no entra, el
 * archivo se quita, y sin respuesta se pregunta otra vez con la misma ruta
 * (`anotarSinDejarloSuelto`). Lo mismo que `subirArchivoRxhPersonal`, con su
 * bucket: acepta los mismos tipos y el mismo tope.
 */
export async function subirArchivoTributo(
  ordenId: string,
  archivo: File,
  anotar: (ruta: string) => Promise<ResultadoAccion>,
): Promise<ResultadoAccion> {
  const extension = TIPOS_ARCHIVO_SUBCONTRATOS[archivo.type]
  if (!extension) return { ok: false, error: 'Adjunta un PDF o una foto (JPG, PNG o WEBP).' }
  if (archivo.size === 0) return { ok: false, error: 'El archivo está vacío: elige otro.' }
  if (archivo.size > MAXIMO_MB_SUBCONTRATOS * 1024 * 1024) return { ok: false, error: `El archivo pesa más de ${MAXIMO_MB_SUBCONTRATOS} MB.` }

  const ruta = `${ordenId}/${crypto.randomUUID()}.${extension}`
  const supabase = createClient()
  seguirConLaCuentaDeLaPestana()
  if (laPestanaEsDeLaVersionAnterior()) return { ok: false, error: SE_ACTUALIZO_EL_SISTEMA }
  const { error } = await subirARutaNueva(supabase.storage.from(BUCKET_TRIBUTOS), ruta, archivo, archivo.type, quitarConLaCuenta)
  if (error) {
    seguirConLaCuentaDeLaPestana()
    return { ok: false, error: `No se pudo subir el archivo. ${motivoDeSubida(error)}` }
  }
  return anotarSinDejarloSuelto({
    bucket: BUCKET_TRIBUTOS,
    ruta,
    anotar: () => anotar(ruta),
    sinRespuesta: SIN_RESPUESTA,
  })
}
