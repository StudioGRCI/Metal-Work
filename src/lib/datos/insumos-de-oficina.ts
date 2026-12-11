import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { esCategoriaDeOficina } from '@/lib/dominio/insumos-de-oficina'
import { createClient } from '@/lib/supabase/server'

export type InsumoDeOficina = {
  id: string
  codigo: string | null
  descripcion: string
  activo: boolean
  unidad: string | null
  categoria: string | null
  /** El código de su categoría: ADM_… si es de la oficina, ALM_… si se sumó del catálogo de Almacén. */
  categoriaCodigo: string | null
}

export type OpcionDeCatalogo = { id: string; codigo: string; nombre: string }

/**
 * La base de insumos de Administración (pedido 24, migraciones 20261212100000
 * y 20261212110000): los materiales con la marca `de_oficina`, con su código
 * ADM-…, y lo que hace falta para dar de alta uno nuevo o sumar uno del
 * catálogo de Almacén. Lo lee cualquier usuario activo (`ver_materiales`); lo
 * cambia solo `requerimientos.administracion`, en la base.
 */
export async function cargarInsumosDeOficina() {
  const supabase = await createClient()
  const [insumos, categorias, unidades] = await Promise.all([
    todasLasFilas(
      () =>
        supabase
          .from('materiales')
          .select('id, codigo, descripcion, activo, unidad:unidades_medida(codigo), categoria:categorias_material(codigo, nombre)')
          .eq('de_oficina', true),
      ['codigo.asc.nullslast', 'id'],
    ),
    supabase.from('categorias_material').select('id, codigo, nombre').eq('activo', true).like('codigo', 'ADM\\_%').order('orden_visual'),
    supabase.from('unidades_medida').select('id, codigo, nombre').eq('activo', true).order('codigo'),
  ])
  if (insumos.error) throw new Error(`No se pudo leer la base de insumos de oficina: ${insumos.error.message}`)
  if (categorias.error || unidades.error) throw new Error('No se pudieron leer las categorías o las unidades de la oficina.')

  return {
    insumos: (insumos.data ?? []).map(
      (m): InsumoDeOficina => ({
        id: m.id,
        codigo: m.codigo,
        descripcion: m.descripcion,
        activo: m.activo,
        unidad: m.unidad?.codigo ?? null,
        categoria: m.categoria?.nombre ?? null,
        categoriaCodigo: m.categoria?.codigo ?? null,
      }),
    ),
    categorias: (categorias.data ?? []).filter((c) => esCategoriaDeOficina(c.codigo)) as OpcionDeCatalogo[],
    unidades: (unidades.data ?? []) as OpcionDeCatalogo[],
  }
}
