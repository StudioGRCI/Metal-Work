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
 * Un cambio de cliente de la OT (migración 20261226100000): el aviso tal como
 * llegó a las áreas y quién ya marcó «Enterado». Sin precio ni forma de pago.
 */
export type CambioDeCliente = {
  id: string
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
}

/**
 * Los cambios de cliente de una OT, de un código interno o uno solo, el más
 * nuevo primero. La base decide quién los ve (`puede_ver_cambio_de_cliente`):
 * la oficina, quien ve la OT y cada puesto que trabaja la unidad.
 *
 * Una franja que no se pudo leer no tumba la pantalla que la lleva: se anota y
 * la pantalla sigue sin ella.
 */
export async function cambiosDeCliente(filtro: { orden?: string; codigo?: string; cambio?: string }): Promise<CambioDeCliente[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cambios_de_cliente', {
    p_orden: filtro.orden ?? undefined,
    p_codigo: filtro.codigo ?? undefined,
    p_cambio: filtro.cambio ?? undefined,
  })
  if (error) {
    console.error('No se pudieron leer los cambios de cliente', error.message)
    return []
  }
  return (data ?? []).map((c) => ({
    id: c.id ?? '',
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
  }))
}

/** El último cambio de cliente de la OT o del código, para su franja. */
export async function ultimoCambioDeCliente(filtro: { orden?: string; codigo?: string }): Promise<CambioDeCliente | null> {
  if (!filtro.orden && !filtro.codigo?.trim()) return null
  const cambios = await cambiosDeCliente(filtro)
  return cambios[0] ?? null
}
