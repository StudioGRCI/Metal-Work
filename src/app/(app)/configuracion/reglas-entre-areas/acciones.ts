'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { DIAS_MAXIMOS, modoConSusDias, MOTIVO_MAXIMO, MOTIVO_MINIMO } from '@/lib/dominio/reglas-entre-areas'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const SOLO_EL_ADMINISTRADOR = 'Una regla entre áreas la cambia solo quien administra el sistema.'

/**
 * Cambia el modo de una regla entre áreas (decisión 6 del plan de áreas
 * conectadas pero independientes): solo quien administra el sistema, con un
 * motivo que queda en su historial. Gerencia la consulta, no la cambia.
 *
 * Todo lo demás lo comprueba `cambiar_regla_entre_areas`: que la regla ya
 * gobierne su candado, que la que va a dejar seguir sepa a quién le queda el
 * pendiente, los días de la que espera y que el cambio cambie algo. Sus
 * mensajes están escritos para quien lo lee y pasan tal cual.
 */
export async function cambiarReglaEntreAreas(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  // La misma puerta que la función (`es_admin()`): sin esto la base lo
  // rechazaría igual, pero con el mensaje después de validar todo lo demás.
  if (perfil.rol.codigo !== 'ADMIN') return { ok: false, error: SOLO_EL_ADMINISTRADOR }

  const analisis = z
    .object({
      codigo: z.string().regex(/^[A-Z0-9_]{5,60}$/),
      modo: z.enum(['FRENA', 'ESPERA', 'AVISA', 'SE_QUITA']),
      dias: z.string().optional(),
      motivo: z.string(),
    })
    .safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Elige el modo de la regla: frena, espera unos días, avisa o se quita.' }
  const v = analisis.data

  let dias: number | null = null
  if (v.modo === 'ESPERA') {
    dias = Number(v.dias)
    if (!Number.isInteger(dias) || dias < 1 || dias > DIAS_MAXIMOS) {
      return { ok: false, error: `Una regla que espera lleva sus días hábiles: de 1 a ${DIAS_MAXIMOS}.` }
    }
  }
  const motivo = v.motivo.trim()
  if (motivo.length < MOTIVO_MINIMO) {
    return { ok: false, error: `Escribe por qué cambia la regla, en al menos ${MOTIVO_MINIMO} letras: queda en su historial.` }
  }
  if (motivo.length > MOTIVO_MAXIMO) return { ok: false, error: `El motivo del cambio va en hasta ${MOTIVO_MAXIMO} letras.` }

  const supabase = await createClient()
  const { error } = await supabase.rpc('cambiar_regla_entre_areas', {
    p_codigo: v.codigo,
    p_modo: v.modo,
    // Solo la que espera lleva días; las demás, ninguno.
    p_dias: dias,
    p_motivo: motivo,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }

  // La función no devuelve nada: se relee la regla para no decir «listo» si
  // quedó como estaba.
  const { data, error: errorRegla } = await supabase
    .from('reglas_entre_areas')
    .select('nombre, modo, dias_de_espera')
    .eq('codigo', v.codigo)
    .maybeSingle()
  if (errorRegla) return { ok: false, error: mensajeDeError(errorRegla) }
  if (!data || data.modo !== v.modo || (data.dias_de_espera ?? null) !== dias) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/configuracion/reglas-entre-areas')
  revalidatePath('/configuracion')
  return {
    ok: true,
    mensaje: `La regla «${data.nombre}» quedó en «${modoConSusDias(v.modo, dias)}». El cambio quedó en su historial.`,
  }
}
