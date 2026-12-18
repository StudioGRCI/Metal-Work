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

const esquemaIntercambio = z.object({
  orden_id: z.guid(),
  version: z.string().datetime({ offset: true }),
  otra_id: z.guid({ message: 'Elige la OT con que se intercambia la unidad.' }),
  version_otra: z.string().datetime({ offset: true, message: 'Vuelve a cargar la OT: falta la versión de la otra OT.' }),
  fecha_entrega: z.iso.date({ message: 'Pon la fecha de entrega de esta OT a su nuevo cliente.' }),
  fecha_entrega_otra: z.iso.date({ message: 'Pon la fecha de entrega de la otra OT a su nuevo cliente.' }),
  motivo: z.string().trim().min(5, 'Explica el motivo del cambio (5 a 1000 caracteres).').max(1000),
  confirmar: z.literal('on', { message: 'Confirma el intercambio.' }),
})

const revalidar = (...ordenes: string[]) => {
  for (const ruta of ['/ordenes', '/avance', '/cotizaciones/pdf', '/avisos', ...ordenes.map((o) => `/ordenes/${o}`)]) revalidatePath(ruta)
}

/** Lo que se dice del PDF de una OT tras el cambio, o null si quedó o vino en papel. */
function sobreElPdf(numero: string | null, pdf: string | null): string | null {
  if (!pdf) return null
  const de = numero ? ` de la OT ${numero}` : ''
  return pdf === PDF_EN_DUDA
    ? `No se sabe si el PDF${de} con el cliente nuevo quedó: vuelve a cargarla y mira su versión.`
    : `El PDF${de} sigue con el cliente de antes: ${pdf}`
}

/** Lo que dice la OT tras el cambio: si su PDF quedó con el cliente nuevo o no. */
export type CambioHecho = { cambio: string; pdfPendiente: string | null }

/**
 * «Cambiar de cliente» (entrega 3, migración 20261226200000): la unidad de la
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
  if (datos.get('camino') === 'intercambio') return intercambiar(perfil, datos)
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

/**
 * El intercambio entre dos OT de la misma carrocería (entrega 3, parte 2;
 * migración 20261227100000): la unidad de esta OT pasa al cliente de la otra y
 * la de la otra, a este. Las dos se mueven juntas o ninguna, con un solo aviso
 * a las áreas. Después cada OT emitida en el sistema saca su PDF con su cliente
 * nuevo; si alguno no sale, el intercambio ya entró y la franja ofrece rehacerlo.
 */
async function intercambiar(perfil: Awaited<ReturnType<typeof exigirSesion>>, datos: FormData): Promise<ResultadoAccion<CambioHecho>> {
  const entrada = esquemaIntercambio.safeParse(Object.fromEntries(datos))
  if (!entrada.success) return { ok: false, error: entrada.error.issues[0]?.message ?? 'Revisa los datos.' }
  const v = entrada.data
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('intercambiar_unidades_de_dos_ot', {
    p_orden: v.orden_id, p_version: v.version, p_otra: v.otra_id, p_version_otra: v.version_otra,
    p_fecha_entrega: v.fecha_entrega, p_fecha_entrega_otra: v.fecha_entrega_otra, p_motivo: v.motivo,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }
  // El PDF de esta OT sale mientras se lee el cambio de la otra, para rehacer el
  // suyo con su propio cambio.
  const [esta, { data: pareja, error: errorPareja }, { data: numeros, error: errorNumeros }] = await Promise.all([
    rehacerPdfDelCambio(perfil, v.orden_id, data, v.motivo),
    supabase.from('ot_cambios_de_cliente').select('pareja_id').eq('id', data).maybeSingle(),
    supabase.from('ordenes_trabajo').select('id, numero').in('id', [v.orden_id, v.otra_id]),
  ])
  if (errorPareja) console.error('Intercambio: no se pudo leer el cambio de la otra OT:', errorPareja.message)
  if (errorNumeros) console.error('Intercambio: no se pudo leer el número de las OT:', errorNumeros.message)
  const otra = pareja?.pareja_id ? await rehacerPdfDelCambio(perfil, v.otra_id, pareja.pareja_id, v.motivo) : null
  const numeroDe = (id: string) => numeros?.find((o) => o.id === id)?.numero ?? null
  const numeroOtra = numeroDe(v.otra_id)
  const avisos = [
    sobreElPdf(numeroDe(v.orden_id), esta === EN_PAPEL ? null : esta),
    pareja?.pareja_id
      ? sobreElPdf(numeroOtra, otra === EN_PAPEL ? null : otra)
      // Sin su cambio no se sabe si su PDF salió: puede ser de papel y no pedir nada.
      : `No se pudo revisar el PDF de la OT ${numeroOtra ?? 'del intercambio'}: ábrela y, si su franja lo pide, rehazlo desde ahí.`,
  ].filter(Boolean)
  revalidar(v.orden_id, v.otra_id)
  return {
    ok: true,
    mensaje: avisos.length
      ? `Unidades intercambiadas y áreas avisadas. ${avisos.join(' ')} ${avisos.length > 1 ? 'Cada uno se rehace desde la franja del cambio de su OT.' : 'Se rehace desde la franja del cambio de esa OT.'}`
      : 'Unidades intercambiadas. Todas las áreas recibieron el aviso.',
    datos: { cambio: data, pdfPendiente: avisos.length ? avisos.join(' ') : null },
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
