import 'server-only'

import { mensajeDeError } from '@/lib/acciones'
import { CAMPO_MOTIVO_PARA_SEGUIR, limpiarMotivo, problemaDelMotivo, type ReglaQueDejaSeguir } from '@/lib/dominio/seguir-sin-esperar'
import type { createClient } from '@/lib/supabase/server'

type Cliente = Awaited<ReturnType<typeof createClient>>

/**
 * Anota el motivo con que quien registra sigue sin esperar al área que no dio
 * su paso (`entre_areas_seguir`). La función que registra el paso lo usa
 * enseguida y abre el pendiente del área que falta, con su aviso.
 *
 * Solo si el formulario trajo el motivo: sin él no se anota nada y el paso va
 * como siempre, para que la base diga lo que falta si de verdad falta.
 * Devuelve el error para la pantalla, o `null` si no hubo que anotar o quedó.
 */
export async function seguirSinEsperar(
  supabase: Cliente,
  datos: FormData,
  regla: ReglaQueDejaSeguir,
  tipo: 'ORDEN_COMPRA' | 'ORDEN_SERVICIO' | 'REQUERIMIENTO',
  documento: string,
  espera: string,
): Promise<string | null> {
  if (!datos.has(CAMPO_MOTIVO_PARA_SEGUIR)) return null
  const motivo = limpiarMotivo(datos.get(CAMPO_MOTIVO_PARA_SEGUIR))
  const problema = problemaDelMotivo(motivo, espera)
  if (problema) return problema
  const { error } = await supabase.rpc('entre_areas_seguir', {
    p_regla: regla,
    p_tipo: tipo,
    p_documento: documento,
    p_motivo: motivo!,
  })
  return error ? mensajeDeError(error) : null
}
