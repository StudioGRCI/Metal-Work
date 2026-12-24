import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import { cajaDeLosPagos, cuentasParaPagar, type CajaDelPago } from '@/lib/datos/caja'
import { cuentasParaLosRxh, recibosRxh, rxhPorPagar, type ReciboRxh } from '@/lib/datos/rxh-personal'
import { recibosParaTesoreria, type ReciboParaPagar } from '@/lib/datos/subcontratos'
import type { CuentaParaPagar } from '@/lib/dominio/caja'
import { esperaDeGerencia, llevaElTipoSubcontrato, rutaDelSubcontratoParaQuien, tipoDeSubcontrato } from '@/lib/dominio/subcontratos'
import { resumenPorMoneda } from '@/lib/dominio/finanzas'
import { fecha, fechaHora, hoyLima, moneda, porcentajeCorto } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { EnlaceArchivo } from '../../subcontratos/enlace-archivo'
import { AnularPago, PagarRecibo } from './controles'
import { RecibosDelPersonal } from './personal'

export const metadata = { title: 'Recibos por honorarios' }

/**
 * La bandeja de Tesorería: los recibos por honorarios que Administración subió
 * contra sus subcontratos. Tesorería paga el neto a la cuenta del
 * subcontratista y adjunta el voucher; Gerencia y Contabilidad lo consultan.
 */
