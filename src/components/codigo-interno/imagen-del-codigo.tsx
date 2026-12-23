'use client'

import { ImageOff, ImagePlus } from 'lucide-react'
import { useState } from 'react'

import { ponerImagenDeCodigo, quitarImagenDeCodigo } from '@/app/(app)/tramites/disenos/acciones'
import { VentanaDeFoto } from '@/components/ui/ventana-de-foto'
import {
  BUCKET_IMAGENES_CODIGO,
  LADO_IMAGEN_CODIGO,
  MAXIMO_MB_IMAGEN_CODIGO,
  type ImagenDeCodigo,
  type ImagenLeida,
} from '@/lib/dominio/imagen-de-codigo'
import { cn } from '@/lib/utils'

const CAJA = 'relative grid shrink-0 place-items-center overflow-hidden rounded-[var(--radius-base)] border'
const FORMA = {
  /** Al lado del título de la ficha. */
  ficha: 'aspect-[4/3] w-20 sm:w-28',
  /** A todo el ancho de su tarjeta. */
  tarjeta: 'aspect-[4/3] w-full',
} as const

/**
 * La imagen del diseño de un código interno: el cuadro que la muestra y la
 * ventana que la abre en grande. Con `pone` (el Tramitador, `tramites.gestionar`)
 * también se pone, se cambia y se quita. Sin imagen, a quien solo mira no le
 * sale nada.
 *
 * Dentro de una fila que ya es un enlace va `MiniaturaDelCodigo`, que no se toca.
 */
export function ImagenDelCodigo({
  codigo,
  unidad,
  imagen,
  pone = false,
  cuentaId = '',
  forma = 'ficha',
  alDecir,
}: {
  codigo: string
  /** La placa y el vehículo, bajo el código en la ventana. */
  unidad?: string | null
  imagen: ImagenLeida
  pone?: boolean
  /** La carpeta de quien la sube. Solo hace falta con `pone`. */
  cuentaId?: string
  forma?: keyof typeof FORMA
  /** La región de la lista. Sin ella, el cuadro lleva la suya: en una ficha no se va a ningún lado. */
  alDecir?: (texto: string) => void
}) {
  const [dicho, setDicho] = useState('')
  // No se sabe si tiene: ni se da por sin imagen, ni se ofrece ponerla.
  if (imagen === 'sin-leer') {
    return (
      <span className={cn(CAJA, FORMA[forma], 'border-borde bg-superficie-2 text-texto-suave')} title="No se pudo leer la imagen del diseño" data-imagen-codigo="sin-leer">
        <ImageOff aria-hidden className="size-5" />
        <span className="sr-only">No se pudo leer la imagen del diseño. Recarga la pantalla.</span>
      </span>
    )
  }
  if (!imagen && !pone) return null

  return (
    <>
      {!alDecir && (
        <span role="status" className="sr-only" data-dicho-de-imagen="">
          {dicho}
        </span>
      )}
      <VentanaDeFoto
        titulo={codigo}
        descripcion={unidad ?? undefined}
        cosa="imagen"
        foto={imagen}
        pone={pone}
        campos={{ codigo }}
        documento={codigo}
        bucket={BUCKET_IMAGENES_CODIGO}
        maximoMb={MAXIMO_MB_IMAGEN_CODIGO}
        ladoMaximo={LADO_IMAGEN_CODIGO}
        prefijoRuta={cuentaId}
        poner={ponerImagenDeCodigo}
        quitar={quitarImagenDeCodigo}
        rotulo="La imagen del diseño"
        consejo="Una sola: el dibujo o el render de la unidad completa, para reconocerla sin leer el código."
        alQuitar="El código queda sin imagen; la de ahora se guarda como registro."
        ancho={imagen ? 'xl' : 'md'}
        conEnlace
        alDecir={alDecir ?? setDicho}
        boton={({ abrir, url, alRomperse }) => (
          <button
            type="button"
            onClick={abrir}
            aria-label={imagen ? `Ver la imagen del diseño de ${codigo}` : `Poner la imagen del diseño de ${codigo}`}
            data-imagen-codigo={imagen ? 'con' : 'sin'}
            className={cn(
              CAJA,
              FORMA[forma],
              'outline-offset-2',
              imagen
                ? 'border-borde bg-superficie text-texto-suave hover:border-acento'
                : 'border-dashed border-borde-fuerte text-texto-suave hover:bg-superficie-2 hover:text-texto',
            )}
          >
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={url}
                alt=""
                loading="lazy"
                decoding="async"
                onError={alRomperse}
                // Entera, nunca recortada: un remolque es largo, y cortado al cuadro no se reconocía.
                className="absolute inset-0 size-full object-contain"
              />
            ) : (
              <span className="flex flex-col items-center gap-1 px-1 text-center text-xs">
                {imagen ? <ImageOff aria-hidden className="size-5" /> : <ImagePlus aria-hidden className="size-5" />}
                {forma === 'tarjeta' && (imagen ? 'No se pudo abrir' : 'Poner la imagen')}
              </span>
            )}
          </button>
        )}
      />
    </>
  )
}

/**
 * La imagen del código dentro de una fila que ya es un enlace a su ficha: solo
 * se mira. Un solo elemento, para ponerlo antes del código. Sin imagen no ocupa
 * lugar.
 */
export function MiniaturaDelCodigo({ imagen, className }: { imagen: ImagenDeCodigo | null | undefined; className?: string }) {
  const [rota, setRota] = useState<string | null>(null)
  if (!imagen) return null
  const url = imagen.url !== rota ? imagen.url : null
  return (
    <span className={cn(CAJA, 'aspect-[4/3] w-16 border-borde bg-superficie text-texto-suave sm:w-20', className)} data-miniatura-codigo="">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setRota(url)} className="absolute inset-0 size-full object-contain" />
      ) : (
        <ImageOff aria-hidden className="size-5" />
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
