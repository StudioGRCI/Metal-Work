'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor : ''
}

const SOLO_TESORERIA = 'Los gastos del mes los registra Tesorería, con el comprobante de su pago.'


/**
 * Tesorería registra un gasto del mes que no es de una OT —luz, agua, internet,
 * depreciación— con el día en que lo pagó y su comprobante (observaciones de
 * Administración, pedido 15). El archivo ya subió desde el navegador a
 * `gastos-del-mes/{id}/…`; aquí se anota. El mes es el del consumo (la luz de
 * noviembre pagada en diciembre es de noviembre), y el gasto se reparte por
 * horas entre las unidades de ese mes, como antes.
 * `registrar_gasto_del_mes` exige `tesoreria.gastos_del_mes`, el mismo permiso
 * que se pide aquí; la depreciación no es un pago y no lleva comprobante.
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
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.id) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/costos/gastos-generales')
  return {
    ok: true,
    mensaje: conArchivo
      ? 'Gasto registrado con su comprobante: entra al costo de cada unidad por sus horas de ese mes.'
      : 'Depreciación registrada: entra al costo de cada unidad por sus horas de ese mes.',
  }
}

/** Anular, nunca borrar: el gasto queda a la vista con el motivo, quién y cuándo. Lo anula Tesorería, que lo registró. */
export async function anularGastoDelMes(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.gastos_del_mes')) return { ok: false, error: SOLO_TESORERIA }

  const v = z.object({
    id: z.guid(),
    motivo: z.string().trim().min(5).max(300),
  }).safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!v.success) return { ok: false, error: 'Escribe el motivo de la anulación (de 5 a 300 caracteres).' }

  const db = await createClient()
  const { data, error } = await db.rpc('anular_gasto_del_mes', { p_id: v.data.id, p_motivo: v.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.id) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/costos/gastos-generales')
  return { ok: true, mensaje: 'Gasto anulado: deja de sumar en el costo de los códigos internos.' }
}
