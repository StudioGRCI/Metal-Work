'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

function alDia() {
  revalidatePath('/almacen/prestamos')
  revalidatePath('/requerimientos')
  revalidatePath('/almacen/kardex')
  revalidatePath('/almacen/stock')
}

const RQ_DE_REPOSICION = z.object({
  prestamo_id: z.guid(),
  operacion_id: z.guid(),
  area_id: z.guid('Elige el área que pide la reposición.'),
  justificacion: z
    .string()
    .trim()
    .min(10, 'Explica para qué se repone, en al menos 10 caracteres.')
    .max(1000, 'La justificación pasa de 1000 caracteres.'),
  fecha_requerida: z.iso.date('Revisa la fecha requerida.').optional(),
})

/**
 * El RQ que le devuelve al código dueño lo que Almacén prestó: lo registra
 * Requerimientos con el material y la cantidad del préstamo, y queda enlazado.
 * El mismo permiso que exige la base (`registrar_rq_de_reposicion` →
 * `requerimientos.validar`).
 */
export async function registrarRqDeReposicion(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'requerimientos.validar')) return { ok: false, error: 'El RQ de reposición lo registra Requerimientos.' }
  const v = RQ_DE_REPOSICION.safeParse({
    prestamo_id: dato(formulario, 'prestamo_id'),
    operacion_id: dato(formulario, 'operacion_id'),
    area_id: dato(formulario, 'area_id'),
    justificacion: dato(formulario, 'justificacion'),
    fecha_requerida: dato(formulario, 'fecha_requerida') || undefined,
  })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Revisa el RQ de reposición.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('registrar_rq_de_reposicion', {
    p_prestamo: v.data.prestamo_id,
    p_id: v.data.operacion_id,
    p_area_id: v.data.area_id,
    p_justificacion: v.data.justificacion,
    p_fecha_requerida: v.data.fecha_requerida ?? null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.operacion_id) return { ok: false, error: NO_TOCO_NADA }
  const { data: rq } = await supabase.from('requerimientos').select('numero').eq('id', data).maybeSingle()
  alDia()
  return {
    ok: true,
    mensaje: `RQ de reposición${rq?.numero ? ` ${rq.numero}` : ''} registrado: sigue el camino de todo RQ, y cuando Almacén lo tenga listo el préstamo queda repuesto.`,
  }
}

/**
 * Un RQ ya registrado que repone el préstamo: del código dueño, abierto, y que
 * pide solo ese material en esa cantidad (lo mira la base).
 */
export async function enlazarRqDeReposicion(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'requerimientos.validar')) return { ok: false, error: 'El RQ de reposición lo enlaza Requerimientos.' }
  const v = z
    .object({ prestamo_id: z.guid(), requerimiento_id: z.guid('Elige el RQ que repone el préstamo.') })
    .safeParse({ prestamo_id: dato(formulario, 'prestamo_id'), requerimiento_id: dato(formulario, 'requerimiento_id') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Elige el RQ que repone el préstamo.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('enlazar_rq_de_reposicion', {
    p_prestamo: v.data.prestamo_id,
    p_requerimiento: v.data.requerimiento_id,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.prestamo_id) return { ok: false, error: NO_TOCO_NADA }
  alDia()
  return { ok: true, mensaje: 'RQ enlazado: cuando Almacén lo tenga listo, el préstamo queda repuesto.' }
}

/**
 * Anula un préstamo que no llegó a ser: solo si su salida volvió entera al
 * almacén (lo mira la base, `anular_prestamo_entre_codigos` → `almacen.prestar`).
 */
export async function anularPrestamo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.prestar')) return { ok: false, error: 'Un préstamo lo anula Almacén.' }
  const v = z
    .object({
      prestamo_id: z.guid(),
      motivo: z.string().trim().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(300, 'El motivo pasa de 300 caracteres.'),
    })
    .safeParse({ prestamo_id: dato(formulario, 'prestamo_id'), motivo: dato(formulario, 'motivo') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Cuenta por qué se anula.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_prestamo_entre_codigos', { p_id: v.data.prestamo_id, p_motivo: v.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.prestamo_id) return { ok: false, error: NO_TOCO_NADA }
  alDia()
  return { ok: true, mensaje: 'Préstamo anulado: queda como evidencia, con su motivo.' }
}
