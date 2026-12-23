import 'server-only'

import { cache } from 'react'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { pesoDeSemaforo, pesoEnElTablero, semaforoValido, type AreaDeLaUnidad, type OtsPorCodigo, type Semaforo } from '@/lib/dominio/tiempos-entrega'
import { createClient } from '@/lib/supabase/server'

/**
 * Los tiempos de entrega por código interno (migración 20261125100000). Todo
 * se lee por funciones que exigen `rrhh.tiempos_entrega`: Recursos Humanos no
 * lee las tablas de Diseño. El semáforo y los días hábiles ya vienen
 * calculados de la base.
 */

const n = (v: number | string | null | undefined) => Number(v ?? 0)

/** Un código sin entregar, como sale en el tablero. */
export type CodigoConTiempos = {
  codigo: string
  ot_numero: string | null
  ot_estado: string | null
  /** Cuántas OT abiertas tiene el código; la que se nombra es la que se entrega antes. */
  ots_abiertas: number
  cliente: string | null
  unidad: string | null
  fecha_entrega: string | null
  /** Días de taller hasta la entrega al cliente; negativo si ya pasó. */
  dias_habiles_entrega: number | null
  /** El color de la fecha de entrega sola, sin mirar las etapas. */
  semaforo_entrega: Semaforo
  etapas: number
  etapas_terminadas: number
  /** Etapas de arriba vencidas: cuenta una vez la etapa con su subetapa vencida. */
  etapas_vencidas: number
  etapas_por_vencer: number
  etapas_sin_fecha: number
  etapa_en_curso: string | null
  area_en_curso: string | null
  /** La fecha comprometida más próxima entre sus etapas sin terminar. */
  proxima_fecha: string | null
  semaforo: Semaforo
  /** El término del código: la fecha más tardía de sus etapas de arriba (la comprometida, o la de término si ya terminó). */
  termino: string | null
  /** Días hábiles que el término pasa la entrega al cliente; vacío si no la pasa. */
  dias_pasa_entrega: number | null
}

/** El renglón de un solo código, o nada si ya no está por entregar. */
export async function codigoConTiempos(codigo: string): Promise<CodigoConTiempos | null> {
  return (await leerCodigos(normalizarCodigo(codigo)))[0] ?? null
}

/** El tablero: lo vencido primero, lo que espera sus etapas detrás de lo por vencer y, dentro de cada grupo, lo que vence antes. */
export async function codigosConTiempos(): Promise<CodigoConTiempos[]> {
  const filas = [...(await leerCodigos(null))]
  // La fecha que manda en la fila: la más próxima entre sus etapas y su entrega.
  const antes = (c: CodigoConTiempos) => [c.proxima_fecha, c.fecha_entrega].filter(Boolean).sort()[0] ?? '9999-12-31'
  return filas.sort(
    (a, b) => pesoEnElTablero(a) - pesoEnElTablero(b) || antes(a).localeCompare(antes(b)) || a.codigo.localeCompare(b.codigo),
  )
}

// Una vez por carga: el tablero y los globos de RR. HH. salen de la misma lista.
const leerCodigos = cache(async (codigo: string | null): Promise<CodigoConTiempos[]> => {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('tiempos_de_entrega_codigos_con_termino', codigo ? { p_codigo: codigo } : {}),
    ['codigo'],
  )
  if (error) throw new Error(`No se pudieron leer los tiempos de entrega: ${error.message}`)
  return (data ?? []).flatMap((c): CodigoConTiempos[] =>
    c.codigo
      ? [
          {
            codigo: c.codigo,
            ot_numero: c.ot_numero,
            ot_estado: c.ot_estado,
            ots_abiertas: n(c.ots_abiertas),
            cliente: c.cliente,
            unidad: c.unidad,
            fecha_entrega: c.fecha_entrega,
            dias_habiles_entrega: c.dias_habiles_entrega,
            semaforo_entrega: semaforoValido(c.semaforo_entrega),
            etapas: n(c.etapas),
            etapas_terminadas: n(c.etapas_terminadas),
            etapas_vencidas: n(c.etapas_vencidas),
            etapas_por_vencer: n(c.etapas_por_vencer),
            etapas_sin_fecha: n(c.etapas_sin_fecha),
            etapa_en_curso: c.etapa_en_curso,
            area_en_curso: c.area_en_curso,
            proxima_fecha: c.proxima_fecha,
            semaforo: semaforoValido(c.semaforo),
            termino: c.termino ?? null,
            dias_pasa_entrega: c.dias_pasa_entrega ?? null,
          },
        ]
      : [],
  )
})

