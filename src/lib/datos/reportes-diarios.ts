import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { BUCKET_FOTOS_REPORTE, type LadoValidacion } from '@/lib/dominio/reporte-diario'
import { createClient } from '@/lib/supabase/server'

/**
 * Un trabajo realizado, con su avance y la actividad que avanza: la de un plano,
 * la de un subcontrato o una propia. Los de antes del 2026-10-20 van sin ella.
 */
export type TrabajoReporte = {
  id: string
  orden: number
  descripcion: string
  avance: number
  actividad_id: string | null
  plano_id: string | null
  subcontrato_id: string | null
  /** La actividad del cronograma del área (migración 20261204700000). */
  etapa_id: string | null
}

type FilaTrabajo = Omit<TrabajoReporte, 'plano_id' | 'subcontrato_id' | 'etapa_id'> & {
  actividad: Uno<{ plano_id: string | null; subcontrato_id: string | null; etapa_id: string | null }>
}

/**
 * Una persona del reporte con sus horas. `costeo` solo lo sabe RR. HH., que ve
 * el tareo: para el supervisor y Gerencia llega `null`.
 */
export type PersonaReporte = {
  id: string
  trabajo_id: string | null
  trabajador_id: string
  nombre: string
  cargo: string | null
  horas: number
  costeo: 'EN_COSTEO' | 'ESPERA_COSTO' | 'ANULADO' | null
}

/** Un reporte en la lista: lo justo para reconocerlo y contar su gente y sus horas. */
export type ReporteListado = {
  id: string
  fecha: string
  codigo_interno: string
  asunto: string
  descripcion: string
  personal_general: boolean
  registrado_por: string
  creado_en: string
  anulado_en: string | null
  motivo_anulacion: string | null
  visto_gerencia_en: string | null
  visto_rrhh_en: string | null
  observado_en: string | null
  observacion_area: LadoValidacion | null
  observacion: string | null
  /** El reporte observado que este corrige. */
  reemplaza_a: string | null
  area: string | null
  /** Lo que el supervisor dijo que haría su gente el siguiente día de taller; los de antes del 2026-12-04 no lo traen. */
  plan_siguiente: string | null
  trabajos: TrabajoReporte[]
  personal: { trabajador_id: string; horas: number }[]
  /** Quien entró sin ficha de taller y espera a RR. HH. (regla 11): sus horas, aparte. */
  por_confirmar: { persona_id: string; horas: number }[]
  fotos: number
}

/** El reporte completo, con su personal y sus fotos firmadas. */
export type ReporteDetalle = Omit<ReporteListado, 'personal' | 'por_confirmar' | 'fotos'> & {
  personal: PersonaReporte[]
  fotos: { id: string; orden: number; ruta: string; enlace: string | null }[]
  /** El reporte que corrigió a este, si lo observaron y el supervisor ya lo subió de nuevo. */
  corregido_por: string | null
  /**
   * Los otros códigos que subieron con este, en el mismo envío: los guardó la
   * misma transacción (`registrar_reportes_diarios`), así que comparten autor e
   * instante.
   */
  del_mismo_envio: { id: string; codigo_interno: string; anulado_en: string | null }[]
  /**
   * Quien entró sin ficha de taller (regla 11, entrega 5 del plan de áreas
   * conectadas): sus horas no van a planilla ni a costos hasta que RR. HH. la
   * confirme. Solo las que todavía no pasaron al personal: las que pasaron ya
   * están en `personal`. `sin_pasar` dice por qué una no pasó al confirmarla.
   */
  por_confirmar: PersonaPorConfirmarDelReporte[]
}

export type PersonaPorConfirmarDelReporte = {
  id: string
  trabajo_id: string | null
  persona_id: string
  nombre: string
  horas: number
  sin_pasar: string | null
}

type Uno<T> = T | T[] | null
/** Una relación 1 a 1 llega como objeto; si llegara como lista, se toma la primera. */
function unico<T>(valor: Uno<T>): T | null {
  return Array.isArray(valor) ? (valor[0] ?? null) : valor
}

