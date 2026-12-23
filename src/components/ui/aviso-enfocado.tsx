'use client'

import { useEffect, useRef } from 'react'

import { cn } from '@/lib/utils'

/**
 * Un aviso que se lleva el foco al aparecer. Es para lo que acaba de pasar
 * cuando el botón que se tocó ya no sirve de ancla: la fila se fue con el RQ
 * entregado, o el botón quedó desactivado mientras se enviaba y el formulario
 * se rehízo. Sin esto el foco caía en la página: en el teléfono el aviso
 * quedaba fuera de la vista y Escape ya no cerraba la ventana.
 *
 * El foco va en un efecto y no en la referencia: así llega después de que la
 * ventana que se cierra devuelve el foco a su botón.
 */
export function AvisoEnfocado({
  children,
  rol = 'status',
  aviso = false,
  sinQuitarloAQuienEscribe = false,
  sinMoverLaPagina = false,
  soloSiQuedoSuelto = false,
  sinQuitarloAOtroAviso = false,
  className,
}: {
  children: React.ReactNode
  /** `alert` para un rechazo; `status` para lo que salió bien. */
  rol?: 'status' | 'alert'
  /** Un `status` que no es un éxito: no se cambió nada, o no se sabe cómo quedó. */
  aviso?: boolean
  /**
   * Para el aviso que llega solo, sin que la persona haya tocado nada (la base
   * contesta con el formulario ya a la vista): si ya escribe en un campo, el
   * cursor se queda ahí y el aviso solo se trae a la vista. Quitárselo mandaba
   * lo que siguiera tecleando a ningún lado.
   */
  sinQuitarloAQuienEscribe?: boolean
  /** Para el que reemplaza solo al botón que tenía el cursor: lo recibe donde está, aunque la persona ya mire otra cosa. */
  sinMoverLaPagina?: boolean
  /**
   * Para el que reemplaza al botón que se tocó en una lista (`ListaQueSeDecide`):
   * toma el cursor si ese botón se lo llevó al irse. Si la persona ya está en otra
   * fila, se queda con ella.
   */
  soloSiQuedoSuelto?: boolean
  /**
   * Con `soloSiQuedoSuelto`, para el que llega solo (otra persona decidió esa fila): no
   * se lo quita al de la fila que se acaba de decidir. Se lo llevaba a otra más abajo,
   * y con Tab se saltaban las que seguían esperando en medio.
   */
  sinQuitarloAOtroAviso?: boolean
  className?: string
}) {
  const elemento = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    // `main`: ahí lo deja la ventana cuyo botón ya no existe (`devolverElCursor`).
    // Otro aviso: el de la fila que se decidió antes, que ya se leyó.
    const suelto = sinQuitarloAOtroAviso ? 'body, main' : 'body, main, [role="status"]'
    if (soloSiQuedoSuelto && document.activeElement && !document.activeElement.matches(suelto)) return
    if (sinQuitarloAQuienEscribe && document.activeElement?.matches('input, textarea, select')) {
      // Sin el cursor, por lo menos a la vista.
      elemento.current?.scrollIntoView({ block: 'nearest' })
      return
    }
    elemento.current?.focus({ preventScroll: sinMoverLaPagina })
    // Solo al aparecer: lo que cambie después no vuelve a mover el cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    // scroll-mt-20: la barra de arriba se queda pegada (56 px); con menos margen, el aviso
    // que asomaba por encima de la vista quedaba debajo de ella al enfocarlo.
    <p
      ref={elemento}
      role={rol}
      tabIndex={-1}
      className={cn('scroll-mt-20 text-sm outline-none', rol === 'alert' ? 'text-peligro' : aviso ? 'text-aviso' : 'text-exito', className)}
    >
      {children}
    </p>
  )
}
