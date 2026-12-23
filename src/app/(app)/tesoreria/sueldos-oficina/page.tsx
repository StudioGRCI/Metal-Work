import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { cajaDeLosPagos, cuentasParaPagar, type CajaDelPago } from '@/lib/datos/caja'
import { sueldosDeLaOficina, type SueldoDeLaOficina } from '@/lib/datos/sueldos-oficina'
import { laCajaAlAnular, type CuentaParaPagar } from '@/lib/dominio/caja'
import { fecha, fechaHora, hoyLima, moneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AdondeVa } from './a-donde-va'
import { AnularPagoSueldo, PagarSueldo } from './controles'

export const metadata = { title: 'Sueldos de la oficina' }

/**
 * Los sueldos de la oficina que RR. HH. registró y Tesorería deposita (decisión 7
 * de la supervisión, migración 20270124100000): Tesorería pone de qué cuenta
 * salió, qué día y cuánto se depositó, y recién ahí sale de la caja diaria.
 * Cuánto gana cada persona lo leen solo RR. HH. y quien lo paga: Gerencia ve en
 * la caja el egreso, sin el nombre.
 */
export default async function PaginaSueldosDeLaOficina({ searchParams }: PageProps<'/tesoreria/sueldos-oficina'>) {
  const perfil = await exigirPermiso('tesoreria.registrar_pagos')
  const params = await searchParams
  const ver = params.ver === 'pagados' ? 'pagados' : 'por-pagar'
  // La base pide los dos permisos a quien paga; el administrador mira la lista, sin las cuentas de cada persona.
  const paga = perfil.permisos.includes('tesoreria.registrar_pagos') && perfil.permisos.includes('tesoreria.caja')

  const [sueldos, cuentasCaja] = await Promise.all([sueldosDeLaOficina(), paga ? cuentasParaPagar() : Promise.resolve([])])
  const cajas = puede(perfil, 'tesoreria.caja')
    ? await cajaDeLosPagos('PAGO_OFICINA', sueldos.flatMap((s) => [...(s.pago ? [s.pago.id] : []), ...s.anulados.map((d) => d.id)]))
    : undefined

  // Los por pagar, del más atrasado al más nuevo; los pagados, del pago más reciente al más viejo.
  const porPagar = sueldos.filter((s) => !s.pago).sort((a, b) => a.hasta.localeCompare(b.hasta) || a.nombre.localeCompare(b.nombre))
  const pagados = sueldos
    .filter((s) => s.pago)
    .sort((a, b) => (b.pago?.fecha_pago ?? '').localeCompare(a.pago?.fecha_pago ?? '') || a.nombre.localeCompare(b.nombre))
  const lista = ver === 'pagados' ? pagados : porPagar
  const total = porPagar.reduce((n, s) => n + s.monto, 0)
  const hoy = hoyLima()

  return (
    <AvisoDeLaCaja>
      <EncabezadoPagina
        titulo="Sueldos de la oficina"
        descripcion={total > 0 && <span data-total-por-pagar>Por pagar: {moneda(total)}, antes de AFP, ONP y renta.</span>}
        ayuda="Los sueldos que Recursos Humanos registra en «Pagos de la oficina», ya con las tardanzas y los permisos restados. Deposita a la cuenta de cada persona y registra aquí de qué cuenta salió, qué día y cuánto fue: el egreso sale solo en la caja diaria, sin el nombre de la persona. Si le retuviste AFP, ONP o renta, pon lo que depositaste, que es menos que su sueldo. Si uno por pagar ya lo habías depositado, regístralo igual, con su día; y si lo anotaste a mano en la caja, elígelo en la misma ventana y no sale dos veces. Los que Recursos Humanos registra como ya depositados no salen aquí."
        migas={[{ titulo: 'Tesorería' }, { titulo: 'Sueldos de la oficina' }]}
      />
      <IrALaTarjetaDelAviso siNoEsta="El sueldo del aviso no está en lo que se ve aquí: ya se pagó o Recursos Humanos lo anuló. Los pagados están en «Pagados»." />

      <PastillaFiltro
        ruta="/tesoreria/sueldos-oficina"
        clave="ver"
        etiqueta="Qué ver"
        opciones={[
          { valor: null, etiqueta: `Por pagar (${porPagar.length})` },
          { valor: 'pagados', etiqueta: `Pagados (${pagados.length})` },
        ]}
        params={{ ver: ver === 'pagados' ? 'pagados' : undefined }}
        activo={ver === 'pagados' ? 'pagados' : null}
        className="mb-5"
      />

      <Tarjeta className="overflow-hidden" data-sueldos-oficina>
        {lista.length === 0 ? (
          <SinDatos
            enTabla={false}
            titulo={ver === 'pagados' ? 'Todavía no hay sueldos pagados' : 'No hay sueldos de la oficina por pagar'}
            descripcion={
              ver === 'pagados'
                ? 'Cuando registres un pago, aparece aquí.'
                : 'Cuando Recursos Humanos registre el sueldo de una persona de la oficina, llega el aviso y aparece aquí.'
            }
          />
        ) : (
          <ul className="divide-y divide-borde">
            {lista.map((s) => (
              <Fila key={s.id} s={s} paga={paga} hoy={hoy} cuentasCaja={cuentasCaja} cajas={cajas} />
            ))}
          </ul>
        )}
      </Tarjeta>
    </AvisoDeLaCaja>
  )
}

