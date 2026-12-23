'use client'

import { ImageOff } from 'lucide-react'
import { useCallback, useState } from 'react'

import { enlaceDeMiniatura, type TamanoDeMiniatura } from '@/lib/dominio/imagen-de-codigo'

/**
 * La imagen achicada, que llena su cuadro. Entera, nunca recortada: un remolque
 * es largo, y cortado al cuadro no se reconocía. Sobre blanco, como se guarda:
 * con el fondo del tema, en oscuro salía entre dos franjas negras.
 */
export function ImagenAchicada({ id, tamano, alRomperse }: { id: string; tamano: TamanoDeMiniatura; alRomperse: () => void }) {
  // La que falló antes de que React tomara la página ya no avisa: se mira al montar.
  const alMontar = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth === 0 && img.currentSrc) alRomperse()
    },
    // Solo al montar: la función del padre cambia en cada pintada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={alMontar}
      src={enlaceDeMiniatura(id, tamano)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={alRomperse}
      className="absolute inset-0 size-full bg-white object-contain"
    />
  )
}

/**
 * La imagen del diseño dentro de una fila que ya es un enlace a la ficha del
 * código: solo se mira. Un solo elemento, para ponerlo antes del código. Aparte
 * de `ImagenDelCodigo`, que trae la ventana y el selector: una lista no los usa.
 *
 * Sin imagen no ocupa lugar en el teléfono; en el monitor, con `hueco`, guarda
 * su ancho para que los códigos queden en columna cuando las demás filas sí tienen.
 */
export function MiniaturaDelCodigo({ imagen, hueco = false }: { imagen: { id: string } | null | undefined; hueco?: boolean }) {
  const [rota, setRota] = useState<string | null>(null)
  if (!imagen) return hueco ? <span aria-hidden className="hidden w-20 shrink-0 sm:block" /> : null
  return (
    <span
      className="relative grid aspect-[4/3] w-16 shrink-0 place-items-center overflow-hidden rounded-[var(--radius-base)] border border-borde text-texto-suave sm:w-20"
      data-miniatura-codigo=""
    >
      {rota === imagen.id ? (
        <ImageOff aria-hidden className="size-5" />
      ) : (
        <ImagenAchicada key={imagen.id} id={imagen.id} tamano="chica" alRomperse={() => setRota(imagen.id)} />
      )}
    </span>
  )
}

/** Cuando las imágenes de una lista no se pueden leer: se dice, y la lista sigue. */
export function AvisoSinImagenes() {
  return (
    <p className="text-xs text-texto-suave" data-sin-imagenes="">
      Las imágenes de los diseños no se pudieron leer ahora: recarga la pantalla para verlas.
    </p>
  )
}
