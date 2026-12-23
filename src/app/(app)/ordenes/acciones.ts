'use server'

import { randomUUID } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { createClient } from '@/lib/supabase/server'
import { exigirSesion, puede } from '@/lib/sesion'
import { mensajeDeError, type ResultadoAccion, NO_TOCO_NADA } from '@/lib/acciones'
import { esDeOtroDespliegue } from '@/lib/compilacion'
import { pdfDeOtEmitida } from '@/lib/documentos/generar-ot-emitida'
import { TIPO_TRABAJO, definir } from '@/lib/dominio/estados'
import { fichaPorSeccion } from '@/lib/dominio/ficha-de-la-ot'
import { fecha } from '@/lib/format'

import { accesorio, enJson, lineaDeFicha, motivoDelPdf } from './ficha-esquemas'

const esquemaNuevaOrden = z.object({
  // El número lo trae el papel, como el de la OT de una cotización (migración
  // 20261021110000): 2922 o 2922-2026. La base lo normaliza y lo valida.
  numero: z.string().trim().min(1, 'Escribe el número de la OT, el que trae su papel.').max(11, 'El número de la OT es como 2922 o 2922-2026.'),
  cliente_id: z.guid('Selecciona un cliente'),
  unidad_id: z.guid().optional().or(z.literal('')),
  sede_id: z.guid('Selecciona la sede o taller'),
  tipo_carroceria_id: z.guid().optional().or(z.literal('')),
  tipo_trabajo: z.enum(['FABRICACION', 'REPARACION', 'REPOTENCIACION', 'MANTENIMIENTO', 'GARANTIA']),
  prioridad: z.enum(['BAJA', 'NORMAL', 'ALTA', 'URGENTE']),
  descripcion: z.string().trim().min(5, 'Describe el trabajo a realizar'),
  especificaciones_tecnicas: z.string().trim().optional(),
  fecha_inicio_programada: z.string().optional(),
  fecha_fin_programada: z.string().optional(),
  fecha_entrega_comprometida: z.string().optional(),
  responsable_id: z.guid().optional().or(z.literal('')),
  observaciones: z.string().trim().optional(),
  // La orden va siempre con su PDF: el navegador lo sube a la carpeta de la
  // orden y la base registra las dos cosas juntas (migración 20261017402000).
  orden_id: z.guid('Vuelve a abrir el formulario de la orden.'),
  ruta_pdf: z.string().min(1, 'Elige el PDF de la orden de trabajo.'),
  nombre_pdf: z.string().trim().min(1).max(200),
  tamano_pdf: z.coerce.number().int().positive('El PDF de la orden llegó vacío.'),
  // La OT de garantía que nace desde su reclamo (A.2): al registrarse se le enlaza.
  reclamo_id: z.guid().optional().or(z.literal('')),
})

function opcional(valor: FormDataEntryValue | null) {
  const t = typeof valor === 'string' ? valor.trim() : ''
  return t === '' ? null : t
}

/** La OT que nace desde un reclamo de garantía, y si no se le pudo enlazar, por qué. */
type ReclamoEnlazado = { id: string; numero: string; noSeEnlazo: string | null }

export async function crearOrden(
  _previo: unknown,
  datos: FormData,
): Promise<ResultadoAccion<{ id: string; reclamo?: ReclamoEnlazado }>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.crear')) return { ok: false, error: 'No tienes permiso para crear órdenes.' }

  const analisis = esquemaNuevaOrden.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos del formulario.' }
  }
  if (analisis.data.tipo_trabajo === 'GARANTIA' && !analisis.data.unidad_id) {
    return { ok: false, error: 'La OT de garantía va con la unidad que vuelve: elige su unidad.' }
  }

  const v = analisis.data
  if (!v.ruta_pdf.startsWith(`ot/${v.orden_id}/`)) {
    return { ok: false, error: 'El PDF de la orden no llegó en su sitio: vuelve a elegirlo.' }
  }
  const supabase = await createClient()

  const noNace = await porQueNoNaceDelReclamo(v, async () =>
    Boolean(
      (
        await supabase
          .from('ot_adjuntos')
          .select('orden_id')
          .eq('ruta_storage', v.ruta_pdf)
          .eq('orden_id', v.orden_id)
          .eq('subido_por', perfil.id)
          .eq('tipo', 'ORDEN')
          .maybeSingle()
      ).data,
    ),
  )
  if (noNace) return { ok: false, error: noNace }

  const { data, error } = await supabase.rpc('registrar_orden_sin_cotizacion', {
    p_orden: v.orden_id,
    p_numero: v.numero,
    p_cliente: v.cliente_id,
    p_unidad: opcional(v.unidad_id ?? null),
    p_sede: v.sede_id,
    p_tipo_carroceria: opcional(v.tipo_carroceria_id ?? null),
    p_tipo_trabajo: v.tipo_trabajo,
    p_prioridad: v.prioridad,
    p_descripcion: v.descripcion,
    p_especificaciones: opcional(v.especificaciones_tecnicas ?? null),
    p_inicio: opcional(v.fecha_inicio_programada ?? null),
    p_fin: opcional(v.fecha_fin_programada ?? null),
    p_entrega: opcional(v.fecha_entrega_comprometida ?? null),
    p_responsable: opcional(v.responsable_id ?? null),
    p_observaciones: opcional(v.observaciones ?? null),
    p_ruta_pdf: v.ruta_pdf,
    p_nombre_pdf: v.nombre_pdf,
    p_tamano_pdf: v.tamano_pdf,
  })

  if (error) {
    // La misma orden otra vez: la primera respuesta se perdió y la pantalla
    // preguntó de nuevo (`anotarSinDejarloSuelto`); la base dice «ya quedó
    // registrada» (o, si las dos se cruzaron, «duplicado»). Si su PDF, con esta
    // ruta —un uuid de este envío—, está anotado en esta orden por quien la
    // registra, fue este mismo envío: quedó, y se abre la orden.
    if (error.code === '23514' || error.code === '23505') {
      const { data: ya } = await supabase
        .from('ot_adjuntos')
        .select('orden_id')
        .eq('ruta_storage', v.ruta_pdf)
        .eq('orden_id', v.orden_id)
        .eq('subido_por', perfil.id)
        .eq('tipo', 'ORDEN')
        .maybeSingle()
      if (ya) {
        revalidatePath('/ordenes')
        // Si la primera respuesta se perdió antes de enlazarla, se enlaza ahora: es idempotente.
        return { ok: true, datos: { id: v.orden_id, ...(await enlazarAlReclamo(v.reclamo_id, v.orden_id)) } }
      }
    }
    return { ok: false, error: mensajeDeError(error) }
  }
  if (data !== v.orden_id) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/ordenes')
  // Sin `redirect`: la promesa de una acción que redirige llega rechazada al
  // formulario, y el formulario quita el PDF cuando la orden no se registró.
  return { ok: true, datos: { id: data, ...(await enlazarAlReclamo(v.reclamo_id, data)) } }
}

