'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { RUTA_TIEMPOS } from '@/lib/dominio/tiempos-entrega'
import { editaComoRrhh, exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * Las etapas por área de cada código y quién lleva cada una (migraciones
 * 20261125310000 y 20261201300000). El mismo permiso que exigen
 * `guardar_etapa_codigo`, `mover_etapa_codigo`, `quitar_etapa_codigo`,
 * `asignar_responsable_de_etapa` y `quitar_responsable_de_etapa`: solo
 * Recursos Humanos; Gerencia consulta.
 */
const SIN_PERMISO = 'Solo Recursos Humanos asigna quién lleva cada etapa.'
const SOLO_RRHH = 'Las etapas por área las arma Recursos Humanos.'
const NO_SE_RECONOCE = 'No se reconoce la etapa. Recarga la pantalla.'

function repintar() {
  for (const ruta of [
    RUTA_TIEMPOS,
    `${RUTA_TIEMPOS}/codigo`,
    `${RUTA_TIEMPOS}/personas`,
    '/planos',
    '/diseno/codigo',
    '/diseno/etapas',
    '/codigos-internos',
    '/codigos-internos/detalle',
  ]) {
    revalidatePath(ruta)
  }
}

export async function asignarResponsable(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: SIN_PERMISO }
  const etapa = z.guid().safeParse(formulario.get('etapa_id'))
  if (!etapa.success) return { ok: false, error: NO_SE_RECONOCE }
  const persona = z.guid().safeParse(formulario.get('trabajador_id'))
  if (!persona.success) return { ok: false, error: 'Elige a la persona que lleva la etapa.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('asignar_responsable_de_etapa', { p_etapa: etapa.data, p_trabajador: persona.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: 'No quedó asignada. Recarga la pantalla.' }
  repintar()
  return { ok: true, mensaje: 'Persona asignada.' }
}

export async function quitarResponsable(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: SIN_PERMISO }
  const etapa = z.guid().safeParse(formulario.get('etapa_id'))
  if (!etapa.success) return { ok: false, error: NO_SE_RECONOCE }

  const supabase = await createClient()
  const { error } = await supabase.rpc('quitar_responsable_de_etapa', { p_etapa: etapa.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  repintar()
  return { ok: true, mensaje: 'La etapa quedó sin persona a cargo.' }
}

const FECHA = z.preprocess((v) => (v === '' || v === null ? null : v), z.iso.date().nullable())
const opcional = (v: FormDataEntryValue | null) => (v === null || v === '' ? null : v)

const ETAPA = z.object({
  id: z.guid().nullable(),
  codigo: z.string().trim().max(60).nullable(),
  nombre: z.string().trim().min(2).max(120),
  area: z.guid(),
  inicio_plan: FECHA,
  fin_plan: FECHA,
  motivo: z.string().trim().max(500).nullable(),
})

/**
 * Agregar una etapa al código (al final) o corregir su nombre, su área y sus
 * fechas. Mover una fecha ya puesta pide el motivo, como la fecha de entrega de
 * la OT: la base lo exige, guarda la primera fecha y el historial, y le avisa al
 * área con el motivo.
 */
export async function guardarEtapa(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: SOLO_RRHH }
  const datos = ETAPA.safeParse({
    id: opcional(formulario.get('id')),
    codigo: opcional(formulario.get('codigo')),
    nombre: formulario.get('nombre'),
    area: formulario.get('area'),
    inicio_plan: formulario.get('inicio_plan'),
    fin_plan: formulario.get('fin_plan'),
    motivo: opcional(formulario.get('motivo')),
  })
  if (!datos.success) {
    const campo = datos.error.issues[0]?.path[0]
    return {
      ok: false,
      error:
        campo === 'nombre'
          ? 'Escribe el nombre de la etapa, por ejemplo Habilitado, Ensamblaje o Arenado y pintura.'
          : campo === 'area'
            ? 'Elige el área que hace la etapa.'
            : campo === 'inicio_plan' || campo === 'fin_plan'
              ? 'Revisa las fechas de la etapa.'
              : campo === 'motivo'
                ? 'El motivo del cambio puede tener hasta 500 letras.'
                : NO_SE_RECONOCE,
    }
  }
  if (!datos.data.id && !datos.data.codigo) return { ok: false, error: 'No se reconoce el código interno. Recarga la pantalla.' }
  const { inicio_plan, fin_plan } = datos.data
  if (inicio_plan && fin_plan && fin_plan < inicio_plan) {
    return { ok: false, error: 'La fecha comprometida no puede ser anterior al inicio de la etapa.' }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc('guardar_etapa_codigo', {
    p_id: datos.data.id as string,
    p_codigo: datos.data.codigo ?? '',
    p_nombre: datos.data.nombre,
    p_area: datos.data.area,
    p_inicio_plan: inicio_plan as string,
    p_fin_plan: fin_plan as string,
    p_motivo: datos.data.motivo as string,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  repintar()
  return {
    ok: true,
    mensaje: datos.data.id ? 'Etapa guardada. Si cambió la fecha o el área, al área le llegó el aviso.' : 'Etapa agregada al final. Al área le llegó el aviso.',
  }
}

/** Subir o bajar una etapa un lugar entre las de arriba. */
export async function moverEtapa(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: SOLO_RRHH }
  const datos = z.object({ id: z.guid(), arriba: z.enum(['1', '0']) }).safeParse({ id: formulario.get('id'), arriba: formulario.get('arriba') })
  if (!datos.success) return { ok: false, error: NO_SE_RECONOCE }
  const supabase = await createClient()
  const { error } = await supabase.rpc('mover_etapa_codigo', { p_id: datos.data.id, p_arriba: datos.data.arriba === '1' })
  if (error) return { ok: false, error: mensajeDeError(error) }
  repintar()
  return { ok: true }
}

/** Quitar una etapa que sobra. Queda en el historial; si tiene subetapas, primero las quita su supervisor. */
export async function quitarEtapa(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: SOLO_RRHH }
  const id = z.guid().safeParse(formulario.get('id'))
  if (!id.success) return { ok: false, error: NO_SE_RECONOCE }
  const supabase = await createClient()
  const { error } = await supabase.rpc('quitar_etapa_codigo', { p_id: id.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  repintar()
  return { ok: true, mensaje: 'Etapa quitada.' }
}
