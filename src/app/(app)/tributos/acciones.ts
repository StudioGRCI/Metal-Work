'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { camposDeLaCuenta, leerCuenta, loAnotadoEntretanto, montoDeLaCuenta, SIN_CAJA } from '@/lib/caja-del-pago'
import { cajaTrasAnular, cajaTrasElPago } from '@/lib/datos/caja'
import { CODIGOS_DE_TRIBUTO } from '@/lib/dominio/tributos'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * Las órdenes de pago de tributos (migración 20261230601000). Cada acción exige
 * el mismo permiso que su función de la base, sin el atajo del administrador:
 * Contabilidad (`tributos.emitir`) emite y anula, y cierra la que se compensó
 * con retenciones (20270116100000); Gerencia (`tributos.aprobar`)
 * aprueba o rechaza, y Tesorería (`tesoreria.registrar_pagos` y
 * `tesoreria.caja`) paga. Las tablas no tienen grant de escritura.
 */

const SOLO_CONTABILIDAD = 'Las órdenes de pago de tributos las emite y las anula Contabilidad.'
const SOLO_GERENCIA = 'Las órdenes de pago de tributos las aprueba o las rechaza Gerencia.'
const SOLO_TESORERIA = 'Los tributos los paga Tesorería.'
const ORIGEN = 'PAGO_TRIBUTO'

const MOTIVO = z.string().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.')

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

function repintar({ caja = false }: { caja?: boolean } = {}) {
  revalidatePath('/tributos')
  revalidatePath('/por-decidir')
  if (caja) revalidatePath('/tesoreria/caja-diaria')
}

/**
 * Contabilidad emite la orden con su declaración, ya subida a Storage: toma su
 * número y a Gerencia le llega el aviso. Mismo permiso que `tributos_emitir`.
 * El id llega de la pantalla: un reintento no emite otra. Con `corrige`,
 * reemplaza a la que Gerencia rechazó. Con `forma=retenciones`, la que ya se
 * compensó: trae el día, el número y su comprobante, y queda cerrada.
 */
