'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { compraComoLogistica, exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/** El material que acaba de quedar en el catálogo, con lo que la orden necesita para elegirlo. */
export type MaterialDadoDeAlta = {
  id: string
  descripcion: string
  codigo: string
  /** El código de su unidad («KG», «UND»): es lo que la línea de la orden muestra junto a la cantidad. */
  unidad: string | null
  /** El mismo nombre en la misma unidad ya estaba en el catálogo: se eligió ese, no se creó otro. */
  yaEstaba: boolean
}

const esquema = z.object({
  id: z.guid('No se pudo identificar el envío. Cierra la ventana y ábrela de nuevo.'),
  descripcion: z
    .string()
    .trim()
    .min(3, 'Escribe cómo se llama el material, de 3 a 300 letras.')
    .max(300, 'El nombre del material pasa de 300 letras.'),
  categoria_id: z.guid('Elige la categoría.'),
  unidad_medida_id: z.guid('Elige la unidad en que se cuenta.'),
  especificacion_tecnica: z.string().trim().max(300, 'La especificación pasa de 300 letras.').optional(),
})

/**
 * Logística da de alta el material que no está en el catálogo, desde la orden de
 * compra. El catálogo lo escribe Diseño (`diseno.planos`); esta puerta es solo la
 * de este alta: la función de la base (`logistica_alta_material`) exige
 * `compras.crear` y no se lo da a Administración, y la acción pide lo mismo
 * (`compraComoLogistica`), para que el botón y la política no se contradigan.
 * Almacén recibe el aviso para revisar el código y la unidad.
 */
export async function altaMaterialDeCompra(_previo: unknown, datos: FormData): Promise<ResultadoAccion<MaterialDadoDeAlta>> {
  const perfil = await exigirSesion()
  if (!compraComoLogistica(perfil)) {
    return { ok: false, error: 'Dar de alta un material nuevo es de Logística.' }
  }

  const analisis = esquema.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos.' }
  const v = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('logistica_alta_material', {
    p_id: v.id,
    p_descripcion: v.descripcion,
    p_categoria_id: v.categoria_id,
    p_unidad_id: v.unidad_medida_id,
    p_especificacion: v.especificacion_tecnica || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  const fila = Array.isArray(data) ? data[0] : data
  if (!fila?.material_id) return { ok: false, error: 'No se pudo dar de alta el material: vuelve a intentarlo.' }

  // La unidad se lee de la fila que quedó: así lo que la línea muestra es lo que la base guardó.
  const { data: material } = await supabase
    .from('materiales')
    .select('id, codigo, descripcion, unidad:unidades_medida(codigo)')
    .eq('id', fila.material_id)
    .maybeSingle()

  revalidatePath('/compras/ordenes')
  revalidatePath('/requerimientos/atencion')
  revalidatePath('/almacen/stock')

  const descripcion = material?.descripcion ?? fila.descripcion ?? v.descripcion
  const yaEstaba = fila.ya_estaba === true
  return {
    ok: true,
    mensaje: yaEstaba
      ? `«${descripcion}» ya estaba en el catálogo: quedó elegido ese.`
      : `«${descripcion}» quedó en el catálogo. Almacén revisa su código y su unidad.`,
    datos: {
      id: fila.material_id,
      descripcion,
      codigo: material?.codigo ?? fila.codigo ?? '',
      unidad: material?.unidad?.codigo ?? null,
      yaEstaba,
    },
  }
}
