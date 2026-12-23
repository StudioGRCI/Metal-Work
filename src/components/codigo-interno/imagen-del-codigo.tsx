'use client'

import { ImageOff, ImagePlus } from 'lucide-react'
import { useState } from 'react'

import { ponerImagenDeCodigo, quitarImagenDeCodigo } from '@/app/(app)/tramites/disenos/acciones'
import { ImagenAchicada } from '@/components/codigo-interno/miniatura-del-codigo'
import { VentanaDeFoto } from '@/components/ui/ventana-de-foto'
import {
  BUCKET_IMAGENES_CODIGO,
  enlaceDelPdf,
  LADO_IMAGEN_CODIGO,
  MAXIMO_MB_IMAGEN_CODIGO,
  MAXIMO_MB_PDF_CODIGO,
  type ImagenLeida,
} from '@/lib/dominio/imagen-de-codigo'
import { cn } from '@/lib/utils'

const CAJA = 'relative grid shrink-0 place-items-center overflow-hidden rounded-[var(--radius-base)] border'
const FORMA = {
  /** Al lado del código en la cabecera de su tarjeta, como la miniatura de una lista. */
  cabecera: 'aspect-[4/3] w-16 sm:w-20',
  /** Al lado del título de la ficha. */
  ficha: 'aspect-[4/3] w-20 sm:w-28',
  /** A todo el ancho de su tarjeta. */
  tarjeta: 'aspect-[4/3] w-full',
} as const

/**
 * El diseño de un código interno: el cuadro que lo muestra y la ventana que lo
 * abre en grande, con el PDF del plano si lo tiene y quien mira puede abrirlo.
 * Con `pone` (el Tramitador, `tramites.gestionar`) también se pone, se cambia y
 * se quita. Sin diseño, a quien solo mira no le sale nada.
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
  /** La carpeta de quien lo sube. Solo hace falta con `pone`. */
  cuentaId?: string
  forma?: keyof typeof FORMA
  /** La región de la lista. Sin ella, el cuadro lleva la suya: en una ficha no se va a ningún lado. */
  alDecir?: (texto: string, enDuda?: boolean) => void
}) {
  const [dicho, setDicho] = useState('')
  const [rota, setRota] = useState<string | null>(null)
  // No se sabe si tiene: ni se da por sin diseño, ni se ofrece ponerlo.
  if (imagen === 'sin-leer') {
    return (
      <span className={cn(CAJA, FORMA[forma], 'border-borde bg-superficie-2 text-texto-suave')} title="No se pudo leer el diseño" data-imagen-codigo="sin-leer">
        <ImageOff aria-hidden className="size-5" />
        <span className="sr-only">No se pudo leer el diseño. Recarga la pantalla.</span>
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
        cosa="diseno"
        foto={
          imagen && {
            ruta: imagen.ruta,
            url: imagen.url,
            enlaceDelPdf: imagen.pdf === 'abre' ? enlaceDelPdf(imagen.id) : null,
            nota: imagen.pdf === 'no-abre' ? 'Es solo la primera hoja del plano. Si necesitas el PDF completo, pídelo a Diseño.' : null,
          }
        }
        pone={pone}
        campos={{ codigo }}
        documento={codigo}
        bucket={BUCKET_IMAGENES_CODIGO}
        maximoMb={MAXIMO_MB_IMAGEN_CODIGO}
        ladoMaximo={LADO_IMAGEN_CODIGO}
        hastaMbPdf={MAXIMO_MB_PDF_CODIGO}
        prefijoRuta={cuentaId}
        poner={ponerImagenDeCodigo}
        quitar={quitarImagenDeCodigo}
        rotulo="El diseño del código"
        consejo="Uno solo: el plano general en PDF, o una imagen del dibujo o del render, con la unidad completa."
        alQuitar="El código queda sin diseño; el de ahora se guarda como registro."
        ancho={imagen ? 'xl' : 'md'}
        conEnlace
        alDecir={alDecir ?? setDicho}
        boton={({ abrir }) => (
          <button
            type="button"
            onClick={abrir}
            aria-label={imagen ? `Ver el diseño de ${codigo}` : `Poner el diseño de ${codigo}`}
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
                {imagen ? forma === 'tarjeta' && 'No se pudo abrir' : forma === 'tarjeta' ? 'Poner el diseño' : 'Poner diseño'}
              </span>
            )}
          </button>
        )}
      />
    </>
  )
}