export async function emitirOrden(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tributos.emitir')) return { ok: false, error: SOLO_CONTABILIDAD }
  const anual = dato(formulario, 'tributo') === 'RENTA_ANUAL'
  const compensada = dato(formulario, 'forma') === 'retenciones'
  const analisis = z
    .object({
      id: z.guid(),
      tributo: z.enum(CODIGOS_DE_TRIBUTO, 'Elige qué tributo se paga.'),
      detalle: z.string().max(80, 'El nombre del tributo pasa de 80 caracteres.'),
      mes: anual
        ? z.string().regex(/^20\d{2}$/, 'Elige el año que se declara.')
        : z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Elige el mes: el año y el mes, como 2026-12.'),
      monto: z.coerce
        .number('Escribe el monto a pagar en soles.')
        .positive('El monto va en soles, mayor que cero.')
        .max(9999999.99, 'El monto pasa de S/ 9 999 999.99.'),
      vence: z.iso.date('Pon el día en que vence el pago.'),
      nota: z.string().max(300, 'La nota pasa de 300 caracteres.'),
      ruta: z.string().min(1, 'Adjunta el documento que dice el monto.').max(200),
      corrige: z.union([z.literal(''), z.guid()]),
      compensada_el: compensada ? z.iso.date('Pon el día en que se compensó.') : z.string(),
      compensacion_numero: compensada
        ? z
            .string()
            .min(1, 'Escribe el número que sale en el comprobante de la compensación.')
            .max(60, 'El número del comprobante pasa de 60 caracteres.')
        : z.string(),
      compensacion_ruta: compensada ? z.string().min(1, 'Adjunta el comprobante de la compensación.').max(200) : z.string(),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      tributo: dato(formulario, 'tributo'),
      detalle: dato(formulario, 'detalle'),
      mes: dato(formulario, anual ? 'anio' : 'mes'),
      monto: dato(formulario, 'monto').replace(/[\s,]/g, ''),
      vence: dato(formulario, 'vence'),
      nota: dato(formulario, 'nota'),
      ruta: dato(formulario, 'ruta'),
      corrige: dato(formulario, 'corrige'),
      compensada_el: dato(formulario, 'compensada_el'),
      compensacion_numero: dato(formulario, 'compensacion_numero'),
      compensacion_ruta: dato(formulario, 'compensacion_ruta'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la orden.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tributos_emitir', {
    p_id: d.id,
    p_tributo: d.tributo,
    p_detalle: d.detalle || null,
    p_periodo: anual ? `${d.mes}-12-01` : `${d.mes}-01`,
    p_monto: d.monto,
    p_vence: d.vence,
    p_nota: d.nota || null,
    p_ruta: d.ruta,
    p_corrige: d.corrige || null,
    p_compensada: compensada,
    p_compensada_el: compensada ? d.compensada_el : null,
    p_compensacion_numero: compensada ? d.compensacion_numero : null,
    p_compensacion_ruta: compensada ? d.compensacion_ruta : null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'La orden no quedó emitida. Recarga la pantalla.' }
  // Solo para nombrarla en el aviso: si no se lee, la orden ya quedó igual.
  const { data: emitida } = await supabase.from('ordenes_tributo').select('numero').eq('id', d.id).maybeSingle()
  repintar()
  const numero = emitida ? `${emitida.numero} · ` : ''
  return {
    ok: true,
    mensaje: compensada
      ? `${numero}Orden cerrada: quedó compensada con retenciones y Gerencia recibió el aviso.`
      : `${numero}Orden emitida: Gerencia recibió el aviso para aprobarla.`,
  }
}

/** Gerencia aprueba la orden o la rechaza con su motivo. Mismo permiso que `tributos_decidir`. */
export async function decidirOrden(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tributos.aprobar')) return { ok: false, error: SOLO_GERENCIA }
  const analisis = z
    .discriminatedUnion('decision', [
      z.object({ id: z.guid(), decision: z.literal('aprobar'), motivo: z.string() }),
      z.object({
        id: z.guid(),
        decision: z.literal('rechazar'),
        motivo: z
          .string()
          .min(10, 'Cuenta por qué la rechazas, en al menos 10 caracteres: Contabilidad lo lee para emitirla bien.')
          .max(500, 'El motivo pasa de 500 caracteres.'),
      }),
    ])
    .safeParse({ id: dato(formulario, 'id'), decision: dato(formulario, 'decision'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const d = analisis.data
  const aprobar = d.decision === 'aprobar'

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tributos_decidir', { p_id: d.id, p_aprobar: aprobar, p_motivo: aprobar ? null : d.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'La decisión no quedó guardada. Recarga la pantalla.' }
  repintar()
  return {
    ok: true,
    mensaje: aprobar ? 'Orden aprobada: Tesorería recibió el aviso para pagarla.' : 'Orden rechazada: Contabilidad recibió tu motivo para emitirla de nuevo.',
  }
}

/** Contabilidad anula, con su motivo, una orden sin pagar o la que compensó. Mismo permiso que `tributos_anular`. */
export async function anularOrden(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tributos.emitir')) return { ok: false, error: SOLO_CONTABILIDAD }
  const analisis = z.object({ id: z.guid(), motivo: MOTIVO }).safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tributos_anular', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'La orden no se anuló. Recarga la pantalla.' }
  repintar()
  return { ok: true, mensaje: 'Orden anulada: queda con su número y su motivo.' }
}

/**
 * Tesorería paga la orden aprobada, entera, con su constancia ya subida a
 * Storage: la base deja el egreso en la cuenta de la caja que eligió y a
 * Contabilidad le llega el aviso. Mismos permisos que `tributos_pagar`.
 */
export async function pagarOrden(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tesoreria.registrar_pagos')) return { ok: false, error: SOLO_TESORERIA }
  if (!perfil.permisos.includes('tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const analisis = z
    .object({
      id: z.guid(),
      orden_id: z.guid(),
      fecha_pago: z.iso.date('Elige el día del pago.'),
      operacion: z
        .string()
        .min(1, 'Escribe el número de operación que sale en la constancia.')
        .max(60, 'El número de operación pasa de 60 caracteres.'),
      ruta: z.string().min(1, 'Adjunta la constancia del pago.').max(200),
      ...camposDeLaCuenta('pago'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      orden_id: dato(formulario, 'orden_id'),
      fecha_pago: dato(formulario, 'fecha_pago'),
      operacion: dato(formulario, 'operacion'),
      ruta: dato(formulario, 'ruta'),
      ...leerCuenta(formulario),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el pago.' }
  const d = analisis.data
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, 'pago')
  if (entretanto) return { ok: false, error: entretanto }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tributos_pagar', {
    p_id: d.id,
    p_orden_id: d.orden_id,
    p_fecha_pago: d.fecha_pago,
    p_operacion: d.operacion,
    p_ruta: d.ruta,
    p_caja: d.caja_id,
    p_monto_cuenta: montoDeLaCuenta(d.monto_cuenta),
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El pago no quedó registrado. Recarga la pantalla.' }

  const caja = await cajaTrasElPago(ORIGEN, d.id, d.caja_id, d.fecha_pago, 'pago')
  repintar({ caja: true })
  return { ok: true, mensaje: `Pago registrado con su constancia: Contabilidad recibió el aviso. ${caja}`.trim() }
}

/** Tesorería anula un pago mal registrado: la orden vuelve a quedar por pagar y la caja anula su egreso. */
export async function anularPagoDeOrden(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tesoreria.registrar_pagos')) return { ok: false, error: SOLO_TESORERIA }
  const analisis = z.object({ id: z.guid(), motivo: MOTIVO }).safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tributos_anular_pago', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El pago no se anuló. Recarga la pantalla.' }
  const caja = await cajaTrasAnular(ORIGEN, analisis.data.id, 'pago')
  repintar({ caja: true })
  return { ok: true, mensaje: `Pago anulado: la orden vuelve a quedar por pagar. ${caja}`.trim() }
}
