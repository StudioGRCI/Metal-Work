import { devueltaEntera } from '@/lib/dominio/pago-de-boleta'

type Factura = { id: string | null; moneda: string | null; total: number | null; saldo: number | null; fecha_vencimiento: string | null }
type Boleta = {
  moneda: string | null
  total: number | null
  pagado: number | null
  devuelto: number | null
  cancelada: boolean | null
  vence: string | null
  factura: string | null
  comprobante_en_camino: string | null
  de_mas: number | null
  otra_moneda: boolean | null
}
type Parte = { moneda: string | null; monto: number | null; saldo: number | null; vence: string | null }

/** Lo que le pide a Tesorería algo que no es pagar: lo pagado de más, o la factura en otra moneda que espera lo pagado por la boleta. */
export function pideAlgo(b: Pick<Boleta, 'de_mas' | 'otra_moneda'>): boolean {
  return Number(b.de_mas ?? 0) > 0 || Boolean(b.otra_moneda)
}

/** Lo que le falta pagar a una OC con boleta, sobre lo neto (lo pagado menos lo devuelto); una cancelada «a cuenta» ya no debe nada. */
export function saldoDeLaBoleta(b: Pick<Boleta, 'cancelada' | 'total' | 'pagado'>): number {
  return b.cancelada ? 0 : Math.max(Number(b.total ?? 0) - Number(b.pagado ?? 0), 0)
}

/**
 * Lo que Tesorería debe pagar hoy, en un solo cálculo para Cuentas por pagar y
 * para su cifra del Dashboard: cada una lo contaba por su lado y daban dos
 * montos distintos, sin la boleta vencida en el del Dashboard.
 *
 * No suma lo que todavía no se puede pagar. De las facturas, `noSePagan`: la que
 * espera a Contabilidad pudo pagarse fuera, y la trabada por su OC espera a
 * Gerencia. De las OC con boleta, la que espera su comprobante o ya tiene su
 * factura (se paga por ella) y la que el proveedor devolvió entera.
 */
export function loQueSeDebe<F extends Factura, B extends Boleta, P extends Parte>({
  facturas,
  boletas,
  partes,
  noSePagan,
  hoy,
}: {
  facturas: readonly F[]
  boletas: readonly B[]
  partes: readonly P[]
  noSePagan: { has: (id: string) => boolean }
  hoy: string
}) {
  const deFacturas = facturas.filter((f) => Number(f.saldo ?? 0) > 0 && !(f.id && noSePagan.has(f.id)))
  const deBoletas = boletas.filter((b) => (!b.cancelada || pideAlgo(b)) && !b.comprobante_en_camino && !b.factura && !devueltaEntera(b))
  const dePartes = partes.filter((x) => Number(x.saldo ?? 0) > 0)
  const documentos = [
    ...deFacturas.map((f) => ({ moneda: f.moneda, total: Number(f.total ?? 0), monto: Number(f.saldo ?? 0), vence: f.fecha_vencimiento })),
    ...deBoletas.map((b) => ({ moneda: b.moneda, total: Number(b.total ?? 0), monto: saldoDeLaBoleta(b), vence: b.vence })),
    ...dePartes.map((x) => ({ moneda: x.moneda, total: Number(x.monto ?? 0), monto: Number(x.saldo ?? 0), vence: x.vence })),
  ]
  return {
    facturas: deFacturas,
    boletas: deBoletas,
    partes: dePartes,
    documentos,
    vencidos: documentos.filter((d) => d.vence && d.vence < hoy && d.monto > 0).length,
  }
}
