'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { CUMPLIMIENTOS, leerResultado } from '@/lib/dominio/informes'
import { exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * Lo que hace el jefe de un área con su informe mensual (migración
 * 20261201400000). No hay permiso de puesto que mirar aquí: quién lo elabora lo
 * decide la base con `es_responsable_del_area`, la misma función que la
 * política de su evidencia, y lo rechaza con un mensaje que se entiende (el
 * administrador mira y no elabora). La acción solo exige una sesión activa.
 */

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

/** La ruta del jefe y la de RR. HH.: las dos muestran el informe. */
function alDia(id: string) {
  revalidatePath('/mi-informe')
  revalidatePath(`/mi-informe/${id}`)
  revalidatePath('/rrhh/informes')
}

type RenglonEnviado = { objetivo: string; resultado?: string | null; cumplimiento?: string | null; comentario?: string | null }

/**
 * Lo escrito de cada renglón, de los campos `resultado:<id>`, `cumplimiento:<id>`
 * y `comentario:<id>`. Solo los que la pantalla pintó (`renglon` repetido).
 */
function leerRenglones(formulario: FormData): { ok: true; renglones: RenglonEnviado[] } | { ok: false; error: string } {
  const ids = formulario.getAll('renglon').filter((v): v is string => typeof v === 'string')
  const renglones: RenglonEnviado[] = []
  for (const id of ids) {
    if (!z.guid().safeParse(id).success) return { ok: false, error: 'Vuelve a cargar la pantalla.' }
    const tipo = dato(formulario, `tipo:${id}`)
    const comentario = dato(formulario, `comentario:${id}`)
    if (comentario.length > 1000) return { ok: false, error: 'Un comentario pasa de 1000 caracteres: acórtalo.' }
    if (tipo === 'OBJETIVO') {
      const r = leerResultado(dato(formulario, `resultado:${id}`))
      if (r === 'no-es-numero') return { ok: false, error: 'El resultado es un número, con hasta dos decimales.' }
      renglones.push({ objetivo: id, resultado: r === null ? null : String(r), comentario: comentario || null })
    } else {
      const c = dato(formulario, `cumplimiento:${id}`)
      if (c && !(CUMPLIMIENTOS as readonly string[]).includes(c)) return { ok: false, error: 'Vuelve a cargar la pantalla.' }
      renglones.push({ objetivo: id, cumplimiento: c || null, comentario: comentario || null })
    }
  }
  return { ok: true, renglones }
}

const normal = (t: string | null | undefined) => (t ?? '').replace(/[ \t]+/g, ' ').trim() || null

/**
 * Si el informe ya está enviado: lo envió quien mira y con **lo mismo** que
 * trae este envío (el reintento de uno cuya respuesta se perdió), o no. Otra
 * pestaña con otro plan u otros resultados no es el mismo envío: lo cambiado
 * no entró, y decir «ya quedó» le haría creer que sí (auditoría de la entrega 2).
 */
async function yaSeEnvio(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
  envio: { renglones: RenglonEnviado[]; dificultades: string; plan: string },
): Promise<'igual' | 'distinto' | 'no'> {
  const perfil = await exigirSesion()
  const [inf, ren] = await Promise.all([
    supabase.from('informes_mensuales').select('estado, enviado_por, dificultades, plan_siguiente').eq('id', id).maybeSingle(),
    supabase.from('informe_mensual_renglones').select('objetivo_id, resultado, cumplimiento, comentario').eq('informe_id', id),
  ])
  if (inf.error || ren.error || !inf.data || inf.data.estado !== 'ENVIADO') return 'no'
  if (inf.data.enviado_por !== perfil.id) return 'distinto'
  if (normal(inf.data.plan_siguiente) !== normal(envio.plan) || normal(inf.data.dificultades) !== normal(envio.dificultades)) return 'distinto'
  const guardados = new Map((ren.data ?? []).map((r) => [r.objetivo_id as string, r]))
  for (const r of envio.renglones) {
    const g = guardados.get(r.objetivo)
    const resultado = g?.resultado === null || g?.resultado === undefined ? null : Number(g.resultado)
    const enviado = r.resultado === null || r.resultado === undefined ? null : Number(r.resultado)
    if (resultado !== enviado || (g?.cumplimiento ?? null) !== (r.cumplimiento ?? null) || normal(g?.comentario as string | null) !== normal(r.comentario)) {
      return 'distinto'
    }
  }
  return 'igual'
}

/**
 * Guarda el borrador y, con `intencion=enviar`, lo envía a RR. HH. en el mismo
 * paso: lo que estaba escrito en la pantalla entra antes de enviar. Si guardar
 * entra y enviar no, el borrador queda guardado y el rechazo dice qué falta.
 */
export async function guardarInforme(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  await exigirSesion()
  const id = dato(formulario, 'informe')
  if (!z.guid().safeParse(id).success) return { ok: false, error: 'Vuelve a cargar la pantalla.' }
  const enviar = dato(formulario, 'intencion') === 'enviar'
  const dificultades = dato(formulario, 'dificultades')
  const plan = dato(formulario, 'plan_siguiente')
  if (dificultades.length > 2000) return { ok: false, error: 'Las dificultades pasan de 2000 caracteres: acórtalas.' }
  if (plan.length > 2000) return { ok: false, error: 'El plan del mes siguiente pasa de 2000 caracteres: acórtalo.' }
  const leidos = leerRenglones(formulario)
  if (!leidos.ok) return { ok: false, error: leidos.error }

  const supabase = await createClient()
  const guardado = await supabase.rpc('informe_mensual_guardar', {
    p_informe: id,
    p_renglones: leidos.renglones,
    p_dificultades: dificultades || null,
    p_plan: plan || null,
  })
  if (guardado.error) {
    // La respuesta del primer envío se perdió y se volvió a tocar «Enviar»: ya
    // no se puede guardar porque ya entró. Si lo envió esta misma persona, no es
    // un rechazo.
    const enviado = await yaSeEnvio(supabase, id, { renglones: leidos.renglones, dificultades, plan })
    if (enviar && enviado === 'igual') {
      alDia(id)
      return { ok: true, mensaje: 'El informe ya había quedado enviado a Recursos Humanos la primera vez.' }
    }
    if (enviado === 'distinto') {
      // No se revalida: la pantalla se queda con lo escrito y este aviso, y la persona decide.
      return {
        ok: false,
        error:
          'Este informe ya se había enviado a Recursos Humanos, desde esta u otra pestaña, y lo que cambiaste aquí no entró. Recarga la pantalla para ver lo que se envió; si hay que corregir algo, avísale a Recursos Humanos.',
      }
    }
    return { ok: false, error: mensajeDeError(guardado.error) }
  }
  if (guardado.data !== id) return { ok: false, error: 'No quedó guardado. Recarga la pantalla.' }
  if (!enviar) {
    alDia(id)
    return { ok: true, mensaje: 'Borrador guardado. Puedes seguir más tarde.' }
  }

  const enviado = await supabase.rpc('informe_mensual_enviar', { p_informe: id })
  alDia(id)
  if (enviado.error) {
    const motivo = mensajeDeError(enviado.error)
    // Si RR. HH. sumó un renglón con la pantalla abierta, lo que falta no se ve en ella.
    const recargar = motivo.startsWith('Falta') ? ' Si no lo ves en la pantalla, recárgala: Recursos Humanos pudo sumar un renglón.' : ''
    return { ok: false, error: `Lo escrito quedó guardado, pero no se envió: ${motivo}${recargar}` }
  }
  if (enviado.data !== id) return { ok: false, error: 'Lo escrito quedó guardado, pero no se sabe si se envió. Recarga la pantalla.' }
  return { ok: true, mensaje: 'Informe enviado a Recursos Humanos.' }
}

const RUTA_DE_EVIDENCIA = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp|xlsx)$/

