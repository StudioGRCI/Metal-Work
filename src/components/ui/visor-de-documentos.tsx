'use client'

import { Download, DraftingCompass, ExternalLink, File as IconoArchivo, FileSpreadsheet, FileText, Image as IconoImagen, Maximize2, Receipt, ReceiptText, Stamp, Truck } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { NoSeAbre, traerArchivo } from '@/components/archivos/traer-archivo'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import { VistaPreviaPdf } from '@/components/ui/vista-previa-pdf'

export type DocumentoDelVisor = {
  id: string
  /** «La OT», «OC del cliente», «Cotización», «Ficha técnica», «Cronograma». */
  grupo: string
  titulo: string
  /** «Subido el 10/12/2026», «Generada con los datos de hoy». */
  detalle: string | null
  url: string | null
  /** El enlace que lo guarda en el equipo, si no es el mismo `url` (el de Storage marcado como descarga). */
  descarga?: string | null
  como: 'pdf' | 'imagen' | 'otro'
  icono: 'ot' | 'oc' | 'cotizacion' | 'ficha' | 'cronograma' | 'factura' | 'guia' | 'plano' | 'tramite' | 'otro'
}

const ICONOS = { ot: FileText, oc: ReceiptText, cotizacion: FileText, ficha: Truck, cronograma: FileSpreadsheet, factura: Receipt, guia: Truck, plano: DraftingCompass, tramite: Stamp, otro: IconoArchivo }

type Carga = { de: string; archivo: File } | { de: string; error: string }

/**
 * La vista previa de un PDF: se pide y se dibuja en la página
 * (`VistaPreviaPdf`), porque un `iframe` sale en blanco en el navegador
 * integrado (skill `diseno` › Trampas). Si no se puede pedir —el enlace de
 * Storage venció, sin conexión—, se ofrece en grande, que lo pide otra vez.
 */
function PdfDelVisor({ documento, alAmpliar }: { documento: DocumentoDelVisor & { url: string }; alAmpliar: () => void }) {
  const [carga, setCarga] = useState<Carga | null>(null)
  const { id, url, titulo } = documento
  useEffect(() => {
    const corte = new AbortController()
    traerArchivo(url, titulo, corte.signal)
      .then(({ archivo, clase }) => {
        if (clase !== 'pdf') throw new NoSeAbre('No es un PDF.')
        if (!corte.signal.aborted) setCarga({ de: id, archivo })
      })
      .catch((e) => {
        if (!corte.signal.aborted) setCarga({ de: id, error: e instanceof NoSeAbre ? e.message : 'No se pudo mostrar aquí.' })
      })
    return () => corte.abort()
  }, [id, url, titulo])

  if (carga?.de !== id) {
    return <p role="status" className="py-8 text-center text-sm text-texto-suave">Trayendo el documento…</p>
  }
  if ('error' in carga) {
    return (
      <div className="space-y-2 px-4 py-8 text-center text-sm">
        <p role="alert" className="text-texto">
          {carga.error}
        </p>
        <button type="button" onClick={alAmpliar} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline">
          Volver a pedirlo
        </button>
      </div>
    )
  }
  return <VistaPreviaPdf archivo={carga.archivo} titulo={titulo} soloVer />
}

const DOS_COLUMNAS = '(min-width: 1024px)'
/** Si la lista y la vista previa caben juntas. En el teléfono no se trae una vista previa que nadie mira. */
function useCabeLaVistaPrevia() {
  return useSyncExternalStore(
    (avisar) => {
      const consulta = window.matchMedia(DOS_COLUMNAS)
      consulta.addEventListener('change', avisar)
      return () => consulta.removeEventListener('change', avisar)
    },
    () => window.matchMedia(DOS_COLUMNAS).matches,
    () => false,
  )
}

/**
 * Los documentos de un documento juntos (observaciones de Administración,
 * pedidos 8 y 29): los de la OT —la OT que arma el sistema, su PDF, la OC del
 * cliente y la cotización (a quien ve lo comercial), la ficha técnica y el
 * cronograma— y los de una OC —su PDF, la factura o la boleta, la guía—. Cada
 * uno llega solo si el RLS deja verlo a quien mira; los planos de la OT siguen
 * en su pestaña, con sus versiones por área.
 *
 * En el monitor se elige en la lista y se ve al lado, y «Ampliar» lo pone a
 * pantalla completa. En el teléfono se abre de frente en el visor
 * (`VisorDeArchivos`), y ahí se pasa al siguiente: debajo de la lista la hoja
 * salía del ancho de media pantalla y no se leía.
 */
