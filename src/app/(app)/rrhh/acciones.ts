'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { nombreDePlanilla } from '@/lib/dominio/estados'
import { hoyLima, mesLargo } from '@/lib/format'
import { editaComoRrhh, exigirPermiso } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

// Las planillas del mes las arma Recursos Humanos; el administrador las ve (migración 20261020167000).
const SOLO_RRHH='No tienes permiso para cambiar las planillas: el administrador las ve, pero no las cambia.'
const uuid=z.guid()
const volver=()=>revalidatePath('/rrhh')

// La planilla del mes va en soles y de un mes que ya empezó: con cualquiera de las dos mal,
// ocupaba el lugar de la buena, que es una sola por tipo y mes (punto 07, 23/12/2026).
export async function crearPlanilla(_previo:unknown, datos:FormData):Promise<ResultadoAccion> {
  if(!editaComoRrhh(await exigirPermiso('rrhh.gestionar_planillas'),'rrhh.gestionar_planillas')) return {ok:false,error:SOLO_RRHH}
  const v=z.object({tipo:z.enum(['TALLER','ADMINISTRATIVA','SUBCONTRATOS']),periodo:z.iso.date(),observacion:z.string().trim().max(1000)}).safeParse(Object.fromEntries(datos))
  if(!v.success || !v.data.periodo.endsWith('-01')) return {ok:false,error:'Elige el tipo y el mes. El período debe empezar el día 1.'}
  // Una pestaña de antes de este cambio todavía ofrece dólares.
  if(datos.get('moneda')==='USD') return {ok:false,error:'La planilla del mes va en soles. Recarga la página.'}
  if(v.data.periodo>hoyLima()) return {ok:false,error:'Ese mes todavía no empieza: crea la planilla desde su primer día.'}
  const db=await createClient()
  const {data,error}=await db.from('planillas').insert({...v.data,moneda:'PEN'}).select('id').maybeSingle()
  if(error?.code==='23505') return {ok:false,error:`Ya hay ${nombreDePlanilla(v.data.tipo)} de ${mesLargo(v.data.periodo)}: está en la lista de abajo. Si se creó mal y no tiene personas, quítala y vuelve a crearla.`}
  if(error) return {ok:false,error:mensajeDeError(error)}
  if(!data) return {ok:false,error:NO_TOCO_NADA}
  volver(); return {ok:true,mensaje:'Planilla en borrador creada.'}
}

export async function agregarPersona(_previo:unknown,datos:FormData):Promise<ResultadoAccion> {
  if(!editaComoRrhh(await exigirPermiso('rrhh.gestionar_planillas'),'rrhh.gestionar_planillas')) return {ok:false,error:SOLO_RRHH}
  const v=z.object({planilla_id:uuid,nombre:z.string().trim().min(3).max(160),documento:z.string().trim().max(20),monto:z.coerce.number().min(0).multipleOf(0.01)}).safeParse(Object.fromEntries(datos))
  if(!v.success) return {ok:false,error:'Indica planilla, nombre y monto válidos.'}
  const db=await createClient()
  const {data,error}=await db.from('planilla_personas').insert({...v.data,documento:v.data.documento||null}).select('id').maybeSingle()
  if(error) return {ok:false,error:mensajeDeError(error)}
  if(!data) return {ok:false,error:NO_TOCO_NADA}
  volver(); return {ok:true,mensaje:'Persona o subcontrato agregado.'}
}

export async function cerrarPlanilla(_previo:unknown,datos:FormData):Promise<ResultadoAccion> {
  if(!editaComoRrhh(await exigirPermiso('rrhh.gestionar_planillas'),'rrhh.gestionar_planillas')) return {ok:false,error:SOLO_RRHH}
  const id=uuid.safeParse(datos.get('planilla_id'))
  if(!id.success) return {ok:false,error:'Planilla no válida.'}
  const db=await createClient()
  const {data,error}=await db.rpc('cerrar_planilla',{p_planilla:id.data})
  if(error) return {ok:false,error:mensajeDeError(error)}
  if(data!==id.data) return {ok:false,error:NO_TOCO_NADA}
  volver(); revalidatePath('/codigos-internos/detalle')
  // Qué pasa con su costo (el ajuste, o que queda como registro) lo dice la ventana antes de confirmar.
  return {ok:true,mensaje:'Planilla cerrada.'}
}

/** Quitar la planilla en borrador que se creó mal, mientras no tiene personas. Mismo permiso que `quitar_planilla_en_borrador`. */
export async function quitarPlanilla(_previo:unknown,datos:FormData):Promise<ResultadoAccion> {
  if(!editaComoRrhh(await exigirPermiso('rrhh.gestionar_planillas'),'rrhh.gestionar_planillas')) return {ok:false,error:SOLO_RRHH}
  const id=uuid.safeParse(datos.get('planilla_id'))
  if(!id.success) return {ok:false,error:'Planilla no válida.'}
  const db=await createClient()
  const {data,error}=await db.rpc('quitar_planilla_en_borrador',{p_planilla:id.data})
  if(error) return {ok:false,error:mensajeDeError(error)}
  if(data!==id.data) return {ok:false,error:NO_TOCO_NADA}
  volver(); return {ok:true,mensaje:'Planilla quitada.'}
}

/**
 * Quitar a una persona de la planilla en borrador: corrige una carga
 * equivocada. La baja de quien dejó de trabajar va por
 * Personal.
 */
export async function quitarPersona(_previo:unknown,datos:FormData):Promise<ResultadoAccion> {
  if(!editaComoRrhh(await exigirPermiso('rrhh.gestionar_planillas'),'rrhh.gestionar_planillas')) return {ok:false,error:SOLO_RRHH}
  const id=uuid.safeParse(datos.get('persona_id'))
  if(!id.success) return {ok:false,error:'Persona no válida.'}
  const db=await createClient()
  const {data,error}=await db.rpc('quitar_persona_de_planilla',{p_persona:id.data})
  if(error) return {ok:false,error:mensajeDeError(error)}
  if(data!==id.data) return {ok:false,error:NO_TOCO_NADA}
  volver(); return {ok:true,mensaje:'Persona quitada de la planilla.'}
}
