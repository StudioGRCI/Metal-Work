import 'server-only'

import { createClient } from '@/lib/supabase/server'

/**
 * Las evaluaciones de desempeño: las de Diseño y, desde la migración
 * 20261215100000, las de la jefatura de cada área. Quién ve cuál lo decide el
 * RLS de `diseno_evaluaciones`: el evaluador, las suyas; Recursos Humanos, que
 * las recibe, y Administración, que las consulta, las que ya se enviaron.
 * Gerencia General no ve las de los demás.
 *
 * Sin embebidos hacia `usuarios`: la tabla tiene tres llaves hacia ella y el
 * nombre del evaluador viaja copiado en la fila (`evaluador_nombre`).
 */
const CAMPOS_LISTA =
  'id, trabajador_id, evaluado_nombre, puesto, area_servicio, fecha_evaluacion, respuestas, estado, evaluador_nombre, evaluador_id, enviada_en, observada_en, recibida_en'

const CAMPOS_FICHA =
  'id, trabajador_id, evaluado_nombre, puesto, area_servicio, fecha_ingreso, fecha_evaluacion, respuestas, comentarios, estado, evaluador_id, evaluador_nombre, evaluador_cargo, creado_en, enviada_en, observacion, observada_en, recibida_en'

/** Las que quien mira puede ver, las más nuevas primero; `desde`/`hasta` (días, incluidos) para un reporte. */
export async function listarEvaluacionesDiseno(rango?: { desde: string; hasta: string }) {
  const db = await createClient()
  let consulta = db.from('diseno_evaluaciones').select(CAMPOS_LISTA)
  if (rango) consulta = consulta.gte('fecha_evaluacion', rango.desde).lte('fecha_evaluacion', rango.hasta)
  const { data, error } = await consulta
    .order('fecha_evaluacion', { ascending: false })
    .order('creado_en', { ascending: false })
    .limit(rango ? 5000 : 500)
  if (error) throw new Error(`No se pudieron cargar las evaluaciones: ${error.message}`)
  return data ?? []
}

export type EvaluacionEnLista = Awaited<ReturnType<typeof listarEvaluacionesDiseno>>[number]

export async function obtenerEvaluacionDiseno(id: string) {
  const db = await createClient()
  const { data, error } = await db.from('diseno_evaluaciones').select(CAMPOS_FICHA).eq('id', id).maybeSingle()
  if (error) throw new Error(`No se pudo cargar la evaluación: ${error.message}`)
  return data
}

export type EvaluacionDiseno = NonNullable<Awaited<ReturnType<typeof obtenerEvaluacionDiseno>>>

/**
 * Nombres del equipo de Diseño para sugerir al escribir a quién se evalúa:
 * los que figuran en el equipo de alguna OT. Es solo una ayuda para no
 * escribir dos veces lo mismo de dos formas; el campo sigue siendo libre.
 */
export async function nombresDelEquipoDeDiseno() {
  const db = await createClient()
  const { data, error } = await db.from('ot_equipo_diseno').select('nombre').order('nombre').limit(500)
  if (error) return []
  const vistos = new Map<string, string>()
  for (const fila of data ?? []) {
    const nombre = fila.nombre.trim().replace(/\s+/g, ' ')
    const clave = nombre.toLocaleLowerCase('es')
    if (nombre && !vistos.has(clave)) vistos.set(clave, nombre)
  }
  return [...vistos.values()]
}

/** Las evaluaciones de una persona de Personal que quien mira puede ver (el RLS decide: RR. HH. y Administración, las enviadas; quien evaluó, las suyas). */
export async function evaluacionesDeLaPersona(trabajadorId: string, rango: { desde: string; hasta: string }) {
  const db = await createClient()
  const { data, error } = await db
    .from('diseno_evaluaciones')
    .select(CAMPOS_LISTA)
    .eq('trabajador_id', trabajadorId)
    .gte('fecha_evaluacion', rango.desde)
    .lte('fecha_evaluacion', rango.hasta)
    .order('fecha_evaluacion')
    .limit(200)
  if (error) throw new Error(`No se pudieron cargar las evaluaciones de la persona: ${error.message}`)
  return data ?? []
}

/** Una persona que se puede evaluar: del personal activo, sin nada de RR. HH. */
export type PersonaParaEvaluar = { id: string; nombre: string; cargo: string | null; area: string | null; fecha_ingreso: string | null }

/**
 * El personal activo para elegir a quién se evalúa (`personal_para_evaluar`),
 * primero el área de quien evalúa: los jefes no leen la tabla del personal. Si
 * no se puede leer, falla: sin la lista, la evaluación quedaría sin enlazar a
 * la persona y no saldría en su perfil, sin que nadie lo sepa.
 */
export async function personalParaEvaluar(): Promise<PersonaParaEvaluar[]> {
  const db = await createClient()
  const { data, error } = await db.rpc('personal_para_evaluar')
  if (error) throw new Error(`No se pudo leer el personal para evaluar: ${error.message}`)
  return (data ?? []).flatMap((f) =>
    f.trabajador_id && f.nombre ? [{ id: f.trabajador_id, nombre: f.nombre, cargo: f.cargo, area: f.area, fecha_ingreso: f.fecha_ingreso }] : [],
  )
}
