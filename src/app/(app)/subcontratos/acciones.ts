'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { CODIGO_INTERNO_LARGO, FALTA_CODIGO_INTERNO } from '@/lib/dominio/codigo-interno'
import { esperaDeGerencia, permisoDelTipoSubcontrato, tipoDeSubcontrato, llevaElTipoSubcontrato, type TipoSubcontrato } from '@/lib/dominio/subcontratos'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * Lo que hacen Administración y Recursos Humanos con los subcontratos
 * (migraciones 20261015221000 y 20261017100000, la del área: Producción o
 * Acabados; 20261020180000 suma Maestranza; 20261201500000 reparte los tipos).
 * La mano de obra (soldadores y demás oficios) la lleva Recursos Humanos con
 * `subcontratos.mano_obra`; los demás terceros, Administración con
 * `subcontratos.gestionar`. Cada función de la base exige el permiso del TIPO del
 * subcontrato que toca: aquí se mira el mismo antes de llamarla, y se comprueba
 * que la función devolvió el id: si no vuelve, no se hizo, y la pantalla no
 * dice «listo».
 */

const NO_GESTIONA = 'No tienes permiso para llevar subcontratos.'
const MOTIVO = z.string().trim().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.')
const MONTO = z.coerce
  .number({ message: 'Escribe el monto.' })
  .positive('El monto tiene que ser mayor que cero.')
  .max(999999999, 'El monto es demasiado grande.')
  .multipleOf(0.01, 'El monto lleva como máximo dos decimales.')
const CODIGO = z.string().trim().min(2, FALTA_CODIGO_INTERNO).max(60, CODIGO_INTERNO_LARGO)
const AREA = z.enum(['MTZ', 'PRD', 'ACB'], { message: 'Elige para qué área va el subcontrato: Maestranza, Producción o Acabados.' })
const DESCRIPCION = z
  .string()
  .trim()
  .min(10, 'Describe el trabajo en al menos 10 caracteres: qué se hace y en qué parte de la unidad.')
  .max(1000, 'La descripción pasa de 1000 caracteres.')

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

function repintar(subcontratoId?: string) {
  revalidatePath('/subcontratos')
  revalidatePath('/rrhh/subcontratos')
  if (subcontratoId) {
    revalidatePath(`/subcontratos/${subcontratoId}`)
    revalidatePath(`/rrhh/subcontratos/${subcontratoId}`)
  }
  revalidatePath('/tesoreria/recibos-por-honorarios')
  revalidatePath('/subcontratos/area')
}

/** Quien lleva alguno de los dos tipos: la base decide, por el tipo del subcontrato que toca, cuál de los dos pide. */
async function puedeGestionar() {
  const perfil = await exigirSesion()
  return puede(perfil, ['subcontratos.gestionar', 'subcontratos.mano_obra'])
}

/**
 * Subir o anular un recibo: quien lleva subcontratos, o Contabilidad
 * (`contabilidad.cargar_rxh`) el de mano de obra que RR. HH. no subió. Qué
 * subcontrato y qué recibo lo decide la base (`exigir_carga_de_recibo_honorarios`,
 * `exigir_anulacion_de_recibo_honorarios`, migración 20261227700000).
 */
async function puedeCargarRecibo() {
  const perfil = await exigirSesion()
  return puede(perfil, ['subcontratos.gestionar', 'subcontratos.mano_obra', 'contabilidad.cargar_rxh'])
}

/** Quien lleva este tipo (alta del subcontratista y del subcontrato): el permiso del tipo, como en la base. */
async function puedeGestionarTipo(tipo: TipoSubcontrato) {
  const perfil = await exigirSesion()
  return puede(perfil, permisoDelTipoSubcontrato(tipo))
}

const NO_LLEVA = (tipo: TipoSubcontrato) =>
  tipo === 'MANO_OBRA' ? 'Los subcontratos de mano de obra los lleva Recursos Humanos.' : `Estos subcontratos los lleva ${llevaElTipoSubcontrato(tipo)}.`

