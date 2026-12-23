'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { ETAPA_QUE_NO_ESTA, mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { areaDeActividad } from '@/lib/datos/actividades'
import { exigirSesion, puede, puedeArmarHoja, puedeHojaDeArea, type PerfilSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * La hoja del área se escribe con dos manos y cada una tiene su permiso, que es
 * exactamente el que la base va a pedir:
 *
 *   · Armar la lista y ponerle el peso a cada actividad: Diseño (`diseno.planos`),
 *     que desglosa la unidad, para cualquier área; y `produccion.actividades`
 *     —el jefe de maestranza y el supervisor de producción— para la suya
 *     (migración 106, `puedeArmarHoja`).
 *   · Reportar el avance del día: `produccion.registrar`, el mismo con el que se
 *     carga el parte diario. El operario reporta pero no arma la lista.
 *
 * Los topes no se comprueban acá sino en la base, y por eso los mensajes se
 * traducen: que las actividades de un área no pasen del 100 % y que lo
 * reportado no pase del 100 % de la actividad son reglas del negocio, no de la
 * pantalla, y tienen que valer aunque se escriba por otra vía.
 *
 * Y hay un tercer filtro, el del área: la hoja de Maestranza no la escribe el
 * supervisor de Acabados. Eso lo decide el RLS —`puede_hoja_de_area`— y acá se
 * comprueba lo mismo, con `puedeHojaDeArea`, solo para poder decir por qué. Sin
 * esta comprobación el UPDATE afecta cero filas y no da error: el fallo mudo de
 * siempre.
 */
const REGLAS: Record<string, string> = {
  uq_ot_actividad: 'Esa área ya tiene una actividad con ese nombre en esta orden.',
  uq_avance_del_dia: 'Ya reportaste esta actividad hoy. Corrige el reporte de hoy en vez de agregar otro.',
  ot_actividad_avances_avance_pct_check: 'El avance del día tiene que estar entre 1 y 100.',
  ot_actividades_peso_pct_check: 'El peso tiene que estar entre 0 y 100.',
}

function traducir(error: { message: string }) {
  for (const [regla, texto] of Object.entries(REGLAS)) {
    if (error.message.includes(regla)) return texto
  }
  // Los topes vienen como `raise exception` con el mensaje ya redactado para
  // quien lo lee: «Las actividades de Producción … no pueden pasar de 100».
  return mensajeDeError(error)
}

const nulo = (v: string | undefined) => (v && v.trim().length > 0 ? v.trim() : null)

const SIN_AREA = 'No se pudo comprobar de qué área es la actividad. Vuelve a intentar.'

/**
 * `areaDeActividad` sin que un corte de la base tumbe la pantalla: devuelve
 * `undefined` si no respondió, para avisar «vuelve a intentar» en vez de «es
 * de otra área» y sin perder lo escrito en el formulario.
 */
async function areaOFallo(actividadId: string): Promise<string | null | undefined> {
  try {
    return await areaDeActividad(actividadId)
  } catch (e) {
    console.error('No se pudo leer el área de la actividad', actividadId, e)
    return undefined
  }
}

async function puedeEditarTarea(perfil: PerfilSesion, ordenId: string, areaId: string | null) {
  if (!areaId) return false
  const supabase = await createClient()
  const { data: orden, error } = await supabase.from('ordenes_trabajo')
    .select('plan_etapas_manual').eq('id', ordenId).maybeSingle()
  if (error || !orden) return false
  return orden.plan_etapas_manual
    ? perfil.rol.codigo === 'SUPERVISOR' && perfil.area_id === areaId && puede(perfil, 'produccion.registrar')
    : puedeArmarHoja(perfil, areaId)
}

const esquemaActividad = z.object({
  orden_id: z.guid(),
  etapa_id: z.union([z.guid(), z.literal('')]).optional(),
  area_id: z.guid('Elige el área'),
  nombre: z.string().trim().min(3, 'Escribe qué actividad es'),
  referencia: z.string().trim().optional(),
  detalle: z.string().trim().optional(),
  peso_pct: z.coerce.number().min(0).max(100).default(0),
  orden_secuencia: z.coerce.number().int().min(1).max(999).default(1),
  // Según el cronograma, si lo hay (migración 099): desde y hasta cuándo.
  fecha_inicio_plan: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'La fecha de inicio no se entiende').optional(),
  fecha_fin_plan: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'La fecha de fin no se entiende').optional(),
})

