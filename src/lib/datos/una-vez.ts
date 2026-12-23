import 'server-only'

import { cache } from 'react'
import type { PostgrestError } from '@supabase/supabase-js'

import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'

type Funciones = Database['public']['Functions']

type Leida<F extends keyof Funciones> = { data: Funciones[F]['Returns'] | null; error: PostgrestError | null }

const pedir = cache(async (nombre: string, argumentos: string) => {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc(nombre as never, JSON.parse(argumentos) as never)
  return { data, error }
})

/**
 * Una función de lectura que piden a la vez el menú, que cuenta lo que espera
 * (`pendientesGlobales`), y la pantalla que lo lista: con los mismos datos, la
 * base la calcula una vez por carga y no dos. En la caja, Aprobación o el
 * Kardex eran las más caras de la pantalla (supervisión del 2026-12-23).
 *
 * Solo para lo que lee, y quien la llama no toca lo que recibe (`sort`, `push`):
 * es la misma lista para todos. Dura lo que dura pintar la pantalla; en una
 * acción de servidor cada llamada vuelve a preguntar, así que nunca devuelve lo
 * de antes de guardar.
 */
export function unaVez<F extends keyof Funciones>(nombre: F, argumentos: Funciones[F]['Args'] | Record<string, never> = {}) {
  return pedir(nombre, JSON.stringify(argumentos)) as Promise<Leida<F>>
}
