import 'server-only'

import { vigenciaDeLasReglas, type DescansoConFaltas, type MesIncompleto, type ReglasDeLaPlanilla, type VigenciaDeReglas } from '@/lib/dominio/planilla-diaria'
import { createClient } from '@/lib/supabase/server'

/** Unas reglas guardadas: entre qué días rigen, quién las guardó y cuándo. */
export type ReglasGuardadas = VigenciaDeReglas<ReglasDeLaPlanilla & { id: string; registrado_en: string; quien: string }>

/** Todas las que se guardaron, de la última a la primera. No se corrigen ni se borran (`planilla_diaria_reglas`). */
export async function reglasGuardadas(): Promise<ReglasGuardadas[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('planilla_diaria_reglas')
    .select(
      'id, rige_desde, recargo_descanso, descanso_con_faltas, mes_incompleto, registrado_en,' +
        ' quien:usuarios!planilla_diaria_reglas_registrado_por_fkey(nombres, apellidos)',
    )
    .order('orden', { ascending: false })
  if (error) throw new Error(`No se pudieron leer las reglas de la planilla: ${error.message}`)
  type Persona = { nombres: string; apellidos: string }
  type Fila = Omit<ReglasDeLaPlanilla, 'recargo_descanso'> & {
    id: string
    recargo_descanso: number | string
    registrado_en: string
    quien: Persona | Persona[] | null
  }
  return vigenciaDeLasReglas(
    ((data ?? []) as unknown as Fila[]).map(({ quien, ...f }) => {
      const persona = Array.isArray(quien) ? quien[0] : quien
      return {
        ...f,
        recargo_descanso: Number(f.recargo_descanso),
        descanso_con_faltas: f.descanso_con_faltas as DescansoConFaltas,
        mes_incompleto: f.mes_incompleto as MesIncompleto,
        quien: persona ? `${persona.nombres} ${persona.apellidos}`.trim() : 'Recursos Humanos',
      }
    }),
  )
}

/**
 * Desde qué día hay reglas guardadas, o `null` si no hay ninguna. Lo trabajado
 * antes de ese día se paga sin recargo y la planilla lo avisa.
 */
export async function primerDiaConReglas(): Promise<string | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('planilla_diaria_reglas').select('rige_desde').order('rige_desde').limit(1)
  if (error) throw new Error(`No se pudieron leer las reglas de la planilla: ${error.message}`)
  return data?.[0]?.rige_desde ?? null
}

/** El último día que ya pagó una planilla vigente: unas reglas nuevas rigen desde el siguiente. */
export async function ultimoDiaPagado(): Promise<string | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('planilla_diaria_ultimo_dia_pagado')
  if (error) throw new Error(`No se pudo leer hasta qué día pagó la planilla: ${error.message}`)
  return data ?? null
}
