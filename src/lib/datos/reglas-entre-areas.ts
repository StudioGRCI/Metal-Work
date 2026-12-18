import 'server-only'
import { cache } from 'react'

import type { ModoDeRegla } from '@/lib/dominio/estado-de-la-ot'
import { REGLAS_DE_COMPRAS, type ReglaDeCompras } from '@/lib/dominio/seguir-sin-esperar'
import { createClient } from '@/lib/supabase/server'

export type ReglaDeComprasHoy = {
  modo: ModoDeRegla
  /** El área que todavía no dio su paso: «Logística», «Contabilidad». */
  debe: string
  /**
   * Si su candado ya está conectado a la regla. Sin eso la regla solo frena y
   * lo suyo no corre (la 24, en la entrega 3): la pantalla no lo lee.
   */
  gobernada: boolean
}

/**
 * En qué modo está hoy cada regla de compras y pagos (entrega 3). Las lee toda
 * cuenta activa (`ver_reglas_entre_areas`).
 *
 * Si no se pudieron leer, `null`, y se anota en el registro del servidor: la
 * pantalla sigue como antes, sin ofrecer seguir sin esperar. Si la ofreciera y
 * la regla frenara, la base lo rechazaría igual con su mensaje.
 */
export const reglasDeCompras = cache(async (): Promise<Record<ReglaDeCompras, ReglaDeComprasHoy> | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('reglas_entre_areas')
    .select('codigo, modo, debe, gobernada')
    .in('codigo', Object.values(REGLAS_DE_COMPRAS))
  if (error) {
    console.error(`No se pudieron leer las reglas entre áreas de compras: ${error.message}`)
    return null
  }
  const reglas = {} as Record<ReglaDeCompras, ReglaDeComprasHoy>
  for (const codigo of Object.values(REGLAS_DE_COMPRAS)) {
    const fila = (data ?? []).find((r) => r.codigo === codigo)
    // Sin la fila (una base sin la migración), como antes: frena.
    reglas[codigo] = {
      modo: (fila?.modo as ModoDeRegla | undefined) ?? 'FRENA',
      debe: fila?.debe ?? '',
      gobernada: fila?.gobernada ?? false,
    }
  }
  return reglas
})

/** Si la regla deja seguir hoy con un motivo (AVISA). ESPERA no se usa en estas tres. */
export function dejaSeguir(regla: ReglaDeComprasHoy | undefined | null): boolean {
  return regla?.modo === 'AVISA'
}

/** Un paso que alguien dio sin esperar a otra área, y que esa área todavía no revisa. */
export type PasoSinEsperar = {
  motivo: string
  /** El puesto de quien siguió: «Almacén», «Gerencia». */
  puesto: string
  cuando: string
}

/**
 * Los pasos de una regla que siguieron sin esperar y siguen abiertos, por
 * documento. Los lee el área que debe su paso (`entre_areas_me_toca`), quien
 * siguió y quien consulta «Entre áreas». Son pocos: se leen todos los de la
 * regla. `null` si no se pudieron leer: la pantalla sigue sin la nota.
 */
export async function pasosSinEsperar(regla: ReglaDeCompras): Promise<Map<string, PasoSinEsperar> | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('pendientes_entre_areas')
    .select('documento_id, motivo, avanzo_puesto, abierto_en')
    .eq('regla_codigo', regla)
    .eq('estado', 'ABIERTO')
    .limit(1000)
  if (error) {
    console.error(`No se pudieron leer los pasos que siguieron sin esperar (${regla}): ${error.message}`)
    return null
  }
  return new Map(
    (data ?? []).map((p) => [p.documento_id, { motivo: p.motivo, puesto: p.avanzo_puesto, cuando: p.abierto_en ?? '' }]),
  )
}
