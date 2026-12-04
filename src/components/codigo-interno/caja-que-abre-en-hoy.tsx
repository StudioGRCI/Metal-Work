'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/**
 * La caja que se desliza de costado con el cronograma del monitor: al abrir,
 * se corre hasta la columna de hoy (la marcada con `data-hoy`), para que un
 * plazo que ya corre no abra en su primer día con la actividad de ahora fuera
 * de la vista. Solo mueve la caja: `scrollIntoView` movía también la página
 * (skill diseno).
 */
export function CajaQueAbreEnHoy({ children, className }: { children: ReactNode; className?: string }) {
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = caja.current
    const hoy = el?.querySelector<HTMLElement>('[data-hoy]')
    if (!el || !hoy) return
    // Deja a la vista la columna de los nombres (fija) y un día antes de hoy.
    const nombres = el.querySelector<HTMLElement>('[data-columna-nombres]')?.offsetWidth ?? 0
    const destino = hoy.offsetLeft - nombres - hoy.offsetWidth
    if (destino > 0) el.scrollLeft = destino
  }, [])
  return (
    <div ref={caja} className={className}>
      {children}
    </div>
  )
}
