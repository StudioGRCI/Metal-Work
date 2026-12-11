import 'server-only'

import { cache } from 'react'

import { createClient } from '@/lib/supabase/server'
import { filtrosDeBusqueda } from '@/lib/dominio/busqueda'
import { paginaQueExiste } from '@/lib/dominio/paginas'

export type MaterialDelCatalogo = {
  id: string
  codigo: string
  codigo_almacen_origen: string | null
  unidad_pendiente: boolean
  descripcion: string
  especificacion_tecnica: string | null
  activo: boolean
  categoria: { id: string; nombre: string } | null
  unidad: { id: string; codigo: string; nombre: string } | null
}

const TAMANO_PAGINA = 50

/**
 * El filtro que deja fuera los insumos de la base de Administración (categorías
 * ADM_…): el catálogo de Diseño e Ingeniería y el desglose de la OT no los
 * listan, ni los corrigen ni los retiran (pedido 24: las dos bases no se
 * mezclan). Va como `or` para no perder un material sin categoría. Devuelve
 * `null` si no hay categorías de oficina. Una sola lectura por pedido (`cache`).
 */
export const filtroSinInsumosDeOficina = cache(async (): Promise<string | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.from('categorias_material').select('id').like('codigo', 'ADM\\_%')
  if (error) throw new Error(`No se pudieron leer las categorías de la oficina: ${error.message}`)
  const ids = (data ?? []).map((c) => c.id)
  return ids.length ? `categoria_id.is.null,categoria_id.not.in.(${ids.join(',')})` : null
})

/**
 * Catálogo de Diseño y Almacén, incluida la codificación original del Excel.
 * Sin los insumos de la base de Administración: esos los lleva ella en
 * Insumos de oficina.
 */
export async function listarCatalogoMateriales(
  filtros: { busqueda?: string; inactivos?: boolean; unidadPendiente?: boolean; pagina?: number } = {},
): Promise<{ materiales: MaterialDelCatalogo[]; total: number; tamanoPagina: number; pagina: number }> {
  const supabase = await createClient()

  const pagina = Math.max(1, Math.floor(filtros.pagina ?? 1))
  const sinOficina = await filtroSinInsumosDeOficina()

  let consulta = supabase
    .from('materiales')
    .select(
      'id, codigo, codigo_almacen_origen, unidad_pendiente, descripcion, especificacion_tecnica, activo, categoria:categorias_material(id, nombre), unidad:unidades_medida(id, codigo, nombre)',
      { count: 'exact' },
    )
    .order('descripcion')
    // Desempate: hay materiales con la misma descripción (once esmeriles en
    // producción), y sin él cada página los ordenaba distinto; uno salía en dos
    // páginas y otro en ninguna (2026-10-20).
    .order('codigo')
    .order('id')
    .range((pagina - 1) * TAMANO_PAGINA, pagina * TAMANO_PAGINA - 1)

  if (!filtros.inactivos) consulta = consulta.eq('activo', true)
  if (sinOficina) consulta = consulta.or(sinOficina)
  // Solo los que esperan que alguien confirme en qué se cuentan (el Excel no lo dice).
  if (filtros.unidadPendiente) consulta = consulta.eq('unidad_pendiente', true)

  for (const filtro of filtrosDeBusqueda(['descripcion', 'codigo'], filtros.busqueda)) consulta = consulta.or(filtro)

  const { data, count, error } = await consulta
  // Una página que ya no existe se cambia por la última que sí hay.
  const otra = await paginaQueExiste(pagina, TAMANO_PAGINA, { error, count, filas: data?.length ?? 0 }, async () => (await listarCatalogoMateriales({ ...filtros, pagina: 1 })).total)
  if (otra) return listarCatalogoMateriales({ ...filtros, pagina: otra })
  if (error) throw new Error(`No se pudo leer el catálogo de materiales: ${error.message}`)
  return { materiales: (data ?? []) as unknown as MaterialDelCatalogo[], total: count ?? 0, tamanoPagina: TAMANO_PAGINA, pagina }
}

/**
 * Cuántos materiales en uso esperan que se confirme su unidad. Es el aviso que
 * antes iba en ámbar en cada fila del catálogo: repetido en 572 filas dejaba de
 * avisar (plan de orden y diseño, entrega 5). Con la búsqueda puesta cuenta
 * solo lo buscado, como la lista. Si no se puede contar devuelve `null` y la
 * pantalla sigue sin la cifra.
 */
export async function materialesConUnidadPendiente(busqueda?: string): Promise<number | null> {
  const supabase = await createClient()
  let consulta = supabase.from('materiales').select('id', { count: 'exact', head: true }).eq('activo', true).eq('unidad_pendiente', true)
  const sinOficina = await filtroSinInsumosDeOficina().catch((e: Error) => {
    console.error('[materiales] categorías de la oficina:', e.message)
    return null
  })
  if (sinOficina) consulta = consulta.or(sinOficina)
  for (const filtro of filtrosDeBusqueda(['descripcion', 'codigo'], busqueda)) consulta = consulta.or(filtro)
  const { count, error } = await consulta
  if (error) {
    console.error('[materiales] unidades por confirmar:', error.message)
    return null
  }
  return count ?? 0
}

/** Las categorías y unidades para dar de alta un material. */
export async function catalogosDeMateriales() {
  const supabase = await createClient()

  const [categorias, unidades] = await Promise.all([
    supabase
      .from('categorias_material')
      .select('id, codigo, nombre')
      .eq('activo', true)
      // Las de la oficina (ADM_…) son de la base de Administración: el alta de
      // un material del taller no las ofrece (pedido 24).
      .not('codigo', 'like', 'ADM\\_%')
      .order('orden_visual')
      .order('nombre'),
    supabase.from('unidades_medida').select('id, codigo, nombre').eq('activo', true).order('codigo'),
  ])

  if (categorias.error || unidades.error) {
    throw new Error('No se pudieron cargar las categorías o unidades de materiales.')
  }

  return {
    categorias: categorias.data ?? [],
    unidades: unidades.data ?? [],
  }
}
