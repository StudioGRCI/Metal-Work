'use client'

import { Download, ExternalLink, File as IconoArchivo, FileSpreadsheet, FileText, Image as IconoImagen, Receipt, ReceiptText, Truck } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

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
  icono: 'ot' | 'oc' | 'cotizacion' | 'ficha' | 'cronograma' | 'factura' | 'guia' | 'otro'
}

const ICONOS = { ot: FileText, oc: ReceiptText, cotizacion: FileText, ficha: Truck, cronograma: FileSpreadsheet, factura: Receipt, guia: Truck, otro: IconoArchivo }

type Carga = { de: string; estado: 'cargando' } | { de: string; estado: 'listo'; archivo: File } | { de: string; estado: 'error' }

/**
 * La vista previa de un PDF: se pide y se dibuja en la página
 * (`VistaPreviaPdf`), porque un `iframe` sale en blanco en el navegador
 * integrado (skill `diseno` › Trampas). Si no se puede pedir —el enlace de
 * Storage venció, sin conexión—, se ofrece abrirlo aparte.
 */
function PdfDelVisor({ documento }: { documento: DocumentoDelVisor }) {
  const [carga, setCarga] = useState<Carga>({ de: documento.id, estado: 'cargando' })
  useEffect(() => {
    if (!documento.url) return
    let vigente = true
    fetch(documento.url, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok || !(r.headers.get('content-type') ?? '').includes('pdf')) throw new Error('no es un PDF')
        const archivo = new File([await r.blob()], documento.titulo, { type: 'application/pdf' })
        if (vigente) setCarga({ de: documento.id, estado: 'listo', archivo })
      })
      .catch(() => {
        if (vigente) setCarga({ de: documento.id, estado: 'error' })
      })
    return () => {
      vigente = false
    }
  }, [documento.id, documento.url, documento.titulo])

  if (carga.de !== documento.id || carga.estado === 'cargando') {
    return <p role="status" className="py-8 text-center text-sm text-texto-suave">Trayendo el documento…</p>
  }
  if (carga.estado === 'error') {
    return (
      <p role="alert" className="px-4 py-8 text-center text-sm text-texto-suave">
        No se pudo mostrar aquí.{' '}
        {documento.url && (
          <a href={documento.url} target="_blank" rel="noreferrer" className="font-medium text-acento hover:underline">
            Ábrelo en otra pestaña
          </a>
        )}
      </p>
    )
  }
  return <VistaPreviaPdf archivo={carga.archivo} titulo={documento.titulo} />
}

/**
 * Los documentos de un documento juntos, con su vista previa (observaciones de
 * Administración, pedidos 8 y 29): los de la OT —la OT que arma el sistema, su
 * PDF, la OC del cliente y la cotización (a quien ve lo comercial), la ficha
 * técnica y el cronograma— y los de una OC —su PDF, la factura o la boleta, la
 * guía—. Cada uno llega solo si el RLS deja verlo a quien mira; los planos de la
 * OT siguen en su pestaña, con sus versiones por área.
 */
export function VisorDeDocumentos({
  documentos,
  planos = null,
  de = 'la OT',
}: {
  documentos: DocumentoDelVisor[]
  planos?: string | null
  /** De qué son: «la OT», «la OC». */
  de?: string
}) {
  const [elegido, setElegido] = useState(documentos[0]?.id ?? null)
  const vista = useRef<HTMLElement>(null)
  // En el teléfono la vista previa va debajo de la lista: al elegir, se trae a
  // la vista, o el toque no parecía hacer nada (auditoría de la entrega 2).
  function elegir(id: string) {
    setElegido(id)
    if (window.matchMedia('(max-width: 1023px)').matches) requestAnimationFrame(() => vista.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const actual = documentos.find((d) => d.id === elegido) ?? documentos[0] ?? null
  const grupos = [...new Set(documentos.map((d) => d.grupo))]

  return (
    <Tarjeta data-visor-de-documentos="">
      <TarjetaCabecera
        titulo={`Documentos de ${de}`}
        descripcion={`${documentos.length} ${documentos.length === 1 ? 'documento' : 'documentos'}`}
        ayuda="Elige un documento para verlo aquí. Solo aparecen los que tu puesto puede abrir."
      />
      <TarjetaCuerpo className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <nav aria-label={`Documentos de ${de}`} className="space-y-4">
          {grupos.map((g) => (
            <div key={g} className="space-y-1">
              <p className="text-xs font-medium text-texto-suave">{g}</p>
              <ul className="space-y-1">
                {documentos
                  .filter((d) => d.grupo === g)
                  .map((d) => {
                    const Icono = d.como === 'imagen' ? IconoImagen : ICONOS[d.icono]
                    const activo = actual?.id === d.id
                    return (
                      <li key={d.id}>
                        <button
                          type="button"
                          aria-pressed={activo}
                          onClick={() => elegir(d.id)}
                          data-documento-del-visor={d.icono}
                          className={`flex min-h-11 w-full items-start gap-2 rounded-[var(--radius-base)] border px-3 py-2 text-left text-sm transition-colors ${
                            activo ? 'border-acento bg-acento-suave text-texto' : 'border-borde bg-superficie text-texto hover:bg-superficie-2'
                          }`}
                        >
                          <Icono aria-hidden className={`mt-0.5 size-4 shrink-0 ${activo ? 'text-acento' : 'text-texto-suave'}`} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{d.titulo}</span>
                            {d.detalle && <span className="block text-xs text-texto-suave">{d.detalle}</span>}
                          </span>
                        </button>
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

        <section ref={vista} data-vista-previa aria-label={actual ? `Vista previa: ${actual.titulo}` : 'Vista previa'} className="flex min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-[var(--radius-base)] border border-borde bg-superficie-2">
          {!actual ? (
            <SinDatos enTabla={false} titulo="Sin documentos" descripcion={`${de.charAt(0).toUpperCase()}${de.slice(1)} todavía no tiene documentos que tu puesto pueda abrir.`} />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde bg-superficie px-3 py-2">
                <p className="min-w-0 truncate text-sm font-semibold text-texto">{actual.titulo}</p>
                <div className="flex flex-wrap items-center gap-x-4">
                  {actual.url && (
                    <a href={actual.url} target="_blank" rel="noreferrer" data-abrir-aparte className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acento hover:underline">
                      <ExternalLink aria-hidden className="size-4" />
                      Abrir aparte
                    </a>
                  )}
                  {actual.descarga && (
                    <a href={actual.descarga} download data-descargar className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acento hover:underline">
                      <Download aria-hidden className="size-4" />
                      Descargar
                    </a>
                  )}
                </div>
              </div>
              {!actual.url ? (
                <p role="status" className="px-4 py-8 text-center text-sm text-texto-suave">
                  Este archivo no está disponible ahora. Vuelve a cargar la página.
                </p>
              ) : actual.como === 'pdf' ? (
                <PdfDelVisor key={actual.id} documento={actual} />
              ) : actual.como === 'imagen' ? (
                <div className="flex-1 overflow-auto bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- enlace firmado de Storage, de otro dominio y de corta vida */}
                  <img src={actual.url} alt={actual.titulo} className="mx-auto block max-w-full" />
                </div>
              ) : (
                <p className="px-4 py-8 text-center text-sm text-texto-suave">
                  Este archivo no tiene vista previa: ábrelo aparte para verlo en su programa.
                </p>
              )}
            </>
          )}
        </section>
      </TarjetaCuerpo>
    </Tarjeta>
  )
}
