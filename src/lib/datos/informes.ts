import 'server-only'

import { renglonesDeLasAreas, puestosDe } from '@/lib/datos/objetivos'
import type { Cumplimiento, EstadoInforme } from '@/lib/dominio/informes'
import { areaTieneObjetivos, momentoDelRenglon, type SentidoMeta, type TipoObjetivo, type UnidadMeta } from '@/lib/dominio/objetivos'
import { createClient } from '@/lib/supabase/server'

/** El informe sin sus renglones: lo que va en una lista. */
export type InformeResumen = {
  id: string
  area_id: string
  mes: string
  version: number
  codigo: string
  estado: EstadoInforme
  vence_el: string
  logro_pct: number | null
  dias_de_atraso: number | null
  enviado_en: string | null
}

/** Un renglón del informe: lo que rige (o regía al enviarse) y lo que el jefe anotó. */
export type RenglonDelInforme = {
  objetivo_id: string
  tipo: TipoObjetivo
  descripcion: string
  indicador: string | null
  meta: number | null
  unidad: UnidadMeta | null
  sentido: SentidoMeta | null
  peso: number | null
  orden: number
  resultado: number | null
  cumplimiento: Cumplimiento | null
  comentario: string | null
  /** El que calculó la base al enviarse; en borrador, `null`. */
  logro_pct: number | null
}

export type EvidenciaDelInforme = {
  id: string
  descripcion: string
  archivo_nombre: string | null
  archivo_mime: string
  archivo_tamano: number
  creado_en: string
  retirado_en: string | null
}

export type InformeCompleto = InformeResumen & {
  area: { id: string; codigo: string; nombre: string; jefe_id: string | null }
  dificultades: string | null
  plan_siguiente: string | null
  enviado_por: string | null
  /** El puesto de quien lo envió. */
  enviado_por_puesto: string | null
  renglones: RenglonDelInforme[]
  evidencia: EvidenciaDelInforme[]
}

const COLUMNAS_RESUMEN = 'id, area_id, mes, version, codigo, estado, vence_el, logro_pct, dias_de_atraso, enviado_en'

const numero = (v: unknown) => (v === null || v === undefined ? null : Number(v))

function resumen(f: Record<string, unknown>): InformeResumen {
  return {
    id: f.id as string,
    area_id: f.area_id as string,
    mes: f.mes as string,
    version: Number(f.version),
    codigo: f.codigo as string,
    estado: f.estado as EstadoInforme,
    vence_el: f.vence_el as string,
    logro_pct: numero(f.logro_pct),
    dias_de_atraso: numero(f.dias_de_atraso),
    enviado_en: (f.enviado_en as string | null) ?? null,
  }
}

/**
 * Las áreas de las que esta cuenta es responsable y que presentan informe, con
 * sus informes, el más reciente primero. Un jefe de dos áreas ve las dos.
 * `areas` la lee toda cuenta activa; los informes, la política (el jefe del área).
 */
export async function misAreasConInformes(usuarioId: string) {
  const supabase = await createClient()
  const { data: areas, error } = await supabase
    .from('areas')
    .select('id, codigo, nombre')
    .eq('jefe_id', usuarioId)
    .eq('activo', true)
    .order('orden_secuencia')
  if (error) throw new Error(`No se pudieron leer tus áreas: ${error.message}`)
  const suyas = (areas ?? []).filter((a) => areaTieneObjetivos(a.codigo))
  if (suyas.length === 0) return []

  const { data: informes, error: e2 } = await supabase
    .from('informes_mensuales')
    .select(COLUMNAS_RESUMEN)
    .in(
      'area_id',
      suyas.map((a) => a.id),
    )
    .order('mes', { ascending: false })
    .order('version', { ascending: false })
  if (e2) throw new Error(`No se pudieron leer tus informes: ${e2.message}`)
  const lista = (informes ?? []).map((f) => resumen(f as Record<string, unknown>))
  return suyas.map((a) => ({ area: a, informes: lista.filter((i) => i.area_id === a.id) }))
}

/** Los informes de un mes (`AAAA-MM-01`), de todas las áreas que la sesión puede leer. */
export async function informesDelMes(mes: string): Promise<InformeResumen[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('informes_mensuales')
    .select(COLUMNAS_RESUMEN)
    .eq('mes', mes)
    .order('version', { ascending: false })
  if (error) throw new Error(`No se pudieron leer los informes del mes: ${error.message}`)
  return (data ?? []).map((f) => resumen(f as Record<string, unknown>))
}

