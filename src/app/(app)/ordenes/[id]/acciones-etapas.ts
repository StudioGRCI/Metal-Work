'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { cuantoCambiaron } from '@/lib/dominio/etapas-sin-guardar'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const uuid = z.guid()
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/** Las etapas que el formulario tenía a la vista al abrirse, para no pisar lo que cambió después. */
const etapasVistas = z.array(z.object({
  id: uuid, nombre: z.string().nullable(), area_id: uuid.nullable(), peso_pct: z.number().nullable(),
  inicio: fecha.nullable(), fin: fecha.nullable(),
})).max(100)

/** Cuántos envíos sin respuesta se prueban: cada uno es una llamada más a la base. */
const ENVIOS_EN_DUDA = 5

function leerVistas(valor: FormDataEntryValue | null) {
  try {
    return etapasVistas.safeParse(JSON.parse(String(valor)))
  } catch {
    return etapasVistas.safeParse(undefined)
  }
}

export async function definirEtapas(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'diseno.planos')) return { ok: false, error: 'No tienes permiso para definir las etapas.' }
  const orden = uuid.safeParse(datos.get('orden_id'))
  const seleccion = datos.getAll('etapa_id').map((valor) => uuid.safeParse(valor))
  if (!orden.success || seleccion.length === 0 || seleccion.some((id) => !id.success) ||
      new Set(seleccion.filter((id) => id.success).map((id) => id.data)).size !== seleccion.length) {
    return { ok: false, error: 'Seleccione al menos una etapa válida.' }
  }
  const configuracion = seleccion.map((id) => {
    if (!id.success) throw new Error('Etapa inválida')
    const nombre = z.string().trim().min(2).max(120).safeParse(datos.get(`nombre_${id.data}`))
    const area = uuid.safeParse(datos.get(`area_${id.data}`))
    const peso = z.coerce.number().int().min(1).max(100).safeParse(datos.get(`peso_${id.data}`))
    return { id: id.data, nombre: nombre.success ? nombre.data : null,
      area_id: area.success ? area.data : null, peso_pct: peso.success ? peso.data : null }
  })
  if (configuracion.some((e) => e.nombre === null || e.area_id === null || e.peso_pct === null)) {
    return { ok: false, error: 'Cada etapa necesita nombre, área y un porcentaje entre 1 y 100 %.' }
  }
  // Diseño guarda por partes hasta completar el 100 %; lo único que no se admite
  // es pasarse (la base dice lo mismo en `guardar_etapas_libres`).
  const contemplado = configuracion.reduce((total, e) => total + (e.peso_pct ?? 0), 0)
  if (contemplado > 100) {
    return { ok: false, error: `Las etapas suman ${contemplado} %: no pueden pasar de 100 %. Baja el porcentaje de alguna.` }
  }
  const supabase = await createClient()
  const conversion = datos.get('conversion') === '1'
  const etapaActividad = uuid.safeParse(datos.get('etapa_actividad'))
  if (conversion && (!etapaActividad.success || !seleccion.some((id) => id.success && id.data === etapaActividad.data))) {
    return { ok: false, error: 'Elige la etapa de la actividad que ya existe en esta OT.' }
  }
  // La pantalla abierta desde antes de la migración 20270111200000 no las manda:
  // la base guarda, pero no quita ninguna.
  const vistas = datos.has('vistas') ? leerVistas(datos.get('vistas')) : null
  if (vistas && !vistas.success) return { ok: false, error: 'No se pudo leer qué etapas tenías a la vista. Vuelve a cargar la pantalla antes de guardar.' }
  const guardar = (p_vistas: z.infer<typeof etapasVistas> | null) => supabase.rpc('guardar_etapas_libres', {
    p_orden_id: orden.data, p_config: configuracion, p_vistas,
    p_etapa_actividad: conversion && etapaActividad.success ? etapaActividad.data : null,
  })
  let { data, error } = await guardar(vistas?.data ?? null)
  // Los envíos de esta pantalla que quedaron sin respuesta, del último al primero: si
  // uno entró, las etapas de ahora son las que ella misma mandó, y corregirlas no pisa
  // a nadie. Si además las cambió otra persona, el rechazo se cuenta desde ese envío,
  // para no dar por ajeno lo propio. Que entró se sabe si está una etapa que nació en
  // él; si no, solo si explica las de ahora con menos cambios que lo que se tenía a la
  // vista: en el empate pudo no haber llegado nunca.
  let cambios = cuantoCambiaron(error?.message)
  const enDuda = cambios
    ? datos.getAll('enviadas').slice(-ENVIOS_EN_DUDA).reverse().map((texto) => leerVistas(texto).data).filter((envio) => envio !== undefined)
    : []
  if (cambios && enDuda.length > 0) {
    const { data: ahora } = await supabase.from('ot_etapas').select('id').eq('orden_id', orden.data)
    const nacidas = new Set(ahora?.map((e) => e.id).filter((id) => !vistas?.data?.some((v) => v.id === id)))
    let desdeUnoQueEntro = false
    for (const envio of enDuda) {
      const entro = envio.some((e) => nacidas.has(e.id))
      if (desdeUnoQueEntro && !entro) continue
      const otraVez = await guardar(envio)
      const deEste = cuantoCambiaron(otraVez.error?.message)
      if (deEste !== undefined && deEste >= cambios && !(entro && !desdeUnoQueEntro)) continue
      ;({ data, error } = otraVez)
      if (!deEste) break
      cambios = deEste
      desdeUnoQueEntro = entro
    }
  }
  if (error) return { ok: false, error: mensajeDeError(error) }
  revalidatePath(`/ordenes/${orden.data}`)
  return {
    ok: true,
    mensaje: contemplado < 100
      ? `${data} ${data === 1 ? 'etapa guardada' : 'etapas guardadas'}. Falta contemplar ${100 - contemplado} %.`
      : `${data} ${data === 1 ? 'etapa guardada' : 'etapas guardadas'}: el 100 % está contemplado.`,
  }
}

export async function programarEtapa(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (perfil.rol.codigo !== 'ADMINISTRACION') return { ok: false, error: 'Solo Administración programa las etapas.' }
  const orden = uuid.safeParse(datos.get('orden_id'))
  const etapa = uuid.safeParse(datos.get('etapa_id'))
  const inicio = fecha.safeParse(datos.get('inicio'))
  const fin = fecha.safeParse(datos.get('fin'))
  if (!orden.success || !etapa.success || !inicio.success || !fin.success || fin.data < inicio.data) {
    return { ok: false, error: 'Indique un inicio y un fin válidos.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('programar_etapa_administracion', {
    p_etapa_id: etapa.data, p_inicio: inicio.data, p_fin: fin.data,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== etapa.data) return { ok: false, error: 'La fecha no se guardó.' }
  revalidatePath(`/ordenes/${orden.data}`)
  return { ok: true, mensaje: 'Fechas de la etapa guardadas.' }
}
