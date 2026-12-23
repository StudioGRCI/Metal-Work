'use client'

import { ImageOff, ImagePlus } from 'lucide-react'
import { useState } from 'react'

import { ponerImagenDeCodigo, quitarImagenDeCodigo } from '@/app/(app)/tramites/disenos/acciones'
import { ImagenAchicada } from '@/components/codigo-interno/miniatura-del-codigo'
import { VentanaDeFoto } from '@/components/ui/ventana-de-foto'
import {
  BUCKET_IMAGENES_CODIGO,
  LADO_IMAGEN_CODIGO,
  MAXIMO_MB_IMAGEN_CODIGO,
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
 * Dentro de una fila que ya es un enlace va `MiniaturaDelCodigo` (en su propio
 * archivo), que no se toca.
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
  const [rota, setRota] = useState<string | null>(null)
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
        boton={({ abrir }) => (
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
                ? 'border-borde text-texto-suave hover:border-acento'
                : 'border-dashed border-borde-fuerte text-texto-suave hover:bg-superficie-2 hover:text-texto',
            )}
          >
            {imagen && rota !== imagen.id ? (
              <ImagenAchicada key={imagen.id} id={imagen.id} tamano={forma === 'tarjeta' ? 'mediana' : 'chica'} alRomperse={() => setRota(imagen.id)} />
            ) : (
              <span className={cn('flex flex-col items-center text-center text-xs', forma === 'tarjeta' ? 'gap-1 px-1' : 'gap-0.5 px-1 leading-tight sm:gap-1')}>
                {imagen ? <ImageOff aria-hidden className="size-5" /> : <ImagePlus aria-hidden className={forma === 'tarjeta' ? 'size-5' : 'size-4 sm:size-5'} />}
                {imagen ? forma === 'tarjeta' && 'No se pudo abrir' : forma === 'tarjeta' ? 'Poner la imagen' : 'Poner imagen'}
              </span>
            )}
          </button>
        )}
      />
    </>
  )
}
