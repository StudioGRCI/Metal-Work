import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { PagoEnEfectivo } from '@/components/finanzas/pago-en-efectivo'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import type { CajaDelPago } from '@/lib/datos/caja'
import type { CuentaParaElRxh, ReciboRxh } from '@/lib/datos/rxh-personal'
import type { CuentaParaPagar } from '@/lib/dominio/caja'
import { cobraEnEfectivo } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, moneda, porcentajeCorto } from '@/lib/format'

import { EnlaceArchivo } from '../../subcontratos/enlace-archivo'
import { AnularPagoRxhPersonal, PagarRxhPersonal } from './controles-personal'

/**
 * Los recibos por honorarios del personal de la casa que Gerencia aprobó
 * (pedido 14): Tesorería paga el neto a la cuenta de la persona y adjunta el
 * voucher. La política le deja ver solo los aprobados; la cuenta, solo de los
 * que están por pagar (`rxh_personal_cuentas_por_pagar`).
 */
export function RecibosDelPersonal({
  recibos,
  ver,
  params,
  paga,
  hoy,
  cuentasCaja,
  cuentasDelPersonal,
  cajas,
}: {
  recibos: ReciboRxh[]
  ver: 'por-pagar' | 'pagados'
  params: Record<string, string | undefined>
  paga: boolean
  hoy: string
  cuentasCaja: CuentaParaPagar[]
  /** `undefined` si no se pudieron leer. */
  cuentasDelPersonal: Map<string, CuentaParaElRxh> | undefined
  cajas: Map<string, CajaDelPago> | undefined
}) {
  const vigentes = recibos.filter((r) => !r.anulado_en && r.estado === 'APROBADO')
  const porPagar = vigentes.filter((r) => !r.pago).sort((a, b) => a.fecha_emision.localeCompare(b.fecha_emision))
  const pagados = vigentes
    .filter((r) => r.pago)
    .sort((a, b) => (b.pago?.fecha_pago ?? '').localeCompare(a.pago?.fecha_pago ?? '') || b.creado_en.localeCompare(a.creado_en))
  const lista = ver === 'pagados' ? pagados : porPagar
  return (
    <>
      <PastillaFiltro
        ruta="/tesoreria/recibos-por-honorarios"
        clave="ver"
        etiqueta="Qué ver"
        opciones={[
          { valor: null, etiqueta: `Por pagar (${porPagar.length})` },
          { valor: 'pagados', etiqueta: `Pagados (${pagados.length})` },
        ]}
        params={params}
        activo={ver === 'pagados' ? 'pagados' : null}
        className="mb-5"
      />
      <Tarjeta className="overflow-hidden" data-rxh-personal-tesoreria>
        {lista.length === 0 ? (
          <SinDatos
            enTabla={false}
            titulo={ver === 'pagados' ? 'Todavía no hay recibos del personal pagados' : 'No hay recibos del personal por pagar'}
            descripcion={
              ver === 'pagados'
                ? 'Cuando registres un pago con su voucher, aparece aquí.'
                : 'Cuando Gerencia apruebe un recibo que cargó RR. HH. (o Contabilidad), llega el aviso y aparece aquí.'
            }
          />
        ) : (
          <ul className="divide-y divide-borde">
            {lista.map((r) => (
              <Fila key={r.id} r={r} paga={paga} hoy={hoy} cuentasCaja={cuentasCaja} cuenta={cuentasDelPersonal ? (cuentasDelPersonal.get(r.id) ?? null) : undefined} cajas={cajas} />
            ))}
          </ul>
        )}
      </Tarjeta>
    </>
  )
}