/** Una etapa del código con su semáforo. */
export type EtapaConTiempos = {
  id: string
  codigo: string
  orden: number
  nombre: string
  padre_id: string | null
  area_id: string | null
  area: string | null
  inicio_plan: string | null
  fin_plan: string | null
  inicio_real: string | null
  fin_real: string | null
  nota: string | null
  ultimo_reporte: string | null
  avance_reportado: number | null
  semaforo: Semaforo
  /** Días de taller hasta la fecha comprometida; negativo si venció; vacío si terminó o no tiene fecha. */
  dias_habiles: number | null
}

/** Las etapas de un código, o las de todos con `null`. */
export async function etapasConTiempos(codigo: string | null): Promise<EtapaConTiempos[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('tiempos_de_entrega_etapas', codigo ? { p_codigo: normalizarCodigo(codigo) } : {}),
    ['codigo', 'orden', 'id'],
  )
  if (error) throw new Error(`No se pudieron leer las etapas: ${error.message}`)
  return (data ?? []).flatMap((e): EtapaConTiempos[] =>
    e.id && e.codigo
      ? [
          {
            id: e.id,
            codigo: e.codigo,
            orden: n(e.orden),
            nombre: e.nombre ?? '',
            padre_id: e.padre_id,
            area_id: e.area_id,
            area: e.area,
            inicio_plan: e.inicio_plan,
            fin_plan: e.fin_plan,
            inicio_real: e.inicio_real,
            fin_real: e.fin_real,
            nota: e.nota,
            ultimo_reporte: e.ultimo_reporte,
            avance_reportado: e.avance_reportado === null ? null : Number(e.avance_reportado),
            semaforo: semaforoValido(e.semaforo),
            dias_habiles: e.dias_habiles,
          },
        ]
      : [],
  )
}

/** Una actividad que un área reportó para el código, con su último avance. */
export type ActividadConAvance = {
  clave: string
  area: string | null
  descripcion: string
  avance: number
  ultima_fecha: string | null
  reportes: number
}

export async function actividadesConAvance(codigo: string): Promise<ActividadConAvance[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('tiempos_de_entrega_actividades', { p_codigo: normalizarCodigo(codigo) }),
    ['clave'],
  )
  if (error) throw new Error(`No se pudieron leer las actividades: ${error.message}`)
  return (data ?? [])
    .flatMap((a): ActividadConAvance[] =>
      a.clave
        ? [{ clave: a.clave, area: a.area, descripcion: a.descripcion ?? '', avance: n(a.avance), ultima_fecha: a.ultima_fecha, reportes: n(a.reportes) }]
        : [],
    )
    // Primero lo que falta; dentro, por área y por nombre.
    .sort(
      (a, b) =>
        Number(a.avance >= 100) - Number(b.avance >= 100) ||
        (a.area ?? '').localeCompare(b.area ?? '') ||
        a.descripcion.localeCompare(b.descripcion) ||
        a.clave.localeCompare(b.clave),
    )
}

/** Quién lleva una etapa (migración 20261125310000). */
export type ResponsableDeEtapa = { etapa_id: string; trabajador_id: string; nombre: string; area: string | null }

/**
 * Quién lleva cada etapa vigente, de un código o de todos, por etapa. La leen
 * RR. HH., Gerencia, Diseño y los supervisores: quien ya ve las etapas.
 */
export async function responsablesDeEtapas(codigo: string | null): Promise<Map<string, ResponsableDeEtapa>> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('responsables_de_etapas', codigo ? { p_codigo: normalizarCodigo(codigo) } : {}),
    ['codigo', 'etapa_id'],
  )
  if (error) throw new Error(`No se pudo leer quién lleva cada etapa: ${error.message}`)
  return new Map(
    (data ?? []).flatMap((r): [string, ResponsableDeEtapa][] =>
      r.etapa_id && r.trabajador_id ? [[r.etapa_id, { etapa_id: r.etapa_id, trabajador_id: r.trabajador_id, nombre: r.nombre ?? '', area: r.area }]] : [],
    ),
  )
}