export function VisorDeDocumentos({
  documentos,
  planos = null,
  de = 'la OT',
  aparte = '',
}: {
  documentos: DocumentoDelVisor[]
  planos?: string | null
  /** De qué son: «la OT», «la OC». */
  de?: string
  /** Qué no está aquí y quién lo abre, para la «i». */
  aparte?: string
}) {
  const [elegido, setElegido] = useState<string | null>(null)
  const cabe = useCabeLaVistaPrevia()
  const lista = useRef<HTMLElement>(null)
  const enGrande = useRef(false)
  const seAbren = documentos.filter((d): d is DocumentoDelVisor & { url: string } => d.url !== null)
  const actual = seAbren.find((d) => d.id === elegido) ?? seAbren[0] ?? null
  const grupos = [...new Set(documentos.map((d) => d.grupo))]

  // «Ampliar» toca el enlace de la lista: el visor junta los de la lista y se pasa de uno a otro.
  function ampliar() {
    enGrande.current = true
    lista.current?.querySelector<HTMLAnchorElement>('a[aria-current="true"]')?.click()
    enGrande.current = false
  }

  return (
    <Tarjeta data-visor-de-documentos="">
      <TarjetaCabecera
        titulo={`Documentos de ${de}`}
        descripcion={`${documentos.length} ${documentos.length === 1 ? 'documento' : 'documentos'}`}
        ayuda={`Elige un documento para verlo aquí. Solo aparecen los que tu puesto puede abrir.${aparte && ` ${aparte}`}`}
      />
      <TarjetaCuerpo className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <nav ref={lista} aria-label={`Documentos de ${de}`} className="space-y-4" data-visor-grupo="">
          {documentos.length === 0 && (
            <SinDatos compacto titulo="Sin documentos" descripcion={`${de.charAt(0).toUpperCase()}${de.slice(1)} todavía no tiene documentos que tu puesto pueda abrir.`} />
          )}
          {grupos.map((g) => (
            <div key={g} className="space-y-1">
              <p className="text-xs font-medium text-texto-suave">{g}</p>
              <ul className="space-y-1">
                {documentos
                  .filter((d) => d.grupo === g)
                  .map((d) => {
                    const Icono = d.como === 'imagen' ? IconoImagen : ICONOS[d.icono]
                    const activo = cabe && actual?.id === d.id
                    const caja = `flex min-h-11 w-full items-start gap-2 rounded-[var(--radius-base)] border px-3 py-2 text-left text-sm text-texto ${activo ? 'border-acento bg-acento-suave' : 'border-borde bg-superficie'}`
                    const dentro = (
                      <>
                        <Icono aria-hidden className={`mt-0.5 size-4 shrink-0 ${activo ? 'text-acento' : 'text-texto-suave'}`} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{d.titulo}</span>
                          <span className="block text-xs text-texto-suave">{d.url ? d.detalle : 'No se pudo abrir ahora. Vuelve a cargar la página.'}</span>
                        </span>
                      </>
                    )
                    return (
                      <li key={d.id}>
                        {d.url ? (
                          <a
                            href={d.url}
                            target="_blank"
                            rel="noreferrer"
                            aria-current={activo || undefined}
                            data-documento-del-visor={d.icono}
                            data-visor=""
                            data-visor-nombre={d.titulo}
                            data-visor-detalle={d.detalle ?? undefined}
                            onClick={(e) => {
                              if (!cabe || enGrande.current || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                              e.preventDefault()
                              setElegido(d.id)
                            }}
                            className={`${caja} transition-colors ${activo ? '' : 'hover:bg-superficie-2'}`}
                          >
                            {dentro}
                          </a>
                        ) : (
                          <div className={caja} data-documento-del-visor={d.icono}>
                            {dentro}
                          </div>
                        )}
                      </li>
                    )
                  })}
              </ul>
            </div>
          ))}
          {planos && (
            <p className="text-xs text-texto-suave">
              Los planos están en{' '}
              <Link href={planos} className="font-medium text-acento hover:underline">
                Planos y revisiones
              </Link>
              , con sus versiones por área.
            </p>
          )}
        </nav>

        {cabe && actual && (
          <section data-vista-previa aria-label={`Vista previa: ${actual.titulo}`} className="flex min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-[var(--radius-base)] border border-borde bg-superficie-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde bg-superficie px-3 py-2">
              <p className="min-w-0 truncate text-sm font-semibold text-texto">{actual.titulo}</p>
              <div className="flex flex-wrap items-center gap-x-4">
                <button type="button" onClick={ampliar} data-ampliar className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acento hover:underline">
                  <Maximize2 aria-hidden className="size-4" />
                  Ampliar
                </button>
                <a href={actual.url} target="_blank" rel="noreferrer" data-abrir-aparte className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acento hover:underline">
                  <ExternalLink aria-hidden className="size-4" />
                  Abrir aparte
                </a>
                {actual.descarga && (
                  <a href={actual.descarga} download data-descargar className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acento hover:underline">
                    <Download aria-hidden className="size-4" />
                    Descargar
                  </a>
                )}
              </div>
            </div>
            {actual.como === 'pdf' ? (
              <PdfDelVisor key={actual.id} documento={actual} alAmpliar={ampliar} />
            ) : actual.como === 'imagen' ? (
              <div className="flex-1 overflow-auto bg-superficie p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- enlace firmado de Storage, de otro dominio y de corta vida */}
                <img src={actual.url} alt={actual.titulo} onClick={ampliar} className="mx-auto block max-w-full cursor-zoom-in" />
              </div>
            ) : (
              <p className="px-4 py-8 text-center text-sm text-texto-suave">Este archivo no tiene vista previa: descárgalo o ábrelo aparte para verlo en su programa.</p>
            )}
          </section>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}
