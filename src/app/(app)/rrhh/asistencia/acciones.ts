'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { hoyLima } from '@/lib/format'
import { editaComoRrhh, exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

/**
 * Lo que la base guardó de la marca: la hora la pone ella, en Lima (`null` si
 * no se pudo leer). `id` es el de la marca que vale; con `ya_estaba`, la
 * persona ya tenía esa marca de hoy y este envío no guardó otra.
 */
export type MarcaGuardada = { id: string; hora: string | null; es_tardanza: boolean; tardanza_minutos: number; ya_estaba: boolean }

const COLUMNAS_MARCA_GUARDADA = 'id, hora, es_tardanza, tardanza_minutos'

/**
 * El portero marca el ingreso o la salida de una persona. Mismo permiso que
 * `marcar_asistencia`. Devuelve la hora que puso la base, para decirla en
 * grande apenas entra: la lee de `asistencias`, que la portería ya ve. Que el
 * mismo envío entre una vez, y solo como la marca que era, lo decide la base
 * (migración 20261125410000).
 */
export async function marcarAsistencia(_previo: unknown, formulario: FormData): Promise<ResultadoAccion<MarcaGuardada>> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'asistencia.marcar')) return { ok: false, error: 'No tienes permiso para marcar la asistencia.' }

  const analisis = z
    .object({
      marca_id: z.guid(),
      trabajador_id: z.guid(),
      tipo: z.enum(['INGRESO', 'SALIDA']),
      observacion: z.string().max(300, 'La observación pasa de 300 caracteres.'),
    })
    .safeParse({
      marca_id: dato(formulario, 'marca_id'),
      trabajador_id: dato(formulario, 'trabajador_id'),
      tipo: dato(formulario, 'tipo'),
      observacion: dato(formulario, 'observacion'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('marcar_asistencia', {
    p_id: d.marca_id,
    p_trabajador_id: d.trabajador_id,
    p_tipo: d.tipo,
    p_observacion: d.observacion || null,
  })
  if (error) {
    // La persona ya tiene esa marca hoy: la que entró sin que llegara su
    // respuesta y se tocó otra vez con la pantalla de antes, u otro teléfono
    // de la portería. No es un error: es la marca que ya estaba, y se dice con
    // su hora en vez de un rojo junto a «Sin ingreso».
    if (error.code === '23505') {
      const { data: vigente } = await supabase
        .from('asistencias')
        .select(COLUMNAS_MARCA_GUARDADA)
        .eq('trabajador_id', d.trabajador_id)
        .eq('tipo', d.tipo)
        .eq('fecha', hoyLima())
        .is('anulado_en', null)
        .maybeSingle()
      if (vigente) {
        revalidatePath('/rrhh/asistencia')
        return {
          ok: true,
          mensaje: d.tipo === 'INGRESO' ? 'Ya tenía su ingreso de hoy.' : 'Ya tenía su salida de hoy.',
          datos: { ...vigente, ya_estaba: true },
        }
      }
    }
    // Todo rechazo de la base pone la lista al día: el envío que ya fue otra
    // marca o se anuló (con su motivo), el ingreso que RR. HH. anuló mientras la
    // salida esperaba en «Sin confirmar», la persona que se dio de baja. Con la
    // lista vieja, la tarjeta seguía ofreciendo lo que la base ya no acepta.
    revalidatePath('/rrhh/asistencia')
    return { ok: false, error: mensajeDeError(error) }
  }
  if (data !== d.marca_id) return { ok: false, error: 'La marca no quedó registrada. Recarga la pantalla.' }

  // La marca ya entró: si esta lectura falla, la pantalla dice que entró y la
  // hora llega con la lista al día.
  const { data: fila } = await supabase.from('asistencias').select(COLUMNAS_MARCA_GUARDADA).eq('id', d.marca_id).maybeSingle()

  revalidatePath('/rrhh/asistencia')
  revalidatePath('/rrhh/tardanzas')
  return {
    ok: true,
    mensaje: d.tipo === 'INGRESO' ? 'Ingreso marcado.' : 'Salida marcada.',
    datos: { id: d.marca_id, hora: fila?.hora ?? null, es_tardanza: fila?.es_tardanza ?? false, tardanza_minutos: fila?.tardanza_minutos ?? 0, ya_estaba: false },
  }
}

/** Lo que la base guardó de la marca por confirmar: la hora es la suya, en Lima. */
export type MarcaPorConfirmarGuardada = { id: string; persona: string; hora: string | null }

/**
 * Portería marca a quien no tiene ficha en Personal «por confirmar» (regla 30,
 * entrega 5A): elegida de la lista de por confirmar (`persona_id`) o con su
 * nombre escrito. Mismo permiso que `marcar_asistencia_por_confirmar`. Si la
 * regla vuelve a «Frena», la base lo rechaza con el mensaje de siempre. El
 * mismo envío otra vez (mismo id) es la misma marca: tras «no llegó la
 * respuesta» se vuelve a tocar sin miedo.
 */
export async function marcarPorConfirmar(_previo: unknown, formulario: FormData): Promise<ResultadoAccion<MarcaPorConfirmarGuardada>> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'asistencia.marcar')) return { ok: false, error: 'No tienes permiso para marcar la asistencia.' }

  const analisis = z
    .object({
      marca_id: z.guid(),
      persona_id: z.union([z.guid(), z.literal('')]),
      nombres: z.string().max(80, 'Los nombres pasan de 80 letras.'),
      apellidos: z.string().max(80, 'Los apellidos pasan de 80 letras.'),
      tipo: z.enum(['INGRESO', 'SALIDA']),
    })
    .safeParse({
      marca_id: dato(formulario, 'marca_id'),
      persona_id: dato(formulario, 'persona_id'),
      nombres: dato(formulario, 'nombres'),
      apellidos: dato(formulario, 'apellidos'),
      tipo: dato(formulario, 'tipo'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const d = analisis.data
  if (!d.persona_id && (d.nombres.length < 2 || d.apellidos.length < 2))
    return { ok: false, error: 'Escribe los nombres y los apellidos de la persona.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('marcar_asistencia_por_confirmar', {
    p_id: d.marca_id,
    p_persona: d.persona_id || null,
    p_nombres: d.persona_id ? null : d.nombres,
    p_apellidos: d.persona_id ? null : d.apellidos,
    p_tipo: d.tipo,
    p_observacion: null,
  })
  revalidatePath('/rrhh/asistencia')
  if (error) return { ok: false, error: mensajeDeError(error) }
  const fila = (data ?? [])[0]
  if (!fila || fila.marca !== d.marca_id || !fila.persona) return { ok: false, error: 'La marca no quedó registrada. Recarga la pantalla.' }
  return {
    ok: true,
    mensaje: d.tipo === 'INGRESO' ? 'Ingreso marcado por confirmar.' : 'Salida marcada por confirmar.',
    datos: { id: d.marca_id, persona: fila.persona, hora: fila.hora ?? null },
  }
}

/** La marca por confirmar equivocada se anula con su motivo: Portería, las de hoy; RR. HH., cualquiera. */
export async function anularPorConfirmar(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.personal') && !editaComoRrhh(perfil, 'asistencia.marcar'))
    return { ok: false, error: 'No tienes permiso para anular marcas de asistencia.' }

  const analisis = z
    .object({
      id: z.guid(),
      motivo: z.string().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_asistencia_por_confirmar', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'La marca no se anuló. Recarga la pantalla.' }
  revalidatePath('/rrhh/asistencia')
  return { ok: true, mensaje: 'Marca anulada. Queda con su motivo.' }
}

/**
 * Una marca equivocada se anula con motivo. Mismo permiso que `anular_asistencia`:
 * RR. HH., cualquier día; la portería, las de hoy (la base mira el día).
 */
export async function anularAsistencia(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.personal') && !editaComoRrhh(perfil, 'asistencia.marcar'))
    return { ok: false, error: 'No tienes permiso para anular marcas de asistencia.' }

  const analisis = z
    .object({
      id: z.guid(),
      motivo: z.string().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_asistencia', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'La marca no se anuló. Recarga la pantalla.' }

  revalidatePath('/rrhh/asistencia')
  revalidatePath('/rrhh/tardanzas')
  return { ok: true, mensaje: 'Marca anulada. Queda con su motivo.' }
}

/**
 * La portería escribe los 8 dígitos del DNI y la base le dice quién es, sin
 * que el número de nadie llegue al celular (migración 20261020165000). Mismo
 * permiso que `asistencia_buscar_por_dni`.
 */
export async function buscarPorDni(dni: string): Promise<{ id: string | null; error?: string }> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['asistencia.marcar', 'rrhh.personal'])) return { id: null, error: 'Busca por nombre o apellido.' }
  const limpio = dni.replace(/\s/g, '')
  if (!/^\d{8}$/.test(limpio)) return { id: null, error: 'Escribe los 8 dígitos del DNI.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('asistencia_buscar_por_dni', { p_dni: limpio })
  if (error) return { id: null, error: mensajeDeError(error) }
  return { id: data ?? null }
}
