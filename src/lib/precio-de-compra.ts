import { z } from 'zod'

import { precioValido } from '@/lib/dominio/compra-materiales'

/**
 * El precio unitario de un insumo, como llega de un formulario. Viaja como
 * texto, tal como se escribió: con diez decimales, un número de JavaScript ya
 * no es exacto. La base lo guarda con todos sus decimales (migración
 * 20261203400000).
 */
export const PRECIO_DE_COMPRA = z
  .union([z.string(), z.number().transform(String)], { message: 'Indica el precio unitario de cada línea.' })
  .transform((v) => v.trim())
  .refine((v) => v !== '', 'Indica el precio unitario de cada línea.')
  .refine(precioValido, 'El precio va de 0 en adelante, con punto decimal y hasta diez decimales.')

/** Lo que manda el campo oculto de «con IGV / sin IGV» de un formulario: «true» o «false». */
export const CON_IGV_DEL_FORMULARIO = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true')

/**
 * Un precio ya validado, para el parámetro `numeric` de una función de la
 * base. Sigue siendo el texto que se escribió: la API lo lee de ahí sin pasar
 * por coma flotante. Los tipos generados declaran ese parámetro `number`, y
 * por eso este paso tiene nombre.
 */
export function precioParaLaBase(precio: string) {
  return precio as unknown as number
}
