import { z } from 'zod'

/**
 * Lo que toda acción de corrección recibe del formulario además de sus cambios:
 * el id de la corrección (lo decide el navegador, así un reintento no anota dos
 * veces), el motivo y la ruta del justificante ya subido (la OC no lo lleva). La base vuelve a
 * comprobar todo; esto solo evita llamarla con datos que seguro rechaza.
 */
const ESQUEMA = z.object({
  correccion_id: z.guid('Vuelve a abrir la corrección.'),
  motivo: z
    .string()
    .trim()
    .min(10, 'Cuenta por qué se corrige, en al menos 10 caracteres.')
    .max(500, 'El motivo pasa de 500 caracteres.'),
  justificante_ruta: z.string().min(1, 'Adjunta el justificante de la corrección.').max(200),
  justificante_nombre: z.string().trim().min(1).max(200),
})

const SIN_JUSTIFICANTE = ESQUEMA.pick({ correccion_id: true, motivo: true })

export type DatosDeCorreccion = z.infer<typeof ESQUEMA>

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor : ''
}

export function datosDeCorreccion(
  formulario: FormData,
  { conJustificante = true }: { conJustificante?: boolean } = {},
): { ok: true; datos: DatosDeCorreccion } | { ok: false; error: string } {
  // La OC se corrige con su motivo (Logística, 2026-12-04): la ruta va vacía y la base la toma como «sin justificante».
  // Si llega una (una pestaña de antes del despliegue que sí lo subió), se anota como siempre y no queda suelto.
  if (!conJustificante && !dato(formulario, 'justificante_ruta')) {
    const r = SIN_JUSTIFICANTE.safeParse({ correccion_id: dato(formulario, 'correccion_id'), motivo: dato(formulario, 'motivo') })
    return r.success
      ? { ok: true, datos: { ...r.data, justificante_ruta: '', justificante_nombre: '' } }
      : { ok: false, error: r.error.issues[0]?.message ?? 'Revisa la corrección.' }
  }
  const r = ESQUEMA.safeParse({
    correccion_id: dato(formulario, 'correccion_id'),
    motivo: dato(formulario, 'motivo'),
    justificante_ruta: dato(formulario, 'justificante_ruta'),
    justificante_nombre: dato(formulario, 'justificante_nombre') || 'justificante',
  })
  return r.success ? { ok: true, datos: r.data } : { ok: false, error: r.error.issues[0]?.message ?? 'Revisa la corrección.' }
}

/** Los cambios viajan como JSON en un campo oculto `cambios`. */
export function cambiosDelFormulario(formulario: FormData): Record<string, unknown> | null {
  try {
    const valor = JSON.parse(dato(formulario, 'cambios') || '{}')
    return valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : null
  } catch {
    return null
  }
}
