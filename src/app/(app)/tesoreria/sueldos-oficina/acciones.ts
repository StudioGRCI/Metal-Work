'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { camposDeLaCuenta, leerCuenta, loAnotadoEntretanto, montoDeLaCuenta, SIN_CAJA } from '@/lib/caja-del-pago'
import { cajaTrasAnular, cajaTrasElPago } from '@/lib/datos/caja'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * Tesorería paga los sueldos de la oficina que registró RR. HH. (migración
 * 20270124100000). Las dos exigen `tesoreria.registrar_pagos`, el mismo permiso
 * que piden las funciones de la base, y pagar pide además `tesoreria.caja`: el
 * egreso sale de una cuenta.
 */

const NO_PAGA = 'Los sueldos de la oficina los paga Tesorería.'
const ORIGEN = 'PAGO_OFICINA'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

function repintar() {
  revalidatePath('/tesoreria/sueldos-oficina')
  revalidatePath('/tesoreria/caja-diaria')
  revalidatePath('/rrhh/pagos-oficina')
  revalidatePath('/rrhh/personal/[id]', 'page')
}

/**
 * Registrar el depósito de un sueldo desde la cuenta de la caja que eligió: la
 * base deja ahí su egreso, sin el nombre, y a RR. HH. le llega el aviso. El id
 * llega de la pantalla: un reintento no registra otro.
 */
export async function pagarSueldo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA }
  if (!perfil.permisos.includes('tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const analisis = z
    .object({
      id: z.guid(),
      pago_id: z.guid(),
      fecha_pago: z.iso.date('Elige el día del pago.'),
      monto: z.coerce.number('Escribe cuánto se depositó, en soles.').positive('Escribe cuánto se depositó, en soles, mayor que cero.'),
      operacion: z.string().max(60, 'El número de operación pasa de 60 caracteres.'),
      ...camposDeLaCuenta('pago'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      pago_id: dato(formulario, 'pago_id'),
      fecha_pago: dato(formulario, 'fecha_pago'),
      monto: dato(formulario, 'monto').replace(/[\s,]/g, ''),
      operacion: dato(formulario, 'operacion'),
      ...leerCuenta(formulario),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el pago.' }
  const d = analisis.data
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, 'pago')
  if (entretanto) return { ok: false, error: entretanto }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tesoreria_pagar_sueldo_oficina', {
    p_id: d.id,
    p_pago_id: d.pago_id,
    p_fecha_pago: d.fecha_pago,
    p_monto: d.monto,
    p_operacion: d.operacion || null,
    p_caja: d.caja_id,
    p_monto_cuenta: montoDeLaCuenta(d.monto_cuenta),
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El pago no quedó registrado. Recarga la pantalla.' }

  const caja = await cajaTrasElPago(ORIGEN, d.id, d.caja_id, d.fecha_pago, 'pago')
  repintar()
  return { ok: true, mensaje: `Pago registrado: Recursos Humanos recibe el aviso. ${caja}`.trim() }
}

/** Anular un pago mal registrado: el sueldo vuelve a quedar por pagar y la caja anula su egreso. */
export async function anularPagoSueldo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!perfil.permisos.includes('tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA }
  const analisis = z
    .object({
      id: z.guid(),
      motivo: z.string().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(300, 'El motivo pasa de 300 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tesoreria_anular_pago_sueldo_oficina', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El pago no se anuló. Recarga la pantalla.' }
  const caja = await cajaTrasAnular(ORIGEN, analisis.data.id, 'pago')
  repintar()
  return { ok: true, mensaje: `Pago anulado: el sueldo vuelve a quedar por pagar. ${caja}`.trim() }
}