/**
 * Un informe con todo lo suyo, o `null` si no existe o la sesión no lo puede
 * leer. En borrador, sus renglones son los que rigen en su mes, con lo que el
 * jefe lleva anotado; enviado, lo que decía cada renglón al enviarse.
 */
export async function informeCompleto(id: string): Promise<InformeCompleto | null> {
  const supabase = await createClient()
  const { data: f, error } = await supabase
    .from('informes_mensuales')
    .select(
      `${COLUMNAS_RESUMEN}, dificultades, plan_siguiente, enviado_por, area:areas!informes_mensuales_area_id_fkey(id, codigo, nombre, jefe_id)`,
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el informe: ${error.message}`)
  if (!f) return null

  const [anotados, evidencia] = await Promise.all([
    supabase
      .from('informe_mensual_renglones')
      .select('objetivo_id, resultado, cumplimiento, comentario, en_el_informe, tipo, descripcion, indicador, meta, unidad, sentido, peso, orden, logro_pct')
      .eq('informe_id', id),
    supabase
      .from('informe_mensual_archivos')
      .select('id, descripcion, archivo_nombre, archivo_mime, archivo_tamano, creado_en, retirado_en')
      .eq('informe_id', id)
      .order('creado_en'),
  ])
  if (anotados.error) throw new Error(`No se pudieron leer los renglones del informe: ${anotados.error.message}`)
  if (evidencia.error) throw new Error(`No se pudo leer la evidencia del informe: ${evidencia.error.message}`)

  const base = resumen(f as Record<string, unknown>)
  const area = f.area as unknown as InformeCompleto['area']
  const porObjetivo = new Map((anotados.data ?? []).map((r) => [r.objetivo_id as string, r]))

  // Los renglones que rigen (en borrador) y el puesto de quien lo envió solo dependen del informe: van juntos.
  const enviadoPor = (f.enviado_por as string | null) ?? null
  const [deLaArea, puestos] = await Promise.all([
    base.estado === 'BORRADOR' ? renglonesDeLasAreas(area.id) : Promise.resolve([]),
    enviadoPor ? puestosDe([enviadoPor]) : Promise.resolve(new Map<string, string>()),
  ])

  let renglones: RenglonDelInforme[]
  if (base.estado === 'BORRADOR') {
    const mes = base.mes.slice(0, 7)
    const rigen = deLaArea.filter((r) => momentoDelRenglon(r, mes) === 'rige')
    renglones = rigen.map((r) => {
      const a = porObjetivo.get(r.id)
      return {
        objetivo_id: r.id,
        tipo: r.tipo,
        descripcion: r.descripcion,
        indicador: r.indicador,
        meta: r.meta,
        unidad: r.unidad,
        sentido: r.sentido,
        peso: r.peso,
        orden: r.orden,
        resultado: numero(a?.resultado),
        cumplimiento: (a?.cumplimiento as Cumplimiento | null) ?? null,
        comentario: (a?.comentario as string | null) ?? null,
        logro_pct: null,
      }
    })
  } else {
    renglones = (anotados.data ?? [])
      .filter((r) => r.en_el_informe)
      .map((r) => ({
        objetivo_id: r.objetivo_id as string,
        tipo: r.tipo as TipoObjetivo,
        descripcion: r.descripcion as string,
        indicador: r.indicador as string | null,
        meta: numero(r.meta),
        unidad: r.unidad as UnidadMeta | null,
        sentido: r.sentido as SentidoMeta | null,
        peso: numero(r.peso),
        orden: Number(r.orden ?? 0),
        resultado: numero(r.resultado),
        cumplimiento: r.cumplimiento as Cumplimiento | null,
        comentario: r.comentario as string | null,
        logro_pct: numero(r.logro_pct),
      }))
  }
  renglones.sort((a, b) => (a.tipo === b.tipo ? a.orden - b.orden : a.tipo === 'OBJETIVO' ? -1 : 1))

  return {
    ...base,
    area,
    dificultades: (f.dificultades as string | null) ?? null,
    plan_siguiente: (f.plan_siguiente as string | null) ?? null,
    enviado_por: enviadoPor,
    enviado_por_puesto: enviadoPor ? (puestos.get(enviadoPor) ?? null) : null,
    renglones,
    evidencia: (evidencia.data ?? []).map((e) => ({ ...e, archivo_tamano: Number(e.archivo_tamano) }) as EvidenciaDelInforme),
  }
}
