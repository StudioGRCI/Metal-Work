'use client'

import { ArrowLeftRight, Ban, HandCoins, Undo2, Wallet } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { MotivoParaSeguir } from '@/components/compras/motivo-para-seguir'
import { useAvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CuentaDeLaCaja, SinCuentasEnLaCaja } from '@/components/finanzas/cuenta-de-la-caja'
import { ImportePropuesto } from '@/components/finanzas/importe-propuesto'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoFinanzas } from '@/lib/archivos-finanzas'
import type { CuentaParaPagar } from '@/lib/dominio/caja'
import type { DestinoPagoServicio, SaldoDeServicio } from '@/lib/dominio/detraccion'
import { BUCKET_COBROS_VENTA, BUCKET_PAGOS_COMPRAS, BUCKET_PAGOS_FACTURAS, BUCKET_PAGOS_SERVICIO, MAXIMO_MB_FINANZAS, TIPOS_COMPROBANTE_PAGO } from '@/lib/dominio/finanzas'
import { CAMPO_MOTIVO_PARA_SEGUIR, limpiarMotivo, problemaDelMotivo } from '@/lib/dominio/seguir-sin-esperar'
import { useCursorAlRechazo, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { moneda, type CodigoMoneda } from '@/lib/format'

import {
  anularCobroFactura,
  anularPagoCompra,
  anularPagoFactura,
  anularPagoServicio,
  pasarCompraATesoreria,
  registrarCobroFactura,
  registrarPagoCompra,
  registrarPagoFactura,
  registrarPagoServicio,
} from './acciones'
import { abrirVentanaDeLaBoleta } from './formularios-boleta'

const ACEPTA = 'application/pdf,image/jpeg,image/png,image/webp'

/** El proveedor como frase: «S.A.C.» ya trae su punto y no lleva otro. */
function conPunto(proveedor: string) {
  const texto = proveedor.trim()
  return texto.endsWith('.') ? texto : `${texto}.`
}

/** El monto en una sola línea: el espacio después de «S/» no se parte en el teléfono. */
function montoEntero(valor: number, codigoMoneda: CodigoMoneda) {
  return moneda(valor, codigoMoneda).replace(' ', '\u00a0')
}

/**
 * Tesorería registra un cobro de una factura de venta: el día, lo cobrado, si
 * con él la factura queda cancelada, el número de operación, la cuenta de la
 * caja a la que entró —la caja diaria se mueve sola— y el voucher. El voucher
 * sube primero a Storage, en la carpeta de la factura, y si el cobro no entra
 * se retira. El id del cobro vive fuera de la ventana (`useIdDelEnvio`): un
 * reintento no registra otro, y si aquel entró, la ventana lo dice al volver a
 * abrirse y el siguiente lleva otro.
 */
export function CobrarFactura({
  facturaId,
  numero,
  cliente,
  hoy,
  saldo,
  codigoMoneda,
  cuentas,
}: {
  facturaId: string
  numero: string
  cliente: string
  hoy: string
  saldo: number
  codigoMoneda: CodigoMoneda
  cuentas: CuentaParaPagar[]
}) {
  const cobro = useIdDelEnvio('cobro_factura', undefined, facturaId)
  const [abierta, setAbierta] = useState(false)
  // El día escrito decide qué se dice de la cuenta (antes de su inicio, o cerrada).
  const [dia, setDia] = useState(hoy)
  // A qué cuenta entró, o por qué la caja no se movió: lo dice la página, porque este botón desaparece si la factura queda cobrada.
  const avisar = useAvisoDeLaCaja()

  async function cobrar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!(archivo instanceof File) || archivo.name === '') return { ok: false, error: 'Adjunta el voucher del cobro.' }
    if (!cobro.id) return { ok: false, error: 'Vuelve a abrir el formulario del cobro.' }
    cobro.salio()
    return subirArchivoFinanzas(BUCKET_COBROS_VENTA, facturaId, archivo, TIPOS_COMPROBANTE_PAGO, (ruta) => {
      datos.set('ruta', ruta)
      return registrarCobroFactura(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(
    cobrar,
    (r) => {
      setAbierta(false)
      cobro.otro()
      avisar(r.mensaje ?? null)
    },
    { alYaEntrar: cobro.otro },
  )
  const campo = (nombre: string) => `${nombre}-cobro-${facturaId}`

  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        onClick={() => {
          avisar(null)
          setDia(hoy)
          cobro.abrir()
          setAbierta(true)
        }}
        data-cobrar-factura={numero}
      >
        <HandCoins aria-hidden className="size-4" />
        Registrar cobro
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Cobro de la factura ${numero}`}
        descripcion={`${conPunto(cliente)} Le quedan ${moneda(saldo, codigoMoneda)} por cobrar.`}
        ancho="md"
      >
        <EnvioAnterior texto={cobro.anterior} />
        <form onSubmit={alEnviar} className="space-y-4">
          <SinCuentasEnLaCaja cuentas={cuentas} tipo="cobro" />
          <input type="hidden" name="id" value={cobro.id ?? ''} />
          <input type="hidden" name="factura_id" value={facturaId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Día del cobro" htmlFor={campo('fecha')} requerido>
              <Entrada id={campo('fecha')} name="fecha" type="date" required value={dia} onChange={(e) => setDia(e.target.value)} max={hoy} />
            </Campo>
            <Campo etiqueta={`Importe cobrado (${codigoMoneda === 'USD' ? 'dólares' : 'soles'})`} htmlFor={campo('monto')} requerido>
              <ImportePropuesto
                saldo={saldo}
                id={campo('monto')}
                name="monto"
                type="number"
                inputMode="decimal"
                min="0.01"
                max={saldo > 0 ? saldo.toFixed(2) : undefined}
                step="0.01"
                required
                className="tabular"
              />
            </Campo>
            <Campo
              etiqueta="¿Con este cobro queda cancelada?"
              htmlFor={campo('cancela')}
              requerido
              ayuda="«Sí» aunque falte la detracción o la retención; si llega al total, se cancela sola."
            >
              <Seleccion id={campo('cancela')} name="cancela" defaultValue="no">
                <option value="no">No, es a cuenta</option>
                <option value="si">Sí, queda cobrada</option>
              </Seleccion>
            </Campo>
            <Campo etiqueta="N.º de operación" htmlFor={campo('operacion')} ayuda="El que da el banco, si lo hay.">
              <Entrada id={campo('operacion')} name="operacion" maxLength={60} autoComplete="off" className="tabular" />
            </Campo>
            <CuentaDeLaCaja cuentas={cuentas} monedaDocumento={codigoMoneda} tipo="cobro" dia={dia} prefijo={`cobro-${facturaId}`} />
          </div>
          <Campo etiqueta="Voucher o constancia del depósito" htmlFor={campo('archivo')} requerido>
            <ElegirArchivo id={campo('archivo')} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Registrar el cobro" disabled={cuentas.length === 0} />
        </form>
      </Ventana>
    </>
  )
}

/** Anular con su motivo un cobro mal registrado: la factura vuelve a su saldo. */
export function AnularCobro({ cobroId }: { cobroId: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularCobroFactura, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  })
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} data-anular-cobro={cobroId}>
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Anular el cobro"
        descripcion="Queda en el historial con su motivo y su voucher. La factura vuelve a su saldo y la caja diaria anula su ingreso."
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={cobroId} />
          <Campo etiqueta="Motivo" htmlFor={`anular-cobro-${cobroId}`} requerido>
            <AreaTexto id={`anular-cobro-${cobroId}`} name="motivo" required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}


/**
 * Tesorería paga una orden de servicio: a quién (al proveedor o la detracción),
 * el día, lo pagado, si cancela la orden o es a cuenta, el número de operación,
 * el comprobante del proveedor, la cuenta de la caja de la que salió —la caja
 * diaria se mueve sola— y el voucher. Lo que propone sale de la base, con IGV
 * (migración 20261026100000): al proveedor, el total con IGV menos la detracción;
 * la detracción, en soles, a su cuenta del Banco de la Nación. El voucher sube
 * primero a Storage y, si el pago no entra, se retira.
 * El id del pago vive fuera de la ventana (`useIdDelEnvio`): un reintento no
 * registra otro, y si aquel entró, la ventana lo dice al volver a abrirse.
 */
export function PagarServicio({
  ordenServicioId,
  numero,
  proveedor,
  hoy,
  saldo,
  codigoMoneda,
  cuentas,
  paraPagar,
  paraLaDetraccion,
}: {
  ordenServicioId: string
  numero: string
  proveedor: string
  hoy: string
  saldo: SaldoDeServicio
  codigoMoneda: CodigoMoneda
  cuentas: CuentaParaPagar[]
  /** Los documentos de la OS y las cuentas del proveedor, a la vista mientras se paga. */
  paraPagar?: ReactNode
  /** Lo mismo con su cuenta del Banco de la Nación, cuando se deposita la detracción. */
  paraLaDetraccion?: ReactNode
}) {
  const conDetraccion = saldo.detraccion > 0
  // Primero lo que falta al proveedor; si ya se le pagó, la detracción.
  const destinoInicial: DestinoPagoServicio = saldo.saldoProveedor > 0 || saldo.saldoDetraccion <= 0 ? 'PROVEEDOR' : 'DETRACCION'
  const pago = useIdDelEnvio('pago_servicio', undefined, ordenServicioId)
  const [abierta, setAbierta] = useState(false)
  const [destino, setDestino] = useState<DestinoPagoServicio>(destinoInicial)
  const [cancela, setCancela] = useState<'si' | 'no'>('no')
  // El día escrito decide qué se dice de la cuenta (antes de su inicio, o cerrada).
  const [dia, setDia] = useState(hoy)
  // De qué cuenta salió, o por qué la caja no se movió: lo dice la página, porque este botón desaparece si el pago cancela el documento.
  const avisar = useAvisoDeLaCaja()

  async function pagar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!(archivo instanceof File) || archivo.name === '') return { ok: false, error: 'Adjunta el comprobante del pago.' }
    if (!pago.id) return { ok: false, error: 'Vuelve a abrir el formulario del pago.' }
    pago.salio()
    return subirArchivoFinanzas(BUCKET_PAGOS_SERVICIO, ordenServicioId, archivo, TIPOS_COMPROBANTE_PAGO, (ruta) => {
      datos.set('ruta', ruta)
      return registrarPagoServicio(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(
    pagar,
    (r) => {
      setAbierta(false)
      pago.otro()
      avisar(r.mensaje ?? null)
    },
    { alYaEntrar: pago.otro },
  )
  const campo = (nombre: string) => `${nombre}-${ordenServicioId}`

  // La detracción va siempre en soles, aunque la orden sea en dólares.
  const aLaDetraccion = destino === 'DETRACCION'
  const monedaDelPago: CodigoMoneda = aLaDetraccion ? 'PEN' : codigoMoneda
  const propuesto = aLaDetraccion ? saldo.saldoDetraccion : saldo.saldoProveedor
  // Cancela si con este pago no queda nada de la otra parte.
  const cancelaPorDefecto = (d: DestinoPagoServicio) =>
    (d === 'DETRACCION' ? saldo.saldoProveedor : saldo.saldoDetraccion) > 0 ? 'no' : 'si'
  // Cancelar con la detracción sin depositar no entra: se avisa antes de enviar.
  const detraccionPendiente = !aLaDetraccion && saldo.saldoDetraccion > 0 && cancela === 'si'
  const falta = [
    saldo.saldoProveedor > 0 && `${montoEntero(saldo.saldoProveedor, codigoMoneda)} al proveedor`,
    saldo.saldoDetraccion > 0 && `${montoEntero(saldo.saldoDetraccion, 'PEN')} de detracción`,
  ].filter(Boolean)
  const descripcion = falta.length > 0
    ? `${conPunto(proveedor)} Falta pagar ${falta.join(' y ')}, del total de ${montoEntero(saldo.total, codigoMoneda)} con IGV.`
    : `${conPunto(proveedor)} Ya se pagó el total de ${montoEntero(saldo.total, codigoMoneda)} con IGV.`

  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        onClick={() => {
          avisar(null)
          setDia(hoy)
          setDestino(destinoInicial)
          setCancela(cancelaPorDefecto(destinoInicial))
          pago.abrir()
          setAbierta(true)
        }}
        data-pagar-servicio={numero}
      >
        <Wallet aria-hidden className="size-4" />
        Registrar pago
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo={`Pago de la ${numero}`} descripcion={descripcion} ancho="md">
        <EnvioAnterior texto={pago.anterior} />
        <form onSubmit={alEnviar} className="space-y-4">
          <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />
          {aLaDetraccion && paraLaDetraccion ? paraLaDetraccion : paraPagar}
          <input type="hidden" name="id" value={pago.id ?? ''} />
          <input type="hidden" name="orden_servicio_id" value={ordenServicioId} />
          {!conDetraccion && <input type="hidden" name="destino" value="PROVEEDOR" />}
          <div className="grid gap-4 sm:grid-cols-2">
            {conDetraccion && (
              <Campo
                etiqueta="¿Qué pagas?"
                htmlFor={campo('destino')}
                requerido
                className="sm:col-span-2"
                ayuda={`Al proveedor se le paga el total con IGV menos la detracción (${montoEntero(saldo.alProveedor, codigoMoneda)}). La detracción (${montoEntero(saldo.detraccion, 'PEN')}) se deposita en soles en su cuenta del Banco de la Nación.`}
              >
                <Seleccion
                  id={campo('destino')}
                  name="destino"
                  value={destino}
                  onChange={(e) => {
                    const elegido = e.target.value === 'DETRACCION' ? 'DETRACCION' : 'PROVEEDOR'
                    setDestino(elegido)
                    setCancela(cancelaPorDefecto(elegido))
                  }}
                >
                  <option value="PROVEEDOR">
                    Al proveedor ({saldo.saldoProveedor > 0 ? `falta ${montoEntero(saldo.saldoProveedor, codigoMoneda)}` : 'ya está pagado'})
                  </option>
                  <option value="DETRACCION">
                    {/* Corta: a 390 el texto largo se cortaba en el campo cerrado. Dónde se deposita lo dice la ayuda. */}
                    La detracción ({saldo.saldoDetraccion > 0 ? `falta ${montoEntero(saldo.saldoDetraccion, 'PEN')}` : 'ya está depositada'})
                  </option>
                </Seleccion>
              </Campo>
            )}
            <Campo etiqueta="Día del pago" htmlFor={campo('fecha')} requerido>
              <Entrada id={campo('fecha')} name="fecha_pago" type="date" required value={dia} onChange={(e) => setDia(e.target.value)} max={hoy} />
            </Campo>
            <Campo etiqueta={`Importe pagado (${monedaDelPago === 'USD' ? 'dólares' : 'soles'})`} htmlFor={campo('monto')} requerido>
              {/* Con otra parte elegida, el importe propuesto es el de esa parte: el campo se vuelve a armar. */}
              <ImportePropuesto
                key={destino}
                saldo={propuesto}
                id={campo('monto')}
                name="monto"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                required
                className="tabular"
              />
            </Campo>
            <Campo
              etiqueta="¿Cancela la orden de servicio?"
              htmlFor={campo('cancela')}
              requerido
              ayuda={
                conDetraccion
                  ? '«Sí» solo con el último pago, cuando ya no falta nada al proveedor ni de la detracción.'
                  : '«A cuenta» si todavía falta pagarle al proveedor.'
              }
            >
              <Seleccion id={campo('cancela')} name="cancela" value={cancela} onChange={(e) => setCancela(e.target.value === 'si' ? 'si' : 'no')}>
                <option value="si">Sí, queda pagada</option>
                <option value="no">No, es a cuenta</option>
              </Seleccion>
              {detraccionPendiente && (
                <p className="mt-1 text-xs text-aviso">
                  Falta depositar {montoEntero(saldo.saldoDetraccion, 'PEN')} de detracción: regístrala antes de cancelar, o deja este pago a cuenta.
                </p>
              )}
            </Campo>
            <Campo
              etiqueta={aLaDetraccion ? 'N.º de la constancia o de operación' : 'N.º de operación'}
              htmlFor={campo('operacion')}
              ayuda={aLaDetraccion ? 'El de la constancia de depósito de la detracción.' : 'El que da el banco, si lo hay.'}
            >
              <Entrada id={campo('operacion')} name="operacion" maxLength={60} autoComplete="off" className="tabular" />
            </Campo>
            <Campo etiqueta="Factura o recibo del proveedor" htmlFor={campo('comprobante')} ayuda="Su número, si ya lo entregó: E001-45.">
              <Entrada id={campo('comprobante')} name="comprobante" maxLength={30} autoComplete="off" className="tabular uppercase" />
            </Campo>
            <CuentaDeLaCaja key={destino} cuentas={cuentas} monedaDocumento={monedaDelPago} tipo="pago" dia={dia} prefijo={`servicio-${ordenServicioId}`} />
          </div>
          <Campo etiqueta={aLaDetraccion ? 'Constancia del depósito' : 'Voucher o constancia del pago'} htmlFor={campo('archivo')} requerido>
            <ElegirArchivo id={campo('archivo')} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Registrar el pago" disabled={cuentas.length === 0} />
        </form>
      </Ventana>
    </>
  )
}

/** Anular con su motivo un pago de servicio mal registrado: la orden vuelve a quedar por pagar. */
export function AnularPagoServicio({ pagoId }: { pagoId: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularPagoServicio, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  })
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} data-anular-pago-servicio={pagoId}>
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Anular el pago"
        descripcion="Queda en el historial con su motivo y su voucher. La orden de servicio vuelve a quedar por pagar y la caja diaria anula su egreso."
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={pagoId} />
          <Campo etiqueta="Motivo" htmlFor={`anular-pago-servicio-${pagoId}`} requerido>
            <AreaTexto id={`anular-pago-servicio-${pagoId}`} name="motivo" required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}

/**
 * Tesorería paga una factura de compra con su voucher: el día, lo pagado, el
 * número de operación y la cuenta de la caja de la que salió —la caja diaria se
 * mueve sola—. El voucher sube primero a Storage y, si el pago no entra,
 * se retira. El id del pago vive fuera de la ventana (`useIdDelEnvio`): un
 * reintento no registra otro, y si aquel entró, la ventana lo dice al volver a
 * abrirse.
 */
export function PagarFactura({
  adquisicionId,
  numero,
  proveedor,
  hoy,
  saldo,
  codigoMoneda,
  cuentas,
  paraPagar,
}: {
  adquisicionId: string
  numero: string
  proveedor: string
  hoy: string
  saldo: number
  codigoMoneda: CodigoMoneda
  cuentas: CuentaParaPagar[]
  /** La factura, sus OC y las cuentas del proveedor, a la vista mientras se paga. */
  paraPagar?: ReactNode
}) {
  const pago = useIdDelEnvio('pago_factura', undefined, adquisicionId)
  const [abierta, setAbierta] = useState(false)
  // El día escrito decide qué se dice de la cuenta (antes de su inicio, o cerrada).
  const [dia, setDia] = useState(hoy)
  // De qué cuenta salió, o por qué la caja no se movió: lo dice la página, porque este botón desaparece si el pago cancela el documento.
  const avisar = useAvisoDeLaCaja()

  async function pagar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!(archivo instanceof File) || archivo.name === '') return { ok: false, error: 'Adjunta el voucher del pago.' }
    if (!pago.id) return { ok: false, error: 'Vuelve a abrir el formulario del pago.' }
    pago.salio()
    return subirArchivoFinanzas(BUCKET_PAGOS_FACTURAS, adquisicionId, archivo, TIPOS_COMPROBANTE_PAGO, (ruta) => {
      datos.set('ruta', ruta)
      return registrarPagoFactura(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(
    pagar,
    (r) => {
      setAbierta(false)
      pago.otro()
      avisar(r.mensaje ?? null)
    },
    { alYaEntrar: pago.otro },
  )
  const campo = (nombre: string) => `${nombre}-${adquisicionId}`

  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        onClick={() => {
          avisar(null)
          setDia(hoy)
          pago.abrir()
          setAbierta(true)
        }}
        data-pagar-factura={numero}
      >
        <Wallet aria-hidden className="size-4" />
        Registrar pago
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Pago de la factura ${numero}`}
        descripcion={`${conPunto(proveedor)} Falta pagar ${montoEntero(saldo, codigoMoneda)}.`}
        ancho="md"
      >
        <EnvioAnterior texto={pago.anterior} />
        <form onSubmit={alEnviar} className="space-y-4">
          <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />
          {paraPagar}
          <input type="hidden" name="id" value={pago.id ?? ''} />
          <input type="hidden" name="adquisicion_id" value={adquisicionId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Día del pago" htmlFor={campo('fecha')} requerido>
              <Entrada id={campo('fecha')} name="fecha" type="date" required value={dia} onChange={(e) => setDia(e.target.value)} max={hoy} />
            </Campo>
            <Campo etiqueta={`Importe pagado (${codigoMoneda === 'USD' ? 'dólares' : 'soles'})`} htmlFor={campo('monto')} requerido>
              <ImportePropuesto
                saldo={saldo}
                id={campo('monto')}
                name="monto"
                type="number"
                inputMode="decimal"
                min="0.01"
                max={saldo > 0 ? saldo.toFixed(2) : undefined}
                step="0.01"
                required
                className="tabular"
              />
            </Campo>
            <Campo etiqueta="N.º de operación" htmlFor={campo('referencia')} requerido ayuda="El que da el banco en la constancia.">
              <Entrada id={campo('referencia')} name="referencia" minLength={3} maxLength={120} required autoComplete="off" className="tabular" />
            </Campo>
            <CuentaDeLaCaja cuentas={cuentas} monedaDocumento={codigoMoneda} tipo="pago" dia={dia} prefijo={`factura-${adquisicionId}`} />
          </div>
          <Campo etiqueta="Voucher o constancia del pago" htmlFor={campo('archivo')} requerido>
            <ElegirArchivo id={campo('archivo')} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Registrar el pago" disabled={cuentas.length === 0} />
        </form>
      </Ventana>
    </>
  )
}

/** Anular con su motivo un pago de factura mal registrado: la factura vuelve a su saldo. */
export function AnularPagoFactura({ pagoId }: { pagoId: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularPagoFactura, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  })
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} data-anular-pago-factura={pagoId}>
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Anular el pago"
        descripcion="Queda en el historial con su motivo y su voucher. La factura vuelve a su saldo y la caja diaria anula su egreso."
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={pagoId} />
          <Campo etiqueta="Motivo" htmlFor={`anular-pago-factura-${pagoId}`} requerido>
            <AreaTexto id={`anular-pago-factura-${pagoId}`} name="motivo" required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}