export async function agregarActividad(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['produccion.actividades', 'diseno.planos', 'produccion.registrar'])) {
    return { ok: false, error: 'No tienes permiso para agregar actividades a la lista.' }
  }

  const analisis = esquemaActividad.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos.' }
  }

  const v = analisis.data

  if (!await puedeEditarTarea(perfil, v.orden_id, v.area_id)) {
    return { ok: false, error: 'Esa hoja es de otra área: cada uno arma la suya.' }
  }

  const inicio = nulo(v.fecha_inicio_plan)
  const fin = nulo(v.fecha_fin_plan)
  if (inicio && fin && fin < inicio) {
    return { ok: false, error: 'La actividad no puede terminar antes de empezar.' }
  }

  const supabase = await createClient()
  if (v.etapa_id) {
    const { data: etapa, error: errorEtapa } = await supabase.from('ot_etapas')
      .select('id').eq('id', v.etapa_id).eq('orden_id', v.orden_id).maybeSingle()
    if (errorEtapa) return { ok: false, error: mensajeDeError(errorEtapa) }
    if (!etapa) return { ok: false, error: ETAPA_QUE_NO_ESTA }
  }

  const { data, error } = await supabase
    .from('ot_actividades')
    .insert({
      orden_id: v.orden_id,
      area_id: v.area_id,
      etapa_id: nulo(v.etapa_id),
      nombre: v.nombre,
      referencia: nulo(v.referencia),
      detalle: nulo(v.detalle),
      peso_pct: v.peso_pct,
      orden_secuencia: v.orden_secuencia,
      fecha_inicio_plan: inicio,
      fecha_fin_plan: fin,
      creado_por: perfil.id,
    })
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: traducir(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Actividad agregada.' }
}

const esquemaEditar = z.object({
  id: z.guid(),
  orden_id: z.guid(),
  etapa_id: z.union([z.guid(), z.literal('')]).optional(),
  nombre: z.string().trim().min(3, 'Escribe qué actividad es'),
  referencia: z.string().trim().optional(),
  detalle: z.string().trim().optional(),
  orden_secuencia: z.coerce.number().int().min(1).max(999).default(1),
  fecha_inicio_plan: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'La fecha de inicio no se entiende').optional(),
  fecha_fin_plan: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'La fecha de fin no se entiende').optional(),
})

/**
 * Corregir una actividad ya cargada: el nombre, la referencia, el número y las
 * fechas del cronograma. El peso tiene su propia acción porque cambia el 100 %
 * del área y la base lo defiende aparte. Antes, un nombre mal escrito
 * obligaba a quitar la actividad y volver a cargarla, con lo reportado perdido.
 */
