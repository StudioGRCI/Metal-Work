'use client'

import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

type DatosDePrueba = { [clave: `data-${string}`]: string | boolean | undefined }

/**
 * Los filtros que se tocan poco (fechas, área, pago, el reporte): en el
 * teléfono van plegados bajo su nombre, con los puestos contados («Área y
 * fecha (1)»), porque a 390 px empujaban la lista, que es el trabajo del día,
 * a la segunda pantalla. Desde 768 px se ven siempre
 * y el botón no está. Fuera del pliegue se queda lo de todos los días: la
 * búsqueda y las vistas de la lista.
 *
 * Nace abierto si hay alguno puesto, para que se vea qué filtra la lista, y se
 * abre solo cuando la URL pasa a tener alguno (Atrás o Adelante a una lista
 * filtrada). Lo decide el CSS (`md:`), no el navegador, así que no salta al
 * hidratar. Los `data-*` van al botón.
 */
export function FiltrosPlegables({
  activos,
  etiqueta,
  nota,
  abierto = false,
  children,
  ...datos
}: {
  activos: number
  /** Qué hay dentro: se dice siempre, con los puestos contados al lado. */
  etiqueta: string
  /** Lo que conviene saber sin abrirlo: «2 vencidos». */
  nota?: string | null
  /** Abierto al cargar aunque no haya ninguno puesto: dentro hay un aviso que leer. */
  abierto?: boolean
  children: ReactNode
} & DatosDePrueba) {
  const [abiertos, setAbiertos] = useState(activos > 0 || abierto)
  const [antes, setAntes] = useState(activos)
  if (activos !== antes) {
    setAntes(activos)
    if (activos > 0 && antes === 0) setAbiertos(true)
  }
  const id = useId()
  return (
    <div>
      <button
        type="button"
        aria-expanded={abiertos}
        aria-controls={id}
        onClick={() => setAbiertos((a) => !a)}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-base)] text-left text-sm font-medium text-acento focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento md:hidden"
        {...datos}
      >
        <span>{[`${etiqueta}${activos > 0 ? ` (${activos})` : ''}`, nota].filter(Boolean).join(' · ')}</span>
        <ChevronDown aria-hidden className={cn('size-4 shrink-0 transition-transform', abiertos && 'rotate-180')} />
      </button>
      <div id={id} className={cn('space-y-3 md:block', abiertos ? 'block pt-2 md:pt-0' : 'hidden')}>
        {children}
      </div>
    </div>
  )
}
