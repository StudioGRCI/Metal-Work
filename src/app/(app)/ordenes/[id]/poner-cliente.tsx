'use client'

import { useRef } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { Seleccion } from '@/components/ui/campos'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'

import { ponerClienteAOrden } from '../acciones'

const claveDelAviso = (ordenId: string) => `poner-cliente:${ordenId}:aviso`

/**
 * La orden que abrió el taller puede no tener cliente: el taller no lo ve
 * (migración 100). La oficina se lo pone acá; si la unidad tampoco tenía
 * dueño, la base se lo pone a ella también.
 */
export function PonerCliente({
  ordenId,
  clientes,
}: {
  ordenId: string
  clientes: { id: string; razon_social: string }[]
}) {
  // Con el cliente puesto, este formulario se va: el aviso vive fuera (`ClientePuesto`).
  const [, avisar] = useEstadoCompartido(claveDelAviso(ordenId), '')
  const { alEnviar, enviando, error } = useEnvio(ponerClienteAOrden, (r) => avisar(r.mensaje ?? 'Cliente puesto.'))
  const rechazo = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => rechazo.current)

  return (
    <form onSubmit={alEnviar} className="space-y-2 py-2" data-poner-cliente>
      <input type="hidden" name="orden_id" value={ordenId} />
      <p className="text-xs text-texto-suave">
        La abrió el taller sin cliente. Ponlo cuando se sepa: hace falta para cobrar y para entregar.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Seleccion
          name="cliente_id"
          required
          defaultValue=""
          aria-label="Cliente de la orden"
          className="min-w-0 flex-1"
        >
          <option value="" disabled>
            Elige el cliente
          </option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.razon_social}
            </option>
          ))}
        </Seleccion>
        <Boton type="submit" tamano="sm" cargando={enviando}>
          Poner el cliente
        </Boton>
      </div>
      {error && (
        <p
          ref={rechazo}
          tabIndex={-1}
          role="alert"
          className="scroll-mt-20 rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm break-words text-pretty text-peligro outline-none"
        >
          {error}
        </p>
      )}
    </form>
  )
}

/**
 * Lo que pasó al ponerle el cliente: a qué unidad pasó la OT y con qué código.
 * Aparte del formulario, que se va en cuanto la OT tiene cliente y se llevaba
 * el aviso y el cursor con él.
 */
export function ClientePuesto({ ordenId }: { ordenId: string }) {
  const [mensaje] = useEstadoCompartido(claveDelAviso(ordenId), '')
  if (!mensaje) return null
  return (
    <AvisoEnfocado className="mb-2 rounded-[var(--radius-base)] bg-exito-suave px-3 py-2 break-words text-pretty">
      <span data-cliente-puesto>{mensaje}</span>
    </AvisoEnfocado>
  )
}
