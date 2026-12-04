import 'server-only'

import type { CompraDelArea } from '@/lib/dominio/compras-del-area'
import { createClient } from '@/lib/supabase/server'

/**
 * Las OC directas del área de la cuenta (`compras_de_mi_area`, migración
 * 20261204200000): solo las suyas, de la más nueva a la más vieja. La base
 * decide el área y quién entra (`compras.directa_area`). Si no contesta, lanza.
 */
export async function comprasDeMiArea(): Promise<CompraDelArea[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('compras_de_mi_area')
  if (error) throw new Error(`No se pudieron leer las órdenes de compra de tu área: ${error.message}`)
  return (data ?? []).flatMap((f) =>
    f.id
      ? [{
          id: f.id,
          numero: f.numero,
          referencia: f.referencia ?? '',
          proveedor: f.proveedor ?? '',
          motivo: f.motivo,
          codigo_interno: f.codigo_interno,
          moneda: f.moneda ?? 'PEN',
          con_factura: f.con_factura === true,
          total: Number(f.total ?? 0),
          aprobacion: f.aprobacion ?? 'POR_APROBAR',
          motivo_rechazo: f.motivo_rechazo,
          motivo_anulacion: f.motivo_anulacion,
          creado_en: f.creado_en ?? '',
          emisor: f.emisor,
          aprobado_en: f.aprobado_en,
          recibida_en: f.recibida_en,
          receptor: f.receptor,
          comprobantes: Number(f.comprobantes ?? 0),
          factura_registrada: f.factura_registrada === true,
          pagada: f.pagada === true,
          area: f.area ?? '',
        }]
      : [],
  )
}
