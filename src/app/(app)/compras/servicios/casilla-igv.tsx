'use client'

import type { ReactNode } from 'react'

/**
 * Si el proveedor cobra IGV lo marca Logística, que trata con él (migración
 * 20270129100000). Sin la marca, el total es el monto y no hay detracción: la
 * caja chica sin comprobante sumaba un 18 % que nadie pagó. Lo que explica va
 * fuera de la etiqueta: con ella, el nombre de la casilla eran treinta palabras.
 */
export function CasillaLlevaIgv({
  id,
  marcada,
  alCambiar,
  sinMarca = 'El total es el monto: no se suma el 18 % ni se deposita detracción.',
}: {
  id: string
  marcada: boolean
  alCambiar: (marcada: boolean) => void
  /** Lo que se dice al quitar la marca. */
  sinMarca?: ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-texto sm:min-h-8">
        <input
          id={id}
          type="checkbox"
          checked={marcada}
          onChange={(e) => alCambiar(e.target.checked)}
          aria-describedby={`${id}-ayuda`}
          className="size-5 shrink-0 accent-[var(--acento)] sm:size-4"
        />
        Lleva IGV
      </label>
      <p id={`${id}-ayuda`} aria-live="polite" className="text-xs text-texto-suave" data-lleva-igv={marcada ? 'si' : 'no'}>
        {marcada ? 'Quita la marca si el proveedor no cobra IGV: caja chica sin comprobante, boleta del RUS o recibo por honorarios.' : sinMarca}
      </p>
    </div>
  )
}
