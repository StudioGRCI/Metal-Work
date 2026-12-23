'use server'

import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/** Un RQ que todavía pide el material sin compra viva, o una OC aprobada que todavía no termina de llegar. */
export type AbiertoDelMaterial = {
  material: string
  tipo: 'REQUERIMIENTO' | 'ORDEN_COMPRA'
  documento: string
  /** «RQ-0001-2026», «OC-0003-MW» u «OC sin número (ref. …)». */
  numero: string
  codigo_interno: string | null
  /** Lo que el RQ todavía no tiene, o lo que falta llegar de la OC. */
  cantidad: number
  /** La del pedido: el RQ en la que lo pidió, la OC en la del material. */
  unidad: string | null
  /** El del documento: «POR_ATENDER» dice que el RQ todavía espera la revisión de stock. */
  estado: string | null
}

/**
 * Lo abierto de esos materiales (entrega 4 del plan de áreas conectadas): la
 * compra directa, «Llegó material» y el ingreso general lo ofrecen para unirse
 * al RQ o a la OC en vez de registrar por fuera. Con el RLS de quien pregunta
 * (`abiertos_del_material` es `security invoker`): cada puesto ve lo suyo.
 */
export async function abiertosDelMaterial(ids: string[]): Promise<ResultadoAccion<AbiertoDelMaterial[]>> {
  const analisis = z.array(z.guid()).max(200).safeParse(ids)
  if (!analisis.success) return { ok: false, error: 'Vuelve a cargar la pantalla.' }
  if (analisis.data.length === 0) return { ok: true, datos: [] }
  await exigirSesion()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('abiertos_del_material', { p_materiales: [...new Set(analisis.data)] })
  if (error) return { ok: false, error: mensajeDeError(error) }
  return {
    ok: true,
    datos: (data ?? []).flatMap((f) =>
      f.material && f.documento && f.numero && (f.tipo === 'REQUERIMIENTO' || f.tipo === 'ORDEN_COMPRA')
        ? [{ material: f.material, tipo: f.tipo, documento: f.documento, numero: f.numero, codigo_interno: f.codigo_interno, cantidad: Number(f.cantidad ?? 0), unidad: f.unidad ?? null, estado: f.estado }]
        : [],
    ),
  }
}
