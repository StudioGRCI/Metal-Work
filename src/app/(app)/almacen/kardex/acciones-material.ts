'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const esquema = z.object({
  material_id: z.guid('No se pudo identificar el material. Vuelve a cargar la pantalla.'),
  descripcion: z
    .string()
    .trim()
    .min(3, 'Escribe cómo se llama el material, de 3 a 300 letras.')
    .max(300, 'El nombre del material pasa de 300 letras.'),
  categoria_id: z.guid('Elige la categoría.'),
  unidad_medida_id: z.guid('Elige la unidad en que se cuenta.'),
  codigo: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-ZÑ0-9][A-ZÑ0-9._-]{2,39}$/, 'El código lleva de 3 a 40 letras, números o guiones, sin espacios (por ejemplo MP-PL-AC-LA-0123).'),
  especificacion_tecnica: z.string().trim().max(300, 'La especificación pasa de 300 letras.').optional(),
})

/** Con qué datos quedó el que se confirmó. */
export type MaterialGuardado = { descripcion: string; codigo: string; categoriaId: string; unidadId: string; especificacion: string }

/**
 * Almacén revisa el material que Logística dio de alta: lo deja como está o lo
 * corrige (nombre, categoría, unidad, código, especificación) y queda confirmado.
 * La función de la base (`almacen_revisar_material`) exige `almacen.recibir` y la
 * acción pide lo mismo, para que el botón y la política no se contradigan. Solo
 * toca el material que Logística dejó por revisar; el resto del catálogo sigue
 * siendo de Diseño.
 */
export async function revisarMaterialNuevo(_previo: unknown, datos: FormData): Promise<ResultadoAccion<MaterialGuardado>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'No tienes permiso para revisar materiales nuevos.' }

  const analisis = esquema.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos.' }
  const v = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('almacen_revisar_material', {
    p_id: v.material_id,
    p_descripcion: v.descripcion,
    p_categoria_id: v.categoria_id,
    p_unidad_id: v.unidad_medida_id,
    p_codigo: v.codigo,
    p_especificacion: v.especificacion_tecnica || undefined,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  const fila = Array.isArray(data) ? data[0] : data
  if (!fila?.material_id) return { ok: false, error: 'No se pudo confirmar el material: vuelve a cargar la pantalla.' }

  revalidatePath('/almacen/kardex')
  revalidatePath('/compras/ordenes')

  return {
    ok: true,
    mensaje: `«${fila.descripcion}» quedó confirmado con el código ${fila.codigo}.${avisoDeOrdenes(fila.cambio === true, fila.en_ordenes ?? 0, fila.avisados ?? 0)}`,
    datos: {
      descripcion: fila.descripcion ?? v.descripcion,
      codigo: fila.codigo ?? v.codigo,
      categoriaId: v.categoria_id,
      unidadId: v.unidad_medida_id,
      especificacion: v.especificacion_tecnica ?? '',
    },
  }
}

/**
 * Lo que se dice de las órdenes de compra donde está el material: a cuántas personas
 * se les avisó de verdad (la base cuenta los avisos que creó), no que «se avisó».
 */
function avisoDeOrdenes(cambio: boolean, enOrdenes: number, avisados: number) {
  if (!cambio || enOrdenes === 0) return ''
  const ordenes = enOrdenes === 1 ? '1 orden de compra' : `${enOrdenes} órdenes de compra`
  if (avisados === 0) return ` Está en ${ordenes}, pero no había nadie activo a quien avisar: díselo a Logística.`
  return ` Está en ${ordenes}: avisé a ${avisados === 1 ? '1 persona' : `${avisados} personas`} para que revisen lo pedido.`
}

/**
 * «Ya está en el catálogo»: el material que Logística dio de alta es el mismo que otro que ya
 * existía con otro nombre. Las órdenes de compra pasan al que ya estaba y el provisional queda
 * dado de baja (`almacen_unir_material`, el mismo permiso que la corrección).
 */
export async function unirMaterialNuevo(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'No tienes permiso para revisar materiales nuevos.' }

  const analisis = z.object({
    material_id: z.guid('No se pudo identificar el material. Vuelve a cargar la pantalla.'),
    con_id: z.guid('Elige el material del catálogo con el que se une.'),
  }).safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('almacen_unir_material', { p_id: analisis.data.material_id, p_con: analisis.data.con_id })
  if (error) return { ok: false, error: mensajeDeError(error) }
  const fila = Array.isArray(data) ? data[0] : data
  if (!fila?.material_id) return { ok: false, error: 'No se pudo unir el material: vuelve a cargar la pantalla.' }

  revalidatePath('/almacen/kardex')
  revalidatePath('/compras/ordenes')
  return { ok: true, mensaje: `Quedó unido a «${fila.descripcion}» (código ${fila.codigo}).${avisoDeOrdenes(true, fila.en_ordenes ?? 0, fila.avisados ?? 0)}` }
}
