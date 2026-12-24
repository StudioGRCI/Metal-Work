'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { CODIGO_INTERNO_LARGO, FALTA_CODIGO_INTERNO } from '@/lib/dominio/codigo-interno'
import { NO_SUJETA } from '@/lib/dominio/detraccion'
import { fecha } from '@/lib/format'
import { compraComoLogistica, exigirSesion, puede, type PerfilSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor : ''
}

function refrescar() {
  revalidatePath('/compras/servicios')
  revalidatePath('/compras/aprobacion')
}

/** El tipo de SUNAT (tres cifras) o «no sujeta», con su motivo. */
const detraccion = z.union([z.literal(NO_SUJETA), z.string().regex(/^[0-9]{3}$/)], {
  message: 'Indica si el servicio lleva detracción: elige su tipo según SUNAT, o «No está sujeta».',
})

/** Si el proveedor cobra IGV. Lo manda la casilla en un campo aparte: sin marcar, una casilla no manda nada. */
const llevaIgv = z.enum(['si', 'no'], { message: 'Indica si la orden lleva IGV.' })

function motivoDeNoSujeta(tipo: string, motivo: string) {
  if (tipo === NO_SUJETA && (motivo.length < 5 || motivo.length > 200)) {
    return 'Escribe por qué no está sujeta a detracción (de 5 a 200 caracteres), por ejemplo: SUNAT no le pone detracción a este servicio.'
  }
  return null
}

/**
 * La orden de servicio: un trabajo que hace un tercero (un torno, una pintura,
 * un doblez), con el código interno de la unidad, si lleva IGV y su detracción:
 * sin IGV no la hay, y no se manda (la base la rechaza). Exige
 * `compras.crear`, el mismo permiso que `emitir_orden_servicio`. Siempre espera
 * la aprobación de Gerencia.
 */
