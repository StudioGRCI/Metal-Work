'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { camposDeLaCuenta, leerCuenta, loAnotadoEntretanto, montoDeLaCuenta, SIN_CAJA } from '@/lib/caja-del-pago'
import { cajaTrasAnular, cajaTrasElPago } from '@/lib/datos/caja'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor : ''
}

const SOLO_TESORERIA = 'Los gastos del mes los registra Tesorería, con el comprobante de su pago.'
const ORIGEN = 'GASTO_DEL_MES'

function repintar() {
  revalidatePath('/costos/gastos-generales')
  revalidatePath('/tesoreria/caja-diaria')
}

/**
 * Tesorería registra un gasto del mes que no es de una OT —luz, agua, internet,
 * depreciación— con el día en que lo pagó y su comprobante (observaciones de
 * Administración, pedido 15). El archivo ya subió desde el navegador a
 * `gastos-del-mes/{id}/…`; aquí se anota. El mes es el del consumo (la luz de
 * noviembre pagada en diciembre es de noviembre), y el gasto se reparte por
 * horas entre las unidades de ese mes, como antes.
 * `registrar_gasto_del_mes` exige `tesoreria.gastos_del_mes`, el mismo permiso
 * que se pide aquí; la depreciación no es un pago y no lleva comprobante.
 * Lo demás sale de la cuenta elegida y la caja diaria se mueve sola (migración
 * 20270104300000): por eso pide también `tesoreria.caja`, como todo pago.
 */
export async function registrarGastoDelMes(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.gastos_del_mes')) return { ok: false, error: SOLO_TESORERIA }

  const v = z.object({
    id: z.guid(),
    periodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    fecha_pago: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    concepto: z.string().regex(/^[A-Z_]{2,40}$/),
    descripcion: z.string().trim().min(3).max(300),
    monto: z.coerce.number().positive().max(9999999999).multipleOf(0.01),
    moneda: z.enum(['PEN', 'USD']),
    ruta: z.string().max(300),
    nombre: z.string().max(200),
  }).safeParse({
    id: dato(formulario, 'id'),
    periodo: dato(formulario, 'periodo'),
    fecha_pago: dato(formulario, 'fecha_pago'),
    concepto: dato(formulario, 'concepto'),
    descripcion: dato(formulario, 'descripcion'),
    monto: dato(formulario, 'monto'),
    moneda: dato(formulario, 'moneda'),
    ruta: dato(formulario, 'ruta'),
    nombre: dato(formulario, 'nombre'),
  })
  if (!v.success) {
    return { ok: false, error: 'Revisa el mes del gasto, el día del pago, el concepto, el detalle (3 a 300 caracteres), el importe y la moneda.' }
  }
  const conArchivo = v.data.ruta !== ''

  // La depreciación no sale de ninguna cuenta: la base la rechaza con una.
  let cuenta: { caja_id: string; monto_cuenta: string } | null = null
  if (!v.data.concepto.startsWith('DEPRECIACION_')) {
    if (!puede(perfil, 'tesoreria.caja')) return { ok: false, error: SIN_CAJA }
    const c = z.object(camposDeLaCuenta('pago')).safeParse(leerCuenta(formulario))
    if (!c.success) return { ok: false, error: c.error.issues[0]?.message ?? 'Elige la cuenta de la que salió el pago.' }
    cuenta = c.data
    // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
    const entretanto = await loAnotadoEntretanto(formulario, 'pago')
    if (entretanto) return { ok: false, error: entretanto }
  }

  const db = await createClient()
  const { data, error } = await db.rpc('registrar_gasto_del_mes', {
    p_id: v.data.id,
    p_periodo: `${v.data.periodo}-01`,
    p_fecha_pago: v.data.fecha_pago,
    p_concepto: v.data.concepto,
    p_descripcion: v.data.descripcion,
    p_monto: v.data.monto,
    p_moneda: v.data.moneda,
    p_comprobante_ruta: conArchivo ? v.data.ruta : null,
    p_comprobante_nombre: conArchivo ? v.data.nombre || 'comprobante' : null,
    p_caja: cuenta?.caja_id ?? null,
    p_monto_cuenta: cuenta ? montoDeLaCuenta(cuenta.monto_cuenta) : null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.id) return { ok: false, error: NO_TOCO_NADA }

  const caja = cuenta ? await cajaTrasElPago(ORIGEN, v.data.id, cuenta.caja_id, v.data.fecha_pago, 'pago') : ''
  repintar()
  return {
    ok: true,
    mensaje: cuenta
      ? `Gasto registrado con su comprobante: entra al costo de cada unidad por sus horas de ese mes. ${caja}`.trim()
      : 'Depreciación registrada: entra al costo de cada unidad por sus horas de ese mes.',
  }
}

/**
 * Anular, nunca borrar: el gasto queda a la vista con el motivo, quién y cuándo.
 * Lo anula Tesorería, que lo registró, y su egreso en la caja se anula con él.
 */
export async function anularGastoDelMes(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.gastos_del_mes')) return { ok: false, error: SOLO_TESORERIA }

  const v = z.object({
    id: z.guid(),
    motivo: z.string().trim().min(10).max(300),
  }).safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!v.success) return { ok: false, error: 'Escribe el motivo de la anulación (de 10 a 300 caracteres).' }

  const db = await createClient()
  const { data, error } = await db.rpc('anular_gasto_del_mes', { p_id: v.data.id, p_motivo: v.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.id) return { ok: false, error: NO_TOCO_NADA }

  const caja = await cajaTrasAnular(ORIGEN, v.data.id, 'pago')
  repintar()
  return { ok: true, mensaje: `Gasto anulado: deja de sumar en el costo de los códigos internos. ${caja}`.trim() }
}
