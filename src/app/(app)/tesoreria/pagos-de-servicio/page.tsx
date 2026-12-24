import { FileText, Wrench } from 'lucide-react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { LoQueFaltaDeLaFila } from '@/components/finanzas/lo-que-falta'
import { ParaPagar } from '@/components/finanzas/para-pagar'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cajaDeLosPagos, cuentasParaPagar, type CajaDelPago } from '@/lib/datos/caja'
import { serviciosPorPagar, type ServicioPorPagar } from '@/lib/datos/facturacion'
import { AdjuntarDocumentoServicio } from '@/app/(app)/compras/servicios/documentos-servicio'
import { etiquetaDocumentoServicio } from '@/lib/dominio/adquisiciones'
import type { CuentaParaPagar } from '@/lib/dominio/caja'
import { cambioDeLaVispera, diaDelCambio, faltaDelServicio, resumenDetraccion } from '@/lib/dominio/detraccion'
import { faltaDelServicio as queLeFaltaAlServicio } from '@/lib/dominio/lo-que-falta'
import { elQueCerroContandoEste, resumenPorMoneda } from '@/lib/dominio/finanzas'
import { ESTADO_SERVICIO } from '@/lib/dominio/logistica'
import { esCuentaDeDetracciones } from '@/lib/dominio/proveedores'
import { fecha, hoyLima, moneda, parteDe, porcentaje } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AnularPagoServicio, PagarServicio } from '../formularios'
import { codigoMoneda } from '../vencimiento'

export const metadata = { title: 'Pagos de servicio' }

/**
 * Los trabajos de terceros —arenado, torno, pintura— que Logística encargó con
 * su orden de servicio y Gerencia aprobó (migración 20261015120000). Tesorería
 * los paga contra la factura del proveedor, con el voucher; primero los que ya
 * volvieron conformes. Lo que se debe es el total, con IGV si la OS lo lleva; si lleva
 * detracción, esa parte se deposita en el Banco de la Nación y al proveedor se le
 * paga el resto (20261015141000). Cuánto falta de cada parte lo da la base
 * (`saldos_de_servicios`, migración 20261026100000).
 * Al pagar se ven la factura y el contrato que adjuntó Logística a la OS y las
 * cuentas del proveedor; si la factura llega a Tesorería, la adjunta aquí
 * (migración 20261020210000).
 */
export default async function PaginaPagosDeServicio() {
  const perfil = await exigirPermiso(['tesoreria.pagar_servicios', 'tesoreria.ver_documentos'])
  // Paga quien lleva la caja: el pago sale de una de sus cuentas (la base pide los dos permisos).
  const paga = puede(perfil, 'tesoreria.pagar_servicios') && puede(perfil, 'tesoreria.caja')
  const adjunta = puede(perfil, 'tesoreria.pagar_servicios')
  const verCuentas = puede(perfil, 'proveedores.ver_cuentas')
  const [servicios, cuentasCaja] = await Promise.all([
    serviciosPorPagar(verCuentas),
    // La cuenta de la que sale cada pago: la caja diaria se mueve sola (20261019100000).
    paga ? cuentasParaPagar() : Promise.resolve([]),
  ])
  // Para quien lleva la caja, de qué cuenta salió cada pago.
  const cajas = puede(perfil, 'tesoreria.caja')
    ? await cajaDeLosPagos('PAGO_ORDEN_SERVICIO', servicios.flatMap((s) => s.pagos.map((p) => p.id)))
    : undefined
  const hoy = hoyLima()
  const porPagar = servicios
    .filter((s) => !s.cancelada)
    .sort((a, b) => Number(b.estado === 'CONFORME') - Number(a.estado === 'CONFORME'))
  const pagados = servicios.filter((s) => s.cancelada)
  const conformes = porPagar.filter((s) => s.estado === 'CONFORME').length
  const resumen = resumenPorMoneda(porPagar.map((s) => ({ moneda: s.moneda, monto: faltaDelServicio(s.saldo) })), ['orden', 'órdenes'])

  return (
    <AvisoDeLaCaja>
      <EncabezadoPagina
        titulo="Pagos de servicio"
        descripcion={resumen && `Por pagar: ${resumen}${conformes > 0 ? ` · ${conformes === 1 ? 'una conforme' : `${conformes} conformes`}` : ''}.`}
        ayuda="Las órdenes de servicio que aprobó Gerencia: paga cada una al proveedor con su voucher. Primero las que ya volvieron conformes."
      />
      <IrALaTarjetaDelAviso siNoEsta="El servicio del aviso ya no está en esta lista: se anuló o dejó de esperar pago." />

      <Tarjeta>
        <TarjetaCabecera titulo="Por pagar" ayuda="Una orden a cuenta sigue aquí hasta que registres el pago que la cancela. La detracción se deposita en la cuenta del proveedor en el Banco de la Nación, no en las otras." />
        <TarjetaCuerpo className="space-y-3">
          {porPagar.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center">
              <span className="rounded-full bg-acento-suave p-3 text-acento">
                <Wrench aria-hidden className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-texto">No hay servicios por pagar</p>
              <p className="mt-1 max-w-lg text-sm text-texto-suave">
                Aparecen cuando Gerencia aprueba una orden de servicio de Logística. Lo normal es pagarla cuando Logística la marca conforme.
              </p>
            </div>
          ) : (
            porPagar.map((s) => <Servicio key={s.id} servicio={s} paga={paga} adjunta={adjunta} verCuentas={verCuentas} hoy={hoy} cuentasCaja={cuentasCaja} cajas={cajas} />)
          )}
        </TarjetaCuerpo>
      </Tarjeta>

      {pagados.length > 0 && (
        <SeccionDesplegable titulo={`Pagados (${pagados.length})`} className="mt-5">
          <div className="space-y-3">
            {pagados.map((s) => (
              <Servicio key={s.id} servicio={s} paga={paga} adjunta={adjunta} verCuentas={verCuentas} hoy={hoy} cuentasCaja={cuentasCaja} cajas={cajas} />
            ))}
          </div>
        </SeccionDesplegable>
      )}
    </AvisoDeLaCaja>
  )
}

