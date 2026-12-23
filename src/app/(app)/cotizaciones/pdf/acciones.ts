'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { FALTA_LO_QUE_SE_VIO, mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { revisarElCodigo } from '@/lib/datos/codigo-al-cargar'
import { moneda } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * La cotización en PDF, de punta a punta (migración 101):
 *
 *   · El vendedor la sube (`cotizaciones.crear`). El archivo ya viajó del
 *     navegador a Storage; acá se anota con lo poco que el sistema necesita.
 *   · Gerencia la aprueba con un toque, o la rechaza (`cotizaciones.revisar`).
 *   · Administración le da el código interno y sube la OT (`ordenes.crear`): la
 *     base crea la OT aprobada con su PDF, de una vez (migración 20261027200000;
 *     hasta el 27/10 lo hacía Gerencia al aprobar).
 *
 * Cada permiso es exactamente el que pide la política o la función de la base.
 */
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/

// PDF o Word (migración 103), y la extensión de la ruta tiene que decir lo mismo.
const EXTENSION_DE: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/msword': 'doc',
}
const mimeCotizacion = z.enum(Object.keys(EXTENSION_DE) as [string, ...string[]], {
  message: 'La cotización se sube en PDF o en Word.',
})

// Cuántas unidades lleva la cotización: Administración carga una OT por cada una
// (migración 20261126760000). La base pone el mismo tope.
const cantidadUnidades = z.coerce
  .number({ error: 'Escribe cuántas unidades lleva la cotización.' })
  .int('Las unidades se cuentan enteras: 1, 2, 3…')
  .min(1, 'La cotización lleva al menos una unidad.')
  .max(50, 'Una cotización lleva hasta 50 unidades.')

const esquemaSubir = z.object({
  id: z.guid(),
  numero: z.string().trim().min(3, 'Escribe el número que dice la cotización').max(40),
  cantidad_unidades: cantidadUnidades,
  cliente_id: z.guid('Elige el cliente'),
  tipo_carroceria_id: z.guid('Elige qué se fabrica'),
  monto_venta: z.string().trim().regex(/^\d{1,12}(?:\.\d{1,2})?$/, 'Escribe un monto válido, con hasta dos decimales.'),
  moneda: z.enum(['PEN', 'USD'], { message: 'Elige soles o dólares.' }),
  incluye_igv: z.enum(['si', 'no'], { message: 'Indica si el total incluye IGV.' }),
  // Cómo paga el cliente (plan de las OT en el sistema, entrega 2): la base pide lo mismo.
  forma_pago: z.string().trim().min(3, 'Escribe la forma de pago que dice la cotización.').max(300, 'La forma de pago no pasa de 300 letras.'),
  nombre_archivo: z.string().trim().min(1).max(200),
  ruta_storage: z.string().min(1),
  mime_type: mimeCotizacion.default('application/pdf'),
  // Un archivo vacío no es una cotización: le llegaba a Gerencia sin nada que abrir.
  tamano_bytes: z.coerce.number({ error: 'Falta el tamaño del archivo: vuelve a elegirlo.' }).int().min(1, 'El archivo está vacío: elige otro.'),
})

