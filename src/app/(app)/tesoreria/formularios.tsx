'use client'

import { ArrowLeftRight, Ban, HandCoins, Undo2, Wallet } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'

import { MotivoParaSeguir } from '@/components/compras/motivo-para-seguir'
import { useAvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CuentaDeLaCaja, SinCuentasEnLaCaja } from '@/components/finanzas/cuenta-de-la-caja'
import { ImportePropuesto } from '@/components/finanzas/importe-propuesto'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana, SoloCerrar } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoFinanzas } from '@/lib/archivos-finanzas'
import { SALVO_LO_ANOTADO, type CuentaParaPagar } from '@/lib/dominio/caja'
import { trasElPagoDelServicio, type DestinoPagoServicio, type SaldoDeServicio } from '@/lib/dominio/detraccion'
import {
  BUCKET_COBROS_VENTA,
  BUCKET_PAGOS_COMPRAS,
  BUCKET_PAGOS_FACTURAS,
  BUCKET_PAGOS_SERVICIO,
  FALTA_CAMBIO,
  MAXIMO_MB_FINANZAS,
  TIPOS_COMPROBANTE_PAGO,
} from '@/lib/dominio/finanzas'
import { CAMPO_MOTIVO_PARA_SEGUIR, limpiarMotivo, problemaDelMotivo } from '@/lib/dominio/seguir-sin-esperar'
import { deLaFila, laCompilacionDeLaPestana, useCursorAlRechazo, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { moneda, type CodigoMoneda } from '@/lib/format'
import { cn } from '@/lib/utils'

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
  const [escrito, setEscrito] = useState<string | null>(null)
  const [cancela, setCancela] = useState<'si' | 'no'>('no')
  // «Sí» se contestó mirando lo que faltaba: si eso cambió con la ventana abierta, se vuelve a preguntar.
  const [faltaba, setFaltaba] = useState(saldo)
  if (faltaba !== saldo) {
    setFaltaba(saldo)
    setCancela('no')
  }
  // A qué cuenta entró, o por qué la caja no se movió: lo dice la página, porque este botón desaparece si la factura queda cobrada.
  const avisar = useAvisoDeLaCaja()

  async function cobrar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!(archivo instanceof File) || archivo.name === '') return { ok: false, error: 'Adjunta el voucher del cobro.' }
    if (!cobro.id) return { ok: false, error: 'Vuelve a abrir el formulario del cobro.' }
    datos.set('compilacion', laCompilacionDeLaPestana() ?? '')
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
  // Lo que faltaría después de este cobro. Pagada de menos no se avisa en ningún otro lado: la factura dejaría de estar por cobrar.
  const importe = Number(escrito ?? saldo)
  const quedaria = importe > 0 && importe < saldo ? Math.round((saldo - importe) * 100) / 100 : 0
  const siQueda =
    quedaria <= 0
      ? null
      : cancela === 'si'
        ? `Se da por cobrada con ${montoEntero(quedaria, codigoMoneda)} menos: solo si es la detracción, la retención u otro descuento.`
        : `Quedarían ${montoEntero(quedaria, codigoMoneda)} por cobrar.`

  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        onClick={() => {
          avisar(null)
          setDia(hoy)
          setEscrito(null)
          setCancela('no')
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
        <form onSubmit={(e) => alEnviar(e, (datos) => setEscrito(String(datos.get('monto'))))} className="space-y-4">
          <SinCuentasEnLaCaja cuentas={cuentas} tipo="cobro" />
          <input type="hidden" name="id" value={cobro.id ?? ''} />
          <input type="hidden" name="factura_id" value={facturaId} />
          <input type="hidden" name="falta_al_abrir" value={saldo} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Día del cobro" htmlFor={campo('fecha')} requerido>
              <Entrada id={campo('fecha')} name="fecha" type="date" required value={dia} onChange={(e) => setDia(e.target.value)} max={hoy} />
            </Campo>
            <Campo etiqueta={`Importe cobrado (${codigoMoneda === 'USD' ? 'dólares' : 'soles'})`} htmlFor={campo('monto')} requerido>
              <ImportePropuesto
                saldo={saldo}
                alEscribir={setEscrito}
                fijo={escrito !== null}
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
              <Seleccion
                id={campo('cancela')}
                name="cancela"
                value={cancela}
                onChange={(e) => setCancela(e.target.value === 'si' ? 'si' : 'no')}
                aria-describedby={siQueda ? campo('queda') : undefined}
              >
                <option value="no">No, es a cuenta</option>
                <option value="si">Sí, queda cobrada</option>
              </Seleccion>
              {siQueda && (
                <p id={campo('queda')} data-lo-que-queda className={cn('mt-1 text-xs', cancela === 'si' ? 'text-aviso' : 'text-texto-suave')}>
                  {siQueda}
                </p>
              )}
            </Campo>
            <Campo etiqueta="N.º de operación" htmlFor={campo('operacion')} ayuda="El que da el banco, si lo hay.">
              <Entrada id={campo('operacion')} name="operacion" maxLength={60} autoComplete="off" className="tabular" />
            </Campo>
            <CuentaDeLaCaja cuentas={cuentas} monedaDocumento={codigoMoneda} tipo="cobro" dia={dia} monto={escrito ?? saldo} prefijo={`cobro-${facturaId}`} />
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

/**
 * Anular con su motivo un cobro mal registrado: la factura vuelve a deber lo que
 * faltaría cobrar. El que dejó cobrada la factura contó los de antes, así que se
 * anula primero (migración 20270104100000): en los otros, la ventana lo dice.
 */
export function AnularCobro({ cobroId, etiqueta, primero }: { cobroId: string; /** «el cobro del 12/12/2026 por S/ 600.00» */ etiqueta: string; /** «S/ 600.00 del 12/12/2026»: el que hay que anular antes. */ primero?: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularCobroFactura, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  }, deLaFila(cobroId, `la anulación de ${etiqueta}`))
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
        descripcion={
          primero
            ? `El cobro de ${primero} dejó cobrada la factura contando este. Anula primero ese; después anula este y vuelve a registrar lo que de verdad quedó cobrado.`
            : `Queda en el historial con su motivo y su voucher. La factura vuelve a deber lo que faltaría cobrar, y la caja diaria anula su ingreso, ${SALVO_LO_ANOTADO}.`
        }
        ancho="md"
      >
        {primero ? (
          <SoloCerrar alCerrar={() => setAbierta(false)} />
        ) : (
          <form onSubmit={alEnviar} className="space-y-4">
            <input type="hidden" name="id" value={cobroId} />
            <Campo etiqueta="Motivo" htmlFor={`anular-cobro-${cobroId}`} requerido>
              <AreaTexto id={`anular-cobro-${cobroId}`} name="motivo" required minLength={10} maxLength={500} />
            </Campo>
            <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
          </form>
        )}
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
  llevaIgv,
  codigoMoneda,
  cuentas,
  paraPagar,
  paraLaDetraccion,
  principal = true,
}: {
  ordenServicioId: string
  numero: string
  proveedor: string
  hoy: string
  saldo: SaldoDeServicio
  /** Lo marca Logística: sin él, el total es el monto de la orden. */
  llevaIgv: boolean
  codigoMoneda: CodigoMoneda
  cuentas: CuentaParaPagar[]
  /** Los documentos de la OS y las cuentas del proveedor, a la vista mientras se paga. */
  paraPagar?: ReactNode
  /** Lo mismo con su cuenta del Banco de la Nación, cuando se deposita la detracción. */
  paraLaDetraccion?: ReactNode
  /** Lleno solo en la que ya le toca a Tesorería; la que espera a otro también se paga, con contorno. */
  principal?: boolean
}) {
  const conDetraccion = saldo.detraccion > 0
  // Si Contabilidad le quita la detracción con la ventana abierta, se sigue viendo qué parte se eligió: mandaba «al
  // proveedor» sin decirlo, con la constancia del depósito (auditoría del 2026-12-23).
  const [preguntaQue, setPreguntaQue] = useState(conDetraccion)
  if (conDetraccion && !preguntaQue) setPreguntaQue(true)
  // Primero lo que falta al proveedor; si ya se le pagó, la detracción.
  const destinoInicial: DestinoPagoServicio = saldo.saldoProveedor > 0 || saldo.saldoDetraccion <= 0 ? 'PROVEEDOR' : 'DETRACCION'
  const pago = useIdDelEnvio('pago_servicio', undefined, ordenServicioId)
  const [abierta, setAbierta] = useState(false)
  const [destino, setDestino] = useState<DestinoPagoServicio>(destinoInicial)
  const [escrito, setEscrito] = useState<string | null>(null)
  // Sin tocarla, la respuesta sale del importe: «Sí» solo si con él no queda nada por pagar.
  const [respuesta, setRespuesta] = useState<'si' | 'no' | null>(null)
  // «Sí» se contestó mirando lo que faltaba: si eso cambió con la ventana abierta, vuelve a salir del importe.
  const faltaAhora = `${saldo.saldoProveedor}|${saldo.saldoDetraccion}`
  const [faltaba, setFaltaba] = useState(faltaAhora)
  if (faltaba !== faltaAhora) {
    setFaltaba(faltaAhora)
    if (respuesta === 'si') setRespuesta(null)
  }
  // El día escrito decide qué se dice de la cuenta (antes de su inicio, o cerrada).
  const [dia, setDia] = useState(hoy)
  // De qué cuenta salió, o por qué la caja no se movió: lo dice la página, porque este botón desaparece si el pago cancela el documento.
  const avisar = useAvisoDeLaCaja()

  async function pagar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!(archivo instanceof File) || archivo.name === '') return { ok: false, error: 'Adjunta el comprobante del pago.' }
    if (!pago.id) return { ok: false, error: 'Vuelve a abrir el formulario del pago.' }
    datos.set('compilacion', laCompilacionDeLaPestana() ?? '')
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
  const queda = trasElPagoDelServicio(saldo, destino, escrito ?? propuesto)
  const quedaPagada = queda.proveedor === 0 && queda.detraccion === 0
  const cancela = respuesta ?? (quedaPagada ? 'si' : 'no')
  const loQueQueda = [
    queda.proveedor > 0 && `${montoEntero(queda.proveedor, codigoMoneda)} al proveedor`,
    queda.detraccion > 0 && `${montoEntero(queda.detraccion, 'PEN')} de detracción`,
  ].filter(Boolean)
  // Cancelar con la detracción sin depositar no entra: se avisa antes de enviar. Con menos al proveedor sí: es un descuento.
  const siCancela =
    queda.detraccion > 0
      ? `Falta depositar ${montoEntero(queda.detraccion, 'PEN')} de detracción: regístrala antes de cancelar, o deja este pago a cuenta.`
      : queda.proveedor > 0
        ? `Se da por pagada con ${montoEntero(queda.proveedor, codigoMoneda)} menos para el proveedor: solo si te los descontó.`
        : null
  // Con un importe que no entra no se dice lo que quedaría: el aviso del importe es el que vale.
  const siQueda = queda.pasa
    ? null
    : cancela === 'si'
      ? siCancela
      : quedaPagada
        ? 'Con este pago no queda nada por pagar: elige «Sí, queda pagada».'
        : `Quedan por pagar ${loQueQueda.join(' y ')}.`
  const falta = [
    saldo.saldoProveedor > 0 && `${montoEntero(saldo.saldoProveedor, codigoMoneda)} al proveedor`,
    saldo.saldoDetraccion > 0 && `${montoEntero(saldo.saldoDetraccion, 'PEN')} de detracción`,
  ].filter(Boolean)
  const elTotal = `el total de ${montoEntero(saldo.total, codigoMoneda)}${llevaIgv ? ' con IGV' : ''}`
  const descripcion = `${conPunto(proveedor)} ${falta.length > 0 ? `Falta pagar ${falta.join(' y ')}, d${elTotal}.` : `Ya se pagó ${elTotal}.`}${llevaIgv ? '' : ' La orden no lleva IGV.'}`

  return (
    <>
      <Boton
        type="button"
        variante={principal ? 'primario' : 'contorno'}
        tamano="sm"
        onClick={() => {
          avisar(null)
          setDia(hoy)
          setEscrito(null)
          setDestino(destinoInicial)
          setPreguntaQue(conDetraccion)
          setRespuesta(null)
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
        <form onSubmit={(e) => alEnviar(e, (datos) => setEscrito(String(datos.get('monto'))))} className="space-y-4">
          <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />
          {aLaDetraccion && paraLaDetraccion ? paraLaDetraccion : paraPagar}
          <input type="hidden" name="id" value={pago.id ?? ''} />
          <input type="hidden" name="orden_servicio_id" value={ordenServicioId} />
          <input type="hidden" name="falta_al_abrir" value={saldo.saldoProveedor} />
          <input type="hidden" name="detraccion_al_abrir" value={saldo.saldoDetraccion} />
          {!preguntaQue && <input type="hidden" name="destino" value="PROVEEDOR" />}
          <div className="grid gap-4 sm:grid-cols-2">
            {preguntaQue && (
              <Campo
                etiqueta="¿Qué pagas?"
                htmlFor={campo('destino')}
                requerido
                className="sm:col-span-2"
                ayuda={
                  conDetraccion
                    ? `Al proveedor se le paga el total con IGV menos la detracción (${montoEntero(saldo.alProveedor, codigoMoneda)}). La detracción (${montoEntero(saldo.detraccion, 'PEN')}) se deposita en soles en su cuenta del Banco de la Nación.`
                    : llevaIgv
                      ? 'La orden ya no lleva detracción: el total con IGV va al proveedor.'
                      : 'La orden ya no lleva IGV ni detracción: el total va al proveedor.'
                }
              >
                <Seleccion
                  id={campo('destino')}
                  name="destino"
                  value={destino}
                  onChange={(e) => {
                    const elegido = e.target.value === 'DETRACCION' ? 'DETRACCION' : 'PROVEEDOR'
                    setDestino(elegido)
                    setEscrito(null)
                    setRespuesta(null)
                  }}
                >
                  <option value="PROVEEDOR">
                    Al proveedor ({saldo.saldoProveedor > 0 ? `falta ${montoEntero(saldo.saldoProveedor, codigoMoneda)}` : 'ya está pagado'})
                  </option>
                  <option value="DETRACCION">
                    {/* Corta: a 390 el texto largo se cortaba en el campo cerrado. Dónde se deposita lo dice la ayuda. */}
                    La detracción ({!conDetraccion ? 'ya no lleva' : saldo.saldoDetraccion > 0 ? `falta ${montoEntero(saldo.saldoDetraccion, 'PEN')}` : 'ya está depositada'})
                  </option>
                </Seleccion>
              </Campo>
            )}
            <Campo etiqueta="Día del pago" htmlFor={campo('fecha')} requerido>
              <Entrada id={campo('fecha')} name="fecha_pago" type="date" required value={dia} onChange={(e) => setDia(e.target.value)} max={hoy} />
            </Campo>
            <Campo
              etiqueta={`Importe pagado (${monedaDelPago === 'USD' ? 'dólares' : 'soles'})`}
              htmlFor={campo('monto')}
              requerido
              error={
                !queda.pasa
                  ? undefined
                  : propuesto > 0
                    ? `Pasa de lo que falta ${aLaDetraccion ? 'de la detracción' : 'pagarle al proveedor'}: ${montoEntero(propuesto, monedaDelPago)}.`
                    : aLaDetraccion
                      ? conDetraccion ? 'La detracción ya está depositada.' : 'La orden ya no lleva detracción.'
                      : 'Al proveedor ya se le pagó todo lo que le toca.'
              }
            >
              {/* Con otra parte elegida, el importe propuesto es el de esa parte: el campo se vuelve a armar. */}
              <ImportePropuesto
                key={destino}
                saldo={propuesto}
                alEscribir={setEscrito}
                fijo={escrito !== null}
                id={campo('monto')}
                name="monto"
                type="number"
                inputMode="decimal"
                min="0.01"
                max={queda.tope > 0 ? queda.tope.toFixed(2) : undefined}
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
              <Seleccion
                id={campo('cancela')}
                name="cancela"
                value={cancela}
                onChange={(e) => setRespuesta(e.target.value === 'si' ? 'si' : 'no')}
                aria-describedby={siQueda ? campo('queda') : undefined}
              >
                <option value="si">Sí, queda pagada</option>
                <option value="no">No, es a cuenta</option>
              </Seleccion>
              {siQueda && (
                <p id={campo('queda')} data-lo-que-queda className={cn('mt-1 text-xs', cancela === 'si' || quedaPagada ? 'text-aviso' : 'text-texto-suave')}>
                  {siQueda}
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
            <CuentaDeLaCaja key={destino} cuentas={cuentas} monedaDocumento={monedaDelPago} tipo="pago" dia={dia} monto={escrito ?? (propuesto > 0 ? propuesto : '')} prefijo={`servicio-${ordenServicioId}`} />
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
export function AnularPagoServicio({ pagoId, etiqueta, primero }: { pagoId: string; /** «el pago del 12/12/2026 por S/ 142.00» */ etiqueta: string; /** «S/ 142.00 del 12/12/2026»: el que hay que anular antes. */ primero?: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularPagoServicio, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  }, deLaFila(pagoId, `la anulación de ${etiqueta}`))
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
        descripcion={
          primero
            ? `El pago de ${primero} dejó pagada la orden contando este. Anula primero ese; después anula este y vuelve a registrar lo que de verdad quedó pagado.`
            : `Queda en el historial con su motivo y su voucher. La orden de servicio vuelve a quedar por pagar y la caja diaria anula su egreso, ${SALVO_LO_ANOTADO}.`
        }
        ancho="md"
      >
        {primero ? (
          <SoloCerrar alCerrar={() => setAbierta(false)} />
        ) : (
          <form onSubmit={alEnviar} className="space-y-4">
            <input type="hidden" name="id" value={pagoId} />
            <Campo etiqueta="Motivo" htmlFor={`anular-pago-servicio-${pagoId}`} requerido>
              <AreaTexto id={`anular-pago-servicio-${pagoId}`} name="motivo" required minLength={10} maxLength={500} />
            </Campo>
            <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
          </form>
        )}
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
  noLlego = 0,
  revisar = false,
  yaPago = false,
  codigoMoneda,
  cuentas,
  paraPagar,
}: {
  adquisicionId: string
  numero: string
  proveedor: string
  hoy: string
  saldo: number
  /** De ese saldo, lo que cobra y no llegó: espera la nota de crédito y no se propone pagarlo. */
  noLlego?: number
  /** Puede cobrar lo que no llegó y no se sabe cuánto: el importe no se propone, se escribe después de mirarla. */
  revisar?: boolean
  yaPago?: boolean
  codigoMoneda: CodigoMoneda
  cuentas: CuentaParaPagar[]
  /** La factura, sus OC y las cuentas del proveedor, a la vista mientras se paga. */
  paraPagar?: ReactNode
}) {
  const pago = useIdDelEnvio('pago_factura', undefined, adquisicionId)
  const [abierta, setAbierta] = useState(false)
  // El día escrito decide qué se dice de la cuenta (antes de su inicio, o cerrada).
  const [dia, setDia] = useState(hoy)
  const [escrito, setEscrito] = useState<string | null>(null)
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
    { alYaEntrar: pago.otro, ...deLaFila(adquisicionId, `el pago de la factura ${numero} de ${proveedor}`) },
  )
  const campo = (nombre: string) => `${nombre}-${adquisicionId}`
  // Lo que cobra y no llegó no se propone; si no se sabe cuánto es, el importe se escribe a mano.
  const propuesto = revisar ? 0 : Math.max(Math.round((saldo - noLlego) * 100) / 100, 0)

  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        onClick={() => {
          avisar(null)
          setDia(hoy)
          setEscrito(null)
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
        descripcion={
          noLlego > 0
            ? `${conPunto(proveedor)} ${
                saldo - noLlego > 0.005
                  ? `Por lo que sí llegó falta pagar ${montoEntero(saldo - noLlego, codigoMoneda)}. La factura cobra también`
                  : yaPago
                    ? 'Lo que sí llegó ya está pagado. La factura cobra'
                    : 'La factura cobra solo'
              } ${montoEntero(noLlego, codigoMoneda)} de lo que no llegó: no los pagues, espera la nota de crédito.`
            : revisar
              ? `${conPunto(proveedor)} Su saldo es ${montoEntero(saldo, codigoMoneda)}, pero de su OC no llegó todo. Mira la factura: si cobra lo que no llegó, paga solo lo que sí llegó y espera la nota de crédito.`
              : `${conPunto(proveedor)} Falta pagar ${montoEntero(saldo, codigoMoneda)}.`
        }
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
                saldo={propuesto}
                alEscribir={setEscrito}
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
            <CuentaDeLaCaja cuentas={cuentas} monedaDocumento={codigoMoneda} tipo="pago" dia={dia} monto={escrito ?? (propuesto > 0 ? propuesto : '')} prefijo={`factura-${adquisicionId}`} costeo="compra" />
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
export function AnularPagoFactura({ pagoId, etiqueta }: { pagoId: string; /** «el pago del 12/12/2026 por S/ 142.00» */ etiqueta: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularPagoFactura, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  }, deLaFila(pagoId, `la anulación de ${etiqueta}`))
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
        descripcion={`Queda en el historial con su motivo y su voucher. La factura vuelve a su saldo y la caja diaria anula su egreso, ${SALVO_LO_ANOTADO}.`}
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
  noLlego = 0,
  devuelto = 0,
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
  /** Lo que vale lo que el proveedor ya no trae: `saldo` va sin eso. Si ya se le había pagado, igual se puede registrar. */
  noLlego?: number
  /** Lo que se le devolvió al proveedor y no repone, en la misma OC: tampoco se paga. */
  devuelto?: number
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
  aCuenta?: {
    motivo: boolean
    parciales?: string | null
    debe?: number
    /**
     * Las facturas registradas del proveedor con saldo que tomarían hoy este pago,
     * en el orden en que la base las toma (entrega 24B): la ventana las nombra antes
     * de pagar. `null`: no se pudo leer, y la ventana lo dice.
     */
    tomarian?: { id: string; numero: string; ordenes: string; saldo: number; de_su_oc: boolean }[] | null
    /**
     * Lo que la fila dice que falta por encima del tope: lo pagado a cuenta de esta OC que se descontaron otras
     * facturas del proveedor, y que se paga por la factura de esta OC cuando llegue (la ayuda lo explica).
     */
    otras?: number
  }
}) {
  const pago = useIdDelEnvio('pago_compra', undefined, ordenCompraId)
  const [abierta, setAbierta] = useState(false)
  // El día escrito decide qué se dice de la cuenta (antes de su inicio, o cerrada).
  const [dia, setDia] = useState(hoy)
  const [escrito, setEscrito] = useState<string | null>(null)
  // Las veces que lo que falta cambió con la ventana abierta: «¿Cancela la OC?» se vuelve a elegir.
  const [faltaCambio, setFaltaCambio] = useState(0)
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
    const r = await subirArchivoFinanzas(BUCKET_PAGOS_COMPRAS, ordenCompraId, archivo, TIPOS_COMPROBANTE_PAGO, (ruta) => {
      datos.set('ruta', ruta)
      return registrarPagoCompra(null, datos)
    })
    // Cada vez que cambia, otra vuelta: el «Sí» elegido con lo de antes tampoco vale.
    if (!r.ok && r.error.startsWith(FALTA_CAMBIO)) setFaltaCambio((n) => n + 1)
    return r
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
          setEscrito(null)
          setFaltaCambio(0)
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
              ? `${conPunto(proveedor)} Contabilidad registró ${aCuenta.parciales.includes(',') ? 'las facturas parciales' : 'la factura parcial'} ${aCuenta.parciales} y la del resto todavía no.${
                  // Con facturas que lo toman (o sin poder leerlas), adónde va lo dice el recuadro de abajo, no esta línea.
                  aCuenta.tomarian === null || (aCuenta.tomarian?.length ?? 0) > 0
                    ? ''
                    : (aCuenta.debe ?? 0) > 0
                      ? ` Lo que pagues lo ${aCuenta.parciales.includes(',') ? 'toman primero las parciales, que esperan' : 'toma primero la parcial, que espera'} ${montoEntero(aCuenta.debe ?? 0, codigoMoneda)}; lo demás queda a cuenta del proveedor.`
                      : ` ${aCuenta.parciales.includes(',') ? 'Las parciales ya están cubiertas' : 'La parcial ya está cubierta'}: lo que pagues queda a cuenta del proveedor.`
                }`
              : aCuenta.tomarian !== null && (aCuenta.tomarian?.length ?? 0) === 0
                ? `${conPunto(proveedor)} Va con factura y Contabilidad todavía no la registra: lo que pagues queda a cuenta del proveedor.`
                : `${conPunto(proveedor)} Va con factura y Contabilidad todavía no la registra.`
            : noLlego > 0
              ? devuelto > 0
                ? `${conPunto(proveedor)} Falta pagar ${montoEntero(saldo, codigoMoneda)}; va con boleta, sin IGV. No se pagan los ${montoEntero(noLlego, codigoMoneda)} de lo que no llegó ni los ${montoEntero(devuelto, codigoMoneda)} de lo que se devolvió.`
                : `${conPunto(proveedor)} Por lo que sí llegó falta pagar ${montoEntero(saldo, codigoMoneda)}; va con boleta, sin IGV. Los ${montoEntero(noLlego, codigoMoneda)} de lo que no llegó no se pagan.`
              : `${conPunto(proveedor)} Falta pagar ${montoEntero(saldo, codigoMoneda)}; va con boleta, sin IGV.`
        }
        ancho="md"
      >
        <EnvioAnterior texto={pago.anterior} />
        <form onSubmit={alEnviar} className="space-y-4">
          <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />
          {aCuenta && aCuenta.tomarian !== undefined && (
            <LoQueTomanSusFacturas facturas={aCuenta.tomarian} escrito={escrito} codigoMoneda={codigoMoneda} numero={numero} tope={saldo} />
          )}
          {paraPagar}
          <input type="hidden" name="id" value={pago.id ?? ''} />
          <input type="hidden" name="orden_compra_id" value={ordenCompraId} />
          {/* Con «Sí, queda pagada», la acción mira que no falte más que esto: otra pestaña pudo anular un pago. */}
          {!aCuenta && <input type="hidden" name="falta_al_abrir" value={saldo} />}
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
              // A la vista y fija: el tope es lo que la fila no dice, y detrás de la «i» no se veía (D1 de la segunda vuelta).
              // Adónde va lo escrito lo dice el recuadro de arriba, que no corre los campos al escribir.
              ayuda={aCuenta ? ayudaDelImporteACuenta(saldo, codigoMoneda, aCuenta.otras ?? 0) : undefined}
              ayudaEnIcono={false}
              // Con la segunda frase, en media columna eran seis renglones y un hueco al lado (D3 de la tercera vuelta).
              className={aCuenta && (aCuenta.otras ?? 0) > 0.005 ? 'sm:col-span-2' : undefined}
            >
              {/* A cuenta no se propone el total: suele ser un adelanto, y el total propuesto se pagaba entero sin querer. */}
              <ImportePropuesto
                saldo={aCuenta ? 0 : saldo}
                alEscribir={setEscrito}
                id={campo('monto')}
                name="monto"
                type="number"
                inputMode="decimal"
                min="0.01"
                // La base acepta hasta el total de la OC: lo que ya salió por lo que no llegó también se registra.
                max={saldo > 0 ? (saldo + noLlego + devuelto).toFixed(2) : undefined}
                step="0.01"
                required
                className="tabular"
              />
            </Campo>
            {!aCuenta && (
              <Campo etiqueta="¿Cancela la OC?" htmlFor={campo('cancela')} requerido ayuda="«A cuenta» si todavía falta pagarle al proveedor; si llega a lo que falta, se cancela sola.">
                {/* Si lo que falta cambió con la ventana abierta, el «Sí» que venía ya no vale: se vuelve a elegir
                    (un segundo toque con lo de antes la daba por pagada perdonando lo anulado). */}
                <Seleccion
                  key={`cancela-${faltaCambio}`}
                  id={campo('cancela')}
                  name="cancela"
                  required
                  defaultValue={faltaCambio > 0 ? '' : 'si'}
                >
                  {faltaCambio > 0 && (
                    <option value="" disabled>
                      Elige una
                    </option>
                  )}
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
            <CuentaDeLaCaja cuentas={cuentas} monedaDocumento={codigoMoneda} tipo="pago" dia={dia} monto={escrito ?? (aCuenta ? '' : saldo)} prefijo={`compra-${ordenCompraId}`} costeo="compra" />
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

/** «A», «A y la B», «A, la B y la C». */
/** Los números de las facturas, cada uno en una pieza: «F001-» y «11273» quedaban en dos renglones (P3 de diseño, quinta vuelta). */
function ListaDeNumeros({ numeros }: { numeros: string[] }) {
  return numeros.map((n, i) => (
    <Fragment key={n}>
      {i > 0 && (i === numeros.length - 1 ? ' y la ' : ', la ')}
      <span className="whitespace-nowrap">{n}</span>
    </Fragment>
  ))
}

/** Reparte un importe entre las facturas, en su orden, hasta el saldo de cada una. */
function repartirEnOrden<T extends { saldo: number }>(importe: number, facturas: T[]): (T & { toma: number })[] {
  const antes = (i: number) => facturas.slice(0, i).reduce((t, f) => t + f.saldo, 0)
  return facturas.map((f, i) => ({ ...f, toma: Math.round(Math.max(Math.min(importe - antes(i), f.saldo), 0) * 100) / 100 }))
}

/**
 * La ayuda del importe a cuenta, a la vista junto al campo: el tope y, si otras facturas del proveedor se
 * descontaron parte de lo pagado, por qué la fila dice que falta más de lo que se puede pagar aquí.
 */
function ayudaDelImporteACuenta(tope: number, codigoMoneda: CodigoMoneda, otras: number) {
  const partes = [`A cuenta, hasta ${montoEntero(tope, codigoMoneda)}.`]
  if (otras > 0.005) {
    partes.push(
      `Los otros ${montoEntero(otras, codigoMoneda)} que faltan se pagan por la factura de esta OC cuando Contabilidad la registre: lo pagado a cuenta de esta OC se lo descontaron otras facturas del proveedor.`,
    )
  }
  return partes.join(' ')
}

/**
 * Antes de pagar a cuenta, las facturas del proveedor que ya tienen saldo y que
 * tomarían el pago (regla 24, entrega 24B): sin esto la ventana decía «queda a
 * cuenta» y el pago se iba entero a la factura de otra OC, y Tesorería lo sabía
 * recién con el aviso de después. Con lo escrito, dice cuánto va a cada una y
 * cuánto queda a cuenta; el orden es el de la base (`facturas_que_toman_el_pago_a_cuenta`).
 */
function LoQueTomanSusFacturas({
  facturas,
  escrito,
  codigoMoneda,
  numero,
  tope,
}: {
  facturas: { id: string; numero: string; ordenes: string; saldo: number; de_su_oc: boolean }[] | null
  escrito: string | null
  codigoMoneda: CodigoMoneda
  numero: string
  /** Lo más que se puede pagar a cuenta: si no pasa de lo que les falta a las facturas, nada queda a cuenta. */
  tope: number
}) {
  if (facturas === null) {
    return (
      <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-facturas-que-toman="sin-leer">
        No se pudo leer si el proveedor tiene facturas registradas con saldo. Si las tiene, lo que pagues se descuenta primero de ellas y
        no queda a cuenta: míralo en «Facturas por pagar» antes de pagar.
      </p>
    )
  }
  if (facturas.length === 0) return null
  const una = facturas.length === 1
  const suma = facturas.reduce((t, f) => t + f.saldo, 0)
  const importe = Number(escrito)
  const hayImporte = escrito !== null && escrito.trim() !== '' && Number.isFinite(importe) && importe > 0
  // El reparto de lo escrito, en el mismo orden que la base: cada una toma lo que dejaron las de antes.
  const reparto = repartirEnOrden(hayImporte ? importe : 0, facturas)
  const resto = Math.round(((hayImporte ? importe : 0) - reparto.reduce((t, f) => t + f.toma, 0)) * 100) / 100
  const de = (f: { ordenes: string; de_su_oc: boolean }) => (f.de_su_oc ? 'de esta OC' : f.ordenes ? `de la ${f.ordenes}` : 'sin OC')
  return (
    <div className="space-y-2 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-facturas-que-toman>
      <p>
        {una ? 'El proveedor ya tiene una factura registrada con saldo' : `El proveedor ya tiene ${facturas.length} facturas registradas con saldo`}:
        lo que pagues se descuenta primero de {una ? 'ella' : 'ellas, en este orden'}.
      </p>
      <ul className="space-y-1">
        {reparto.map((f) => (
          // El renglón de «toma» está siempre, sin verse mientras no toma nada: al aparecer partía la fila y bajaba el
          // importe con el dedo encima (D4 de la cuarta vuelta).
          <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3" data-factura-que-toma={f.numero}>
            <span>
              <span className="tabular whitespace-nowrap font-medium">{f.numero}</span> <span className="text-texto-suave">{de(f)}</span>
            </span>
            <span className="tabular flex flex-col items-end text-right text-texto-suave sm:flex-row sm:gap-x-2">
              <span className="block whitespace-nowrap">
                le falta <span className="text-texto">{montoEntero(f.saldo, codigoMoneda)}</span>
              </span>
              <span className={`block whitespace-nowrap font-medium text-texto ${hayImporte && f.toma > 0 ? '' : 'invisible'}`} aria-hidden={hayImporte && f.toma > 0 ? undefined : true}>
                toma {montoEntero(hayImporte && f.toma > 0 ? f.toma : f.saldo, codigoMoneda)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {/* Siempre montada: la región que nace con su texto no se anuncia. Las tres frases ocupan el mismo sitio y se ve
          una: el alto es el de la más larga, y escribir el importe no corre los campos de abajo (D4 de la cuarta vuelta). */}
      <div className="grid text-texto-suave">
        {(() => {
          // Con un tope que no pasa de lo que les falta a las facturas, nada puede quedar a cuenta: ni se dice ni se
          // le guarda sitio (P3 de diseño, quinta vuelta).
          const alcanza = tope > suma + 0.005
          const ejemplo = hayImporte ? importe : suma + 1
          const quedan = `De ${montoEntero(ejemplo, codigoMoneda)}, quedan a cuenta ${montoEntero(hayImporte ? resto : 1, codigoMoneda)}: los descuenta la próxima factura del proveedor que registre Contabilidad, de la ${numero} o de otra.`
          const nada = (
            <>
              Con {montoEntero(ejemplo, codigoMoneda)} no queda nada a cuenta: todo se descuenta de la{' '}
              <ListaDeNumeros numeros={(hayImporte ? reparto.filter((f) => f.toma > 0) : facturas).map((f) => f.numero)} />.
            </>
          )
          const antes = alcanza
            ? `Solo lo que pase de ${montoEntero(suma, codigoMoneda)} queda a cuenta del proveedor.`
            : `Todo lo que pagues aquí se descuenta de ${una ? 'esa factura' : 'esas facturas'}: no queda nada a cuenta.`
          const frases: [string, ReactNode][] = [...(alcanza ? [['quedan', quedan] as [string, ReactNode]] : []), ['nada', nada], ['antes', antes]]
          const vale = hayImporte ? (resto > 0.005 ? 'quedan' : 'nada') : 'antes'
          const cola = ` Si el pago es para ${una ? 'esa factura, regístralo en ella' : 'esas facturas, regístralo en ellas'} en «Facturas por pagar».`
          return (
            <>
              <p className="[grid-area:1/1]" role="status" data-queda-a-cuenta>
                {vale === 'quedan' ? quedan : vale === 'nada' ? nada : antes}
                {cola}
              </p>
              {frases
                .filter(([clave]) => clave !== vale)
                .map(([clave, t]) => (
                  <p key={clave} className="invisible [grid-area:1/1]" aria-hidden="true">
                    {t}
                    {cola}
                  </p>
                ))}
            </>
          )
        })()}
      </div>
    </div>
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
  }, deLaFila(pagoId, `la anulación de ${etiqueta}`))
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
              <p id={`anular-pago-compra-${pagoId}-queda`} className="text-sm text-texto-suave">
                Queda en el historial con su motivo y su voucher, y la caja diaria anula su egreso, {SALVO_LO_ANOTADO}. {queQueda}
              </p>
              <Campo etiqueta="Motivo" htmlFor={`anular-pago-compra-${pagoId}`} requerido>
                {/* El foco cae aquí al elegir «No salió»: lo que va a pasar se oye con el campo. */}
                <AreaTexto
                  id={`anular-pago-compra-${pagoId}`}
                  name="motivo"
                  required
                  minLength={10}
                  maxLength={500}
                  aria-describedby={`anular-pago-compra-${pagoId}-queda`}
                />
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
