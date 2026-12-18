import 'server-only'

import { createClient } from '@/lib/supabase/server'

/** Un puesto que tenía que alinearse con el cambio, y quién de él lo marcó. */
export type FrenteDelCambio = {
  frente: string
  nombre: string
  enterado_en: string | null
  enterado_por: string | null
}

/**
 * Un cambio de cliente de la OT (migración 20261226200000): el aviso tal como
 * llegó a las áreas y quién ya marcó «Enterado». Sin precio ni forma de pago.
 */
export type CambioDeCliente = {
  id: string
  /** OTRO_COMPRADOR (pasó a otra venta) o INTERCAMBIO (con otra OT, migración 20261227100000). */
  tipo: string
  orden_id: string
  orden_numero: string
  codigo_interno: string | null
  cliente_antes: string
  cliente_despues: string
  cotizacion_antes: string | null
  cotizacion_despues: string | null
  fecha_entrega_antes: string | null
  fecha_entrega_despues: string | null
  motivo: string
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
  /** La OT se emitió en el sistema y su PDF todavía dice el cliente de antes. */
  pdf_pendiente: boolean
  /** Es el último cambio de una OT que no se anuló: solo este pide «Enterado». */
  vigente: boolean
  /** El cambio vigente de esa OT (el mismo, si este es el vigente). */
  vigente_id: string | null
  /** La OT del cambio se anuló. */
  ot_anulada: boolean
  /** En el intercambio, el cambio de la otra OT, para nombrarla y llevar a ella. */
  pareja: ParejaDelCambio | null
}

export type ParejaDelCambio = {
  id: string
  orden_id: string
  orden_numero: string
  /** Su cambio sigue siendo el último de esa OT: ahí se marca «Enterado». */
  vigente: boolean
  /** Quien mira puede abrir esa OT. */
  ve_la_ot: boolean
}

/** La franja: el último cambio, ninguno, o que no se pudo leer (y se dice). */
export type UltimoCambio = CambioDeCliente | 'no-se-pudo-leer' | null

/**
 * Los cambios de cliente de una OT, de un código interno o uno solo, el más
 * nuevo primero. La base decide quién los ve (`puede_ver_cambio_de_cliente`):
 * la oficina, quien ve la OT con su cliente y cada puesto que trabaja la unidad.
 * Si la base no contesta, lanza: un error no es «no hay cambio».
 */
export async function cambiosDeCliente(filtro: { orden?: string; codigo?: string; cambio?: string }): Promise<CambioDeCliente[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cambios_de_cliente', {
    p_orden: filtro.orden ?? undefined,
    p_codigo: filtro.codigo ?? undefined,
    p_cambio: filtro.cambio ?? undefined,
  })
  if (error) throw new Error(`No se pudieron leer los cambios de cliente: ${error.message}`)
  const parejas = await parejasDeLosCambios(
    (data ?? []).filter((c) => c.tipo === 'INTERCAMBIO' && c.id).map((c) => c.id as string))
  return (data ?? []).map((c) => ({
    id: c.id ?? '',
    tipo: c.tipo ?? 'OTRO_COMPRADOR',
    orden_id: c.orden_id ?? '',
    orden_numero: c.orden_numero ?? '',
    codigo_interno: c.codigo_interno,
    cliente_antes: c.cliente_antes ?? '',
    cliente_despues: c.cliente_despues ?? '',
    cotizacion_antes: c.cotizacion_antes,
    cotizacion_despues: c.cotizacion_despues,
    fecha_entrega_antes: c.fecha_entrega_antes,
    fecha_entrega_despues: c.fecha_entrega_despues,
    motivo: c.motivo ?? '',
    aviso: c.aviso ?? '',
    hecho_por: c.hecho_por,
    hecho_por_puesto: c.hecho_por_puesto,
    creado_en: c.creado_en ?? '',
    frentes: Array.isArray(c.frentes) ? (c.frentes as FrenteDelCambio[]) : [],
    mi_frente: c.mi_frente,
    me_toca: Boolean(c.me_toca),
    ve_la_ot: Boolean(c.ve_la_ot),
    pdf_pendiente: Boolean(c.pdf_pendiente),
    vigente: Boolean(c.vigente),
    vigente_id: c.vigente_id,
    ot_anulada: Boolean(c.ot_anulada),
    pareja: (c.id && parejas.get(c.id)) || null,
  }))
}

/**
 * La otra OT de cada intercambio. Si no se lee, el cambio se muestra igual,
 * sin nombrarla: el aviso ya dice las dos OT.
 */
async function parejasDeLosCambios(ids: string[]): Promise<Map<string, ParejaDelCambio>> {
  const parejas = new Map<string, ParejaDelCambio>()
  if (ids.length === 0) return parejas
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('parejas_de_cambios_de_cliente', { p_cambios: ids })
  if (error) {
    console.error(`No se pudo leer la otra OT del intercambio: ${error.message}`)
    return parejas
  }
  for (const p of data ?? []) {
    if (!p.cambio_id || !p.pareja_id || !p.orden_id) continue
    parejas.set(p.cambio_id, { id: p.pareja_id, orden_id: p.orden_id, orden_numero: p.orden_numero ?? '', vigente: Boolean(p.vigente), ve_la_ot: Boolean(p.ve_la_ot) })
  }
  return parejas
}

/**
 * El último cambio de cliente de la OT o del código, para su franja. Si no se
 * pudo leer no tumba la pantalla que la lleva, pero la franja lo dice: callada,
 * quien tenía que marcar «Enterado» creía que no había cambio.
 */
export async function ultimoCambioDeCliente(filtro: { orden?: string; codigo?: string }): Promise<UltimoCambio> {
  if (!filtro.orden && !filtro.codigo?.trim()) return null
  try {
    const cambios = await cambiosDeCliente(filtro)
    return cambios[0] ?? null
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    return 'no-se-pudo-leer'
  }
}