/** «S/ 142.00 del 12/12/2026»: el pago que dejó pagada la orden contando este, que se anula antes. */
function pagoPrimero(s: ServicioPorPagar, p: ServicioPorPagar['pagos'][number]): string | undefined {
  const c = elQueCerroContandoEste(s.pagos, p)
  return c ? `${moneda(c.monto, codigoMoneda(c.moneda))} del ${fecha(c.fecha_pago)}` : undefined
}

function Servicio({
  servicio: s,
  paga,
  adjunta,
  verCuentas,
  hoy,
  cuentasCaja,
  cajas,
}: {
  servicio: ServicioPorPagar
  paga: boolean
  adjunta: boolean
  verCuentas: boolean
  hoy: string
  cuentasCaja: CuentaParaPagar[]
  cajas: Map<string, CajaDelPago> | undefined
}) {
  const m = codigoMoneda(s.moneda)
  const saldo = s.saldo
  const pagado = saldo.pagadoProveedor > 0 || saldo.pagadoDetraccion > 0
  const conDetraccion = saldo.detraccion > 0
  // Pagada entera a cuenta: un pago más no la cancela, se rehace el último.
  const todoPagado = !s.cancelada && pagado && saldo.saldoProveedor <= 0 && saldo.saldoDetraccion <= 0
  // En dólares, con detracción y sin su monto en soles: no se sabe cuánto va al Banco de la Nación.
  // La base no la deja cancelar, y un pago a cuenta por el saldo le pagaría al proveedor también la
  // detracción: no se ofrece pagar hasta que la OS tenga su monto en soles (auditoría del 2026-11-26).
  const sinTipoDeCambio = Boolean(s.detraccion.afecta) && s.detraccion.total_con_igv_pen === null
  const estado = ESTADO_SERVICIO[s.estado ?? ''] ?? { etiqueta: s.estado ?? '—', tono: 'neutro' as const }
  const detraccion = resumenDetraccion(s.detraccion)
  // La factura y el contrato de la OS, con las cuentas del proveedor: lo que se mira para pagar.
  const documentos = s.documentos.map((d) => ({ clave: d.id, etiqueta: etiquetaDocumentoServicio(d), url: d.url }))
  const comprobante = s.documentos.some((d) => d.tipo === 'FACTURA' || d.tipo === 'BOLETA' || d.tipo === 'RECIBO')
  // La detracción va a su cuenta del Banco de la Nación: al elegirla, solo esa.
  const cuentasDetraccion = s.cuentas.filter((c) => esCuentaDeDetracciones(c.banco))
  // Al proveedor se le paga a sus otras cuentas: la del Banco de la Nación es solo para la detracción.
  const cuentasDelPago = s.cuentas.filter((c) => !esCuentaDeDetracciones(c.banco))
  const sinCuentas = verCuentas
    ? cuentasDetraccion.length > 0
      ? 'El proveedor no tiene cuentas activas para el pago en Proveedores (la del Banco de la Nación es solo para la detracción): pídeselas a Logística.'
      : 'El proveedor no tiene cuentas activas en Proveedores: pídeselas a Logística.'
    : null
  const sinCuentaDetraccion = verCuentas ? 'El proveedor no tiene su cuenta del Banco de la Nación en Proveedores: pídesela a Logística.' : null
  return (
    <article className="rounded-[var(--radius-base)] border border-borde p-3" data-servicio={s.numero ?? undefined} data-fila-de={[s.id, ...s.documentos.map((d) => d.id)].join(' ')}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        {/* Con un texto largo, el total sigue en su columna de la derecha. */}
        <div className="min-w-0 sm:flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium tabular text-texto">{s.numero}</span>
            <Insignia tono={s.cancelada ? 'exito' : estado.tono}>{s.cancelada ? 'Pagada' : estado.etiqueta}</Insignia>
            {!s.cancelada && pagado && <Insignia tono="aviso">Pagada en parte</Insignia>}
            <Insignia tono={detraccion.tono}>{detraccion.texto}</Insignia>
          </p>
          <p className="mt-0.5 text-sm text-texto">
            {s.proveedor}
            {s.proveedor_documento && <span className="text-texto-suave"> · RUC {s.proveedor_documento}</span>}
          </p>
          <p className="text-xs text-texto-suave">
            {s.descripcion}
            {' · '}
            {s.condicion_pago === 'CREDITO' ? `crédito a ${s.dias_credito} días` : 'contado'}
            {s.conformidad_en && ` · conforme el ${fecha(s.conformidad_en)}`}
            {s.codigo_interno && ` · código ${s.codigo_interno}`}
          </p>
          {!s.detraccion.lleva_igv && detraccion.detalle && <p className="text-xs text-texto-suave">{detraccion.detalle}</p>}
          {conDetraccion && !s.cancelada && (
            <p className="text-xs text-texto-suave">
              {/* El detalle ya dice cuánto va al proveedor y qué parte es, en soles; en dólares se repite en su moneda, que es la del voucher. */}
              Detracción {detraccion.detalle}.
              {m !== 'PEN' && saldo.alProveedor > 0 && ` Al proveedor se le pagan ${moneda(saldo.alProveedor, m)}.`}
            </p>
          )}
        </div>
        {/* En el teléfono baja bajo el proveedor, alineada a la izquierda como el resto, y se
            ajusta al ancho: sin encogerse, «· 100 % de lo que va a él» salía de la tarjeta. */}
        <div className="min-w-0 sm:shrink-0 sm:text-right">
          {/* Primero lo que falta, que es lo que se paga; el total con IGV, debajo. */}
          {!s.cancelada && saldo.saldoProveedor > 0 && (
            <p className="text-sm font-semibold text-texto">
              Falta <span className="tabular">{moneda(saldo.saldoProveedor, m)}</span> <span className="font-normal">al proveedor</span>
              {saldo.pagadoProveedor > 0 && parteDe(saldo.saldoProveedor, saldo.alProveedor) !== null && (
                <span className="tabular font-normal text-texto-suave"> · {porcentaje(parteDe(saldo.saldoProveedor, saldo.alProveedor))} de lo que va a él</span>
              )}
            </p>
          )}
          {!s.cancelada && saldo.saldoDetraccion > 0 && (
            <p className="text-sm text-texto">
              {saldo.saldoProveedor > 0 ? 'y ' : 'Falta '}
              <span className="tabular font-semibold">{moneda(saldo.saldoDetraccion)}</span> de detracción
              {saldo.pagadoDetraccion > 0 && parteDe(saldo.saldoDetraccion, saldo.detraccion) !== null && (
                <span className="tabular text-texto-suave"> · {porcentaje(parteDe(saldo.saldoDetraccion, saldo.detraccion))} de ella</span>
              )}
            </p>
          )}
          <p className="text-xs text-texto-suave">
            Total <span className="tabular">{moneda(saldo.total, m)}</span>
            {s.detraccion.lleva_igv ? ' con IGV' : ', no lleva IGV'}
          </p>
          {saldo.pagadoProveedor > 0 && (
            <p className="tabular text-xs text-texto-suave">
              Pagado al proveedor {moneda(saldo.pagadoProveedor, m)}
              {parteDe(saldo.pagadoProveedor, saldo.alProveedor) !== null && ` · ${porcentaje(parteDe(saldo.pagadoProveedor, saldo.alProveedor))} de lo que va a él`}
            </p>
          )}
          {saldo.pagadoDetraccion > 0 && (
            <p className="tabular text-xs text-texto-suave">
              Detracción depositada {moneda(saldo.pagadoDetraccion)}
              {parteDe(saldo.pagadoDetraccion, saldo.detraccion) !== null && ` · ${porcentaje(parteDe(saldo.pagadoDetraccion, saldo.detraccion))} de ella`}
            </p>
          )}
        </div>
      </div>

      <div className="mt-2 space-y-2">
        {/* Qué le falta y de quién (plan 11.2): la OS ya la aprobó Gerencia, o no saldría aquí. */}
        <LoQueFaltaDeLaFila
          mias={paga ? ['Tesorería'] : []}
          falta={queLeFaltaAlServicio({
            cancelada: Boolean(s.cancelada),
            conComprobante: comprobante,
            llevaIgv: s.detraccion.lleva_igv,
            conforme: s.estado === 'CONFORME',
            todoPagado,
            saldoProveedor: saldo.saldoProveedor,
            saldoDetraccion: saldo.saldoDetraccion,
            detraccionSinDefinir: s.detraccion.afecta === null,
            sinTipoDeCambio,
            cambioDel: diaDelCambio(s.detraccion),
            cambioSinFactura: Boolean(s.detraccion.afecta) && s.detraccion.origen_del_cambio === 'SIN_FACTURA',
            facturaSinFecha: Boolean(s.detraccion.afecta) && s.detraccion.origen_del_cambio === 'FACTURA_SIN_FECHA',
            // Solo si el cambio de ese día todavía puede llegar: el de un sábado o un feriado no llega.
            cambioDeLaVispera: s.detraccion.afecta && s.detraccion.espera_el_cambio ? cambioDeLaVispera(s.detraccion) : null,
          })}
        />
        <ParaPagar documentos={documentos} cuentas={s.cancelada ? [] : cuentasDelPago} monedaDocumento={m} sinCuentas={s.cancelada ? null : sinCuentas} />
        {/* El pago, encima de los pagos anteriores como en Cuentas por pagar y por cobrar. */}
        {s.id && !s.cancelada && ((paga && !todoPagado && !sinTipoDeCambio) || adjunta) && (
          <div className="flex flex-wrap items-center gap-2">
            {paga && !todoPagado && !sinTipoDeCambio && (
              <PagarServicio
                // Lleno solo en la conforme, que es la que le toca: con las cinco llenas no se veía cuál.
                principal={s.estado === 'CONFORME'}
                ordenServicioId={s.id}
                numero={s.numero ?? 'orden de servicio'}
                proveedor={s.proveedor ?? 'Proveedor'}
                hoy={hoy}
                saldo={saldo}
                llevaIgv={s.detraccion.lleva_igv}
                codigoMoneda={m}
                cuentas={cuentasCaja}
                paraPagar={<ParaPagar documentos={documentos} cuentas={cuentasDelPago} monedaDocumento={m} sinCuentas={sinCuentas} />}
                paraLaDetraccion={
                  conDetraccion ? (
                    <ParaPagar documentos={documentos} cuentas={cuentasDetraccion} monedaDocumento="PEN" sinCuentas={sinCuentaDetraccion} />
                  ) : undefined
                }
              />
            )}
            {adjunta && <AdjuntarDocumentoServicio ordenServicioId={s.id} numero={s.numero ?? 'orden de servicio'} enOtraMoneda={m !== 'PEN'} />}
          </div>
        )}
      </div>
      {s.pagos.length > 0 && (
        <ol className="mt-2 space-y-1.5 border-t border-borde pt-2">
          {s.pagos.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="text-texto-suave">
                <span className={p.anulado_en ? 'line-through' : undefined}>
                  {p.destino === 'DETRACCION' ? 'Detracción del' : 'Pago del'} {fecha(p.fecha_pago)} ·{' '}
                  <span className="tabular text-texto">{moneda(p.monto, codigoMoneda(p.moneda))}</span>
                  {p.cancela ? ' · cancela la orden' : ' · a cuenta'}
                  {p.operacion && ` · op. ${p.operacion}`}
                  {p.comprobante_proveedor && ` · comprobante ${p.comprobante_proveedor}`}
                </span>
                {/* Fuera del tachado: que su egreso también se anuló es lo que se tiene que leer. */}
                <CajaDeLaLinea cajas={cajas} id={p.id} tipo="pago" monedaDocumento={codigoMoneda(p.moneda)} />
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {p.anulado_en && <span className="text-peligro">Anulado: {p.motivo_anulacion}</span>}
                {p.url && (
                  <a href={p.url} target="_blank" rel="noreferrer" data-visor-nombre={`Voucher del pago del ${fecha(p.fecha_pago)}`} className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0">
                    <FileText aria-hidden className="size-3.5" />
                    Voucher
                  </a>
                )}
                {paga && !p.anulado_en && <AnularPagoServicio pagoId={p.id} etiqueta={`el pago del ${fecha(p.fecha_pago)} por ${moneda(p.monto, codigoMoneda(p.moneda))}`} primero={pagoPrimero(s, p)} />}
              </span>
            </li>
          ))}
        </ol>
      )}

    </article>
  )
}
