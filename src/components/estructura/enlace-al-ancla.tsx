'use client'

import type { ComponentPropsWithoutRef, MouseEvent } from 'react'

/**
 * Un enlace a un bloque de la misma página (`#ancla`) que no rompe «Atrás».
 *
 * El `<a href="#…">` a secas baja al bloque y enciende `:target`, pero el
 * navegador deja esa entrada del historial sin el estado de Next, y Next no
 * atiende el «Atrás» o «Adelante» que llega a una entrada sin el suyo: cambia
 * la dirección y no la pantalla. En «Entre áreas», quien bajaba a una tarjeta
 * por el resumen, abría un documento y volvía, se quedaba en el documento con
 * la dirección del tablero (cuarta auditoría, 2026-12-17; lo mismo que pasó en
 * Cotización, donde `irALaTarjeta` lo repone igual).
 *
 * Aquí la ida es la misma que haría el enlace —la hace el navegador: baja al
 * bloque, enciende `:target` y deja ahí el punto de partida del tabulador—, y
 * a la entrada nueva se le repone el estado que Next tenía en la de antes, que
 * es de esta misma página. Con otra tecla u otro botón (otra pestaña, otra
 * ventana), o antes de que cargue el JavaScript, es el enlace de siempre.
 */
export function EnlaceAlAncla({
  ancla,
  onClick,
  children,
  ...resto
}: { ancla: string } & Omit<ComponentPropsWithoutRef<'a'>, 'href'>) {
  function alIr(e: MouseEvent<HTMLAnchorElement>) {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const estado: unknown = window.history.state
    // Sin estado que reponer (la página todavía no es de Next), que vaya el enlace solo.
    if (estado === null || estado === undefined) return
    e.preventDefault()
    // Ir a un `#` de la misma página no espera a nada: al volver de aquí ya se bajó y la entrada ya es la nueva.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- no va a otra página: es el `#` de esta, y lo tiene que hacer el navegador para que baje, encienda `:target` y deje ahí el tabulador
    window.location.assign(`#${ancla}`)
    // Con su propio estado Next no vuelve a navegar: solo queda guardado en la entrada.
    window.history.replaceState(estado, '', window.location.href)
  }
  return (
    <a {...resto} href={`#${ancla}`} onClick={alIr}>
      {children}
    </a>
  )
}
