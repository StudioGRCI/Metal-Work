'use client'

import { Ban, Wallet } from 'lucide-react'
import { useState } from 'react'

import { useAvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CuentaDeLaCaja, SinCuentasEnLaCaja } from '@/components/finanzas/cuenta-de-la-caja'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoRxhPersonal } from '@/lib/archivos-rxh-personal'
import { SALVO_LO_ANOTADO, type CuentaParaPagar } from '@/lib/dominio/caja'
import { MAXIMO_MB_SUBCONTRATOS } from '@/lib/dominio/subcontratos'
import { deLaFila, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { fecha, moneda } from '@/lib/format'

import { anularPagoRxhPersonal, pagarRxhPersonal } from './acciones-personal'

const ACEPTA = 'application/pdf,image/jpeg,image/png,image/webp'

/** El archivo del campo, o `null` si no eligieron ninguno. Se saca del FormData: a la acción viaja solo su ruta. */
function sacarArchivo(datos: FormData): File | null {
  const archivo = datos.get('archivo')
  datos.delete('archivo')
  return archivo instanceof File && archivo.name !== '' ? archivo : null
}

type RxhAPagar = {
  id: string
  numero: string
  trabajadorId: string
  nombre: string
  fechaEmision: string
  neto: number
}

/**
 * Tesorería paga el neto del recibo por honorarios de una persona de la casa,
 * ya aprobado por Gerencia, desde una cuenta de la caja, y adjunta el voucher
 * (pedido 14). Igual que el pago del recibo de un subcontrato: el voucher sube
 * primero y, si el pago no entra, se retira; el id vive en el botón.
 */
export function PagarRxhPersonal({ recibo, hoy, cuentas }: { recibo: RxhAPagar; hoy: string; cuentas: CuentaParaPagar[] }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const pago = useIdDelEnvio('pago_rxh_personal', undefined, recibo.id)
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
        data-pagar-rxh={recibo.numero}
      >
        <Wallet aria-hidden className="size-4" />
        Registrar pago
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Pagar el recibo ${recibo.numero}`}
        descripcion={`${recibo.nombre}: se paga el neto, ${moneda(recibo.neto)}. RR. HH. recibe el aviso y ve el voucher.`}
        ancho="sm"
      >
        <EnvioAnterior texto={pago.anterior} />
        {pago.id && (
          <FormularioPago
            key={vez}
            id={pago.id}
            recibo={recibo}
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
  recibo,
  hoy,
  cuentas,
  alSalir,
  alYaEntrar,
  alCerrar,
  alPagar,
}: {
  id: string
  recibo: RxhAPagar
  hoy: string
  cuentas: CuentaParaPagar[]
  alSalir: () => void
  alYaEntrar: () => void
  alCerrar: () => void
  alPagar: (mensaje: string | null) => void
}) {
  const [dia, setDia] = useState(hoy)

  async function pagar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = sacarArchivo(datos)
    if (!archivo) return { ok: false, error: 'Adjunta el voucher del pago.' }
    alSalir()
    return subirArchivoRxhPersonal(recibo.trabajadorId, archivo, (ruta) => {
      datos.set('ruta', ruta)
      return pagarRxhPersonal(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(pagar, (r) => alPagar(r.mensaje ?? null), { alYaEntrar })
  const prefijo = `pago-rxh-${id.slice(0, 8)}`

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="rxh_id" value={recibo.id} />
      <input type="hidden" name="trabajador_id" value={recibo.trabajadorId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Día del pago" htmlFor={`${prefijo}-fecha`} requerido ayuda={`Desde el ${fecha(recibo.fechaEmision)}, fecha del recibo.`}>
          <Entrada
            id={`${prefijo}-fecha`}
            name="fecha_pago"
            type="date"
            required
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            min={recibo.fechaEmision}
            max={hoy}
          />
        </Campo>
        <Campo etiqueta="N.º de operación" htmlFor={`${prefijo}-operacion`} ayuda="El que da el banco, si lo hay.">
          <Entrada id={`${prefijo}-operacion`} name="operacion" maxLength={60} autoComplete="off" className="tabular" />
        </Campo>
        <CuentaDeLaCaja cuentas={cuentas} monedaDocumento="PEN" tipo="pago" dia={dia} monto={recibo.neto} prefijo={prefijo} costeo="personal" />
      </div>
      <Campo etiqueta="Voucher" htmlFor={`${prefijo}-archivo`} requerido>
        <ElegirArchivo id={`${prefijo}-archivo`} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_SUBCONTRATOS} required />
      </Campo>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCerrar} texto="Registrar el pago" disabled={cuentas.length === 0} />
    </form>
  )
}

/** Anular un pago mal registrado, con su motivo: el recibo vuelve a quedar por pagar. */
export function AnularPagoRxhPersonal({ pagoId, trabajadorId, numero, persona }: { pagoId: string; trabajadorId: string; numero: string; persona: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularPagoRxhPersonal, (r) => {
    setAbierta(false)
    avisar(r.mensaje ?? null)
  }, deLaFila(pagoId, `la anulación del pago del recibo ${numero} de ${persona}`))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} data-anular-pago-rxh={numero}>
        <Ban aria-hidden className="size-4" />
        Anular pago
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular el pago del recibo ${numero}`}
        descripcion={`No se borra: queda con su motivo y su voucher, y el recibo vuelve a quedar por pagar. RR. HH. recibe el aviso. La caja diaria anula su egreso, ${SALVO_LO_ANOTADO}.`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={pagoId} />
          <input type="hidden" name="trabajador_id" value={trabajadorId} />
          <Campo etiqueta="Motivo" htmlFor={`anular-pago-rxh-${pagoId}`} requerido>
            <AreaTexto id={`anular-pago-rxh-${pagoId}`} name="motivo" required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