export async function registrarCotizacionPdf(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'cotizaciones.crear')) {
    return { ok: false, error: 'No tienes permiso para subir la cotización.' }
  }

  const analisis = esquemaSubir.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos.' }
  }
  const v = analisis.data

  if (!v.ruta_storage.startsWith(`cot/${v.id}/`) || !v.ruta_storage.endsWith(`.${EXTENSION_DE[v.mime_type]}`)) {
    return { ok: false, error: 'El archivo no llegó en su sitio: vuelve a elegirlo.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('cotizaciones_pdf')
    .insert({
      id: v.id,
      numero: v.numero,
      cantidad_unidades: v.cantidad_unidades,
      cliente_id: v.cliente_id,
      tipo_carroceria_id: v.tipo_carroceria_id,
      monto_venta: Number(v.monto_venta),
      moneda: v.moneda,
      forma_pago: v.forma_pago,
      nombre_archivo: v.nombre_archivo,
      ruta_storage: v.ruta_storage,
      mime_type: v.mime_type,
      tamano_bytes: v.tamano_bytes,
      registrado_por: perfil.id,
    })
    .select('id')
    .maybeSingle()

  const subida = async (): Promise<ResultadoAccion> => {
    const igv = await anotarIgv(supabase, v.id, v.incluye_igv)
    revalidatePath('/cotizaciones/pdf')
    return { ok: true, mensaje: `Cotización subida y enviada a Gerencia para que la revise.${igv}` }
  }
  if (error) {
    // La misma subida otra vez: la primera respuesta se perdió y la pantalla
    // preguntó de nuevo (`anotarSinDejarloSuelto`). Si la cotización con este id
    // ya nombra esta ruta —un uuid de esta subida— y la registró quien sube,
    // quedó: se dice como la primera vez. El IGV se anota otra vez (es un upsert),
    // por si la primera se cortó antes.
    if (error.code === '23505') {
      const { data: ya } = await supabase.from('cotizaciones_pdf').select('ruta_storage, registrado_por').eq('id', v.id).maybeSingle()
      if (ya && ya.ruta_storage === v.ruta_storage && ya.registrado_por === perfil.id) return subida()
    }
    return {
      ok: false,
      error: error.message.includes('uq_cotizacion_pdf_numero')
        ? `Ya hay una cotización con el número ${v.numero}. Si Gerencia la rechazó, súbela con «Subir corrección» en esa misma cotización.`
        : mensajeDeError(error),
    }
  }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  return subida()
}

const esquemaRevisar = z.object({
  id: z.guid(),
  /** La que Gerencia tiene en la pantalla: Ventas puede corregirla mientras la mira. */
  version: z.coerce.number().int().min(1),
  decision: z.enum(['APROBADA', 'RECHAZADA']),
  observacion: z.string().trim().max(500).optional(),
})

/** Por qué la decisión no tocó la fila: Ventas la corrigió entretanto (y si cambió su total o su IGV), o ya no espera. */
async function porQueNoSeDecidio(supabase: Awaited<ReturnType<typeof createClient>>, id: string, vista: number) {
  const { data: hoy } = await supabase.from('cotizaciones_pdf').select('numero, version, monto_venta, moneda').eq('id', id).maybeSingle()
  if (!hoy || hoy.version === vista) return NO_TOCO_NADA
  const [{ data: antes }, { data: igv }] = await Promise.all([
    supabase.from('cotizaciones_pdf_versiones').select('monto_venta, moneda, incluye_igv').eq('cotizacion_id', id).eq('version', vista).maybeSingle(),
    // Se anota después de subir la corrección: puede ser todavía el de la versión de antes.
    supabase.from('cotizaciones_pdf_igv').select('version, incluye_igv').eq('cotizacion_id', id).maybeSingle(),
  ])
  const incluye = igv && igv.version === hoy.version ? igv.incluye_igv : null
  const monto = (c: { monto_venta: number | null; moneda: 'PEN' | 'USD' | null }) =>
    c.monto_venta === null ? 'no tener monto' : moneda(c.monto_venta, c.moneda ?? 'PEN')
  // Sin poder leer la de antes, no se dice nada de su total. El mismo monto con IGV y
  // sin él no es el mismo total: se dice, y si no se sabe, tampoco se afirma.
  let cambio = ''
  if (antes) {
    const pasoElIgv = incluye !== null && antes.incluye_igv !== null && incluye !== antes.incluye_igv
    const elIgv = pasoElIgv ? (incluye ? ', que ahora incluye IGV' : ', que ahora no incluye IGV') : ''
    cambio =
      monto(antes) !== monto(hoy)
        ? ` y el total de venta pasó de ${monto(antes)} a ${monto(hoy)}${elIgv}`
        : `, con el mismo monto de venta${elIgv}`
  }
  return `La cotización ${hoy.numero} cambió mientras la mirabas: ya va en la versión ${hoy.version}${cambio}. Mira lo de ahora antes de decidir.`
}

export async function revisarCotizacionPdf(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'cotizaciones.revisar')) {
    return { ok: false, error: 'No tienes permiso para aprobar ni rechazar la cotización.' }
  }

  if (!datos.has('version')) return { ok: false, error: FALTA_LO_QUE_SE_VIO }
  const analisis = esquemaRevisar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'No se pudo identificar la cotización.' }
  const v = analisis.data

  const observacion = v.observacion ?? ''
  if (v.decision === 'RECHAZADA' && observacion.length < 3) {
    return { ok: false, error: 'Escribe por qué se rechaza: es lo que le llega al vendedor.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('cotizaciones_pdf')
    .update(
      v.decision === 'RECHAZADA'
        ? { estado: 'RECHAZADA' as const, observacion }
        : { estado: 'APROBADA' as const },
    )
    .eq('id', v.id)
    // Solo la versión que se vio: aprobaba el monto que Ventas acababa de cambiar,
    // o la rechazaba con una observación que ya no era de esa (supervisión, punto 10).
    .eq('version', v.version)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: await porQueNoSeDecidio(supabase, v.id, v.version) }

  revalidatePath('/cotizaciones/pdf')
  // La tarjeta se repinta con lo que sigue: la nueva espera a Administración y
  // la corrección conserva su código y su OT.
  return { ok: true, mensaje: v.decision === 'APROBADA' ? 'Aprobada.' : 'Rechazada.' }
}