function Fila({
  r,
  paga,
  hoy,
  cuentasCaja,
  cuenta,
  cajas,
}: {
  r: ReciboRxh
  paga: boolean
  hoy: string
  cuentasCaja: CuentaParaPagar[]
  /** `null` si no tiene; `undefined` si no se pudo leer. */
  cuenta: CuentaParaElRxh | null | undefined
  cajas: Map<string, CajaDelPago> | undefined
}) {
  const pago = r.pago
  const nombre = r.nombre
  return (
    <li className="space-y-2 px-4 py-3" data-rxh={r.numero} data-fila-de={r.id}>
      <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-texto">{nombre}</p>
          <p className="text-xs text-texto-suave">
            Recibo <span className="tabular text-texto">{r.numero}</span> del {fecha(r.fecha_emision)}
            <span className="tabular"> · RUC {r.ruc}</span>
            {r.persona.cargo && ` · ${r.persona.cargo}`}
          </p>
          <p className="text-xs text-texto-suave">
            Periodo del {fecha(r.periodo_desde)} al {fecha(r.periodo_hasta)}
            {r.concepto && ` · ${r.concepto}`}
          </p>
          {!pago && (
            <p className="mt-1 text-xs text-texto" data-cuenta>
              {cuenta && cobraEnEfectivo(cuenta.tipo_cuenta) ? (
                <PagoEnEfectivo />
              ) : cuenta ? (
                <>
                  {cuenta.banco}
                  {' · '}
                  <span className="tabular">{cuenta.numero_cuenta}</span>
                  {cuenta.cci && <span className="tabular text-texto-suave"> · CCI {cuenta.cci}</span>}
                </>
              ) : cuenta === undefined ? (
                <span className="text-aviso">No se pudo leer su cuenta: vuelve a cargar la pantalla.</span>
              ) : (
                <span className="text-aviso">Sin cuenta registrada: pídela a RR. HH.</span>
              )}
            </p>
          )}
        </div>
        <div className="sm:text-right">
          <p className="tabular text-base font-semibold text-texto">{moneda(r.monto_neto)}</p>
          <p className="text-xs text-texto-suave">
            bruto <span className="tabular">{moneda(r.monto_bruto)}</span>
            {r.retencion_porcentaje > 0 ? (
              <>
                {' '}
                − retención del {porcentajeCorto(r.retencion_porcentaje)} <span className="tabular">{moneda(r.retencion_monto)}</span>
              </>
            ) : (
              ' · sin retención'
            )}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {pago ? <Insignia tono="exito">Pagado el {fecha(pago.fecha_pago)}</Insignia> : <Insignia tono="aviso">Por pagar</Insignia>}
        <EnlaceArchivo enlace={r.enlace} texto="Recibo" de={`${r.numero} · ${nombre}`} />
        {pago && (
          <>
            <EnlaceArchivo enlace={pago.enlace} texto="Voucher" de={`${r.numero} · ${nombre}`} />
            {pago.operacion && <span className="tabular text-texto-suave">Op. {pago.operacion}</span>}
            {cajas && (
              <span className="text-texto-suave">
                <CajaDeLaLinea cajas={cajas} id={pago.id} tipo="pago" monedaDocumento="PEN" sola />
              </span>
            )}
          </>
        )}
        {paga && !pago && (
          <PagarRxhPersonal
            hoy={hoy}
            cuentas={cuentasCaja}
            recibo={{
              id: r.id,
              numero: r.numero,
              trabajadorId: r.trabajador_id,
              nombre,
              fechaEmision: r.fecha_emision,
              neto: r.monto_neto,
            }}
          />
        )}
        {paga && pago && <AnularPagoRxhPersonal pagoId={pago.id} trabajadorId={r.trabajador_id} numero={r.numero} persona={nombre} />}
      </div>
      {r.pagos
        .filter((p) => p.anulado_en)
        .map((p) => (
          <p key={p.id} className="text-xs text-texto-suave">
            Pago del {fecha(p.fecha_pago)} anulado por Tesorería el {fechaHora(p.anulado_en)}: {p.motivo_anulacion}
            <CajaDeLaLinea cajas={cajas} id={p.id} tipo="pago" monedaDocumento="PEN" />
          </p>
        ))}
    </li>
  )
}