const COLUMNAS_REPORTE =
  'id, fecha, codigo_interno, asunto, descripcion, personal_general, registrado_por, creado_en, anulado_en, motivo_anulacion,' +
  ' visto_gerencia_en, visto_rrhh_en, observado_en, observacion_area, observacion, reemplaza_a,' +
  ' area:areas(nombre),' +
  ' plan:reporte_diario_planes!reporte_diario_planes_reporte_id_fkey(plan),' +
  ' trabajos:reporte_diario_trabajos!reporte_diario_trabajos_reporte_id_fkey(id, orden, descripcion, avance, actividad_id,' +
  ' actividad:codigo_actividades!reporte_diario_trabajos_actividad_id_fkey(plano_id, subcontrato_id, etapa_id))'

type FilaReporte = Omit<ReporteListado, 'area' | 'plan_siguiente' | 'trabajos' | 'personal' | 'por_confirmar' | 'fotos'> & {
  area: Uno<{ nombre: string }>
  plan: Uno<{ plan: string }>
  trabajos: FilaTrabajo[] | null
}

function cabecera({ plan, ...fila }: FilaReporte) {
  return {
    ...fila,
    area: unico(fila.area)?.nombre ?? null,
    plan_siguiente: unico(plan)?.plan ?? null,
    trabajos: [...(fila.trabajos ?? [])]
      .sort((a, b) => a.orden - b.orden)
      .map(({ actividad, ...t }) => ({
        ...t,
        plano_id: unico(actividad)?.plano_id ?? null,
        subcontrato_id: unico(actividad)?.subcontrato_id ?? null,
        etapa_id: unico(actividad)?.etapa_id ?? null,
      })),
  }
}

/** Del primer día de un mes `YYYY-MM` al primero del siguiente, como texto. */
function rangoDelMes(mes: string) {
  const [anio, m] = mes.split('-').map(Number)
  const hasta = `${m === 12 ? anio + 1 : anio}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`
  return { desde: `${mes}-01`, hasta }
}

/** Lo que lee la lista: la cabecera, su gente con sus horas y cuántas fotos tiene. */
const COLUMNAS_LISTA =
  `${COLUMNAS_REPORTE},` +
  ' personal:reporte_diario_personal!reporte_diario_personal_reporte_id_fkey(trabajador_id, horas),' +
  ' por_confirmar:reporte_diario_por_confirmar!reporte_diario_por_confirmar_reporte_id_fkey(persona_id, horas, linea_id, sin_pasar),' +
  ' fotos:reporte_diario_fotos!reporte_diario_fotos_reporte_id_fkey(id)'

type FilaListada = FilaReporte & {
  personal: { trabajador_id: string; horas: number | string }[] | null
  por_confirmar: { persona_id: string; horas: number | string; linea_id: string | null; sin_pasar: string | null }[] | null
  fotos: { id: string }[] | null
}

function enLista(f: FilaListada): ReporteListado {
  return {
    ...cabecera(f),
    personal: (f.personal ?? []).map((p) => ({ trabajador_id: p.trabajador_id, horas: Number(p.horas) })),
    // La que ya pasó con su ficha está en `personal`; la que no pasó, no cuenta.
    por_confirmar: (f.por_confirmar ?? [])
      .filter((p) => p.linea_id === null && p.sin_pasar === null)
      .map((p) => ({ persona_id: p.persona_id, horas: Number(p.horas) })),
    fotos: (f.fotos ?? []).length,
  }
}

/**
 * Los reportes de un mes (`YYYY-MM`), del más reciente al más viejo, con los
 * anulados. El RLS decide cuáles: al supervisor, los suyos; a RR. HH. y
 * Gerencia, todos. El mes se lee entero, de mil en mil: con un tope, los
 * primeros días de un mes con muchos reportes no salían y las cuentas de arriba
 * de la lista quedaban cortas.
 */
export async function listarReportesDiarios(mes: string): Promise<ReporteListado[]> {
  const supabase = await createClient()
  const { desde, hasta } = rangoDelMes(mes)
  const { data, error } = await todasLasFilas(
    () => supabase.from('reportes_diarios').select(COLUMNAS_LISTA).gte('fecha', desde).lt('fecha', hasta),
    ['fecha.desc', 'creado_en.desc', 'id'],
  )
  if (error) throw new Error(`No se pudieron leer los reportes diarios: ${error.message}`)
  return (data as unknown as FilaListada[]).map(enLista)
}

