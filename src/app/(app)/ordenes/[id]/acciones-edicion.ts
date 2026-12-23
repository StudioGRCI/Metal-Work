'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { comoSeEscribe } from '@/lib/datos/codigo-al-cargar'
import { codigoConRegistros } from '@/lib/dominio/codigo-interno'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const esquema = z.object({
  orden_id: z.guid(),
  version: z.string().datetime({ offset: true }),
  unidad_version: z.string().optional(),
  descripcion: z.string().trim().min(5).max(5000),
  prioridad: z.enum(['BAJA', 'NORMAL', 'ALTA', 'URGENTE']),
  fecha_entrega_comprometida: z.iso.date(),
  codigo_interno: z.string().trim().max(40),
  marca: z.string().trim().max(80),
  modelo: z.string().trim().max(80),
  motivo: z.string().trim().min(5, 'Explica el motivo del cambio').max(1000),
  // El código que la ventana pidió confirmar, si se marcó su casilla.
  codigo_confirmado: z.string().optional(),
  // El que la OT mostraba: si no cambió, no hay nada que preguntar.
  codigo_de_antes: z.string().optional(),
  // Solo para reconocer la pantalla de antes, que todavía lo mandaba.
  cotizacion_nueva_id: z.string().optional(),
})

export async function editarOrdenConHistorial(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.editar')) return { ok: false, error: 'La oficina edita los datos de la OT.' }
  const entrada = esquema.safeParse(Object.fromEntries(datos))
  if (!entrada.success) return { ok: false, error: entrada.error.issues[0]?.message ?? 'Revisa los datos.' }
  // El cliente ya no cambia desde aquí: va por «Cambiar de cliente», que avisa a
  // todas las áreas (migración 20261226200000).
  // Una pestaña de antes del despliegue todavía lo manda: guardar solo lo demás y
  // decir «OT actualizada» mentía, porque el cliente no cambiaba.
  const { orden_id, version, motivo, cotizacion_nueva_id, codigo_confirmado, codigo_de_antes, ...cambios } = entrada.data
  if (cotizacion_nueva_id) {
    return { ok: false, error: 'El cliente ya no se cambia desde «Editar OT»: vuelve a cargar la pantalla y usa «Cambiar de cliente», que avisa a todas las áreas. No se guardó nada.' }
  }
  const supabase = await createClient()
  // El código que todavía no es de ninguna unidad y ya tiene algo se confirma
  // antes: dado, ya no se cambia. Solo pregunta; lo que no se puede lo dice la base.
  const escrito = normalizarCodigo(cambios.codigo_interno)
  let comoEstaba = ''
  if (escrito && escrito !== normalizarCodigo(codigo_de_antes ?? '')) {
    // Con otro separador (/45 por _45) es el mismo: se guarda como ya está escrito.
    const codigo = await comoSeEscribe(supabase, escrito, orden_id)
    if (!codigo) return { ok: false, error: `No se pudo comprobar si el código ${escrito} ya tiene algo registrado. No se guardó nada: vuelve a guardar en un momento.` }
    if (codigo !== escrito) {
      cambios.codigo_interno = codigo
      comoEstaba = ` El código quedó ${codigo}, como ya estaba escrito en lo registrado.`
    }
    if (normalizarCodigo(codigo_confirmado ?? '') !== codigo) {
      const { data: lleva, error: sinLeer } = await supabase.rpc('lo_que_ya_tiene_el_codigo_nuevo', { p_orden: orden_id, p_codigo: codigo })
      // Una base sin la migración 20270103100000 no la conoce (PGRST202): se guarda como antes.
      if (sinLeer && sinLeer.code !== 'PGRST202' && sinLeer.code !== '42883') {
        console.error('No se pudo preguntar qué tiene el código nuevo:', sinLeer.message)
        return { ok: false, error: `No se pudo comprobar si el código ${codigo} ya tiene algo registrado. No se guardó nada: vuelve a guardar en un momento.` }
      }
      if (lleva) return { ok: false, error: codigoConRegistros(codigo, lleva) }
    }
  }
  const { data, error } = await supabase.rpc('editar_ot_con_historial', {
    p_orden: orden_id, p_version: version, p_motivo: motivo, p_datos: cambios,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }
  for (const ruta of ['/ordenes', '/avance', '/cotizaciones/pdf', `/ordenes/${orden_id}`]) revalidatePath(ruta)
  return { ok: true, mensaje: `OT actualizada. El cambio quedó en su historial.${comoEstaba}` }
}

export async function editarResumenAdministracion(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (perfil.rol.codigo !== 'ADMINISTRACION' || !puede(perfil, 'ordenes.editar')) {
    return { ok: false, error: 'Solo Administración corrige vehículo y responsable.' }
  }
  const entrada = z.object({
    orden_id: z.guid(),
    version: z.string().datetime({ offset: true }),
    unidad_version: z.string().datetime({ offset: true }),
    marca: z.string().trim().max(80),
    modelo: z.string().trim().max(80),
    anio: z.union([z.literal(''), z.coerce.number().int().min(1950).max(2100)]),
    responsable_id: z.union([z.literal(''), z.guid()]),
    motivo: z.string().trim().min(5).max(500),
  }).safeParse(Object.fromEntries(datos))
  if (!entrada.success) return { ok: false, error: entrada.error.issues[0]?.message ?? 'Revisa los datos.' }
  const v = entrada.data
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('editar_resumen_ot_administracion', {
    p_orden: v.orden_id, p_version: v.version, p_version_unidad: v.unidad_version,
    p_marca: v.marca, p_modelo: v.modelo, p_anio: v.anio === '' ? null : v.anio,
    p_responsable: v.responsable_id || null, p_motivo: v.motivo,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.orden_id) return { ok: false, error: NO_TOCO_NADA }
  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Vehículo y responsable actualizados con historial.' }
}
