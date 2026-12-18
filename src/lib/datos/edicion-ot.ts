import 'server-only'
import { createClient } from '@/lib/supabase/server'

/**
 * Las ventas a las que «Cambiar de cliente» puede pasar la unidad: aprobadas,
 * de otro cliente, de la misma carrocería, sin archivar y con alguna unidad que
 * todavía espera su OT. La base lo vuelve a mirar al cambiar (migración
 * 20261226100000 y el disparador de la OT, 20261127210000).
 */
export async function cotizacionesParaCambio(clienteId: string | null, carroceriaId: string | null) {
  const supabase = await createClient()
  let consulta = supabase.from('cotizaciones_pdf')
    .select('id, numero, cliente_id, cantidad_unidades, cliente:clientes(razon_social)')
    .eq('estado', 'APROBADA')
    // A la archivada no se le pasa ninguna OT (migración 20261210600000).
    .is('archivada_en', null)
  if (clienteId) consulta = consulta.neq('cliente_id', clienteId)
  if (carroceriaId) consulta = consulta.eq('tipo_carroceria_id', carroceriaId)
  const { data, error } = await consulta.order('creado_en', { ascending: false }).limit(200)
  if (error) throw new Error('No se pudieron cargar las cotizaciones para el cambio de cliente.')
  const ventas = data ?? []
  if (ventas.length === 0) return []
  const { data: ots, error: errorOts } = await supabase.from('ordenes_trabajo')
    .select('cotizacion_pdf_id')
    .in('cotizacion_pdf_id', ventas.map((v) => v.id))
    .neq('estado', 'ANULADA')
  if (errorOts) throw new Error('No se pudieron contar las OT de las cotizaciones para el cambio de cliente.')
  const conOt = new Map<string, number>()
  for (const o of ots ?? []) if (o.cotizacion_pdf_id) conOt.set(o.cotizacion_pdf_id, (conOt.get(o.cotizacion_pdf_id) ?? 0) + 1)
  return ventas
    .filter((v) => (conOt.get(v.id) ?? 0) < (v.cantidad_unidades ?? 1))
    .map((v) => ({ id: v.id, numero: v.numero, cliente: v.cliente?.razon_social ?? 'Cliente' }))
}
