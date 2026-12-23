'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { editaComoRrhh, exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * RR. HH. justifica una tardanza con su motivo: la marca queda y deja de contar
 * para el descuento del mes. Mismo permiso que `rrhh_justificar_tardanza`, que
 * reconoce el mismo envío repetido (migración 20270107110000).
 */
export async function justificarTardanza(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.personal')) return { ok: false, error: 'No tienes permiso para justificar una tardanza.' }

  const analisis = z
    .object({
      marca_id: z.guid('Vuelve a cargar la pantalla.'),
      motivo: z.string().trim().min(10, 'Cuenta por qué se justifica, en al menos 10 letras.').max(500, 'El motivo pasa de 500 letras.'),
    })
    .safeParse({ marca_id: formulario.get('marca_id'), motivo: formulario.get('motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el motivo.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('rrhh_justificar_tardanza', { p_marca: analisis.data.marca_id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }

  // Cambia el descuento del mes, la hoja de la persona, el marcador y lo que falta restar en los dos pagos.
  revalidatePath('/rrhh/tardanzas')
  revalidatePath('/rrhh/personal/[id]', 'page')
  revalidatePath('/rrhh/asistencia')
  revalidatePath('/planilla-diaria')
  revalidatePath('/rrhh/pagos-oficina')
  return { ok: true, mensaje: 'Tardanza justificada: la marca queda y ya no cuenta para el descuento.' }
}

/**
 * RR. HH. ajusta la tolerancia, cada cuántas tardanzas del mes se descuenta y
 * qué porcentaje del sueldo. Mismo permiso que `rrhh_guardar_regla_tardanza`.
 */
export async function guardarReglaTardanza(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.personal')) return { ok: false, error: 'No tienes permiso para ajustar la regla de tardanza.' }

  const analisis = z
    .object({
      tolerancia_minutos: z.coerce.number().int('La tolerancia va en minutos enteros.').min(0).max(120, 'La tolerancia va de 0 a 120 minutos.'),
      tardanzas_por_descuento: z.coerce
        .number()
        .int('Las tardanzas van en números enteros.')
        .min(1, 'Las tardanzas que hacen un descuento van de 1 a 31.')
        .max(31, 'Las tardanzas que hacen un descuento van de 1 a 31.'),
      porcentaje_descuento: z.coerce.number().min(0, 'El porcentaje va de 0 % a 100 %.').max(100, 'El porcentaje va de 0 % a 100 %.'),
    })
    .safeParse({
      tolerancia_minutos: formulario.get('tolerancia_minutos'),
      tardanzas_por_descuento: formulario.get('tardanzas_por_descuento'),
      porcentaje_descuento: String(formulario.get('porcentaje_descuento') ?? '').replace(',', '.'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la regla.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('rrhh_guardar_regla_tardanza', {
    p_tolerancia_minutos: analisis.data.tolerancia_minutos,
    p_tardanzas_por_descuento: analisis.data.tardanzas_por_descuento,
    p_porcentaje_descuento: analisis.data.porcentaje_descuento,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }

  revalidatePath('/rrhh/tardanzas')
  return {
    ok: true,
    mensaje: 'Regla guardada. La tolerancia vale para las marcas desde ahora; el descuento de cada mes se calcula con la regla nueva.',
  }
}