/** Suma a su informe en borrador un archivo de evidencia ya subido a Storage. Lo decide `informe_mensual_adjuntar`. */
export async function adjuntarEvidencia(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  await exigirSesion()
  const analisis = z
    .object({
      id: z.guid(),
      informe: z.guid(),
      descripcion: z.string().min(3, 'Cuenta qué muestra el archivo, en al menos 3 caracteres.').max(200, 'Lo que muestra el archivo pasa de 200 caracteres.'),
      ruta: z.string().regex(RUTA_DE_EVIDENCIA, 'Vuelve a adjuntar el archivo.'),
      nombre: z.string().max(300, 'El nombre del archivo es demasiado largo: acórtalo y vuelve a subirlo.'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      informe: dato(formulario, 'informe'),
      descripcion: dato(formulario, 'descripcion'),
      ruta: dato(formulario, 'ruta'),
      nombre: dato(formulario, 'nombre'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el archivo.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('informe_mensual_adjuntar', {
    p_id: d.id,
    p_informe: d.informe,
    p_descripcion: d.descripcion,
    p_ruta: d.ruta,
    p_nombre: d.nombre || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'La evidencia no quedó en el informe. Recarga la pantalla.' }

  alDia(d.informe)
  return { ok: true, mensaje: 'Evidencia sumada al informe.' }
}

/** Quita del informe en borrador un archivo de evidencia: no se borra, queda retirado. */
export async function retirarEvidencia(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  await exigirSesion()
  const analisis = z.object({ id: z.guid(), informe: z.guid() }).safeParse({ id: dato(formulario, 'id'), informe: dato(formulario, 'informe') })
  if (!analisis.success) return { ok: false, error: 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('informe_mensual_retirar_evidencia', { p_archivo: analisis.data.id })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'No se quitó. Recarga la pantalla.' }

  alDia(analisis.data.informe)
  return { ok: true, mensaje: 'Evidencia quitada del informe.' }
}
