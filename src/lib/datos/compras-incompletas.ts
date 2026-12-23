import 'server-only'

import type { LineaDeCompra } from '@/lib/dominio/compra-materiales'
import { createClient } from '@/lib/supabase/server'

/** Un material que falta de una compra que ya empezó a llegar (`compras_que_llegaron_incompletas`). */
export type LoQueFaltaDeLaCompra = {
  linea: string
  compraId: string
  compra: string
  proveedor: string
  material: string
  unidad: string | null
  comprado: number
  falta: number
  /** Los requerimientos que lo esperan o, sin ellos, el código interno o la OT; `null` en lo que se compró para el almacén. */
  para: string | null
  /** `para` son requerimientos. */
  deRequerimiento: boolean
  /** De esos, los que no se entregaron: lo que les falte vuelve a «por comprar». */
  porComprar: string | null
  /** Lo que anotó Almacén al recibirla. */
  notaAlmacen: string | null
  /** Lo último que entró de esa OC; `null` si Almacén la validó en cero. */
  ultimaLlegada: string | null
}

/**
 * Lo que falta de las compras que llegaron incompletas, para que Logística lo
 * siga o diga que ya no llega (migración 20270122100500). Si la base no
 * contesta, `null`: la lista de órdenes sale igual y la pantalla lo dice.
 */
export async function comprasIncompletas(): Promise<LoQueFaltaDeLaCompra[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('compras_que_llegaron_incompletas')
  if (error) {
    console.error(`No se pudo leer lo que falta de las compras incompletas: ${error.message}`)
    return null
  }
  return (data ?? []).flatMap((f) =>
    f.linea && f.orden_compra_id
      ? [
          {
            linea: f.linea,
            compraId: f.orden_compra_id,
            compra: f.compra ?? 'OC sin número',
            proveedor: f.proveedor ?? 'Sin proveedor',
            material: f.material ?? 'Material sin nombre',
            unidad: f.unidad,
            comprado: Number(f.comprado ?? 0),
            falta: Number(f.falta ?? 0),
            para: f.para,
            deRequerimiento: f.de_requerimiento === true,
            porComprar: f.por_comprar,
            notaAlmacen: f.nota_almacen,
            ultimaLlegada: f.ultima_llegada,
          },
        ]
      : [],
  )
}

/** Lo que Logística dijo que ya no llega de una OC: queda como evidencia en su fila. `vale` es su línea, para `montosCompra`. */
export type NoLlego = { linea: string; material: string; unidad: string | null; comprado: number; cantidad: number; motivo: string; en: string; por: string | null; vale: LineaDeCompra; oc: LaOcQueNoLlegoEntera }

/** De la OC entera, y solo para quien ve los documentos de pago. */
export type LaOcQueNoLlegoEntera = {
  /** Va con boleta: lo que Almacén le devolvió al proveedor y no repone. Tampoco se paga. */
  devuelto: number
  /** Lo que suman sus facturas y boletas, sin sus notas por lo que no llegó. Nulo si una factura lleva otra OC: no se sabe cuánto es de esta. */
  facturado: number | null
  /** Lo facturado pasa, o puede pasar, de lo que sí llegó. */
  facturadoPasa: boolean
  /** Con factura y pagada a cuenta: lo que sobra de ese pago, que descuenta la próxima factura del proveedor. */
  sobraACuenta: number
  /** De ese pago, lo que ya descontó la factura de otra compra suya. */
  tomadoPorOtras: number
  /** De lo que sí llegó, lo que ya se pagó por su propia factura, aparte de ese pago. */
  pagadoPorSuFactura: number
}

/**
 * Lo que ya no llega de esas OC, por OC. Sale de una función y no de la línea de
 * la compra: Costos ve la OC en Tesorería pero no sus líneas, y la tabla le
 * contestaba vacío sin error.
 */
export async function loQueNoLlego(ids: readonly string[]): Promise<Map<string, NoLlego[]>> {
  const porCompra = new Map<string, NoLlego[]>()
  if (ids.length === 0) return porCompra
  const supabase = await createClient()
  const tandas: string[][] = []
  for (let i = 0; i < ids.length; i += 150) tandas.push(ids.slice(i, i + 150))
  const respuestas = await Promise.all(
    tandas.map((t) =>
      supabase.rpc('lo_que_no_llego_de_las_compras', { p_compras: t }),
    ),
  )
  for (const { data, error } of respuestas) {
    if (error) throw new Error(`No se pudo leer lo que ya no llega de las compras: ${error.message}`)
    for (const d of data ?? []) {
      if (!d.linea || !d.orden_compra_id) continue
      porCompra.set(d.orden_compra_id, [
        ...(porCompra.get(d.orden_compra_id) ?? []),
        {
          linea: d.linea,
          material: d.material ?? 'Material sin catálogo',
          unidad: d.unidad,
          comprado: Number(d.comprado),
          cantidad: Number(d.cantidad),
          motivo: d.motivo ?? '',
          en: d.en ?? '',
          vale: { cantidad: Number(d.cantidad), precio: d.precio_con_igv ?? d.precio_unitario, conIgv: d.precio_con_igv != null },
          por: d.por,
          oc: { devuelto: Number(d.devuelto ?? 0), facturado: d.facturado === null ? null : Number(d.facturado), facturadoPasa: d.facturado_pasa === true, sobraACuenta: Number(d.sobra_a_cuenta ?? 0), tomadoPorOtras: Number(d.tomado_por_otras ?? 0), pagadoPorSuFactura: Number(d.pagado_por_su_factura ?? 0) },
        },
      ])
    }
  }
  return porCompra
}
