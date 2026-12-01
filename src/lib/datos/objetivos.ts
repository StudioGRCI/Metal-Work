import 'server-only'

import type { SentidoMeta, TipoObjetivo, UnidadMeta } from '@/lib/dominio/objetivos'
import { areaTieneObjetivos } from '@/lib/dominio/objetivos'
import { etiquetasDePuesto, puesto } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

/** Un renglón de `area_objetivos`: una función del MOF o un objetivo del mes. */
export type RenglonDeArea = {
  id: string
  area_id: string
  tipo: TipoObjetivo
  descripcion: string
  indicador: string | null
  meta: number | null
  unidad: UnidadMeta | null
  sentido: SentidoMeta | null
  peso: number | null
  orden: number
  vigente_desde: string
  retirado_desde: string | null
  motivo_retiro: string | null
  retirado_en: string | null
  retirado_por: string | null
}

/** Un área que lleva objetivos, con su cuenta responsable (el jefe que hará el informe). */
export type AreaConObjetivos = {
  id: string
  codigo: string
  nombre: string
  /** El nombre del organigrama, mientras el área no tenga cuenta. */
  encargado: string | null
  /** Su puesto, o `null` si el área no tiene cuenta responsable. */
  responsable: { etiqueta: string; activo: boolean } | null
}

const COLUMNAS =
  'id, area_id, tipo, descripcion, indicador, meta, unidad, sentido, peso, orden, vigente_desde, retirado_desde, motivo_retiro, retirado_en, retirado_por'

/**
 * Las áreas activas que llevan funciones y objetivos (todas menos Gerencia
 * General, TI / Soporte y Servicios de apoyo: `areaTieneObjetivos`), en el
 * orden del organigrama, con su responsable. Un área sin jefe se lista igual,
 * con «Sin cuenta responsable»: RR. HH. puede prepararla antes de que el
 * administrador la asigne, y lo registrado no desaparece si se la quita. Lo
 * leen RR. HH., Gerencia y el administrador: `areas` y `usuarios` los lee toda
 * cuenta activa.
 */
export async function areasConObjetivos(): Promise<AreaConObjetivos[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('areas')
    // Entre `areas` y `usuarios` hay dos llaves, una por lado: se nombra la del responsable.
    .select('id, codigo, nombre, encargado, responsable:usuarios!areas_jefe_id_fkey(id, puesto, correo, activo)')
    .eq('activo', true)
    .order('orden_secuencia')
  if (error) throw new Error(`No se pudieron leer las áreas: ${error.message}`)

  type Cuenta = { id: string; puesto: string | null; correo: string | null; activo: boolean }
  const filas = (data ?? []).filter((a) => areaTieneObjetivos(a.codigo as string))
  const cuentas = filas.map((a) => a.responsable as unknown as Cuenta | null).filter((c): c is Cuenta => Boolean(c))
  // Dos cuentas con el mismo puesto (las supervisiones) se distinguen por su correo.
  const etiquetas = etiquetasDePuesto(cuentas)
  return filas.map((a) => {
    const r = a.responsable as unknown as Cuenta | null
    return {
      id: a.id as string,
      codigo: a.codigo as string,
      nombre: a.nombre as string,
      encargado: (a.encargado as string | null)?.trim() || null,
      responsable: r && { etiqueta: etiquetas.get(r.id) ?? puesto(r), activo: r.activo },
    }
  })
}

/** Todas las funciones y objetivos que quien mira puede leer (la política filtra por área), en su orden. */
export async function renglonesDeLasAreas(areaId?: string): Promise<RenglonDeArea[]> {
  const supabase = await createClient()
  let consulta = supabase.from('area_objetivos').select(COLUMNAS).order('tipo', { ascending: false }).order('orden')
  if (areaId) consulta = consulta.eq('area_id', areaId)
  const { data, error } = await consulta
  if (error) throw new Error(`No se pudieron leer las funciones y objetivos: ${error.message}`)
  return (data ?? []).map((r) => ({
    ...r,
    tipo: r.tipo as TipoObjetivo,
    unidad: r.unidad as UnidadMeta | null,
    sentido: r.sentido as SentidoMeta | null,
    meta: r.meta === null ? null : Number(r.meta),
    peso: r.peso === null ? null : Number(r.peso),
  }))
}

/** El puesto de quien retiró cada renglón, para el historial. */
export async function puestosDe(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const supabase = await createClient()
  const { data, error } = await supabase.from('usuarios').select('id, puesto, correo').in('id', ids)
  if (error) throw new Error(`No se pudieron leer las cuentas: ${error.message}`)
  return etiquetasDePuesto((data ?? []) as unknown as { id: string; puesto: string | null; correo: string | null }[])
}
