'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * La imagen del diseño de cada código interno (migración 20261231100000). Las
 * dos acciones exigen el mismo permiso que la función de la base que llaman:
 * `tramites.gestionar`.
 */

const dato = (formulario: FormData, nombre: string) => {
  const v = formulario.get(nombre)
  return typeof v === 'string' ? v : ''
}

const RECARGA = 'Recarga la pantalla: el código ya no está como se ve.'
const codigo = z.string().transform(normalizarCodigo).pipe(z.string().min(2, RECARGA).max(60, RECARGA))

/** Donde se ve la imagen de un código. */
function ponerAlDia() {
  revalidatePath('/tramites/disenos')
  revalidatePath('/tramites/documentacion/[unidad]', 'page')
  revalidatePath('/codigos-internos')
  revalidatePath('/codigos-internos/detalle')
  revalidatePath('/diseno/codigo')
  revalidatePath('/seguimiento')
  revalidatePath('/seguimiento/codigo')
}

/**
 * Pone o cambia la imagen de un código. `foto` es la ruta recién subida y
 * `antes`, la que la pantalla mostraba: si la vigente es otra, la base no la
 * pisa. La anterior queda como registro. El mismo envío otra vez lo reconoce la
 * base.
 */
export async function ponerImagenDeCodigo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tramites.gestionar')) return { ok: false, error: 'No tienes permiso para poner la imagen de un código interno.' }

  const v = z
    .object({
      codigo,
      foto: z.string().min(1, 'Elige la imagen.').max(300, 'Vuelve a elegir la imagen.'),
      antes: z.string().max(300, RECARGA).transform((t) => t || null),
    })
    .safeParse({ codigo: dato(formulario, 'codigo'), foto: dato(formulario, 'foto'), antes: dato(formulario, 'antes') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Vuelve a elegir la imagen.' }

  const db = await createClient()
  const { data, error } = await db.rpc('poner_imagen_de_codigo', { p_codigo: v.data.codigo, p_ruta: v.data.foto, p_antes: v.data.antes })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.codigo) return { ok: false, error: NO_TOCO_NADA }

  ponerAlDia()
  return { ok: true, mensaje: v.data.antes ? 'Imagen cambiada.' : 'Imagen guardada.' }
}

/** Quita la imagen que la pantalla mostraba. Queda como registro: no se borra. */
export async function quitarImagenDeCodigo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tramites.gestionar')) return { ok: false, error: 'No tienes permiso para quitar la imagen de un código interno.' }

  const v = z
    .object({ codigo, foto: z.string().min(1, RECARGA).max(300, RECARGA) })
    .safeParse({ codigo: dato(formulario, 'codigo'), foto: dato(formulario, 'foto') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? RECARGA }

  const db = await createClient()
  const { data, error } = await db.rpc('quitar_imagen_de_codigo', { p_codigo: v.data.codigo, p_ruta: v.data.foto })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.codigo) return { ok: false, error: NO_TOCO_NADA }

  ponerAlDia()
  return { ok: true, mensaje: 'Imagen quitada.' }
}