/** Cuántos de los que esperan su visto se ven de una vez; al dárselo, sale el que sigue. */
const TOPE_POR_VALIDAR = 10

/**
 * Los reportes que esperan el visto de Gerencia o el de RR. HH., de cualquier
 * mes, el más antiguo primero: los mismos que cuentan el globo del menú y «Por
 * decidir». Vienen los primeros y cuántos son en total.
 */
export async function reportesQueEsperanVisto(lado: LadoValidacion): Promise<{ total: number; reportes: ReporteListado[] }> {
  const supabase = await createClient()
  const { data, count, error } = await supabase
    .from('reportes_diarios')
    .select(COLUMNAS_LISTA, { count: 'exact' })
    .is('anulado_en', null)
    .is('observado_en', null)
    .is(lado === 'GERENCIA' ? 'visto_gerencia_en' : 'visto_rrhh_en', null)
    .order('fecha')
    .order('creado_en')
    .order('id')
    .limit(TOPE_POR_VALIDAR)
  if (error) throw new Error(`No se pudieron leer los reportes que esperan el visto: ${error.message}`)
  const reportes = (data as unknown as FilaListada[]).map(enLista)
  return { total: count ?? reportes.length, reportes }
}

/**
 * Un reporte observado que todavía espera su corrección: lo justo para decir
 * qué se observó y llevar a corregirlo.
 */
export type ReporteObservado = {
  id: string
  fecha: string
  codigo_interno: string
  asunto: string
  observado_en: string
  observacion_area: LadoValidacion | null
  observacion: string | null
}

/**
 * Los reportes que subió esta cuenta, observados por Gerencia o por RR. HH. y
 * todavía sin corregir, de cualquier mes: al corregirlo, el observado queda
 * anulado, así que «observado y vigente» es lo que falta corregir. El más
 * antiguo primero.
 */
export async function reportesObservadosPorCorregir(usuario: string): Promise<ReporteObservado[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('reportes_diarios')
    .select('id, fecha, codigo_interno, asunto, observado_en, observacion_area, observacion')
    .eq('registrado_por', usuario)
    .not('observado_en', 'is', null)
    .is('anulado_en', null)
    .order('observado_en', { ascending: true })
    .limit(100)
  if (error) throw new Error(`No se pudieron leer los reportes observados: ${error.message}`)
  return (data ?? []).flatMap((r) =>
    r.observado_en
      ? [{ ...r, observado_en: r.observado_en, observacion_area: (r.observacion_area as LadoValidacion | null) ?? null }]
      : [],
  )
}

/**
 * Un reporte con todo lo suyo, o `null` si no existe o quien mira no lo puede
 * ver. `veCosteo`: quien mira es RR. HH. y lee el tareo; para los demás el
 * tareo llega vacío y el estado del costeo no se muestra.
 */
