import 'server-only'

import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { createClient } from '@/lib/supabase/server'

/**
 * Lo que Almacén prestó de un código a otro (entrega 4 del inventario por
 * familia, migración 20261212150000): salió para el código que lo necesitaba,
 * con su costo, y el dueño lo recupera con un RQ de reposición que registra
 * Requerimientos. Lo leen Almacén, Requerimientos y Gerencia.
 */
export type EstadoPrestamo = 'PENDIENTE' | 'REPOSICION_PEDIDA' | 'REPUESTO' | 'ANULADO'

export type Prestamo = {
  id: string
  material_id: string
  material: string
  material_codigo: string | null
  unidad: string | null
  cantidad: number
  codigo_dueno: string
  codigo_destino: string
  motivo: string
  estado: EstadoPrestamo
  registrado_en: string
  registrado_por: string | null
  repuesto_en: string | null
  anulado_en: string | null
  anulado_motivo: string | null
  rq: { id: string; numero: string; estado: string } | null
}

/** Un RQ que puede reponer un préstamo: del código dueño, abierto y que pide solo ese material, en esa cantidad. */
export type RqParaEnlazar = { id: string; numero: string; estado: string; prestamo_id: string }

const ESTADOS: EstadoPrestamo[] = ['PENDIENTE', 'REPOSICION_PEDIDA', 'REPUESTO', 'ANULADO']
const nombre = (u: { nombres: string | null; apellidos: string | null } | null) =>
  u ? [u.nombres, u.apellidos].filter(Boolean).join(' ') || null : null

/**
 * Los préstamos, lo abierto primero. Si no se pudo leer, lanza: una lista vacía
 * diría «nada por reponer».
 */
export async function prestamosEntreCodigos(): Promise<Prestamo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('prestamos_entre_codigos')
    .select(
      'id, material_id, cantidad, codigo_dueno, codigo_destino, motivo, estado, registrado_en, repuesto_en, anulado_en, anulado_motivo, material:materiales(codigo, descripcion, unidad:unidades_medida(codigo)), rq:requerimientos!prestamos_entre_codigos_requerimiento_reposicion_id_fkey(id, numero, estado), registro:usuarios!prestamos_entre_codigos_registrado_por_fkey(nombres, apellidos)',
    )
    .order('registrado_en', { ascending: false })
    .limit(500)
  if (error) throw new Error(`No se pudieron leer los préstamos entre códigos: ${error.message}`)
  return (data ?? []).map((p) => ({
    id: p.id,
    material_id: p.material_id,
    material: p.material?.descripcion ?? 'Material',
    material_codigo: p.material?.codigo ?? null,
    unidad: p.material?.unidad?.codigo ?? null,
    cantidad: Number(p.cantidad),
    codigo_dueno: p.codigo_dueno,
    codigo_destino: p.codigo_destino,
    motivo: p.motivo,
    estado: (ESTADOS as string[]).includes(p.estado) ? (p.estado as EstadoPrestamo) : 'PENDIENTE',
    registrado_en: p.registrado_en,
    registrado_por: nombre(p.registro),
    repuesto_en: p.repuesto_en,
    anulado_en: p.anulado_en,
    anulado_motivo: p.anulado_motivo,
    rq: p.rq ? { id: p.rq.id, numero: p.rq.numero, estado: p.rq.estado } : null,
  }))
}

/**
 * Los RQ ya registrados que pueden reponer cada préstamo pendiente, para
 * «Enlazar un RQ»: la base pide lo mismo (`enlazar_rq_de_reposicion`), y lo
 * dice si algo cambió entretanto.
 */
export async function rqParaEnlazar(pendientes: Prestamo[]): Promise<RqParaEnlazar[]> {
  if (pendientes.length === 0) return []
  const supabase = await createClient()
  const codigos = [...new Set(pendientes.map((p) => p.codigo_dueno))]
  const { data, error } = await supabase
    .from('requerimientos')
    .select('id, numero, estado, codigo_interno, lineas:requerimiento_lineas(material_id, cantidad)')
    .in('codigo_interno', codigos)
    .not('estado', 'in', '("ENTREGADO","ANULADO")')
    .order('creado_en', { ascending: false })
    .limit(300)
  if (error) throw new Error(`No se pudieron leer los RQ para enlazar: ${error.message}`)
  const { data: usados, error: alLeerUsados } = await supabase
    .from('prestamos_entre_codigos')
    .select('requerimiento_reposicion_id')
    .not('requerimiento_reposicion_id', 'is', null)
  if (alLeerUsados) throw new Error(`No se pudieron leer los RQ para enlazar: ${alLeerUsados.message}`)
  const yaReponen = new Set((usados ?? []).map((u) => u.requerimiento_reposicion_id))
  const salida: RqParaEnlazar[] = []
  for (const p of pendientes) {
    for (const r of data ?? []) {
      if (yaReponen.has(r.id) || normalizarCodigo(r.codigo_interno ?? '') !== p.codigo_dueno) continue
      const lineas = r.lineas ?? []
      if (lineas.length === 1 && lineas[0].material_id === p.material_id && Number(lineas[0].cantidad) === p.cantidad) {
        salida.push({ id: r.id, numero: r.numero, estado: r.estado, prestamo_id: p.id })
      }
    }
  }
  return salida
}

/**
 * Lo prestado que todavía no se repone, por material: lo que le deben a cada
 * código dueño (`prestamos_abiertos`). Si no se pudo leer, lanza.
 */
export async function prestamosAbiertos(): Promise<Map<string, { codigo_dueno: string; codigo_destino: string; cantidad: number }[]>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('prestamos_abiertos', { p_materiales: null })
  if (error) throw new Error(`No se pudo leer lo prestado entre códigos: ${error.message}`)
  const porMaterial = new Map<string, { codigo_dueno: string; codigo_destino: string; cantidad: number }[]>()
  for (const p of data ?? []) {
    if (!p.material_id || !p.codigo_dueno || !p.codigo_destino) continue
    const lista = porMaterial.get(p.material_id) ?? []
    lista.push({ codigo_dueno: p.codigo_dueno, codigo_destino: p.codigo_destino, cantidad: Number(p.cantidad) })
    porMaterial.set(p.material_id, lista)
  }
  return porMaterial
}
