'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { TOPE_DE_UN_GUARDADO } from '@/lib/dominio/almacen'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const dato = (formulario: FormData, nombre: string) => {
  const v = formulario.get(nombre)
  return typeof v === 'string' ? v : ''
}

const RECARGA = 'Uno de los cambios no se pudo leer. Recarga la lista.'
// La columna guarda hasta diez cifras enteras (numeric(14,4)): más, y la base caería en inglés.
const TOPE = 9_999_999_999

const esquemaDelGuardado = z.object({
  lote: z.guid({ message: 'Vuelve a abrir la ventana de guardar.' }),
  clase: z.enum(['LLEGO', 'CONSUMO', 'CONTEO', 'CORRECCION'], { message: 'Elige qué pasó.' }),
  nota: z.string().trim().max(250, 'La nota va hasta 250 caracteres.'),
  cambios: z
    .array(
      z.object({
        id: z.guid({ message: RECARGA }),
        material: z.guid({ message: RECARGA }),
        // El saldo que se vio puede ser negativo (una salida de más): justo lo que se corrige.
        saldo_visto: z.number({ message: RECARGA }).min(-TOPE, RECARGA).max(TOPE, RECARGA),
        cantidad: z
          .number({ message: RECARGA })
          .min(0, 'Ninguna cantidad baja de 0.')
          .max(TOPE, 'Una cantidad es demasiado grande: revisa lo escrito.'),
      }),
    )
    .min(1, 'No hay cambios que guardar.')
    .max(TOPE_DE_UN_GUARDADO, `Guarda hasta ${TOPE_DE_UN_GUARDADO} cambios a la vez.`),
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
  if (error) {
    // Un saldo que se movió: la pantalla se pone al día para que su fila lo
    // diga con «Empezar de nuevo»; lo escrito en las demás se queda.
    if (error.message?.includes('cambió mientras editabas')) revalidatePath('/almacen/inventario')
    return { ok: false, error: mensajeDeError(error) }
  }
  // Si la base no guardó lo mismo que se envió, no es «listo».
  if (data !== v.data.cambios.length) return { ok: false, error: NO_TOCO_NADA }

  for (const ruta of ['/almacen/inventario', '/almacen/kardex', '/almacen/stock', '/almacen/reposicion']) revalidatePath(ruta)
  const n = v.data.cambios.length
  return { ok: true, mensaje: n === 1 ? 'Se guardó 1 cambio en el kardex.' : `Se guardaron ${n} cambios en el kardex.` }
}

/**
 * Pone o cambia la subfamilia de un material (las llantas aparte de los aros).
 * Con el mismo permiso que exige `almacen_fijar_subfamilia`.
 */
export async function clasificarMaterial(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'No tienes permiso para clasificar materiales.' }

  const v = z
    .object({ material: z.guid({ message: 'Recarga la lista: el material ya no está como se ve.' }), subfamilia: z.guid({ message: 'Elige la subfamilia.' }) })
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

/**
 * Da de alta una subfamilia en la familia que se está mirando (decisión 7 del
 * plan: Almacén puede crear nuevas, como «LLANTAS» aparte de los aros). El id
 * nace en el navegador: reenviado, la base devuelve la misma.
 */
export async function crearSubfamilia(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'No tienes permiso para crear subfamilias.' }

  const v = z
    .object({
      id: z.guid({ message: 'Vuelve a abrir el formulario de la subfamilia.' }),
      familia: z.guid({ message: 'Recarga la pantalla: la familia ya no está como se ve.' }),
      nombre: z.string().trim().min(2, 'El nombre va de 2 a 60 caracteres.').max(60, 'El nombre va de 2 a 60 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), familia: dato(formulario, 'familia'), nombre: dato(formulario, 'nombre') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Revisa el nombre.' }

  const db = await createClient()
  const { data, error } = await db.rpc('almacen_crear_subfamilia', { p_id: v.data.id, p_categoria: v.data.familia, p_nombre: v.data.nombre })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.id) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/almacen/inventario')
  revalidatePath('/almacen/stock')
  return { ok: true, mensaje: `Subfamilia ${v.data.nombre.toUpperCase()} creada: ya puedes clasificar en ella.` }
}

const esquemaDeLaFoto = z.object({
  material: z.guid({ message: 'Recarga la lista: el material ya no está como se ve.' }),
  // La foto ya subida a `fotos-materiales`: «{cuenta}/{material}/{foto}.jpg».
  foto: z.string().min(1, 'Elige la foto.').max(300, 'Vuelve a elegir la foto.'),
  // La que la pantalla mostraba: si la vigente es otra, la base no la pisa.
  antes: z.string().max(300).transform((t) => t || null),
})

/**
 * Pone o cambia la foto de un material (migración 20261210400000). Mismo
 * permiso que `almacen_poner_foto_material`: `almacen.recibir`. La anterior
 * queda como registro. El mismo envío otra vez lo reconoce la base.
 */
export async function ponerFotoMaterial(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'No tienes permiso para poner fotos a los materiales.' }

  const v = esquemaDeLaFoto.safeParse({ material: dato(formulario, 'material'), foto: dato(formulario, 'foto'), antes: dato(formulario, 'antes') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Vuelve a elegir la foto.' }

  const db = await createClient()
  const { data, error } = await db.rpc('almacen_poner_foto_material', { p_material: v.data.material, p_ruta: v.data.foto, p_antes: v.data.antes })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.material) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/almacen/inventario')
  return { ok: true, mensaje: v.data.antes ? 'Foto cambiada.' : 'Foto guardada.' }
}

/**
 * Quita la foto que la pantalla mostraba (`almacen.recibir`, como
 * `almacen_quitar_foto_material`). Queda como registro: no se borra.
 */
export async function quitarFotoMaterial(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'No tienes permiso para quitar fotos de los materiales.' }

  const v = z
    .object({
      material: z.guid({ message: 'Recarga la lista: el material ya no está como se ve.' }),
      foto: z.string().min(1, 'Recarga la lista.').max(300, 'Recarga la lista.'),
    })
    .safeParse({ material: dato(formulario, 'material'), foto: dato(formulario, 'foto') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Recarga la lista.' }

  const db = await createClient()
  const { data, error } = await db.rpc('almacen_quitar_foto_material', { p_material: v.data.material, p_ruta: v.data.foto })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.material) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/almacen/inventario')
  return { ok: true, mensaje: 'Foto quitada.' }
}
