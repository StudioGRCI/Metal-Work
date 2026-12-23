import 'server-only'

import type { ResultadoAccion } from '@/lib/acciones'
import { CASILLA_DEL_CODIGO, faltaConfirmarElCodigo, preguntasDelCodigo } from '@/lib/dominio/codigo-interno'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import type { createClient } from '@/lib/supabase/server'

type Cliente = Awaited<ReturnType<typeof createClient>>
type Rechazo = Extract<ResultadoAccion, { ok: false }>

/**
 * Una base sin la migración 20270103110000 no conoce la función: PGRST202, o
 * 42883 con su nombre. El 42883 de otra función que falte adentro es un error.
 */
const noLaConoce = (error: { code?: string; message: string }, funcion: string) =>
  error.code === 'PGRST202' || (error.code === '42883' && error.message.includes(funcion))

/**
 * El código como ya está escrito, si alguien lo tiene: con otro separador (/45
 * por _45) es el mismo, y el PDF, los avisos y lo que se guarda dicen uno solo
 * (migración 20270103110000). Con la OT que se edita, sin contar su unidad, que
 * sí puede corregir el suyo. `null` si no se pudo leer.
 */
export async function comoSeEscribe(supabase: Cliente, codigo: string, orden?: string): Promise<string | null> {
  const escrito = normalizarCodigo(codigo)
  const { data, error } = await supabase.rpc('como_se_escribe_el_codigo', orden ? { p_codigo: escrito, p_orden: orden } : { p_codigo: escrito })
  if (error) {
    if (noLaConoce(error, 'como_se_escribe_el_codigo')) return escrito
    console.error('No se pudo leer cómo se escribe el código interno:', error.message)
    return null
  }
  return data || escrito
}

/**
 * Antes de cargar la OT de una cotización —hecha en el sistema o con su PDF—,
 * el código interno como ya está escrito y lo que hay que confirmar de él: con
 * trabajo registrado ya no se cambia (migraciones 20270103100000 y
 * 20270103110000), así que se pregunta antes, no después.
 *
 * Vuelven todas las preguntas, también las ya confirmadas: el formulario las
 * deja a la vista con su casilla marcada.
 */
export async function revisarElCodigo(
  supabase: Cliente,
  { cotizacion, unidad, codigo, orden, datos }: { cotizacion: string; unidad?: number; codigo: string; orden: string; datos: FormData },
): Promise<{ ok: true; codigo: string } | Rechazo> {
  const noSePudo: Rechazo = {
    ok: false,
    error: `No se pudo comprobar si el código ${codigo} ya tiene algo registrado. No se guardó nada: vuelve a intentar en un momento.`,
  }
  const suyo = await comoSeEscribe(supabase, codigo)
  if (!suyo) return noSePudo
  const { data, error } = await supabase.rpc('antes_de_dar_el_codigo', {
    p_cotizacion: cotizacion,
    p_unidad: unidad ?? null,
    p_codigo: suyo,
    p_orden: orden,
  })
  if (error) {
    if (noLaConoce(error, 'antes_de_dar_el_codigo')) return { ok: true, codigo: suyo }
    console.error('No se pudo preguntar qué tiene el código al cargar la OT:', error.message)
    return noSePudo
  }
  const preguntas = preguntasDelCodigo(data ?? [])
  const confirmado = new Set(datos.getAll(CASILLA_DEL_CODIGO))
  if (preguntas.every((p) => confirmado.has(p.clave))) return { ok: true, codigo: suyo }
  return { ok: false, error: faltaConfirmarElCodigo(preguntas), porConfirmar: preguntas }
}
