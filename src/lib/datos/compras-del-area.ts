import 'server-only'

import { lineasGuardadas, montosCompra } from '@/lib/dominio/compra-materiales'
import type { CompraDelArea } from '@/lib/dominio/compras-del-area'
import { unaVez } from '@/lib/datos/una-vez'
import { createClient } from '@/lib/supabase/server'

/**
 * Las OC directas del área de la cuenta (`compras_de_mi_area`, migración
 * 20261204420000): solo las suyas, de la más nueva a la más vieja. La base
 * decide el área y quién entra (`compras.directa_area`). Si no contesta, lanza.
 */
export async function comprasDeMiArea(): Promise<CompraDelArea[]> {
  const supabase = await createClient()
  const { data, error } = await unaVez('compras_de_mi_area')
  if (error) throw new Error(`No se pudieron leer las órdenes de compra de tu área: ${error.message}`)
  // La rechazada y la anulada soltaron sus líneas: su total sale de las que
  // guardaron, con la misma cuenta que su PDF y que la lista de Logística.
  const sinLineas = (data ?? []).flatMap((f) => (f.id && (f.aprobacion === 'RECHAZADA' || f.aprobacion === 'ANULADA') ? [f.id] : []))
  const guardado = new Map<string, number>()
  if (sinLineas.length > 0) {
    const { data: filas, error: errorGuardadas } = await supabase
      .from('ordenes_compra_materiales')
      .select('id, con_factura, lineas_rechazadas, lineas_anuladas')
      .in('id', sinLineas)
    if (errorGuardadas) throw new Error(`No se pudo leer el monto de las órdenes rechazadas o anuladas: ${errorGuardadas.message}`)
    for (const o of filas ?? []) {
      const lineas = lineasGuardadas(o.lineas_rechazadas ?? o.lineas_anuladas)
      if (lineas.length > 0) guardado.set(o.id, montosCompra(lineas, o.con_factura ?? true).total)
    }
  }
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
          total: guardado.get(f.id) ?? Number(f.total ?? 0),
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
