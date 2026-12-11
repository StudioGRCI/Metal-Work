/**
 * El indicador de precio de una orden de compra (pedido 28 de Administración,
 * entrega 3): cada insumo contra lo que costó la última vez, al mismo
 * proveedor y, si no se le compró antes, a otro. Lo calcula la base
 * (`precios_anteriores_de_compras`); aquí solo se cuenta y se dice.
 */

export type PrecioDeAntes = {
  descripcion: string
  unidad: string | null
  moneda: string
  /** Sin IGV, el de esta OC. */
  precio: number
  mismo: { precio: number; oc: string; en: string } | null
  otro: { precio: number; oc: string; proveedor: string; en: string } | null
}

/** Por debajo de medio por ciento es el mismo precio: el redondeo de una cotización no es una variación. */
const UMBRAL = 0.005

export type Cambio = 'sube' | 'baja' | 'igual' | 'nuevo'

export function cambioDelPrecio(p: PrecioDeAntes): { cambio: Cambio; pct: number | null; contra: 'mismo' | 'otro' | null } {
  const ref = p.mismo ?? p.otro
  if (!ref || ref.precio <= 0) return { cambio: 'nuevo', pct: null, contra: null }
  const pct = (p.precio - ref.precio) / ref.precio
  return {
    cambio: pct > UMBRAL ? 'sube' : pct < -UMBRAL ? 'baja' : 'igual',
    pct,
    contra: p.mismo ? 'mismo' : 'otro',
  }
}

/** Otro proveedor lo vendió más barato la última vez. */
export function masBaratoConOtro(p: PrecioDeAntes): boolean {
  return Boolean(p.otro && p.otro.precio > 0 && p.otro.precio < p.precio * (1 - UMBRAL))
}

export type ResumenDePrecios = { sube: number; baja: number; igual: number; nuevo: number; masBaratoConOtro: number }

export function resumenDePrecios(precios: PrecioDeAntes[]): ResumenDePrecios {
  const r: ResumenDePrecios = { sube: 0, baja: 0, igual: 0, nuevo: 0, masBaratoConOtro: 0 }
  for (const p of precios) {
    r[cambioDelPrecio(p).cambio]++
    if (masBaratoConOtro(p)) r.masBaratoConOtro++
  }
  return r
}

const insumos = (n: number) => (n === 1 ? '1 insumo' : `${n} insumos`)

/** En una línea, lo que dice la insignia y el reporte: «Subió en 2 insumos · bajó en 1». */
export function resumenEnPalabras(r: ResumenDePrecios): string {
  const partes = [
    r.sube ? `subió en ${insumos(r.sube)}` : null,
    r.baja ? `bajó en ${insumos(r.baja)}` : null,
    r.igual ? `igual en ${insumos(r.igual)}` : null,
    r.nuevo ? `${r.nuevo === 1 ? '1 insumo' : `${r.nuevo} insumos`} sin compra anterior` : null,
  ].filter(Boolean)
  if (partes.length === 0) return 'Sin insumos que comparar'
  const texto = partes.join(' · ')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** La insignia de la fila: lo que más importa primero. Sin nada que comparar, ninguna. */
export function insigniaDePrecios(r: ResumenDePrecios): { etiqueta: string; tono: 'aviso' | 'exito' | 'neutro' } | null {
  if (r.sube) return { etiqueta: r.sube === 1 ? 'Subió el precio de 1 insumo' : `Subió el precio de ${r.sube} insumos`, tono: 'aviso' }
  if (r.baja) return { etiqueta: r.baja === 1 ? 'Bajó el precio de 1 insumo' : `Bajó el precio de ${r.baja} insumos`, tono: 'exito' }
  if (r.igual) return { etiqueta: 'Mismo precio que antes', tono: 'neutro' }
  return null
}