const esquemaCorregir = z.object({
  id: z.guid(),
  version: z.coerce.number().int().min(1),
  cliente_id: z.guid(),
  tipo_carroceria_id: z.guid(),
  motivo_correccion: z.string().trim().min(5, 'Explica por qué corriges la cotización').max(500),
  cantidad_unidades: cantidadUnidades,
  nombre_archivo: z.string().trim().min(1).max(200),
  ruta_storage: z.string().min(1),
  mime_type: mimeCotizacion,
  monto_venta: z.string().trim().regex(/^\d{1,12}(?:\.\d{1,2})?$/, 'Escribe un monto válido, con hasta dos decimales.'),
  moneda: z.enum(['PEN', 'USD'], { message: 'Elige soles o dólares.' }),
  incluye_igv: z.enum(['si', 'no'], { message: 'Indica si el total incluye IGV.' }),
  // Cómo paga el cliente (plan de las OT en el sistema, entrega 2): la base pide lo mismo.
  forma_pago: z.string().trim().min(3, 'Escribe la forma de pago que dice la cotización.').max(300, 'La forma de pago no pasa de 300 letras.'),
  // Un archivo vacío no es una cotización: le llegaba a Gerencia sin nada que abrir.
  tamano_bytes: z.coerce.number({ error: 'Falta el tamaño del archivo: vuelve a elegirlo.' }).int().min(1, 'El archivo está vacío: elige otro.'),
})

/** Una nueva versión conserva el número y vuelve a Gerencia. */
export async function corregirCotizacionPdf(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'cotizaciones.crear')) return { ok: false, error: 'No tienes permiso para corregir la cotización.' }

  const analisis = esquemaCorregir.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'No se pudo identificar la cotización.' }
  }
  const v = analisis.data

  if (!v.ruta_storage.startsWith(`cot/${v.id}/`) || !v.ruta_storage.endsWith(`.${EXTENSION_DE[v.mime_type]}`)) {
    return { ok: false, error: 'El archivo no llegó en su sitio: vuelve a elegirlo.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('cotizaciones_pdf')
    .update({
      estado: 'POR_REVISAR' as const,
      cliente_id: v.cliente_id,
      tipo_carroceria_id: v.tipo_carroceria_id,
      motivo_correccion: v.motivo_correccion,
      cantidad_unidades: v.cantidad_unidades,
      nombre_archivo: v.nombre_archivo,
      ruta_storage: v.ruta_storage,
      mime_type: v.mime_type,
      tamano_bytes: v.tamano_bytes,
      monto_venta: Number(v.monto_venta),
      moneda: v.moneda,
      forma_pago: v.forma_pago,
    })
    .eq('id', v.id)
    .eq('version', v.version)
    .select('numero, version')
    .maybeSingle()

  if (error) {
    const delMotor = /violates|duplicate key|permission denied/i.test(error.message)
    return { ok: false, error: delMotor ? mensajeDeError(error) : error.message }
  }
  let corregida = data
  if (!corregida) {
    // La misma corrección otra vez: la primera respuesta se perdió y la pantalla
    // preguntó de nuevo con la versión que tenía. Si la cotización ya nombra
    // esta ruta —un uuid de esta corrección— en la versión siguiente, quedó. La
    // corrección solo la sube quien registró la cotización (lo exige la base):
    // si quien pregunta es otro, no es su envío.
    const { data: ya } = await supabase
      .from('cotizaciones_pdf')
      .select('numero, version, ruta_storage, registrado_por')
      .eq('id', v.id)
      .maybeSingle()
    if (!ya || ya.ruta_storage !== v.ruta_storage || ya.version !== v.version + 1 || ya.registrado_por !== perfil.id) {
      return { ok: false, error: 'La cotización cambió o no tienes acceso. Recarga la página y vuelve a intentar.' }
    }
    corregida = ya
  }

  const igv = await anotarIgv(supabase, v.id, v.incluye_igv)
  revalidatePath('/cotizaciones/pdf')
  return { ok: true, mensaje: `Corrección subida: la ${corregida.numero} vuelve a Gerencia (versión ${corregida.version}).${igv}` }
}

const esquemaQuitar = z.object({ id: z.guid() })

const esquemaCancelarVenta = z.object({
  id: z.guid(),
  motivo: z.string().trim().min(10, 'Cuenta por qué se cancela la venta, en al menos 10 caracteres.').max(500, 'El motivo no pasa de 500 caracteres.'),
})

/**
 * Ventas cancela la venta que se reabrió: su OT pasó a otro comprador, allí se
 * anuló y la cotización volvió a esperar su OT (StudioGRCI, 2026-11-26). La
 * cotización queda anulada con su motivo, no se borra. La base decide quién y
 * cuál (`cancelar_venta_reabierta`, migración 20261126988000): quien la
 * registró o Gerencia (20261126998600), aprobada, sin OT vigente ni factura vigente.
 */
export async function cancelarVentaReabierta(_previo: unknown, datos: FormData): Promise<ResultadoAccion<{ yaEstaba: boolean }>> {
  const perfil = await exigirSesion()
  // Quien la registró o Gerencia (migración 20261126998600): los mismos dos permisos que acepta la función.
  if (!puede(perfil, 'cotizaciones.crear') && !puede(perfil, 'cotizaciones.revisar')) {
    return { ok: false, error: 'La venta la cancela quien registró la cotización, o Gerencia General.' }
  }

  const analisis = esquemaCancelarVenta.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'No se pudo identificar la cotización.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('cancelar_venta_reabierta', { p_cotizacion: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) {
    const texto = mensajeDeError(error)
    // El reenvío con otro motivo, cuando la respuesta del primero se perdió: la
    // venta ya quedó cancelada con el primer motivo. Sale como el primero, y la
    // pantalla va a su tarjeta en «Anuladas», que dice con qué motivo quedó; como
    // rechazo, la tarjeta se iba de las vigentes con el aviso y parecía borrada.
    if (!texto.includes('ya quedó cancelada la primera vez')) return { ok: false, error: texto }
    // La pantalla dice que el motivo de ahora no se guardó (`CancelarVenta`).
    revalidatePath('/cotizaciones/pdf')
    return { ok: true, datos: { yaEstaba: true } }
  }

  revalidatePath('/cotizaciones/pdf')
  return { ok: true, mensaje: 'Venta cancelada: la cotización queda anulada, con su número y su archivo.' }
}

