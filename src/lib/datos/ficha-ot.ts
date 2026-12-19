import 'server-only'

import { createClient } from '@/lib/supabase/server'

export type AccesorioOT = {
  id: string
  orden: number
  cantidad: number
  unidad: string
  descripcion: string
  incluye_el_accesorio: boolean
  verificado: boolean
  verificado_en: string | null
  observacion: string | null
  /** Un cambio de accesorios con el taller empezado le quitó el visto bueno (migración 20261229100000). */
  vuelve_a_revisarse_desde: string | null
  verificador: { puesto: string | null } | null
}

export type RepuestoOT = {
  id: string
  orden: number
  cantidad: number
  descripcion: string
  marca: string | null
  observacion: string | null
}

export type PasoVerificacion = {
  id: string
  numero: number
  descripcion: string
  responsable_id: string | null
  avance_1: boolean
  avance_1_en: string | null
  avance_1_por: string | null
  avance_2: boolean
  avance_2_en: string | null
  avance_2_por: string | null
  observaciones: string | null
  responsable: { puesto: string | null } | null
  /** Quién dio cada V°B°, por su puesto (migración 109: las cuentas son por puesto). */
  jefe_produccion: { puesto: string | null } | null
  jefe_taller: { puesto: string | null } | null
}

/** Sección 6 del formato: el equipamiento a montar, con su visto bueno. */
export async function accesoriosDeOrden(ordenId: string): Promise<AccesorioOT[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_accesorios')
    .select(
      'id, orden, cantidad, unidad, descripcion, incluye_el_accesorio, verificado, verificado_en, observacion, vuelve_a_revisarse_desde, verificador:usuarios!ot_accesorios_verificado_por_fkey(puesto)',
    )
    .eq('orden_id', ordenId)
    .order('orden')

  if (error) throw new Error(`No se pudieron leer los accesorios: ${error.message}`)
  return (data ?? []) as unknown as AccesorioOT[]
}

/** Sección 8 del formato: repuestos con cantidad y marca. */
export async function repuestosDeOrden(ordenId: string): Promise<RepuestoOT[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_repuestos')
    .select('id, orden, cantidad, descripcion, marca, observacion')
    .eq('orden_id', ordenId)
    .order('orden')

  if (error) throw new Error(`No se pudieron leer los repuestos: ${error.message}`)
  return (data ?? []) as unknown as RepuestoOT[]
}

/** Sección 11 del formato: verificación y funcionamiento, con sus dos avances. */
export async function verificacionesDeOrden(ordenId: string): Promise<PasoVerificacion[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_verificaciones')
    .select(
      'id, numero, descripcion, responsable_id, avance_1, avance_1_en, avance_1_por, avance_2, avance_2_en, avance_2_por, observaciones, responsable:usuarios!ot_verificaciones_responsable_id_fkey(puesto), jefe_produccion:usuarios!ot_verificaciones_avance_1_por_fkey(puesto), jefe_taller:usuarios!ot_verificaciones_avance_2_por_fkey(puesto)',
    )
    .eq('orden_id', ordenId)
    .order('numero')

  if (error) throw new Error(`No se pudo leer la verificación: ${error.message}`)
  return (data ?? []) as unknown as PasoVerificacion[]
}

/**
 * El área cuyo V°B° de la verificación da quien tiene la sesión: 'PRD' o 'MTZ'
 * si es ese supervisor, `null` si no. Lo decide la base
 * (`area_del_vobo_de_verificacion`), con la misma regla que el disparador.
 */
export async function areaDelVoboDeVerificacion(): Promise<'PRD' | 'MTZ' | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('area_del_vobo_de_verificacion')
  // Si la base todavía no tiene la función (el código llegó antes que la
  // migración), Planos y etapas abre igual, sin el botón: solo eso falta.
  if (error && funcionQueNoExiste(error)) return null
  if (error) throw new Error(`No se pudo saber qué visto bueno te toca: ${error.message}`)
  return data === 'PRD' || data === 'MTZ' ? data : null
}

const funcionQueNoExiste = (error: { code?: string }) => error.code === 'PGRST202' || error.code === '42883'

/**
 * Por código, cuántos pasos tiene la verificación de su OT abierta y cuántos
 * esperan el V°B° de quien pregunta. Vacío para quien no da ninguno.
 */