function Fila({
  s,
  paga,
  hoy,
  cuentasCaja,
  cajas,
}: {
  s: SueldoDeLaOficina
  paga: boolean
  hoy: string
  cuentasCaja: CuentaParaPagar[]
  cajas: Map<string, CajaDelPago> | undefined
}) {
  const pago = s.pago
  const deEsosDias = `del ${fecha(s.desde)} al ${fecha(s.hasta)}`
  return (
    <li className="space-y-2 px-4 py-3" data-sueldo={s.id} data-fila-de={s.id}>
      <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-texto">{s.nombre}</p>
          <p className="text-xs text-texto-suave">
            Sueldo {deEsosDias}
            {s.cargo && ` · ${s.cargo}`}
          </p>
          {!pago && paga && (
            <p className="mt-1 text-xs text-texto" data-cuenta>
              <AdondeVa cuenta={s.cuenta} />
            </p>
          )}
        </div>
        <div className="ml-auto text-right">
          <p className="tabular text-base font-semibold text-texto">{moneda(pago ? pago.monto : s.monto)}</p>
          {pago && pago.monto < s.monto && (
            <p className="text-xs text-texto-suave">
              de <span className="tabular">{moneda(s.monto)}</span> de sueldo
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {pago ? <Insignia tono="exito">Pagado el {fecha(pago.fecha_pago)}</Insignia> : <Insignia tono="neutro">Por pagar</Insignia>}
        {pago?.operacion && <span className="tabular text-texto-suave">Op. {pago.operacion}</span>}
        {pago && cajas && (
          <span className="text-texto-suave">
            <CajaDeLaLinea cajas={cajas} id={pago.id} tipo="pago" monedaDocumento="PEN" sola />
          </span>
        )}
        {paga && !pago && (
          <PagarSueldo hoy={hoy} cuentas={cuentasCaja} sueldo={{ id: s.id, nombre: s.nombre, desde: s.desde, hasta: s.hasta, monto: s.monto, cuenta: s.cuenta }} />
        )}
        {paga && pago && <AnularPagoSueldo pagoId={pago.id} nombre={s.nombre} deEsosDias={deEsosDias} caja={cajas ? laCajaAlAnular(cajas.get(pago.id)) : ''} />}
      </div>
      {s.anulados.map((d) => (
        <p key={d.id} className="text-xs text-texto-suave">
          Pago del {fecha(d.fecha_pago)} anulado el {fechaHora(d.anulado_en)}: {d.motivo_anulacion}
          <CajaDeLaLinea cajas={cajas} id={d.id} tipo="pago" monedaDocumento="PEN" />
        </p>
      ))}
    </li>
  )
}
