'use client'

import { Camera, ImageOff } from 'lucide-react'

import { VentanaDeFoto, type FotoVigente } from '@/components/ui/ventana-de-foto'
import { BUCKET_FOTOS_MATERIALES, MAXIMO_MB_FOTO_MATERIAL } from '@/lib/dominio/almacen'
import { cn } from '@/lib/utils'

import { ponerFotoMaterial, quitarFotoMaterial } from './acciones'

/** La foto de un material en la fila del inventario: su ruta y, si se pudo firmar, su enlace. */
export type FotoDeLaFila = FotoVigente

const CUADRO = 'size-14 shrink-0 overflow-hidden rounded-[var(--radius-base)] border md:size-12'

/**
 * El cuadro de la foto al lado del nombre del material. Con foto, la muestra y
 * la abre en grande al tocarla. Sin foto, Almacén (`pone`) ve un cuadro con la
 * cámara para ponerla; los demás, un cuadro vacío que solo guarda el lugar
 * (`conHueco`), para que los nombres queden en columna cuando otros sí tienen.
 * La ventana, con cómo se pone, se cambia y se quita, es `VentanaDeFoto`.
 */
export function FotoDelMaterial({
  material,
  descripcion,
  codigo,
  foto,
  pone,
  cuentaId,
  alDecir,
}: {
  material: string
  descripcion: string
  codigo: string
  foto: FotoDeLaFila | null
  /** Almacén (`almacen.recibir`): pone, cambia y quita la foto. */
  pone: boolean
  cuentaId: string
  /** Lo que se guardó, para la región de la lista; con `enDuda`, que no llegó la respuesta. */
  alDecir: (texto: string, enDuda?: boolean) => void
}) {
  // Solo guarda el ancho, para que los nombres queden en columna: con alto y
  // fondo, cada fila crecía y se leía como una foto que no cargó.
  if (!foto && !pone) return <span aria-hidden className="w-14 shrink-0 md:w-12" />

  return (
    <VentanaDeFoto
      titulo={descripcion}
      descripcion={codigo}
      foto={foto}
      pone={pone}
      campos={{ material }}
      documento={material}
      bucket={BUCKET_FOTOS_MATERIALES}
      maximoMb={MAXIMO_MB_FOTO_MATERIAL}
      prefijoRuta={`${cuentaId}/${material}`}
      poner={ponerFotoMaterial}
      quitar={quitarFotoMaterial}
      rotulo="La foto del material"
      consejo="Una sola, de cerca y con buena luz: que se reconozca sin leer el código."
      alQuitar="El material queda sin foto; la de ahora se guarda como registro."
      alDecir={alDecir}
      boton={({ abrir, url, alRomperse }) => (
        <button
          type="button"
          onClick={abrir}
          aria-label={foto ? `Ver la foto de ${descripcion}` : `Poner la foto de ${descripcion}`}
          data-foto-material={foto ? 'con' : 'sin'}
          className={cn(
            CUADRO,
            'relative grid place-items-center outline-offset-2',
            foto ? 'border-borde bg-superficie-2 hover:opacity-90' : 'border-dashed border-borde-fuerte text-texto-suave hover:bg-superficie-2 hover:text-texto',
          )}
        >
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" loading="lazy" decoding="async" onError={alRomperse} className="absolute inset-0 size-full object-cover" />
          ) : foto ? (
            <ImageOff aria-hidden className="size-5 text-texto-suave" />
          ) : (
            <Camera aria-hidden className="size-5" />
          )}
        </button>
      )}
    />
  )
}