/**
 * Quitar una cotización (migraciones 102, 103 y 20261020161000): quien la subió
 * o Gerencia, mientras esté por revisar en su primera versión, y nunca si de ella salió una orden
 * —eso lo dice un disparador, con palabras—. Se va con sus versiones. Primero
 * las filas y después los archivos: el almacenamiento solo deja borrar el que
 * ya no nombra ninguna cotización ni versión, y así no queda ni una cotización
 * sin papel ni un papel suelto.
 */
export async function quitarCotizacionPdf(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  await exigirSesion()

  const analisis = esquemaQuitar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'No se pudo identificar la cotización.' }

  const supabase = await createClient()
  // Los archivos de las versiones se leen antes: al borrar la cotización, sus
  // versiones se van en cascada y ya no habría de dónde sacar las rutas.
  const { data: versiones, error: errorVersiones } = await supabase
    .from('cotizaciones_pdf_versiones')
    .select('ruta_storage')
    .eq('cotizacion_id', analisis.data.id)

  if (errorVersiones) return { ok: false, error: 'No se pudo leer el historial. Vuelve a intentar; la cotización no se ha quitado.' }

  const { data, error } = await supabase
    .from('cotizaciones_pdf')
    .delete()
    .eq('id', analisis.data.id)
    .select('ruta_storage')
    .maybeSingle()

  if (error) {
    const delMotor = /violates|duplicate key|permission denied/i.test(error.message)
    return { ok: false, error: delMotor ? mensajeDeError(error) : error.message }
  }
  if (!data) {
    return {
      ok: false,
      error: 'No se pudo quitar: la quita quien la subió o Gerencia, y solo mientras esté por revisar y sin corregir. La rechazada se corrige y queda como evidencia.',
    }
  }

  revalidatePath('/cotizaciones/pdf')

  // Un archivo que la política no deja borrar vuelve sin error y sin nada
  // borrado: por eso se cuenta qué volvió, no solo si hubo error.
  const rutas = [data.ruta_storage, ...(versiones ?? []).map((v) => v.ruta_storage)]
  const { data: borrados, error: falla } = await supabase.storage.from('cotizaciones-pdf').remove(rutas)
  if (falla || (borrados?.length ?? 0) < rutas.length) {
    return { ok: true, mensaje: 'Cotización quitada, pero algún archivo no se pudo borrar. Avisa al administrador.' }
  }
  return { ok: true, mensaje: rutas.length > 1 ? 'Cotización quitada, con todas sus versiones.' : 'Cotización quitada, con su archivo.' }
}