/**
 * Tesorería paga una OC con boleta directo, como una OS (migración
 * 20261020210000): el día, lo pagado, si la cancela o es a cuenta, el número de
 * operación, el de la boleta si ya la entregaron, la cuenta de la caja de la que
 * salió y el voucher. El voucher sube primero a `pagos-compras/{oc}/…`.
 * El id del pago vive fuera de la ventana (`useIdDelEnvio`): un reintento no
 * registra otro, y si aquel entró, la ventana lo dice al volver a abrirse.
 */
export function PagarCompra({
  ordenCompraId,
  numero,
  proveedor,
  hoy,
  saldo,
  codigoMoneda,
  cuentas,
  paraPagar,
  principal = true,
  aCuenta,
}: {
  ordenCompraId: string
  numero: string
  proveedor: string
  hoy: string
  saldo: number
  codigoMoneda: CodigoMoneda
  cuentas: CuentaParaPagar[]
  /** El PDF de la OC, su boleta y las cuentas del proveedor, a la vista mientras se paga. */
  paraPagar?: ReactNode
  /** La que el proveedor devolvió entera no se debe: pagarla es la excepción y el botón va de contorno. */
  principal?: boolean
  /**
   * La OC con factura que Contabilidad todavía no registra (regla 24, entrega 3):
   * se paga a cuenta, sin boleta. `motivo`: es el primer pago y pide por qué no
   * se espera a Contabilidad. `parciales`: las facturas parciales que ya registró;
   * lo que cubren se paga por ellas, y `saldo` es lo que queda por facturar.
   */
  aCuenta?: { motivo: boolean; parciales?: string | null; debe?: number }
}) {
  const pago = useIdDelEnvio('pago_compra', undefined, ordenCompraId)
  const [abierta, setAbierta] = useState(false)
  // El día escrito decide qué se dice de la cuenta (antes de su inicio, o cerrada).
  const [dia, setDia] = useState(hoy)
  // De qué cuenta salió, o por qué la caja no se movió: lo dice la página, porque este botón desaparece si el pago cancela la OC.
  const avisar = useAvisoDeLaCaja()

  async function pagar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: 'Adjunta el voucher del pago.' }
    if (!pago.id) return { ok: false, error: 'Vuelve a abrir el formulario del pago.' }
    // El motivo se mira antes de subir el voucher: rechazado después, el voucher
    // ya subido se quitaba y el aviso no decía cuál campo faltaba.
    if (aCuenta?.motivo) {
      const problema = problemaDelMotivo(limpiarMotivo(datos.get(CAMPO_MOTIVO_PARA_SEGUIR)), 'Contabilidad')
      if (problema) return { ok: false, error: problema }
    }
    pago.salio()
    return subirArchivoFinanzas(BUCKET_PAGOS_COMPRAS, ordenCompraId, archivo, TIPOS_COMPROBANTE_PAGO, (ruta) => {
      datos.set('ruta', ruta)
      return registrarPagoCompra(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(
    pagar,
    (r) => {
      setAbierta(false)
      pago.otro()
      avisar(r.mensaje ?? null)
    },
    { alYaEntrar: pago.otro },
  )
  const campo = (nombre: string) => `${nombre}-compra-${ordenCompraId}`
  const delMotivo = Boolean(aCuenta?.motivo) && error !== null && /por qué sigues sin esperar|El motivo va en una línea/.test(error)
  useCursorAlRechazo(enviando, delMotivo ? error : null, () => document.getElementById(campo('motivo')))

  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        variante={principal ? 'primario' : 'contorno'}
        onClick={() => {
          avisar(null)
          setDia(hoy)
          pago.abrir()
          setAbierta(true)
        }}
        data-pagar-compra={numero}
      >
        <Wallet aria-hidden className="size-4" />
        {aCuenta ? 'Pagar a cuenta' : 'Registrar pago'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Pago de la ${numero}`}
        descripcion={
          aCuenta
            ? aCuenta.parciales
              ? `${conPunto(proveedor)} Contabilidad registró ${aCuenta.parciales.includes(',') ? 'las facturas parciales' : 'la factura parcial'} ${aCuenta.parciales} y la del resto todavía no. ${
                  (aCuenta.debe ?? 0) > 0
                    ? `Lo que pagues lo ${aCuenta.parciales.includes(',') ? 'toman primero las parciales, que esperan' : 'toma primero la parcial, que espera'} ${montoEntero(aCuenta.debe ?? 0, codigoMoneda)}; lo demás queda a cuenta del proveedor: lo descuenta la primera factura suya con saldo, de esta OC o de otra.`
                    : `${aCuenta.parciales.includes(',') ? 'Las parciales ya están cubiertas' : 'La parcial ya está cubierta'}: lo que pagues queda a cuenta del proveedor, y lo descuenta la primera factura suya con saldo, de esta OC o de otra.`
                }`
              : `${conPunto(proveedor)} Va con factura y Contabilidad todavía no la registra: lo que pagues queda a cuenta del proveedor, y lo descuenta la primera factura suya con saldo, de esta OC o de otra.`
            : `${conPunto(proveedor)} Falta pagar ${montoEntero(saldo, codigoMoneda)}; va con boleta, sin IGV.`
        }
        ancho="md"
      >
        <EnvioAnterior texto={pago.anterior} />
        <form onSubmit={alEnviar} className="space-y-4">
          <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />
          {paraPagar}
          <input type="hidden" name="id" value={pago.id ?? ''} />
          <input type="hidden" name="orden_compra_id" value={ordenCompraId} />
          {aCuenta && (
            <>
              <input type="hidden" name="con_factura" value="si" />
              <input type="hidden" name="cancela" value="no" />
              <input type="hidden" name="comprobante" value="" />
            </>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Día del pago" htmlFor={campo('fecha')} requerido>
              <Entrada id={campo('fecha')} name="fecha_pago" type="date" required value={dia} onChange={(e) => setDia(e.target.value)} max={hoy} />
            </Campo>
            <Campo
              etiqueta={`Importe pagado (${codigoMoneda === 'USD' ? 'dólares' : 'soles'})`}
              htmlFor={campo('monto')}
              requerido
              ayuda={aCuenta ? `A cuenta, hasta ${montoEntero(saldo, codigoMoneda)}.` : undefined}
            >
              {/* A cuenta no se propone el total: suele ser un adelanto, y el total propuesto se pagaba entero sin querer. */}
              <ImportePropuesto
                saldo={aCuenta ? 0 : saldo}
                id={campo('monto')}
                name="monto"
                type="number"
                inputMode="decimal"
                min="0.01"
                max={saldo > 0 ? saldo.toFixed(2) : undefined}
                step="0.01"
                required
                className="tabular"
              />
            </Campo>
            {!aCuenta && (
              <Campo etiqueta="¿Cancela la OC?" htmlFor={campo('cancela')} requerido ayuda="«A cuenta» si todavía falta pagarle al proveedor; si llega al total, se cancela sola.">
                <Seleccion id={campo('cancela')} name="cancela" defaultValue="si">
                  <option value="si">Sí, queda pagada</option>
                  <option value="no">No, es a cuenta</option>
                </Seleccion>
              </Campo>
            )}
            <Campo etiqueta="N.º de operación" htmlFor={campo('operacion')} ayuda="El que da el banco, si lo hay.">
              <Entrada id={campo('operacion')} name="operacion" maxLength={60} autoComplete="off" className="tabular" />
            </Campo>
            {!aCuenta && (
              <Campo etiqueta="Boleta, nota de venta o recibo" htmlFor={campo('comprobante')} ayuda="Su número, si ya la entregaron: B001-45.">
                <Entrada id={campo('comprobante')} name="comprobante" minLength={3} maxLength={30} autoComplete="off" className="tabular uppercase" />
              </Campo>
            )}
            <CuentaDeLaCaja cuentas={cuentas} monedaDocumento={codigoMoneda} tipo="pago" dia={dia} prefijo={`compra-${ordenCompraId}`} />
          </div>
          <Campo etiqueta="Voucher o constancia del pago" htmlFor={campo('archivo')} requerido>
            <ElegirArchivo id={campo('archivo')} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          {aCuenta?.motivo && (
            <MotivoParaSeguir
              falta={
                aCuenta.parciales
                  ? 'Contabilidad todavía no registra la factura del resto de esta compra.'
                  : 'Contabilidad todavía no registra la factura de esta compra.'
              }
              espera="Contabilidad"
              luego="pagas a cuenta con tu voucher y Contabilidad recibe el aviso. La primera factura de este proveedor con saldo, de esta OC o de otra, toma el pago, y en «Facturas por pagar» ya figura descontado."
              ejemplo="Ej.: el proveedor no despacha sin el adelanto"
              idCampo={campo('motivo')}
              error={delMotivo ? (error ?? undefined) : undefined}
            />
          )}
          <PieDeVentana
            error={delMotivo ? null : error}
            enviando={enviando}
            alCancelar={() => setAbierta(false)}
            texto={aCuenta ? 'Registrar el pago a cuenta' : 'Registrar el pago'}
            disabled={cuentas.length === 0}
          />
        </form>
      </Ventana>
    </>
  )
}

/**
 * Anular con su motivo un pago de OC con boleta mal registrado. La ventana dice
 * qué pasa con la OC: si le llegó su comprobante, ya no se paga aquí, sino por
 * él; y si le queda otro pago directo vigente, ese también se anula antes.
 *
 * `queQueda` lo arma la página con los pagos que se ven: lo mismo que dirá el aviso de después.
 * `etiqueta` dice cuál pago anula: con dos, el lector de pantalla leía «Anular» dos veces.
 *
 * Primero pregunta qué pasó (undécima vuelta): un pago bien hecho no se anula.
 * Si el proveedor lo devolvió, se registra la devolución; si lo tomó a cuenta
 * de su factura en otra moneda, se pasa al cambio. Solo «no salió» deja anular.
 */
export function AnularPagoCompra({
  pagoId,
  compraId,
  etiqueta,
  queQueda,
  puedeDevolver,
  alCambio,
  tomadoAMano,
  aCuenta = false,
}: {
  pagoId: string
  compraId: string
  etiqueta: string
  queQueda: string
  /**
   * El pago a cuenta de una OC con factura (regla 24): no lleva devoluciones,
   * así que lo devuelto por el proveedor también se anula, con su motivo. Hay
   * una sola salida: la ventana no pregunta qué pasó, pide el motivo.
   */
  aCuenta?: boolean
  /** Quien mira lleva la caja y a la OC le queda algo que el proveedor pueda devolver. */
  puedeDevolver: boolean
  /** Lo pagado por la boleta espera a su factura en otra moneda. */
  alCambio: { factura: string; moneda: string } | null
  /** La factura que tomó a mano lo pagado por la boleta: mientras lo tenga, no hay nada que devolver. */
  tomadoAMano: { facturaId: string | null; factura: string } | null
}) {
  const [abierta, setAbierta] = useState(false)
  const [quePaso, setQuePaso] = useState<'no_salio' | 'devolvio' | 'al_cambio' | null>(null)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularPagoCompra, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  })
  const opciones = aCuenta
    ? []
    : [
        { valor: 'no_salio' as const, texto: 'No salió, o salió de otra cuenta o por otro monto: lo anulo y, si hace falta, lo registro bien.' },
        { valor: 'devolvio' as const, texto: 'El proveedor me lo devolvió, todo o en parte.' },
        ...(alCambio ? [{ valor: 'al_cambio' as const, texto: `El proveedor lo tomó a cuenta de su factura en ${alCambio.moneda}.` }] : []),
      ]
  // Cierra esta y abre la ventana de la OC que corresponde: la devolución o el cambio no se anotan anulando.
  const irA = (ventana: 'devolucion' | 'al-cambio') => {
    setAbierta(false)
    abrirVentanaDeLaBoleta(ventana, compraId)
  }
  return (
    <>
      <Boton
        type="button"
        variante="fantasma"
        tamano="sm"
        onClick={() => {
          setQuePaso(aCuenta ? 'no_salio' : null)
          setAbierta(true)
        }}
        data-anular-pago-compra={pagoId}
        aria-label={`Anular ${etiqueta}`}
      >
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo="Anular el pago" ancho="md">
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={pagoId} />
          {aCuenta ? (
            <>
              {/* Un solo camino: la acción pide igual qué pasó, y a cuenta solo cabe «no salió» (o salió mal). */}
              <input type="hidden" name="que_paso" value="no_salio" />
              <input type="hidden" name="a_cuenta" value="si" />
              <p className="text-sm text-texto">
                No salió, salió de otra cuenta o por otro monto, o el proveedor lo devolvió: se anula con su motivo y, si hace falta,
                se registra bien. Si lo devolvió, escribe en el motivo el día y la operación de la devolución.
              </p>
            </>
          ) : (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium text-texto">¿Qué pasó con este pago?</legend>
              {opciones.map((o) => (
              <label
                key={o.valor}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave"
              >
                <input
                  type="radio"
                  name="que_paso"
                  value={o.valor}
                  required
                  checked={quePaso === o.valor}
                  onChange={() => setQuePaso(o.valor)}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--acento)]"
                />
                <span>{o.texto}</span>
              </label>
              ))}
            </fieldset>
          )}
          {quePaso === 'no_salio' && (
            <>
              <p className="text-sm text-texto-suave">Queda en el historial con su motivo y su voucher, y la caja diaria anula su egreso. {queQueda}</p>
              <Campo etiqueta="Motivo" htmlFor={`anular-pago-compra-${pagoId}`} requerido>
                <AreaTexto id={`anular-pago-compra-${pagoId}`} name="motivo" required minLength={10} maxLength={500} />
              </Campo>
            </>
          )}
          {quePaso === 'devolvio' && (
            <p role="status" className="text-sm text-texto">
              No se anula: lo que salió, salió.{' '}
              {puedeDevolver ? (
                'Registra lo que entró con «Registrar devolución»; la OC y su factura se rehacen solas.'
              ) : tomadoAMano ? (
                <>
                  Pero lo pagado por la boleta ya lo tomó a mano la factura{' '}
                  {tomadoAMano.facturaId ? (
                    <a
                      href={`#factura-${tomadoAMano.facturaId}`}
                      onClick={() => setAbierta(false)}
                      className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
                    >
                      {tomadoAMano.factura}
                    </a>
                  ) : (
                    tomadoAMano.factura
                  )}
                  : primero, en esa factura, «Deshacer»; después registra lo que entró con «Registrar devolución».
                </>
              ) : (
                'Lo que entró se registra con «Registrar devolución»; la OC y su factura se rehacen solas.'
              )}
            </p>
          )}
          {quePaso === 'al_cambio' && alCambio && (
            <p role="status" className="text-sm text-texto">
              No se anula: usa «La factura lo toma al cambio», y la factura {alCambio.factura} lo toma.
            </p>
          )}
          <PieDeVentana
            error={error}
            enviando={enviando}
            alCancelar={() => setAbierta(false)}
            texto={quePaso === 'no_salio' ? 'Anular' : undefined}
            variante="peligro"
          >
            {quePaso === 'devolvio' && puedeDevolver && (
              <Boton type="button" onClick={() => irA('devolucion')} data-ir-a-devolucion={pagoId}>
                <HandCoins aria-hidden className="size-4" />
                Registrar devolución
              </Boton>
            )}
            {quePaso === 'al_cambio' && alCambio && (
              <Boton type="button" onClick={() => irA('al-cambio')} data-ir-al-cambio={pagoId}>
                <ArrowLeftRight aria-hidden className="size-4" />
                La factura lo toma al cambio
              </Boton>
            )}
          </PieDeVentana>
        </form>
      </Ventana>
    </>
  )
}