/** Una etapa sin terminar que lleva una persona, con su semáforo. */
export type EtapaDePersona = {
  etapa_id: string
  codigo: string
  etapa: string
  area_etapa: string | null
  fin_plan: string | null
  inicio_real: string | null
  semaforo: Semaforo
  dias_habiles: number | null
}

/** Lo que lleva cada persona, lo vencido primero. */
export type PersonaConEtapas = {
  trabajador_id: string
  nombre: string
  area: string | null
  etapas: EtapaDePersona[]
  semaforo: Semaforo
}

export async function etapasPorPersona(): Promise<PersonaConEtapas[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(() => supabase.rpc('tiempos_de_entrega_por_persona'), ['trabajador_id', 'etapa_id'])
  if (error) throw new Error(`No se pudo leer lo que lleva cada persona: ${error.message}`)
  const porPersona = new Map<string, PersonaConEtapas>()
  for (const f of data ?? []) {
    if (!f.trabajador_id || !f.etapa_id || !f.codigo) continue
    const persona =
      porPersona.get(f.trabajador_id) ??
      porPersona.set(f.trabajador_id, { trabajador_id: f.trabajador_id, nombre: f.nombre ?? '', area: f.area, etapas: [], semaforo: 'SIN_FECHA' }).get(f.trabajador_id)!
    persona.etapas.push({
      etapa_id: f.etapa_id,
      codigo: f.codigo,
      etapa: f.etapa ?? '',
      area_etapa: f.area_etapa,
      fin_plan: f.fin_plan,
      inicio_real: f.inicio_real,
      semaforo: semaforoValido(f.semaforo),
      dias_habiles: f.dias_habiles,
    })
  }
  const personas = [...porPersona.values()]
  for (const p of personas) {
    p.etapas.sort((a, b) => pesoDeSemaforo(a.semaforo) - pesoDeSemaforo(b.semaforo) || (a.fin_plan ?? '9999').localeCompare(b.fin_plan ?? '9999'))
    p.semaforo = p.etapas[0]?.semaforo ?? 'SIN_FECHA'
  }
  return personas.sort((a, b) => pesoDeSemaforo(a.semaforo) - pesoDeSemaforo(b.semaforo) || a.nombre.localeCompare(b.nombre))
}

/** El personal activo, para elegir quién lleva una etapa. Sin DNI ni pagos. */
export async function personasParaAsignar(): Promise<{ id: string; nombre: string; detalle: string | null }[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('trabajadores')
    .select('id, nombres, apellidos, cargo, area:areas(nombre)')
    .eq('activo', true)
    .order('apellidos')
    .order('nombres')
  if (error) throw new Error(`No se pudo leer el personal: ${error.message}`)
  return (data ?? []).map((t) => {
    const area = Array.isArray(t.area) ? t.area[0] : t.area
    return { id: t.id, nombre: `${t.apellidos}, ${t.nombres}`, detalle: [area?.nombre, t.cargo].filter(Boolean).join(' · ') || null }
  })
}

/** Una etapa sin terminar del área de quien mira, con el semáforo del tablero de RR. HH. */
export type EtapaAbiertaDelArea = {
  id: string
  codigo: string
  nombre: string
  padre_id: string | null
  inicio_plan: string | null
  fin_plan: string | null
  inicio_real: string | null
  /** El último reporte diario de su área en ese código, de cualquier supervisor. */
  ultimo_reporte: string | null
  semaforo: Semaforo
  /** Días hábiles hasta la fecha comprometida; negativo si ya venció. */
  dias_habiles: number | null
}

/**
 * Las etapas sin terminar del área de quien mira, de los códigos que siguen en
 * el tablero de tiempos de entrega, con su semáforo y sus días hábiles tal como
 * los da la base (`etapas_abiertas_de_mi_area`, migración 20261126333000): el
 * atraso se lee de ahí, no se calcula otra vez (Plan 1, entrega 1.3).
 */
