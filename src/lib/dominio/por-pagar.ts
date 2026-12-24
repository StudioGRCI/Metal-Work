import { montosCompra } from '@/lib/dominio/compra-materiales'
import { cobraLoQueNoLlego } from '@/lib/dominio/finanzas'
import { devueltaEntera } from '@/lib/dominio/pago-de-boleta'

type Factura = { id: string | null; moneda: string | null; total: number | null; saldo: number | null; fecha_vencimiento: string | null; control?: Parameters<typeof cobraLoQueNoLlego>[0] }
type Boleta = {
  /** De `conLoQueSePaga`: su total sin lo que ya no llega ni lo devuelto. */
  sePaga: number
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

const redondear = (n: number) => Math.round(n * 100) / 100

/** Lo que se paga de una OC con boleta, y de dónde sale. */
export type LoQueSePaga = { llego: number; sePaga: number; valeLoQueNoLlego: number; valeLoDevuelto: number }

/**
 * La OC con boleta con lo que se paga de ella: su total sin lo que Logística dijo
 * que ya no llega, a su precio en la OC, ni lo que se le devolvió y no repone (la
 * cuenta de `lo_que_se_debe_de_la_compra`). Lo que falta facturar es con lo devuelto:
 * eso lo baja su nota de crédito (`llego`, `lo_que_se_paga_de_la_compra`).
 */
export function conLoQueSePaga<B extends { total: number | null }>(
  b: B,
  noLlego: readonly { vale: Parameters<typeof montosCompra>[0][number]; oc: { devuelto: number } }[] | undefined,
): B & LoQueSePaga {
  const vale = noLlego ? montosCompra(noLlego.map((n) => n.vale), false).total : 0
  const llego = Math.max(redondear(Number(b.total ?? 0) - vale), 0)
  const devuelto = Math.min(noLlego?.[0]?.oc.devuelto ?? 0, llego)
  return { ...b, llego, sePaga: redondear(llego - devuelto), valeLoQueNoLlego: vale, valeLoDevuelto: devuelto }
}

/**
 * Lo que le falta pagar a una OC con boleta, sobre lo neto (lo pagado menos lo devuelto) y sin lo que ya no llega;
 * una cancelada «a cuenta» ya no debe nada.
 */
export function saldoDeLaBoleta(b: Pick<Boleta, 'cancelada' | 'sePaga' | 'pagado'>): number {
  return b.cancelada ? 0 : Math.max(redondear(b.sePaga - Number(b.pagado ?? 0)), 0)
}

/** Lo que se paga hoy de una factura: su saldo sin lo que cobra y no llegó, que lo baja la nota de crédito. */
export function sePagaDeLaFactura(f: Pick<Factura, 'saldo' | 'control'>): number {
  return Math.max(redondear(Number(f.saldo ?? 0) - cobraLoQueNoLlego(f.control)), 0)
}

/**
 * Lo que Tesorería debe pagar hoy, en un solo cálculo para Cuentas por pagar y
 * para su cifra del Dashboard: cada una lo contaba por su lado y daban dos
 * montos distintos, sin la boleta vencida en el del Dashboard.
 *
 * No suma lo que todavía no se puede pagar. De las facturas, `noSePagan`: la que
 * espera a Contabilidad pudo pagarse fuera, y la trabada por su OC espera a
 * Gerencia. De las OC con boleta, la que espera su comprobante o ya tiene su
 * factura (se paga por ella) y la que el proveedor devolvió entera. Ni lo que
 * Logística dijo que ya no llega: la factura que solo cobra eso espera su nota.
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
  const deFacturas = facturas.filter((f) => sePagaDeLaFactura(f) > 0 && !(f.id && noSePagan.has(f.id)))
  const deBoletas = boletas.filter((b) => (!b.cancelada || pideAlgo(b)) && !b.comprobante_en_camino && !b.factura && !devueltaEntera(b))
  const dePartes = partes.filter((x) => Number(x.saldo ?? 0) > 0)
  const documentos = [
    ...deFacturas.map((f) => ({ moneda: f.moneda, total: Number(f.total ?? 0) - cobraLoQueNoLlego(f.control), monto: sePagaDeLaFactura(f), vence: f.fecha_vencimiento })),
    ...deBoletas.map((b) => ({ moneda: b.moneda, total: b.sePaga, monto: saldoDeLaBoleta(b), vence: b.vence })),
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