/**
 * La OT que nace de un reclamo de garantía va con su cliente y su unidad, y es
 * de garantía: si no, la base no la enlaza, y una OT numerada ya no se borra.
 * Se mira antes de registrarla, no después. Devuelve por qué no nace, o `null`.
 */
async function porQueNoNaceDelReclamo(
  v: { reclamo_id?: string; orden_id: string; tipo_trabajo: string; cliente_id: string; unidad_id?: string },
  yaQuedoEstaOrden: () => Promise<boolean>,
): Promise<string | null> {
  if (!v.reclamo_id) return null
  const supabase = await createClient()
  const [{ data: rec, error: errorRec }, { data: aqui, error: errorAqui }] = await Promise.all([
    supabase.from('garantia_reclamos').select('numero, cliente_id, unidad_id, orden_id').eq('id', v.reclamo_id).maybeSingle(),
    supabase.rpc('garantias_reclamos_visibles', { p_id: v.reclamo_id }).select('puede_enlazar, situacion').maybeSingle(),
  ])
  if (errorRec || errorAqui) return mensajeDeError((errorRec ?? errorAqui)!)
  if (!rec || !aqui) return 'Ese reclamo de garantía ya no está a la vista: ábrelo otra vez desde Garantías.'
  // Si el reclamo se cerró o se anuló mientras se llenaba, la OT no nace: nacía
  // numerada y sin enlazar. El mismo envío repetido (ya enlazada a esta OT) sí
  // sigue. Salvo que esta misma OT ya haya quedado registrada por este envío
  // (se perdió la respuesta): entonces sigue por el camino de «ya quedó», que
  // no dice «no se registró» de lo que sí se registró.
  if (!aqui.puede_enlazar && rec.orden_id !== v.orden_id && !(await yaQuedoEstaOrden())) {
    return `El reclamo ${rec.numero} ya no espera su OT (se cerró, se anuló o ya tiene otra). La orden no se registró: vuelve al reclamo.`
  }
  if (v.tipo_trabajo !== 'GARANTIA' || rec.cliente_id !== v.cliente_id || rec.unidad_id !== (v.unidad_id || null)) {
    return `La OT del reclamo ${rec.numero} es de garantía y va con su mismo cliente y su misma unidad. No se registró: vuelve a abrirla desde el reclamo.`
  }
  return null
}

/**
 * La OT de garantía que nace desde su reclamo queda enlazada a él, con la misma
 * función (y el mismo permiso, `garantias.atender`) que el botón del reclamo.
 * La orden ya quedó: si el enlace no entra, no se deshace, y se dice por qué
 * para enlazarla desde el reclamo.
 */
async function enlazarAlReclamo(reclamo: string | undefined, orden: string): Promise<{ reclamo?: ReclamoEnlazado }> {
  if (!reclamo) return {}
  const supabase = await createClient()
  const { data: fila } = await supabase.from('garantia_reclamos').select('numero').eq('id', reclamo).maybeSingle()
  const numero = fila?.numero ?? 'de garantía'
  const { data, error } = await supabase.rpc('garantias_enlazar_ot', { p_reclamo: reclamo, p_orden: orden }).maybeSingle()
  revalidatePath('/garantias', 'layout')
  if (error) return { reclamo: { id: reclamo, numero, noSeEnlazo: mensajeDeError(error) } }
  if (data?.reclamo !== reclamo) return { reclamo: { id: reclamo, numero, noSeEnlazo: 'la base no contestó el enlace.' } }
  return { reclamo: { id: reclamo, numero, noSeEnlazo: null } }
}

const ES_NUMERO_OT = /^\d{4,9}-\d{4}$/

