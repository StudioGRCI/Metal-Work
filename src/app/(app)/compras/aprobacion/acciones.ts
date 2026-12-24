'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { FALTA_LO_QUE_SE_VIO, mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { REGLAS_DE_COMPRAS } from '@/lib/dominio/seguir-sin-esperar'
import { seguirSinEsperar } from '@/lib/entre-areas/seguir'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function refrescar() {
  revalidatePath('/compras/aprobacion')
  revalidatePath('/compras')
  revalidatePath('/compras/ordenes')
  revalidatePath('/compras/servicios')
  revalidatePath('/recojos')
  revalidatePath('/compras/gestion')
  revalidatePath('/ordenes/[id]', 'page')
}

/** La bandeja trae órdenes de compra (OC) y de servicio (OS); cada una se decide con su función. */
const TIPO = z.enum(['OC', 'OS']).catch('OC')

/**
 * La regla la fija quien tenga `compras.configurar_aprobacion`, el mismo
 * permiso que exige `fijar_regla_aprobacion_compras` en la base.
 */
export async function fijarReglaAprobacion(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.configurar_aprobacion')) {
    return { ok: false, error: 'Tu perfil no puede cambiar la regla de aprobación de compras.' }
  }
  const analisis = z
    .object({
      activa: z.enum(['true', 'false']),
      monto_desde: z.coerce
        .number({ message: 'Indica el monto en soles.' })
        .min(0, 'El monto va de 0 en adelante.')
        .max(999999999, 'El monto es demasiado grande.')
        .multipleOf(0.01, 'El monto lleva como máximo dos decimales.'),
      rol_aprobador: z.guid('Elige el puesto que aprobará las compras.'),
    })
    .safeParse({ activa: datos.get('activa'), monto_desde: datos.get('monto_desde'), rol_aprobador: datos.get('rol_aprobador') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la regla.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fijar_regla_aprobacion_compras', {
    p_activa: analisis.data.activa === 'true',
    p_monto_desde: analisis.data.monto_desde,
    p_rol_aprobador: analisis.data.rol_aprobador,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }

  refrescar()
  return {
    ok: true,
    mensaje:
      analisis.data.activa === 'true'
        ? 'Regla guardada. Desde ahora, las compras nuevas que lleguen a ese monto esperan aprobación.'
        : 'Regla guardada y apagada: las compras no piden aprobación.',
  }
}

/**
 * Lo que la tarjeta mostraba (`loQueSeVe`, en `src/lib/datos/aprobacion-compras.ts`).
 * La base lo compara con la orden de ese momento: si Logística la corrigió
 * mientras se miraba, no decide y dice qué cambió (migración 20270110100000).
 * Lo que no esté escrito aquí se descarta sin aviso y la base no lo compara: un
 * dato nuevo en `loQueSeVe` se agrega también aquí.
 */
const VISTO = {
  OC: z.object({
    monto: z.number(),
    moneda: z.string(),
    con_factura: z.boolean().optional(),
    condicion: z.string(),
    dias: z.number().int(),
    codigos: z.array(z.string()),
    // El de la orden misma. En la que compra insumos de RQ no viene.
    codigo: z.string().optional(),
    fecha: z.string().nullable(),
    // El código, la cantidad, el precio, el precio con IGV, el nombre y la unidad de cada insumo.
    lineas: z.array(z.tuple([z.string(), z.number(), z.number().nullable(), z.number().nullable(), z.string(), z.string()])),
  }),
  OS: z.object({
    codigo: z.string().optional(),
    lleva_igv: z.boolean().optional(),
    detraccion: z.object({ afecta: z.boolean().nullable(), codigo: z.string().nullable(), motivo: z.string().nullable() }).optional(),
    fecha: z.string().nullable(),
  }),
}

/** Lo visto que viene en el envío, o `null` si no viene (una pestaña de antes) o no se entiende. */
function loVisto(tipo: 'OC' | 'OS', datos: FormData) {
  try {
    return VISTO[tipo].safeParse(JSON.parse(String(datos.get('visto')))).data ?? null
  } catch {
    return null
  }
}

/** Aprueba o rechaza en la base, solo si la orden es la que se vio. */
async function decidir(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orden: { tipo: 'OC' | 'OS'; id: string; visto: NonNullable<ReturnType<typeof loVisto>> },
  motivo: string | null,
) {
  const decision = { p_aprueba: motivo === null, p_motivo: motivo, p_visto: orden.visto }
  return orden.tipo === 'OS'
    ? supabase.rpc('decidir_servicio_segun_lo_visto', { p_id: orden.id, ...decision })
    : supabase.rpc('decidir_compra_segun_lo_visto', { p_compra: orden.id, ...decision })
}

