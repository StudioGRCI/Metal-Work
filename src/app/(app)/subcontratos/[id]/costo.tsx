'use client'

import { Check, MessageSquareWarning, Reply } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import { useEnvio } from '@/lib/envio'
import { moneda as formatoMoneda } from '@/lib/format'

import { decidirCostoSubcontrato, reenviarCostoSubcontrato } from '../acciones'

/**
 * Gerencia aprueba u observa el costo del subcontrato de mano de obra
 * (migración 20261214100000). Manda el monto que está viendo: si RR. HH. lo
 * cambió entretanto, la base no aprueba otro. Corrige lo que la tarjeta
 * muestra, así que la ventana espera a la pantalla al día (`corrige`).
 */
export function DecidirCosto({
  id,
  numero,
  monto,
  porRecibos,
  moneda,
  contratista,
}: {
  id: string
  numero: string
  /** Lo que se aprueba: lo pactado o, si los recibos lo pasan, lo que suman (`costoAAprobar`). */
  monto: number
  porRecibos: boolean
  moneda: 'PEN' | 'USD'
  contratista: string
}) {
  const [abierta, setAbierta] = useState<'aprobar' | 'observar' | null>(null)
  const { alEnviar, enviando, error } = useEnvio(decidirCostoSubcontrato, () => setAbierta(null), { corrige: true })
  const aprobar = abierta === 'aprobar'
  const cuanto = `${formatoMoneda(monto, moneda)} ${porRecibos ? 'que suman sus recibos (pasan lo pactado)' : 'pactado'}`
  return (
    <>
      <Boton type="button" onClick={() => setAbierta('aprobar')} data-aprobar-costo>
        <Check aria-hidden className="size-4" />
        Aprobar costo
      </Boton>
      <Boton type="button" variante="contorno" onClick={() => setAbierta('observar')} data-observar-costo>
        <MessageSquareWarning aria-hidden className="size-4" />
        Observar
      </Boton>
      <Ventana
        abierta={abierta !== null}
        alCerrar={() => setAbierta(null)}
        titulo={aprobar ? `Aprobar el costo del ${numero}` : `Observar el costo del ${numero}`}
        descripcion={
          aprobar
            ? `${contratista}: ${cuanto}. Con tu aprobación, Tesorería paga sus recibos.`
            : `${contratista}: ${cuanto}. RR. HH. recibe tu motivo y te responde; mientras, sus recibos no se pagan.`
        }
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="monto" value={monto} />
          <input type="hidden" name="decision" value={aprobar ? 'aprobar' : 'observar'} />
          <Campo
            etiqueta={aprobar ? 'Nota para RR. HH. (opcional)' : 'Qué tiene que revisar RR. HH.'}
            ayuda={aprobar ? 'Queda en el historial del costo y le llega a RR. HH. con el aviso de la aprobación.' : undefined}
            htmlFor={`costo-motivo-${id}`}
            requerido={!aprobar}
          >
            <AreaTexto
              id={`costo-motivo-${id}`}
              name="motivo"
              rows={3}
              required={!aprobar}
              minLength={aprobar ? undefined : 5}
              maxLength={500}
            />
          </Campo>
          {error && (
            <p role="alert" className="text-sm text-peligro">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" disabled={enviando} onClick={() => setAbierta(null)}>
              Cancelar
            </Boton>
            <Boton type="submit" variante={aprobar ? 'primario' : 'peligro'} cargando={enviando}>
              {aprobar ? 'Aprobar' : 'Observar'}
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}

/** RR. HH. responde a la observación de Gerencia y le vuelve a enviar el costo. */
export function ResponderAGerencia({ id, numero, observacion }: { id: string; numero: string; observacion: string | null }) {
  const [abierta, setAbierta] = useState(false)
  const { alEnviar, enviando, error } = useEnvio(reenviarCostoSubcontrato, () => setAbierta(false), { corrige: true })
  return (
    <>
      <Boton type="button" onClick={() => setAbierta(true)} data-responder-costo>
        <Reply aria-hidden className="size-4" />
        Responder a Gerencia
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Responder sobre el costo del ${numero}`}
        descripcion={observacion ? `Gerencia observó: «${observacion}»` : undefined}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo
            etiqueta="Tu respuesta"
            htmlFor={`costo-respuesta-${id}`}
            requerido
            ayuda="Si el monto estaba mal, corrígelo antes con «Corregir»: el cambio de monto ya vuelve a Gerencia solo."
          >
            <AreaTexto id={`costo-respuesta-${id}`} name="respuesta" rows={3} required minLength={5} maxLength={500} />
          </Campo>
          {error && (
            <p role="alert" className="text-sm text-peligro">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" disabled={enviando} onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" cargando={enviando}>
              Enviar a Gerencia
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}