// La misma orden, sin el papel: no trae número escrito ni PDF elegido, y sí la
// ficha y los accesorios. El número es el que la pantalla mostró de la serie.
const esquemaOrdenEnElSistema = esquemaNuevaOrden.omit({ numero: true, ruta_pdf: true, nombre_pdf: true, tamano_pdf: true }).extend({
  // Vacío si la pantalla no pudo leerlo: se toma el que sigue al emitir.
  numero: z.union([z.literal(''), z.string().trim().regex(ES_NUMERO_OT, 'Vuelve a cargar la pantalla: el número de la OT no llegó bien.')]),
  plantilla_id: z.union([z.literal(''), z.guid()]).optional(),
  ficha: enJson(
    z.array(lineaDeFicha).min(1, 'La ficha técnica está vacía: elige una plantilla o escribe al menos una línea de lo que se va a hacer.').max(400, 'La ficha técnica pasa de 400 líneas: júntalas por sección.'),
    'La ficha técnica no llegó bien: vuelve a intentar.',
  ),
  accesorios: enJson(z.array(accesorio).max(200, 'Los accesorios pasan de 200: revisa la lista.'), 'Los accesorios no llegaron bien: vuelve a intentar.'),
})

/**
 * `mostrado` es el número que la pantalla enseñaba al enviar, y va solo con la
 * OT recién registrada: la pantalla no lo saca de lo que muestra al volver la
 * respuesta, que tras registrarla ya es el número siguiente y hacía decir «el
 * que se mostraba ya no estaba libre» de una OT que salió con el suyo.
 */
type OrdenEnElSistema = { id: string; numero: string; mostrado?: string; yaEstaba?: boolean; reclamo?: ReclamoEnlazado }

/**
 * Administración crea en el sistema la OT sin cotización: garantía, reparación
 * o trabajo directo (plan de las OT en el sistema, entrega 1, parte 3;
 * migración 20261219100000). Como la de una cotización (`crearOtEnElSistema`):
 * el número lo da la serie, y el PDF lo arma el sistema —sin precios— y viaja
 * a la carpeta de la OT antes de registrarla, porque la base registra la OT y
 * su PDF juntos o nada. Si mientras tanto se emitió otra OT, se arma de nuevo
 * con el número siguiente. Nace en borrador: Gerencia la aprueba.
 */
