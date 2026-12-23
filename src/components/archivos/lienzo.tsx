'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

export const PASO_DE_AUMENTO = 1.25

/**
 * Donde se mira un archivo: se desliza con el dedo o arrastrando con el ratón,
 * y se acerca con dos dedos, con Ctrl y la rueda, o con dos toques. El aumento
 * lo lleva quien lo usa (los botones − y +); aquí solo se cuida que al cambiar
 * se quede quieto el punto que la persona estaba mirando.
 */
export function Lienzo({
  aumento,
  alAumentar,
  ruedaAumenta = false,
  etiqueta,
  className,
  children,
}: {
  aumento: number
  alAumentar: (nuevo: number) => void
  /** En un dibujo o una foto la rueda acerca; en un PDF baja por las hojas. */
  ruedaAumenta?: boolean
  etiqueta: string
  className?: string
  /** Recibe lo que mide el espacio libre, para ajustar el archivo a él. */
  children: (sitio: { ancho: number; alto: number }) => React.ReactNode
}) {
  const caja = useRef<HTMLDivElement>(null)
  const [sitio, setSitio] = useState<{ ancho: number; alto: number } | null>(null)
  // El punto que no se mueve al aumentar: dónde está en la caja y a qué parte del archivo corresponde.
  const ancla = useRef<{ x: number; y: number; parteX: number; parteY: number } | null>(null)
  const ahora = useRef({ aumento, alAumentar, ruedaAumenta })
  useEffect(() => {
    ahora.current = { aumento, alAumentar, ruedaAumenta }
  })

  useEffect(() => {
    const e = caja.current
    if (!e) return
    const medir = () => setSitio((antes) => (antes?.ancho === e.clientWidth && antes.alto === e.clientHeight ? antes : { ancho: e.clientWidth, alto: e.clientHeight }))
    const vigia = new ResizeObserver(medir)
    vigia.observe(e)
    return () => vigia.disconnect()
  }, [])

  const anclar = useCallback((x?: number, y?: number) => {
    const e = caja.current
    if (!e) return
    const marco = e.getBoundingClientRect()
    const px = x === undefined ? e.clientWidth / 2 : x - marco.left
    const py = y === undefined ? e.clientHeight / 2 : y - marco.top
    ancla.current = { x: px, y: py, parteX: (e.scrollLeft + px) / e.scrollWidth, parteY: (e.scrollTop + py) / e.scrollHeight }
  }, [])

  // Antes de pintar el aumento nuevo ya se corrigió dónde queda la vista.
  const anterior = useRef(aumento)
  useLayoutEffect(() => {
    const e = caja.current
    if (!e || anterior.current === aumento) return
    const razon = aumento / anterior.current
    anterior.current = aumento
    const a = ancla.current ?? { x: e.clientWidth / 2, y: e.clientHeight / 2, parteX: 0, parteY: 0 }
    if (ancla.current) {
      e.scrollLeft = a.parteX * e.scrollWidth - a.x
      e.scrollTop = a.parteY * e.scrollHeight - a.y
    } else {
      e.scrollLeft = (e.scrollLeft + a.x) * razon - a.x
      e.scrollTop = (e.scrollTop + a.y) * razon - a.y
    }
    ancla.current = null
  }, [aumento])

  // Con React estos oyentes son pasivos y no dejan frenar el aumento de la página entera.
  useEffect(() => {
    const e = caja.current
    if (!e) return
    const rueda = (ev: WheelEvent) => {
      if (!ev.ctrlKey && !ev.metaKey && !ahora.current.ruedaAumenta) return
      ev.preventDefault()
      anclar(ev.clientX, ev.clientY)
      ahora.current.alAumentar(ahora.current.aumento * Math.exp(-Math.max(-100, Math.min(100, ev.deltaY)) * (ev.ctrlKey ? 0.01 : 0.002)))
    }
    let pellizco: { entre: number; aumento: number } | null = null
    const separacion = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const toca = (ev: TouchEvent) => {
      pellizco = ev.touches.length === 2 ? { entre: separacion(ev.touches), aumento: ahora.current.aumento } : null
    }
    const mueve = (ev: TouchEvent) => {
      if (!pellizco || ev.touches.length !== 2) return
      ev.preventDefault()
      anclar((ev.touches[0].clientX + ev.touches[1].clientX) / 2, (ev.touches[0].clientY + ev.touches[1].clientY) / 2)
      ahora.current.alAumentar((pellizco.aumento * separacion(ev.touches)) / pellizco.entre)
    }
    e.addEventListener('wheel', rueda, { passive: false })
    e.addEventListener('touchstart', toca, { passive: true })
    e.addEventListener('touchmove', mueve, { passive: false })
    e.addEventListener('touchend', toca, { passive: true })
    return () => {
      e.removeEventListener('wheel', rueda)
      e.removeEventListener('touchstart', toca)
      e.removeEventListener('touchmove', mueve)
      e.removeEventListener('touchend', toca)
    }
  }, [anclar])

  const arrastre = useRef<{ x: number; y: number; izquierda: number; arriba: number } | null>(null)

  return (
    <div
      ref={caja}
      role="region"
      aria-label={etiqueta}
      tabIndex={0}
      data-lienzo=""
      className={cn('min-h-0 flex-1 cursor-grab touch-pan-x touch-pan-y overflow-auto overscroll-contain bg-superficie-2 outline-offset-[-2px] active:cursor-grabbing', className)}
      onDoubleClick={(e) => {
        anclar(e.clientX, e.clientY)
        alAumentar(aumento > 1.01 ? 1 : 2.5)
      }}
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0 || !caja.current) return
        arrastre.current = { x: e.clientX, y: e.clientY, izquierda: caja.current.scrollLeft, arriba: caja.current.scrollTop }
        caja.current.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const a = arrastre.current
        if (!a || !caja.current) return
        caja.current.scrollLeft = a.izquierda - (e.clientX - a.x)
        caja.current.scrollTop = a.arriba - (e.clientY - a.y)
      }}
      onPointerUp={() => (arrastre.current = null)}
      onPointerCancel={() => (arrastre.current = null)}
    >
      <div className="grid min-h-full w-max min-w-full place-items-center">{sitio && children(sitio)}</div>
    </div>
  )
}