export async function editarActividad(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['produccion.actividades', 'diseno.planos'])) {
    return { ok: false, error: 'No tienes permiso para corregir la lista de actividades.' }
  }

  const analisis = esquemaEditar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos.' }
  }
  const v = analisis.data

  const area = await areaOFallo(v.id)
  if (area === undefined) return { ok: false, error: SIN_AREA }
  if (!await puedeEditarTarea(perfil, v.orden_id, area)) {
    return { ok: false, error: 'Esa actividad es de la hoja de otra área.' }
  }

  const inicio = nulo(v.fecha_inicio_plan)
  const fin = nulo(v.fecha_fin_plan)
  if (inicio && fin && fin < inicio) {
    return { ok: false, error: 'La actividad no puede terminar antes de empezar.' }
  }

  const supabase = await createClient()
  if (v.etapa_id) {
    const { data: etapa, error: errorEtapa } = await supabase.from('ot_etapas')
      .select('id').eq('id', v.etapa_id).eq('orden_id', v.orden_id).maybeSingle()
    if (errorEtapa) return { ok: false, error: mensajeDeError(errorEtapa) }
    if (!etapa) return { ok: false, error: ETAPA_QUE_NO_ESTA }
  }
  const { data, error } = await supabase
    .from('ot_actividades')
    .update({
      nombre: v.nombre,
      etapa_id: nulo(v.etapa_id),
      referencia: nulo(v.referencia),
      detalle: nulo(v.detalle),
      orden_secuencia: v.orden_secuencia,
      fecha_inicio_plan: inicio,
      fecha_fin_plan: fin,
    })
    .eq('id', v.id)
    .eq('orden_id', v.orden_id)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: traducir(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  revalidatePath('/avance', 'layout')
  return { ok: true, mensaje: 'Actividad corregida.' }
}

const esquemaPeso = z.object({
  id: z.guid(),
  orden_id: z.guid(),
  peso_pct: z.coerce.number().min(0).max(100),
})

export async function cambiarPesoActividad(
  _previo: unknown,
  datos: FormData,
): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['produccion.actividades', 'diseno.planos'])) {
    return { ok: false, error: 'No tienes permiso para poner el peso de las actividades.' }
  }

  const analisis = esquemaPeso.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el peso.' }
  }

  const v = analisis.data

  const area = await areaOFallo(v.id)
  if (area === undefined) return { ok: false, error: SIN_AREA }
  if (!await puedeEditarTarea(perfil, v.orden_id, area)) {
    return { ok: false, error: 'Ese peso es de la hoja de otra área.' }
  }

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_actividades')
    .update({ peso_pct: v.peso_pct })
    .eq('id', v.id)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: traducir(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Peso corregido.' }
}

const esquemaQuitar = z.object({ id: z.guid(), orden_id: z.guid() })

export async function quitarActividad(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['produccion.actividades', 'diseno.planos'])) {
    return { ok: false, error: 'No tienes permiso para quitar actividades de la lista.' }
  }

  const analisis = esquemaQuitar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'No se pudo identificar la actividad.' }

  const v = analisis.data
  const supabase = await createClient()

  // Con avances reportados no se borra: es el diario del taller y el hueco no
  // lo puede explicar nadie después.
  const { data: reportada } = await supabase
    .from('v_ot_actividades')
    .select('nombre, reportes, area_id')
    .eq('id', v.id)
    .maybeSingle()

  if (!await puedeEditarTarea(perfil, v.orden_id, reportada?.area_id ?? null)) {
    return { ok: false, error: 'Esa actividad es de la hoja de otra área.' }
  }

  if (reportada && Number(reportada.reportes ?? 0) > 0) {
    return {
      ok: false,
      error: `«${reportada.nombre}» ya tiene avances reportados: se puede corregir, pero no quitar.`,
    }
  }

  const { data, error } = await supabase
    .from('ot_actividades')
    .delete()
    .eq('id', v.id)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: traducir(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Actividad quitada.' }
}

// ------------------------------------------------------------- el cronograma
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/

const esquemaFilaCronograma = z.object({
  area_id: z.guid(),
  nombre: z.string().trim().min(1).max(200),
  referencia: z.string().trim().max(200).nullable().optional(),
  peso_pct: z.number().min(0).max(100),
  inicio: z.string().regex(ES_FECHA).nullable().optional(),
  fin: z.string().regex(ES_FECHA).nullable().optional(),
})

/**
 * Cargar el cronograma de un Excel, ya leído en el navegador (`leerCronograma`).
 * La base vuelve a validarlo todo y lo carga de una vez o nada
 * (`cargar_cronograma`, migración 099). Acá se comprueba lo mismo que el RLS
 * —que cada fila sea de un área propia— para poder decir cuál no lo es.
 */