export async function crearOrdenEnElSistema(_previo: unknown, datos: FormData): Promise<ResultadoAccion<OrdenEnElSistema>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.crear')) return { ok: false, error: 'No tienes permiso para crear órdenes.' }

  const analisis = esquemaOrdenEnElSistema.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos del formulario.' }
  }
  const v = analisis.data
  if (v.tipo_trabajo === 'GARANTIA' && !v.unidad_id) {
    return { ok: false, error: 'La OT de garantía va con la unidad que vuelve: elige su unidad.' }
  }
  const supabase = await createClient()

  // La misma OT otra vez (la respuesta se perdió y se volvió a pulsar): si es la
  // de este envío y la registró quien la registra, ya quedó.
  const yaEsta = async () => {
    const { data, error } = await supabase
      .from('ordenes_trabajo')
      .select('id, numero')
      .eq('id', v.orden_id)
      .is('cotizacion_pdf_id', null)
      .eq('creado_por', perfil.id)
      .maybeSingle()
    if (error) throw error
    return data
  }
  const yaQuedo = async (o: { id: string; numero: string }): Promise<ResultadoAccion<OrdenEnElSistema>> => {
    revalidatePath('/ordenes')
    return {
      ok: true,
      mensaje: `La OT ${o.numero} ya había quedado registrada la primera vez que la enviaste: si cambiaste algo después, no se guardó.`,
      // Si la primera respuesta se perdió antes de enlazarla, se enlaza ahora: es idempotente.
      datos: { id: o.id, numero: o.numero, yaEstaba: true, ...(await enlazarAlReclamo(v.reclamo_id, o.id)) },
    }
  }
  let antes: { id: string; numero: string } | null
  try {
    antes = await yaEsta()
  } catch {
    return { ok: false, error: 'No se pudo comprobar si la OT ya estaba registrada: revisa la conexión y vuelve a intentar.' }
  }
  if (antes) return yaQuedo(antes)

  // Si el reclamo todavía espera su OT, y lo que el PDF dice (el cliente, la
  // unidad y la carrocería, con sus nombres): no dependen uno de otro, van juntos.
  const [noNace, cliente, unidad, tipo] = await Promise.all([
    porQueNoNaceDelReclamo(v, async () => false),
    supabase.from('clientes').select('razon_social, numero_documento').eq('id', v.cliente_id).maybeSingle(),
    v.unidad_id
      ? supabase.from('unidades').select('placa, marca, modelo, codigo_interno').eq('id', v.unidad_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    v.tipo_carroceria_id
      ? supabase.from('tipos_carroceria').select('nombre').eq('id', v.tipo_carroceria_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  if (noNace) return { ok: false, error: noNace }
  // Sin ellos el PDF saldría para siempre sin su cliente o sin su unidad.
  if (cliente.error || unidad.error || tipo.error) {
    return { ok: false, error: 'No se pudieron leer el cliente y la unidad de la OT: revisa la conexión y vuelve a intentar.' }
  }
  if (!cliente.data) return { ok: false, error: 'Ese cliente ya no está a la vista: elige otro.' }
  if (v.unidad_id && !unidad.data) return { ok: false, error: 'Esa unidad ya no está a la vista: elige otra.' }

  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const marcaModelo = [unidad.data?.marca, unidad.data?.modelo].filter((t) => t && t.trim()).join(' ') || null

  let numero = v.numero
  if (!numero) {
    const { data: siguiente, error: errorNumero } = await supabase.rpc('numero_de_la_proxima_ot')
    if (errorNumero || !siguiente) return { ok: false, error: 'No se pudo leer el número que sigue en la serie de las OT: vuelve a intentar.' }
    numero = siguiente
  }
  for (let intento = 0; intento < 3; intento++) {
    let pdf: Buffer
    try {
      pdf = await pdfDeOtEmitida({
        numero,
        emitida: fecha(hoy),
        emitidaPor: `${`${perfil.nombres} ${perfil.apellidos}`.trim().toLocaleUpperCase('es-PE')} · ${perfil.puesto.toLocaleUpperCase('es-PE')}`,
        cliente: { razonSocial: cliente.data.razon_social, documento: cliente.data.numero_documento },
        cotizacion: null,
        unidadDeLaCotizacion: null,
        carroceria: tipo.data?.nombre ?? '—',
        tipoUnidad: null,
        codigoInterno: unidad.data?.codigo_interno ?? null,
        marcaModelo: marcaModelo ? marcaModelo.toLocaleUpperCase('es-PE') : null,
        fechaEntrega: v.fecha_entrega_comprometida ? fecha(v.fecha_entrega_comprometida) : null,
        trabajo: {
          tipo: definir(TIPO_TRABAJO, v.tipo_trabajo).etiqueta,
          placa: unidad.data?.placa ?? null,
          descripcion: v.descripcion,
          especificaciones: v.especificaciones_tecnicas || null,
        },
        ficha: fichaPorSeccion(v.ficha),
        accesorios: v.accesorios.map((a) => ({
          cantidad: a.cantidad || '1',
          unidad: a.unidad || 'unid',
          descripcion: a.descripcion.toLocaleUpperCase('es-PE'),
          incluye: a.incluye,
        })),
      })
    } catch {
      return { ok: false, error: 'No se pudo armar el PDF de la OT. Vuelve a intentar; si sigue, cambia a «Subir el PDF de su papel».' }
    }

    const ruta = `ot/${v.orden_id}/${randomUUID()}.pdf`
    const subida = await supabase.storage.from('adjuntos-ot').upload(ruta, pdf, { contentType: 'application/pdf', upsert: false })
    if (subida.error) {
      // Un 5xx o un corte pueden llegar con el archivo guardado: se quita (nadie lo nombra).
      await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
      return { ok: false, error: `No se pudo guardar el PDF de la OT. ${motivoDelPdf(subida.error)}` }
    }

    const { error } = await supabase.rpc('crear_ot_sin_cotizacion_en_el_sistema', {
      p_orden: v.orden_id,
      p_numero: numero,
      p_cliente: v.cliente_id,
      p_unidad: opcional(v.unidad_id ?? null),
      p_sede: v.sede_id,
      p_tipo_carroceria: opcional(v.tipo_carroceria_id ?? null),
      p_tipo_trabajo: v.tipo_trabajo,
      p_prioridad: v.prioridad,
      p_descripcion: v.descripcion,
      p_especificaciones: opcional(v.especificaciones_tecnicas ?? null),
      p_inicio: opcional(v.fecha_inicio_programada ?? null),
      p_fin: opcional(v.fecha_fin_programada ?? null),
      p_entrega: opcional(v.fecha_entrega_comprometida ?? null),
      p_responsable: opcional(v.responsable_id ?? null),
      p_observaciones: opcional(v.observaciones ?? null),
      p_ruta_pdf: ruta,
      p_nombre_pdf: `MW-OT-${numero}.pdf`,
      p_tamano_pdf: pdf.byteLength,
      p_plantilla: v.plantilla_id || null,
      p_ficha: v.ficha,
      p_accesorios: v.accesorios,
    })

    const registrada = async (n: string): Promise<ResultadoAccion<OrdenEnElSistema>> => {
      revalidatePath('/ordenes')
      return {
        ok: true,
        mensaje: `Listo: la OT ${n} quedó registrada con su PDF. Gerencia la aprueba.`,
        datos: { id: v.orden_id, numero: n, ...(v.numero ? { mostrado: v.numero } : {}), ...(await enlazarAlReclamo(v.reclamo_id, v.orden_id)) },
      }
    }
    if (!error) return registrada(numero)

    // Sin respuesta de la base (un corte, un 502 de la pasarela), la OT pudo
    // entrar o seguir entrando: se pregunta, y si no aparece no se quita nada.
    // Quitar el PDF de una OT que confirma después la dejaba sin él.
    const enDuda = !error.code || error.code.startsWith('08') || error.code === 'PGRST001'
    if (enDuda) {
      const quedo = await yaEsta().catch(() => null)
      if (quedo) {
        // Si la registró otro toque del mismo envío, este PDF no lo nombra nadie y
        // se quita; si es el suyo, Storage no deja quitarlo (una fila lo nombra).
        await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
        return registrada(quedo.numero)
      }
      return {
        ok: false,
        error: 'No se sabe si la OT se registró: no llegó la respuesta de la base. Búscala en Órdenes de trabajo antes de volver a enviarla.',
      }
    }

    // La base no la registró: el PDF que viajó no lo nombra nadie y se quita (si
    // una fila lo nombrara, Storage no deja quitarlo).
    await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)

    // Se emitió otra OT mientras tanto: se arma de nuevo con el número que sigue.
    if (error.code === '40001') {
      const { data: siguiente, error: errorSiguiente } = await supabase.rpc('numero_de_la_proxima_ot')
      if (errorSiguiente || !siguiente) return { ok: false, error: 'Se emitió otra OT mientras llenabas esta: vuelve a intentar.' }
      numero = siguiente
      continue
    }
    // La misma OT, que sí quedó (la respuesta de la base se perdió y se volvió a pedir).
    if (error.code === '23505' || error.code === '23514') {
      const quedo = await yaEsta().catch(() => null)
      if (quedo) return yaQuedo(quedo)
    }
    // Los textos propios de la base pasan tal cual; el «no está» usa el código
    // de llave foránea, que `mensajeDeError` reescribe.
    const propio = error.code === '23503' && !/violates foreign key/i.test(error.message)
    return { ok: false, error: propio ? error.message : mensajeDeError(error) }
  }
  return { ok: false, error: 'Se emitieron otras OT mientras llenabas esta: vuelve a intentar en un momento.' }
}

const esquemaCambioEstado = z.object({
  orden_id: z.guid(),
  estado: z.enum([
    'BORRADOR', 'APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'PAUSADA',
    'CONTROL_CALIDAD', 'TERMINADA', 'ENTREGADA', 'FACTURADA', 'ANULADA',
  ]),
  motivo: z.string().trim().optional(),
})

export async function cambiarEstadoOrden(
  _previo: unknown,
  datos: FormData,
): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()

  const analisis = esquemaCambioEstado.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Solicitud inválida.' }
  const { orden_id, estado, motivo } = analisis.data

  // El mismo mapa que fn_ot_permiso_por_estado en la base; facturada la marca
  // la oficina (`ordenes.editar`, migración 110) y el taller que ya cambiaba
  // estados sigue pudiendo. Pausar lo hace también Administración, con
  // `ordenes.pausar` (migración 20261126337000); reanudar, abajo.
  const permisosNecesarios =
    estado === 'PAUSADA' ? ['ordenes.pausar', 'ordenes.cambiar_estado']
    : estado === 'APROBADA' ? ['ordenes.aprobar']
    : estado === 'ANULADA' ? ['ordenes.anular']
    : estado === 'ENTREGADA' ? ['ordenes.entregar']
    : estado === 'FACTURADA' ? ['ordenes.editar', 'ordenes.cambiar_estado']
    : ['ordenes.cambiar_estado']

  const supabase = await createClient()

  // La orden que abrió el taller y sigue por revisar la aprueba o la rechaza
  // quien tiene `ordenes.revisar_taller`: es el mismo atajo que tiene el
  // disparador fn_ot_permiso_por_estado (migración 098), y solo para esa.
  let permitido = puede(perfil, permisosNecesarios)
  // Pausar y reanudar miran antes cómo está la OT: una pestaña vieja (otro ya
  // la pausó o la reanudó) no pisa el motivo ni se lee como falta de permiso.
  // Con `ordenes.pausar`, reanudar vale solo desde PAUSADA: iniciar o reabrir
  // siguen con `ordenes.cambiar_estado`.
  // Si se leyó la OT y estaba en proceso, un pausar que no toca nada es que otro la cambió.
  let seLeyoEnProceso = false
  if ((estado === 'PAUSADA' && permitido) || (estado === 'EN_PROCESO' && !permitido && puede(perfil, 'ordenes.pausar'))) {
    const { data: actual, error: errorEstado } = await supabase
      .from('ordenes_trabajo')
      .select('estado, motivo_pausa')
      .eq('id', orden_id)
      .maybeSingle()
    if (errorEstado) return { ok: false, error: mensajeDeError(errorEstado) }
    seLeyoEnProceso = actual?.estado === 'EN_PROCESO'
    // Sin revalidar: la pantalla quitaría el botón y con él este aviso.
    if (actual?.estado === estado) {
      return {
        ok: false,
        error:
          estado === 'PAUSADA'
            ? `La orden ya está pausada${actual.motivo_pausa ? `: ${actual.motivo_pausa}` : ''}. Recarga la pantalla.`
            : 'La orden ya estaba en proceso. Recarga la pantalla.',
      }
    }
    if (estado === 'EN_PROCESO' && actual) {
      if (actual.estado !== 'PAUSADA') {
        return { ok: false, error: 'La orden ya no está pausada: recarga la pantalla para ver en qué estado está.' }
      }
      permitido = true
    }
  }
  if (!permitido && (estado === 'APROBADA' || estado === 'ANULADA') && puede(perfil, 'ordenes.revisar_taller')) {
    const { data: actual } = await supabase
      .from('ordenes_trabajo')
      .select('estado, abierta_en_taller')
      .eq('id', orden_id)
      .maybeSingle()
    permitido = Boolean(actual?.abierta_en_taller && actual.estado === 'BORRADOR')
  }

  if (!permitido) {
    return { ok: false, error: 'No tienes permiso para realizar este cambio de estado.' }
  }

  // Pausar y anular exigen motivo; la base también lo valida, pero avisar aquí
  // evita un viaje al servidor con un mensaje menos claro.
  if ((estado === 'PAUSADA' || estado === 'ANULADA') && (!motivo || motivo.length < 3)) {
    return { ok: false, error: 'Indica el motivo, con al menos 3 letras, para continuar.' }
  }

  const cambio = supabase
    .from('ordenes_trabajo')
    .update({
      estado,
      ...(estado === 'PAUSADA' ? { motivo_pausa: motivo } : {}),
      ...(estado === 'ANULADA' ? { motivo_anulacion: motivo } : {}),
    })
    .eq('id', orden_id)
  // Pausar solo la que sigue en proceso: si otra pestaña la pausó en el mismo
  // instante, no se pisa su motivo, que es el que ya le llegó al taller.
  const { data, error } = await (estado === 'PAUSADA' ? cambio.eq('estado', 'EN_PROCESO') : cambio)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data && estado === 'PAUSADA' && seLeyoEnProceso) {
    return { ok: false, error: 'La orden cambió mientras tanto: recarga la pantalla para ver cómo está.' }
  }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${orden_id}`)
  revalidatePath('/ordenes')
  revalidatePath('/avance')
  return { ok: true, mensaje: 'Estado actualizado.' }
}

/**
 * Administración da por terminada la garantía cuando el taller avisa
 * (decisión de DKS, migración 20261021120000), y desde la 20261120500000
 * también el mantenimiento, que va por su OT. La base exige el mismo permiso,
 * `ordenes.editar`, deja la OT como está y avisa a Requerimientos si el
 * vehículo está en la planta: con el visto de Tesorería, sale.
 */
export async function darPorTerminadaLaGarantia(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.editar')) {
    return { ok: false, error: 'No tienes permiso para dar por terminada la garantía ni el mantenimiento.' }
  }
  const analisis = z
    .object({
      orden_id: z.guid(),
      nota: z.string().trim().max(500, 'La nota va en 500 caracteres como máximo.').optional(),
      // Solo para el mensaje: qué trabajo es lo decide la base por la OT.
      tipo: z.enum(['GARANTIA', 'MANTENIMIENTO']).optional(),
    })
    .safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Datos incompletos.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('dar_por_terminada_la_garantia', {
    p_orden: analisis.data.orden_id,
    p_nota: analisis.data.nota || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${analisis.data.orden_id}`)
  revalidatePath('/vehiculos')
  return { ok: true, mensaje: analisis.data.tipo === 'MANTENIMIENTO' ? 'Mantenimiento terminado.' : 'Garantía terminada.' }
}

