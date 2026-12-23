import 'server-only'

import { BUCKET_TRIBUTOS, enQueVaLaOrden, type EnQueVaLaOrden } from '@/lib/dominio/tributos'
import { createClient } from '@/lib/supabase/server'

/*
 * Las órdenes de pago de tributos (migración 20261230601000). La política deja
 * ver todas a Contabilidad, Gerencia y Tesorería, y ninguna a los demás
 * puestos. El select es explícito.
 */

export type PagoDelTributo = {
  id: string
  fecha_pago: string
  monto: number
  operacion: string
  constancia_ruta: string
  anulado_en: string | null
  motivo_anulacion: string | null
}

export type OrdenDeTributo = {
  id: string
  numero: string
  tributo: string
  /** Solo en «Otro tributo»: cuál es y a quién se le paga. */
  detalle: string | null
  /** El primer día del mes que se declara. */
  periodo: string
  monto: number
  vence: string
  nota: string | null
  declaracion_ruta: string
  corrige_a: string | null
  estado: string
  motivo_rechazo: string | null
  decidida_en: string | null
  anulada_en: string | null
  motivo_anulacion: string | null
  creado_en: string
  /** La que se compensó con retenciones: el día, el número y su comprobante (20270116100000). En las demás, nada. */
  compensada_el: string | null
  compensacion_numero: string | null
  compensacion_ruta: string | null
  enQueVa: EnQueVaLaOrden
  /** La rechazada a la que reemplaza. */
  reemplazaA: { id: string; numero: string } | null
  /** La vigente que se emitió en su lugar, si Gerencia la rechazó: ya no espera a Contabilidad. */
  reemplazadaPor: { id: string; numero: string } | null
  pagos: PagoDelTributo[]
  /** El pago vigente, si lo hay. */
  pago: PagoDelTributo | null
}

const COLUMNAS =
  'id, numero, tributo, detalle, periodo, monto, vence, nota, declaracion_ruta, corrige_a, estado, motivo_rechazo,' +
  ' decidida_en, anulada_en, motivo_anulacion, creado_en, compensada_el, compensacion_numero, compensacion_ruta,' +
  ' pagos:ordenes_tributo_pagos!ordenes_tributo_pagos_orden_id_fkey(id, fecha_pago, monto, operacion, constancia_ruta, anulado_en, motivo_anulacion)'

type Fila = Omit<OrdenDeTributo, 'enQueVa' | 'reemplazaA' | 'reemplazadaPor' | 'pagos' | 'pago'> & { pagos: PagoDelTributo[] | null }

/** Todas las órdenes que la política deja ver, de la que se emitió al último a la más vieja. Son unas cien al año. */
export async function ordenesDeTributo(): Promise<OrdenDeTributo[]> {
  const supabase = await createClient()
  const filas: Fila[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase
      .from('ordenes_tributo')
      .select(COLUMNAS)
      .order('creado_en', { ascending: false })
      .order('id')
      .range(desde, desde + 999)
    if (error) throw new Error(`No se pudieron leer las órdenes de pago de tributos: ${error.message}`)
    filas.push(...((data ?? []) as unknown as Fila[]))
    if ((data ?? []).length < 1000) break
  }
  const ordenes = filas.map(({ pagos, ...o }) => {
    const lista = (pagos ?? [])
      // PostgREST da los numéricos como número; el banco local, como texto.
      .map((p) => ({ ...p, monto: Number(p.monto) }))
      .sort((a, b) => b.fecha_pago.localeCompare(a.fecha_pago))
    const pago = lista.find((p) => !p.anulado_en) ?? null
    return { ...o, monto: Number(o.monto), pagos: lista, pago, enQueVa: enQueVaLaOrden({ ...o, pagada: pago !== null }) }
  })
  const porId = new Map(ordenes.map((o) => [o.id, o]))
  const nuevaDe = new Map(ordenes.filter((o) => o.corrige_a && !o.anulada_en).map((o) => [o.corrige_a as string, o]))
  return ordenes.map((o) => {
    const nueva = nuevaDe.get(o.id)
    const vieja = o.corrige_a ? porId.get(o.corrige_a) : undefined
    return {
      ...o,
      reemplazaA: vieja ? { id: vieja.id, numero: vieja.numero } : null,
      reemplazadaPor: nueva ? { id: nueva.id, numero: nueva.numero } : null,
    }
  })
}

/** Enlaces temporales para abrir las declaraciones y las constancias de la lista a la vista: el bucket es privado y la política decide quién. */
export async function enlacesDeTributos(ordenes: readonly OrdenDeTributo[]): Promise<Record<string, string>> {
  const rutas = ordenes.flatMap((o) => [o.declaracion_ruta, ...(o.compensacion_ruta ? [o.compensacion_ruta] : []), ...o.pagos.map((p) => p.constancia_ruta)])
  if (rutas.length === 0) return {}
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(BUCKET_TRIBUTOS).createSignedUrls(rutas, 3600)
  if (error || !data) {
    console.error('No se pudieron abrir las declaraciones y constancias de los tributos.', error?.message)
    return {}
  }
  const enlaces: Record<string, string> = {}
  for (const item of data) if (item.path && item.signedUrl) enlaces[item.path] = item.signedUrl
  return enlaces
}
