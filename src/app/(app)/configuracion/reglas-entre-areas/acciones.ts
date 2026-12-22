'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { esModoDeRegla, MODOS_DE_REGLA, modoConSusDias, modosPosibles } from '@/lib/dominio/reglas-entre-areas'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const SOLO_EL_ADMINISTRADOR = 'Una regla entre áreas la cambia solo quien administra el sistema.'
const RUTA = '/configuracion/reglas-entre-areas'

/** Un número entero escrito en el formulario, o nada. */
function entero(texto: string | undefined): number | null {
  const t = texto?.trim() ?? ''
  return /^\d{1,3}$/.test(t) ? Number(t) : null
}

/**
 * Cambia el modo de una regla entre áreas (decisión 6 del plan de áreas
 * conectadas pero independientes): solo quien administra el sistema, con un
 * motivo que queda en su historial. Gerencia la consulta, no la cambia.
 *
 * Aquí se mira lo que es de esta pantalla: que la regla siga como la vio quien
 * la cambia, y que vaya a «Frena» o al modo aprobado (`modosPosibles`). Lo
 * demás —que gobierne su candado, a quién le queda el pendiente, los días, el
 * motivo, que cambie algo— lo decide `cambiar_regla_entre_areas`, y sus
 * mensajes pasan tal cual.
 */
export async function cambiarReglaEntreAreas(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  // La misma puerta que la función (`es_admin()`), antes de leer nada.
  if (perfil.rol.codigo !== 'ADMIN') return { ok: false, error: SOLO_EL_ADMINISTRADOR }

  const MODO = z.enum(['FRENA', 'ESPERA', 'AVISA', 'SE_QUITA'])
  const analisis = z
    .object({
      codigo: z.string().regex(/^[A-Z0-9_]{5,60}$/),
      modo: MODO,
      dias: z.string().optional(),
      motivo: z.string(),
      modo_visto: MODO,
      dias_vistos: z.string().optional(),
    })
    .safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Elige el modo de la regla.' }
  const v = analisis.data
  // Solo la que espera lleva días; las demás, ninguno. Un número que no se
  // entiende va como nada y la función dice cuántos días caben.
  const dias = v.modo === 'ESPERA' ? entero(v.dias) : null

  const supabase = await createClient()
  const { data: regla, error: errorRegla } = await supabase
    .from('reglas_entre_areas')
    .select('numero, nombre, modo, dias_de_espera, modo_aprobado')
    .eq('codigo', v.codigo)
    .maybeSingle()
  if (errorRegla) return { ok: false, error: mensajeDeError(errorRegla) }
  if (!regla || !esModoDeRegla(regla.modo) || !esModoDeRegla(regla.modo_aprobado)) return { ok: false, error: NO_TOCO_NADA }

  // Otra pestaña la cambió después de que se abrió esta: el «listo» hablaría
  // de un modo que quien la cambia no vio. La pantalla se pone al día.
  if (regla.modo !== v.modo_visto || (regla.dias_de_espera ?? null) !== entero(v.dias_vistos)) {
    revalidatePath(RUTA)
    return {
      ok: false,
      error: `La regla cambió desde que abriste la pantalla: ahora está en «${modoConSusDias(regla.modo, regla.dias_de_espera)}». Cierra la ventana y mira cómo quedó antes de cambiarla.`,
    }
  }

  // La base lo rechaza igual (migración 20261230200000); aquí se dice antes de
  // llamarla, con el mismo texto.
  const posibles = modosPosibles(regla.modo_aprobado)
  if (!posibles.includes(v.modo)) {
    return {
      ok: false,
      error:
        regla.modo_aprobado === 'FRENA'
          ? `La regla ${regla.numero} («${regla.nombre}») se aprobó para que siga frenando: no se cambia desde aquí.`
          : `La regla ${regla.numero} («${regla.nombre}») va en «Frena» o en «${MODOS_DE_REGLA[regla.modo_aprobado].etiqueta}», lo aprobado en el plan: el sistema está preparado solo para esos dos. Otro modo necesita su propia entrega.`,
    }
  }

  const { error } = await supabase.rpc('cambiar_regla_entre_areas', {
    p_codigo: v.codigo,
    p_modo: v.modo,
    p_dias: dias,
    p_motivo: v.motivo,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }

  // La función no devuelve nada: se relee la regla para no decir «listo» si
  // quedó como estaba.
  const { data, error: errorDespues } = await supabase
    .from('reglas_entre_areas')
    .select('numero, nombre, modo, dias_de_espera')
    .eq('codigo', v.codigo)
    .maybeSingle()
  if (errorDespues) return { ok: false, error: mensajeDeError(errorDespues) }
  if (!data || data.modo !== v.modo || (data.dias_de_espera ?? null) !== dias) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(RUTA)
  revalidatePath('/configuracion')
  return {
    ok: true,
    mensaje: `La regla ${data.numero} («${data.nombre}») quedó en «${modoConSusDias(v.modo, dias)}». El cambio quedó en su historial.`,
  }
}