/** Lo que contesta dar o deshacer el término: en qué estado quedó la OT, o `null` si no se pudo leer. */
type EstadoQueQuedo = { estado: string | null }

/**
 * La base mueve el estado al cerrar la transacción, después de contestar, y una
 * regla o un fallo lo pueden detener: se mira cómo quedó antes de decir que
 * «quedó terminada» (hallazgo de la auditoría del 2026-12-23).
 */
async function comoQuedoSuEstado(supabase: Awaited<ReturnType<typeof createClient>>, ordenId: string): Promise<string | null> {
  const { data } = await supabase.from('ordenes_trabajo').select('estado').eq('id', ordenId).maybeSingle()
  return data?.estado ?? null
}

/** Las pantallas que muestran el estado de la OT o lo que espera su vehículo. */
function ponerAlDiaElTermino(ordenId: string) {
  revalidatePath(`/ordenes/${ordenId}`)
  revalidatePath('/ordenes')
  revalidatePath('/avance')
  revalidatePath('/vehiculos')
}

/**
 * Administración da por terminada la OT cuyo código no tiene etapas: no hay
 * áreas que la cierren (decisión de DKS del 2026-12-23, migración
 * 20270101100000). La base exige el mismo permiso, `ordenes.editar`; pide la
 * nota si el taller no reportó el 100 %, y pasa la OT a «Terminada» por lo
 * registrado, no por un cambio a mano.
 */