/**
 * La OC con boleta de antes de que Tesorería registrara esos pagos se dio por
 * pagada fuera del sistema. Si no se pagó, Tesorería la pasa a Cuentas por
 * pagar desde Adquisiciones (migración 20261020210000); no vuelve atrás.
 *
 * Va en toda OC con boleta que Tesorería paga y solo muestra el botón mientras
 * está «fuera del sistema»: al refrescar, el botón se va y el componente se
 * queda, con lo que dijo la acción y el foco en ese aviso.
 */
export function PasarCompraATesoreria({ compraId, numero, fueraDelSistema }: { compraId: string; numero: string; fueraDelSistema: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const aviso = useRef<HTMLParagraphElement>(null)
  const { alEnviar, enviando, error } = useEnvio(pasarCompraATesoreria, (r) => {
    setAbierta(false)
    setMensaje(r.mensaje ?? `La ${numero} pasó a Cuentas por pagar.`)
  })
  useEffect(() => {
    if (mensaje && !fueraDelSistema) aviso.current?.focus()
  }, [mensaje, fueraDelSistema])
  if (!fueraDelSistema) {
    return mensaje ? (
      <p ref={aviso} tabIndex={-1} role="status" className="text-texto outline-none">
        {mensaje}
      </p>
    ) : null
  }
  return (
    <>
      <Boton type="button" variante="contorno" tamano="sm" onClick={() => setAbierta(true)} data-pasar-compra={compraId}>
        <Undo2 aria-hidden className="size-4" />
        No se pagó
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`La ${numero} no se pagó`}
        descripcion="Es de antes de que Tesorería registrara el pago de las OC con boleta y se dio por pagada fuera del sistema. Si no se pagó, pasa a Cuentas por pagar y ahí la pagas con su voucher. No vuelve atrás."
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={compraId} />
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Pasar a Cuentas por pagar" />
        </form>
      </Ventana>
    </>
  )
}
