import { useEffect, useRef, type RefObject } from 'react'

/**
 * Un aviso que nace en el flujo, debajo de la barra pegada de arriba. Si la
 * página estaba bajada unos pocos píxeles, el navegador la baja lo que mide el
 * aviso para no mover lo que se leía, y Next no sube porque el principio de la
 * pantalla nueva se ve: quedaba entero debajo de la barra (A de diseño y R6 de
 * realización, cuadragésima segunda y tercera pasadas). Hasta que se vea una
 * vez, se sube lo justo; si la persona bajó más que eso, no se la mueve.
 *
 * `cual`: el aviso que se ve, o vacío si no hay; otro distinto vuelve a contar.
 * `aqui`: la dirección, si el aviso sobrevive a cambiar de pantalla.
 */
export function useSubirLoJusto(region: RefObject<HTMLElement | null>, cual: unknown, aqui = '') {
  const visto = useRef<unknown>(null)
  useEffect(() => {
    if (!cual || visto.current === cual) return
    const cuadro = requestAnimationFrame(() => {
      const aviso = region.current?.getBoundingClientRect()
      if (!aviso) return
      const barra = document.querySelector('[data-barra-superior]')?.getBoundingClientRect().bottom ?? 0
      if (aviso.top >= barra) {
        visto.current = cual
        return
      }
      if (window.scrollY > aviso.height + 80) return
      visto.current = cual
      window.scrollTo({ top: Math.max(0, window.scrollY - (barra - aviso.top)) })
    })
    return () => cancelAnimationFrame(cuadro)
  }, [region, cual, aqui])
}