const esquemaCodigoYOt = z.object({
  cotizacion_id: z.guid(),
  orden_id: z.guid(),
  // El código interno lo da Administración después de la aprobación: la
  // referencia del trabajo para Diseño, Contabilidad y Gerencia (migración
  // 20261027200000).
  codigo_interno: z
    .string()
    .trim()
    .min(2, 'Escribe el código interno que tendrá la unidad.')
    .max(40, 'El código interno no pasa de 40 caracteres.')
    .regex(/[A-Za-z0-9]/, 'El código interno debe tener letras o números.'),
  // Migración 108: el número lo trae el papel de la orden, como el de la
  // cotización. Se acepta «2922» o «2922-2026»; la base normaliza y comprueba
  // que no se repita.
  numero: z
    .string()
    .trim()
    .regex(/^\d{1,6}(-\d{4})?$/, 'El número de la OT es el que trae su papel: 2922 o 2922-2026'),
  tipo_unidad: z.enum(['SEMIRREMOLQUE', 'CARROCERIA_MONTADA'], {
    message: 'Elige si es un semirremolque o una carrocería montada.',
  }),
  marca: z.string().trim().max(80).optional(),
  modelo: z.string().trim().max(80).optional(),
  // Sin fecha se carga igual y la OT queda en los pendientes de la lista de OT
  // (plan 8, migración 20261126330000).
  fecha_entrega: z.union([z.literal(''), z.string().regex(ES_FECHA, 'La fecha de entrega al cliente no es válida')]).optional(),
  ruta_pdf: z.string().min(1),
  nombre_pdf: z.string().trim().min(1).max(200),
  tamano_pdf: z.coerce.number({ error: 'Falta el tamaño del PDF de la OT: vuelve a elegirlo.' }).int().min(1, 'El PDF de la OT está vacío: elige otro.'),
  // La unidad que elige Administración en la cotización de varias (entrega 3,
  // migración 20261127010000). Sin ella, la base toma la primera libre.
  unidad: z.union([z.literal(''), z.coerce.number().int().min(1, 'Elige de qué unidad es la OT.').max(50, 'Elige de qué unidad es la OT.')]).optional(),
  // La primera libre, la que la base elige sola: con ella se puede reintentar sin `p_unidad`.
  primera_libre: z.union([z.literal(''), z.coerce.number().int().min(1).max(50)]).optional(),
})

/**
 * Administración da el código interno de la unidad y sube la OT de una
 * cotización que Gerencia ya aprobó (migración 20261027200000). La base crea la
 * unidad o reusa la del código y crea la OT aprobada con su PDF: todo o nada.
 */
