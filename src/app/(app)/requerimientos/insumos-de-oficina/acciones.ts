'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { CODIGOS_DE_TIPO_DE_OFICINA } from '@/lib/dominio/insumos-de-oficina'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

// El mismo permiso que exigen en la base `registrar_insumo_de_oficina` e
// `insumo_de_oficina` (migración 20261212100000): solo Administración agrega o
// saca un insumo de su base (pedido 24).
const PERMISO = 'requerimientos.administracion'
const SIN_PERMISO = 'Solo Administración agrega o saca insumos de su base.'

function alCambiar() {
  revalidatePath('/requerimientos/insumos-de-oficina')
  revalidatePath('/requerimientos')
  revalidatePath('/compras/mi-area')
}

const esquemaNuevo = z.object({
  id: z.guid('Vuelve a abrir la ventana: no se reconoció el envío.'),
  descripcion: z
    .string()
    .trim()
    .min(3, 'Escribe el nombre del insumo en al menos 3 caracteres.')
    .max(300, 'El nombre del insumo pasa de 300 caracteres.'),
  tipo: z.enum(CODIGOS_DE_TIPO_DE_OFICINA, 'Elige el tipo del insumo.'),
  categoria_id: z.guid('Elige la categoría del insumo.'),
  unidad_id: z.guid('Elige la unidad del insumo.'),
})

/** Un insumo nuevo en la base de Administración: la base le pone su código ADM-<TIPO>-<CAT>-<NNN>. */
export async function registrarInsumoDeOficina(_previo: unknown, datos: FormData): Promise<ResultadoAccion<{ codigo: string }>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, PERMISO)) return { ok: false, error: SIN_PERMISO }
  const r = esquemaNuevo.safeParse({
    id: datos.get('id'),
    descripcion: datos.get('descripcion'),
    tipo: datos.get('tipo'),
    categoria_id: datos.get('categoria_id'),
    unidad_id: datos.get('unidad_id'),
  })
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'Revisa los datos del insumo.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc('registrar_insumo_de_oficina', {
      p_id: r.data.id,
      p_descripcion: r.data.descripcion,
      p_tipo: r.data.tipo,
      p_categoria_id: r.data.categoria_id,
      p_unidad_id: r.data.unidad_id,
    })
    .single()
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data?.material_id) return { ok: false, error: NO_TOCO_NADA }

  alCambiar()
  return {
    ok: true,
    datos: { codigo: data.codigo ?? '' },
    mensaje: data.ya_estaba
      ? `${data.descripcion} ya estaba en el catálogo con el código ${data.codigo ?? 'que tenía'}: quedó en tu base.`
      : `${data.descripcion} quedó en tu base con el código ${data.codigo}.`,
  }
}

const esquemaCambio = z.object({ id: z.guid(), de_oficina: z.enum(['true', 'false']) })

/** Sumar a la base un material del catálogo de Almacén, o sacarlo de ella. El material sigue en el catálogo. */
export async function cambiarInsumoDeOficina(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, PERMISO)) return { ok: false, error: SIN_PERMISO }
  const r = esquemaCambio.safeParse({ id: datos.get('id'), de_oficina: datos.get('de_oficina') })
  if (!r.success) return { ok: false, error: 'Elige el insumo del catálogo.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc('insumo_de_oficina', { p_material: r.data.id, p_de_oficina: r.data.de_oficina === 'true' })
    .single()
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data?.id) return { ok: false, error: NO_TOCO_NADA }

  alCambiar()
  return {
    ok: true,
    mensaje: data.de_oficina
      ? `${data.descripcion} quedó en tu base de insumos.`
      : `${data.descripcion} salió de tu base; sigue en el catálogo de Almacén.`,
  }
}