export async function cargarCronograma(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['produccion.actividades', 'diseno.planos'])) {
    return { ok: false, error: 'No tienes permiso para cargar el cronograma.' }
  }

  const orden = z.guid().safeParse(datos.get('orden_id'))
  if (!orden.success) return { ok: false, error: 'No se pudo identificar la orden.' }

  let filas: z.infer<typeof esquemaFilaCronograma>[]
  try {
    const analisis = z.array(esquemaFilaCronograma).min(1).max(500).safeParse(JSON.parse(String(datos.get('filas') ?? '[]')))
    if (!analisis.success) return { ok: false, error: 'El cronograma trae filas que no se entienden: revisa el archivo.' }
    filas = analisis.data
  } catch {
    return { ok: false, error: 'El cronograma no se pudo leer: vuelve a elegir el archivo.' }
  }

  const ajena = filas.find((f) => !puedeArmarHoja(perfil, f.area_id))
  if (ajena) {
    return { ok: false, error: `«${ajena.nombre}» es de la hoja de otra área: cada uno carga la suya.` }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cargar_cronograma', { p_orden: orden.data, p_filas: filas })

  if (error) return { ok: false, error: traducir(error) }
  const r = data as { nuevas?: number; actualizadas?: number } | null
  if (!r) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${orden.data}`)
  revalidatePath('/avance')

  const nuevas = r.nuevas ?? 0
  const actualizadas = r.actualizadas ?? 0
  return {
    ok: true,
    mensaje: `Cronograma cargado: ${nuevas} ${nuevas === 1 ? 'actividad nueva' : 'actividades nuevas'} y ${actualizadas} ${actualizadas === 1 ? 'actualizada' : 'actualizadas'}.`,
  }
}

const esquemaAvance = z.object({
  actividad_id: z.guid(),
  orden_id: z.guid(),
  fecha: z.string().min(1, 'Falta la fecha'),
  avance_pct: z.coerce.number().min(0.01, 'El avance del día tiene que ser mayor que cero').max(100),
  nota: z.string().trim().optional(),
  foto_ruta: z.string().trim().optional(),
  materiales_usados: z.string().optional(),
})

/** El reporte del día: lo que se avanzó hoy, no el acumulado. */
export async function reportarAvance(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()

  const analisis = esquemaAvance.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el reporte.' }
  }

  const v = analisis.data
  const supabase = await createClient()
  const { data: orden, error: errorOrden } = await supabase.from('ordenes_trabajo')
    .select('plan_etapas_manual').eq('id', v.orden_id).maybeSingle()
  if (errorOrden || !orden) return { ok: false, error: 'No se pudo comprobar la orden.' }
  if (!puede(perfil, orden.plan_etapas_manual ? 'produccion.reportar_tarea' : 'produccion.registrar')) {
    return { ok: false, error: 'No tienes permiso para registrar ni corregir el reporte de la tarea.' }
  }

  const area = await areaOFallo(v.actividad_id)
  if (area === undefined) return { ok: false, error: SIN_AREA }
  if (!puedeHojaDeArea(perfil, area)) {
    return { ok: false, error: 'Ese avance es de otra área: cada uno reporta lo suyo.' }
  }

  const materiales = z.array(z.object({ movimiento_id: z.guid(), cantidad: z.number().positive() })).max(30)
  let usados: z.infer<typeof materiales> = []
  try {
    usados = materiales.parse(JSON.parse(v.materiales_usados || '[]'))
  } catch {
    return { ok: false, error: 'Revisa los materiales usados.' }
  }
  if (orden.plan_etapas_manual && (!v.foto_ruta || !v.foto_ruta.startsWith(`ot/${v.orden_id}/taller/`))) {
    return { ok: false, error: 'Adjunta una foto de la tarea antes de reportarla.' }
  }

  const { data, error } = await supabase
    .from('ot_actividad_avances')
    .insert({
      actividad_id: v.actividad_id,
      orden_id: v.orden_id,
      fecha: v.fecha,
      avance_pct: v.avance_pct,
      nota: nulo(v.nota),
      foto_ruta: nulo(v.foto_ruta),
      materiales_usados: usados,
      reportado_por: perfil.id,
    })
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: traducir(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  // También se reporta desde /avance y se lee en /avance/diario.
  revalidatePath('/avance', 'layout')
  return { ok: true, mensaje: 'Avance del día reportado.' }
}

const esquemaHoja = z.object({ orden_id: z.guid() })

/**
 * El jefe aprueba de una vez lo que queda por aprobar de esta orden. Es el
 * gemelo de `aprobarElDia` de /avance/diario, pero por orden y no por fecha:
 * desde la OT no había forma de aprobar sin ir reporte por reporte.
 */
export async function aprobarHojaDeOrden(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'produccion.aprobar_reportes')) {
    return { ok: false, error: 'No tienes permiso para aprobar los reportes de esta orden.' }
  }

  const analisis = esquemaHoja.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'No se pudo identificar la orden.' }
  const v = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ot_actividad_avances')
    .update({ revision: 'APROBADO' })
    .eq('orden_id', v.orden_id)
    .eq('revision', 'PENDIENTE')
    .select('id')

  if (error) return { ok: false, error: mensajeDeError(error) }
  const cuantos = data?.length ?? 0
  if (cuantos === 0) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  revalidatePath('/avance', 'layout')
  return { ok: true, mensaje: cuantos === 1 ? 'Reporte aprobado.' : `${cuantos} reportes aprobados.` }
}

// ------------------------------------------------------ el día de un área
const esquemaDiaDeArea = z.object({
  orden_id: z.guid(),
  area_id: z.guid(),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Falta la fecha'),
})

/**
 * El reporte del día de un área entera: una fila por actividad con lo que
 * avanzó hoy. Llegan como `avance_<actividad>` y `nota_<actividad>`; las que
 * vienen en blanco no se mandan. Un solo `insert` con todas las filas: la
 * restricción `uq_avance_del_dia` y las políticas siguen valiendo fila por
 * fila, y si una falla no entra ninguna y se dice cuál.
 */
export async function reportarDiaDeArea(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'produccion.registrar')) {
    return { ok: false, error: 'No tienes permiso para reportar avance de producción.' }
  }

  const analisis = esquemaDiaDeArea.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el reporte.' }
  }
  const v = analisis.data

  if (!puedeHojaDeArea(perfil, v.area_id)) {
    return { ok: false, error: 'Esa hoja es de otra área: cada uno reporta lo suyo.' }
  }

  const filas: { actividad_id: string; orden_id: string; fecha: string; avance_pct: number; nota: string | null; reportado_por: string }[] = []
  for (const [clave, valor] of datos.entries()) {
    const m = /^avance_([0-9a-f-]{36})$/.exec(clave)
    if (!m || typeof valor !== 'string' || valor.trim() === '') continue
    const pct = Number(valor)
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      return { ok: false, error: 'El avance del día tiene que estar entre 1 y 100.' }
    }
    const nota = datos.get(`nota_${m[1]}`)
    filas.push({
      actividad_id: m[1],
      orden_id: v.orden_id,
      fecha: v.fecha,
      avance_pct: pct,
      nota: typeof nota === 'string' && nota.trim() ? nota.trim() : null,
      reportado_por: perfil.id,
    })
  }
  if (filas.length === 0) return { ok: false, error: 'No marcaste ningún avance: pon el porcentaje de lo que se hizo hoy.' }

  const supabase = await createClient()
  const { data, error } = await supabase.from('ot_actividad_avances').insert(filas).select('id')

  if (error) return { ok: false, error: traducir(error) }
  const cuantas = data?.length ?? 0
  if (cuantas === 0) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  revalidatePath('/avance', 'layout')
  return { ok: true, mensaje: cuantas === 1 ? 'Reportada 1 actividad.' : `Reportadas ${cuantas} actividades.` }
}