export default async function PaginaRecibosPorHonorarios({ searchParams }: { searchParams: Promise<{ ver?: string; de?: string }> }) {
  // Los del personal de la casa (pedido 14) los paga Tesorería con `tesoreria.registrar_pagos`, el permiso de su política.
  const perfil = await exigirPermiso(['subcontratos.pagar', 'subcontratos.ver', 'subcontratos.gestionar', 'tesoreria.registrar_pagos'])
  const veSubcontratos = puede(perfil, ['subcontratos.pagar', 'subcontratos.ver', 'subcontratos.gestionar'])
  // Sin el atajo del administrador: la cuenta de la persona y el voucher solo se le abren a Tesorería.
  const vePersonal = Boolean(perfil?.permisos.includes('tesoreria.registrar_pagos'))
  const params = await searchParams
  const ver = params.ver === 'pagados' ? 'pagados' : 'por-pagar'
  const dePersonal = vePersonal && (params.de === 'personal' || !veSubcontratos)
  // Paga quien lleva la caja: el pago sale de una de sus cuentas (la base pide los dos permisos).
  const paga = dePersonal
    ? vePersonal && Boolean(perfil?.permisos.includes('tesoreria.caja'))
    : puede(perfil, 'subcontratos.pagar') && puede(perfil, 'tesoreria.caja')

  const [recibos, cuentasCaja, delPersonal, cuentasDelPersonal, personalPorPagar] = await Promise.all([
    dePersonal ? Promise.resolve([] as ReciboParaPagar[]) : recibosParaTesoreria(),
    // La cuenta de la que sale cada pago: la caja diaria se mueve sola (20261019100000).
    paga ? cuentasParaPagar() : Promise.resolve([]),
    dePersonal ? recibosRxh() : Promise.resolve([] as ReciboRxh[]),
    // Sin respuesta queda `undefined`, y la fila dice que no se pudo leer, no que no tiene cuenta.
    dePersonal ? cuentasParaLosRxh() : Promise.resolve(undefined),
    // Lo que espera en la otra pastilla, para que no pase de largo.
    vePersonal && veSubcontratos && !dePersonal ? rxhPorPagar() : Promise.resolve(0),
  ])
  // Para quien lleva la caja, de qué cuenta salió cada pago.
  const cajas = puede(perfil, 'tesoreria.caja')
    ? dePersonal
      ? await cajaDeLosPagos('PAGO_RXH_PERSONAL', delPersonal.flatMap((r) => r.pagos.map((p) => p.id)))
      : await cajaDeLosPagos('PAGO_RECIBO_HONORARIOS', recibos.flatMap((r) => r.pagos.map((p) => p.id)))
    : undefined
  const pagoDe = (r: ReciboParaPagar) => r.pagos.find((p) => !p.anulado_en) ?? null
  // Los por pagar, del más viejo, el más atrasado, al más nuevo.
  const porPagar = recibos
    .filter((r) => !pagoDe(r))
    .sort((a, b) => a.fecha_emision.localeCompare(b.fecha_emision) || a.creado_en.localeCompare(b.creado_en))
  // Los pagados, del pago más reciente al más viejo.
  const pagados = recibos
    .filter((r) => pagoDe(r))
    .sort((a, b) => (pagoDe(b)?.fecha_pago ?? '').localeCompare(pagoDe(a)?.fecha_pago ?? '') || b.creado_en.localeCompare(a.creado_en))
  // El de mano de obra que espera a Gerencia sale en la lista, pero no se cuenta como por pagar: el globo del menú tampoco.
  const enEspera = porPagar.filter((r) => esperaDeGerencia(r.subcontrato)).length
  const resumen = resumenPorMoneda(
    porPagar.filter((r) => !esperaDeGerencia(r.subcontrato)).map((r) => ({ moneda: r.moneda, monto: r.monto_neto })),
    ['recibo', 'recibos'],
  )
  const netoDelPersonal = delPersonal.filter((r) => !r.anulado_en && r.estado === 'APROBADO' && !r.pago).reduce((t, r) => t + r.monto_neto, 0)
  const descripcion = dePersonal
    ? netoDelPersonal > 0
      ? `Por pagar: ${moneda(netoDelPersonal)}, por su neto.`
      : ''
    : [
        resumen ? `Por pagar: ${resumen}, por su neto.` : null,
        enEspera > 0 ? (enEspera === 1 ? 'Uno espera la aprobación de Gerencia.' : `${enEspera} esperan la aprobación de Gerencia.`) : null,
      ]
        .filter(Boolean)
        .join(' ')
  const lista = ver === 'pagados' ? pagados : porPagar
  const hoy = hoyLima()

  return (
    <AvisoDeLaCaja>
      <EncabezadoPagina
        titulo="Recibos por honorarios"
        // Una línea, como en las otras bandejas de Tesorería: el recuadro amarillo
        // que había aquí repetía la cuenta de la pestaña y se leía como alarma.
        descripcion={descripcion && <span data-total-por-pagar>{descripcion}</span>}
        ayuda={
          paga
            ? 'Los recibos de los subcontratos que suben Administración y, los de mano de obra, Recursos Humanos (o Contabilidad, el que falta); y en «Personal de la casa», los de quienes cobran con recibo por honorarios, que carga RR. HH. (o Contabilidad) y aprueba Gerencia. Paga el neto —el bruto menos la retención, si la lleva— a la cuenta y adjunta el voucher: quien subió el recibo lo ve.'
            : 'Los recibos de los subcontratos, con su retención y lo que Tesorería pagó.'
        }
        migas={[{ titulo: 'Tesorería' }, { titulo: 'Recibos por honorarios' }]}
      />
      <IrALaTarjetaDelAviso siNoEsta="El recibo del aviso no está en lo que se ve aquí: ya se pagó o se anuló. Los pagados están en «Pagados»." />

      {veSubcontratos && vePersonal && (
        <PastillaFiltro
          ruta="/tesoreria/recibos-por-honorarios"
          clave="de"
          etiqueta="De quién"
          opciones={[
            { valor: null, etiqueta: 'Subcontratos' },
            {
              valor: 'personal',
              etiqueta:
                personalPorPagar === null
                  ? 'Personal de la casa (no se pudo contar)'
                  : personalPorPagar
                    ? `Personal de la casa (${personalPorPagar} por pagar)`
                    : 'Personal de la casa',
            },
          ]}
          params={{ de: params.de }}
          activo={dePersonal ? 'personal' : null}
          className="mb-3"
        />
      )}

      {dePersonal ? (
        <RecibosDelPersonal
          recibos={delPersonal}
          ver={ver}
          params={params}
          paga={paga}
          hoy={hoy}
          cuentasCaja={cuentasCaja}
          cuentasDelPersonal={cuentasDelPersonal}
          cajas={cajas}
        />
      ) : (
        <>
      <PastillaFiltro
        ruta="/tesoreria/recibos-por-honorarios"
        clave="ver"
        etiqueta="Qué ver"
        opciones={[
          {
            valor: null,
            etiqueta: `Por pagar (${porPagar.length - enEspera})${enEspera > 0 ? ` · ${enEspera} en espera` : ''}`,
          },
          { valor: 'pagados', etiqueta: `Pagados (${pagados.length})` },
        ]}
        params={params}
        activo={ver === 'pagados' ? 'pagados' : null}
        className="mb-5"
      />

      <Tarjeta className="overflow-hidden">
        {lista.length === 0 ? (
          <SinDatos
            enTabla={false}
            titulo={ver === 'pagados' ? 'Todavía no hay recibos pagados' : 'No hay recibos por pagar'}
            descripcion={
              ver === 'pagados'
                ? 'Cuando registres un pago con su voucher, aparece aquí.'
                : 'Cuando Administración suba un recibo por honorarios, llega el aviso y aparece aquí.'
            }
          />
        ) : (
          <ul className="divide-y divide-borde">
            {lista.map((r) => (
              <Fila key={r.id} r={r} paga={paga} hoy={hoy} cuentasCaja={cuentasCaja} cajas={cajas} />
            ))}
          </ul>
        )}
      </Tarjeta>
        </>
      )}
    </AvisoDeLaCaja>
  )
}

