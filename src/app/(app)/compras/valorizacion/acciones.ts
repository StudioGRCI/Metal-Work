'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { CON_IGV_DEL_FORMULARIO, PRECIO_DE_COMPRA, precioParaLaBase } from '@/lib/precio-de-compra'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor : ''
}

/**
 * Logística fija el precio de un material del almacén. No corrige el anterior:
 * agrega uno nuevo, vigente desde ahora, y lo que ya salió conserva el suyo.
 * `valorizar_material` exige `almacen.valorizar`, el mismo permiso que se pide
 * aquí. Es solo de Logística: Gerencia mira el costo, no fija precios.
 */
export async function valorizarMaterial(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.valorizar')) return { ok: false, error: 'No tienes permiso para fijar el precio de los materiales del almacén.' }

  const v = z.object({
    operacion_id: z.guid(),
    material_id: z.guid(),
    // Como se escribió, con IGV o sin IGV y hasta diez decimales: el almacén se
    // valoriza sin IGV y la base le quita el 18 % al que lo trae (20261203510000).
    precio: PRECIO_DE_COMPRA,
    con_igv: CON_IGV_DEL_FORMULARIO,
    moneda: z.enum(['PEN', 'USD']),
    observacion: z.string().trim().max(300),
  }).safeParse({
    operacion_id: dato(formulario, 'operacion_id'),
    material_id: dato(formulario, 'material_id'),
    precio: dato(formulario, 'precio'),
    con_igv: dato(formulario, 'con_igv') || undefined,
    moneda: dato(formulario, 'moneda'),
    observacion: dato(formulario, 'observacion'),
  })
  if (!v.success) return { ok: false, error: 'Indica el precio unitario (con punto decimal y hasta diez decimales) y la moneda.' }

  const db = await createClient()
  const { data, error } = await db.rpc('valorizar_material', {
    p_id: v.data.operacion_id,
    p_material: v.data.material_id,
    p_precio: precioParaLaBase(v.data.precio),
    p_moneda: v.data.moneda,
    p_observacion: v.data.observacion,
    p_con_igv: v.data.con_igv,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.operacion_id) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/compras/valorizacion')
  return { ok: true, mensaje: 'Precio fijado: vale desde ahora para las salidas de este material. Si su última compra fue con OC, manda el de la OC.' }
}
