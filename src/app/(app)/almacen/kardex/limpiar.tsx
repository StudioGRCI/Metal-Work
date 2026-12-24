'use client'

import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { EnlaceBoton } from '@/components/ui/enlace-boton'

/**
 * «Limpiar» el filtro del kardex. El enlace se va con el filtro al llegar la
 * pantalla nueva, y el foco se iba a la página: queda en `campo`, el primero del
 * formulario, que se vuelve a armar vacío. Si mientras tanto la persona ya está en
 * otro campo, no se le quita: con la red lenta dejaba a medias la cantidad de una
 * salida.
 */
export function Limpiar({ ruta, campo }: { ruta: string; campo: string }) {
  const loToco = useRef(false)
  useEffect(
    () => () => {
      const enOtroCampo = document.activeElement && document.activeElement !== document.body
      if (loToco.current && !enOtroCampo) document.getElementById(campo)?.focus()
    },
    [campo],
  )
  return (
    <EnlaceBoton
      href={ruta}
      variante="fantasma"
      className="px-3"
      onClick={(e) => {
        loToco.current = !(e.metaKey || e.ctrlKey || e.shiftKey)
      }}
    >
      <X aria-hidden className="size-3.5" />
      Limpiar
    </EnlaceBoton>
  )
}
