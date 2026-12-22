import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import type { ParAnotado } from '@/lib/dominio/repetidos'
import { createClient } from '@/lib/supabase/server'

type Nombrado = { id: string; codigo: string; descripcion: string }

/** Un par que ya se decidió: se unió a otro, o Almacén dijo que son distintos. */
export type ParRevisado = {
  id: string
  unido: boolean
  repetido: Nombrado
  queda: Nombrado
  /** Vacío: lo unió la migración, por llamarse igual y no haberse usado nunca. */
  quien: string
  en: string
}

/**
 * Los pares de materiales que parecen el mismo (`materiales_repetidos`,
 * migración 20261230500000), sin los que ya se unieron. Con ellos y el catálogo,
 * `paresPorVer` arma la lista.
 */
export async function paresAnotados(): Promise<ParAnotado[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.from('materiales_repetidos').select('id, repetido_id, queda_id, estado, nota').in('estado', ['POR_VER', 'DISTINTOS']),
    ['id'],
  )
  if (error) throw new Error(`No se pudieron leer los materiales repetidos: ${error.message}`)
  return data.map((p) => ({ repetido: p.repetido_id, queda: p.queda_id, distintos: p.estado === 'DISTINTOS', nota: p.nota }))
}

/** Lo ya decidido, del más nuevo al más viejo: qué se unió a qué y qué se dejó como distinto. */
export async function paresRevisados(): Promise<ParRevisado[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () =>
      supabase
        .from('materiales_repetidos')
        .select(
          'id, estado, resuelto_en, repetido:materiales!materiales_repetidos_repetido_id_fkey(id, codigo, descripcion), queda:materiales!materiales_repetidos_queda_id_fkey(id, codigo, descripcion), quien:usuarios(nombres, apellidos)',
        )
        .in('estado', ['UNIDO', 'DISTINTOS']),
    ['resuelto_en.desc', 'id'],
  )
  if (error) throw new Error(`No se pudieron leer los repetidos ya revisados: ${error.message}`)
  return data.flatMap((p) =>
    p.repetido && p.queda && p.resuelto_en
      ? [
          {
            id: p.id,
            unido: p.estado === 'UNIDO',
            repetido: { id: p.repetido.id, codigo: p.repetido.codigo ?? '', descripcion: p.repetido.descripcion ?? 'Material' },
            queda: { id: p.queda.id, codigo: p.queda.codigo ?? '', descripcion: p.queda.descripcion ?? 'Material' },
            quien: p.quien ? `${p.quien.nombres} ${p.quien.apellidos ?? ''}`.trim() : '',
            en: p.resuelto_en,
          },
        ]
      : [],
  )
}
