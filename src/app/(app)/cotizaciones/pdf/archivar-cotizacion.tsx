'use client'

import { Archive, ArchiveRestore } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, type Ref } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { navegarSiEsDeLaPestana, ponerIdaQueNoSalio, useCursorAlRechazo, useEnvio } from '@/lib/envio'

import { archivarCotizacion, desarchivarCotizacion } from './acciones'

function Falla({ texto, ref }: { texto: string | null; ref?: Ref<HTMLParagraphElement> }) {
  if (!texto) return null
  return (
    <p ref={ref} role="alert" tabIndex={-1} className="w-full rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro">
      {texto}
    </p>
  )
}

/**
 * Archivar la cotización que el cliente no compró (observaciones de
 * Administración, entrega 1). Se abre en la tarjeta, como «Cancelar la venta»,
 * y pide el motivo. Archivada, sale de las vigentes: la pantalla va a
 * «Archivadas», a esa tarjeta, para que no parezca borrada.
 */
export function ArchivarCotizacion({ id, numero }: { id: string; numero: string }) {
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  const [vuelve, setVuelve] = useState(false)
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    archivarCotizacion,
    (resultado, desde) => {
      setAbierto(false)
      const url = `/cotizaciones/pdf?estado=ARCHIVADA&q=${encodeURIComponent(numero)}#${id}`
      if (resultado.datos?.yaEstaba) {
        ponerIdaQueNoSalio({
          dice: `La cotización ${numero} ya estaba archivada desde tu primer envío: el motivo que escribiste ahora no se guardó. Está en «Archivadas».`,
          enlace: 'Ver la archivada',
          url,
          tono: 'info',
        })
        return
      }
      navegarSiEsDeLaPestana(router, url, desde, {
        dice: `La cotización ${numero} quedó archivada: está en «Archivadas», con su número y su archivo.`,
        enlace: 'Ver la archivada',
      })
    },
    { documento: id },
  )
  const idMotivo = useId()
  const formulario = useRef<HTMLFormElement>(null)
  const motivo = useRef<HTMLTextAreaElement>(null)
  const rechazo = useRef<HTMLParagraphElement>(null)
  const delMotivo = error !== null && (error.includes('10 caracteres') || error.includes('500 caracteres'))
  useCursorAlRechazo(enviando, error, () => (delMotivo ? motivo.current : rechazo.current))
  // En el teléfono el formulario se abría bajo la barra de abajo, con sus botones fuera de la vista.
  useEffect(() => {
    if (abierto) formulario.current?.scrollIntoView({ block: 'center' })
  }, [abierto])

  if (!abierto) {
    return (
      <Boton
        type="button"
        tamano="sm"
        variante="fantasma"
        autoFocus={vuelve}
        data-archivar
        onClick={() => {
          limpiar()
          setAbierto(true)
        }}
      >
        <Archive aria-hidden className="size-3.5" />
        Archivar
      </Boton>
    )
  }

  return (
    <form ref={formulario} onSubmit={alEnviar} className="w-full space-y-3 rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-3" data-archivar-formulario>
      <input type="hidden" name="id" value={id} />
      <p className="rounded-[var(--radius-base)] bg-neutro-suave px-2.5 py-2 text-xs text-texto-suave">
        La cotización {numero} sale de lo pendiente y pasa a «Archivadas», con su número, su archivo y este motivo. No se borra: si el cliente vuelve, la desarchiva Gerencia o Administración.
      </p>
      <Campo
        etiqueta="Por qué se archiva"
        htmlFor={idMotivo}
        requerido
        ayuda="Al menos 10 caracteres: el cliente compró en otro taller, no respondió, cambió de proyecto…"
        ayudaEnIcono={false}
        error={delMotivo ? error : undefined}
      >
        <AreaTexto ref={motivo} id={idMotivo} name="motivo" rows={2} required minLength={10} maxLength={500} autoFocus />
      </Campo>
      <Falla texto={delMotivo ? null : error} ref={rechazo} />
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" tamano="sm" cargando={enviando}>
          Archivar la cotización
        </Boton>
        <Boton
          type="button"
          tamano="sm"
          variante="fantasma"
          onClick={() => {
            setVuelve(true)
            setAbierto(false)
          }}
        >
          No archivar
        </Boton>
      </div>
    </form>
  )
}

/**
 * Devuelve la archivada a la lista. No pide confirmación: no borra nada, y se
 * vuelve a archivar con su motivo. Vuelve a su tarjeta entre las vigentes.
 */
export function DesarchivarCotizacion({ id, numero }: { id: string; numero: string }) {
  const router = useRouter()
  const { alEnviar, enviando, error } = useEnvio(
    desarchivarCotizacion,
    (_resultado, desde) => {
      navegarSiEsDeLaPestana(router, `/cotizaciones/pdf?q=${encodeURIComponent(numero)}#${id}`, desde, {
        dice: `La cotización ${numero} volvió a la lista.`,
        enlace: 'Ver la cotización',
      })
    },
    { documento: id },
  )
  const rechazo = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => rechazo.current)
  return (
    <form onSubmit={alEnviar} className="contents" data-desarchivar>
      <input type="hidden" name="id" value={id} />
      <Boton type="submit" tamano="sm" variante="contorno" cargando={enviando}>
        <ArchiveRestore aria-hidden className="size-3.5" />
        Desarchivar
      </Boton>
      <Falla texto={error} ref={rechazo} />
    </form>
  )
}
