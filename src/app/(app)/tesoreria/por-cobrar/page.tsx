import { Download, FileText, HandCoins } from 'lucide-react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { FacturaDeVenta } from '@/components/finanzas/factura-de-venta'
import { GruposPorVencimiento } from '@/components/finanzas/grupos-por-vencimiento'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { cajaDeLosPagos, cuentasParaPagar } from '@/lib/datos/caja'
import { solicitudesPendientesTesoreria } from '@/lib/datos/costos-ot'
import {
  COBRADAS_A_LA_VISTA,
  cotizacionesAprobadas,
  facturasDeVenta,
  saldoDeFacturasPorCodigo,
  type CobroFactura,
  type CotizacionAprobada,
  type FacturaVenta,
} from '@/lib/datos/facturacion'
import { PERMISOS_BAJAR_COTIZACION, rutaParaBajarCotizacion } from '@/lib/descarga'
import { ventaSinEsperar } from '@/lib/datos/reglas-entre-areas'
import { revisionesDeSalidaPendientes } from '@/lib/datos/vehiculos'
import { nombreMoneda } from '@/lib/dominio/caja'
import { elQueCerroContandoEste, resumenPorMoneda, rotuloDeCodigos, totalConIgv } from '@/lib/dominio/finanzas'
import { REGLAS_DE_LA_VENTA } from '@/lib/dominio/seguir-sin-esperar'
import { fecha, hoyLima, moneda, parteDe, porcentaje, type CodigoMoneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AnularCobro, CobrarFactura } from '../formularios'
import { RevisionesDeSalida, type CobroDelCodigo } from '../revisiones-de-salida'
import { SolicitudesOT } from '../solicitudes-ot'

export const metadata = { title: 'Cuentas por cobrar' }

const codigo = (m: string | null): CodigoMoneda => (m === 'USD' ? 'USD' : 'PEN')

/** Lo que le toca del total, lo facturado y lo cobrado de una unidad de la cotización. */
const cobroDeLaUnidad = (c: CotizacionAprobada, u: CotizacionAprobada['unidades'][number]): CobroDelCodigo => ({
  total: u.parte,
  facturado: u.facturado,
  cobrado: u.cobrado,
  moneda: codigo(c.moneda),
  cotizaciones: 1,
  unidad: u.de > 1 ? { numero: u.numero, de: u.de } : null,
  monedasDistintas: false,
  otraMoneda: u.facturadoOtraMoneda > 0 ? { facturado: u.facturadoOtraMoneda, cobrado: u.cobradoOtraMoneda } : null,
})

const etiquetaDelCobro = (f: FacturaVenta, b: CobroFactura) => `el cobro del ${fecha(b.fecha)} por ${moneda(Number(b.monto), codigo(f.moneda))}`

/** «S/ 600.00 del 12/12/2026»: el cobro que dejó cobrada la factura contando este, que se anula antes. */
function cobroPrimero(f: FacturaVenta, b: CobroFactura): string | undefined {
  const c = elQueCerroContandoEste(f.cobros, b)
  return c ? `${moneda(Number(c.monto), codigo(f.moneda))} del ${fecha(c.fecha)}` : undefined
}

/**
 * Las facturas de venta que registró Contabilidad (migración 20261015124000):
 * cada una colgada del código interno y de su cotización, con el PDF. Tesorería
 * registra cada cobro con su voucher hasta cancelarla. Debajo, las cotizaciones
 * aprobadas, para saber qué viene por cobrar. Arriba, las salidas de vehículos
 * que Requerimientos pide revisar antes de entregarlos (migración 20261016110000).
 */
