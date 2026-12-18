'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { EN_PAPEL, PDF_EN_DUDA, rehacerPdfDelCambio } from '@/lib/documentos/pdf-del-cambio'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const SIN_PERMISO = 'Administración cambia el cliente de la OT.'

const esquema = z.object({
  orden_id: z.guid(),
  version: z.string().datetime({ offset: true }),
  cotizacion_id: z.guid({ message: 'Elige la cotización aprobada del nuevo cliente.' }),
  fecha_entrega: z.iso.date({ message: 'Pon la fecha de entrega al nuevo cliente.' }),
  motivo: z.string().trim().min(5, 'Explica el motivo del cambio (5 a 1000 caracteres).').max(1000),
  confirmar: z.literal('on', { message: 'Confirma el cambio de cliente.' }),
})

const revalidar = (ordenId: string) => {
  for (const ruta of ['/ordenes', '/avance', '/cotizaciones/pdf', `/ordenes/${ordenId}`, '/avisos']) revalidatePath(ruta)
}

/** Lo que dice la OT tras el cambio: si su PDF quedó con el cliente nuevo o no. */
export type CambioHecho = { cambio: string; pdfPendiente: string | null }

/**
 * «Cambiar de cliente» (entrega 3, migración 20261226100000): la unidad de la
 * OT pasa a la cotización aprobada de otro cliente. La OT conserva su número y
 * su código; la venta de antes sigue viva y todas las áreas reciben el aviso.
 * Los mismos dos permisos que exige la función. Después, la OT emitida en el
 * sistema saca su PDF con el cliente y la fecha nuevos; si eso falla, el cambio
 * ya entró y la franja de la OT ofrece rehacerlo.
 */
export async function cambiarClienteDeLaOt(_previo: unknown, datos: FormData): Promise<ResultadoAccion<CambioHecho>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.editar') || !puede(perfil, 'cotizaciones.ver_pdf_comercial')) {
    return { ok: false, error: SIN_PERMISO }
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
  const hecho = await rehacerPdfDelCambio(perfil, v.orden_id, data, v.motivo)
  const pdf = hecho === EN_PAPEL ? null : hecho
  revalidar(v.orden_id)
  return {
    ok: true,
    mensaje: pdf === PDF_EN_DUDA
      ? `Cliente cambiado y áreas avisadas. ${PDF_EN_DUDA} Si sigue con el cliente de antes, rehazlo desde la franja del cambio.`
      : pdf
        ? `Cliente cambiado y áreas avisadas, pero el PDF de la OT sigue con el cliente de antes: ${pdf} Rehazlo desde la franja del cambio.`
        : 'Cliente cambiado. Todas las áreas recibieron el aviso.',
    datos: { cambio: data, pdfPendiente: pdf },
  }
}

const esquemaPdf = z.object({ cambio_id: z.guid(), orden_id: z.guid() })

/** «Rehacer el PDF con el cliente nuevo»: cuando no salió con el cambio. */
export async function rehacerPdfDelCambioDeCliente(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.editar') || !puede(perfil, 'cotizaciones.ver_pdf_comercial')) {
    return { ok: false, error: SIN_PERMISO }
  }
  const entrada = esquemaPdf.safeParse(Object.fromEntries(datos))
  if (!entrada.success) return { ok: false, error: 'Vuelve a cargar la OT.' }
  const supabase = await createClient()
  const { data: cambio, error } = await supabase
    .from('ot_cambios_de_cliente')
    .select('motivo')
    .eq('id', entrada.data.cambio_id)
    .eq('orden_id', entrada.data.orden_id)
    .maybeSingle()
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!cambio) return { ok: false, error: 'No se encontró el cambio de cliente.' }
  const pdf = await rehacerPdfDelCambio(perfil, entrada.data.orden_id, entrada.data.cambio_id, cambio.motivo)
  revalidar(entrada.data.orden_id)
  if (pdf === EN_PAPEL) return { ok: false, error: 'Esta OT vino en papel: su PDF es el documento con que se registró y no se rehace.' }
  if (pdf) return { ok: false, error: pdf }
  return { ok: true, mensaje: 'El PDF de la OT ya dice el cliente nuevo.' }
}
