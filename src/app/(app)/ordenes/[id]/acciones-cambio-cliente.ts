'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const esquema = z.object({
  orden_id: z.guid(),
  version: z.string().datetime({ offset: true }),
  cotizacion_id: z.guid({ message: 'Elige la venta aprobada del nuevo cliente.' }),
  fecha_entrega: z.iso.date({ message: 'Pon la fecha de entrega al nuevo cliente.' }),
  motivo: z.string().trim().min(5, 'Explica el motivo del cambio (5 a 1000 caracteres).').max(1000),
  confirmar: z.literal('on', { message: 'Confirma el cambio de cliente.' }),
})

/**
 * «Cambiar de cliente» (entrega 3, migración 20261226100000): la unidad de la
 * OT pasa a la venta aprobada de otro cliente. La OT conserva su número y su
 * código; la venta de antes sigue viva y todas las áreas reciben el aviso. Los
 * mismos dos permisos que exige la función.
 */
export async function cambiarClienteDeLaOt(_previo: unknown, datos: FormData): Promise<ResultadoAccion<{ cambio: string }>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.editar') || !puede(perfil, 'cotizaciones.ver_pdf_comercial')) {
    return { ok: false, error: 'Administración cambia el cliente de la OT.' }
  }
  const entrada = esquema.safeParse(Object.fromEntries(datos))
  if (!entrada.success) return { ok: false, error: entrada.error.issues[0]?.message ?? 'Revisa los datos.' }
  const v = entrada.data
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cambiar_cliente_de_la_ot', {
    p_orden: v.orden_id, p_version: v.version, p_cotizacion: v.cotizacion_id,
    p_fecha_entrega: v.fecha_entrega, p_motivo: v.motivo,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }
  for (const ruta of ['/ordenes', '/avance', '/cotizaciones/pdf', `/ordenes/${v.orden_id}`, '/avisos']) revalidatePath(ruta)
  return { ok: true, mensaje: 'Cliente cambiado. Todas las áreas recibieron el aviso.', datos: { cambio: data } }
}