export default async function PaginaPorCobrar() {
  const perfil = await exigirPermiso('tesoreria.ver_documentos')
  const puedeBajar = puede(perfil, PERMISOS_BAJAR_COTIZACION)
  // Paga quien lleva la caja: el pago sale de una de sus cuentas (la base pide los dos permisos).
  const cobra = puede(perfil, 'tesoreria.registrar_cobros') && puede(perfil, 'tesoreria.caja')
  const responde = puede(perfil, 'tesoreria.liberar')
  // El aviso de cada factura y de cada salida por revisar va a quien cobra (tesoreria.registrar_cobros), no a quien solo mira.
  const avisado = puede(perfil, 'tesoreria.registrar_cobros')
  // Las cotizaciones aprobadas las lee quien factura o las ve (`cotizaciones_para_facturar`). Costos entra con
  // `tesoreria.ver_documentos` y responde salidas con `tesoreria.liberar`, pero sin esto la función le
  // respondía «sin permiso» y se caía la pantalla entera.
  const veCotizaciones = puede(perfil, ['cotizaciones.ver_aprobadas', 'contabilidad.facturar'])
  // Regla 2 de «Entre áreas» (entrega 6A): en «Avisa», la cotización sin OT no espera la OT para
  // facturarse, y lo que le falta es la factura de Contabilidad.
  const [facturas, cotizaciones, solicitudes, salidas, cuentasCaja, sinEsperarLaOt] = await Promise.all([
    facturasDeVenta(),
    veCotizaciones ? cotizacionesAprobadas() : Promise.resolve([]),
    responde ? solicitudesPendientesTesoreria() : Promise.resolve([]),
    responde ? revisionesDeSalidaPendientes() : Promise.resolve([]),
    // La cuenta a la que entra cada cobro: la caja diaria se mueve sola (20261019100000).
    cobra ? cuentasParaPagar() : Promise.resolve([]),
    veCotizaciones ? ventaSinEsperar(REGLAS_DE_LA_VENTA.facturaAntesDeLaOt) : Promise.resolve(false),
  ])
  // Para quien lleva la caja, a qué cuenta entró cada cobro.
  const cajas = puede(perfil, 'tesoreria.caja')
    ? await cajaDeLosPagos('COBRO_FACTURA_VENTA', facturas.flatMap((f) => f.cobros.map((b) => b.id)))
    : undefined
  const hoy = hoyLima()
  const pendientes = facturas.filter((f) => !f.cancelada && Number(f.saldo) > 0)
  const cobradas = facturas.filter((f) => !pendientes.includes(f))
  const vencidas = pendientes.filter((f) => f.fecha_vencimiento && f.fecha_vencimiento < hoy).length
  const resumen = resumenPorMoneda(pendientes.map((f) => ({ moneda: f.moneda, monto: Number(f.saldo) })), ['factura', 'facturas'])
  // Lo cobrado de cada código que pide salir: el mismo dato de «Cotizaciones
  // aprobadas», junto a la revisión. Un código con dos cotizaciones las suma
  // (antes quedaba solo la más vieja); en monedas distintas no se suman y se dice.
  const cobrosPorCodigo: Record<string, CobroDelCodigo> = {}
  // Quien responde las salidas sin leer las cotizaciones aprobadas (Costos) ve al
  // menos lo que falta cobrar de las facturas de cada código que pide salir,
  // contadas todas (la lista de abajo trae solo las últimas cobradas).
  const porCobrarPorCodigo =
    !veCotizaciones && salidas.length > 0
      ? await saldoDeFacturasPorCodigo(salidas.flatMap((s) => (s.codigo_interno ? [s.codigo_interno] : [])))
      : {}
  // La cotización de varias unidades lleva un código por unidad (migración 20261126998000):
  // a cada código, lo que le toca del total y lo facturado y cobrado de su unidad. Con una
  // sola unidad es lo de la cotización entera, como siempre.
  for (const c of cotizaciones) {
    for (const u of c.unidades) {
      if (!u.codigo) continue
      const previo = cobrosPorCodigo[u.codigo]
      if (!previo) {
        cobrosPorCodigo[u.codigo] = cobroDeLaUnidad(c, u)
        continue
      }
      previo.unidad = null
      previo.cotizaciones += 1
      if (previo.moneda !== codigo(c.moneda)) {
        previo.monedasDistintas = true
        continue
      }
      // Lo facturado en la otra moneda va aparte, sin sumarse ni compararse con el total (20261126960000).
      if (u.facturadoOtraMoneda > 0) {
        previo.otraMoneda = {
          facturado: (previo.otraMoneda?.facturado ?? 0) + u.facturadoOtraMoneda,
          cobrado: (previo.otraMoneda?.cobrado ?? 0) + u.cobradoOtraMoneda,
        }
      }
      previo.total = previo.total === null || u.parte === null ? null : previo.total + u.parte
      previo.facturado += u.facturado
      previo.cobrado += u.cobrado
    }
  }
  // El código de una OT anulada ya no tiene OT que diga cuál es su venta: lo cobrado sale de la
  // cotización y la unidad de esa OT (migración 20270101100000).
  const cobrosDeOtAnulada: Record<string, CobroDelCodigo> = {}
  for (const s of salidas) {
    const c = s.ot_anulada?.cotizacion_id ? cotizaciones.find((x) => x.cotizacion_id === s.ot_anulada?.cotizacion_id) : undefined
    const u = c?.unidades.find((x) => x.numero === s.ot_anulada?.unidad)
    if (c && u) cobrosDeOtAnulada[s.id] = cobroDeLaUnidad(c, u)
  }
  const abreVehiculos = puede(perfil, 'vehiculos.ver') || puede(perfil, 'vehiculos.registrar')

  return (
    <AvisoDeLaCaja>
      <EncabezadoPagina
        titulo="Cuentas por cobrar"
        descripcion={resumen && `Por cobrar: ${resumen}${vencidas > 0 ? ` · ${vencidas === 1 ? 'una vencida' : `${vencidas} vencidas`}` : ''}.`}
        ayuda={`Las facturas que registró Contabilidad, por código interno, de la que vence antes a la que vence después. ${
          avisado ? 'Registra cada cobro con su voucher.' : 'Los cobros los registra Tesorería, con su voucher.'
        }`}
      />
      <IrALaTarjetaDelAviso siNoEsta="Lo que anunciaba el aviso ya no está por cobrar: ya se cobró, se anuló o ya se revisó." />

      {salidas.length > 0 && <RevisionesDeSalida revisiones={salidas} paraTi={avisado} cobros={veCotizaciones ? cobrosPorCodigo : null} cobrosDeOtAnulada={cobrosDeOtAnulada} porCobrarDeFacturas={porCobrarPorCodigo} abreVehiculos={abreVehiculos} />}
      {solicitudes.length > 0 && <SolicitudesOT solicitudes={solicitudes} />}

      <Tarjeta>
        <TarjetaCabecera
          titulo="Por cobrar"
          ayuda="Cada factura con su saldo, por vencimiento: lo vencido, lo que vence hoy, lo que vence esta semana (hasta el domingo) y lo de después, con los días de cada una contados con la fecha de Lima. El total de cada grupo va en soles y en dólares por separado: no se suman."
        />
        <TarjetaCuerpo className="space-y-3">
          {pendientes.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center">
              <span className="rounded-full bg-acento-suave p-3 text-acento">
                <HandCoins aria-hidden className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-texto">No hay facturas por cobrar</p>
              <p className="mt-1 max-w-lg text-sm text-texto-suave">
                Llegan solas cuando Contabilidad registra la factura de una cotización aprobada.{avisado && ' Te llega un aviso con cada una.'}
              </p>
            </div>
          ) : (
            // Por vencimiento (plan 11.1): vencido, hoy, esta semana y después, con su total en cada moneda.
            <GruposPorVencimiento
              lista="por-cobrar"
              filas={pendientes}
              hoy={hoy}
              dia={(f) => f.fecha_vencimiento}
              moneda={(f) => f.moneda}
              monto={(f) => Number(f.saldo)}
              clave={(f) => f.id ?? f.numero ?? ''}
              nombre={['factura', 'facturas']}
              fila={(f) => (
                <FacturaDeVenta
                  factura={f}
                  conCotizacion
                  acciones={
                    cobra && f.id && f.numero ? (
                      <CobrarFactura
                        facturaId={f.id}
                        numero={f.numero}
                        cliente={f.cliente ?? 'Cliente sin registrar'}
                        hoy={hoy}
                        saldo={Number(f.saldo)}
                        codigoMoneda={codigo(f.moneda)}
                        cuentas={cuentasCaja}
                      />
                    ) : null
                  }
                  accionCobro={cobra ? (b) => <AnularCobro cobroId={b.id} etiqueta={etiquetaDelCobro(f, b)} primero={cobroPrimero(f, b)} /> : undefined}
                  cajas={cajas}
                />
              )}
            />
          )}
        </TarjetaCuerpo>
      </Tarjeta>

      {cobradas.length > 0 && (
        <SeccionDesplegable
          titulo={cobradas.length >= COBRADAS_A_LA_VISTA ? `Las últimas ${COBRADAS_A_LA_VISTA} cobradas` : `Cobradas (${cobradas.length})`}
          className="mt-5"
        >
          <div className="space-y-3">
            {cobradas.map((f) => (
              <FacturaDeVenta
                key={f.id}
                factura={f}
                conCotizacion
                accionCobro={cobra ? (b) => <AnularCobro cobroId={b.id} etiqueta={etiquetaDelCobro(f, b)} primero={cobroPrimero(f, b)} /> : undefined}
                cajas={cajas}
              />
            ))}
          </div>
        </SeccionDesplegable>
      )}

      {/* Para saber qué viene por cobrar; sin ninguna, no ocupa la pantalla. */}
      {cotizaciones.length > 0 && (
        <Tarjeta className="mt-5">
          <TarjetaCabecera
            titulo="Cotizaciones aprobadas"
            ayuda="Lo que Gerencia aprobó, por código interno, con lo que Contabilidad ya facturó y lo cobrado."
          />
          <TarjetaCuerpo className="space-y-2">
            {cotizaciones.map((c) => {
              const m = codigo(c.moneda)
              const mOtra: CodigoMoneda = m === 'USD' ? 'PEN' : 'USD'
              const otra = Number(c.facturado_otra_moneda) > 0
              const total = totalConIgv(c.monto_venta === null ? null : Number(c.monto_venta), c.incluye_igv)
              return (
                <div
                  key={c.cotizacion_id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-[var(--radius-base)] border border-borde p-3 text-sm"
                  data-cotizacion={c.numero ?? undefined}
                >
                  <span>
                    <span className="font-medium text-texto">
                      {c.paso_a_otro_comprador && !c.unidades.some((u) => u.codigo) ? 'Venta cerrada' : rotuloDeCodigos(c.unidades)}
                    </span>
                    {/* Su OT pasó a otro comprador: no lleva OT ni se factura más (migración 20261126988000). */}
                    {c.paso_a_otro_comprador && (
                      <>
                        {' '}
                        <Insignia tono="neutro">Pasó a otro comprador</Insignia>
                      </>
                    )}
                    <span className="text-texto-suave">
                      {' '}
                      · {c.cliente ?? 'Cliente sin registrar'} · cotización {c.numero}
                      {c.unidades.length > 1 && ` · ${c.unidades.length} unidades`}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-texto-suave">
                      {Number(c.facturas) === 0 ? (
                        <Insignia tono="neutro">{c.unidades.some((u) => u.codigo) ? 'Contabilidad aún no la factura' : c.unidades.some((u) => u.ot) ? 'Falta el código de su OT' : (sinEsperarLaOt ? 'Contabilidad aún no la factura' : 'Falta cargar la OT')}</Insignia>
                      ) : (
                        // Facturada solo en la otra moneda, no se pinta «Facturado US$ 0.00 (0 %)»: diría que no se facturó nada.
                        (Number(c.facturado) > 0 || !otra) && (
                          <span className="tabular">
                            Facturado {moneda(c.facturado, m)}
                            {/* Con una factura en otra moneda no se compara con el total (como facturacion_pendientes). */}
                            {/* La venta cerrada no se factura más: el % de la cotización diría que falta el resto. */}
                            {!otra && !c.paso_a_otro_comprador && parteDe(c.facturado, total) !== null && ` (${porcentaje(parteDe(c.facturado, total))} de la cotización)`} · cobrado{' '}
                            {moneda(c.cobrado, m)}
                            {!otra && !c.paso_a_otro_comprador && parteDe(c.cobrado, total) !== null && ` (${porcentaje(parteDe(c.cobrado, total))} de la cotización)`}
                          </span>
                        )
                      )}
                      {/* La factura en otra moneda no se suma a lo de arriba (20261126960000): en su propio renglón. */}
                      {otra && (
                        <span className="tabular basis-full" data-otra-moneda>
                          {Number(c.facturado) > 0 ? 'Y en ' : 'Facturada en '}
                          {nombreMoneda(mOtra)}: {Number(c.facturado) > 0 && 'facturado '}{moneda(c.facturado_otra_moneda, mOtra)} · cobrado {moneda(c.cobrado_otra_moneda, mOtra)}
                        </span>
                      )}
                      {c.url && (
                        <a
                          href={c.url}
                          target={c.archivo_mime === 'application/pdf' ? '_blank' : undefined}
                          rel="noreferrer"
                          data-visor-nombre={`Cotización ${c.numero ?? 'sin número'}`}
                          data-visor-detalle={c.cliente ?? undefined}
                          className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0"
                        >
                          {c.archivo_mime === 'application/pdf' ? <FileText aria-hidden className="size-3.5" /> : <Download aria-hidden className="size-3.5" />}
                          {c.archivo_mime === 'application/pdf' ? 'Abrir la cotización' : 'Bajar la cotización'}
                        </a>
                      )}
                      {/* Guardado desde el visor, el PDF sale con el nombre interno del archivo. */}
                      {c.url && c.archivo_mime === 'application/pdf' && c.cotizacion_id && puedeBajar && (
                        <a
                          href={rutaParaBajarCotizacion(c.cotizacion_id)}
                          aria-label={`Descargar la cotización ${c.numero}`}
                          className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0"
                        >
                          <Download aria-hidden className="size-3.5" />
                          Descargar
                        </a>
                      )}
                    </span>
                  </span>
                  <strong className="tabular">{total === null ? <span className="font-normal text-texto-suave">Sin total</span> : moneda(total, m)}</strong>
                </div>
              )
            })}
          </TarjetaCuerpo>
        </Tarjeta>
      )}
    </AvisoDeLaCaja>
  )
}
