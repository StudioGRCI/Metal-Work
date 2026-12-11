'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Los archivos de la orden (migración 099): el PDF de la orden de trabajo, el
 * Excel del cronograma y la ficha técnica del vehículo (migración 20261106100000). El archivo viaja del navegador a Storage; acá solo se
 * anota en la orden; la OC del cliente, desde el 2026-12-10, solo Administración
 * (migración 20261210700000). Los permisos son los mismos que piden la política de
 * `ot_adjuntos` y las de Storage: quien arma la hoja, la oficina que hace
 * órdenes, y quien las abre desde el taller.
 */
const PUEDEN_SUBIR = ['produccion.actividades', 'ordenes.editar', 'ordenes.crear', 'ordenes.abrir_taller']
// Diseño carga el cronograma y guarda su Excel, no el PDF de la orden (migración 20261022113000).
const PUEDEN_SUBIR_CRONOGRAMA = [...PUEDEN_SUBIR, 'diseno.planos']
// El encargado de Diseño adjunta la ficha técnica del camión o tracto (migración 20261106100000).
const PUEDEN_SUBIR_FICHA = [...PUEDEN_SUBIR, 'diseno.codigos']
// La OC del cliente la sube Administración, que carga la OT (migración 20261210700000).
const PUEDEN_SUBIR_OC = ['ordenes.crear']
const PUEDEN: Record<'ORDEN' | 'CRONOGRAMA' | 'FICHA_VEHICULO' | 'OC_CLIENTE', string[]> = {
  ORDEN: PUEDEN_SUBIR,
  CRONOGRAMA: PUEDEN_SUBIR_CRONOGRAMA,
  FICHA_VEHICULO: PUEDEN_SUBIR_FICHA,
  OC_CLIENTE: PUEDEN_SUBIR_OC,
}
const GUARDADO = {
  ORDEN: 'PDF guardado en la orden.',
  CRONOGRAMA: 'Excel guardado en la orden.',
  FICHA_VEHICULO: 'Archivo de la ficha técnica guardado en la orden.',
  OC_CLIENTE: 'OC del cliente guardada en la orden.',
}

const esquemaAdjunto = z.object({
  orden_id: z.guid(),
  tipo: z.enum(['ORDEN', 'CRONOGRAMA', 'FICHA_VEHICULO', 'OC_CLIENTE']),
  // Solo en la ficha técnica: qué parte es (migración 20261203200000).
  parte: z.enum(['MEDIDAS', 'VISTAS']).optional(),
  // De varios archivos seguidos, solo el último repinta la pantalla.
  sin_repintar: z.literal('1').optional(),
  nombre_archivo: z.string().trim().min(1).max(200),
  ruta_storage: z.string().min(1),
  mime_type: z.string().max(120).optional(),
  tamano_bytes: z.coerce.number({ error: 'Falta el tamaño del archivo: vuelve a elegirlo.' }).int().min(1, 'El archivo está vacío: elige otro.'),
})

/**
 * `datos.yaEstaba`: ese archivo de la ficha ya estaba anotado y no se repitió;
 * `copiaSinConfirmar`, que Storage dio error al quitar la copia recién subida y
 * no se sabe si se retiró. La pantalla lo dice: no es lo mismo que «guardado».
 */
export type AdjuntoRepetido = { yaEstaba: true; copiaSinConfirmar: boolean }