export async function reporteDiario(id: string, veCosteo: boolean): Promise<ReporteDetalle | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('reportes_diarios')
    .select(
      `${COLUMNAS_REPORTE},` +
        ' personal:reporte_diario_personal!reporte_diario_personal_reporte_id_fkey(id, trabajo_id, trabajador_id, nombre, cargo, horas,' +
        ' tareo:tareos!tareos_reporte_linea_id_fkey(id, anulado_en)),' +
        ' por_confirmar:reporte_diario_por_confirmar!reporte_diario_por_confirmar_reporte_id_fkey(id, trabajo_id, persona_id, nombre, horas, linea_id, sin_pasar),' +
        ' fotos:reporte_diario_fotos!reporte_diario_fotos_reporte_id_fkey(id, orden, ruta)',
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el reporte diario: ${error.message}`)
  if (!data) return null

  type Linea = Omit<PersonaReporte, 'costeo' | 'horas'> & { horas: number | string; tareo: Uno<{ id: string; anulado_en: string | null }> }
  const fila = data as unknown as FilaReporte & {
    personal: Linea[] | null
    por_confirmar: (Omit<PersonaPorConfirmarDelReporte, 'horas'> & { horas: number | string; linea_id: string | null })[] | null
    fotos: { id: string; orden: number; ruta: string }[] | null
  }
  const fotos = [...(fila.fotos ?? [])].sort((a, b) => a.orden - b.orden)
  const [enlaces, corregido, hermanos] = await Promise.all([
    enlacesDeFotos(fotos.map((f) => f.ruta)),
    fila.observado_en
      ? supabase.from('reportes_diarios').select('id').eq('reemplaza_a', id).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    // Una corrección entra sola: no tiene hermanos. El instante se compara
    // aquí, al milisegundo: igualarlo en la consulta depende de cuántos
    // decimales devuelve la API. La consulta solo trae el segundo de alrededor:
    // con todo el día, el tope de 50 dejaba fuera al hermano cuyo código iba
    // después de los otros reportes de esa persona ese día, y el detalle no lo
    // enlazaba (banco, cuadragésima sexta pasada).
    fila.reemplaza_a
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from('reportes_diarios')
          .select('id, codigo_interno, anulado_en, creado_en')
          .eq('registrado_por', fila.registrado_por)
          .eq('fecha', fila.fecha)
          .gte('creado_en', new Date(Date.parse(fila.creado_en) - 1000).toISOString())
          .lte('creado_en', new Date(Date.parse(fila.creado_en) + 1000).toISOString())
          .neq('id', id)
          .order('codigo_interno')
          .limit(50),
  ])
  if (hermanos.error) throw new Error(`No se pudieron leer los otros códigos del reporte: ${hermanos.error.message}`)

  return {
    ...cabecera(fila),
    personal: (fila.personal ?? []).map(({ tareo, ...l }) => {
      const t = unico(tareo)
      return {
        ...l,
        horas: Number(l.horas),
        costeo: !veCosteo ? null : !t ? 'ESPERA_COSTO' : t.anulado_en ? 'ANULADO' : 'EN_COSTEO',
      }
    }),
    fotos: fotos.map((f) => ({ ...f, enlace: enlaces[f.ruta] ?? null })),
    por_confirmar: (fila.por_confirmar ?? [])
      .filter((l) => l.linea_id === null)
      .map((l) => ({ id: l.id, trabajo_id: l.trabajo_id, persona_id: l.persona_id, nombre: l.nombre, horas: Number(l.horas), sin_pasar: l.sin_pasar }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    corregido_por: corregido.data?.id ?? null,
    del_mismo_envio: (hermanos.data ?? [])
      .filter((h) => Date.parse(h.creado_en) === Date.parse(fila.creado_en))
      .map(({ id: hermano, codigo_interno, anulado_en }) => ({ id: hermano, codigo_interno, anulado_en })),
  }
}

/** Enlaces temporales para ver las fotos: el bucket es privado y la política decide quién. */
async function enlacesDeFotos(rutas: string[]) {
  if (rutas.length === 0) return {} as Record<string, string>
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(BUCKET_FOTOS_REPORTE).createSignedUrls(rutas, 3600)
  // Sin enlaces la pantalla igual sirve: el reporte se lee sin las fotos.
  if (error || !data) return {} as Record<string, string>
  const enlaces: Record<string, string> = {}
  for (const item of data) if (item.path && item.signedUrl) enlaces[item.path] = item.signedUrl
  return enlaces
}

/** Una persona que el supervisor puede poner en su reporte: sin DNI, cuenta ni costo. */
export type PersonaDisponible = { id: string; nombres: string; apellidos: string; cargo: string | null; area_id: string | null; area: string | null }

/**
 * Si el área del supervisor reporta por las actividades de su cronograma
 * (Acabados) en lugar de por planos (migración 20261204700000). Sin área, por planos.
 */
export async function reportaPorCronograma(areaId: string | null): Promise<boolean> {
  if (!areaId) return false
  const supabase = await createClient()
  const { data, error } = await supabase.from('areas').select('reporta_por').eq('id', areaId).maybeSingle()
  if (error) throw new Error(`No se pudo leer cómo reporta tu área: ${error.message}`)
  return data?.reporta_por === 'CRONOGRAMA'
}

/** El personal activo que registró RR. HH., para elegir en el reporte. */
export async function personalParaReporte(): Promise<PersonaDisponible[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('reporte_diario_personal_disponible')
  if (error) throw new Error(`No se pudo leer el personal: ${error.message}`)
  // Los tipos generados ven nullable toda columna de una función; id, nombres y apellidos nunca lo son.
  return (data ?? []).flatMap((p) =>
    p.id && p.nombres && p.apellidos ? [{ ...p, id: p.id, nombres: p.nombres, apellidos: p.apellidos }] : [],
  )
}

/** Las horas de los reportes que esperan el costo mensual de cada persona. Solo RR. HH. */
export type HorasEsperandoCosto = { trabajador_id: string; nombre: string; horas: number; lineas: number; desde: string }

export async function horasEsperandoCosto(): Promise<HorasEsperandoCosto[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rrhh_horas_esperando_costo')
  if (error) throw new Error(`No se pudieron leer las horas que esperan costo: ${error.message}`)
  return (data ?? []).flatMap((f) =>
    f.trabajador_id
      ? [{ trabajador_id: f.trabajador_id, nombre: f.nombre ?? 'Persona', horas: Number(f.horas), lineas: Number(f.lineas), desde: f.desde ?? '' }]
      : [],
  )
}

/**
 * Sobre qué puede reportar el supervisor en un código: un plano, o una
 * actividad del cronograma si su área trabaja por cronograma (Acabados), un
 * subcontrato de su área, o una tarea que ya abrió.
 */
export type OpcionDeTrabajo = {
  tipo: 'PLANO' | 'CRONOGRAMA' | 'SUBCONTRATO' | 'ACTIVIDAD'
  id: string
  etiqueta: string
  area: string | null
  /** El último avance reportado; `null` si todavía nadie lo reportó. */
  avance: number | null
  ultima_fecha: string | null
  /** El porcentaje de la unidad, en los planos. */
  peso: number | null
  /** El menor avance de un día posterior al del reporte, que este día no puede alcanzar. */
  tope: number | null
  tope_fecha: string | null
}

/**
 * Lo que el supervisor puede elegir en un código, con lo que llevaba cada cosa
 * el día del reporte (`fecha`; hoy si no se da). `corrige`: su reporte
 * observado, que no se cuenta.
 */
export async function opcionesDeTrabajo(codigo: string, corrige: string | null, fecha: string | null): Promise<OpcionDeTrabajo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('reporte_diario_opciones', {
    p_codigo: codigo,
    p_corrige: corrige ?? undefined,
    p_fecha: fecha ?? undefined,
  })
  // El código viaja con el error para que la acción lo traduzca (`mensajeDeError`).
  if (error) throw Object.assign(new Error(error.message), { code: error.code })
  return (data ?? []).flatMap((o) =>
    o.id && (o.tipo === 'PLANO' || o.tipo === 'CRONOGRAMA' || o.tipo === 'SUBCONTRATO' || o.tipo === 'ACTIVIDAD')
      ? [
          {
            tipo: o.tipo,
            id: o.id,
            etiqueta: o.etiqueta ?? '',
            area: o.area,
            avance: o.avance === null ? null : Number(o.avance),
            ultima_fecha: o.ultima_fecha,
            peso: o.peso === null ? null : Number(o.peso),
            tope: o.tope === null ? null : Number(o.tope),
            tope_fecha: o.tope_fecha,
          },
        ]
      : [],
  )
}

/** Si ese día hay taller: día laborable de la empresa y no feriado (`es_laborable`). */
export async function esDiaDeTaller(fecha: string): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('es_laborable', { p_fecha: fecha })
  if (error) throw new Error(`No se pudo saber si hoy hay taller: ${error.message}`)
  return data === true
}

/**
 * Las fotos de un reporte leídas para el PDF: solo JPG y PNG, que son las que
 * el PDF sabe poner. El bucket es privado y la política decide quién: la que no
 * se pudo leer o es de otro formato se cuenta aparte y el PDF lo dice.
 */
export async function fotosParaElPdf(rutas: string[]): Promise<{ fotos: Buffer[]; fuera: number }> {
  const supabase = await createClient()
  const leidas = await Promise.all(
    rutas.map(async (ruta) => {
      const { data, error } = await supabase.storage.from(BUCKET_FOTOS_REPORTE).download(ruta)
      if (error || !data) return null
      const bytes = Buffer.from(await data.arrayBuffer())
      const jpg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      const png = bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      return jpg || png ? bytes : null
    }),
  )
  const fotos = leidas.flatMap((f) => (f ? [f] : []))
  return { fotos, fuera: rutas.length - fotos.length }
}