function Fila({
  r,
  paga,
  hoy,
  cuentasCaja,
  cajas,
}: {
  r: ReciboParaPagar
  paga: boolean
  hoy: string
  cuentasCaja: CuentaParaPagar[]
  cajas: Map<string, CajaDelPago> | undefined
}) {
  const pago = r.pagos.find((p) => !p.anulado_en) ?? null
  const sub = r.subcontratista
  const sc = r.subcontrato
  // El de mano de obra se paga cuando Gerencia aprobó su costo (migración 20261214100000); la base lo exige igual.
  const espera = esperaDeGerencia(r.subcontrato)
  return (
    // También de su subcontrato: «Recibos por pagar», al aprobar Gerencia el costo, lleva el id de él.
    <li className="space-y-2 px-4 py-3" data-recibo={r.numero} data-fila-de={[r.id, sc?.id].filter(Boolean).join(' ')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-texto">{sub?.nombre ?? 'Subcontratista'}</p>
          <p className="text-xs text-texto-suave">
            Recibo <span className="tabular text-texto">{r.numero}</span> del {fecha(r.fecha_emision)}
            {sub && <span className="tabular"> · RUC {sub.ruc}</span>}
          </p>
          {sc && (
            <p className="text-xs text-texto-suave">
              <Link href={`${rutaDelSubcontratoParaQuien(tipoDeSubcontrato(sc.tipo), false)}/${sc.id}`} className="tabular inline-flex min-h-11 items-center text-acento hover:underline sm:min-h-0">
                {sc.numero}
              </Link>{' '}
              · <span className="tabular font-medium text-texto" data-codigo>{sc.codigo_interno}</span>
              {sc.tipo === 'MANO_OBRA' && (
                <>
                  {' · '}
                  <Insignia tono="neutro" data-tipo="MANO_OBRA">
                    Mano de obra
                  </Insignia>
                </>
              )}
              {/* En el teléfono, en su renglón: junto al enlace de 44 px, la frase se partía en renglones altos. */}
              {r.concepto && (
                <span className="block sm:inline">
                  <span className="hidden sm:inline"> · </span>
                  {r.concepto}
                </span>
              )}
            </p>
          )}
          <p className="mt-1 text-xs text-texto" data-cuenta>
            {sub?.numero_cuenta || sub?.cci ? (
              <>
                {sub.banco}
                {sub.numero_cuenta && (
                  <>
                    {' · '}
                    <span className="tabular">{sub.numero_cuenta}</span>
                  </>
                )}
                {sub.cci && <span className="tabular text-texto-suave"> · CCI {sub.cci}</span>}
              </>
            ) : (
              <span className="text-aviso">Sin cuenta registrada: pídela a Administración</span>
            )}
          </p>
        </div>
        {/* En el teléfono baja bajo el subcontratista, alineada a la izquierda como el resto. */}
        <div className="sm:text-right">
          <p className="tabular text-base font-semibold text-texto">{moneda(r.monto_neto, r.moneda)}</p>
          <p className="text-xs text-texto-suave">
            bruto <span className="tabular">{moneda(r.monto_bruto, r.moneda)}</span>
            {r.retencion_porcentaje > 0 ? (
              <>
                {' '}
                − retención del {porcentajeCorto(r.retencion_porcentaje)} <span className="tabular">{moneda(r.retencion_monto, r.moneda)}</span>
              </>
            ) : (
              ' · sin retención'
            )}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {pago ? (
          <Insignia tono="exito">Pagado el {fecha(pago.fecha_pago)}</Insignia>
        ) : espera ? (
          <Insignia tono={espera === 'OBSERVADO' ? 'peligro' : 'neutro'} data-espera-gerencia={espera}>
            {espera === 'OBSERVADO' ? 'Gerencia observó el costo' : 'Espera la aprobación de Gerencia'}
          </Insignia>
        ) : (
          <Insignia tono="aviso">Por pagar</Insignia>
        )}
        <EnlaceArchivo enlace={r.enlace} texto="Recibo" de={`${r.numero} · ${sub?.nombre ?? 'Subcontratista'}`} />
        {pago && (
          <>
            <EnlaceArchivo enlace={pago.enlace} texto="Voucher" de={`${r.numero} · ${sub?.nombre ?? 'Subcontratista'}`} />
            {pago.operacion && <span className="tabular text-texto-suave">Op. {pago.operacion}</span>}
            {cajas && (
              <span className="text-texto-suave">
                <CajaDeLaLinea cajas={cajas} id={pago.id} tipo="pago" monedaDocumento={r.moneda === 'USD' ? 'USD' : 'PEN'} sola />
              </span>
            )}
          </>
        )}
        {paga && !pago && espera && (
          <span className="basis-full text-texto-suave sm:basis-auto">
            {espera === 'OBSERVADO'
              ? 'Se paga cuando RR. HH. responda y Gerencia apruebe el costo del subcontrato.'
              : 'Se paga cuando Gerencia apruebe el costo del subcontrato: te llega el aviso.'}
          </span>
        )}
        {paga && !pago && !espera && (
          <PagarRecibo
            hoy={hoy}
            cuentas={cuentasCaja}
            recibo={{
              id: r.id,
              numero: r.numero,
              subcontratoId: sc?.id ?? '',
              subcontratista: sub?.nombre ?? 'Subcontratista',
              fechaEmision: r.fecha_emision,
              neto: r.monto_neto,
              moneda: r.moneda,
              llevaElSubcontrato: llevaElTipoSubcontrato(tipoDeSubcontrato(sc?.tipo)),
            }}
          />
        )}
        {paga && pago && sc && <AnularPago pagoId={pago.id} subcontratoId={sc.id} numero={r.numero} subcontratista={sub?.nombre ?? 'el subcontratista'} />}
      </div>
      {r.pagos
        .filter((p) => p.anulado_en)
        .map((p) => (
          <p key={p.id} className="text-xs text-texto-suave">
            Pago del {fecha(p.fecha_pago)} anulado el {fechaHora(p.anulado_en)}: {p.motivo_anulacion}
            <CajaDeLaLinea cajas={cajas} id={p.id} tipo="pago" monedaDocumento={r.moneda === 'USD' ? 'USD' : 'PEN'} />
          </p>
        ))}
    </li>
  )
}