export async function cargarCodigoYOt(
  _previo: unknown,
  datos: FormData,
): Promise<ResultadoAccion<{ codigo: string }>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.crear')) {
    return { ok: false, error: 'No tienes permiso para dar el código interno ni subir la OT de la cotización.' }
  }

  const analisis = esquemaCodigoYOt.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el código interno y los datos de la OT.' }
  }
  const v = analisis.data

  if (!v.ruta_pdf.startsWith(`ot/${v.orden_id}/`)) {
    return { ok: false, error: 'El PDF de la OT no llegó en su sitio: vuelve a elegirlo.' }
  }

  const supabase = await createClient()

  // Un código que otra unidad tomó mientras la ventana estaba abierta (pedido 9;
  // auditorías del 2026-12-11). La ventana dice cuándo se calculó la sugerencia
  // con la que se abrió; si una unidad nacida después tiene este código
  // (comparado sin separadores, como lo compara la carga) o su correlativo del
  // año, no se carga: con el mismo cliente, la base sumaba la OT a la unidad de
  // otro vehículo. Un código viejo del cliente se le suma como siempre.
  const sugeridoDesde = datos.get('sugerido_desde')
  const codigoEscrito = v.codigo_interno.trim().toUpperCase()
  if (typeof sugeridoDesde === 'string' && sugeridoDesde && !Number.isNaN(Date.parse(sugeridoDesde))) {
    const NO_SE_COMPROBO = 'No se pudo comprobar que el código sigue libre: vuelve a guardar.'
    const { data: tomado, error: errorTomado } = await supabase.rpc('codigo_interno_tomado', {
      p_codigo: codigoEscrito,
      p_cotizacion: v.cotizacion_id,
      p_desde: sugeridoDesde,
    })
    if (errorTomado) return { ok: false, error: NO_SE_COMPROBO }
    const fila = tomado?.[0]
    if (fila?.tomado_por) {
      // La misma carga otra vez (la respuesta se perdió): su OT ya está, y la
      // base contesta como siempre. Solo se rechaza si esta OT no entró.
      const { data: yaEntro, error: errorYaEntro } = await supabase
        .from('ordenes_trabajo')
        .select('id')
        .eq('id', v.orden_id)
        .eq('cotizacion_pdf_id', v.cotizacion_id)
        .maybeSingle()
      if (errorYaEntro) return { ok: false, error: NO_SE_COMPROBO }
      if (!yaEntro) {
        if (fila.de_esta_cotizacion && !fila.le_quedan_unidades) {
          return {
            ok: false,
            error: `Esta cotización ya tiene su OT con el código ${fila.tomado_por}: la cargaron mientras la ventana estaba abierta. Cierra la ventana.`,
          }
        }
        if (fila.de_esta_cotizacion) {
          // Le quedan unidades: la tarjeta sigue montada, así que se pone al día
          // con la ventana abierta y el selector deja de ofrecer la ya cargada.
          revalidatePath('/cotizaciones/pdf')
          return {
            ok: false,
            error: `El código ${fila.tomado_por} ya es de otra unidad de esta cotización: la cargaron mientras la ventana estaba abierta. El correlativo que sigue es /${fila.siguiente}.`,
          }
        }
        const otroCodigo = fila.tomado_por.toUpperCase() === codigoEscrito ? '' : ` (lo tiene ${fila.tomado_por})`
        return {
          ok: false,
          error: `El código ${codigoEscrito} ya no está libre${otroCodigo}: otra unidad lo tomó mientras la ventana estaba abierta. El correlativo que sigue es /${fila.siguiente}. Si es el mismo vehículo, recarga la página y vuelve a abrir la ventana.`,
        }
      }
    }
  }

  // Lo que ya tiene el código, o el de la OT que se anuló, se confirma antes de
  // cargarla: dado, ya no se cambia. Desde aquí va como ya está escrito.
  const unidad = typeof v.unidad === 'number' ? v.unidad : undefined
  const revisado = await revisarElCodigo(supabase, { cotizacion: v.cotizacion_id, unidad, codigo: codigoEscrito, orden: v.orden_id, datos })
  if (!revisado.ok) return revisado
  const codigo = revisado.codigo

  const argumentos = {
    p_cotizacion: v.cotizacion_id,
    p_orden: v.orden_id,
    p_codigo_interno: codigo,
    p_numero_ot: v.numero,
    p_tipo_unidad: v.tipo_unidad,
    // Vacía va como null: la base la acepta y la OT queda en los pendientes.
    p_fecha_entrega: v.fecha_entrega || null,
    p_ruta_pdf: v.ruta_pdf,
    p_nombre_pdf: v.nombre_pdf,
    p_tamano_pdf: v.tamano_pdf,
    p_marca: v.marca ?? '',
    p_modelo: v.modelo ?? '',
  }
  let { data, error } = await supabase.rpc('cargar_codigo_y_ot_de_cotizacion', { ...argumentos, p_unidad: unidad })
  // Una base sin la migración 20261127010000 no conoce `p_unidad` (PGRST202). Si
  // la elegida es la primera libre, es la que esa base toma sola: se reintenta sin
  // ella. Si es otra, no se carga en una unidad que no es (skill `esquema`).
  if (error?.code === 'PGRST202' && unidad !== undefined) {
    if (unidad !== v.primera_libre) {
      return { ok: false, error: `Elegir la unidad llega con la actualización del sistema que está en camino: por ahora la OT entra en la unidad ${v.primera_libre ?? 1}. Elige esa, o vuelve a intentar en unos minutos.` }
    }
    ;({ data, error } = await supabase.rpc('cargar_codigo_y_ot_de_cotizacion', argumentos))
  }

  if (error) {
    // La misma carga otra vez: la primera respuesta se perdió y la pantalla
    // preguntó de nuevo (`anotarSinDejarloSuelto`), y la base dice que la
    // cotización ya tiene su OT. Si esa OT es la de este envío —su id es un uuid
    // de este envío, y la base la crea con su código y su PDF, todo o nada— y
    // la creó quien la carga, quedó.
    const yaEsSuya =
      error.code === '23505' &&
      (
        await supabase
          .from('ordenes_trabajo')
          .select('id')
          .eq('id', v.orden_id)
          .eq('cotizacion_pdf_id', v.cotizacion_id)
          .eq('creado_por', perfil.id)
          .maybeSingle()
      ).data
    if (!yaEsSuya) {
      const delMotor = /violates|duplicate key|permission denied/i.test(error.message)
      return { ok: false, error: delMotor ? mensajeDeError(error) : error.message }
    }
  } else if (!data) return { ok: false, error: NO_TOCO_NADA }

  // Con varias unidades, decir cuántas faltan: «ya la puede facturar» no es
  // cierto de una cotización a medio cargar (migración 20261126760000).
  // Si no se pudo leer, no se dice ni lo uno ni lo otro.
  const { data: cuenta, error: errorCuenta } = await supabase
    .from('v_cotizaciones_pdf')
    .select('ordenes_faltantes')
    .eq('id', v.cotizacion_id)
    .maybeSingle()
  const faltan = errorCuenta || !cuenta ? null : (cuenta.ordenes_faltantes ?? 0)

  revalidatePath('/cotizaciones/pdf')
  revalidatePath('/codigos-internos')
  revalidatePath('/contabilidad/facturacion')
  revalidatePath('/diseno/codigo')
  return {
    ok: true,
    mensaje: faltan === null
      ? `Listo: el código ${codigo} con su OT. Diseño ya la tiene.`
      : faltan > 0
        ? `Listo: el código ${codigo} con su OT. Diseño ya la tiene. ${faltan === 1 ? 'Falta 1 OT' : `Faltan ${faltan} OT`} de esta cotización.`
        : `Listo: el código ${codigo} con su OT. Diseño ya la tiene y Contabilidad ya la puede facturar.`,
    datos: { codigo },
  }
}

