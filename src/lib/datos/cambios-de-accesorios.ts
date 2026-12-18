import 'server-only'

import type { AccesorioCambiado, AccesorioDelCambio } from '@/lib/dominio/cambio-de-accesorios'
import { createClient } from '@/lib/supabase/server'

import { avanceDeOrdenes } from './ordenes'

import type { FrenteDelCambio } from './cambios-de-cliente'

export type { AccesorioDelCambio } from '@/lib/dominio/cambio-de-accesorios'

/**
 * Un cambio de accesorios de la OT con el taller ya empezado (migración
 * 20261229100000): lo que se agregó, quitó o cambió, el aviso tal como llegó a
 * las áreas y quién ya marcó «Enterado».
 */
export type CambioDeAccesorios = {
  id: string
  orden_id: string
  orden_numero: string
  codigo_interno: string | null
  /** La versión de la ficha que nació con el cambio. */
  version: number
  motivo: string
  agregados: AccesorioDelCambio[]
  quitados: AccesorioDelCambio[]
  cambiados: AccesorioCambiado[]
  aviso: string
  hecho_por: string | null
  hecho_por_puesto: string | null
  creado_en: string
  frentes: FrenteDelCambio[]
  /** El nombre del puesto de quien mira, si es uno de los que se alinean. */
  mi_frente: string | null
  /** A quien mira le toca marcar «Enterado». */
  me_toca: boolean
  /** Quien mira puede abrir la OT. */
  ve_la_ot: boolean
  /** La OT se anuló: el cambio ya no pide «Enterado». */
  ot_anulada: boolean
}

/** La franja: el cambio que mostrar, ninguno, o que no se pudo leer (y se dice). */
export type CambioDeAccesoriosEnLaFranja = CambioDeAccesorios | 'no-se-pudo-leer' | null

function accesorio(x: unknown): AccesorioDelCambio {
  const a = (x ?? {}) as Record<string, unknown>
  return {
    descripcion: String(a.descripcion ?? ''),
    cantidad: Number(a.cantidad ?? 1),
    unidad: String(a.unidad ?? 'unid'),
    incluye: a.incluye !== false,
    teniaVistoBueno: a.tenia_visto_bueno === true,
  }
}

const lista = (x: unknown) => (Array.isArray(x) ? x : [])

/**
 * Los cambios de accesorios de una OT, de un código interno o uno solo, el más
 * nuevo primero. La base decide quién los ve (`puede_ver_cambio_de_accesorios`):
 * la oficina, quien ve la OT y cada puesto que trabaja la unidad. Si la base no
 * contesta, lanza: un error no es «no hay cambio».
 */
export async function cambiosDeAccesorios(filtro: { orden?: string; codigo?: string; cambio?: string }): Promise<CambioDeAccesorios[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cambios_de_accesorios', {
    p_orden: filtro.orden ?? undefined,
    p_codigo: filtro.codigo ?? undefined,
    p_cambio: filtro.cambio ?? undefined,
  })
  if (error) throw new Error(`No se pudieron leer los cambios de accesorios: ${error.message}`)
  return (data ?? []).map((c) => {
    const cambios = (c.cambios ?? {}) as Record<string, unknown>
    return {
      id: c.id ?? '',
      orden_id: c.orden_id ?? '',
      orden_numero: c.orden_numero ?? '',
      codigo_interno: c.codigo_interno,
      version: c.version ?? 2,
      motivo: c.motivo ?? '',
      agregados: lista(cambios.agregados).map(accesorio),
      quitados: lista(cambios.quitados).map(accesorio),
      cambiados: lista(cambios.cambiados).map((x) => {
        const par = (x ?? {}) as Record<string, unknown>
        return { antes: accesorio(par.antes), despues: accesorio(par.despues), teniaVistoBueno: par.tenia_visto_bueno === true }
      }),
      aviso: c.aviso ?? '',
      hecho_por: c.hecho_por,
      hecho_por_puesto: c.hecho_por_puesto,
      creado_en: c.creado_en ?? '',
      frentes: Array.isArray(c.frentes) ? (c.frentes as FrenteDelCambio[]) : [],
      mi_frente: c.mi_frente,
      me_toca: Boolean(c.me_toca),
      ve_la_ot: Boolean(c.ve_la_ot),
      ot_anulada: Boolean(c.ot_anulada),
    }
  })
}

/**
 * El cambio de accesorios que va en la franja de la OT o del código: el más
 * antiguo que todavía le toca marcar a quien mira (un cambio nuevo no reemplaza
 * al anterior: cada uno cambió otra cosa) y, si no le toca ninguno, el último.
 * Si no se pudo leer no tumba la pantalla, pero la franja lo dice.
 */
export async function cambioDeAccesoriosParaLaFranja(filtro: { orden?: string; codigo?: string }): Promise<CambioDeAccesoriosEnLaFranja> {
  if (!filtro.orden && !filtro.codigo?.trim()) return null
  try {
    const cambios = await cambiosDeAccesorios(filtro)
    const meTocan = cambios.filter((c) => c.me_toca)
    return meTocan.at(-1) ?? cambios[0] ?? null
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    return 'no-se-pudo-leer'
  }
}

/** Un accesorio de la OT como está hoy, con su id y su visto bueno, para cambiarlo. */
export type AccesorioParaCambiar = {
  id: string
  descripcion: string
  cantidad: string
  unidad: string
  incluye: boolean
  /** Con el visto bueno del taller: si cambia, lo pierde y queda «Por revisar» en la ficha de taller. */
  verificado: boolean
  verificadoPor: string | null
}

export async function accesoriosParaCambiar(ordenId: string): Promise<AccesorioParaCambiar[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ot_accesorios')
    .select('id, descripcion, cantidad, unidad, incluye_el_accesorio, verificado, verificador:usuarios!ot_accesorios_verificado_por_fkey(puesto)')
    .eq('orden_id', ordenId)
    .order('orden')
  if (error) throw new Error(`No se pudieron leer los accesorios de la OT: ${error.message}`)
  return (data ?? []).map((a) => ({
    id: a.id,
    descripcion: a.descripcion,
    cantidad: String(Number(a.cantidad)),
    unidad: a.unidad,
    incluye: a.incluye_el_accesorio,
    verificado: a.verificado,
    verificadoPor: (a.verificador as unknown as { puesto: string | null } | null)?.puesto ?? null,
  }))
}

/**
 * Lo que decide adónde lleva «Ver la ficha de taller» desde el aviso
 * (`seccionesDeOrden`): si la OT es de una cotización y de qué código sale su
 * avance (Administración lleva esa ficha en el código interno).
 */
export async function dondeSeVeLaFicha(ordenId: string): Promise<{ cotizacion_pdf_id: string | null; avance_del_codigo: string | null }> {
  const supabase = await createClient()
  const [{ data, error }, avances] = await Promise.all([
    supabase.from('ordenes_trabajo').select('cotizacion_pdf_id').eq('id', ordenId).maybeSingle(),
    avanceDeOrdenes([ordenId]),
  ])
  if (error) throw new Error(`No se pudo leer la OT: ${error.message}`)
  return { cotizacion_pdf_id: data?.cotizacion_pdf_id ?? null, avance_del_codigo: avances.get(ordenId)?.codigo ?? null }
}