export async function etapasAbiertasDeMiArea(): Promise<EtapaAbiertaDelArea[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(() => supabase.rpc('etapas_abiertas_de_mi_area'), ['codigo', 'id'])
  if (error) throw new Error(`No se pudieron leer las etapas de tu área: ${error.message}`)
  return (data ?? []).flatMap((e) =>
    e.id && e.codigo
      ? [
          {
            id: e.id,
            codigo: e.codigo,
            nombre: e.nombre ?? '',
            padre_id: e.padre_id,
            inicio_plan: e.inicio_plan,
            fin_plan: e.fin_plan,
            inicio_real: e.inicio_real,
            ultimo_reporte: e.ultimo_reporte,
            semaforo: semaforoValido(e.semaforo),
            dias_habiles: e.dias_habiles === null ? null : Number(e.dias_habiles),
          },
        ]
      : [],
  )
}

/**
 * Los códigos con una etapa abierta del área de quien mira cuya única OT
 * abierta está pausada, según el tablero de entregas
 * (`codigos_pausados_de_mi_area`, migración 20261126336000). «Sin reporte de
 * hoy» no se los pide (DKS, 2026-11-26); su tarjeta sigue con el plazo del
 * tablero.
 */
export async function codigosPausadosDeMiArea(): Promise<Set<string>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigos_pausados_de_mi_area')
  if (error) throw new Error(`No se pudieron leer los códigos pausados de tu área: ${error.message}`)
  return new Set((data ?? []).flatMap((c) => (c.codigo ? [c.codigo] : [])))
}

/**
 * La última revisión diaria de avisos (migración 20261126315000): el día que
 * corrió y a qué hora terminó. Vacía si todavía no corrió nunca. Así el
 * tablero no promete avisos que no salen.
 */