const esquemaEnganchar = z.object({
  cotizacion_id: z.guid({ message: 'No se pudo identificar la cotización: recarga la página.' }),
  orden_id: z.guid({ message: 'Elige la OT ya registrada que es de esta cotización.' }),
  version: z
    .string()
    .min(1, 'Recarga la página: falta la versión de la OT.')
    .refine((t) => !Number.isNaN(Date.parse(t)), 'Recarga la página: la versión de la OT no se entiende.'),
  // La unidad que elige Administración en la cotización de varias; sin ella, la primera libre.
  unidad: z.union([z.literal(''), z.coerce.number().int().min(1, 'Elige qué unidad es la OT.').max(50, 'Elige qué unidad es la OT.')]).optional(),
  motivo: z
    .string()
    .trim()
    .min(5, 'Explica por qué esta OT es la de esa cotización (5 a 500 caracteres).')
    .max(500, 'Explica por qué esta OT es la de esa cotización (5 a 500 caracteres).'),
})

/**
 * Administración engancha una OT que se registró antes que su cotización (sin
 * cotización, del mismo cliente) como una de las unidades de la cotización
 * aprobada, sin cargar otra OT (migración 20261127210000). La base comprueba
 * todo, lo deja en la Trazabilidad de la OT y avisa a Ventas.
 */
export async function engancharOtACotizacion(
  _previo: unknown,
  datos: FormData,
): Promise<ResultadoAccion<{ numero: string | null }>> {
  const perfil = await exigirSesion()
  // El mismo permiso que exige la función: el de quien carga las OT de las cotizaciones.
  if (!puede(perfil, 'ordenes.crear')) {
    return { ok: false, error: 'La OT ya registrada la engancha a su cotización Administración, que carga las OT.' }
  }

  const analisis = esquemaEnganchar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la OT, la unidad y el motivo.' }
  }
  const v = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('enganchar_ot_a_su_cotizacion', {
    p_orden: v.orden_id,
    p_cotizacion: v.cotizacion_id,
    p_unidad: typeof v.unidad === 'number' ? v.unidad : null,
    p_version: v.version,
    p_motivo: v.motivo,
  })
  // El mismo envío otra vez (la primera respuesta se perdió): la base dice que
  // ya quedó enganchada por esta persona. Quedó; el motivo es el de la primera vez.
  // Si al reenviar cambió la unidad o el motivo, no es el mismo envío: vuelve como
  // rechazo, y la ventana lo dice sin rojo (`yaEntroLaPrimeraVez`), con «Cerrar».
  const yaQuedo =
    error?.code === '23505' && error.message.includes('la primera vez que la enviaste') && !error.message.includes('no se guardó')
  if (error && !yaQuedo) return { ok: false, error: mensajeDeError(error) }
  if (!error && data !== v.orden_id) return { ok: false, error: NO_TOCO_NADA }

  const [{ data: ot }, { data: cuenta, error: errorCuenta }] = await Promise.all([
    supabase.from('ordenes_trabajo').select('numero').eq('id', v.orden_id).maybeSingle(),
    supabase.from('v_cotizaciones_pdf').select('ordenes_faltantes, ordenes').eq('id', v.cotizacion_id).maybeSingle(),
  ])
  const faltan = errorCuenta || !cuenta ? null : (cuenta.ordenes_faltantes ?? 0)
  const cual = ot?.numero ? `La OT ${ot.numero}` : 'La OT'
  // Sin código interno no se factura: «Contabilidad ya la puede facturar» mentía
  // con el vehículo sin código (P1 de funcionamiento).
  const ordenes = Array.isArray(cuenta?.ordenes) ? (cuenta.ordenes as { id: string | null; codigo_interno: string | null }[]) : null
  const estaSinCodigo = ordenes?.some((o) => o.id === v.orden_id && !o.codigo_interno?.trim()) ?? false
  const otrasSinCodigo = ordenes?.some((o) => o.id !== v.orden_id && !o.codigo_interno?.trim()) ?? true
  const sinCodigo = estaSinCodigo
    ? ` Su vehículo no tiene código interno: dáselo con «Darle el código a la OT ${ot?.numero ?? ''}» para que Contabilidad la facture.`.replace('OT »', 'OT»')
    : ''

  revalidatePath('/cotizaciones/pdf')
  revalidatePath('/ordenes')
  revalidatePath(`/ordenes/${v.orden_id}`)
  revalidatePath('/contabilidad/facturacion')
  return {
    ok: true,
    mensaje: yaQuedo
      ? `${cual} ya había quedado enganchada a esta cotización la primera vez que la enviaste.`
      : faltan === null
        ? `${cual} quedó enganchada a su cotización.${sinCodigo}`
        : faltan > 0
          ? `${cual} quedó enganchada a su cotización. ${faltan === 1 ? 'Falta 1 OT' : `Faltan ${faltan} OT`}.${sinCodigo}`
          : estaSinCodigo || otrasSinCodigo
            ? `${cual} quedó enganchada a su cotización, que ya tiene todas sus OT.${sinCodigo}`
            : `${cual} quedó enganchada a su cotización, que ya tiene todas sus OT: Contabilidad ya la puede facturar.`,
    datos: { numero: ot?.numero ?? null },
  }
}