export async function darPorTerminadaLaOt(_previo: unknown, datos: FormData): Promise<ResultadoAccion<EstadoQueQuedo>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.editar')) {
    return { ok: false, error: 'La OT de un código sin etapas la da por terminada Administración.' }
  }
  const analisis = z
    .object({ orden_id: z.guid(), nota: z.string().trim().max(500, 'La nota va en 500 caracteres como máximo.').optional() })
    .safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Datos incompletos.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('dar_por_terminada_la_ot', {
    p_orden: analisis.data.orden_id,
    p_nota: analisis.data.nota || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  const estado = await comoQuedoSuEstado(supabase, analisis.data.orden_id)
  ponerAlDiaElTermino(analisis.data.orden_id)
  return {
    ok: true,
    datos: { estado },
    mensaje:
      estado === null
        ? 'La diste por terminada.'
        : ['TERMINADA', 'ENTREGADA', 'FACTURADA'].includes(estado)
          ? 'La OT quedó terminada.'
          : 'La diste por terminada, pero la OT todavía no cambia de estado: abajo dice qué espera.',
  }
}

/** Deshacer ese término, con su motivo, mientras la OT no se haya entregado (`deshacer_el_termino_de_la_ot`). */
export async function deshacerElTerminoDeLaOt(_previo: unknown, datos: FormData): Promise<ResultadoAccion<EstadoQueQuedo>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.editar')) {
    return { ok: false, error: 'El término que dio Administración lo deshace Administración.' }
  }
  const analisis = z
    .object({
      orden_id: z.guid(),
      motivo: z.string().trim().min(5, 'Escribe por qué no estaba terminada.').max(500, 'El motivo va en 500 caracteres como máximo.'),
    })
    .safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Datos incompletos.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('deshacer_el_termino_de_la_ot', {
    p_orden: analisis.data.orden_id,
    p_motivo: analisis.data.motivo,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  const estado = await comoQuedoSuEstado(supabase, analisis.data.orden_id)
  ponerAlDiaElTermino(analisis.data.orden_id)
  return {
    ok: true,
    datos: { estado },
    mensaje:
      estado === 'TERMINADA'
        ? 'Término deshecho, pero la OT todavía figura «Terminada». Si mañana sigue igual, avísale al administrador del sistema.'
        : 'Término deshecho.',
  }
}

const esquemaPonerCliente = z.object({
  orden_id: z.guid(),
  cliente_id: z.guid('Elige el cliente'),
})

/**
 * Ponerle cliente a una orden que abrió el taller sin él (migración 100). Lo
 * hace la oficina, con `ordenes.editar`, el mismo permiso que exige la función
 * de la base; ella se lo pone también a la unidad si no tenía dueño.
 */
export async function ponerClienteAOrden(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.editar')) {
    return { ok: false, error: 'El cliente de la orden lo pone la oficina.' }
  }

  const analisis = esquemaPonerCliente.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Elige el cliente.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('poner_cliente_a_orden', {
    p_orden: analisis.data.orden_id,
    p_cliente: analisis.data.cliente_id,
  })
  if (error) {
    // Los avisos de la función vienen redactados; los del motor se traducen, también los de
    // paso: dos personas a la vez, la base que tardó o la conexión que se cortó (sin código).
    const delMotor = !error.code || /violates|duplicate key|permission denied/i.test(error.message) || /^(08|40|53|57)|^PGRST0/.test(error.code ?? '')
    return { ok: false, error: delMotor ? mensajeDeError(error) : error.message }
  }

  // Lo que pasó, con las palabras de la base: si ese cliente ya tenía la unidad con esa
  // placa, la OT pasó a ella con su código (migración 20270103110000).
  const { data: paso, error: sinLeer } = await supabase
    .from('ot_bitacora')
    .select('descripcion')
    .eq('orden_id', analisis.data.orden_id)
    .like('descripcion', 'Se le puso el cliente:%')
    .order('creado_en', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (sinLeer) console.error('No se pudo leer qué pasó al poner el cliente:', sinLeer.message)

  revalidatePath(`/ordenes/${analisis.data.orden_id}`)
  revalidatePath('/ordenes')
  return {
    ok: true,
    mensaje: sinLeer
      ? 'Cliente puesto. No se pudo leer si la OT cambió de unidad: míralo en su historial.'
      : (paso?.descripcion ?? 'Cliente puesto.'),
  }
}

const esquemaEntrega = z.object({
  orden_id: z.guid(),
  recibe_nombre: z.string().trim().min(3, 'Escribe quién recibe la unidad'),
  recibe_documento: z.string().trim().optional(),
  recibe_cargo: z.string().trim().optional(),
  garantia_meses: z.coerce.number().int().min(0).max(120).default(12),
  conforme: z.coerce.boolean().default(true),
  observaciones: z.string().trim().optional(),
})

/**
 * Registra el acta de conformidad, que es lo que entrega la orden.
 *
 * La orden no pasa a ENTREGADA cambiándole el estado: el disparador de la base
 * rechaza ese UPDATE con «no se puede entregar sin acta de conformidad». Se
 * entrega insertando el acta, y la base mueve el estado sola. Por eso esta
 * acción nunca toca ordenes_trabajo.
 */
export async function registrarEntrega(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.entregar')) {
    return { ok: false, error: 'No tienes permiso para entregar órdenes.' }
  }

  const analisis = esquemaEntrega.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos del acta.' }
  }

  const v = analisis.data
  const supabase = await createClient()

  // La regla del flujograma: la unidad no sale si el cliente tiene deuda.
  // Tesorería libera; recién entonces entra el acta.
  const { data: liberacion, error: errorLiberacion } = await supabase
    .from('liberaciones_tesoreria')
    .select('id')
    .eq('orden_id', v.orden_id)
    .maybeSingle()

  if (errorLiberacion) return { ok: false, error: mensajeDeError(errorLiberacion) }

  if (!liberacion) {
    return {
      ok: false,
      error:
        'Tesorería todavía no libera esta orden: falta confirmar que el cliente esté al día. Pide la liberación desde la tarjeta «Salida de la unidad».',
    }
  }

  const { data: acta, error } = await supabase.from('ot_entregas').insert({
    orden_id: v.orden_id,
    recibe_nombre: v.recibe_nombre,
    recibe_documento: v.recibe_documento || null,
    recibe_cargo: v.recibe_cargo || null,
    garantia_meses: v.garantia_meses,
    conforme: v.conforme,
    observaciones: v.observaciones || null,
  }).select('id, numero').maybeSingle()

  if (error) {
    return { ok: false, error: error.code === '23505' && error.message.includes('uq_ot_entregas_orden')
      ? 'Esta orden ya tiene un acta de entrega. Recarga el resumen para consultar la entrega registrada.'
      : mensajeDeError(error) }
  }
  if (!acta) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  revalidatePath('/ordenes')
  return { ok: true, mensaje: `Acta ${acta.numero} registrada. La orden quedó entregada.` }
}

