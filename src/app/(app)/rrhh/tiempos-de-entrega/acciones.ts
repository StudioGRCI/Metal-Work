'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { areasDeLaUnidad, etapasConTiempos, etapasEntreAreas, lasQueReabreLaEtapa, lasQueVolvieronAAbrirse } from '@/lib/datos/tiempos-entrega'
import { RUTA_TIEMPOS, loQueSeReabrio } from '@/lib/dominio/tiempos-entrega'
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
  // «Darle su etapa» es para el área que no tiene ninguna: desde una pantalla vieja le daba otra, y la OT esperaba las dos.
  if (!datos.data.id && datos.data.codigo && formulario.get('solo_si_falta')) {
    const suya = (await areasDeLaUnidad(datos.data.codigo)).find((a) => a.area_id === datos.data.area)
    if (suya?.con_etapa) return { ok: false, error: `${suya.area} ya tiene su etapa en este código. Vuelve a cargar la pantalla.` }
  }
  const supabase = await createClient()
  const primera = !datos.data.id && datos.data.codigo ? await lasQueReabreLaEtapa(datos.data.codigo) : []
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
  const reabiertas = await lasQueVolvieronAAbrirse(primera)
  repintar()
  return {
    ok: true,
    mensaje: datos.data.id
      ? 'Etapa guardada. Si cambió la fecha o el área, al área le llegó el aviso.'
      : `Etapa agregada al final. Al área le llegó el aviso.${loQueSeReabrio(reabiertas)}`,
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

/**
 * «Confirmar» la etapa que armó el supervisor de un área por confirmar (regla 9
 * de «Entre áreas», migración 20261228100000). Se guarda tal como está, con
 * `guardar_etapa_codigo`, y eso la confirma: la base la pasa a etapa de Recursos
 * Humanos, guarda su primera fecha, cierra el pendiente y le avisa al área.
 * Antes se mira que siga como la vio quien confirma: si el supervisor la cambió
 * entretanto, se dice, en vez de confirmar otras fechas.
 */
export async function confirmarEtapaDelArea(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: 'Solo Recursos Humanos confirma la etapa de un área.' }
  const datos = z
    .object({ id: z.guid(), codigo: z.string().trim().min(2).max(60), inicio_visto: FECHA, fin_visto: FECHA, nombre_visto: z.string().trim().min(1).max(120) })
    .safeParse({
      id: formulario.get('id'),
      codigo: formulario.get('codigo'),
      inicio_visto: formulario.get('inicio_visto'),
      fin_visto: formulario.get('fin_visto'),
      nombre_visto: formulario.get('nombre_visto'),
    })
  if (!datos.success) return { ok: false, error: NO_SE_RECONOCE }
  const { id, codigo, inicio_visto, fin_visto, nombre_visto } = datos.data
  const [etapas, entre] = await Promise.all([etapasConTiempos(codigo), etapasEntreAreas(codigo)])
  const etapa = etapas.find((e) => e.id === id && !e.padre_id)
  if (!etapa || !etapa.area_id) return { ok: false, error: 'Esa etapa ya no está. Vuelve a cargar la pantalla.' }
  const estado = entre.get(id)
  // Ya confirmada (por esta persona, con la respuesta perdida, o por otra): no es un error.
  if (!estado?.por_confirmar) {
    repintar()
    return { ok: true, mensaje: `«${etapa.nombre}» ya estaba confirmada.` }
  }
  if (etapa.nombre !== nombre_visto || etapa.inicio_plan !== inicio_visto || etapa.fin_plan !== fin_visto) {
    return { ok: false, error: `El supervisor cambió «${etapa.nombre}» mientras la mirabas. Vuelve a cargar la pantalla y revísala antes de confirmarla.` }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc('guardar_etapa_codigo', {
    p_id: id,
    p_codigo: codigo,
    p_nombre: etapa.nombre,
    p_area: etapa.area_id,
    p_inicio_plan: etapa.inicio_plan,
    p_fin_plan: etapa.fin_plan,
    p_motivo: null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  repintar()
  return { ok: true, mensaje: `«${etapa.nombre}» confirmada. Al área le llegó el aviso.` }
}

/**
 * «No ampliar» el plazo de la etapa que tiene actividades fuera de él (regla
 * 10): queda anotado con su motivo, se cierra lo pendiente y al área le llega
 * el aviso para que ajuste sus actividades (`rrhh_no_amplia_el_plazo`).
 */
export async function noAmpliarElPlazo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: 'Solo Recursos Humanos decide el plazo de un área.' }
  const id = z.guid().safeParse(formulario.get('id'))
  if (!id.success) return { ok: false, error: NO_SE_RECONOCE }
  const motivo = z.string().trim().min(5).max(500).safeParse(formulario.get('motivo'))
  if (!motivo.success) return { ok: false, error: 'Escribe por qué no amplías el plazo (de 5 a 500 caracteres): se lo dice al área.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('rrhh_no_amplia_el_plazo', { p_etapa: id.data, p_motivo: motivo.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  repintar()
  return { ok: true, mensaje: 'Plazo sin ampliar. Al área le llegó el aviso con tu motivo para que ajuste sus actividades.' }
}

/**
 * El área que la unidad no lleva: la OT termina sin esperar su etapa (decisión
 * de DKS del 2026-12-23, migración 20270101100000). La marca puede terminar la
 * OT en el acto y quitarla puede devolverla a «En proceso», así que se ponen al
 * día también sus pantallas.
 */
function repintarConLaOt() {
  repintar()
  for (const ruta of ['/ordenes', '/avance', '/vehiculos']) revalidatePath(ruta)
  revalidatePath('/ordenes/[id]', 'page')
}

export async function marcarAreaQueNoLleva(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: SOLO_RRHH }
  const area = z.guid().safeParse(formulario.get('area'))
  const codigo = z.string().trim().min(2).max(60).safeParse(formulario.get('codigo'))
  if (!area.success || !codigo.success) return { ok: false, error: 'No se reconoce el área. Recarga la pantalla.' }
  const motivo = z.string().trim().min(5).max(300).safeParse(formulario.get('motivo'))
  if (!motivo.success) return { ok: false, error: 'Escribe por qué la unidad no la lleva (de 5 a 300 caracteres).' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('marcar_area_que_no_lleva', { p_codigo: codigo.data, p_area: area.data, p_motivo: motivo.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: 'No quedó marcada. Recarga la pantalla.' }
  repintarConLaOt()
  return { ok: true, mensaje: 'Marcada: la OT ya no espera a esa área para terminar.' }
}

export async function quitarAreaQueNoLleva(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: SOLO_RRHH }
  const id = z.guid().safeParse(formulario.get('id'))
  if (!id.success) return { ok: false, error: 'No se reconoce la marca. Recarga la pantalla.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('quitar_area_que_no_lleva', { p_id: id.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: 'No se quitó la marca. Recarga la pantalla.' }
  repintarConLaOt()
  return { ok: true, mensaje: 'Marca quitada: la OT vuelve a esperar la etapa de esa área.' }
}

/** Una etapa en la vista previa de «Ampliar plazo», como la devuelve `ampliar_plazo_de_etapa`. */
export type EtapaQueSeCorre = {
  /** Vacío en la fila CODIGO. */
  etapa_id: string
  nombre: string
  area: string | null
  /**
   * AMPLIADA: la que crece. SE_CORRE: no empezó, se corre entera. SOLO_FIN: ya
   * empezó (ella o una actividad), corre su fecha comprometida. SIN_CAMBIO: no
   * se mueve (empezó y no tiene fecha comprometida). SIN_DIAS: la fecha nueva
   * no suma días de taller. CODIGO: la última fila, dónde termina el código
   * antes y después.
   */
  como: 'AMPLIADA' | 'SE_CORRE' | 'SOLO_FIN' | 'SIN_CAMBIO' | 'SIN_DIAS' | 'CODIGO'
  inicio_antes: string | null
  inicio_despues: string | null
  fin_antes: string | null
  fin_despues: string | null
  actividades: number
}

const AMPLIACION = z
  .object({
    id: z.guid(),
    fin_visto: z.iso.date(),
    como: z.enum(['dias', 'fecha']),
    dias: z.preprocess((v) => (v === '' || v === null ? null : Number(v)), z.number().int().min(1).max(250).nullable()),
    nuevo_fin: FECHA,
    motivo: z.string().trim().max(300).nullable(),
    confirmar: z.enum(['1', '0']),
  })
  .refine((d) => (d.como === 'dias' ? d.dias !== null : d.nuevo_fin !== null), { path: ['como'] })

/**
 * «Ampliar plazo» (migración 20261204620000): primero la vista previa, que no
 * cambia nada; con `confirmar` la base amplía la etapa y corre las áreas que
 * empiezan cuando ella terminaba o después, los mismos días hábiles, con sus
 * actividades. Lleva la fecha que la persona vio (`fin_visto`): si otra
 * persona la movió entretanto, o el mismo envío llega dos veces, la base lo
 * rechaza en vez de ampliar otra vez.
 */
export async function ampliarPlazo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion<EtapaQueSeCorre[]>> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) return { ok: false, error: 'Solo Recursos Humanos amplía el plazo de un área.' }
  const datos = AMPLIACION.safeParse({
    id: formulario.get('id'),
    fin_visto: formulario.get('fin_visto'),
    como: formulario.get('como'),
    dias: formulario.get('dias'),
    nuevo_fin: formulario.get('nuevo_fin'),
    motivo: opcional(formulario.get('motivo')),
    confirmar: formulario.get('confirmar'),
  })
  if (!datos.success) {
    const campo = datos.error.issues[0]?.path[0]
    return {
      ok: false,
      error:
        campo === 'dias' || (campo === 'como' && formulario.get('como') === 'dias')
          ? 'Escribe cuántos días hábiles más, de 1 a 250.'
          : campo === 'nuevo_fin' || campo === 'como'
            ? 'Elige la nueva fecha comprometida.'
            : campo === 'motivo'
              ? 'El motivo puede tener hasta 300 letras.'
              : NO_SE_RECONOCE,
    }
  }
  const { id, fin_visto, como, dias, nuevo_fin, motivo, confirmar } = datos.data
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ampliar_plazo_de_etapa', {
    p_etapa: id,
    p_nuevo_fin: (como === 'fecha' ? nuevo_fin : null) as string,
    p_dias: (como === 'dias' ? dias : null) as number,
    p_motivo: motivo as string,
    p_fin_visto: fin_visto,
    p_confirmar: confirmar === '1',
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  const filas = (data ?? []) as EtapaQueSeCorre[]
  if (filas.length === 0) return { ok: false, error: NO_SE_RECONOCE }
  if (confirmar === '1') repintar()
  return { ok: true, datos: filas }
}
