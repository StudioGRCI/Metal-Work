import { z } from 'zod'

import { mensajeDeArchivo } from '@/lib/acciones'

// Lo que comparten «Crear la OT» y «Corregir la ficha»: cómo llegan la ficha y
// los accesorios, y cómo se dice que el PDF no se guardó. Sin 'use server': no
// son acciones.

/**
 * Por qué no se guardó el PDF, sin repetir «no se pudo guardar» detrás de
 * «No se pudo guardar el PDF de la OT.» (tercera pasada de funcionalidad). En
 * el servidor no se culpa a la señal: la red que falló es la del servidor.
 */
export function motivoDelPdf(error: { message: string }): string {
  const motivo = mensajeDeArchivo(error)
  const repetido = 'El archivo no se pudo guardar. '
  return motivo.startsWith(repetido) ? motivo.slice(repetido.length) : motivo
}

export const lineaDeFicha = z.object({
  seccion: z.string().trim().min(1, 'Cada línea de la ficha va en una sección: escribe su título.').max(120, 'El título de una sección pasa de 120 caracteres: acórtalo.'),
  etiqueta: z.string().trim().max(120, 'El título de una línea pasa de 120 caracteres: acórtalo.').nullable(),
  detalle: z.string().trim().min(1, 'Hay una línea de la ficha sin detalle: escríbelo o quita la línea.').max(2000, 'Una línea de la ficha pasa de 2000 caracteres: pártela en dos.'),
})
export const accesorio = z.object({
  descripcion: z.string().trim().min(1, 'Hay un accesorio sin descripción: escríbela o quítalo.').max(300, 'La descripción de un accesorio pasa de 300 caracteres.'),
  cantidad: z
    .string()
    .trim()
    .regex(/^(\d{1,6}(\.\d{1,2})?)?$/, 'La cantidad de un accesorio va con hasta dos decimales, como 1 o 2.50.')
    .refine((c) => c === '' || Number(c) > 0, 'La cantidad de un accesorio tiene que ser mayor que cero.'),
  unidad: z.string().trim().max(20, 'La unidad de un accesorio pasa de 20 caracteres.'),
  incluye: z.boolean(),
})

export const enJson = <T extends z.ZodType>(esquema: T, mensaje: string) =>
  z.string().transform((texto, ctx) => {
    try {
      return JSON.parse(texto) as unknown
    } catch {
      ctx.addIssue({ code: 'custom', message: mensaje })
      return z.NEVER
    }
  }).pipe(esquema)