/**
 * Anota si el total trae IGV para la versión que acaba de entrar. La cotización
 * ya quedó registrada: si esto falla no se deshace, se avisa para confirmarlo
 * después desde el expediente de la OT.
 */
async function anotarIgv(
  supabase: Awaited<ReturnType<typeof createClient>>,
  cotizacion: string,
  incluye: 'si' | 'no',
): Promise<string> {
  const { error } = await supabase.rpc('confirmar_igv_cotizacion', { p_cotizacion: cotizacion, p_incluye_igv: incluye === 'si' })
  return error ? ' No se pudo anotar si incluye IGV: confírmalo luego en el expediente de la OT.' : ''
}

const esquemaArchivar = z.object({
  id: z.guid(),
  motivo: z.string().trim().min(10, 'Cuenta por qué se archiva, en al menos 10 caracteres.').max(500, 'El motivo no pasa de 500 caracteres.'),
})

/**
 * Archivar la cotización que el cliente no compró (observaciones de
 * Administración, entrega 1; migración 20261210600000): sale de lo pendiente y
 * se conserva tal cual, con quién, cuándo y por qué. No se borra ni se anula.
 * La archiva quien la registró o Administración (D3): los mismos permisos que
 * acepta `fn_cotizacion_pdf_archivo` (quien la registró, con
 * `cotizaciones.crear`; la base mira además que sea suya).
 */
export async function archivarCotizacion(_previo: unknown, datos: FormData): Promise<ResultadoAccion<{ yaEstaba: boolean }>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'cotizaciones.crear') && !puede(perfil, 'ordenes.crear')) {
    return { ok: false, error: 'La cotización la archiva quien la registró o Administración.' }
  }
  const analisis = esquemaArchivar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'No se pudo identificar la cotización.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('archivar_cotizacion', { p_cotizacion: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) {
    const texto = mensajeDeError(error)
    // El reenvío con otro motivo, cuando la respuesta del primero se perdió: ya
    // quedó archivada con el primero. La pantalla lo dice y va a su tarjeta.
    if (!texto.includes('la primera vez que lo enviaste')) return { ok: false, error: texto }
    revalidatePath('/cotizaciones/pdf')
    return { ok: true, datos: { yaEstaba: true } }
  }
  revalidatePath('/cotizaciones/pdf')
  return { ok: true, mensaje: 'Cotización archivada: sale de lo pendiente y se conserva tal cual.', datos: { yaEstaba: false } }
}

const esquemaDesarchivar = z.object({ id: z.guid() })

/**
 * Devuelve la cotización archivada a la lista, donde estaba (migración
 * 20261210600000). La desarchiva Gerencia o Administración (D3), lo mismo que
 * acepta `fn_cotizacion_pdf_archivo`.
 */
export async function desarchivarCotizacion(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'cotizaciones.revisar') && !puede(perfil, 'ordenes.crear')) {
    return { ok: false, error: 'La cotización la desarchiva Gerencia o Administración.' }
  }
  const analisis = esquemaDesarchivar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'No se pudo identificar la cotización.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('desarchivar_cotizacion', { p_cotizacion: analisis.data.id })
  if (error) return { ok: false, error: mensajeDeError(error) }
  revalidatePath('/cotizaciones/pdf')
  return { ok: true, mensaje: 'Cotización devuelta a la lista.' }
}