const esquemaAnularActa = z.object({
  orden_id: z.guid(),
  entrega_id: z.guid(),
  motivo: z.string().trim().min(10, 'Escribe por qué se anula el acta, de 10 a 500 caracteres.').max(500, 'El motivo va en 500 caracteres como máximo.'),
  /** Solo si ningún vehículo entró a la planta por esa OT: si no, lo dice su registro. */
  ya_se_entrego: z.enum(['SI', 'NO']).optional(),
  /** La constancia de salida también estaba mal: no pasa al acta correcta. */
  constancia_tambien_mal: z.literal('SI').optional(),
})

/**
 * Administración anula un acta mal registrada, con su motivo, mientras la OT no
 * esté facturada (decisión de DKS del 2026-12-23, migración 20270120100000). La
 * base exige el mismo permiso, `ordenes.entregar`, deja el acta con su número
 * como evidencia, avisa a Gerencia y contesta en qué estado quedó la OT.
 */
export async function anularActa(_previo: unknown, datos: FormData): Promise<ResultadoAccion<EstadoQueQuedo>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.entregar')) return { ok: false, error: 'El acta de conformidad la anula Administración.' }

  const analisis = esquemaAnularActa.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Datos incompletos.' }
  const { orden_id, entrega_id, motivo, ya_se_entrego, constancia_tambien_mal } = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_acta_de_conformidad', {
    p_entrega: entrega_id,
    p_motivo: motivo,
    p_ya_se_entrego: ya_se_entrego ? ya_se_entrego === 'SI' : null,
    p_constancia_tambien_mal: constancia_tambien_mal === 'SI',
  })
  // Lo que rechaza la base es que el acta, la OT o su vehículo ya no están como
  // los muestra la pantalla: vuelta a abrir, la ventana repetía el dato viejo.
  if (error) return { ok: false, error: mensajeDeError(error), alCerrarSePoneAlDia: !esDeOtroDespliegue(datos.get('compilacion')) }
  // `pide_acta`: la garantía y el mantenimiento, que solo cambian de estado, no esperan otra.
  const { estado, pide_acta: pideActa } = (data ?? {}) as { estado?: string; pide_acta?: boolean }
  if (!estado) return { ok: false, error: NO_TOCO_NADA }

  ponerAlDiaElTermino(orden_id)
  return {
    ok: true,
    datos: { estado },
    mensaje:
      estado === 'ENTREGADA'
        ? `Acta anulada. La OT sigue «Entregada» y ${pideActa ? 'espera el acta correcta' : 'no necesita otra acta'}. Gerencia recibió el aviso.`
        : estado === 'TERMINADA'
          ? 'Acta anulada. La OT volvió a «Terminada». Gerencia recibió el aviso.'
          : 'Acta anulada. La OT quedó en el taller, porque su avance ya no está completo. Gerencia recibió el aviso.',
  }
}

