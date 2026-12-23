'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { editaComoRrhh, exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * El personal que emite recibo por honorarios (migración 20261214200000). Cada
 * acción exige el mismo permiso que su función de la base: RR. HH.
 * (`rrhh.personal`) marca la ficha, carga, contesta y anula; Gerencia
 * (`rrhh.aprobar_rxh`) aprueba u observa. Contabilidad (`contabilidad.cargar_rxh`,
 * migración 20261227700000) carga el recibo que RR. HH. dejó sin cargar, y
 * contesta o anula solo los que cargó ella: eso lo decide la base, que sabe
 * quién cargó cada uno. Las tablas no tienen grant de escritura: solo se
 * escriben por esas funciones.
 */

const SOLO_RRHH = 'Los recibos por honorarios del personal los carga Recursos Humanos.'
const SOLO_QUIEN_CARGA = 'Los recibos por honorarios del personal los cargan Recursos Humanos o, si falta alguno, Contabilidad.'

/** Carga, contesta y anula: RR. HH., o Contabilidad con lo que cargó (lo demás lo rechaza la base). Mismo permiso que `exigir_carga_de_rxh_personal`. */
function cargaRecibos(perfil: Parameters<typeof editaComoRrhh>[0]) {
  return editaComoRrhh(perfil, 'rrhh.personal') || editaComoRrhh(perfil, 'contabilidad.cargar_rxh')
}
const SOLO_GERENCIA = 'Los recibos por honorarios del personal los aprueba Gerencia.'
const FECHA = /^\d{4}-\d{2}-\d{2}$/

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

function soles(texto: string) {
  return texto.replace(/[\s,]/g, '')
}

function refrescar(trabajadorId?: string) {
  revalidatePath('/rrhh/recibos-por-honorarios')
  // Las horas extras y lo restado de más que un recibo suma dejan de esperar; si se anula, vuelven.
  revalidatePath('/rrhh/horas-extras')
  revalidatePath('/rrhh/tardanzas')
  revalidatePath('/rrhh/permisos')
  revalidatePath('/tesoreria/recibos-por-honorarios')
  revalidatePath('/por-decidir')
  if (trabajadorId) revalidatePath(`/rrhh/personal/${trabajadorId}`)
}

