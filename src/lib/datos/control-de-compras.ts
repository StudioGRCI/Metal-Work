import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { esLlegada, type Llegada } from '@/lib/dominio/control-de-compras'
import { createClient } from '@/lib/supabase/server'

/**
 * Cómo va el material de una OC, contado por línea: POR_APROBAR (Gerencia no la
 * aprueba: no salió al proveedor), EN_CAMINO, POR_VALIDAR, OBSERVADO, PARCIAL
 * (entró una parte) y LLEGO (todo, menos lo devuelto). Lo que Logística dijo que
 * ya no llega cierra la OC: CERRADA si entró una parte, NO_LLEGO si no entró nada.
 * La OS no trae material.
 */
export type MaterialDeLaCompra = 'POR_APROBAR' | 'EN_CAMINO' | 'POR_VALIDAR' | 'OBSERVADO' | 'PARCIAL' | 'CERRADA' | 'NO_LLEGO' | 'LLEGO' | 'NO_APLICA'

/**
 * Una fila del CONTROL DE FACTURAS de Almacén (`control_de_compras_almacen`,
 * migraciones 20261126160000 y 20270128100000): una OC u OS del día en que se emitió, con lo que
 * Almacén recibió de ella y el comprobante que registró Contabilidad.
 */
export type FilaControlDeCompras = {
  tipo: 'OC' | 'OS'
  id: string
  /** El número de la casa; vacío en la OC de antes de la serie (se nombra con `nombreDeOc`). */
  numero: string | null
  referencia: string | null
  fecha: string
  descripcion: string | null
  proveedor: string | null
  /** El código interno, la OT, el área o «STOCK». */
  destino: string | null
  moneda: 'PEN' | 'USD'
  total: number | null
  peso_kg: number | null
  /** POR_APROBAR, APROBADA o NO_REQUERIDA (la rechazada y la anulada no salen). */
  aprobacion: string | null
  material: MaterialDeLaCompra
  material_en: string | null
  /** Los comprobantes que llegaron con la orden, con la forma del proveedor; vacío si ninguno. */
  facturas: string[]
  /** Cuándo llegó el último. */
  factura_recibida_en: string | null
  /** Cuándo Almacén la marcó de caja chica, sin comprobante; vacío si no lo es. */
  sin_comprobante_en: string | null
  guia_numero: string | null
  guia_recibida_en: string | null
  /** «Producto local o enviado»; vacío si no se anotó. */
  llegada: Llegada | null
  observacion: string | null
  /** Quién de Almacén la recibió, nombre y apellido. */
  recibio: string | null
  /**
   * Cuándo cambió por última vez lo que Almacén anotó, tal como lo da la base:
   * la pantalla lo devuelve al anotar para no pisar lo de otra pantalla.
   */
  recepcion_actualizada_en: string | null
  /** El comprobante de la OC que registró Contabilidad, o el que se adjuntó a la OS. */
  comprobante_registrado: string | null
  /** Las que anotó Almacén y no están entre las registradas (el mismo número aunque uno lleve ceros). */
  facturas_sin_registrar: string[]
}

const MATERIALES: MaterialDeLaCompra[] = ['POR_APROBAR', 'EN_CAMINO', 'POR_VALIDAR', 'OBSERVADO', 'PARCIAL', 'CERRADA', 'NO_LLEGO', 'LLEGO', 'NO_APLICA']

/** Ya no se espera material de ella: llegó, no va a llegar o es un servicio. */
export function yaNoEsperaMaterial(m: MaterialDeLaCompra): boolean {
  return m === 'LLEGO' || m === 'CERRADA' || m === 'NO_LLEGO' || m === 'NO_APLICA'
}

/** Almacén todavía no anotó el comprobante, y tampoco dijo que es de caja chica, sin comprobante. */
export function faltaElComprobante(f: FilaControlDeCompras): boolean {
  return f.facturas.length === 0 && f.sin_comprobante_en === null
}

/**
 * Lo que falta de una fila para cerrarla en el control: que llegue todo el
 * material (la OC; una parte, observado o por aprobar sigue pendiente) y que
 * Almacén reciba la factura, si la compra la lleva. De la que no llegó nada
 * tampoco se espera factura.
 */