const esquemaComentario = z.object({
  orden_id: z.guid(),
  descripcion: z.string().trim().min(3, 'Escribe el comentario'),
})

export async function comentarOrden(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.ver')) return { ok: false, error: 'No tienes acceso a esta orden.' }
  // La Supervisión de área consulta la OT y no comenta en su bitácora (migración 20261203100000).
  if (perfil.rol.codigo === 'SUPERVISOR') return { ok: false, error: 'La Supervisión consulta la OT: no anota comentarios en su bitácora.' }

  const analisis = esquemaComentario.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el comentario.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('ot_registrar_evento', {
    p_orden_id: analisis.data.orden_id,
    p_tipo: 'COMENTARIO',
    p_descripcion: analisis.data.descripcion,
  })

  if (error) return { ok: false, error: mensajeDeError(error) }

  revalidatePath(`/ordenes/${analisis.data.orden_id}`)
  return { ok: true, mensaje: 'Comentario registrado.' }
}

/**
 * Tesorería confirma que el cliente está al día. Es la compuerta que la base
 * exige antes de aceptar el acta de entrega.
 */
export async function liberarTesoreria(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.liberar')) {
    return { ok: false, error: 'Liberar la salida es de Tesorería o de Gerencia.' }
  }

  const analisis = z
    .object({
      orden_id: z.guid(),
      observacion: z.string().trim().optional(),
    })
    .safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Datos incompletos.' }

  const supabase = await createClient()
  const { error } = await supabase.from('liberaciones_tesoreria').insert({
    orden_id: analisis.data.orden_id,
    liberado_por: perfil.id,
    observacion: analisis.data.observacion || null,
  })

  if (error) return { ok: false, error: mensajeDeError(error) }

  revalidatePath(`/ordenes/${analisis.data.orden_id}`)
  return { ok: true, mensaje: 'Salida liberada: el cliente está al día.' }
}

export async function registrarSalidaFisica(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.entregar')) return { ok: false, error: 'No tienes permiso para registrar la salida física.' }
  const analisis = z.object({ entrega_id: z.guid(), orden_id: z.guid(),
    constancia: z.string().trim().min(10).max(500), confirmada: z.literal('on'),
  }).safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Describe la salida (10 a 500 caracteres) y confirma que observaste salir el vehículo.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('registrar_salida_fisica', {
    p_entrega: analisis.data.entrega_id, p_constancia: analisis.data.constancia,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: 'No se confirmó la salida. Recarga antes de volver a intentar.' }
  revalidatePath(`/ordenes/${analisis.data.orden_id}`)
  return { ok: true, mensaje: 'Salida física registrada.' }
}

/** Avisar a portería que la unidad puede cruzar. */
export async function confirmarSalida(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  // La Supervisión de área tiene `produccion.actividades` pero consulta la OT: la
  // base le rechaza la confirmación (migración 20261202110000) y acá se dice igual.
  if (perfil.rol.codigo === 'SUPERVISOR' || !puede(perfil, ['ordenes.entregar', 'produccion.actividades'])) {
    return { ok: false, error: 'Confirmar la salida es de quien coordina la entrega.' }
  }

  const analisis = z
    .object({ entrega_id: z.guid(), orden_id: z.guid() })
    .safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Datos incompletos.' }

  // La función de la base exige el permiso, sella quién y cuándo, y rechaza
  // la segunda confirmación: acá solo se transmite el resultado.
  const supabase = await createClient()
  const { error } = await supabase.rpc('confirmar_salida_porteria', {
    p_entrega: analisis.data.entrega_id,
  })

  if (error) return { ok: false, error: mensajeDeError(error) }

  revalidatePath(`/ordenes/${analisis.data.orden_id}`)
  return { ok: true, mensaje: 'Portería avisada: la unidad puede salir.' }
}
