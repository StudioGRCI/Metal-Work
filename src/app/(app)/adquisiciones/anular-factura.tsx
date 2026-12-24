'use client'

import { Ban } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { PieDeVentana, SoloCerrar } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'

import { anularFactura } from './acciones'
import { useAvisar } from './nota-credito'

/** El rechazo que es del motivo va en su campo; lo demás, en el pie de la ventana. */
const ES_DEL_MOTIVO = /^(Cuenta por qué se anula|El motivo pasa de)/

const enLista = (nombres: string[]) => new Intl.ListFormat('es').format(nombres.map((n) => `la ${n}`))

/** Lo que el comprobante tomó solo de lo ya pagado: a cuenta del proveedor (regla 24) o por la boleta de su OC. */
export type LoTomado = { aCuenta: boolean; monto: string; ordenes: string[] }

/**
 * De una OC cubría una parte, y otra factura la completaba. Si esa otra cubre varias
 * OC, solo la base sabe si alcanza sola (`laQueDejaDeCompletar`): se dice con un «si».
 */
export type QuedaParcial = { factura: string; orden: string; segura: boolean }

const quedaParcial = (q: QuedaParcial) =>
  q.segura
    ? `La ${q.factura}, que completaba la ${q.orden}, queda como parcial: la OC espera la factura de lo que falta.`
    : `La ${q.factura} completaba la ${q.orden}: si sola no la cubre entera, queda como parcial y la OC espera la factura de lo que falta.`

/** Anulado, la base se lo pasa a otra factura con saldo si la hay: la frase vale en los dos casos. */
const sigueLoTomado = (t: LoTomado) =>
  t.aCuenta
    ? `Los ${t.monto} ya pagados a cuenta de ${enLista(t.ordenes)} siguen pagados al proveedor: los descuenta otra factura suya con saldo o, si no hay, la siguiente que registres.`
    : `Los ${t.monto} ya pagados por la boleta de ${enLista(t.ordenes)} siguen pagados: los toma la factura buena cuando la registres.`

/**
 * Contabilidad anula un comprobante de compra mal registrado, o descarta un
 * borrador (decisión 12 del dueño, migración 20270122110000): el que se registró
 * dos veces, el que el proveedor dio de baja. Queda tachado con su motivo, suelta
 * sus OC y deja libre su número. No vuelve atrás.
 *
 * `traba` dice por qué no se puede todavía (tiene pagos o una nota de crédito) y
 * quién lo destraba: la ventana lo dice en lugar de pedir el motivo, para que nadie
 * lo escriba en vano. La base lo exige igual.
 */
export function AnularFactura({
  factura: f,
  ordenes,
  quedanParciales,
  tomado,
  pagada,
  traba,
}: {
  factura: { id: string; numero: string; borrador: boolean }
  /** Los nombres de sus OC. */
  ordenes: string[]
  quedanParciales: QuedaParcial[]
  tomado: LoTomado[]
  /** Lo tomado la cubre entera: no se deja de pagar nada, y decirlo mandaba a reclamar lo pagado. */
  pagada: boolean
  traba: string | null
}) {
  const [abierta, setAbierta] = useState(false)
  const { avisar, aviso } = useAvisar()
  // Lo que no se sabe si entró se dice al cerrar la ventana, o cuando la fila se va con ella
  // (en «Por pagar» o «No calzan», si entró): antes el cursor se iba detrás de la ventana abierta.
  const enDuda = useRef<(() => void) | null>(null)
  const decirLaDuda = () => {
    enDuda.current?.()
    enDuda.current = null
  }
  useEffect(
    () => () => {
      enDuda.current?.()
      enDuda.current = null
    },
    [],
  )
  const queda = (una: string, varias: string) => {
    if (ordenes.length === 0) return []
    const cuales = enLista(ordenes)
    return [`${cuales.charAt(0).toUpperCase()}${cuales.slice(1)} ${ordenes.length === 1 ? una : varias} sin él.`]
  }
  const yaNoSePaga = !f.borrador && !pagada
  const loDemas = [
    ...quedanParciales.map(quedaParcial),
    ...tomado.map(sigueLoTomado),
  ]
  const cerrar = () => {
    setAbierta(false)
    decirLaDuda()
  }
  return (
    <>
      {aviso}
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} data-anular-factura={f.numero} aria-label={`Anular el comprobante ${f.numero}`}>
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo={`Anular ${f.borrador ? 'el borrador' : 'el comprobante'} ${f.numero}`}
        descripcion={
          traba
            ? `Todavía no se puede anular. ${traba}`
            : `No vuelve atrás: si solo hay un dato mal, ${f.borrador ? 'complétalo' : 'corrígelo'}.`
        }
        ancho="md"
      >
        {traba ? (
          <SoloCerrar alCerrar={cerrar} />
        ) : (
          <div className="space-y-4">
            <ul className="list-disc space-y-1 pl-5 text-sm text-texto" data-que-pasa>
              {[
                `Queda tachado en la lista, con su motivo${yaNoSePaga ? ', y ya no se paga' : ''}.`,
                ...queda('queda', 'quedan'),
                ...loDemas,
                'Su número queda libre para registrarlo bien.',
              ].map((linea) => (
                <li key={linea}>{linea}</li>
              ))}
            </ul>
            <Motivo
              id={f.id}
              alCancelar={cerrar}
              alEmpezar={() => {
                enDuda.current = null
              }}
              alQuedarEnDuda={() => {
                enDuda.current = () => avisar(`No llegó la respuesta al anular ${f.numero}. Mira en «Todas» si ya sale tachado; si no, vuelve a intentarlo.`, true)
              }}
              alTerminar={() => {
                cerrar()
                avisar([`${f.borrador ? 'Borrador' : 'Comprobante'} ${f.numero} anulado${yaNoSePaga ? ': ya no se paga' : ''}.`, ...queda('quedó', 'quedaron'), ...loDemas].join(' '))
              }}
            />
          </div>
        )}
      </Ventana>
    </>
  )
}

function Motivo({
  id,
  alCancelar,
  alEmpezar,
  alTerminar,
  alQuedarEnDuda,
}: {
  id: string
  alCancelar: () => void
  /** Sale otro envío: lo que se dudaba del anterior ya no hace falta decirlo. */
  alEmpezar: () => void
  alTerminar: () => void
  alQuedarEnDuda: () => void
}) {
  // Corrige lo que la lista muestra: la ventana se cierra con la pantalla al día.
  const { alEnviar, enviando, error } = useEnvio(anularFactura, () => alTerminar(), { corrige: true, alQuedarEnDuda })
  const campo = `anular-factura-${id}`
  const delMotivo = error !== null && ES_DEL_MOTIVO.test(error) ? error : null
  useCursorAlRechazo(enviando, delMotivo, () => document.getElementById(campo))
  return (
    <form
      onSubmit={(e) => {
        alEmpezar()
        alEnviar(e)
      }}
      className="space-y-4"
    >
      <input type="hidden" name="id" value={id} />
      <Campo etiqueta="Por qué se anula" htmlFor={campo} requerido error={delMotivo ?? undefined} ayuda="Lo leen Tesorería y quien abra Adquisiciones. Al menos 10 caracteres.">
        <AreaTexto id={campo} name="motivo" required minLength={10} maxLength={500} rows={3} placeholder="Se registró dos veces: la buena es la F001-120" />
      </Campo>
      <PieDeVentana error={delMotivo ? null : error} enviando={enviando} alCancelar={alCancelar} texto="Anular" variante="peligro" />
    </form>
  )
}
