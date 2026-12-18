'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * «Enterado» del puesto de quien marca en un cambio de accesorios (migración
 * 20261229100000). La base decide si su puesto está entre los que se alinean;
 * marcarlo otra vez no falla.
 */
export async function marcarEnteradoDeLosAccesorios(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  await exigirSesion()
  const entrada = z.object({ cambio_id: z.guid() }).safeParse(Object.fromEntries(datos))
  if (!entrada.success) return { ok: false, error: 'No se reconoce el cambio de accesorios.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('marcar_enterado_de_los_accesorios', { p_cambio: entrada.data.cambio_id })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }
  revalidatePath('/avisos')
  return { ok: true, mensaje: `${data} quedó enterado del cambio de accesorios.` }
}
