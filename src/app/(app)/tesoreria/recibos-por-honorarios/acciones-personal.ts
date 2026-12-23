'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { camposDeLaCuenta, leerCuenta, loAnotadoEntretanto, montoDeLaCuenta, SIN_CAJA } from '@/lib/caja-del-pago'
import { cajaTrasAnular, cajaTrasElPago } from '@/lib/datos/caja'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * Tesorería paga el recibo por honorarios del personal que Gerencia aprobó
 * (pedido 14; migración 20261214200000). Las dos exigen
 * `tesoreria.registrar_pagos`, el mismo permiso que piden las funciones de la
 * base, y pagar pide además `tesoreria.caja`: el egreso sale de una cuenta.
 */

const NO_PAGA = 'Los recibos por honorarios del personal los paga Tesorería.'
const ORIGEN = 'PAGO_RXH_PERSONAL'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

function repintar(trabajadorId: string) {
  revalidatePath('/tesoreria/recibos-por-honorarios')
  revalidatePath('/rrhh/recibos-por-honorarios')
  revalidatePath(`/rrhh/personal/${trabajadorId}`)
  revalidatePath('/tesoreria/caja-diaria')
}

/**
 * Registrar el pago del neto con su voucher, ya subido a Storage, desde la
 * cuenta de la caja que eligió: la base deja ahí su egreso y a RR. HH. le
 * llega el aviso. El id llega de la pantalla: un reintento no registra otro.
 */
export async function pagarRxhPersonal(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA }
  if (!perfil.permisos.includes('tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const analisis = z
    .object({
      id: z.guid(),
      rxh_id: z.guid(),
      trabajador_id: z.guid(),
      fecha_pago: z.iso.date('Elige el día del pago.'),
      operacion: z.string().max(60, 'El número de operación pasa de 60 caracteres.'),
      ruta: z.string().min(1, 'Adjunta el voucher.').max(200),
      ...camposDeLaCuenta('pago'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      rxh_id: dato(formulario, 'rxh_id'),
      trabajador_id: dato(formulario, 'trabajador_id'),
      fecha_pago: dato(formulario, 'fecha_pago'),
      operacion: dato(formulario, 'operacion'),
      ruta: dato(formulario, 'ruta'),
      ...leerCuenta(formulario),
    })
  if (!analisis.success)
    return {
      ok: false,
      error: analisis.error.issues[0]?.message ?? 'Revisa el pago.',
    }
  const d = analisis.data
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, 'pago')
  if (entretanto) return { ok: false, error: entretanto }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tesoreria_pagar_rxh_personal', {
    p_id: d.id,
    p_rxh_id: d.rxh_id,
    p_fecha_pago: d.fecha_pago,
    p_operacion: d.operacion || null,
    p_ruta: d.ruta,
    p_caja: d.caja_id,
    p_monto_cuenta: montoDeLaCuenta(d.monto_cuenta),
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id)
    return {
      ok: false,
      error: 'El pago no quedó registrado. Recarga la pantalla.',
    }

  const caja = await cajaTrasElPago(ORIGEN, d.id, d.caja_id, d.fecha_pago, 'pago')
  repintar(d.trabajador_id)
  return {
    ok: true,
    mensaje: `Pago registrado con su voucher: RR. HH. recibe el aviso. ${caja}`.trim(),
  }
}

/** Anular un pago mal registrado: el recibo vuelve a quedar por pagar y la caja anula su egreso. */
export async function anularPagoRxhPersonal(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA }
  const analisis = z
    .object({
      id: z.guid(),
      trabajador_id: z.guid(),
      motivo: z.string().trim().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      trabajador_id: dato(formulario, 'trabajador_id'),
      motivo: dato(formulario, 'motivo'),
    })
  if (!analisis.success)
    return {
      ok: false,
      error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.',
    }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tesoreria_anular_pago_rxh_personal', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El pago no se anuló. Recarga la pantalla.' }
  const caja = await cajaTrasAnular(ORIGEN, analisis.data.id, 'pago')
  repintar(analisis.data.trabajador_id)
  return {
    ok: true,
    mensaje: `Pago anulado: el recibo vuelve a quedar por pagar. ${caja}`.trim(),
  }
}
