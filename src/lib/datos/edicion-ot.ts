import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'

/** Cuántos ids van en un `in (…)`: con más, la dirección del pedido pasa de largo. */
const POR_TANDA = 150

/**
 * Las ventas a las que «Cambiar de cliente» puede pasar la unidad: aprobadas,
 * de otro cliente, de la misma carrocería, sin archivar y con alguna unidad que
 * todavía espera su OT. La base lo vuelve a mirar al cambiar (migración
 * 20261226200000 y el disparador de la OT, 20261127210000). Se leen todas, no
 * las 200 más nuevas: la venta antigua que perdió su unidad y espera su OT
 * nueva es justo la que más falta hace ver.
 */
export async function cotizacionesParaCambio(clienteId: string | null, carroceriaId: string | null) {
  // Sin carrocería no hay unidad que pasar: la base pide la misma carrocería.
  if (!carroceriaId) return []
  const supabase = await createClient()
  const { data: ventas, error } = await todasLasFilas(() => {
    let consulta = supabase.from('cotizaciones_pdf')
      .select('id, numero, cliente_id, cantidad_unidades, creado_en, cliente:clientes(razon_social, activo)')
      .eq('estado', 'APROBADA')
      // A la archivada no se le pasa ninguna OT (migración 20261210600000).
      .is('archivada_en', null)
    if (clienteId) consulta = consulta.neq('cliente_id', clienteId)
    return consulta.eq('tipo_carroceria_id', carroceriaId)
  }, ['creado_en.desc', 'id'])
  if (error) throw new Error('No se pudieron cargar las cotizaciones para el cambio de cliente.')
  if (ventas.length === 0) return []
  const conOt = new Map<string, number>()
  // Las tandas a la vez: una tras otra sumaban su espera.
  const tandas = await Promise.all(
    Array.from({ length: Math.ceil(ventas.length / POR_TANDA) }, (_, t) => todasLasFilas(() => supabase.from('ordenes_trabajo')
      .select('id, cotizacion_pdf_id')
      .in('cotizacion_pdf_id', ventas.slice(t * POR_TANDA, (t + 1) * POR_TANDA).map((v) => v.id))
      .neq('estado', 'ANULADA'), ['id'])),
  )
  for (const { data: ots, error: errorOts } of tandas) {
    if (errorOts) throw new Error('No se pudieron contar las OT de las cotizaciones para el cambio de cliente.')
    for (const o of ots) if (o.cotizacion_pdf_id) conOt.set(o.cotizacion_pdf_id, (conOt.get(o.cotizacion_pdf_id) ?? 0) + 1)
  }
  return ventas
    // Solo de clientes activos: al inactivo la base no le pasa la unidad.
    .filter((v) => v.cliente?.activo !== false && (conOt.get(v.id) ?? 0) < (v.cantidad_unidades ?? 1))
    .map((v) => ({ id: v.id, numero: v.numero, cliente: v.cliente?.razon_social ?? 'Cliente' }))
}

/** No se pudo preguntar qué traba el cambio: la ventana lo dice, no lo da por libre. */
export const TRABA_SIN_LEER = 'no-se-pudo-leer' as const

/**
 * Lo que traba el cambio de cliente de esta OT (la liberación de Tesorería, la
 * entrega, la factura de la unidad o la unidad en otra OT viva), con las palabras de la base, o null si
 * nada lo traba. La ventana lo dice al abrirse: antes se llenaba la venta, la
 * fecha y el motivo para leer el rechazo al enviar.
 */
export async function trabaDelCambioDeCliente(ordenId: string): Promise<string | typeof TRABA_SIN_LEER | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('traba_del_cambio_de_cliente', { p_orden: ordenId })
  // Si no se pudo preguntar, la ventana lo dice y no deja enviar.
  if (error) {
    console.error('No se pudo preguntar qué traba el cambio de cliente:', error.message)
    return TRABA_SIN_LEER
  }
  return data ?? null
}

/** Por qué no se cambia el código interno y, si es por su trabajo, todo lo que tiene (vacío si es por otra cosa). */
export type TrabaDelCodigo = { motivo: string; lleva: string[] }

/**
 * Por qué no se pone ni se corrige el código interno de la unidad de esta OT,
 * con las palabras de la base, o null si se puede (migración 20270103100000):
 * lleva requerimientos, compras, horas, etapas…, que se quedarían en el código
 * de antes; la unidad tiene otra OT; o su costo está cerrado. «Editar OT» lo
 * dice al abrirse y deja el código para leer.
 */
export async function trabaDelCambioDeCodigo(ordenId: string): Promise<TrabaDelCodigo | typeof TRABA_SIN_LEER | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('traba_del_cambio_de_codigo', { p_orden: ordenId })
  // Una base sin la migración 20270103100000 no conoce la función (PGRST202, 42883):
  // el código se da y se corrige como antes de ella.
  if (error?.code === 'PGRST202' || error?.code === '42883') return null
  // Si no se pudo preguntar, la ventana lo dice y no deja tocar el código.
  if (error) {
    console.error('No se pudo preguntar si el código interno se puede corregir:', error.message)
    return TRABA_SIN_LEER
  }
  // Ninguna fila es «se puede».
  const traba = data?.[0]
  return traba?.motivo ? { motivo: traba.motivo, lleva: traba.lleva ?? [] } : null
}

export type OtParaIntercambio = {
  id: string; numero: string; cliente: string; cotizacion: string; codigo: string | null
  fechaEntrega: string | null; version: string; avance: number | null; traba: string | null
}

/**
 * Las OT con que «Cambiar de cliente» puede intercambiar la unidad (entrega 3,
 * parte 2; `ots_para_intercambio`, migración 20261227100000): de la misma
 * carrocería, de otro cliente activo, con su venta aprobada y sin cerrar, la
 * menos avanzada primero, cada una con lo que la traba. Si no se pudo leer, la
 * ventana lo dice en vez de decir que no hay ninguna.
 */
export async function otsParaIntercambio(ordenId: string): Promise<OtParaIntercambio[] | typeof TRABA_SIN_LEER> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ots_para_intercambio', { p_orden: ordenId })
  if (error) {
    console.error('No se pudieron leer las OT para intercambiar:', error.message)
    return TRABA_SIN_LEER
  }
  // La función devuelve columnas que Postgres declara anulables: las de la OT nunca lo son.
  return (data ?? []).flatMap((o) => o.orden_id && o.numero && o.version ? [{
    id: o.orden_id, numero: o.numero, cliente: o.cliente ?? 'Cliente', cotizacion: o.cotizacion ?? '', codigo: o.codigo_interno,
    fechaEntrega: o.fecha_entrega, version: o.version, avance: o.avance === null ? null : Number(o.avance), traba: o.traba,
  }] : [])
}
