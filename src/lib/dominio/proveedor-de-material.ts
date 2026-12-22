/**
 * A quién se le compra un material, para las compras (migración
 * 20261230500000): el proveedor de su última orden de compra o, si nunca se
 * compró por el sistema, el que Almacén anotó en su Excel. Sin precios ni RUC.
 */
export type ProveedorDelMaterial = {
  /** En mayúsculas, como toda razón social. */
  nombre: string
  /** El del padrón, si la última compra lo eligió de ahí. */
  proveedorId: string | null
  /** Su última orden de compra; `null` si el nombre sale del Excel de Almacén. */
  orden: string | null
}

type Fila = { proveedor: string | null; proveedor_id: string | null; orden: string | null; del_catalogo: string | null }

/** La compra manda: es la razón social y la última; lo del Excel es como le dicen en Almacén. */
export function proveedorDeLaFila(f: Fila): ProveedorDelMaterial | null {
  if (f.proveedor) return { nombre: f.proveedor, proveedorId: f.proveedor_id, orden: f.orden }
  if (f.del_catalogo) return { nombre: f.del_catalogo, proveedorId: null, orden: null }
  return null
}

/** «OC-0001-MW» o «según Almacén»: de dónde sale el nombre, para que nadie lo tome por el del padrón. */
export const deDondeSaleElProveedor = (p: ProveedorDelMaterial) => p.orden ?? 'según Almacén'

/** «ACEROS SAC · OC-0001-MW», en una línea. */
export const proveedorEnUnaLinea = (p: ProveedorDelMaterial) => `${p.nombre} · ${deDondeSaleElProveedor(p)}`
