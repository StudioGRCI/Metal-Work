import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { catalogosDeMateriales, filtroSinInsumosDeOficina } from '@/lib/datos/materiales'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'

export type MaterialDeOrden = {
  id: string
  orden_id: string
  plano_id: string | null
  numero_plano: string | null
  plano_nombre: string | null
  etapa_id: string | null
  etapa: string | null
  area: string | null
  area_destino: 'MTZ' | 'PRD' | 'ACB'
  material_id: string
  material_codigo: string
  material: string
  especificacion_tecnica: string | null
  unidad: string | null
  cantidad: number
  observacion: string | null
  requerimiento_estado: string | null
}

/** La lista de materiales que Diseño escribió para la orden. */
export async function listaDeMateriales(ordenId: string): Promise<MaterialDeOrden[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_ot_materiales')
    .select(
      'id, orden_id, plano_id, numero_plano, plano_nombre, etapa_id, etapa, area, area_destino, material_id, material_codigo, material, especificacion_tecnica, unidad, cantidad, observacion',
    )
    .eq('orden_id', ordenId)
    .order('numero_plano', { nullsFirst: false })
    .order('material_codigo')
    .limit(500)

  if (error) throw new Error(`No se pudo leer la lista de materiales: ${error.message}`)
  return (data ?? []) as unknown as MaterialDeOrden[]
}

/** Lo que la pestaña carga de una vez: la lista y el catálogo para armarla. */
export async function materialesParaPantalla(ordenId: string, puedeVerAtencion: boolean) {
  const [materiales, catalogo, atencion] = await Promise.all([
    listaDeMateriales(ordenId),
    catalogoDeMateriales(ordenId),
    puedeVerAtencion ? estadoDeAtencion(ordenId) : Promise.resolve([]),
  ])
  const porLinea = new Map(atencion.map((linea) => [linea.ot_material_id, linea.estado]))
  return {
    materiales: materiales.map((material) => ({
      ...material,
      requerimiento_estado: porLinea.get(material.id) ?? null,
    })),
    catalogo,
  }
}

async function estadoDeAtencion(ordenId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('v_atencion_materiales')
    .select('ot_material_id, estado')
    .eq('orden_id', ordenId)
    .limit(500)

  if (error) throw new Error(`No se pudo leer el estado de los requerimientos: ${error.message}`)
  return data ?? []
}

export type OpcionMaterial = {
  id: string
  codigo: string
  descripcion: string
  unidad: string | null
  especificacion: string | null
}

export type CatalogoMateriales = {
  materiales: OpcionMaterial[]
  planos: { id: string; numero_plano: string; nombre: string }[]
  etapas: { id: string; nombre: string; area: string | null; areaCodigo: string | null }[]
  categorias: { id: string; codigo: string; nombre: string }[]
  unidades: { id: string; codigo: string; nombre: string }[]
}

/**
 * Lo que la pestaña necesita para armar la lista: el catálogo de materiales
 * —el chico de Diseño, sin stock ni almacén—, los planos y las etapas de esta
 * orden.
 */
export async function catalogoDeMateriales(ordenId: string): Promise<CatalogoMateriales> {
  const supabase = await createClient()
  // Los útiles de la oficina no van en el desglose de una OT (pedido 24). El
  // catálogo se lee entero, de mil en mil: con un tope, los últimos por orden
  // alfabético no se podían elegir y nada lo decía.
  const delTaller = filtroSinInsumosDeOficina().then((sinOficina) =>
    todasLasFilas(() => {
      const consulta = supabase
        .from('materiales')
        .select('id, codigo, descripcion, especificacion_tecnica, unidad:unidades_medida(codigo)')
        .eq('activo', true)
      return sinOficina ? consulta.or(sinOficina) : consulta
    }, ['descripcion', 'id']),
  )

  const [materiales, planos, etapas, areas, catalogos] = await Promise.all([
    delTaller,
    supabase
      .from('ot_planos')
      .select('id, numero_plano, nombre')
      .eq('orden_id', ordenId)
      .order('orden_secuencia'),
    supabase
      .from('ot_etapas')
      .select('id, orden_secuencia, nombre, area_id, etapa:etapas_catalogo(nombre, area:areas(nombre,codigo))')
      .eq('orden_id', ordenId)
      .order('orden_secuencia'),
    supabase.from('areas').select('id, nombre, codigo').in('codigo', ['PRD', 'MTZ', 'ACB']),
    catalogosDeMateriales(),
  ])

  if (materiales.error || planos.error || etapas.error || areas.error) {
    throw new Error('No se pudieron cargar los materiales, planos o etapas de esta orden.')
  }
  const areaPorId = new Map((areas.data ?? []).map((area) => [area.id, area]))

  return {
    categorias: catalogos.categorias,
    unidades: catalogos.unidades,
    materiales: materiales.data.map((m) => {
      const unidad = m.unidad as { codigo: string } | null
      return {
        id: m.id,
        codigo: m.codigo,
        descripcion: m.descripcion,
        especificacion: m.especificacion_tecnica,
        unidad: unidad?.codigo ?? null,
      }
    }),
    planos: planos.data ?? [],
    etapas: (etapas.data ?? []).map((e) => {
      const etapa = e.etapa as { nombre: string; area: { nombre: string; codigo: string } | null } | null
      return {
        id: e.id,
        nombre: e.nombre ?? etapa?.nombre ?? `Etapa ${e.orden_secuencia}`,
        area: (e.area_id ? areaPorId.get(e.area_id)?.nombre : null) ?? etapa?.area?.nombre ?? null,
        areaCodigo: (e.area_id ? areaPorId.get(e.area_id)?.codigo : null) ?? etapa?.area?.codigo ?? null,
      }
    }),
  }
}
