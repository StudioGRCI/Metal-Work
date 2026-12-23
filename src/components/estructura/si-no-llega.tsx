'use client'

import { RotateCw } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

import { SE_ESPERA_MS } from '@/components/estructura/lo-que-llega'
import { Boton } from '@/components/ui/boton'
import { Tarjeta } from '@/components/ui/tarjeta'

const YaLlego = createContext<() => void>(() => undefined)

/**
 * Lo que la pantalla manda en partes (`Suspense`), con salida si se corta a
 * media carga: el teléfono se queda sin señal, React no se entera y el esqueleto
 * decía «Contando lo que te espera…» sin fin. A los 30 s se cambia por lo que
 * pasó y cómo se arregla; si al final llega, vuelve lo que llegó.
 *
 * Va por fuera del `Suspense` —lo de adentro de un esqueleto no lo toma React
 * hasta que llega lo suyo, y no puede contar el tiempo—, y `<Llego />`, al final
 * de lo que va adentro, dice que ya está.
 */
export function SiNoLlega({ falta, children }: { /** Lo que no llegó, para «No se pudo …»: «contar lo que te espera». */ falta: string; children: ReactNode }) {
  const [estado, setEstado] = useState<'esperando' | 'llego' | 'no llego'>('esperando')
  const llego = useCallback(() => setEstado('llego'), [])

  useEffect(() => {
    if (estado !== 'esperando') return
    const espera = setTimeout(() => setEstado((e) => (e === 'esperando' ? 'no llego' : e)), SE_ESPERA_MS)
    return () => clearTimeout(espera)
  }, [estado])

  const noLlego = estado === 'no llego'
  return (
    <YaLlego value={llego}>
      {noLlego && (
        <Tarjeta role="alert" data-no-llego="" className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="min-w-0 flex-1 basis-60 text-sm text-texto">
            No se pudo {falta}: no llegó la respuesta.
          </p>
          <Boton type="button" variante="secundario" onClick={() => window.location.reload()}>
            <RotateCw aria-hidden className="size-4" />
            Volver a cargar
          </Boton>
        </Tarjeta>
      )}
      <div hidden={noLlego} className="space-y-5">
        {children}
      </div>
    </YaLlego>
  )
}

/** Al final de lo que `SiNoLlega` espera: lo de antes ya está en la pantalla. */
export function Llego() {
  const llego = useContext(YaLlego)
  useEffect(() => llego(), [llego])
  return null
}
