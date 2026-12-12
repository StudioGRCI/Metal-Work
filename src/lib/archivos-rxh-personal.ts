import { motivoDeSubida, type ResultadoAccion } from '@/lib/acciones'
import { BUCKET_RXH_PERSONAL } from '@/lib/dominio/rxh-personal'
import { MAXIMO_MB_SUBCONTRATOS, TIPOS_ARCHIVO_SUBCONTRATOS } from '@/lib/dominio/subcontratos'
import { laPestanaEsDeLaVersionAnterior, quitarConLaCuenta, SE_ACTUALIZO_EL_SISTEMA, seguirConLaCuentaDeLaPestana, SIN_RESPUESTA } from '@/lib/envio'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { createClient } from '@/lib/supabase/client'
import { anotarSinDejarloSuelto } from '@/lib/subida-privada'

/**
 * Subir el recibo por honorarios de una persona de la casa (RR. HH.) o el
 * voucher de su pago (Tesorería), desde el navegador (migración
 * 20261214200000). Bucket `rxh-personal`, ruta `{persona}/{archivo}`: la
 * política deja subir solo para quien está marcado en su ficha. Después
 * `anotar` lo registra; si no entra, el archivo se quita, y sin respuesta se
 * pregunta otra vez con la misma ruta (`anotarSinDejarloSuelto`). Lo mismo que
 * `subirArchivoSubcontrato`, con su bucket.
 */
export async function subirArchivoRxhPersonal(
  trabajadorId: string,
  archivo: File,
  anotar: (ruta: string) => Promise<ResultadoAccion>,
): Promise<ResultadoAccion> {
  const extension = TIPOS_ARCHIVO_SUBCONTRATOS[archivo.type]
  if (!extension) return { ok: false, error: 'Adjunta un PDF o una foto (JPG, PNG o WEBP).' }
  if (archivo.size === 0) return { ok: false, error: 'El archivo está vacío: elige otro.' }
  if (archivo.size > MAXIMO_MB_SUBCONTRATOS * 1024 * 1024) return { ok: false, error: `El archivo pesa más de ${MAXIMO_MB_SUBCONTRATOS} MB.` }

  const ruta = `${trabajadorId}/${crypto.randomUUID()}.${extension}`
  const supabase = createClient()
  seguirConLaCuentaDeLaPestana()
  if (laPestanaEsDeLaVersionAnterior()) return { ok: false, error: SE_ACTUALIZO_EL_SISTEMA }
  const { error } = await subirARutaNueva(supabase.storage.from(BUCKET_RXH_PERSONAL), ruta, archivo, archivo.type, quitarConLaCuenta)
  if (error) {
    seguirConLaCuentaDeLaPestana()
    return { ok: false, error: `No se pudo subir el archivo. ${motivoDeSubida(error)}` }
  }
  return anotarSinDejarloSuelto({
    bucket: BUCKET_RXH_PERSONAL,
    ruta,
    anotar: () => anotar(ruta),
    sinRespuesta: SIN_RESPUESTA,
  })
}
