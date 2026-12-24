import type { MouseEvent } from 'react'

/**
 * Un botón que desaparece al tocarlo («Limpiar», «Ya se destrabó») dejaba el
 * foco en la página, y quien usa el teclado volvía a empezar desde arriba. El
 * foco vuelve a la caja que se vació, lista para escribir otra cosa.
 *
 * Con el dedo no: enfocar la caja abre el teclado del teléfono encima de lo que
 * se quería ver. El clic que sale de Enter o Espacio llega con `detail` en 0.
 */
export function volverALaCaja(e: MouseEvent, caja: HTMLElement | null) {
  if (e.detail > 0 && window.matchMedia('(pointer: coarse)').matches) return
  caja?.focus()
}
