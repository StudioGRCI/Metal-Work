'use client'

import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * Los filtros de fecha, motivo y salida de Vehículos. En el teléfono van
 * plegados bajo «Filtrar (N)»: a 390 px empujaban la lista de En planta, que es
 * el trabajo del día, hasta casi la barra de abajo (auditoría del 2026-12-12).
 * Desde 768 px se ven siempre y el botón no está. Nace abierto si hay alguno
 * puesto, para que se vea qué filtra la lista. Lo decide el CSS (`md:`), no
 * el navegador, así que no salta al hidratar.
 */
export function FiltrosPlegables({ activos, children }: { activos: number; children: ReactNode }) {
  const [abiertos, setAbiertos] = useState(activos > 0)
  const id = useId()
  return (
    <div>
      <button
        type="button"
        aria-expanded={abiertos}
        aria-controls={id}
        onClick={() => setAbiertos((a) => !a)}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-base)] text-sm font-medium text-acento focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento md:hidden"
        data-filtrar-vehiculos
      >
        <span>{activos > 0 ? `Filtrar (${activos})` : 'Filtrar por fecha y motivo'}</span>
        <ChevronDown aria-hidden className={cn('size-4 shrink-0 transition-transform', abiertos && 'rotate-180')} />
      </button>
      <div id={id} className={cn('space-y-3 md:block', abiertos ? 'block pt-2 md:pt-0' : 'hidden')}>
        {children}
      </div>
    </div>
  )
}