export async function registrarAdjunto(_previo: unknown, datos: FormData): Promise<ResultadoAccion<AdjuntoRepetido>> {
  const perfil = await exigirSesion()
  const analisis = esquemaAdjunto.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    const vacio = analisis.error.issues.find((i) => i.path[0] === 'tamano_bytes')
    return { ok: false, error: vacio?.message ?? 'No se pudo leer el archivo.' }
  }
  const v = analisis.data

  // La Supervisión de área consulta la OT (2026-12-02) pero no la arma: tiene
  // `produccion.actividades` por su trabajo, que esta lista también acepta, y la
  // base ya le rechaza la subida (migración 20261202110000). Se dice acá, claro.
  if (perfil.rol.codigo === 'SUPERVISOR' || !puede(perfil, PUEDEN[v.tipo])) {
    return { ok: false, error: 'No tienes permiso para subir archivos a la orden.' }
  }

  // La ficha técnica dice qué parte es, y solo ella (la base lo exige con un check).
  if ((v.tipo === 'FICHA_VEHICULO') !== Boolean(v.parte)) {
    return { ok: false, error: v.tipo === 'FICHA_VEHICULO' ? 'Di qué parte de la ficha técnica es: las medidas generales o las vistas.' : 'No se pudo leer el archivo.' }
  }

  // La base lo exige con un check; acá se dice antes para que el mensaje sea claro.
  if (!v.ruta_storage.startsWith(`ot/${v.orden_id}/`)) {
    return { ok: false, error: 'Ese archivo no es de esta orden.' }
  }

  const supabase = await createClient()

  // El mismo archivo de la ficha otra vez, con otra ruta: la respuesta de antes se
  // perdió y la persona recargó o salió y volvió, así que la pantalla ya no
  // recuerda con qué ruta lo subió. Si ella misma ya lo tiene en esta parte de
  // esta OT (mismo nombre y mismo tamaño), no se anota dos veces: se quita el que
  // acaba de subir —nadie lo nombra— y se contesta `yaEstaba`, que la pantalla
  // dice tal cual. No se da por «guardado»: nombre y tamaño iguales no prueban
  // que sea el mismo contenido, y si era una corrección tiene que saberlo.
  if (v.tipo === 'FICHA_VEHICULO' && v.parte) {
    const { data: repetido, error: errorRepetido } = await supabase
      .from('ot_adjuntos')
      .select('id')
      .eq('orden_id', v.orden_id)
      .eq('tipo', 'FICHA_VEHICULO')
      .eq('parte', v.parte)
      .eq('subido_por', perfil.id)
      .eq('nombre_archivo', v.nombre_archivo)
      .eq('tamano_bytes', v.tamano_bytes)
      .neq('ruta_storage', v.ruta_storage)
      .limit(1)
    if (errorRepetido) return { ok: false, error: mensajeDeError(errorRepetido) }
    if (repetido && repetido.length > 0) {
      // La lista vacía no dice nada: sale igual cuando la copia ya no está (el
      // reintento de una respuesta perdida la quitó antes) y quien la subió siempre
      // puede quitar lo que ninguna fila nombra. Solo el error se avisa.
      const { error: errorQuitar } = await supabase.storage.from('adjuntos-ot').remove([v.ruta_storage])
      if (!v.sin_repintar) {
        revalidatePath(`/ordenes/${v.orden_id}`)
        revalidatePath('/diseno/codigo')
      }
      return {
        ok: true,
        mensaje: 'Ese archivo ya estaba en la ficha técnica: no se repite.',
        datos: { yaEstaba: true, copiaSinConfirmar: Boolean(errorQuitar) },
      }
    }
  }

  const { data, error } = await supabase
    .from('ot_adjuntos')
    .insert({
      orden_id: v.orden_id,
      tipo: v.tipo,
      parte: v.parte ?? null,
      nombre_archivo: v.nombre_archivo,
      ruta_storage: v.ruta_storage,
      mime_type: v.mime_type ?? null,
      tamano_bytes: v.tamano_bytes,
    })
    .select('id')
    .maybeSingle()

  const guardado = GUARDADO[v.tipo]
  if (error) {
    // La misma subida otra vez: la primera respuesta se perdió y la pantalla
    // preguntó de nuevo (`anotarSinDejarloSuelto`). Si su ruta —única, con un
    // uuid de esta subida— ya está anotada en esta orden, por quien sube y con
    // este archivo, quedó: se dice como la primera vez, sin duplicarla.
    if (error.code === '23505') {
      const { data: ya } = await supabase
        .from('ot_adjuntos')
        .select('orden_id, tipo, parte, subido_por, nombre_archivo, tamano_bytes')
        .eq('ruta_storage', v.ruta_storage)
        .maybeSingle()
      if (ya && ya.orden_id === v.orden_id && ya.tipo === v.tipo && (ya.parte ?? null) === (v.parte ?? null) && ya.subido_por === perfil.id
        && ya.nombre_archivo === v.nombre_archivo && Number(ya.tamano_bytes) === v.tamano_bytes) {
        revalidatePath(`/ordenes/${v.orden_id}`)
        return { ok: true, mensaje: guardado }
      }
    }
    return { ok: false, error: mensajeDeError(error) }
  }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  if (!v.sin_repintar) {
    revalidatePath(`/ordenes/${v.orden_id}`)
    if (v.tipo === 'FICHA_VEHICULO') revalidatePath('/diseno/codigo')
  }
  return { ok: true, mensaje: guardado }
}

const esquemaQuitar = z.object({ id: z.guid(), orden_id: z.guid() })

/**
 * Quitar un archivo: la fila y el archivo. Primero la fila, que es la que dice
 * si se puede —la política deja a quien lo subió, a la oficina y al jefe—; el
 * archivo después, con la ruta leída antes.
 */
/** `datos.archivoQuedo`: la fila se quitó pero el archivo no; la tarjeta lo avisa. */
export async function quitarAdjunto(
  _previo: unknown,
  datos: FormData,
): Promise<ResultadoAccion<{ archivoQuedo: boolean }>> {
  await exigirSesion()

  const analisis = esquemaQuitar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'No se pudo identificar el archivo.' }
  const v = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ot_adjuntos')
    .delete()
    .eq('id', v.id)
    .select('ruta_storage')
    .maybeSingle()

  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: 'No se pudo quitar el archivo: verifica tus permisos y el estado de la orden.' }

  // La fila ya se fue; si el archivo no se pudo retirar se dice, en vez de
  // dejarlo suelto en el almacenamiento sin que nadie lo sepa.
  // Si la política de Storage no lo deja, no hay error: la lista sale vacía.
  const { data: retirados, error: errorArchivo } = await supabase.storage.from('adjuntos-ot').remove([data.ruta_storage])

  revalidatePath(`/ordenes/${v.orden_id}`)
  if (errorArchivo || !retirados?.length) {
    return {
      ok: true,
      mensaje: 'Se quitó de la orden, pero el archivo quedó guardado: avisa al administrador para retirarlo.',
      datos: { archivoQuedo: true },
    }
  }
  return { ok: true, mensaje: 'Archivo quitado.', datos: { archivoQuedo: false } }
}
