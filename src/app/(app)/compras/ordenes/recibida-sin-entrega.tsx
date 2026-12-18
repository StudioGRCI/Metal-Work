'use client'

import { PackageCheck } from 'lucide-react'

import { Boton } from '@/components/ui/boton'
import type { PasoSinEsperar } from '@/lib/datos/reglas-entre-areas'
import { useEnvio } from '@/lib/envio'
import { fechaHora } from '@/lib/format'

import { darPorRevisadaLaRecepcion } from './acciones'

/**
 * La OC que Almacén recibió sin que Logística marcara la entrega (regla 18,
 * entrega 3 del plan de áreas conectadas pero independientes): quién, cuándo y
 * por qué. Logística la da por revisada y deja de esperarla; los demás la leen.
 */
export function RecibidaSinEntrega({
  compraId,
  nombre,
  paso,
  revisa,
}: {
  compraId: string
  nombre: string
  paso: PasoSinEsperar
  /** Logística: la da por revisada. */
  revisa: boolean
}) {
  const { alEnviar, enviando, error } = useEnvio(darPorRevisadaLaRecepcion, undefined, {
    documento: `revisar-recepcion:${compraId}`,
    corrige: true,
  })
  return (
    <div
      className="mt-2 space-y-2 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-xs text-texto"
      data-recibida-sin-entrega={nombre}
    >
      <p className="flex items-start gap-2">
        <PackageCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-aviso" />
        <span>
          <span className="font-medium">
            {paso.puesto} la recibió sin {revisa ? 'tu entrega marcada' : 'la entrega de Logística'}
          </span>
          {paso.cuando && <span className="whitespace-nowrap"> el {fechaHora(paso.cuando)}</span>}: «{paso.motivo}». La
          entrega quedó hecha con su recepción.
        </span>
      </p>
      {revisa && (
        <form onSubmit={alEnviar} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="orden_compra_id" value={compraId} />
          <Boton type="submit" tamano="sm" variante="contorno" cargando={enviando} aria-label={`Dar por revisada la recepción de la ${nombre}`}>
            Dar por revisada
          </Boton>
          {error && (
            <p role="alert" className="basis-full text-peligro">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  )
}
