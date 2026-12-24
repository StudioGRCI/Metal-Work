'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { fecha } from '@/lib/format'
import { editaComoRrhh, exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Guardar las reglas de la planilla diaria desde una fecha. Mismo permiso que
 * `planilla_diaria_guardar_reglas` (`planilla_diaria.reglas`), que vuelve a
 * mirar todo y no deja que rijan en días que una planilla ya pagó. El id llega
 * de la pantalla: un reintento con lo mismo no guarda otras.
 */
export async function guardarReglasDeLaPlanilla(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'planilla_diaria.reglas')) return { ok: false, error: 'No tienes permiso para cambiar las reglas de la planilla.' }

  const recargo = String(formulario.get('recargo_descanso') ?? '').trim()
  const analisis = z
    .object({
      id: z.guid('Vuelve a cargar la pantalla.'),
      rige_desde: z.iso.date('Pon desde qué día rigen.'),
      recargo_descanso: z.coerce
        .number('Escribe el recargo en porcentaje, solo el número.')
        .min(0, 'El recargo va de 0 % a 200 %.')
        .max(200, 'El recargo va de 0 % a 200 %.'),
      descanso_con_faltas: z.enum(['ENTERO', 'PROPORCIONAL'], 'Elige cómo se paga el domingo de quien faltó.'),
      mes_incompleto: z.enum(['CALENDARIO', 'TREINTA'], 'Elige cómo se cuenta el mes de quien entra a mitad de mes.'),
    })
    .safeParse({
      id: formulario.get('id'),
      rige_desde: formulario.get('rige_desde'),
      // Vacío no es cero: `Number('')` lo guardaría sin recargo.
      recargo_descanso: recargo === '' ? undefined : recargo.replace(',', '.'),
      descanso_con_faltas: formulario.get('descanso_con_faltas'),
      mes_incompleto: formulario.get('mes_incompleto'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa las reglas.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('planilla_diaria_guardar_reglas', {
    p_id: analisis.data.id,
    p_rige_desde: analisis.data.rige_desde,
    p_recargo_descanso: analisis.data.recargo_descanso,
    p_descanso_con_faltas: analisis.data.descanso_con_faltas,
    p_mes_incompleto: analisis.data.mes_incompleto,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'Las reglas no se guardaron. Recarga la pantalla.' }

  revalidatePath('/rrhh/reglas-de-la-planilla')
  // Cambian lo que se está por enviar y lo que valen las extras de un domingo.
  revalidatePath('/planilla-diaria')
  revalidatePath('/rrhh/horas-extras')
  return { ok: true, mensaje: `Reglas guardadas: rigen desde el ${fecha(analisis.data.rige_desde)}. Lo ya enviado a Tesorería no cambia.` }
}