export function faltaAlgo(f: FilaControlDeCompras): boolean {
  return (faltaElComprobante(f) && f.material !== 'NO_LLEGO') || !yaNoEsperaMaterial(f.material)
}

/**
 * El control entre dos días (de Lima, ambos incluidos); sin días, todo. Si no
 * se pudo leer, lanza: una lista vacía diría «no hubo compras».
 */
export async function controlDeCompras(desde: string | null, hasta: string | null): Promise<FilaControlDeCompras[]> {
  const supabase = await createClient()
  // Diez compras al día pasan de mil en tres meses, y Supabase corta en mil sin avisar.
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('control_de_compras_almacen', { p_desde: desde, p_hasta: hasta }),
    ['fecha.desc', 'tipo', 'id'],
  )
  if (error) throw new Error(`No se pudo leer el control de compras: ${error.message}`)
  // Como en el Excel: el día, y en el día las OC y después las OS, por número.
  const porNumero = new Intl.Collator('es', { numeric: true })
  return data
    .toSorted((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '') || (a.tipo ?? '').localeCompare(b.tipo ?? '') || porNumero.compare(a.numero ?? '', b.numero ?? ''))
    .flatMap((f) =>
    f.id && (f.tipo === 'OC' || f.tipo === 'OS')
      ? [
          {
            tipo: f.tipo,
            id: f.id,
            numero: f.numero,
            referencia: f.referencia,
            fecha: f.fecha ?? '',
            descripcion: f.descripcion,
            proveedor: f.proveedor,
            destino: f.destino,
            moneda: f.moneda === 'USD' ? 'USD' : 'PEN',
            total: f.total == null ? null : Number(f.total),
            peso_kg: f.peso_kg == null ? null : Number(f.peso_kg),
            aprobacion: f.aprobacion,
            material: MATERIALES.includes(f.material as MaterialDeLaCompra) ? (f.material as MaterialDeLaCompra) : 'EN_CAMINO',
            material_en: f.material_en,
            facturas: f.facturas ?? [],
            factura_recibida_en: f.factura_recibida_en,
            sin_comprobante_en: f.sin_comprobante_en,
            guia_numero: f.guia_numero,
            guia_recibida_en: f.guia_recibida_en,
            llegada: esLlegada(f.llegada) ? f.llegada : null,
            observacion: f.observacion,
            recibio: f.recibio,
            recepcion_actualizada_en: f.recepcion_actualizada_en,
            comprobante_registrado: f.comprobante_registrado,
            facturas_sin_registrar: f.facturas_sin_registrar ?? [],
          },
        ]
      : [],
  )
}

/** Una línea con algo por recibir en el Control de compras. */
export type LineaPorRecibir = {
  linea: string
  descripcion: string
  unidad: string | null
  comprada: number
  pendiente: number
  /** La OC ya se entregó a Almacén, por el conductor o por aquí, y llegó incompleta: lo que falta entra sin motivo. */
  yaRecibida: boolean
}

/**
 * Lo que Almacén puede recibir hoy en el Control de compras, por OC
 * (`lineas_por_recibir_sin_entrega`): lo que llegó sin que Logística marcara la
 * entrega (regla 18) y lo que falta de una compra que llegó incompleta, la haya
 * traído el conductor o no. Si no se pudo leer, `null` y se anota en el
 * registro: la pantalla sigue sin ofrecer recibir.
 */
export async function lineasPorRecibirSinEntrega(): Promise<Map<string, LineaPorRecibir[]> | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('lineas_por_recibir_sin_entrega')
  if (error) {
    console.error(`No se pudo leer lo que Almacén puede recibir en el Control de compras: ${error.message}`)
    return null
  }
  const porCompra = new Map<string, LineaPorRecibir[]>()
  for (const f of data ?? []) {
    if (!f.orden_compra_id || !f.linea) continue
    const lista = porCompra.get(f.orden_compra_id) ?? []
    lista.push({
      linea: f.linea,
      descripcion: f.descripcion ?? 'Material sin nombre',
      unidad: f.unidad,
      comprada: Number(f.comprada ?? 0),
      pendiente: Number(f.pendiente ?? 0),
      yaRecibida: f.ya_recibida === true,
    })
    porCompra.set(f.orden_compra_id, lista)
  }
  return porCompra
}
