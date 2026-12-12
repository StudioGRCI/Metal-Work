'use client'

import { Camera, UserRound } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirFotoSubcontratista } from '@/lib/archivos-subcontratos'
import { MAXIMO_MB_SUBCONTRATOS } from '@/lib/dominio/subcontratos'
import { useEnvio } from '@/lib/envio'

import { ponerFotoSubcontratista } from '../acciones'

const ACEPTA_FOTO = 'image/jpeg,image/png,image/webp'

/** La foto del contratista, o su inicial si todavía no tiene. */
export function FotoDelContratista({ enlace, nombre }: { enlace: string | null; nombre: string }) {
  if (!enlace) {
    return (
      <div
        className="grid size-28 shrink-0 place-items-center rounded-[var(--radius-base)] border border-borde bg-superficie-2 text-texto-suave"
        data-sin-foto
      >
        <UserRound aria-hidden className="size-10" />
        <span className="sr-only">{nombre} todavía no tiene foto</span>
      </div>
    )
  }
  return (
    // El enlace firmado vence en una hora y sale de Storage: no pasa por el optimizador de imágenes.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={enlace}
      alt={`Foto de ${nombre}`}
      className="size-28 shrink-0 rounded-[var(--radius-base)] border border-borde object-cover"
      data-foto-contratista
    />
  )
}

/**
 * Poner o cambiar la foto (pedido 11). Sube primero a Storage y después la
 * anota; si no entra, se quita. Corrige lo que la ficha muestra (`corrige`).
 */
export function CambiarFoto({ id, nombre, tiene }: { id: string; nombre: string; tiene: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)

  async function subir(_previo: unknown, datos: FormData): Promise<ResultadoAccion<{ anterior: string | null }>> {
    const archivo = datos.get('foto')
    if (!(archivo instanceof File) || archivo.name === '') return { ok: false, error: 'Elige la foto.' }
    return subirFotoSubcontratista(id, archivo, (ruta) => {
      const anotar = new FormData()
      anotar.set('id', id)
      anotar.set('ruta', ruta)
      return ponerFotoSubcontratista(null, anotar)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(subir, () => setAbierta(false), { corrige: true })

  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        onClick={() => {
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        data-cambiar-foto
      >
        <Camera aria-hidden className="size-4" />
        {tiene ? 'Cambiar la foto' : 'Poner foto'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={tiene ? `Cambiar la foto de ${nombre}` : `Poner la foto de ${nombre}`}
        descripcion="Una foto de frente, para reconocerlo en el taller."
        ancho="md"
      >
        <form key={vez} onSubmit={alEnviar} className="space-y-4">
          <Campo etiqueta="Foto" htmlFor={`foto-${id}`} requerido>
            <ElegirArchivo id={`foto-${id}`} name="foto" accept={ACEPTA_FOTO} hastaMb={MAXIMO_MB_SUBCONTRATOS} required />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Guardar foto" />
        </form>
      </Ventana>
    </>
  )
}
