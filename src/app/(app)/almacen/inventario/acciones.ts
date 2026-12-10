'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const dato = (formulario: FormData, nombre: string) => {
  const v = formulario.get(nombre)
  return typeof v === 'string' ? v : ''
}

const cantidadValida = z
  .number({ message: 'Una cantidad no es un número. Recarga la lista.' })
  .min(0, 'Ninguna cantidad baja de 0.')
  .max(99999999999)

const esquemaDelGuardado = z.object({
  lote: z.guid({ message: 'Vuelve a abrir la ventana de guardar.' }),
  clase: z.enum(['LLEGO', 'CONSUMO', 'CONTEO', 'CORRECCION'], { message: 'Elige qué pasó.' }),
  nota: z.string().trim().max(250, 'La nota va hasta 250 caracteres.'),
  cambios: z
    .array(z.object({ id: z.guid(), material: z.guid(), saldo_visto: cantidadValida, cantidad: cantidadValida }))
    .min(1, 'No hay cambios que guardar.')
    .max(200, 'Guarda hasta 200 cambios a la vez.'),
})

/**
 * Guarda juntos los cambios de cantidad que Almacén hizo en el inventario por
 * familia. La base (`registrar_ajustes_de_inventario`) exige el mismo permiso,
 * compara cada saldo con el que se vio y guarda todo o nada; con el mismo lote
 * otra vez devuelve lo que ya quedó, sin duplicar.
 */
export async function guardarAjustes(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.ajustar')) return { ok: false, error: 'No tienes permiso para ajustar el inventario.' }

  let cambios: unknown
  try {
    cambios = JSON.parse(dato(formulario, 'cambios'))
  } catch {
    return { ok: false, error: 'Uno de los cambios no se pudo leer. Recarga la lista.' }
  }
  const v = esquemaDelGuardado.safeParse({
    lote: dato(formulario, 'lote'),
    clase: dato(formulario, 'clase'),
    nota: dato(formulario, 'nota'),
    cambios,
  })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Revisa los cambios.' }

  const db = await createClient()
  const { data, error } = await db.rpc('registrar_ajustes_de_inventario', {
    p_lote: v.data.lote,
    p_clase: v.data.clase,
    p_nota: v.data.nota || null,
    p_cambios: v.data.cambios,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  // Si la base no guardó lo mismo que se envió, no es «listo».
  if (data !== v.data.cambios.length) return { ok: false, error: NO_TOCO_NADA }

  for (const ruta of ['/almacen/inventario', '/almacen/kardex', '/almacen/stock', '/almacen/reposicion']) revalidatePath(ruta)
  const n = v.data.cambios.length
  return { ok: true, mensaje: n === 1 ? 'Se guardó 1 cambio en el kardex.' : `Se guardaron ${n} cambios en el kardex.` }
}

/**
 * Pone la subfamilia a un material que entró sin ella. Con el mismo permiso que
 * exige `almacen_fijar_subfamilia`.
 */
export async function clasificarMaterial(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'No tienes permiso para clasificar materiales.' }

  const v = z
    .object({ material: z.guid(), subfamilia: z.guid({ message: 'Elige la subfamilia.' }) })
    .safeParse({ material: dato(formulario, 'material'), subfamilia: dato(formulario, 'subfamilia') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Elige la subfamilia.' }

  const db = await createClient()
  const { data, error } = await db.rpc('almacen_fijar_subfamilia', { p_material: v.data.material, p_subfamilia: v.data.subfamilia })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.material) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/almacen/inventario')
  revalidatePath('/almacen/stock')
  return { ok: true, mensaje: 'Subfamilia guardada.' }
}