/** Dar de alta o corregir un subcontratista del padrón, o darlo de baja. Mismo permiso que `guardar_subcontratista`. */
export async function guardarSubcontratista(_previo: unknown, formulario: FormData): Promise<ResultadoAccion<{ id: string }>> {
  const tipo = tipoDeSubcontrato(dato(formulario, 'tipo'))
  if (!(await puedeGestionarTipo(tipo))) return { ok: false, error: NO_LLEVA(tipo) }
  const analisis = z
    .object({
      id: z.guid(),
      ruc: z.string().regex(/^[0-9]{11}$/, 'El RUC tiene 11 dígitos.'),
      nombre: z.string().min(2, 'Escribe el nombre completo, como sale en el recibo.').max(160, 'El nombre pasa de 160 caracteres.'),
      telefono: z.string().max(40, 'El teléfono pasa de 40 caracteres.'),
      banco: z.string().max(80, 'El nombre del banco pasa de 80 caracteres.'),
      numero_cuenta: z.string().max(40),
      cci: z.string().max(30),
      activo: z.boolean(),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      ruc: dato(formulario, 'ruc').replace(/\s/g, ''),
      nombre: dato(formulario, 'nombre'),
      telefono: dato(formulario, 'telefono'),
      banco: dato(formulario, 'banco'),
      numero_cuenta: dato(formulario, 'numero_cuenta'),
      cci: dato(formulario, 'cci'),
      activo: dato(formulario, 'activo') !== 'no',
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos del subcontratista.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc(tipo === 'MANO_OBRA' ? 'guardar_subcontratista_mano_obra' : 'guardar_subcontratista', {
    p_id: d.id,
    p_ruc: d.ruc,
    p_nombre: d.nombre,
    p_telefono: d.telefono || null,
    p_banco: d.banco || null,
    p_numero_cuenta: d.numero_cuenta || null,
    p_cci: d.cci || null,
    p_activo: d.activo,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El subcontratista no quedó guardado. Recarga la pantalla.' }

  repintar()
  return { ok: true, mensaje: d.activo ? 'Subcontratista guardado.' : 'Subcontratista dado de baja: ya no se le registran subcontratos nuevos.', datos: { id: d.id } }
}

/** Registrar un subcontrato: el número SC-… lo pone la base. Mismo permiso que `registrar_subcontrato`. */
export async function registrarSubcontrato(_previo: unknown, formulario: FormData): Promise<ResultadoAccion<{ id: string }>> {
  const tipo = tipoDeSubcontrato(dato(formulario, 'tipo'))
  if (!(await puedeGestionarTipo(tipo))) return { ok: false, error: NO_LLEVA(tipo) }
  const analisis = z
    .object({
      id: z.guid(),
      subcontratista_id: z.guid('Elige el subcontratista del padrón. Si es nuevo, dalo de alta primero.'),
      codigo_interno: CODIGO,
      descripcion: DESCRIPCION,
      area: AREA,
      moneda: z.enum(['PEN', 'USD'], { message: 'Elige la moneda de lo pactado.' }),
      monto: MONTO,
      fecha_inicio: z.iso.date().optional(),
      fecha_fin: z.iso.date().optional(),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      subcontratista_id: dato(formulario, 'subcontratista_id'),
      area: dato(formulario, 'area'),
      codigo_interno: dato(formulario, 'codigo_interno'),
      descripcion: dato(formulario, 'descripcion'),
      moneda: dato(formulario, 'moneda'),
      monto: dato(formulario, 'monto'),
      fecha_inicio: dato(formulario, 'fecha_inicio') || undefined,
      fecha_fin: dato(formulario, 'fecha_fin') || undefined,
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el subcontrato.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc(tipo === 'MANO_OBRA' ? 'registrar_subcontrato_mano_obra' : 'registrar_subcontrato', {
    p_id: d.id,
    p_subcontratista_id: d.subcontratista_id,
    p_codigo_interno: d.codigo_interno,
    p_descripcion: d.descripcion,
    p_moneda: d.moneda,
    p_monto: d.monto,
    p_fecha_inicio: d.fecha_inicio ?? null,
    p_fecha_fin: d.fecha_fin ?? null,
    p_area: d.area,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El subcontrato no quedó registrado. Recarga la pantalla.' }

  repintar(d.id)
  return {
    ok: true,
    mensaje:
      tipo === 'MANO_OBRA'
        ? 'Subcontrato registrado: ya puedes subir sus recibos por honorarios. Tesorería los paga cuando Gerencia apruebe el costo.'
        : 'Subcontrato registrado: ya puedes subir sus recibos por honorarios.',
    datos: { id: d.id },
  }
}

/**
 * Corregir el código, el área, el trabajo, lo pactado o las fechas mientras está
 * vigente. Sin área, la que tenía se queda (un subcontrato de antes puede no
 * tenerla todavía). Mismo permiso que `corregir_subcontrato`.
 */
export async function corregirSubcontrato(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  if (!(await puedeGestionar())) return { ok: false, error: NO_GESTIONA }
  const analisis = z
    .object({
      id: z.guid(),
      codigo_interno: CODIGO,
      area: AREA.optional(),
      descripcion: DESCRIPCION,
      monto: MONTO,
      fecha_inicio: z.iso.date().optional(),
      fecha_fin: z.iso.date().optional(),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      codigo_interno: dato(formulario, 'codigo_interno'),
      area: dato(formulario, 'area') || undefined,
      descripcion: dato(formulario, 'descripcion'),
      monto: dato(formulario, 'monto'),
      fecha_inicio: dato(formulario, 'fecha_inicio') || undefined,
      fecha_fin: dato(formulario, 'fecha_fin') || undefined,
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el subcontrato.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('corregir_subcontrato', {
    p_id: d.id,
    p_codigo_interno: d.codigo_interno,
    p_descripcion: d.descripcion,
    p_monto: d.monto,
    p_fecha_inicio: d.fecha_inicio ?? null,
    p_fecha_fin: d.fecha_fin ?? null,
    p_area: d.area ?? null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El subcontrato no se corrigió. Recarga la pantalla.' }

  repintar(d.id)
  // Cambiar lo pactado del de mano de obra lo devuelve a Gerencia (migración 20261214100000): se dice.
  // Si la relectura falla, se dice lo que es seguro: quedó corregido.
  const { data: ahora, error: sinLeer } = await supabase.from('subcontratos').select('costo_estado').eq('id', d.id).maybeSingle()
  return {
    ok: true,
    mensaje:
      !sinLeer && ahora?.costo_estado === 'POR_APROBAR'
        ? 'Subcontrato corregido: el costo vuelve a esperar la aprobación de Gerencia, y sus recibos se pagan cuando lo apruebe.'
        : 'Subcontrato corregido.',
  }
}

/** Darlo por terminado (ya no recibe recibos) o reabrirlo. Mismo permiso que `cambiar_estado_subcontrato`. */
export async function cambiarEstadoSubcontrato(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  if (!(await puedeGestionar())) return { ok: false, error: NO_GESTIONA }
  const analisis = z
    .object({ id: z.guid(), estado: z.enum(['VIGENTE', 'TERMINADO']) })
    .safeParse({ id: dato(formulario, 'id'), estado: dato(formulario, 'estado') })
  if (!analisis.success) return { ok: false, error: 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cambiar_estado_subcontrato', { p_id: analisis.data.id, p_estado: analisis.data.estado })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'No cambió. Recarga la pantalla.' }

  repintar(analisis.data.id)
  if (analisis.data.estado === 'VIGENTE') return { ok: true, mensaje: 'Subcontrato reabierto.' }
  // El de mano de obra suma al costo lo pactado mientras está vigente; terminado, solo
  // lo facturado (migración 20261210610000): se dice, porque el costo del código baja.
  const { data: sub } = await supabase.from('subcontratos').select('tipo, codigo_interno').eq('id', analisis.data.id).maybeSingle()
  return {
    ok: true,
    mensaje:
      sub?.tipo === 'MANO_OBRA'
        ? `Subcontrato terminado: sus recibos se siguen pagando, y al costo de ${sub.codigo_interno ?? 'su código'} ya solo suma lo facturado; lo pactado sin recibo deja de sumar.`
        : 'Subcontrato terminado: sus recibos se siguen pagando.',
  }
}

/** Anular un subcontrato registrado por error, sin recibos vigentes. Mismo permiso que `anular_subcontrato`. */
export async function anularSubcontrato(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  if (!(await puedeGestionar())) return { ok: false, error: NO_GESTIONA }
  const analisis = z.object({ id: z.guid(), motivo: MOTIVO }).safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_subcontrato', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El subcontrato no se anuló. Recarga la pantalla.' }

  repintar(analisis.data.id)
  return { ok: true, mensaje: 'Subcontrato anulado: queda con su motivo como evidencia.' }
}

/**
 * Registrar un recibo por honorarios con su archivo, ya subido a Storage: a
 * Tesorería le llega el aviso para pagarlo. Mismo permiso que
 * `registrar_recibo_honorarios`. El id llega de la pantalla: un reintento no
 * registra otro.
 */
export async function registrarRecibo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  if (!(await puedeCargarRecibo())) return { ok: false, error: NO_GESTIONA }
  const analisis = z
    .object({
      id: z.guid(),
      subcontrato_id: z.guid(),
      numero: z.string().regex(/^[A-Z0-9]{1,4}-[0-9]{1,8}$/, 'Escribe el número del recibo como sale en él: la serie, un guion y el número, por ejemplo E001-25.'),
      fecha_emision: z.iso.date('Elige la fecha de emisión del recibo.'),
      concepto: z.string().max(300, 'El concepto pasa de 300 caracteres.'),
      monto_bruto: MONTO,
      retencion: z.boolean(),
      ruta: z.string().min(1, 'Adjunta el recibo.').max(200),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      subcontrato_id: dato(formulario, 'subcontrato_id'),
      numero: dato(formulario, 'numero').replace(/\s/g, '').toUpperCase(),
      fecha_emision: dato(formulario, 'fecha_emision'),
      concepto: dato(formulario, 'concepto'),
      monto_bruto: dato(formulario, 'monto_bruto'),
      retencion: dato(formulario, 'retencion') === 'si',
      ruta: dato(formulario, 'ruta'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el recibo.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('registrar_recibo_honorarios', {
    p_id: d.id,
    p_subcontrato_id: d.subcontrato_id,
    p_numero: d.numero,
    p_fecha_emision: d.fecha_emision,
    p_concepto: d.concepto || null,
    p_monto_bruto: d.monto_bruto,
    p_retencion: d.retencion,
    p_ruta: d.ruta,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El recibo no quedó registrado. Recarga la pantalla.' }

  repintar(d.subcontrato_id)
  // El de mano de obra cuyo costo espera a Gerencia (o que este recibo pasó de lo aprobado) no se paga todavía.
  // Si la relectura falla, no se promete el aviso a Tesorería: se dice solo que quedó.
  const { data: sc, error: sinLeer } = await supabase.from('subcontratos').select('estado, costo_estado').eq('id', d.subcontrato_id).maybeSingle()
  // Contabilidad sube el que RR. HH. no subió: a RR. HH. le llega el aviso (migración 20261227700000).
  const deContabilidad = !puede(await exigirSesion(), ['subcontratos.gestionar', 'subcontratos.mano_obra'])
  const mensaje = sinLeer
    ? `Recibo ${d.numero} registrado.`
    : esperaDeGerencia(sc)
      ? `Recibo ${d.numero} registrado: Tesorería lo paga cuando Gerencia apruebe el costo del subcontrato.`
      : `Recibo ${d.numero} registrado: Tesorería recibe el aviso para pagarlo.`
  return { ok: true, mensaje: deContabilidad ? `${mensaje} RR. HH. recibe el aviso de que lo subiste.` : mensaje }
}

/** Anular un recibo mal registrado, mientras Tesorería no lo haya pagado. Mismo permiso que `anular_recibo_honorarios`. */
export async function anularRecibo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  if (!(await puedeCargarRecibo())) return { ok: false, error: NO_GESTIONA }
  const analisis = z
    .object({ id: z.guid(), subcontrato_id: z.guid(), motivo: MOTIVO })
    .safeParse({ id: dato(formulario, 'id'), subcontrato_id: dato(formulario, 'subcontrato_id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_recibo_honorarios', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El recibo no se anuló. Recarga la pantalla.' }

  repintar(analisis.data.subcontrato_id)
  return { ok: true, mensaje: 'Recibo anulado: queda con su motivo y su archivo como evidencia.' }
}

/**
 * El contrato del subcontrato (migración 20261020202000), ya subido a Storage
 * por el navegador. Opcional: al registrarlo o después; otra versión va encima.
 * Mismo permiso que `adjuntar_contrato_subcontrato`.
 */
export async function adjuntarContratoSubcontrato(
  subcontratoId: string,
  entrada: { id: string; ruta: string; nombre: string },
): Promise<ResultadoAccion> {
  if (!(await puedeGestionar())) return { ok: false, error: NO_GESTIONA }
  const analisis = z
    .object({ id: z.guid(), subcontratoId: z.guid(), ruta: z.string().min(1).max(200), nombre: z.string().max(500) })
    .safeParse({ ...entrada, subcontratoId })
  if (!analisis.success) return { ok: false, error: 'Vuelve a adjuntar el contrato.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('adjuntar_contrato_subcontrato', {
    p_id: d.id,
    p_subcontrato_id: d.subcontratoId,
    p_ruta: d.ruta,
    p_nombre: d.nombre.slice(0, 200) || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El contrato no quedó adjunto. Recarga la pantalla.' }

  repintar(d.subcontratoId)
  return { ok: true, mensaje: 'Contrato adjunto.' }
}

/**
 * El supervisor marca cuándo empezó y cuándo terminó de verdad el subcontrato
 * (migración 20261020201000). Referencial: las fechas del contrato no cambian.
 * Mismo permiso que `marcar_fechas_reales_subcontrato`, que además exige que
 * sea de su área.
 */
export async function marcarFechasReales(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'subcontratos.area')) return { ok: false, error: 'No tienes permiso para marcar las fechas reales.' }
  const analisis = z
    .object({ id: z.guid(), inicio: z.iso.date().optional(), fin: z.iso.date().optional() })
    .safeParse({ id: dato(formulario, 'id'), inicio: dato(formulario, 'inicio_real') || undefined, fin: dato(formulario, 'fin_real') || undefined })
  if (!analisis.success) return { ok: false, error: 'Revisa las fechas: el día en que empezó y, si ya terminó, el día en que terminó.' }
  const d = analisis.data
  if (!d.inicio && d.fin) return { ok: false, error: 'Marca primero el día en que empezó.' }
  if (d.inicio && d.fin && d.fin < d.inicio) return { ok: false, error: 'No pudo terminar antes de empezar: revisa las dos fechas.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('marcar_fechas_reales_subcontrato', {
    p_id: d.id,
    p_inicio: d.inicio ?? null,
    p_fin: d.fin ?? null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'Las fechas no quedaron marcadas. Recarga la pantalla.' }

  repintar(d.id)
  return { ok: true, mensaje: d.inicio ? 'Fechas reales marcadas.' : 'Fechas reales borradas.' }
}

/**
 * Pasar un subcontratista (y sus subcontratos vigentes o terminados) de una
 * oficina a la otra: lo hace quien lo lleva hoy, con su motivo. La base pide el
 * permiso del tipo actual del subcontratista (`pasar_subcontratista_de_tipo`);
 * aquí se mira que tenga alguno de los dos y se comprueba que devolvió el id.
 */
export async function pasarSubcontratista(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  if (!(await puedeGestionar())) return { ok: false, error: NO_GESTIONA }
  const analisis = z
    .object({
      id: z.guid(),
      tipo: z.enum(['MANO_OBRA', 'OTRO'], { message: 'Elige a qué oficina se pasa.' }),
      motivo: z.string().trim().min(10, 'Cuenta por qué se pasa, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), tipo: dato(formulario, 'tipo'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('pasar_subcontratista_de_tipo', {
    p_id: analisis.data.id,
    p_tipo: analisis.data.tipo,
    p_motivo: analisis.data.motivo,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El subcontratista no se pasó. Recarga la pantalla.' }

  repintar()
  return {
    ok: true,
    mensaje: `Pasó a ${analisis.data.tipo === 'MANO_OBRA' ? 'Recursos Humanos' : 'Administración'}, con sus subcontratos vigentes y terminados.`,
  }
}

const RESPUESTA = z
  .string()
  .trim()
  .min(5, 'Escribe el motivo en al menos 5 caracteres.')
  .max(500, 'El texto pasa de 500 caracteres.')

/**
 * Gerencia aprueba u observa el costo de un subcontrato de mano de obra
 * (migración 20261214100000, decisión D4 del plan de Administración). Manda el
 * monto que vio: si RR. HH. lo cambió mientras tanto, la base lo rechaza en vez
 * de aprobar otro. Mismo permiso que `subcontratos_decidir_costo`.
 */
export async function decidirCostoSubcontrato(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'subcontratos.aprobar_costo')) return { ok: false, error: 'El costo del subcontrato lo aprueba Gerencia.' }
  const aprobar = dato(formulario, 'decision') === 'aprobar'
  const analisis = z
    .object({ id: z.guid(), monto: MONTO, motivo: aprobar ? z.string().trim().max(500, 'El texto pasa de 500 caracteres.') : RESPUESTA })
    .safeParse({ id: dato(formulario, 'id'), monto: dato(formulario, 'monto'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('subcontratos_decidir_costo', {
    p_id: analisis.data.id,
    p_aprobar: aprobar,
    p_monto: analisis.data.monto,
    p_motivo: analisis.data.motivo || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'No quedó la decisión. Recarga la pantalla.' }

  repintar(analisis.data.id)
  revalidatePath('/por-decidir')
  return {
    ok: true,
    mensaje: aprobar
      ? 'Costo aprobado: Tesorería ya puede pagar sus recibos, y RR. HH. recibe el aviso.'
      : 'Costo observado: RR. HH. recibe el aviso con tu motivo.',
  }
}

/** RR. HH. responde a la observación de Gerencia y lo vuelve a enviar. Mismo permiso que `subcontratos_reenviar_costo`. */
export async function reenviarCostoSubcontrato(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  if (!(await puedeGestionarTipo('MANO_OBRA'))) return { ok: false, error: NO_LLEVA('MANO_OBRA') }
  const analisis = z
    .object({ id: z.guid(), respuesta: RESPUESTA })
    .safeParse({ id: dato(formulario, 'id'), respuesta: dato(formulario, 'respuesta') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('subcontratos_reenviar_costo', { p_id: analisis.data.id, p_respuesta: analisis.data.respuesta })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'No se volvió a enviar. Recarga la pantalla.' }

  repintar(analisis.data.id)
  revalidatePath('/por-decidir')
  return { ok: true, mensaje: 'Respuesta enviada: Gerencia vuelve a revisar el costo.' }
}

/**
 * Pone la foto del contratista, ya subida a Storage. Devuelve la ruta de la que
 * tenía, para que el navegador la quite (solo la quita quien la subió, y solo si
 * ninguna fila la nombra). Mismo permiso que `subcontratistas_poner_foto`.
 */
export async function ponerFotoSubcontratista(
  _previo: unknown,
  formulario: FormData,
): Promise<ResultadoAccion<{ anterior: string | null }>> {
  if (!(await puedeGestionar())) return { ok: false, error: NO_GESTIONA }
  const analisis = z
    .object({ id: z.guid(), ruta: z.string().min(5).max(200) })
    .safeParse({ id: dato(formulario, 'id'), ruta: dato(formulario, 'ruta') })
  if (!analisis.success || !analisis.data.ruta.startsWith(`${analisis.data.id}/`)) return { ok: false, error: 'Vuelve a elegir la foto.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('subcontratistas_poner_foto', { p_id: analisis.data.id, p_ruta: analisis.data.ruta })
  if (error) return { ok: false, error: mensajeDeError(error) }

  repintar()
  revalidatePath(`/subcontratos/contratistas/${analisis.data.id}`)
  revalidatePath(`/rrhh/subcontratos/contratistas/${analisis.data.id}`)
  return { ok: true, mensaje: 'Foto guardada.', datos: { anterior: typeof data === 'string' ? data : null } }
}
