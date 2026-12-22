import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { type ProveedorDelMaterial, proveedorDeLaFila } from '@/lib/dominio/proveedor-de-material'
import { puede, type PerfilSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/** Los que ven a quién se le compra: los mismos permisos que pide `proveedores_de_materiales`. */
export const veProveedoresDeMateriales = (perfil: PerfilSesion) => puede(perfil, 'almacen.ver') || puede(perfil, 'compras.ver')

/**
 * El proveedor de cada material activo, por material. Va al lado de lo que la
 * pantalla ya muestra: si no se puede leer, `null`, y la lista sale sin él.
 */
export async function proveedoresDeMateriales(): Promise<Map<string, ProveedorDelMaterial> | null> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(() => supabase.rpc('proveedores_de_materiales'), ['material_id'])
  if (error) {
    console.error(`No se pudo leer el proveedor de los materiales: ${error.message}`)
    return null
  }
  const proveedores = new Map<string, ProveedorDelMaterial>()
  for (const f of data) {
    const p = proveedorDeLaFila(f)
    if (f.material_id && p) proveedores.set(f.material_id, p)
  }
  return proveedores
}

/**
 * El catálogo para comprar, con a quién se le compró cada material (pedido de
 * StudioGRCI, 2026-12-22). Si no se pudo leer, el catálogo sale igual y cada
 * uno lo lleva en `proveedorSinLeer`: callado, parecería que nunca se compró.
 */
export async function conSuProveedor<M extends { id: string }>(
  materiales: Promise<M[]>,
): Promise<(M & { proveedor: ProveedorDelMaterial | null; proveedorSinLeer: boolean })[]> {
  const [lista, proveedores] = await Promise.all([materiales, proveedoresDeMateriales()])
  return lista.map((m) => ({ ...m, proveedor: proveedores?.get(m.id) ?? null, proveedorSinLeer: proveedores === null }))
}
