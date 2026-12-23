'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * El diseño de cada código interno (migración 20261231100000): una imagen, o el
 * PDF del plano con su primera hoja como imagen. Las dos acciones exigen el mismo permiso que la función de la base que llaman:
 * `tramites.gestionar`.
 */

const dato = (formulario: FormData, nombre: string) => {
  const v = formulario.get(nombre)
  return typeof v === 'string' ? v : ''
}

const RECARGA = 'Recarga la pantalla: el código ya no está como se ve.'
const codigo = z.string().transform(normalizarCodigo).pipe(z.string().min(2, RECARGA).max(60, RECARGA))

/** Donde se ve el diseño de un código. */
function ponerAlDia() {
  revalidatePath('/tramites/disenos')
  revalidatePath('/tramites/documentacion/[unidad]', 'page')
  revalidatePath('/codigos-internos')
  revalidatePath('/codigos-internos/detalle')
  revalidatePath('/diseno/codigo')
  revalidatePath('/diseno/planos')
  revalidatePath('/diseno/materiales')
  revalidatePath('/diseno/etapas')
  revalidatePath('/diseno/dxf')
  revalidatePath('/planos')
  revalidatePath('/seguimiento')
  revalidatePath('/seguimiento/codigo')
}

/**
 * Pone o cambia el diseño de un código. `foto` es la ruta de la imagen recién
 * subida; `pdf`, la del plano completo si salió de uno; y `antes`, la de la
 * imagen que la pantalla mostraba: si la vigente es otra, la base no la pisa. El
 * anterior queda como registro. El mismo envío otra vez lo reconoce la base.
 */
export async function ponerImagenDeCodigo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tramites.gestionar')) return { ok: false, error: 'No tienes permiso para poner el diseño de un código interno.' }

  const v = z
    .object({
      codigo,
      foto: z.string().min(1, 'Elige el diseño.').max(300, 'Vuelve a elegir el diseño.'),
      pdf: z.string().max(300, 'Vuelve a elegir el diseño.').transform((t) => t || null),
      antes: z.string().max(300, RECARGA).transform((t) => t || null),
    })
    .safeParse({ codigo: dato(formulario, 'codigo'), foto: dato(formulario, 'foto'), pdf: dato(formulario, 'pdf'), antes: dato(formulario, 'antes') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Vuelve a elegir el diseño.' }

  const db = await createClient()
  const { data, error } = await db.rpc('poner_imagen_de_codigo', {
    p_codigo: v.data.codigo,
    p_ruta: v.data.foto,
    p_antes: v.data.antes,
    p_pdf: v.data.pdf,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.codigo) return { ok: false, error: NO_TOCO_NADA }

  ponerAlDia()
  // El mismo envío otra vez, sin haber visto la respuesta: `antes` ya es el suyo, y no cambió ninguno.
  return { ok: true, mensaje: v.data.antes && v.data.antes !== v.data.foto ? 'Diseño cambiado.' : 'Diseño guardado.' }
}

/** Quita el diseño que la pantalla mostraba. Queda como registro: no se borra. */
export async function quitarImagenDeCodigo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tramites.gestionar')) return { ok: false, error: 'No tienes permiso para quitar el diseño de un código interno.' }

  const v = z
    .object({ codigo, foto: z.string().min(1, RECARGA).max(300, RECARGA) })
    .safeParse({ codigo: dato(formulario, 'codigo'), foto: dato(formulario, 'foto') })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? RECARGA }

  const db = await createClient()
  const { data, error } = await db.rpc('quitar_imagen_de_codigo', { p_codigo: v.data.codigo, p_ruta: v.data.foto })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.codigo) return { ok: false, error: NO_TOCO_NADA }

  ponerAlDia()
  return { ok: true, mensaje: 'Diseño quitado.' }
}