export async function verificacionPorMarcar(): Promise<Map<string, { pasos: number; porMarcar: number }>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('verificacion_por_marcar')
  if (error && funcionQueNoExiste(error)) return new Map()
  if (error) throw new Error(`No se pudo contar la verificación por marcar: ${error.message}`)
  return new Map(
    (data ?? [])
      .filter((f) => f.codigo)
      .map((f) => [f.codigo as string, { pasos: f.pasos ?? 0, porMarcar: f.por_marcar ?? 0 }]),
  )
}

export type VerificacionDelCodigo = {
  orden: { id: string; numero: string; estado: string; cerrada: boolean }
  /** La columna que marca quien pregunta: 1 Producción, 2 Maestranza. */
  miAvance: 1 | 2 | null
  pasos: PasoVerificacion[]
}

/**
 * La sección 11 de la ficha desde el código interno, para la supervisión que da
 * los V°B° y no lee la OT (migración 20261129100000). `null` si el código no
 * tiene OT; la OT sin pasos viene con la lista vacía.
 */
export async function verificacionDelCodigo(codigo: string): Promise<VerificacionDelCodigo | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('verificacion_del_codigo', { p_codigo: codigo })
  if (error) throw new Error(`No se pudo leer la verificación del código: ${error.message}`)
  const filas = data ?? []
  const primera = filas[0]
  if (!primera?.orden_id) return null
  return {
    orden: {
      id: primera.orden_id,
      numero: primera.orden_numero ?? '',
      estado: primera.orden_estado ?? '',
      cerrada: primera.orden_cerrada === true,
    },
    miAvance: primera.mi_avance === 1 || primera.mi_avance === 2 ? primera.mi_avance : null,
    pasos: filas.flatMap((f) =>
      f.id === null
        ? []
        : [{
        id: f.id,
        numero: f.numero ?? 0,
        descripcion: f.descripcion ?? '',
        responsable_id: null,
        avance_1: f.avance_1 === true,
        avance_1_en: f.avance_1_en,
        avance_1_por: f.avance_1_por,
        avance_2: f.avance_2 === true,
        avance_2_en: f.avance_2_en,
        avance_2_por: f.avance_2_por,
        observaciones: f.observaciones,
        responsable: null,
        jefe_produccion: f.avance_1_por ? { puesto: f.avance_1_puesto } : null,
        jefe_taller: f.avance_2_por ? { puesto: f.avance_2_puesto } : null,
      }],
    ),
  }
}

/** Cuánto lleva verificado la orden, para el encabezado de la pestaña. */
export async function resumenFichaOrden(ordenId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_ficha_resumen')
    .select('accesorios, accesorios_verificados, pasos, pasos_avance_1, pasos_avance_2, repuestos')
    .eq('orden_id', ordenId)
    .maybeSingle()

  if (error) throw new Error(`No se pudo leer el avance de la ficha: ${error.message}`)
  return data as unknown as {
    accesorios: number
    accesorios_verificados: number
    pasos: number
    pasos_avance_1: number
    pasos_avance_2: number
    repuestos: number
  } | null
}

/** Quiénes pueden figurar como responsables de un paso: el personal del taller. */
export async function personalDelTaller() {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('usuarios')
    // Por puesto (migración 109); el correo distingue dos cuentas con el mismo.
    .select('id, puesto, correo')
    .eq('activo', true)
    .order('cargo')

  if (error) throw new Error(`No se pudo leer el personal: ${error.message}`)
  return (data ?? []) as unknown as { id: string; puesto: string | null; correo: string | null }[]
}

/**
 * La OT de un código interno: la que nació de su cotización, la más reciente
 * que no esté anulada. Desde el 2026-10-26 la ficha de taller se llena desde el
 * código (Códigos internos › Ficha de taller) y se guarda en esa OT. La orden
 * sin cotización (una garantía sobre la misma unidad) no es la del código.
 */
export async function ordenDelCodigo(codigo: string): Promise<{ id: string; numero: string; estado: string } | null> {
  const supabase = await createClient()
  const unidades = await supabase.from('unidades').select('id').eq('codigo_interno', codigo).limit(20)
  if (unidades.error) throw new Error(`No se pudo leer la unidad del código: ${unidades.error.message}`)
  const ids = (unidades.data ?? []).map((u) => u.id)
  if (ids.length === 0) return null
  const { data, error } = await supabase
    .from('ordenes_trabajo')
    .select('id, numero, estado')
    .in('unidad_id', ids)
    .not('cotizacion_pdf_id', 'is', null)
    .neq('estado', 'ANULADA')
    .order('fecha_registro', { ascending: false })
    .order('numero', { ascending: false })
    .limit(1)
  if (error) throw new Error(`No se pudo leer la OT del código: ${error.message}`)
  return data?.[0] ?? null
}
