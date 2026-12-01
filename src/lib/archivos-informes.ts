import { motivoDeSubida, type ResultadoAccion } from '@/lib/acciones'
import { BUCKET_INFORMES, MAXIMO_MB_INFORMES, TIPOS_ARCHIVO_INFORMES } from '@/lib/dominio/informes'
import { laPestanaEsDeLaVersionAnterior, quitarConLaCuenta, SE_ACTUALIZO_EL_SISTEMA, seguirConLaCuentaDeLaPestana, SIN_RESPUESTA } from '@/lib/envio'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { createClient } from '@/lib/supabase/client'
import { anotarSinDejarloSuelto } from '@/lib/subida-privada'

/**
 * Subir un archivo de evidencia al informe mensual de un área, desde el
 * navegador (migración 20261201400000). Igual que el expediente del trámite
 * (`archivos-tramites.ts`): el archivo va directo a Storage —bucket
 * `informes-mensuales`, ruta `{informe}/{archivo}`, que es de donde la política
 * saca de qué informe es— y después `anotar` lo registra con la ruta. Si la
 * anotación falla, el archivo se quita; si no llega la respuesta, se pregunta
 * otra vez y solo se quita si sigue suelto (`anotarSinDejarloSuelto`).
 */
export async function subirEvidenciaDelInforme(
  informeId: string,
  archivo: File,
  anotar: (ruta: string) => Promise<ResultadoAccion>,
): Promise<ResultadoAccion> {
  const extension = TIPOS_ARCHIVO_INFORMES[archivo.type]
  if (!extension) return { ok: false, error: 'Adjunta un PDF, una foto (JPG, PNG o WEBP) o un Excel (XLSX).' }
  if (archivo.size === 0) return { ok: false, error: 'El archivo está vacío: elige otro.' }
  if (archivo.size > MAXIMO_MB_INFORMES * 1024 * 1024) return { ok: false, error: `El archivo pesa más de ${MAXIMO_MB_INFORMES} MB.` }

  const ruta = `${informeId}/${crypto.randomUUID()}.${extension}`
  const supabase = createClient()
  seguirConLaCuentaDeLaPestana()
  if (laPestanaEsDeLaVersionAnterior()) return { ok: false, error: SE_ACTUALIZO_EL_SISTEMA }
  const { error } = await subirARutaNueva(supabase.storage.from(BUCKET_INFORMES), ruta, archivo, archivo.type, quitarConLaCuenta)
  if (error) {
    seguirConLaCuentaDeLaPestana()
    // Quien llegó aquí es el jefe del área: si la política no lo deja subir,
    // lo más probable es que el informe se envió en otra pestaña.
    if (/row-level security|permission|unauthorized|not allowed/i.test(error.message)) {
      return { ok: false, error: 'No se pudo subir el archivo: el informe ya se envió o ya no eres el responsable del área. Recarga la pantalla.' }
    }
    return { ok: false, error: `No se pudo subir el archivo. ${motivoDeSubida(error)}` }
  }

  return anotarSinDejarloSuelto({
    bucket: BUCKET_INFORMES,
    ruta,
    anotar: () => anotar(ruta),
    sinRespuesta: SIN_RESPUESTA,
  })
}