/** Marca en la ficha que la persona emite RxH, con su monto fijo, o que ya no. Mismo permiso que `rrhh_guardar_rxh_trabajador`. */
export async function guardarFichaRxh(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.personal')) return { ok: false, error: SOLO_RRHH }
  const deja = dato(formulario, 'emite') === 'no'
  const analisis = z
    .object({
      trabajador_id: z.guid(),
      ruc: deja ? z.string() : z.string().regex(/^\d{11}$/, 'El RUC tiene 11 dígitos: cópialo del recibo.'),
      monto_fijo: deja
        ? z.string()
        : z.coerce
            .number('Escribe el monto fijo en soles.')
            .positive('El monto fijo va en soles, mayor que cero.')
            .max(100000, 'El monto fijo pasa de S/ 100 000.'),
      frecuencia: deja ? z.string() : z.enum(['SEMANAL', 'QUINCENAL', 'MENSUAL'], 'Elige cada cuánto emite el recibo.'),
    })
    .safeParse({
      trabajador_id: dato(formulario, 'trabajador_id'),
      ruc: dato(formulario, 'ruc').replace(/\s/g, ''),
      monto_fijo: soles(dato(formulario, 'monto_fijo')),
      frecuencia: dato(formulario, 'frecuencia'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la ficha.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rrhh_guardar_rxh_trabajador', {
    p_trabajador_id: d.trabajador_id,
    p_ruc: deja ? null : String(d.ruc),
    p_monto_fijo: deja ? null : Number(d.monto_fijo),
    p_frecuencia: deja ? null : String(d.frecuencia),
    p_suspension_cuarta: dato(formulario, 'suspension') === 'on',
    p_activo: !deja,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.trabajador_id) return { ok: false, error: 'La ficha no se guardó. Recarga la pantalla.' }
  refrescar(d.trabajador_id)
  return {
    ok: true,
    mensaje: deja
      ? 'Quedó marcado que ya no emite recibos por honorarios. Sus recibos siguen como estaban.'
      : 'Ficha guardada: cada periodo cargas su recibo con este monto fijo y Gerencia lo aprueba.',
  }
}

/**
 * Carga el recibo del periodo con su PDF, ya subido a Storage: nace por
 * aprobar y a Gerencia le llega el aviso. Mismo permiso que
 * `rrhh_registrar_rxh_personal`. El id llega de la pantalla: un reintento no
 * registra otro.
 */
export async function registrarRxh(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!cargaRecibos(perfil)) return { ok: false, error: SOLO_QUIEN_CARGA }
  const analisis = z
    .object({
      id: z.guid(),
      trabajador_id: z.guid('Elige a la persona.'),
      numero: z
        .string()
        .transform((x) => x.replace(/\s/g, '').toUpperCase())
        .pipe(z.string().regex(/^[A-Z0-9]{1,4}-[0-9]{1,8}$/, 'Escribe el número del recibo como sale en él: la serie, un guion y el número (E001-123).')),
      fecha_emision: z.string().regex(FECHA, 'Pon la fecha de emisión del recibo.'),
      desde: z.string().regex(FECHA, 'Pon desde qué día paga el recibo.'),
      hasta: z.string().regex(FECHA, 'Pon hasta qué día paga el recibo.'),
      monto: z.coerce.number('Escribe el monto del recibo en soles.').positive('El monto va en soles, mayor que cero.').max(100000, 'El monto pasa de S/ 100 000.'),
      concepto: z.string().max(300, 'El concepto pasa de 300 caracteres.'),
      ruta: z.string().min(1, 'Adjunta el recibo.').max(200),
      suma: z.array(z.string().min(1).max(200)).max(500),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      trabajador_id: dato(formulario, 'trabajador_id'),
      numero: dato(formulario, 'numero'),
      fecha_emision: dato(formulario, 'fecha_emision'),
      desde: dato(formulario, 'desde'),
      hasta: dato(formulario, 'hasta'),
      monto: soles(dato(formulario, 'monto')),
      concepto: dato(formulario, 'concepto'),
      ruta: dato(formulario, 'ruta'),
      // Lo que quien lo cargó marcó que el monto ya suma; la base mira que siga siendo eso.
      suma: formulario.getAll('suma'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el recibo.' }
  const d = analisis.data
  if (d.hasta < d.desde) return { ok: false, error: 'El último día del periodo no puede ir antes del primero.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rrhh_registrar_rxh_personal', {
    p_id: d.id,
    p_trabajador_id: d.trabajador_id,
    p_numero: d.numero,
    p_fecha_emision: d.fecha_emision,
    p_periodo_desde: d.desde,
    p_periodo_hasta: d.hasta,
    p_monto_bruto: d.monto,
    p_retencion: dato(formulario, 'retencion') === 'si',
    p_concepto: d.concepto || null,
    p_ruta: d.ruta,
    p_suma: d.suma,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El recibo no quedó registrado. Recarga la pantalla.' }
  refrescar(d.trabajador_id)
  return {
    ok: true,
    mensaje: editaComoRrhh(perfil, 'rrhh.personal')
      ? `Recibo ${d.numero} cargado: espera la aprobación de Gerencia, que ya recibió el aviso.`
      : `Recibo ${d.numero} cargado: espera la aprobación de Gerencia. Gerencia y RR. HH. ya recibieron el aviso.`,
  }
}

/** Gerencia aprueba u observa un recibo. Mismo permiso que `gerencia_decidir_rxh_personal`. */
export async function decidirRxh(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.aprobar_rxh')) return { ok: false, error: SOLO_GERENCIA }
  const aprobar = dato(formulario, 'decision') === 'aprobar'
  const analisis = z
    .object({
      id: z.guid(),
      observacion: aprobar
        ? z.string().max(500)
        : z.string().min(10, 'Cuenta qué observas, en al menos 10 caracteres: quien lo cargó lo lee para contestarte.').max(500, 'Pasa de 500 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), observacion: dato(formulario, 'observacion') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('gerencia_decidir_rxh_personal', {
    p_id: analisis.data.id,
    p_aprobar: aprobar,
    p_observacion: aprobar ? null : analisis.data.observacion,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'No quedó guardado. Recarga la pantalla.' }
  refrescar()
  return {
    ok: true,
    mensaje: aprobar ? 'Recibo aprobado: Tesorería recibe el aviso para pagarlo.' : 'Recibo observado: quien lo cargó recibe tu motivo y te contesta.',
  }
}

/** Quien lo cargó contesta lo que Gerencia observó: el recibo vuelve a Gerencia. Mismo permiso que `rrhh_responder_rxh_personal`. */
export async function responderRxh(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!cargaRecibos(perfil)) return { ok: false, error: SOLO_QUIEN_CARGA }
  const analisis = z
    .object({
      id: z.guid(),
      respuesta: z.string().min(10, 'Contesta a Gerencia en al menos 10 caracteres.').max(500, 'Pasa de 500 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), respuesta: dato(formulario, 'respuesta') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rrhh_responder_rxh_personal', { p_id: analisis.data.id, p_respuesta: analisis.data.respuesta })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'No quedó guardado. Recarga la pantalla.' }
  refrescar()
  return { ok: true, mensaje: 'Respuesta enviada: el recibo vuelve a Gerencia.' }
}

/** RR. HH., o Contabilidad el que cargó ella, anula un recibo mal cargado, con su motivo. Mismo permiso que `rrhh_anular_rxh_personal`. */
export async function anularRxh(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!cargaRecibos(perfil)) return { ok: false, error: SOLO_QUIEN_CARGA }
  const analisis = z
    .object({
      id: z.guid(),
      trabajador_id: z.guid(),
      motivo: z.string().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), trabajador_id: dato(formulario, 'trabajador_id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rrhh_anular_rxh_personal', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El recibo no se anuló. Recarga la pantalla.' }
  refrescar(analisis.data.trabajador_id)
  return { ok: true, mensaje: 'Recibo anulado: queda con su motivo. Si hacía falta otro, cárgalo de nuevo.' }
}