// Aprobar y rechazar no se cruzan con un permiso aquí: quien aprueba es un
// puesto que fija Gerencia, y eso lo comprueba la función de la base
// (`es_aprobador_compras`). La pantalla solo muestra los botones a ese puesto.
export async function aprobarCompra(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  await exigirSesion()
  const id = z.guid().safeParse(datos.get('id'))
  if (!id.success) return { ok: false, error: 'No se reconoció la orden. Vuelve a cargar la pantalla.' }
  const tipo = TIPO.parse(datos.get('tipo'))
  const visto = loVisto(tipo, datos)
  if (!visto) return { ok: false, error: FALTA_LO_QUE_SE_VIO }

  const supabase = await createClient()
  // La OS cuyo proveedor no tiene cuenta (regla 28 en «Avisa», entrega 3): con el
  // motivo, Gerencia la aprueba y Logística recibe el aviso para registrar la cuenta.
  if (tipo === 'OS') {
    const noSigue = await seguirSinEsperar(supabase, datos, REGLAS_DE_COMPRAS.aprobarSinCuenta, 'ORDEN_SERVICIO', id.data, 'Logística')
    if (noSigue) return { ok: false, error: noSigue }
  }
  const { error } = await decidir(supabase, { tipo, id: id.data, visto }, null)
  if (error) return { ok: false, error: mensajeDeError(error) }

  // Si entretanto el proveedor ya tenía su cuenta, no se abrió pendiente: el
  // mensaje dice lo que la base hizo, no lo que se pidió.
  // Si no se puede leer, el mensaje neutro: no promete un aviso que no se sabe si salió.
  let sinCuenta = false
  if (tipo === 'OS' && datos.has('motivo_para_seguir')) {
    const abierto = await supabase
      .from('pendientes_entre_areas')
      .select('id', { count: 'exact', head: true })
      .eq('regla_codigo', REGLAS_DE_COMPRAS.aprobarSinCuenta)
      .eq('documento_id', id.data)
      .eq('estado', 'ABIERTO')
    if (abierto.error) console.error(`No se pudo leer si la OS quedó con su pendiente: ${abierto.error.message}`)
    sinCuenta = !abierto.error && (abierto.count ?? 0) > 0
  }
  refrescar()
  // Cortos: se leen en la tarjeta, detrás del número, donde estaban los botones.
  return {
    ok: true,
    mensaje:
      tipo === 'OS'
        ? sinCuenta
          ? 'Aprobada sin la cuenta del proveedor. Logística recibe el aviso para registrarla antes del pago.'
          : 'Aprobada. Logística ya puede encargar el trabajo.'
        : 'Aprobada. Quien la emitió recibe el aviso.',
  }
}

export async function rechazarCompra(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  await exigirSesion()
  const analisis = z
    .object({
      id: z.guid(),
      motivo: z
        .string()
        .trim()
        .min(10, 'Cuenta por qué se rechaza, en al menos 10 caracteres: Logística lo lee para corregir la compra.')
        .max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({ id: datos.get('id'), motivo: datos.get('motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el motivo.' }
  const tipo = TIPO.parse(datos.get('tipo'))
  const visto = loVisto(tipo, datos)
  if (!visto) return { ok: false, error: FALTA_LO_QUE_SE_VIO }

  const supabase = await createClient()
  const { error } = await decidir(supabase, { tipo, id: analisis.data.id, visto }, analisis.data.motivo)
  if (error) return { ok: false, error: mensajeDeError(error) }

  refrescar()
  return {
    ok: true,
    mensaje:
      tipo === 'OS'
        ? 'Rechazada. Logística recibió el motivo.'
        : 'Rechazada. Quien la emitió recibe el motivo.',
  }
}

// Anular, como aprobar y rechazar, lo comprueba la base (`es_aprobador_compras`)
// y además que la OC no tenga nada entrado ni pagado (`motivo_para_no_anular_compra`).
export async function anularCompra(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  await exigirSesion()
  const analisis = z
    .object({
      id: z.guid(),
      motivo: z
        .string()
        .trim()
        .min(10, 'Cuenta por qué se anula, en al menos 10 caracteres: queda en la OC y le llega a Logística.')
        .max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({ id: datos.get('id'), motivo: datos.get('motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el motivo.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('anular_orden_compra', { p_compra: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }

  refrescar()
  revalidatePath('/adquisiciones')
  revalidatePath('/requerimientos')
  return {
    ok: true,
    mensaje: 'Compra anulada. Logística recibió el motivo; si venía de un requerimiento, sus insumos volvieron a quedar por comprar. Su PDF sale como ANULADA.',
  }
}