export async function ultimaRevisionDeAvisos(): Promise<{ fecha: string; hora: string } | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tiempos_entrega_avisos')
    .select('fecha, actualizado_en')
    .eq('tipo', 'REVISION')
    .order('fecha', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer la última revisión de avisos: ${error.message}`)
  return data ? { fecha: data.fecha, hora: data.actualizado_en } : null
}

/**
 * La primera fecha comprometida de cada etapa del código (migración
 * 20261201300000), para decir de cuál a cuál se movió. La leen RR. HH. y
 * Gerencia, como los tiempos de entrega.
 */
export async function primerasFechasDeEtapas(codigo: string): Promise<Map<string, string>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tiempos_de_entrega_primera_fecha', { p_codigo: normalizarCodigo(codigo) })
  if (error) throw new Error(`No se pudo leer la primera fecha de cada etapa: ${error.message}`)
  return new Map((data ?? []).flatMap((f): [string, string][] => (f.etapa_id && f.fin_plan_inicial ? [[f.etapa_id, f.fin_plan_inicial]] : [])))
}

/** Lo de las reglas 9 y 10 de «Entre áreas» de una etapa de arriba (entrega 5B). */
export type EtapaEntreAreas = {
  /** La armó el supervisor de su área y Recursos Humanos todavía no la confirma. */
  por_confirmar: boolean
  /** El puesto de quien la armó, si la armó el área (por confirmar o ya confirmada). */
  armada_por_puesto: string | null
  confirmada_en: string | null
  /** Tiene actividades fuera de su plazo y Recursos Humanos no decidió si lo amplía. */
  plazo_pendiente: boolean
  /** La última vez que Recursos Humanos decidió no ampliarlo, con su motivo. */
  plazo_no_ampliado_en: string | null
  plazo_no_ampliado_motivo: string | null
}

/**
 * Por etapa de arriba, lo de las reglas 9 y 10 (`etapas_entre_areas`, migración
 * 20261228100000): la leen quien ve las etapas por Diseño o Supervisión y
 * Tiempos de entrega. Solo trae las etapas que tienen algo; las demás no están
 * en el mapa.
 */
export async function etapasEntreAreas(codigo: string | null): Promise<Map<string, EtapaEntreAreas>> {
  const supabase = await createClient()
  // Sin código (la lista de /planos) crece con cada etapa confirmada: por tandas,
  // o pasadas las mil filas de la API se cortaría sin avisar.
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('etapas_entre_areas', codigo ? { p_codigo: normalizarCodigo(codigo) } : {}),
    ['etapa_id'],
  )
  if (error) throw new Error(`No se pudo leer qué espera cada etapa entre áreas: ${error.message}`)
  return new Map(
    (data ?? []).flatMap((e): [string, EtapaEntreAreas][] =>
      e.etapa_id
        ? [
            [
              e.etapa_id,
              {
                por_confirmar: Boolean(e.por_confirmar),
                armada_por_puesto: e.armada_por_puesto,
                confirmada_en: e.confirmada_en,
                plazo_pendiente: Boolean(e.plazo_pendiente),
                plazo_no_ampliado_en: e.plazo_no_ampliado_en,
                plazo_no_ampliado_motivo: e.plazo_no_ampliado_motivo,
              },
            ],
          ]
        : [],
    ),
  )
}

/**
 * Las áreas a las que Recursos Humanos les puede dar una etapa: las que tienen
 * quien marque su avance (un supervisor activo, o Diseño la suya). La base lo
 * decide (`areas_para_repartir_etapas`) y lo vuelve a mirar al guardar.
 */
export async function areasParaRepartir(): Promise<{ id: string; codigo: string; nombre: string }[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('areas_para_repartir_etapas')
  if (error) throw new Error(`No se pudieron leer las áreas: ${error.message}`)
  return (data ?? []).flatMap((a) => (a.id ? [{ id: a.id, codigo: a.codigo ?? '', nombre: a.nombre ?? '' }] : []))
}

/**
 * Maestranza, Producción y Acabados en un código: si cada una ya tiene su etapa
 * o si Recursos Humanos marcó que la unidad no la lleva (`areas_de_la_unidad`,
 * migración 20270101100000). Son las que la OT espera para terminar.
 */
export async function areasDeLaUnidad(codigo: string): Promise<AreaDeLaUnidad[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('areas_de_la_unidad', { p_codigo: normalizarCodigo(codigo) })
  // Mientras producción no tenga la migración, la OT no espera áreas y no hay nada que decir.
  if (error?.code === 'PGRST202' || error?.code === '42883') return []
  if (error) throw new Error(`No se pudo leer qué áreas lleva la unidad: ${error.message}`)
  return (data ?? []).flatMap((a) =>
    a.area_id
      ? [
          {
            area_id: a.area_id,
            area: a.area ?? '',
            con_etapa: Boolean(a.con_etapa),
            peso_de_sus_planos: Number(a.peso_de_sus_planos ?? 0),
            marca: a.marca_id && a.marcada_en ? { id: a.marca_id, motivo: a.motivo ?? '', en: a.marcada_en, puesto: a.marcada_por_puesto } : null,
          },
        ]
      : [],
  )
}

/**
 * Las OT sin entregar que Administración dio por terminadas porque su código no
 * tenía etapas (`ot_terminadas_sin_etapas_del_codigo`, migración
 * 20270101100000), por código; `null`, las de todos. Con la primera etapa que
 * reciba el código vuelven a abrirse, y quien se la da lo lee antes.
 */
export async function otTerminadasSinEtapas(codigo: string | null): Promise<OtsPorCodigo> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ot_terminadas_sin_etapas_del_codigo', { p_codigo: codigo === null ? null : normalizarCodigo(codigo) })
  // Mientras producción no tenga la migración, no hay término que se pueda deshacer.
  if (error?.code === 'PGRST202' || error?.code === '42883') return {}
  if (error) throw new Error(`No se pudo leer si Administración ya dio por terminada la OT: ${error.message}`)
  const porCodigo: Record<string, string[]> = {}
  for (const o of data ?? []) if (o.codigo_interno && o.ot_numero) (porCodigo[o.codigo_interno] ??= []).push(o.ot_numero)
  return porCodigo
}

/**
 * Las que se van a reabrir, leídas justo antes de dar la primera etapa: la
 * pantalla pudo quedar abierta desde antes del término. Si no se pudo leer, la
 * etapa se guarda igual y no se afirma nada.
 */
export async function lasQueReabreLaEtapa(codigo: string): Promise<string[]> {
  return otTerminadasSinEtapas(codigo).then(
    (porCodigo) => Object.values(porCodigo).flat(),
    (e: unknown) => {
      console.error('Etapas: qué OT reabre la primera del código', e)
      return []
    },
  )
}

/** De esas OT, las que ya no están terminadas. */
export async function lasQueVolvieronAAbrirse(numeros: readonly string[]): Promise<string[]> {
  if (numeros.length === 0) return []
  const supabase = await createClient()
  const { data, error } = await supabase.from('ordenes_trabajo').select('numero, estado').in('numero', [...numeros])
  if (error) {
    console.error('Etapas: qué OT volvieron a abrirse', error)
    return []
  }
  return numeros.filter((n) => data.some((o) => o.numero === n && o.estado !== 'TERMINADA'))
}

export type CambioDeFechaDeEtapa = {
  inicio_antes: string | null
  inicio_despues: string | null
  fin_antes: string | null
  fin_despues: string | null
  motivo: string
  puesto: string | null
  cambiado_en: string
}

/**
 * Cada vez que Recursos Humanos movió una fecha ya puesta, con su motivo y su
 * puesto (migración 20261201300000), por etapa y del más nuevo al más viejo.
 * Lo leen RR. HH. y Gerencia, como los tiempos de entrega.
 */
export async function cambiosDeFechaDeEtapas(codigo: string): Promise<Map<string, CambioDeFechaDeEtapa[]>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tiempos_de_entrega_cambios_de_fecha', { p_codigo: normalizarCodigo(codigo) })
  if (error) throw new Error(`No se pudo leer el historial de fechas de las etapas: ${error.message}`)
  const porEtapa = new Map<string, CambioDeFechaDeEtapa[]>()
  for (const c of data ?? []) {
    if (!c.etapa_id || !c.cambiado_en) continue
    const lista = porEtapa.get(c.etapa_id) ?? []
    lista.push({
      inicio_antes: c.inicio_antes,
      inicio_despues: c.inicio_despues,
      fin_antes: c.fin_antes,
      fin_despues: c.fin_despues,
      motivo: c.motivo ?? '',
      puesto: c.puesto,
      cambiado_en: c.cambiado_en,
    })
    porEtapa.set(c.etapa_id, lista)
  }
  for (const lista of porEtapa.values()) lista.sort((a, b) => b.cambiado_en.localeCompare(a.cambiado_en))
  return porEtapa
}

/** El término del código de una OT, contra la fecha de entrega de esa OT. */
export type TerminoDelCodigo = {
  codigo: string
  /** La fecha más tardía de las etapas del código: la comprometida, o la de término si ya terminó. */
  termino: string
  /** Días hábiles que el término pasa la entrega de la OT; vacío si no la pasa. */
  dias_pasa_entrega: number | null
  /** Etapas sin fecha comprometida: el código puede terminar después. */
  etapas_sin_fecha: number
  /** Todas sus etapas terminaron: el término ya pasó. */
  terminado: boolean
}

/**
 * Para la cabecera de la OT (migración 20261204900000): lo lee quien puede ver
 * la orden. `null` si la OT no tiene código o su código no tiene etapas con
 * fecha; `'no-se-pudo-leer'` si la lectura falla, para que la cabecera lo diga
 * en vez de callarlo (no tapa la orden).
 */
export async function terminoDelCodigoDeLaOt(ordenId: string): Promise<TerminoDelCodigo | 'no-se-pudo-leer' | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('termino_del_codigo_de_la_ot', { p_ot: ordenId })
  if (error) {
    console.error('No se pudo leer el término del código de la OT', error.message)
    return 'no-se-pudo-leer'
  }
  const fila = data?.[0]
  return fila?.codigo && fila.termino
    ? {
        codigo: fila.codigo,
        termino: fila.termino,
        dias_pasa_entrega: fila.dias_pasa_entrega ?? null,
        etapas_sin_fecha: fila.etapas_sin_fecha ?? 0,
        terminado: fila.terminado ?? false,
      }
    : null
}
