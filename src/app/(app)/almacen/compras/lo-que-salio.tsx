'use client'

import Link from 'next/link'
import { useEffect, useRef } from 'react'

import { TD } from '@/components/ui/tabla'
import { useEstadoCompartido } from '@/lib/estado-compartido'

/** Lo último que se anotó desde la lista, para decirlo aunque su fila ya no esté. `tras` es la fila de arriba (`null`, era la primera). */
export type Anotada = { id: string; tras: string | null; nombre: string; texto: string; ver: string; n: number }

/**
 * Lo que comparten las filas y `LoQueSalio`: `lista` es la vista, el día y la
 * búsqueda que se miran: al cambiar cualquiera, lo anotado antes ya no viene al caso.
 */
export function useLoUltimoAnotado(lista: string) {
  return useEstadoCompartido<Anotada | null>(`control-de-compras:${lista}`, null)
}

type Mirada = { lista: string; visibles: string[]; pendientes?: string[] }

function useLoQueSalio({ lista, visibles, pendientes }: Mirada) {
  const [anotada] = useLoUltimoAnotado(lista)
  if (anotada === null || visibles.includes(anotada.id)) return null
  return {
    anotada,
    porque: pendientes && !pendientes.includes(anotada.id) ? 'Salió de Pendientes.' : 'Ya no coincide con lo que buscaste.',
    enSuSitio: visibles.length > 0 && (anotada.tras === null || visibles.includes(anotada.tras)),
  }
}

function VerLaCompra({ href, ref }: { href: string; ref?: React.Ref<HTMLAnchorElement> }) {
  return (
    <Link ref={ref} href={href} className="inline-flex min-h-11 items-center font-medium whitespace-nowrap text-acento underline-offset-2 hover:underline sm:min-h-0">
      Ver la compra
    </Link>
  )
}

/**
 * El botón que abrió la ventana se fue con la fila y el cursor caía al principio
 * de la página: con teclado, cada compra anotada devolvía arriba de la lista. Va
 * al enlace, donde esté: en su sitio o, si la lista quedó vacía, arriba.
 */
function useCursorEnElEnlace(anotacion: number | undefined) {
  const enlace = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (anotacion === undefined || !document.activeElement?.matches('body, main')) return
    enlace.current?.focus({ preventScroll: true })
  }, [anotacion])
  return enlace
}

/**
 * Al anotar lo que le faltaba, la compra sale de «Pendientes» y se lleva su
 * «Anotado…»: la fila desaparecía sin que nada dijera si se guardó. Lo dice una
 * línea en su sitio (`EnSuSitio`), que es donde se está mirando; esta región,
 * arriba de la lista, lo anuncia, y lo muestra si ese sitio ya no está.
 */
export function LoQueSalio(mirada: Mirada) {
  const salio = useLoQueSalio(mirada)
  const enlace = useCursorEnElEnlace(salio && !salio.enSuSitio ? salio.anotada.n : undefined)
  return (
    <p role="status" data-lo-que-salio className={salio && !salio.enSuSitio ? 'text-sm text-exito' : 'sr-only'}>
      {salio && (
        <span key={salio.anotada.n}>
          <span className="font-mono">{salio.anotada.nombre}</span> · {salio.anotada.texto} {salio.porque}{' '}
          {!salio.enSuSitio && <VerLaCompra ref={enlace} href={salio.anotada.ver} />}
        </span>
      )}
    </p>
  )
}

/** El sitio que dejó la fila que salió, debajo de la fila `tras` (`null`, al principio de la lista). */
export function EnSuSitio({ tras, ...mirada }: Mirada & { tras: string | null }) {
  const salio = useLoQueSalio(mirada)
  const aqui = salio?.enSuSitio && salio.anotada.tras === tras ? salio : null
  const enlace = useCursorEnElEnlace(aqui?.anotada.n)
  if (!aqui) return null
  return (
    <tr data-en-su-sitio className="border-b border-borde last:border-0">
      <TD colSpan={6} className="text-exito">
        <span className="font-mono">{aqui.anotada.nombre}</span> · {aqui.anotada.texto} {aqui.porque}{' '}
        <VerLaCompra ref={enlace} href={aqui.anotada.ver} />
      </TD>
    </tr>
  )
}