export async function emitirOrdenServicio(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!compraComoLogistica(perfil)) return { ok: false, error: 'No tienes permiso para emitir órdenes de servicio.' }

  const analisis = z
    .object({
      operacion_id: z.guid(),
      proveedor_id: z.guid('Elige el proveedor del padrón. Si es nuevo, regístralo con «Nuevo».'),
      area_id: z.guid().optional(),
      codigo_interno: z.string().trim().min(2, FALTA_CODIGO_INTERNO).max(60, CODIGO_INTERNO_LARGO),
      descripcion: z
        .string()
        .trim()
        .min(10, 'Describe el servicio en al menos 10 caracteres: qué se hace, a qué pieza o unidad.')
        .max(1000, 'La descripción pasa de 1000 caracteres.'),
      referencia: z.string().trim().max(100, 'La referencia del proveedor pasa de 100 caracteres.'),
      fecha_inicio: z.iso.date().optional(),
      fecha_fin: z.iso.date().optional(),
      moneda: z.enum(['PEN', 'USD']),
      monto: z.coerce
        .number({ message: 'Indica el monto.' })
        .min(0, 'El monto no puede ser negativo.')
        .max(999999999, 'El monto es demasiado grande.')
        .multipleOf(0.01, 'El monto lleva como máximo dos decimales.'),
      condicion: z.enum(['CONTADO', 'CREDITO']),
      dias: z.coerce.number().int().min(0).max(365),
      lleva_igv: llevaIgv,
      detraccion: formulario.get('lleva_igv') === 'no' ? z.literal('') : detraccion,
      motivo_detraccion: z.string().trim(),
    })
    .safeParse({
      operacion_id: dato(formulario, 'operacion_id'),
      proveedor_id: dato(formulario, 'proveedor_id'),
      area_id: dato(formulario, 'area_id') || undefined,
      codigo_interno: dato(formulario, 'codigo_interno'),
      descripcion: dato(formulario, 'descripcion'),
      referencia: dato(formulario, 'referencia'),
      fecha_inicio: dato(formulario, 'fecha_inicio') || undefined,
      fecha_fin: dato(formulario, 'fecha_fin') || undefined,
      moneda: dato(formulario, 'moneda'),
      monto: dato(formulario, 'monto'),
      condicion: dato(formulario, 'condicion'),
      dias: dato(formulario, 'dias'),
      // La pantalla de antes no lo manda, y sus órdenes llevan IGV.
      lleva_igv: dato(formulario, 'lleva_igv') || 'si',
      detraccion: dato(formulario, 'detraccion'),
      motivo_detraccion: dato(formulario, 'motivo_detraccion'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la orden de servicio.' }
  const d = analisis.data
  const faltaMotivo = motivoDeNoSujeta(d.detraccion, d.motivo_detraccion)
  if (faltaMotivo) return { ok: false, error: faltaMotivo }
  if (d.referencia && d.referencia.length < 2) {
    return { ok: false, error: 'La referencia del proveedor va de 2 a 100 caracteres, o déjala vacía.' }
  }
  if ((d.condicion === 'CONTADO' && d.dias !== 0) || (d.condicion === 'CREDITO' && d.dias === 0)) {
    return { ok: false, error: 'Indica 0 días para contado o un plazo de 1 a 365 días para crédito.' }
  }
  if (d.fecha_inicio && d.fecha_fin && d.fecha_fin < d.fecha_inicio) {
    return { ok: false, error: 'La fecha de término no puede ser anterior a la de inicio.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('emitir_orden_servicio', {
    p_id: d.operacion_id,
    p_proveedor_id: d.proveedor_id,
    // La OS va por código interno: ya no se refiere a una OT.
    p_orden_id: null,
    p_area_id: d.area_id ?? null,
    p_codigo_interno: d.codigo_interno,
    p_descripcion: d.descripcion,
    p_referencia: d.referencia || null,
    p_fecha_inicio: d.fecha_inicio ?? null,
    p_fecha_fin: d.fecha_fin ?? null,
    p_moneda: d.moneda,
    p_monto: d.monto,
    p_condicion: d.condicion,
    p_dias: d.dias,
    p_detraccion: d.detraccion || null,
    p_motivo_detraccion: d.detraccion === NO_SUJETA ? d.motivo_detraccion : null,
    p_lleva_igv: d.lleva_igv === 'si',
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.operacion_id) return { ok: false, error: 'La orden de servicio no quedó registrada. Recarga la pantalla.' }

  const { data: emitida } = await supabase.from('ordenes_servicio').select('numero').eq('id', d.operacion_id).maybeSingle()

  refrescar()
  return { ok: true, mensaje: `Orden de servicio ${emitida?.numero ?? ''} emitida. Gerencia la aprueba antes de que el proveedor empiece.` }
}

const PASOS = {
  EN_EJECUCION: 'Marcada en ejecución.',
  CONFORME: 'Conformidad registrada: Tesorería ya puede pagarla.',
  ANULADA: 'Orden de servicio anulada. Queda con su número y su motivo.',
} as const

/** En ejecución, conforme o anulada. Mismo permiso que `avanzar_orden_servicio`. */
export async function avanzarOrdenServicio(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!compraComoLogistica(perfil)) return { ok: false, error: 'No tienes permiso para llevar las órdenes de servicio.' }

  const analisis = z
    .object({
      id: z.guid(),
      paso: z.enum(['EN_EJECUCION', 'CONFORME', 'ANULADA']),
      nota: z.string().trim().max(500, 'La nota pasa de 500 caracteres.'),
    })
    .safeParse({ id: formulario.get('id'), paso: formulario.get('paso'), nota: dato(formulario, 'nota') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  if (analisis.data.paso === 'ANULADA' && analisis.data.nota.length < 10) {
    return { ok: false, error: 'Cuenta por qué se anula, en al menos 10 caracteres.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('avanzar_orden_servicio', {
    p_id: analisis.data.id,
    p_paso: analisis.data.paso,
    p_nota: analisis.data.nota || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }

  refrescar()
  return { ok: true, mensaje: PASOS[analisis.data.paso] }
}

/**
 * Corrige el código interno, si lleva IGV o la detracción de una OS. El código lo cambia
 * Logística (`compras.crear`) hasta la conformidad; la detracción, Logística o
 * Contabilidad (`compras.detraccion`) hasta que Tesorería la deposita o paga la
 * orden; de ahí en más, solo el motivo de la «no sujeta». Si lleva IGV lo cambia
 * solo Logística, y la pantalla lo manda solo si cambió. Mismos permisos que
 * `corregir_orden_servicio`, que decide cuál toca. La ventana que ya no cambia
 * la detracción no la manda: la base deja la que tiene.
 */
export async function corregirOrdenServicio(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!compraComoLogistica(perfil) && !puede(perfil, 'compras.detraccion')) {
    return { ok: false, error: 'No tienes permiso para corregir la orden de servicio.' }
  }

  const analisis = z
    .object({
      id: z.guid(),
      codigo_interno: z.string().trim().max(60, CODIGO_INTERNO_LARGO),
      lleva_igv: llevaIgv.optional(),
      detraccion: formulario.has('detraccion') ? detraccion : z.literal(''),
      motivo_detraccion: z.string().trim(),
    })
    .safeParse({
      id: formulario.get('id'),
      codigo_interno: dato(formulario, 'codigo_interno'),
      lleva_igv: dato(formulario, 'lleva_igv') || undefined,
      detraccion: dato(formulario, 'detraccion'),
      motivo_detraccion: dato(formulario, 'motivo_detraccion'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const d = analisis.data
  if (d.codigo_interno && d.codigo_interno.length < 2) return { ok: false, error: FALTA_CODIGO_INTERNO }
  const faltaMotivo = motivoDeNoSujeta(d.detraccion, d.motivo_detraccion)
  if (faltaMotivo) return { ok: false, error: faltaMotivo }

  const supabase = await createClient()
  const { error } = await supabase.rpc('corregir_orden_servicio', {
    p_id: d.id,
    p_codigo_interno: d.codigo_interno || null,
    p_detraccion: d.detraccion || null,
    p_motivo_detraccion: d.detraccion === NO_SUJETA ? d.motivo_detraccion : null,
    p_lleva_igv: d.lleva_igv ? d.lleva_igv === 'si' : null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }

  refrescar()
  revalidatePath('/codigos-internos/detalle')
  return { ok: true, mensaje: 'Orden de servicio corregida.' }
}

/** Adjuntan y anulan los documentos de una OS los mismos que la base: `puede_adjuntar_documento_servicio`. */
const adjuntaAServicios = (perfil: PerfilSesion) => compraComoLogistica(perfil) || puede(perfil, 'tesoreria.pagar_servicios')
const NO_ADJUNTA = 'No tienes permiso para adjuntar documentos a la orden de servicio.'
const NO_ANULA = 'No tienes permiso para anular documentos de la orden de servicio.'

function repintarDocumentos() {
  revalidatePath('/compras/servicios')
  revalidatePath('/tesoreria/pagos-de-servicio')
  revalidatePath('/adquisiciones')
}

/**
 * Anota la factura, la boleta, el recibo, el contrato u otro documento de una
 * OS, ya subido a `documentos-servicio/{orden de servicio}/…` (migración
 * 20261020210000). El número va solo con la factura, la boleta y el recibo. El
 * id llega de la pantalla: un reintento no anota otro.
 * La factura de una OS en otra moneda lleva su fecha de emisión: con ella la
 * base le pone a la OS el tipo de cambio de ese día (migración 20261126947000).
 */
export async function adjuntarDocumentoServicio(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!adjuntaAServicios(perfil)) return { ok: false, error: NO_ADJUNTA }
  const analisis = z
    .object({
      id: z.guid(),
      orden_servicio_id: z.guid(),
      tipo: z.enum(['FACTURA', 'BOLETA', 'RECIBO', 'CONTRATO', 'CONFORMIDAD', 'GUIA', 'INFORME', 'OTRO'], 'Elige qué documento es.'),
      numero: z.string().trim().max(30, 'El número pasa de 30 caracteres.'),
      nombre: z.string().trim().min(1, 'Adjunta el archivo.').max(200),
      ruta: z.string().min(1, 'Adjunta el archivo.').max(200),
      // Solo la trae la factura de una OS en otra moneda; la base dice si falta.
      fecha_emision: z.union([z.literal(''), z.iso.date('Escribe la fecha de emisión de la factura.')]),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      orden_servicio_id: dato(formulario, 'orden_servicio_id'),
      tipo: dato(formulario, 'tipo'),
      numero: dato(formulario, 'numero'),
      nombre: dato(formulario, 'nombre'),
      ruta: dato(formulario, 'ruta'),
      fecha_emision: dato(formulario, 'fecha_emision'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el documento.' }
  const d = analisis.data
  const comprobante = d.tipo === 'FACTURA' || d.tipo === 'BOLETA' || d.tipo === 'RECIBO'
  if (comprobante && d.numero.length < 3) return { ok: false, error: 'Escribe el número del comprobante con su serie, como F001-123.' }

  const supabase = await createClient()
  const conFecha = d.tipo === 'FACTURA' && d.fecha_emision !== ''
  // Cómo estaba la OS, para decir después si la factura la movió.
  const antes = conFecha ? (await leerOsDelCambio(supabase, d.orden_servicio_id)).data : null
  const { data, error } = await supabase.rpc('adjuntar_documento_servicio', {
    p_id: d.id,
    p_orden_servicio: d.orden_servicio_id,
    p_tipo: d.tipo,
    p_numero: comprobante ? d.numero : null,
    p_nombre: d.nombre,
    p_ruta: d.ruta,
    // Con la fecha de su factura la OS en otra moneda toma el cambio de ese día; lo hace la base.
    p_fecha_emision: d.tipo === 'FACTURA' && d.fecha_emision ? d.fecha_emision : null,
  })
  if (error) {
    const mensaje = mensajeDeError(error)
    // La pestaña de antes del despliegue no trae el campo de la fecha: «Escribe la fecha…» no tenía dónde.
    if (!formulario.has('fecha_emision') && mensaje.startsWith('Escribe la fecha de emisión')) {
      return { ok: false, error: 'La factura de una orden en otra moneda lleva su fecha de emisión: recarga la pantalla para escribirla.' }
    }
    return { ok: false, error: mensaje }
  }
  if (data !== d.id) return { ok: false, error: 'El documento no se anotó. Recarga la pantalla.' }
  repintarDocumentos()
  const adjunto = 'Documento adjunto a la orden de servicio.'
  if (!conFecha) return { ok: true, mensaje: adjunto }
  // Qué hizo la base con esa fecha: sin decirlo, el monto en soles y la detracción cambiaban a la
  // vista sin que nada lo contara (auditoría de diseño del 2026-11-26). De dónde sale ahora su
  // cambio lo dice la base; si no se pudo leer, el documento ya entró y se dice solo eso.
  const [{ data: os }, { data: cambios, error: sinCambio }] = await Promise.all([
    leerOsDelCambio(supabase, d.orden_servicio_id),
    supabase.rpc('cambio_de_los_servicios', { p_ids: [d.orden_servicio_id] }),
  ])
  const cambio = cambios?.[0]
  if (!os || os.moneda === 'PEN' || sinCambio || !cambio) return { ok: true, mensaje: adjunto }
  // Con su detracción depositada, o ya pagada, la factura no la mueve ni la moverá un cambio que llegue después.
  if (cambio.fijo) {
    return { ok: true, mensaje: 'Factura adjunta. La orden ya tiene depositada su detracción o ya está pagada: su monto en soles sigue con el tipo de cambio de antes.' }
  }
  // No va con el día de esta factura (decide otra, más nueva): no se afirma nada de su cambio.
  if (os.fecha_cambio !== d.fecha_emision) return { ok: true, mensaje: adjunto }
  const dia = fecha(d.fecha_emision)
  if (os.monto_pen === null) {
    // En pasado lo que puede cambiar: el aviso sigue puesto cuando Contabilidad ya lo registró.
    return { ok: true, mensaje: `Factura adjunta. El tipo de cambio del ${dia} no estaba registrado: la orden queda sin monto en soles hasta que lo registren Contabilidad o Administración.` }
  }
  const registrado = cambio.registrado_el
  // La factura de hoy llega antes que el cambio de hoy: la OS va con el último registrado, y se dice.
  if (registrado && registrado !== cambio.dia && cambio.se_espera) {
    return {
      ok: true,
      mensaje: `Factura adjunta. El tipo de cambio del ${dia} todavía no está registrado: la orden va con el del ${fecha(registrado)}, el último registrado, y tomará el del ${dia} cuando lo registren Contabilidad o Administración.`,
    }
  }
  // El sábado, el domingo y el feriado no tienen cambio propio: vale el último registrado, y no se espera otro.
  const conCual = registrado && registrado !== cambio.dia ? `del ${fecha(registrado)}, el último registrado hasta el ${dia}` : `del ${dia}`
  // Si el monto es el de antes no se dice que se calculó de nuevo. Tampoco que «no cambió»: el
  // mismo envío repetido porque se perdió la respuesta llega aquí, y la primera vez sí lo cambió.
  if (antes && antes.monto_pen !== null && Number(antes.monto_pen) === Number(os.monto_pen)) {
    return { ok: true, mensaje: `Factura adjunta. La orden va con el tipo de cambio ${conCual}, la fecha de esta factura.` }
  }
  const queCambio = os.detraccion_afecta ? 'su monto en soles y su detracción se calcularon de nuevo' : 'su monto en soles se calculó de nuevo'
  return { ok: true, mensaje: `Factura adjunta. La orden tomó el tipo de cambio ${conCual}: ${queCambio}.` }
}

/** Lo que se mira de la OS antes y después de adjuntar su factura, para decir qué cambió. */
function leerOsDelCambio(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  return supabase.from('ordenes_servicio').select('moneda, monto_pen, fecha_cambio, detraccion_afecta').eq('id', id).maybeSingle()
}

/** Anular con su motivo un documento adjunto por error: queda como evidencia. Mismo permiso que `anular_documento_servicio`. */
export async function anularDocumentoServicio(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!adjuntaAServicios(perfil)) return { ok: false, error: NO_ANULA }
  const analisis = z
    .object({ id: z.guid(), motivo: z.string().trim().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.') })
    .safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_documento_servicio', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El documento no se anuló. Recarga la pantalla.' }
  repintarDocumentos()
  return { ok: true, mensaje: 'Documento anulado: queda en el historial con su motivo.' }
}

/**
 * Marca que la guía de remisión o el informe del servicio no aplica a esa OS, o
 * lo desmarca (control documental, pedido 17 de Administración). La marcan los
 * mismos que adjuntan sus documentos (`documento_de_servicio_no_aplica` exige
 * `puede_adjuntar_documento_servicio`). No se borra: la fila queda con el último valor.
 */
export async function marcarDocumentoNoAplica(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!adjuntaAServicios(perfil)) return { ok: false, error: NO_ADJUNTA }
  const analisis = z
    .object({ orden_servicio_id: z.guid(), documento: z.enum(['GUIA', 'INFORME']), no_aplica: z.enum(['si', 'no']) })
    .safeParse({ orden_servicio_id: dato(formulario, 'orden_servicio_id'), documento: dato(formulario, 'documento'), no_aplica: dato(formulario, 'no_aplica') })
  if (!analisis.success) return { ok: false, error: 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const marca = analisis.data.no_aplica === 'si'
  const { data, error } = await supabase.rpc('documento_de_servicio_no_aplica', {
    p_orden_servicio: analisis.data.orden_servicio_id,
    p_documento: analisis.data.documento,
    p_no_aplica: marca,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== marca) return { ok: false, error: 'No se guardó. Recarga la pantalla.' }
  repintarDocumentos()
  const que = analisis.data.documento === 'GUIA' ? 'La guía de remisión' : 'El informe del servicio'
  return { ok: true, mensaje: marca ? `${que} quedó como «no aplica».` : `${que} vuelve a pedirse.` }
}
