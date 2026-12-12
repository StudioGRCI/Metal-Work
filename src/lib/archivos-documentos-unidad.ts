import { motivoDeSubida, type ResultadoAccion } from '@/lib/acciones'
import { BUCKET_DOCUMENTOS_UNIDAD, MAXIMO_MB_DOCUMENTOS_UNIDAD, TIPOS_ARCHIVO_DOCUMENTOS_UNIDAD } from '@/lib/dominio/documentacion-unidad'
import { laPestanaEsDeLaVersionAnterior, quitarConLaCuenta, SE_ACTUALIZO_EL_SISTEMA, seguirConLaCuentaDeLaPestana, SIN_RESPUESTA } from '@/lib/envio'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { createClient } from '@/lib/supabase/client'
import { anotarSinDejarloSuelto } from '@/lib/subida-privada'

/**
 * Subir un documento de la unidad —el DUA, la factura del chasis, un
 * certificado, la tarjeta o la factura de Metal Work—, desde el navegador
 * (migración 20261216200000). Es la misma cadena que el expediente del trámite
 * (`archivos-tramites.ts`): va directo a Storage, al bucket `documentos-unidad`
 * con la ruta `{unidad}/{archivo}`, y después `anotar` lo registra. Si la
 * anotación falla, se quita; si no llega la respuesta, se pregunta otra vez y
 * solo se quita si sigue suelto (`anotarSinDejarloSuelto`).
 */
export async function subirDocumentoUnidad(
  unidadId: string,
  archivo: File,
  anotar: (ruta: string) => Promise<ResultadoAccion>,
): Promise<ResultadoAccion> {
  const extension = TIPOS_ARCHIVO_DOCUMENTOS_UNIDAD[archivo.type]
  if (!extension) return { ok: false, error: 'Adjunta un PDF o una foto (JPG, PNG o WEBP).' }
  if (archivo.size === 0) return { ok: false, error: 'El archivo está vacío: elige otro.' }
  if (archivo.size > MAXIMO_MB_DOCUMENTOS_UNIDAD * 1024 * 1024) return { ok: false, error: `El archivo pesa más de ${MAXIMO_MB_DOCUMENTOS_UNIDAD} MB.` }

  const ruta = `${unidadId}/${crypto.randomUUID()}.${extension}`
  const supabase = createClient()
  // La cadena pudo empezar con la cuenta de la pantalla y llegar aquí con la
  // de otra pestaña: el archivo saldría a su nombre (`seguirConLaCuentaDeLaPestana`).
  seguirConLaCuentaDeLaPestana()
  // La pestaña ya se sabe de antes del último despliegue: la acción que lo
  // anotaría no va a entrar, así que ni se sube.
  if (laPestanaEsDeLaVersionAnterior()) return { ok: false, error: SE_ACTUALIZO_EL_SISTEMA }
  const { error } = await subirARutaNueva(supabase.storage.from(BUCKET_DOCUMENTOS_UNIDAD), ruta, archivo, archivo.type, quitarConLaCuenta)
  if (error) {
    // Un rechazo con la sesión de otra cuenta no es «No tienes permiso»: es el corte.
    seguirConLaCuentaDeLaPestana()
    // Quien llegó a esta ventana sube documentos: si la política no lo deja,
    // lo más probable es que su cuenta ya no lleve los trámites ni la facturación.
    if (/row-level security|permission|unauthorized|not allowed/i.test(error.message)) {
      return { ok: false, error: 'No se pudo subir el archivo: tu cuenta ya no sube documentos de las unidades. Recarga la pantalla.' }
    }
    return { ok: false, error: `No se pudo subir el archivo. ${motivoDeSubida(error)}` }
  }

  return anotarSinDejarloSuelto({
    bucket: BUCKET_DOCUMENTOS_UNIDAD,
    ruta,
    anotar: () => anotar(ruta),
    sinRespuesta: SIN_RESPUESTA,
  })
}
