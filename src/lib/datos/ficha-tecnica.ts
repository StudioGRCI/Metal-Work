import 'server-only'

import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { esParteDeFicha, type ParteDeFicha } from '@/lib/dominio/ficha-tecnica'
import { createClient } from '@/lib/supabase/server'

/** Un archivo de la ficha técnica de una unidad, para quien la consulta. */
export type ArchivoDeFicha = {
  id: string
  parte: ParteDeFicha
  nombre: string
  tamano_bytes: number | null
  subido_en: string
  /** La descarga firma el enlace al tocarla: una pantalla abierta toda la mañana no deja enlaces vencidos. */
  url: string
}

type Fila = {
  id: string | null
  unidad_id: string | null
  codigo: string | null
  parte: string | null
  nombre_archivo: string | null
  tamano_bytes: number | null
  creado_en: string | null
  de_la_orden: boolean | null
}

/** La ficha de una unidad y, si se pidió la de una orden, si es de esa o de otra OT de la unidad. */
export type FichaDeUnidad = { archivos: ArchivoDeFicha[]; deLaOrden: boolean | null }

const archivo = (f: Fila): ArchivoDeFicha | null =>
  f.id && f.nombre_archivo && f.creado_en && esParteDeFicha(f.parte)
    ? { id: f.id, parte: f.parte, nombre: f.nombre_archivo, tamano_bytes: f.tamano_bytes, subido_en: f.creado_en, url: `/ficha-tecnica/${f.id}` }
    : null

/**
 * La ficha técnica de una unidad (las medidas generales y las vistas que
 * Diseño adjunta a su OT), para quien no abre la OT: la da
 * `ficha_tecnica_de_unidades` (migración 20261203300000) a quien
 * `puede_ver_ficha_tecnica()`, sin nada más de la orden. A quien no, vacío.
 * Con `ordenId` (la OT del trámite) llega la ficha de esa OT si la tiene; si no,
 * la de otra OT de la unidad, y `deLaOrden` lo dice.
 */
export async function fichaTecnicaDeUnidad(unidadId: string, ordenId: string | null = null): Promise<FichaDeUnidad> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ficha_tecnica_de_unidades', { p_unidades: [unidadId], ...(ordenId ? { p_orden: ordenId } : {}) })
  if (error) throw new Error(`No se pudo leer la ficha técnica de la unidad: ${error.message}`)
  const filas = data ?? []
  return { archivos: filas.flatMap((f) => archivo(f) ?? []), deLaOrden: filas.length > 0 ? filas[0].de_la_orden : null }
}

/**
 * La ficha técnica de cada código interno, por código. Se pide solo de los
 * códigos que la pantalla va a pintar, no de todos.
 */
export async function fichasTecnicasDeCodigos(codigos: string[]): Promise<Map<string, ArchivoDeFicha[]>> {
  const porCodigo = new Map<string, ArchivoDeFicha[]>()
  if (codigos.length === 0) return porCodigo
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ficha_tecnica_de_unidades', { p_codigos: codigos.map(normalizarCodigo) })
  if (error) throw new Error(`No se pudo leer la ficha técnica de los códigos: ${error.message}`)
  for (const f of data ?? []) {
    const a = archivo(f)
    if (!a || !f.codigo) continue
    const llave = normalizarCodigo(f.codigo)
    porCodigo.set(llave, [...(porCodigo.get(llave) ?? []), a])
  }
  return porCodigo
}

const funcionQueNoExiste = (error: { code?: string }) => error.code === 'PGRST202' || error.code === '42883'

/**
 * Si quien mira ve la ficha técnica: lo dice la base (`puede_ver_ficha_tecnica`),
 * que sabe de qué área es el supervisor. Si la base todavía no tiene la función
 * (el código llegó antes que la migración), no: la pantalla abre igual, sin la
 * ficha. Si no se pudo preguntar por otra cosa, `null`, y la pantalla lo dice:
 * callado, la ficha desaparecía sin que nadie supiera por qué.
 */
export async function puedeVerFichaTecnica(): Promise<boolean | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('puede_ver_ficha_tecnica')
  if (error && funcionQueNoExiste(error)) return false
  if (error) {
    console.error('Ficha técnica: no se pudo saber si quien mira la ve.', error.message)
    return null
  }
  return data === true
}
