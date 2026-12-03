import { Truck } from 'lucide-react'

import type { ArchivoDeFicha } from '@/lib/datos/ficha-tecnica'
import { ORDEN_DE_PARTES, PARTES_DE_FICHA } from '@/lib/dominio/ficha-tecnica'
import { fechaHora, tamanoArchivo } from '@/lib/format'

/**
 * La ficha técnica de una unidad para quien la consulta sin abrir la OT
 * (migración 20261203300000): el Tramitador en su trámite, los supervisores de
 * Acabados y de Producción en «Planos y etapas» y la Gerencia de Producción en
 * «Seguimiento por código». Parte por parte, cada archivo
 * se abre en otra pestaña. Solo lectura: la adjunta y la quita Diseño, desde el
 * código interno.
 */
export function FichaTecnicaDeLaUnidad({ archivos }: { archivos: ArchivoDeFicha[] }) {
  return (
    <dl className="space-y-2" data-ficha-tecnica>
      {ORDEN_DE_PARTES.map((parte) => {
        const suyos = archivos.filter((a) => a.parte === parte)
        return (
          <div key={parte} className="sm:grid sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-x-3" data-parte-de-ficha={parte}>
            <dt className="text-xs font-medium text-texto-suave sm:pt-0.5 sm:pointer-coarse:pt-3.5">{PARTES_DE_FICHA[parte].etiqueta}</dt>
            <dd className="min-w-0">
              {suyos.length === 0 ? (
                <span className="text-sm text-texto-tenue" data-falta>
                  Diseño todavía no las adjunta
                </span>
              ) : (
                <ul className="space-y-1 sm:max-w-2xl sm:space-y-0.5">
                  {suyos.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 text-sm" data-ficha={a.nombre} data-parte={a.parte}>
                      <Truck aria-hidden className="size-4 shrink-0 text-texto-suave" />
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noreferrer"
                        className="group flex min-h-11 min-w-0 flex-1 flex-col justify-center sm:min-h-0 sm:flex-row sm:flex-wrap sm:items-center sm:justify-start sm:gap-x-2 sm:pointer-coarse:min-h-11"
                      >
                        <span className="break-all text-acento group-hover:underline">{a.nombre}</span>
                        <span className="text-xs text-texto-suave">
                          {a.tamano_bytes ? `${tamanoArchivo(a.tamano_bytes)} · ` : ''}
                          {fechaHora(a.subido_en)}
                        </span>
                        <span className="sr-only"> (se abre en otra pestaña)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
