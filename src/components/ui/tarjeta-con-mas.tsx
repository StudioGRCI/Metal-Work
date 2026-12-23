'use client'

import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * La ficha de una lista larga: en el teléfono sale con lo que se compara de una
 * a otra y un «Más» en la esquina abre el resto en el sitio; en el monitor va
 * entera y sin botón. Es un botón y no un `<details>` porque lo que se guarda va
 * repartido en la tarjeta, no en un bloque: cada parte lleva `DETRAS_DE_MAS`.
 *
 * El enlace que cubre la tarjeta (`::after`) queda por debajo del botón.
 */
export function TarjetaConMas({
  de,
  children,
  className,
  ...datos
}: { /** De qué es, para quien la escucha: «Más de VPP_CM_N3_10_26/41». */ de: string; children: ReactNode; className?: string } & {
  [dato: `data-${string}`]: string | undefined
}) {
  const [abierta, setAbierta] = useState(false)
  const id = useId()
  return (
    <article
      id={id}
      {...datos}
      data-plegada={abierta ? undefined : ''}
      className={cn('group/mas relative rounded-[var(--radius-base)] border border-borde bg-superficie p-4 has-[a:hover]:border-acento', className)}
    >
      {children}
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={id}
        onClick={() => setAbierta((a) => !a)}
        className="absolute top-0 right-0 z-10 flex min-h-11 min-w-11 cursor-pointer items-center justify-end gap-1 rounded-[var(--radius-base)] px-3 pt-1 text-sm font-medium text-acento sm:hidden"
      >
        {abierta ? 'Menos' : 'Más'} <span className="sr-only">de {de}</span>
        <ChevronDown aria-hidden className={cn('size-4 shrink-0 transition-transform', abierta && 'rotate-180')} />
      </button>
    </article>
  )
}
