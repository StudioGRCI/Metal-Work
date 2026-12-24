'use client'

import { Ban, Wallet } from 'lucide-react'
import { useState } from 'react'

import { useAvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CuentaDeLaCaja, SinCuentasEnLaCaja } from '@/components/finanzas/cuenta-de-la-caja'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { SueldoDeLaOficina } from '@/lib/datos/sueldos-oficina'
import type { CuentaParaPagar } from '@/lib/dominio/caja'
import { cobraEnEfectivo } from '@/lib/dominio/rrhh'
import { deLaFila, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { fecha, moneda, sumarDias } from '@/lib/format'

import { AdondeVa } from './a-donde-va'
import { anularPagoSueldo, pagarSueldo } from './acciones'

type SueldoAPagar = Pick<SueldoDeLaOficina, 'id' | 'nombre' | 'desde' | 'hasta' | 'monto' | 'cuenta'>

/**
 * Tesorería registra el depósito del sueldo de una persona de la oficina: qué
 * día, cuánto y de qué cuenta de la caja salió. El id vive en el botón, para que
 * un reintento no deposite dos veces.
 */
export function PagarSueldo({ sueldo, hoy, cuentas }: { sueldo: SueldoAPagar; hoy: string; cuentas: CuentaParaPagar[] }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const pago = useIdDelEnvio('pago_oficina', undefined, sueldo.id)
  const avisar = useAvisoDeLaCaja()
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        onClick={() => {
          avisar(null)
          pago.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        aria-label={`Registrar el pago de ${sueldo.nombre}, del ${fecha(sueldo.desde)} al ${fecha(sueldo.hasta)}`}
        data-pagar-sueldo={sueldo.id}
      >
        <Wallet aria-hidden className="size-4" />
        Registrar pago
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Pagar el sueldo de ${sueldo.nombre}`}
        descripcion={`Del ${fecha(sueldo.desde)} al ${fecha(sueldo.hasta)}: ${moneda(sueldo.monto)}. Recursos Humanos recibe el aviso.`}
        ancho="sm"
      >
        <EnvioAnterior texto={pago.anterior} />
        {pago.id && (
          <FormularioPago
            key={vez}
            id={pago.id}
            sueldo={sueldo}
            hoy={hoy}
            cuentas={cuentas}
            alSalir={pago.salio}
            alYaEntrar={pago.otro}
            alCerrar={() => setAbierta(false)}
            alPagar={(mensaje) => {
              setAbierta(false)
              pago.otro()
              avisar(mensaje)
            }}
          />
        )}
      </Ventana>
    </>
  )
}

function FormularioPago({
  id,
  sueldo,
  hoy,
  cuentas,
  alSalir,
  alYaEntrar,
  alCerrar,
  alPagar,
}: {
  id: string
  sueldo: SueldoAPagar
  hoy: string
  cuentas: CuentaParaPagar[]
  alSalir: () => void
  alYaEntrar: () => void
  alCerrar: () => void
  alPagar: (mensaje: string | null) => void
}) {
  const [dia, setDia] = useState(hoy)
  // Vacío a propósito: casi siempre se retiene AFP u ONP, y con el sueldo ya puesto se registraba lo que no salió
  // de la cuenta, y el egreso que ya se anotó a mano por lo depositado no se encontraba.
  const [monto, setMonto] = useState('')
  const enEfectivo = cobraEnEfectivo(sueldo.cuenta?.tipo_cuenta)
  const { alEnviar, enviando, error } = useEnvio(
    (previo: unknown, datos: FormData) => {
      alSalir()
      return pagarSueldo(previo, datos)
    },
    (r) => alPagar(r.mensaje ?? null),
    { alYaEntrar, ...deLaFila(sueldo.id, `el pago del sueldo de ${sueldo.nombre}, del ${fecha(sueldo.desde)} al ${fecha(sueldo.hasta)},`) },
  )
  const prefijo = `pago-sueldo-${id.slice(0, 8)}`

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="pago_id" value={sueldo.id} />
      {/* Sin cuenta o en efectivo, Tesorería tiene que frenar: borde ámbar, y sin el fondo gris, donde el ámbar no se lee bien (4.43). */}
      <p
        className={`rounded-lg border px-3 py-2 text-sm text-texto ${sueldo.cuenta && !enEfectivo ? 'border-borde bg-superficie-2' : 'border-aviso bg-superficie'}`}
        data-a-donde-va
      >
        {sueldo.cuenta && !enEfectivo && <span className="text-texto-suave">A su cuenta: </span>}
        <AdondeVa cuenta={sueldo.cuenta} />
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Día del pago" htmlFor={`${prefijo}-fecha`} requerido>
          <Entrada
            id={`${prefijo}-fecha`}
            name="fecha_pago"
            type="date"
            required
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            // Lo mismo que acepta la base: hasta un mes antes de los días que paga.
            min={sumarDias(sueldo.desde, -31)}
            max={hoy}
          />
        </Campo>
        <Campo etiqueta="N.º de operación" htmlFor={`${prefijo}-operacion`} ayuda="El que da el banco, si lo hay.">
          <Entrada id={`${prefijo}-operacion`} name="operacion" maxLength={60} autoComplete="off" className="tabular" />
        </Campo>
        <div className="sm:col-span-2">
          <Campo
            etiqueta={enEfectivo ? 'Lo que se le pagó (S/)' : 'Lo que se depositó (S/)'}
            htmlFor={`${prefijo}-monto`}
            requerido
            ayuda={`Su sueldo es ${moneda(sueldo.monto)}. Si se le retuvo AFP, ONP o renta, pon lo que recibió, que es menos.`}
            ayudaEnIcono={false}
          >
            <Entrada
              id={`${prefijo}-monto`}
              name="monto"
              type="number"
              required
              min={0.01}
              max={sueldo.monto}
              step={0.01}
              inputMode="decimal"
              className="tabular"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
            />
          </Campo>
        </div>
        <CuentaDeLaCaja cuentas={cuentas} monedaDocumento="PEN" tipo="pago" dia={dia} monto={monto} prefijo={prefijo} costeo="horas" />
      </div>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCerrar} texto="Registrar el pago" disabled={cuentas.length === 0} />
    </form>
  )
}

/** Anular un pago mal registrado, con su motivo: el sueldo vuelve a quedar por pagar. */
export function AnularPagoSueldo({ pagoId, nombre, deEsosDias, caja }: {
  pagoId: string; nombre: string; deEsosDias: string
  /** Qué hace la caja diaria al anularlo (`laCajaAlAnular`). */
  caja: string
}) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularPagoSueldo, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  }, deLaFila(pagoId, `la anulación del pago del sueldo de ${nombre}, ${deEsosDias},`))
  return (
    <>
      <Boton
        type="button"
        variante="fantasma"
        tamano="sm"
        onClick={() => setAbierta(true)}
        aria-label={`Anular el pago de ${nombre}, ${deEsosDias}`}
        data-anular-pago-sueldo={pagoId}
      >
        <Ban aria-hidden className="size-4" />
        Anular pago
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular el pago de ${nombre}`}
        descripcion={`El sueldo ${deEsosDias}. No se borra: queda con su motivo, y el sueldo vuelve a quedar por pagar. Recursos Humanos recibe el aviso. ${caja}`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={pagoId} />
          <Campo etiqueta="Motivo" htmlFor={`anular-pago-sueldo-${pagoId}`} requerido>
            <AreaTexto
              id={`anular-pago-sueldo-${pagoId}`}
              name="motivo"
              required
              minLength={10}
              maxLength={300}
              rows={3}
              placeholder="Por ejemplo: se depositó desde otra cuenta."
            />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
